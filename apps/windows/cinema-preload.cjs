const { ipcRenderer } = require("electron");

window.addEventListener("DOMContentLoaded", () => {
  const byId = id => document.getElementById(id);
  const stage = byId("stage");
  const surface = byId("surface");
  const position = byId("position");
  const volume = byId("volume");
  const sheet = byId("sheet");
  const languages = byId("languages");
  const query = new URLSearchParams(location.search);
  byId("title").textContent = query.get("title");
  byId("episode").textContent = query.get("episode");
  for (const icon of document.querySelectorAll("svg")) icon.setAttribute("aria-hidden", "true");

  let state;
  let hideTimer;
  let singleClick;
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

  function activity() {
    clearTimeout(hideTimer);
    stage.classList.remove("quiet");
    if (state?.paused || !sheet.hidden || dragging || adjustingVolume || keyboardNavigation) return;
    hideTimer = setTimeout(() => stage.classList.add("quiet"), 4800);
  }

  function describe(id, label, key) {
    const button = byId(id);
    button.title = label + " (" + key + ")";
    button.setAttribute("aria-label", label);
  }

  function showPosition(seconds) {
    byId("elapsed").textContent = clock(seconds);
    position.setAttribute("aria-valuetext", clock(seconds) + " di " + clock(position.max));
  }

  ipcRenderer.on("cinema:state", (_event, current) => {
    const changed = !state || state.paused !== current.paused || state.original !== current.original ||
      state.fullscreen !== current.fullscreen;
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
    if (!dragging) {
      position.value = state.seconds;
      showPosition(state.seconds);
    }
    const silent = state.muted || state.volume === 0;
    byId("mute").classList.toggle("muted", silent);
    describe("mute", silent ? "Attiva audio" : "Disattiva audio", "M");
    if (!adjustingVolume) volume.value = state.muted ? 0 : state.volume;
    if (changed) activity();
  });

  function closeMenu() {
    sheet.hidden = true;
    languages.setAttribute("aria-expanded", "false");
    activity();
  }

  languages.onclick = () => {
    if (!sheet.hidden) return closeMenu();
    sheet.hidden = false;
    languages.setAttribute("aria-expanded", "true");
    for (const label of sheet.querySelectorAll("label")) label.hidden = true;
    byId("status").hidden = false;
    byId("status").textContent = "Ricerca delle tracce…";
    activity();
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
    byId("status").hidden = Boolean(tracks?.audio?.length || tracks?.subtitles?.length);
    byId("status").textContent = "Per le tracce disponibili apri i comandi del player originale.";
  });

  // Only the uncovered video receives the gesture. Repeated button presses remain independent.
  surface.onclick = event => {
    clearTimeout(singleClick);
    singleClick = null;
    if (!sheet.hidden) return closeMenu();
    if (event.detail > 1) return;
    singleClick = setTimeout(() => {
      singleClick = null;
      if (stage.classList.contains("quiet")) activity();
      else {
        clearTimeout(hideTimer);
        stage.classList.add("quiet");
      }
    }, 300);
  };
  surface.ondblclick = () => {
    clearTimeout(singleClick);
    singleClick = null;
    send("fullscreen");
  };
  stage.onpointermove = event => {
    if (!singleClick && (event.movementX || event.movementY)) {
      keyboardNavigation = false;
      activity();
    }
  };
  stage.onfocusin = activity;
  stage.addEventListener("pointerdown", event => {
    keyboardNavigation = false;
    if (event.target === surface) return;
    clearTimeout(singleClick);
    singleClick = null;
    if (!sheet.contains(event.target) && !languages.contains(event.target)) closeMenu();
    activity();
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
  function releaseSlider() {
    if (!dragging && !adjustingVolume) return;
    dragging = adjustingVolume = false;
    activity();
  }
  window.addEventListener("pointerup", releaseSlider);
  window.addEventListener("pointercancel", releaseSlider);
  window.addEventListener("blur", releaseSlider);

  window.addEventListener("keydown", event => {
    if (!state || state.original || event.altKey || event.ctrlKey || event.metaKey) return;
    if (event.key === "Tab") {
      keyboardNavigation = true;
      activity();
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
    activity();
  });
}, { once: true });
