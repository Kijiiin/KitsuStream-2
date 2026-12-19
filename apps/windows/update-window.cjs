const path = require("node:path");
const { pathToFileURL } = require("node:url");
const { spawn } = require("node:child_process");
const { app, BrowserWindow, shell } = require("electron");
const updates = require("./updates.cjs");

function startInstaller(file) {
  return new Promise((resolve, reject) => {
    const child = spawn(file, ["--updated", "--force-run"], {
      cwd: path.dirname(file), detached: true, stdio: "ignore", windowsHide: false,
    });
    child.once("error", reject);
    child.once("spawn", () => { child.unref(); resolve(); });
  });
}

function install({ win, origin, blocked, prepare }) {
  const home = win.webContents;
  const dir = path.join(app.getPath("userData"), "windows-updates");
  const current = app.getVersion();
  const panelFile = path.join(__dirname, "update.html");
  let panel, release, transfer, lastProgress = 0;
  let phase = "idle", message = "", bytes = 0, lastBadge;
  const lifetime = new AbortController();
  const busy = () => ["checking","downloading","installing"].includes(phase);
  const localFile = () => path.join(dir, release.name);

  function publish() {
    if (win.isDestroyed()) return;
    if (panel && !panel.isDestroyed() && panel.webContents.getURL() === pathToFileURL(panelFile).href) {
      panel.webContents.send("update:state", {
        current, phase, message, bytes, version: release?.version, size: release?.size,
      });
    }
    const badge = release?.version || "";
    if (badge !== lastBadge && !home.isDestroyed() && home.getURL().startsWith(origin + "/")) {
      home.send("update:badge", current, badge);
      lastBadge = badge;
    }
  }

  function set(next, text = "") {
    phase = next;
    message = text;
    publish();
  }

  async function check() {
    if (busy() || lifetime.signal.aborted) return;
    set("checking");
    try {
      release = await updates.check(current, lifetime.signal);
      if (!release) return set("current");
      set(await updates.verified(localFile(), release) ? "ready" : "available");
    } catch (error) {
      set("error", error instanceof updates.UpdateError ? error.message :
        "Non riesco a contattare GitHub. Controlla la connessione e riprova.");
    }
  }

  async function download() {
    if (!release || phase !== "available") return;
    bytes = lastProgress = 0;
    transfer = new AbortController();
    const signal = transfer.signal;
    set("downloading");
    try {
      await updates.download(dir, release, signal, n => {
        bytes = n;
        if (Date.now() - lastProgress > 180) {
          lastProgress = Date.now();
          publish();
        }
      });
      set("ready");
    } catch (error) {
      set("available", signal.aborted ? "Download annullato." :
        error instanceof updates.UpdateError ? error.message :
        error.code === "ENOSPC" ? "Spazio insufficiente sul disco." :
        "Download interrotto. Verifica la connessione e riprova.");
    } finally { transfer = null; }
  }

  async function apply() {
    if (phase !== "ready" || !release) return;
    if (!app.isPackaged || process.platform !== "win32") return set("ready", "Usa la versione installata per aggiornare.");
    const reason = blocked();
    if (reason) return set("ready", reason);
    set("installing");
    try {
      const file = localFile();
      if (!await updates.verified(file, release)) {
        return set("available", "Verifica dell’installer non riuscita. Scaricalo di nuovo.");
      }
      if (lifetime.signal.aborted) return;
      const wait = blocked();
      if (wait) return set("ready", wait);
      await prepare();
      if (lifetime.signal.aborted) return;
      await startInstaller(file);
      win.close();
    } catch {
      set("ready", "Non riesco ad avviare l’installer. Riprova o apri la release su GitHub.");
    }
  }

  function show() {
    if (win.isDestroyed()) return;
    if (panel && !panel.isDestroyed()) {
      panel.show();
      panel.focus();
      return;
    }
    panel = new BrowserWindow({
      parent: win, width: 496, height: 414, useContentSize: true, show: false,
      title: "Aggiornamenti · KitsuStream", icon: path.join(__dirname,"KitsuStream.ico"),
      autoHideMenuBar: true, resizable: false, maximizable: false, minimizable: false,
      backgroundColor: "#151221",
      webPreferences: {
        preload: path.join(__dirname, "update-preload.cjs"), sandbox: true,
        contextIsolation: true, nodeIntegration: false, webviewTag: false,
      },
    });
    const view = panel;
    const wc = view.webContents;
    wc.setWindowOpenHandler(() => ({ action: "deny" }));
    wc.on("will-navigate", event => event.preventDefault());
    wc.on("will-attach-webview", event => event.preventDefault());
    // Only the local, bundled UI may start a download or install a verified file.
    wc.ipc.on("update:action", (event, action) => {
      if (panel !== view || event.senderFrame !== wc.mainFrame ||
          wc.getURL() !== pathToFileURL(panelFile).href || lifetime.signal.aborted) return;
      if (action === "check") void check();
      if (action === "download") void download();
      if (action === "cancel") transfer?.abort();
      if (action === "install") void apply();
      if (action === "github") void shell.openExternal(release?.page || updates.releases).catch(() => {});
      if (action === "later") view.close();
    });
    view.once("closed", () => { if (panel === view) panel = null; });
    view.once("ready-to-show", () => { if (!view.isDestroyed()) view.show(); });
    wc.once("did-finish-load", publish);
    void view.loadFile(panelFile).catch(() => { if (!view.isDestroyed()) view.destroy(); });
    if (["idle","current","error"].includes(phase)) void check();
  }

  home.ipc.on("update:open", event => {
    if (event.senderFrame === home.mainFrame && event.senderFrame.url.startsWith(origin + "/")) show();
  });
  home.on("did-finish-load", () => { lastBadge = undefined; publish(); });
  void updates.cleanup(dir, current);
  const first = setTimeout(() => { if (phase === "idle") void check(); }, 6000);
  const periodic = setInterval(() => { if (!panel) void check(); }, 6 * 60 * 60 * 1000);
  win.once("closed", () => {
    clearTimeout(first);
    clearInterval(periodic);
    lifetime.abort();
    transfer?.abort();
    if (panel && !panel.isDestroyed()) panel.destroy();
  });
  return { show };
}

module.exports = { install };
