const { ipcRenderer } = require("electron");

window.addEventListener("DOMContentLoaded", () => {
  const byId = id => document.getElementById(id);
  const stage = byId("stage");
  const surface = byId("surface");
  const position = byId("position");
  const volume = byId("volume");
  const sheet = byId("sheet");
  const languages = byId("languages");
  const actionRow = document.querySelector(".row");
  const finishClock = new Intl.DateTimeFormat("it-IT", { hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
  const query = new URLSearchParams(location.search);
  byId("title").textContent = query.get("title");
  byId("episode").textContent = query.get("episode");
  if (query.get("episode")) {
    byId("title").classList.add("episode-title");
    ipcRenderer.on("cinema:episode-title", (_event, title) => {
      byId("title").textContent = title;
    });
  }
  for (const icon of document.querySelectorAll("svg")) icon.setAttribute("aria-hidden", "true");

  let state;
  let hideTimer;
  let cursorTimer;
  let singleClick;
  let overBar = false;
  let overToolbar = false;
  let dragging = false;
  let adjustingVolume = false;
  let keyboardNavigation = false;
  const send = (command, value) => ipcRenderer.send("cinema:command", command, value);

  function clock(time) {
    const seconds = Math.floor(Math.max(0, time));
    const pad = n => String(n).padStart(2, "0");
    const mins = Math.floor(seconds / 60);
    return (mins >= 60 ? Math.floor(mins / 60) + ":" + pad(mins % 60) : mins) + ":" + pad(seconds % 60);
  }

  function showControls(visible) {
    if (visible === !stage.classList.contains("quiet")) return;
    stage.classList.toggle("quiet", !visible);
    send("controls", visible);
  }

  function updateControls() {
    clearTimeout(hideTimer);
    if (overBar || overToolbar || !sheet.hidden || dragging || adjustingVolume || keyboardNavigation) {
      showControls(true);
    } else if (!stage.classList.contains("quiet")) {
      hideTimer = setTimeout(() => showControls(false), 350);
    }
  }

  ipcRenderer.on("cinema:toolbar", (_event, hovering) => {
    overToolbar = hovering;
    updateControls();
  });

  function describe(id, label, key) {
    const button = byId(id);
    button.title = label + " (" + key + ")";
    button.setAttribute("aria-label", label);
  }

  function showPosition(seconds) {
    byId("elapsed").textContent = clock(seconds);
    position.setAttribute("aria-valuetext", clock(seconds) + " di " + clock(position.max));
    const remaining = state.duration - seconds;
    byId("finish").hidden = !Number.isFinite(remaining) || remaining <= 0;
    if (byId("finish").hidden) return;
    const rate = state.playbackRate > 0 ? state.playbackRate : 1;
    const end = new Date(Date.now() + remaining * 1000 / rate);
    byId("finishTime").textContent = finishClock.format(end);
  }

  ipcRenderer.on("cinema:state", (_event, current) => {
    if (state?.original !== current.original || state?.fullscreen !== current.fullscreen) {
      clearTimeout(hideTimer);
      overBar = overToolbar = keyboardNavigation = false;
      sheet.hidden = true;
      languages.setAttribute("aria-expanded", "false");
      showControls(false);
    }
    state = current;
    byId("restore").hidden = !state.original;
    stage.hidden = state.original;
    if (state.original) return;
    stage.classList.toggle("fullscreen", state.fullscreen);
    stage.classList.toggle("playing", !state.paused);
    describe("play", state.paused ? "Riproduci" : "Pausa", "Spazio");
    describe("fullscreen", state.fullscreen ? "Esci da schermo intero" : "Schermo intero", "F");
    position.max = state.duration;
    byId("duration").textContent = clock(state.duration);
    if (!dragging) position.value = state.seconds;
    // The player sends a fresh sample every second, including while paused.
    showPosition(dragging ? position.valueAsNumber : state.seconds);
    const silent = state.muted || state.volume === 0;
    byId("mute").classList.toggle("muted", silent);
    describe("mute", silent ? "Attiva audio" : "Disattiva audio", "M");
    if (!adjustingVolume && !volumeTimer && feedback.hidden) volume.value = state.muted ? 0 : state.volume;
  });

  const mark = byId("mark");
  const next = byId("next");
  const autoNext = byId("autoNext");
  autoNext.onclick = () => send("auto-next", autoNext.getAttribute("aria-checked") !== "true");
  mark.onclick = () => send("mark");
  next.onclick = () => send("next");
  ipcRenderer.on("cinema:actions", (_event, actions) => {
    mark.hidden = !actions;
    next.hidden = !actions?.next;
    autoNext.hidden = next.hidden;
    autoNext.setAttribute("aria-checked", String(actions?.autoNext === true));
    if (!actions) return;
    mark.disabled = actions.saved || actions.busy;
    mark.querySelector("span").textContent = actions.saved ? "Segnato come visto"
      : actions.waiting ? "In attesa…" : actions.busy ? "Salvataggio…"
      : actions.error ? "Riprova il salvataggio" : "Segna come visto";
    next.disabled = actions.busy;
    next.title = actions.next;
  });

  function closeMenu() {
    sheet.hidden = true;
    languages.setAttribute("aria-expanded", "false");
    updateControls();
  }

  languages.onclick = () => {
    if (!sheet.hidden) return closeMenu();
    sheet.hidden = false;
    languages.setAttribute("aria-expanded", "true");
    for (const label of sheet.querySelectorAll("label")) label.hidden = true;
    byId("status").hidden = false;
    byId("status").textContent = "Ricerca delle tracce…";
    updateControls();
    send("tracks");
  };
  byId("close").onclick = closeMenu;
  byId("original").onclick = () => { closeMenu(); send("original", true); };
  byId("restore").onclick = () => send("original", false);

  function setTracks(id, names, selected) {
    const select = byId(id);
    select.replaceChildren();
    select.parentElement.hidden = !names?.length;
    if (!names?.length) return;
    names.forEach((name, i) => select.add(new Option(name, String(i))));
    select.selectedIndex = selected;
    select.onchange = () => send(id, select.selectedIndex);
  }

  ipcRenderer.on("cinema:tracks", (_event, tracks) => {
    if (sheet.hidden) return;
    setTracks("audio", tracks?.audio, tracks?.audioIndex);
    setTracks("subtitles", tracks?.subtitles, tracks?.subtitleIndex);
    byId("status").hidden = !tracks?.notice && Boolean(tracks?.audio?.length || tracks?.subtitles?.length);
    byId("status").textContent = tracks?.notice || "Per le tracce disponibili apri i comandi del player originale.";
  });

  // Keep the first click pending so a double click can go fullscreen without pausing.
  surface.onmousedown = event => {
    if (event.button === 0 && event.detail === 2) clearTimeout(singleClick);
  };
  surface.onclick = event => {
    clearTimeout(singleClick);
    singleClick = null;
    if (!sheet.hidden) return closeMenu();
    if (event.detail === 2) return;
    singleClick = setTimeout(() => {
      singleClick = null;
      send("toggle");
    }, 320);
  };
  surface.ondblclick = () => {
    clearTimeout(singleClick);
    singleClick = null;
    send("fullscreen");
  };
  // Some mice deliver Back through Chromium instead of the Windows app command.
  window.addEventListener("mouseup", event => {
    if (event.button !== 3) return;
    event.preventDefault();
    clearTimeout(singleClick);
    send("back");
  }, true);

  stage.onpointermove = event => {
    keyboardNavigation = false;
    overToolbar = false;
    overBar = event.clientY >= actionRow.getBoundingClientRect().top - 6;
    stage.classList.remove("idle");
    clearTimeout(cursorTimer);
    cursorTimer = setTimeout(() => stage.classList.add("idle"), 900);
    updateControls();
  };
  stage.onpointerleave = () => {
    overBar = false;
    updateControls();
  };
  stage.addEventListener("pointerdown", event => {
    keyboardNavigation = false;
    if (event.target === surface) return;
    if (!sheet.contains(event.target) && !languages.contains(event.target)) closeMenu();
    updateControls();
  });
  byId("play").onclick = () => send("toggle");
  byId("backward").onclick = () => send("skip", -10);
  byId("forward").onclick = () => send("skip", 10);
  byId("fullscreen").onclick = () => send("fullscreen");
  byId("mute").onclick = () => {
    if (state.volume === 0) send("volume", 0.5);
    else send("mute");
  };
  position.onpointerdown = () => { dragging = true; };
  position.oninput = () => showPosition(position.valueAsNumber);
  position.onchange = () => send("seek", position.valueAsNumber);
  volume.onpointerdown = () => { adjustingVolume = true; };
  let volumeTimer;
  let requestedLevel;
  volume.oninput = () => {
    requestedLevel = volume.valueAsNumber;
    if (volumeTimer) return;
    volumeTimer = setTimeout(() => {
      volumeTimer = null;
      send("volume", requestedLevel);
    }, 40);
  };
  let feedbackTimer;
  const feedback = byId("levelFeedback");
  function changeLevel(direction) {
    if (adjustingVolume || dragging) return;
    const percent = Math.max(0, Math.min(100, Math.round(volume.valueAsNumber * 100) + 5 * direction));
    volume.value = percent / 100;
    volume.oninput();
    feedback.textContent = "Volume " + percent + "%";
    feedback.hidden = false;
    clearTimeout(feedbackTimer);
    feedbackTimer = setTimeout(() => feedback.hidden = true, 950);
  }
  function canChangeLevel(event) {
    return state && !state.original && sheet.hidden && !event.ctrlKey && !event.metaKey && !event.altKey && !event.shiftKey;
  }
  stage.addEventListener("wheel", event => {
    if (!canChangeLevel(event) || !event.deltaY || Math.abs(event.deltaX) > Math.abs(event.deltaY)) return;
    event.preventDefault();
    changeLevel(event.deltaY < 0 ? 1 : -1);
  }, { passive: false });
  window.addEventListener("keydown", event => {
    if (!canChangeLevel(event) || !["ArrowUp", "ArrowDown"].includes(event.key)) return;
    event.preventDefault();
    changeLevel(event.key === "ArrowUp" ? 1 : -1);
  });

  function releaseSlider() {
    if (!dragging && !adjustingVolume) return;
    dragging = adjustingVolume = false;
    updateControls();
  }
  window.addEventListener("pointerup", releaseSlider);
  window.addEventListener("pointercancel", releaseSlider);
  window.addEventListener("blur", releaseSlider);

  window.addEventListener("keydown", event => {
    if (!state || state.original || event.altKey || event.ctrlKey || event.metaKey) return;
    if (event.key === "Tab") {
      keyboardNavigation = true;
      updateControls();
      return;
    }
    if (event.key === "Escape") {
      if (!sheet.hidden) { closeMenu(); languages.focus(); }
      else if (state.fullscreen && !event.repeat) send("fullscreen");
      return;
    }
    if (!sheet.hidden || (event.target.matches("input") && event.key.startsWith("Arrow"))) return;
    if (event.code === "Space" && keyboardNavigation && event.target.matches("button")) return;
    const actions = {
      Space: "play", KeyK: "play", KeyF: "fullscreen", KeyM: "mute",
      ArrowLeft: "backward", ArrowRight: "forward",
    };
    const id = actions[event.code];
    if (!id) return;
    event.preventDefault();
    if (!event.repeat || event.key.startsWith("Arrow")) byId(id).click();
  });
}, { once: true });
