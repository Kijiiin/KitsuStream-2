const fs = require("node:fs");
const path = require("node:path");
const { createHash, randomUUID } = require("node:crypto");
const { execFileSync } = require("node:child_process");
const { app, BaseWindow, BrowserWindow, WebContentsView, Menu, dialog, session, ipcMain, screen, shell } = require("electron");

const { sanitizeTracking, openOutbox, trackPlayback } = require("./playback.cjs");
const { readWindowState, saveWindowState } = require("./window-state.cjs");

const catalog = require("./local.cjs");
const {HOME, ORIGIN:HOME_ORIGIN} = catalog;
require("electron").protocol.registerSchemesAsPrivileged([{
  scheme:"kitsu", privileges:{standard:true, secure:true, supportFetchAPI:true, corsEnabled:true, stream:true}
}]);
const ACTION_ORIGIN = "https://kitsustream.invalid";
const GO_BACK = "https://kitsustream.invalid/back";
const BACKGROUND = "#15122e";
const SCROLLBARS = "html, * { scrollbar-color: #ab83d9 #211a39 !important; scrollbar-width: thin !important; }";
// AnimeUnity scales its entire page on large screens. A fixed iframe would
// inherit that zoom as well, cropping the right and bottom of the picture.
const ANIME_EMBED = 'iframe[src^="https://vixcloud.cc/embed/"]';
const ANIME_PLAYER_CSS = `
  html:has(${ANIME_EMBED}), body:has(${ANIME_EMBED}) {
    --page-zoom: 1 !important;
    zoom: 1 !important;
    overflow: hidden !important;
    background: black !important;
  }
  body *:has(${ANIME_EMBED}) {
    transform: none !important;
    contain: none !important;
    filter: none !important;
    isolation: auto !important;
    z-index: auto !important;
    overflow: visible !important;
  }
  ${ANIME_EMBED} {
    position: fixed !important;
    inset: 0 !important;
    width: 100% !important;
    height: 100% !important;
    max-width: none !important;
    max-height: none !important;
    border: 0 !important;
    margin: 0 !important;
    background: black !important;
    z-index: 2147483647 !important;
  }
`;
const webPreferences = {
  nodeIntegration: false,
  contextIsolation: true,
  sandbox: true,
  webviewTag: false,
};

function httpsUrl(value) {
  try {
    const url = new URL(value);
    return url.protocol === "https:" && !url.username && !url.password ? url : null;
  } catch {
    return null;
  }
}

function nextEpisodeLabel(episode) {
  if(episode.animeId||episode.anilistId)return "Episodio "+episode.episode;
  return `Stagione ${episode.season} · Episodio ${episode.episode}`;
}

async function fetchEpisodeTitle(target) {
  try {
    const url = new URL(`api/tmdb/tv/${target.tmdbId}/season/${target.season}`, HOME);
    const response = await catalog.request(url, { signal: AbortSignal.timeout(6000) });
    if (!response.ok) return null;
    const season = await response.json();
    const episode = season.episodes?.find(item => item.episode_number === target.episode);
    return typeof episode?.name === "string" ? episode.name.trim() || null : null;
  } catch {
    return null;
  }
}

async function fetchNextEpisode(tracking) {
  const { target } = tracking;
  if (target.kind !== "tv") return null;
  try {
    const response = await catalog.request(new URL(`api/tmdb/tv/${target.tmdbId}`, HOME), { signal: AbortSignal.timeout(6000) });
    if (!response.ok) return null;
    const series = await response.json();
    const seasons = series.seasons.filter((season) => season.season_number > 0 && season.episode_count > 0);
    const current = seasons.find((season) => season.season_number === target.season);
    const following = seasons.filter((season) => season.season_number > target.season)
      .sort((a, b) => a.season_number - b.season_number)[0];
    const episode = current && target.episode < current.episode_count
      ? { season: target.season, episode: target.episode + 1 }
      : following ? { season: following.season_number, episode: 1 } : null;
    const aired = series.last_episode_to_air;
    if (!episode || !aired || episode.season > aired.season_number ||
        (episode.season === aired.season_number && episode.episode > aired.episode_number)) return null;

    const url = new URL("api/watch-url", HOME);
    url.search = new URLSearchParams({
      kind: "tv", tmdbId: String(target.tmdbId), season: String(episode.season), episode: String(episode.episode),
    });
    const watch = await catalog.request(url, { signal: AbortSignal.timeout(6000) });
    if (!watch.ok) return null;
    const playback = await watch.json();
    if (!httpsUrl(playback.url)) return null;
    return { url: playback.url, tracking: { ...tracking, target: { ...target, ...episode } } };
  } catch {
    return null;
  }
}

function configureContents(contents) {
  contents.setWindowOpenHandler(() => ({ action: "deny" }));
  contents.on("will-attach-webview", (event) => event.preventDefault());
}

function configureRemoteContents(contents) {
  configureContents(contents);
  for (const eventName of ["will-navigate", "will-redirect"]) {
    contents.on(eventName, (event) => {
      if (event.isMainFrame && (contents.session === session.fromPartition("persist:kitsu-ui") ? !catalog.local(event.url) : !httpsUrl(event.url))) event.preventDefault();
    });
  }
  contents.on("dom-ready", () => {
    void contents.insertCSS(SCROLLBARS, { cssOrigin: "user" }).catch(() => {
      // The document can be replaced while the stylesheet is being inserted.
    });
  });
}

async function loadPage(window, contents, url, errorMessage) {
  try {
    await contents.loadURL(url);
  } catch (error) {
    if (window.isDestroyed() || contents.isDestroyed() || error.code === "ERR_ABORTED" || error.errno === -3) return;
    if (contents === window.webContents) return;
    await dialog.showMessageBox(window, { type: "error", title: "KitsuStream", message: errorMessage });
  }
}

function vibraVidBelongsToThisPC() {
  if (process.platform !== "win32") return false;
  try {
    const registry = path.join(process.env.SystemRoot || "C:\\Windows", "System32", "reg.exe");
    const result = execFileSync(registry, [
      "query", "HKLM\\SOFTWARE\\Microsoft\\Cryptography", "/v", "MachineGuid", "/reg:64",
    ], { encoding: "utf8", windowsHide: true, timeout: 2000, stdio: ["ignore", "pipe", "ignore"] });
    const guid = result.match(/^\s*MachineGuid\s+REG_SZ\s+([0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12})\s*$/im)?.[1];
    if (!guid) return false;
    const digest = createHash("sha256").update("KitsuStream/VibraVid/v1:" + guid.toLowerCase()).digest("hex");
    return digest === "f9a6dbb754c5495c0e64bada827c6786932ecf1c4bc2275bef2d630619e099b1";
  } catch {
    return false;
  }
}

function openHome() {
  const stateFile = path.join(app.getPath("userData"), "window-state.json");
  const restored = readWindowState(stateFile, screen);
  const window = new BrowserWindow({
    title: "KitsuStream",
    width: 1360,
    height: 860,
    ...restored?.bounds,
    show: !restored?.maximized,
    minWidth: 350,
    minHeight: 300,
    icon: path.join(__dirname, "KitsuStream.ico"),
    backgroundColor: BACKGROUND,
    autoHideMenuBar: true,
    webPreferences: { ...webPreferences, partition:"persist:kitsu-ui", preload: path.join(__dirname, "playback-preload.cjs") },
  });
  const home = window.webContents;
  let player = null;
  let cinema = null;
  let backButton = null;
  let playback = null;
  let closingPlayer = null;
  let pip = null;
  let pipBounds;
  let restoreFullscreen = false;
  const autoNextFile = path.join(app.getPath("userData"), "auto-next.json");
  const autoFullscreenFile = path.join(app.getPath("userData"), "auto-fullscreen.json");
  const jumpKeyFile = path.join(app.getPath("userData"), "skip-85-key.json");
  const validJumpKey = value => typeof value === "string" && /^(?:[A-Z0-9])?$/.test(value) && !["K", "M", "F"].includes(value);
  let jumpKey = "S";
  try {
    const saved = JSON.parse(fs.readFileSync(jumpKeyFile, "utf8"));
    if (validJumpKey(saved)) jumpKey = saved;
  } catch { /* First launch or missing preference. */ }
  let autoNext = false;
  try {
    autoNext = JSON.parse(fs.readFileSync(autoNextFile, "utf8")) === true;
  } catch { /* First launch or missing preference. */ }
  let autoFullscreen = false;
  try {
    autoFullscreen = JSON.parse(fs.readFileSync(autoFullscreenFile, "utf8")) === true;
  } catch { /* First launch or missing preference. */ }

  // Consume the request once per video. Esc, pause/resume and track changes
  // must never force the user back into fullscreen for the same video.
  function applyAutoFullscreen() {
    if (pip || !cinema?.fullscreenPending || !cinema.state?.playing || cinema.original ||
        closingPlayer || closingWindow || window.isDestroyed()) return;
    cinema.fullscreenPending = false;
    if (!isVideoFullscreen && !window.isFullScreen() && !window.isMinimized()) window.setFullScreen(true);
  }

  function manualFullscreen(enabled) {
    if (cinema) cinema.fullscreenPending = false;
    window.setFullScreen(enabled);
  }

  function tryNext() {
    if (!completion?.pendingNext || (completion.pendingNext === "auto" && !autoNext) || !completion.next ||
        completion.requestId || closingPlayer || closingWindow ||
        !allowedCompletion()) return;
    // Use the same completion transaction as the manual watched button.
    // Keep pendingNext until the account confirms the write.
    if (!completion.saved) {
      handleAction("/open");
      return;
    }
    completion.pendingNext = false;
    handleAction("/next");
  }
  let closingWindow = false;
  let maximized = restored?.maximized ?? false;
  function rememberMaximized() {
    if (!window.isFullScreen() && !window.isMinimized()) maximized = window.isMaximized();
  }
  let actions = null;
  let isVideoFullscreen = false;
  let completionOwner = null;
  const playerBusy = () => Boolean(closingWindow || closingPlayer || (player && !pip));
  const downloads = require("./download-window.cjs").install({
    win: window, home, origin: HOME_ORIGIN, owner: () => completionOwner,
    isPlaying: playerBusy, play: playLocal,
  });
  const updates = require("./update-window.cjs").install({
    win: window, origin: HOME_ORIGIN,
    blocked: () => {
      if (closingWindow || closingPlayer || completion?.requestId) return "Attendi la fine del salvataggio e riprova.";
      if (downloads.transferring) return "Attendi la fine del download o dell’esportazione prima di riavviare.";
      return "";
    },
    prepare: async () => {
      if (player) await closePlayer(false);
    },
  });
  const anime=require("./anime.cjs").install({
    home,owner:()=>completionOwner,play:showPlayer,busy:playerBusy,fromHome
  });
  function playLocal(job) {
    showPlayer(null, job.position || undefined, {owner:job.target.owner, target:job.target}, job);
  }
  function allowedCompletion() {
    return Boolean(completion && (completion.local || completion.tracking.owner === completionOwner));
  }
  let syncingJob;
  function syncWatched() {
    if (!completionOwner || syncingJob || home.isDestroyed()) return;
    const job=downloads.library.jobs.find(j=>j.pendingSync && j.target.owner===completionOwner);
    if (!job) return;
    const requestId=randomUUID();
    syncingJob={job,requestId};
    const {owner,following,image,...target}=job.target;
    home.send("playback:finish-request",{requestId,owner:completionOwner,target});
    setTimeout(()=>{if(syncingJob?.requestId===requestId)syncingJob=null},60000).unref();
  }
  const offlineTimer=setInterval(syncWatched,30000);
  window.once("closed",()=>clearInterval(offlineTimer));

  let completion = null;
  const outbox = openOutbox(app.getPath("userData"));

  function fromHome(event) {
    if (event.sender !== home || event.senderFrame !== home.mainFrame ||
        !catalog.local(event.senderFrame?.url)) {
      throw new Error("Richiesta KitsuStream non valida.");
    }
  }


  const vibraVidAllowed = vibraVidBelongsToThisPC();
  const vibraVidFile = path.join(app.getPath("userData"), "vibravid-settings.json");
  let vibraVidEnabled = false;
  if (vibraVidAllowed) {
    try {
      vibraVidEnabled = JSON.parse(fs.readFileSync(vibraVidFile, "utf8"))?.enabled === true;
    } catch (error) {
      if (error.code !== "ENOENT") console.warn("KitsuStream: preferenza VibraVid non leggibile", error);
    }
  }
  let changingVibraVid = false;

  async function toggleVibraVid() {
    if (!vibraVidAllowed || changingVibraVid || player || window.isDestroyed()) return;
    changingVibraVid = true;
    try {
      const enable = !vibraVidEnabled;
      const { response } = await dialog.showMessageBox(window, {
        type: "question",
        title: "VibraVid",
        message: enable ? "Attivare «Cerca su VibraVid» su questo PC?" : "Disattivare «Cerca su VibraVid» su questo PC?",
        buttons: [enable ? "Attiva" : "Disattiva", "Annulla"],
        defaultId: 0,
        cancelId: 1,
      });
      if (response !== 0 || window.isDestroyed()) return;
      const temporary = `${vibraVidFile}.${process.pid}.tmp`;
      fs.writeFileSync(temporary, JSON.stringify({ enabled: enable }));
      fs.renameSync(temporary, vibraVidFile);
      vibraVidEnabled = enable;
      home.send("vibravid:changed", vibraVidEnabled);
    } catch (error) {
      console.warn("KitsuStream: impossibile salvare la preferenza VibraVid", error);
      if (!window.isDestroyed()) await dialog.showMessageBox(window, {
        type: "error", title: "VibraVid", message: "Impossibile salvare la preferenza su questo PC.",
      });
    } finally {
      changingVibraVid = false;
    }
  }

  ipcMain.handle("vibravid:enabled", (event) => {
    fromHome(event);
    return vibraVidAllowed && vibraVidEnabled;
  });

  ipcMain.handle("vibravid:open", async (event, title) => {
    fromHome(event);
    const page = new URL(event.senderFrame.url);
    if (!vibraVidAllowed || !vibraVidEnabled || player || !/^\/(film|serie)\/\d+\/?$/.test(page.pathname) ||
        typeof title !== "string" || !title.trim() || title.length > 200 || /[\u0000-\u001f\u007f]/.test(title)) return;
    const search = encodeURIComponent(title.trim()).replace(/[!'()*]/g, (character) =>
      `%${character.charCodeAt(0).toString(16).toUpperCase()}`);
    try {
      await shell.openExternal(`vibravid://${search}`);
    } catch (error) {
      if (!window.isDestroyed()) await dialog.showMessageBox(window, {
        type: "error", title: "VibraVid", message: "Impossibile aprire VibraVid. Controlla che l’app sia installata su questo PC.",
      });
    }
  });

  home.on("context-menu", (_event, params) => {
    if (playerBusy() || !catalog.local(home.getURL())) return;
    const items = [
      { label: "Download · Ctrl+J", click: () => downloads.show() },
      { label: "Aggiornamenti · Ctrl+U", click: updates.show },
    ];
    if (params.isEditable) {
      items.push({ role: "cut", enabled: params.editFlags.canCut },
        { role: "copy", enabled: params.editFlags.canCopy },
        { role: "paste", enabled: params.editFlags.canPaste });
    } else if (params.editFlags.canCopy) {
      items.push({ role: "copy" });
    }
    if (vibraVidAllowed) {
      if (items.length) items.push({ type: "separator" });
      items.push({
        label: vibraVidEnabled ? "Disattiva VibraVid su questo PC" : "Attiva VibraVid su questo PC",
        click: () => void toggleVibraVid(),
      });
    }
    if (items.length) Menu.buildFromTemplate(items).popup({ window });
  });
  home.on("before-input-event", (event, input) => {
    if (!vibraVidAllowed || input.code !== "F8" || !input.control || !input.shift || input.alt || input.meta) return;
    event.preventDefault();
    if (input.type === "keyDown" && !input.isAutoRepeat) void toggleVibraVid();
  });

  ipcMain.handle("playback:open", (event, request) => {
    fromHome(event);
    if (playerBusy() || !httpsUrl(request?.url)) throw new Error("Impossibile aprire il player.");
    const startAt = Number.isSafeInteger(request.startAt) && request.startAt > 0 ? request.startAt : undefined;
    showPlayer(request.url, startAt, sanitizeTracking(request.tracking));
  });
  ipcMain.handle("playback:read", (event, owner) => {
    fromHome(event);
    return outbox.read(owner);
  });
  ipcMain.handle("playback:ack", (event, owner, key, revision) => {
    fromHome(event);
    outbox.acknowledge(owner, key, revision);
  });

  ipcMain.handle("playback:finish-owner", (event, owner) => {
    fromHome(event);
    setImmediate(syncWatched);
    completionOwner = typeof owner === "string" && owner.length > 0 && owner.length <= 128 ? owner : null;
    anime.refresh();
    refreshActions();
  });
  ipcMain.handle("playback:finish-result", (event, id, result) => {
    fromHome(event);
    if (syncingJob?.requestId===id) {
      const job=syncingJob.job;
      syncingJob=null;
      if(result?.ok && job.target.owner===completionOwner){
        job.pendingSync=false;
        downloads.library.save();
        syncWatched();
      }
      return;
    }
    if (!completion || !completion.requestId || completion.requestId !== id ||
        !allowedCompletion()) return;
    clearTimeout(completion.timeout);
    completion.requestId = null;
    completion.saved = result?.ok === true;
    completion.error = !completion.saved;
    completion.waiting = false;
    if (result?.ok !== true) {
      completion.pendingNext = false;
      playback.suspendSaving(false);
      refreshActions();
      return;
    }

    const { owner, target } = completion.tracking;
    if (target.kind === "tv") {
      const key = `tv:${target.tmdbId}:${target.season}:${target.episode}`;
      const queued = outbox.read(owner).find(entry => entry.key === key);
      if (queued) {
        try {
          outbox.acknowledge(owner, key, queued.revision);
        } catch (error) {
          console.warn("KitsuStream: pulizia del progresso locale non riuscita", error);
        }
      }
    }
    const candidate = result.next;
    const next = sanitizeTracking({ owner: completion.tracking.owner, target: candidate?.target });
    if (next?.target.kind === "tv" && completion.tracking.target.kind === "tv" &&
        next.target.tmdbId === completion.tracking.target.tmdbId && httpsUrl(candidate.url)) {
      completion.next = { url: candidate.url, tracking: next };
    }
    refreshActions();
  });

  function refreshActions() {
    if (!completion || !actions || closingPlayer) return;
    const allowed = allowedCompletion();
    if (cinema?.ready) cinema.view.webContents.send("cinema:actions", allowed ? {
      saved: completion.saved,
      busy: Boolean(completion.requestId),
      waiting: completion.waiting,
      error: completion.error,
      autoNext,
      next: completion.next ? nextEpisodeLabel(completion.next.tracking.target) : "",
    } : null);
    if (!allowed) {
      actions.setVisible(false);
      return;
    }
    tryNext();
    if (closingPlayer) return;
    const next = completion.next;
    layoutPlayer();
    void actions.webContents.loadFile(path.join(__dirname, "player-actions.html"), {
      query: {
        saved: String(completion.saved),
        busy: String(Boolean(completion.requestId)),
        next: next ? nextEpisodeLabel(next.tracking.target) : "",
      },
    }).catch(() => {});
    syncActionVisibility();
  }

  function syncActionVisibility() {
    const active = cinema?.ready && cinema.state && !cinema.original;
    const show = !pip && !isVideoFullscreen && !window.isFullScreen() && (!active || cinema.controlsVisible);
    backButton?.setVisible(show);
    if (actions && completion) actions.setVisible(!active && show && allowedCompletion());
  }

  // The upper actions live in separate views. Allow the pointer to move onto them.
  function watchToolbar(view) {
    let hovering = false;
    view.webContents.on("before-mouse-event", (_event, mouse) => {
      if (!cinema?.ready || closingPlayer || !cinema.controlsVisible) return;
      const inside = mouse.type !== "mouseLeave";
      if (hovering === inside) return;
      hovering = inside;
      cinema.view.webContents.send("cinema:toolbar", inside);
    });
  }

  function syncCinema() {
    if (!cinema?.ready || closingPlayer) return;
    const { view, state, original } = cinema;
    const visible = Boolean(pip || state) && !isVideoFullscreen;
    playback.setCinema(visible && !!state && !original);
    const changed = view.getVisible() !== visible;
    if (changed) {
      view.setVisible(visible);
      syncActionVisibility();
    }
    if (!visible) return;
    const pending = !!pip && !state;
    if (cinema.pending !== pending) {
      cinema.pending = pending;
      layoutPlayer();
    }
    view.webContents.send("cinema:state", {
      ...state, pip: !!pip, pending, fullscreen: !pip && window.isFullScreen(), autoFullscreen, original,
    });
    if (changed && !original && !pip) view.webContents.focus();
  }

  function useOriginalControls(original) {
    if (pip) restorePlayer();
    cinema.original = original;
    if (original) cinema.fullscreenPending = false;
    cinema.controlsVisible = false;
    if (original && window.isFullScreen()) window.setFullScreen(false);
    layoutPlayer();
    syncCinema();
    syncActionVisibility();
    (original ? player : cinema.view).webContents.focus();
  }

  function createCinema(target) {
    const view = new WebContentsView({
      webPreferences: { ...webPreferences, preload: path.join(__dirname, "cinema-preload.cjs") },
    });
    const contents = view.webContents;
    view.setBackgroundColor("#00000000");
    view.setVisible(false);
    configureContents(contents);
    contents.on("will-navigate", event => event.preventDefault());
    contents.on("before-input-event", handleKeys);
    contents.ipc.on("cinema:command", async (event, command, value) => {
      if (cinema?.view !== view || closingPlayer || event.senderFrame !== contents.mainFrame) return;
      if (command === "pip") return pip ? restorePlayer() : enterPip();
      if (command === "pip-start") {
        // Chromium's screenX includes an invisible Windows resize border.
        cinema.dragOrigin = pip?.getPosition();
        return;
      }
      if (command === "pip-move") {
        if (pip && cinema.dragOrigin && Number.isFinite(value?.x) && Number.isFinite(value?.y)) {
          const [x,y] = cinema.dragOrigin;
          const point = { x: x + Math.round(value.x), y: y + Math.round(value.y) };
          const bounds = fitPip({ ...pip.getBounds(), ...point }, screen.getDisplayNearestPoint(point).workArea);
          pip.setPosition(bounds.x, bounds.y);
        }
        return;
      }
      if (command === "jump-key") {
        if (!validJumpKey(value)) return;
        jumpKey = value;
        let persisted = true;
        try {
          fs.writeFileSync(jumpKeyFile, JSON.stringify(jumpKey));
        } catch { persisted = false; }
        contents.send("cinema:jump-key", jumpKey, persisted);
        return;
      }
      if (command === "auto-fullscreen") {
        if (typeof value !== "boolean") return;
        autoFullscreen = value;
        try {
          fs.writeFileSync(autoFullscreenFile, JSON.stringify(value));
        } catch { /* Keep the choice for this session. */ }
        cinema.fullscreenPending = value && !window.isFullScreen();
        applyAutoFullscreen();
        syncCinema();
        return;
      }
      if (command === "auto-next") {
        if (!completion?.next || !allowedCompletion() ||
            typeof value !== "boolean") return;
        autoNext = value;
        if (!autoNext && completion.pendingNext === "auto") completion.pendingNext = false;
        try {
          fs.writeFileSync(autoNextFile, JSON.stringify(autoNext));
        } catch { /* Keep the choice for this session. */ }
        refreshActions();
        return;
      }
      if (command === "mark") return handleAction("/open");
      if (command === "next") return handleAction("/next");
      if (command === "back") return void closePlayer();
      if (command === "controls") {
        cinema.controlsVisible = value === true;
        syncActionVisibility();
        return;
      }
      if (command === "original") return useOriginalControls(value === true);
      if (command === "fullscreen") {
        if (pip) return restorePlayer();
        manualFullscreen(!window.isFullScreen());
        return;
      }
      if (!["toggle", "skip", "seek", "mute", "volume", "tracks", "audio", "subtitles"].includes(command)) return;
      if (["skip", "seek", "volume"].includes(command) && !Number.isFinite(value)) return;
      if (["audio", "subtitles"].includes(command) && !Number.isInteger(value)) return;
      const identity=completion?.tracking;
      if(identity?.anime && command==="audio"){
        if(!allowedCompletion() || completion.pendingNext || !cinema.state)return;
        const chosen=anime.switchVersion(identity,value);
        if(!chosen)return;
        const restore={...cinema.state,startedFullscreen:cinema.startedFullscreen};
        await closePlayer(false,true);
        if(!window.isDestroyed()&&!closingWindow)anime.launch(chosen,restore);
        return;
      }
      const result = await playback.command(command, value);
      if (cinema?.view !== view || closingPlayer || contents.isDestroyed()) return;
      if (command === "tracks") contents.send("cinema:tracks", identity?.anime ? anime.playerChoices(identity,result) : result);
      else if (!result) useOriginalControls(true);
    });
    contents.once("render-process-gone", () => {
      if (cinema?.view === view && !closingPlayer) {
        cinema.ready = false;
        if (pip) restorePlayer();
        view.setVisible(false);
        playback.setCinema(false);
        syncActionVisibility();
      }
    });
    void contents.loadFile(path.join(__dirname, "cinema.html"), {
      query: {
        jumpKey,
        title: target?.kind === "tv" ? `Episodio ${target.episode}` : target?.title || "",
        episode: target?.kind === "tv" ? `${target.title}  ·  ${nextEpisodeLabel(target)}` : "",
      },
    }).then(() => {
      if (cinema?.view !== view || closingPlayer) return;
      cinema.ready = true;
      if (target?.kind === "tv") {
        if((target.animeId||target.anilistId||completion?.local) && target.name) contents.send("cinema:episode-title",target.name);
        else void fetchEpisodeTitle(target).then(title => {
          if (title && cinema?.view === view && !closingPlayer && !contents.isDestroyed()) {
            contents.send("cinema:episode-title", title);
          }
        });
      }
      refreshActions();
      syncCinema();
    }).catch(() => { /* Keep the original player usable if the controls cannot load. */ });
    return { view, ready: false, state: null, controlsVisible: false, original: false, startedFullscreen: window.isFullScreen() };
  }

  function createActionView() {
    const view = new WebContentsView({ webPreferences });
    watchToolbar(view);
    view.setBackgroundColor("#00000000");
    configureContents(view.webContents);
    view.webContents.on("before-input-event", handleKeys);
    view.webContents.on("will-navigate", (event) => {
      event.preventDefault();
      const url = httpsUrl(event.url);
      if (url?.origin === ACTION_ORIGIN) setImmediate(() => {
        if (actions === view) handleAction(url.pathname);
      });
    });
    window.contentView.addChildView(view);
    return view;
  }

  function handleAction(action) {
    if (!completion || closingPlayer || completion.requestId ||
        !allowedCompletion()) return;
    if (action === "/open" && !completion.saved) {
      if (completion.tracking.anime) {
        try {
          anime.record(completion.tracking,0,true);
          completion.saved=true;
          playback.suspendSaving(true);
        } catch {
          completion.pendingNext=false;
          completion.error=true;
        }
        refreshActions();
        return;
      }
      if (completion.local) {
        completion.saved=true;
        playback.suspendSaving(true);
        completion.local.pendingSync=Boolean(completion.tracking.owner);
        downloads.watched(completion.local);
        refreshActions();
        syncWatched();
        return;
      }
      completion.error = false;
      const requestId = randomUUID();
      completion.requestId = requestId;
      playback.suspendSaving(true);
      refreshActions();
      completion.timeout = setTimeout(() => {
        if (completion?.requestId !== requestId) return;
        // Keep autosave paused until the user gets a reply or reopens playback.
        // A successful network write can return after the UI timeout.
        completion.waiting = true;
        refreshActions();
      }, 15000);
      home.send("playback:finish-request", { requestId, ...completion.tracking });
    }
    if (action === "/next" && completion.next) {
      // A manual jump must survive playback updates and changes to AutoNext.
      if (!completion.saved) {
        completion.pendingNext = "manual";
        tryNext();
        return;
      }
      const next = completion.next;
      // Avoid flashing the desktop between episodes. Keep the original window
      // state so Back still returns to the layout used before the first episode.
      const keepPip = !!pip;
      const keepFullscreen = !keepPip && autoFullscreen && window.isFullScreen() && !isVideoFullscreen;
      const startedFullscreen = cinema.startedFullscreen;
      void closePlayer(false, keepFullscreen, keepPip).then(() => {
        if (window.isDestroyed() || closingWindow) return;
        if (next.tracking?.anime) anime.launch(next);
        else if (next.local) playLocal(next.local);
        else showPlayer(next.url, undefined, next.tracking);
        if ((keepPip || keepFullscreen) && cinema) cinema.startedFullscreen = startedFullscreen;
        if (!player) destroyPip();
      });
    }
  }

  function fitPip(bounds, area) {
    const width = Math.min(bounds.width, area.width);
    const height = Math.min(bounds.height, area.height);
    return {
      width, height,
      x: Math.max(area.x, Math.min(bounds.x, area.x + area.width - width)),
      y: Math.max(area.y, Math.min(bounds.y, area.y + area.height - height)),
    };
  }

  function destroyPip() {
    const mini = pip;
    pip = null;
    if (!mini || mini.isDestroyed()) return;
    pipBounds = mini.getBounds();
    mini.destroy();
  }

  // Move the existing views so the stream, selected tracks and playback timer survive.
  function enterPip() {
    if (pip || !cinema?.state || cinema.original || isVideoFullscreen || closingWindow) return;
    const area = screen.getDisplayMatching(pipBounds || window.getBounds()).workArea;
    const initial = pipBounds || {
      width: 432, height: 243, x: area.x + area.width - 456, y: area.y + area.height - 267,
    };
    const bounds = fitPip(initial, area);
    const mini = new BaseWindow({
      ...bounds, minWidth: 320, minHeight: 180, show: false,
      title: "KitsuStream · Picture in Picture", icon: path.join(__dirname, "KitsuStream.ico"),
      frame: false, backgroundColor: "#100e16", skipTaskbar: true,
      maximizable: false, minimizable: false, fullscreenable: false, resizable: true,
    });
    mini.setAspectRatio(16 / 9);
    mini.setBounds(bounds);
    mini.on("resize", layoutPlayer);
    mini.on("close", event => {
      if (pip !== mini) return;
      event.preventDefault();
      void closePlayer();
    });
    pip = mini;
    restoreFullscreen = window.isFullScreen();
    cinema.fullscreenPending = false;
    if (restoreFullscreen) window.setFullScreen(false);
    for (const view of [player, cinema.view]) {
      window.contentView.removeChildView(view);
      mini.contentView.addChildView(view);
    }
    layoutPlayer();
    syncActionVisibility();
    syncCinema();
    mini.showInactive();
    mini.setAlwaysOnTop(true);
    home.focus();
  }

  function restorePlayer() {
    if (!pip || !cinema || closingWindow) return;
    // Keep the normal toolbar views above Cinema when returning.
    for (const [i, view] of [player, cinema.view].entries()) {
      pip.contentView.removeChildView(view);
      window.contentView.addChildView(view, i);
    }
    destroyPip();
    if (window.isMinimized()) window.restore();
    if (restoreFullscreen) window.setFullScreen(true);
    layoutPlayer();
    syncCinema();
    syncActionVisibility();
    window.focus();
    (cinema.ready && cinema.state ? cinema.view : player).webContents.focus();
  }

  function layoutPlayer() {
    if (!player) return;
    const [width, height] = (pip || window).getContentSize();
    player.setBounds({ x: 0, y: 0, width, height });
    if (pip) {
      cinema.view.setBounds({ x: 0, y: 0, width, height: cinema.pending ? 46 : height });
      return;
    }
    backButton.setBounds({ x: 12, y: 12, width: 170, height: 40 });
    const toolbarWidth = Math.min(completion?.next ? 310 : 165, width - 24);
    const toolbarTop = width >= toolbarWidth + 205 ? 12 : 60;
    actions?.setBounds({ x: width - toolbarWidth - 12, y: toolbarTop, width: toolbarWidth, height: 54 });
    if (cinema) {
      cinema.view.setBounds(cinema.original
        ? { x: 12, y: toolbarTop === 60 && actions ? 118 : 58, width: 170, height: 42 }
        : { x: 0, y: 0, width, height });
    }
  }

  function closePlayer(restoreFocus = true, keepFullscreen = false, keepPip = false) {
    if (!player) return Promise.resolve();
    if (!closingPlayer) {
      closingPlayer = playback.finish().finally(() => {
        clearTimeout(completion?.timeout);
        if (completion?.local) downloads.finish(!pip && restoreFocus && !closingWindow);
        completion = null;
        isVideoFullscreen = false;
        if (!pip && !keepFullscreen && cinema && !cinema.startedFullscreen && window.isFullScreen() && !closingWindow) window.setFullScreen(false);
        for (const view of [actions, backButton, cinema?.view, player].filter(Boolean)) {
          const host = pip && (view === player || view === cinema?.view) ? pip : window;
          host.contentView.removeChildView(view);
          if (!view.webContents.isDestroyed()) view.webContents.close();
        }
        if (!keepPip || closingWindow) destroyPip();
        player = null;
        cinema = null;
        actions = null;
        backButton = null;
        playback = null;
        closingPlayer = null;
        if (restoreFocus && !home.isDestroyed()) {
          home.focus();
          if (!closingWindow) anime.refresh();
        }
      });
    }
    return closingPlayer;
  }

  function handleKeys(event, input) {
    if (input.type !== "keyDown") return;
    if (input.control && !input.alt && !input.shift && input.code === "KeyU") {
      event.preventDefault();
      if (!input.isAutoRepeat) updates.show();
      return;
    }
    if(input.control && input.shift && input.code==="KeyA" && !playerBusy()){
      event.preventDefault();home.send("anime:navigate");return;
    }
    if(input.control && input.code==="KeyJ" && !playerBusy()){
      event.preventDefault();
      if(!input.isAutoRepeat)downloads.show();
      return;
    }
    if (player && !pip && (input.key === "BrowserBack" || input.code === "BrowserBack")) {
      event.preventDefault();
      if (!input.isAutoRepeat) void closePlayer();
      return;
    }
    if (input.alt && input.key === "ArrowLeft") {
      event.preventDefault();
      if (player && !pip) closePlayer();
      else if (home.navigationHistory.canGoBack()) home.navigationHistory.goBack();
    }
    if (input.key === "F11") {
      event.preventDefault();
      if (!input.isAutoRepeat) manualFullscreen(!window.isFullScreen());
    }
    if (input.key === "Escape" && player && !isVideoFullscreen && window.isFullScreen() &&
        !cinema?.view.webContents.isFocused()) {
      event.preventDefault();
      manualFullscreen(false);
    }
  }

  function showPlayer(url, startAt, tracking, local = null) {
    if (player) {
      if (!pip || closingPlayer || closingWindow) return;
      if (local && completion?.local === local) return restorePlayer();
      const current = completion?.tracking;
      if (!local && !completion?.local && current && tracking && current.owner === tracking.owner) {
        const a = current.target, b = tracking.target;
        const same = current.anime || tracking.anime
          ? current.anime && tracking.anime && current.key === tracking.key && current.lang === tracking.lang
          : a.kind === b.kind && a.tmdbId === b.tmdbId && a.season === b.season && a.episode === b.episode;
        if (same) return restorePlayer();
      }
      // Selecting another title from the catalogue ends only the old session.
      void closePlayer(false).then(() => {
        if (!window.isDestroyed() && !closingWindow && !player) showPlayer(url, startAt, tracking, local);
      });
      return;
    }
    const videoView = new WebContentsView({ webPreferences: local ? {
      ...webPreferences, preload: path.join(__dirname,"offline-preload.cjs"), autoplayPolicy:"no-user-gesture-required"
    } : webPreferences });
    const controlView = new WebContentsView({ webPreferences });
    player = videoView;
    let startAnime=!!tracking?.anime;
    if (startAnime) {
      const wc = videoView.webContents;
      wc.on("dom-ready", () => {
        if (wc.getURL() !== url) return;
        void wc.insertCSS(ANIME_PLAYER_CSS, { cssOrigin: "user" }).catch(() => {});
      });
    }
    backButton = controlView;
    watchToolbar(backButton);
    cinema = createCinema(tracking?.target);
    cinema.fullscreenPending = !pip && autoFullscreen && !tracking?.restore && !cinema.startedFullscreen;
    if(tracking?.restore)cinema.startedFullscreen=tracking.restore.startedFullscreen;
    completion = tracking ? {
      local, tracking, pendingNext: false, requestId: null, error: false, waiting: false, saved: Boolean(local?.watched || tracking.anime && tracking.watched), next: null,
    } : null;
    playback = trackPlayback(player.webContents, {
      startAt,
      tracking,
      onEnded: () => {
        if (player !== videoView || closingPlayer || !autoNext ||
            completion?.tracking.target.kind !== "tv" ||
            !allowedCompletion()) return;
        if (!completion.pendingNext) completion.pendingNext = "auto";
        tryNext();
      },
      onVideo: (state) => {
        if (player === videoView && completion?.pendingNext === "auto" && state && state.seconds < state.duration - 0.5) {
          completion.pendingNext = false;
        }
        if (player !== videoView || closingPlayer) return;
        if(startAnime && state){
          startAnime=false;
          const restore=tracking.restore;
          if(restore)void playback.command("volume",restore.muted?0:restore.volume).catch(()=>{});
          if(state.paused!==Boolean(restore?.paused))void playback.command("toggle").catch(()=>{});
        }
        cinema.state = state;
        applyAutoFullscreen();
        syncCinema();
      },
      save: (identity, seconds) => {
        if(identity.anime)return anime.record(identity,seconds,false);
        if (local) {
          downloads.save(local,seconds);
          if (!identity.owner || local.watched) return;
        }
        if(local){
          const {owner,following,image,...target}=identity.target;
          identity={owner:identity.owner,target};
        }
        outbox.add(identity, seconds);
        if (!home.isDestroyed()) home.send("playback:changed");
      },
    });
    player.setBackgroundColor(BACKGROUND);
    backButton.setBackgroundColor("#00000000");

    configureRemoteContents(player.webContents);
    configureContents(backButton.webContents);
    backButton.webContents.on("will-navigate", (event) => {
      event.preventDefault();
      if (event.url === GO_BACK) setImmediate(() => {
        if (player === videoView) closePlayer();
      });
    });
    player.webContents.on("enter-html-full-screen", () => {
      if (player !== videoView) return;
      isVideoFullscreen = true;
      syncCinema();
      syncActionVisibility();
    });
    player.webContents.on("leave-html-full-screen", () => {
      if (player !== videoView) return;
      isVideoFullscreen = false;
      syncCinema();
      syncActionVisibility();
    });
    for (const view of [player, cinema.view, backButton]) {
      if (view !== cinema.view) view.webContents.on("before-input-event", handleKeys);
      const host = pip && view !== backButton ? pip : window;
      host.contentView.addChildView(view);
    }
    syncActionVisibility();

    if (completion) {
      const current = completion;
      actions = createActionView();
      actions.setVisible(false);
      refreshActions();
      if (local) {
        const following=downloads.next(local);
        if(following){
          completion.next={local:following,tracking:{owner:following.target.owner,target:following.target}};
          refreshActions();
        }
      } else if (tracking.anime) {
        void anime.next(tracking).then(next=>{
          if(completion!==current || closingPlayer || !next)return;
          completion.next=next;
          refreshActions();
        }).catch(()=>{ /* No verified next episode in this language. */ });
      } else if (tracking.target.kind === "tv") {
        void fetchNextEpisode(tracking).then((next) => {
          if (completion !== current || closingPlayer || !next || completion.next) return;
          completion.next = next;
          refreshActions();
        });
      }
    }

    layoutPlayer();
    void backButton.webContents.loadFile(path.join(__dirname, "player-back.html")).catch(() => {
      // The control may be closed before its local page has finished loading.
    });
    if(local) downloads.open(local,player.webContents);
    else void loadPage(window, player.webContents, url, "Impossibile aprire il player. Torna a KitsuStream e riprova.");
    if (!pip) player.webContents.focus();
  }

  window.on("app-command", (event, command) => {
    if (command !== "browser-backward" || !player || pip) return;
    event.preventDefault();
    void closePlayer();
  });
  window.on("resize", layoutPlayer);
  window.once("closed", destroyPip);
  function resizeAfterFullscreen() {
    layoutPlayer();
    syncCinema();
    syncActionVisibility();
  }
  window.on("enter-full-screen", resizeAfterFullscreen);
  window.on("leave-full-screen", resizeAfterFullscreen);
  window.on("maximize", rememberMaximized);
  window.on("unmaximize", rememberMaximized);
  window.on("restore", rememberMaximized);
  window.on("close", (event) => {
    if (!closingWindow) {
      rememberMaximized();
      saveWindowState(stateFile, window, screen, maximized);
    }
    if (!player) return;
    event.preventDefault();
    if (closingWindow) return;
    closingWindow = true;
    void closePlayer(false).finally(() => window.close());
  });
  configureRemoteContents(home);
  home.on("before-input-event", handleKeys);
  home.setWindowOpenHandler(({ url }) => {
    if (!playerBusy() && httpsUrl(url) && catalog.local(home.getURL())) {
      // Guarda uses window.open with noopener. Keep the saved minute and the rest of the URL intact.
      setImmediate(() => {
        if (!window.isDestroyed() && !playerBusy()) showPlayer(url);
      });
    }
    return { action: "deny" };
  });
  if (restored?.maximized) {
    window.maximize();
    window.show();
  }
  home.on("did-fail-load",(_,code,desc,url,mainFrame)=>{
    if(mainFrame && code!==-3 && !window.isDestroyed() && !player) {
      downloads.show();
    }
  });
  void require("./history.cjs").migrate(require("electron"),HOME).finally(()=>{
    if(!window.isDestroyed())void loadPage(window, home, HOME, "Impossibile caricare il catalogo locale.");
  });
}

app.commandLine.appendSwitch("enable-blink-features","AudioVideoTracks");
app.whenReady().then(() => {
  const canUsePermission = (permission) => permission === "fullscreen" || permission === "mediaKeySystem";
  session.defaultSession.setPermissionCheckHandler((_contents, permission) => canUsePermission(permission));
  session.defaultSession.setPermissionRequestHandler((_contents, permission, callback) => callback(canUsePermission(permission)));
  app.setAppUserModelId("app.kitsustream.desktop");
  catalog.install(require("electron"));
  Menu.setApplicationMenu(null);
  openHome();
});

app.on("window-all-closed", () => app.quit());

