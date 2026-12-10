const { contextBridge, ipcRenderer } = require("electron");

if (location.origin === "https://kitsu-stream-2.vercel.app") {
  contextBridge.exposeInMainWorld("kitsuPlayback", {
    open: (request) => ipcRenderer.invoke("playback:open", request),
    read: (owner) => ipcRenderer.invoke("playback:read", owner),
    acknowledge: (owner, key, revision) => ipcRenderer.invoke("playback:ack", owner, key, revision),
    setFinishOwner: (owner) => ipcRenderer.invoke("playback:finish-owner", owner),
    onFinishRequest: (listener) => {
      const notify = (_event, request) => listener(request);
      ipcRenderer.on("playback:finish-request", notify);
      return () => ipcRenderer.removeListener("playback:finish-request", notify);
    },
    replyToFinish: (id, result) => ipcRenderer.invoke("playback:finish-result", id, result),
    onChange: (listener) => {
      const notify = () => listener();
      ipcRenderer.on("playback:changed", notify);
      return () => ipcRenderer.removeListener("playback:changed", notify);
    },
  });

  function installVibraVidButton() {
    const button = document.createElement("button");
    button.id = "kitsustream-vibravid-btn";
    button.type = "button";
    button.className = "btn btn-primary";
    button.textContent = "⌕ Cerca su VibraVid";
    button.title = "Cerca questo titolo in VibraVid";
    let enabled = false;
    let updated = false;
    let frame = 0;

    function findActions(detail) {
      for (const candidate of detail.querySelectorAll(".row")) {
        const controls = Array.from(candidate.querySelectorAll("button"));
        const trailer = controls.find((control) => /^guarda il trailer$/i.test(control.textContent.trim()));
        if (trailer) return { row: trailer.parentElement, trailer };
        if (controls.some((control) => /^(sposta in cartella|cartella:)/i.test(control.textContent.trim()))) {
          return { row: candidate, trailer: null };
        }
      }
      return null;
    }

    function sync() {
      if (!enabled || !/^\/(film|serie)\/\d+\/?$/.test(location.pathname)) {
        button.remove();
        return;
      }

      const detail = document.querySelector(".detail-text");
      const actions = detail?.querySelector("h1")?.textContent.trim() && findActions(detail);
      if (!actions) {
        button.remove();
      } else if (actions.trailer) {
        if (actions.trailer.nextElementSibling !== button) actions.trailer.after(button);
      } else if (actions.row.firstElementChild !== button) {
        actions.row.prepend(button);
      }
    }

    function schedule() {
      if (frame) return;
      frame = requestAnimationFrame(() => { frame = 0; sync(); });
    }

    button.addEventListener("click", (event) => {
      if (!event.isTrusted || !enabled || !button.isConnected) return;
      const title = document.querySelector(".detail-text h1")?.textContent.trim();
      if (title) void ipcRenderer.invoke("vibravid:open", title).catch(() => {});
    });
    ipcRenderer.on("vibravid:changed", (_event, state) => {
      updated = true;
      enabled = state === true;
      schedule();
    });
    void ipcRenderer.invoke("vibravid:enabled").then((state) => {
      if (!updated) enabled = state === true;
      schedule();
    }).catch(() => {});
    new MutationObserver(schedule).observe(document.documentElement, { childList: true, subtree: true });
    addEventListener("popstate", schedule);
  }

  window.addEventListener("DOMContentLoaded", installVibraVidButton, { once: true });

}
