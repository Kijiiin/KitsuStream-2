const { ipcRenderer } = require("electron");
window.addEventListener("DOMContentLoaded", () => {
  const el = id => document.getElementById(id);
  const mb = (bytes = 0) => (bytes / 1e6).toLocaleString("it-IT", { maximumFractionDigits: 1 }) + " MB";
  const send = command => ipcRenderer.send("update:action", command);
  let command;
  el("primary").onclick = () => { if (command) send(command); };
  el("github").onclick = () => send("github");
  el("later").onclick = () => send("later");
  document.addEventListener("keydown", event => { if (event.key === "Escape") send("later"); });
  ipcRenderer.on("update:state", (_, s) => {
    const texts = {
      idle: ["Aggiornamenti", "Cerca aggiornamenti", "check", ""],
      checking: ["Controllo aggiornamenti…", "Attendi", "", "Verifico le release Windows su GitHub."],
      current: ["KitsuStream è aggiornato", "Controlla di nuovo", "check",
        "Hai già la versione più recente per Windows. L’app controllerà di nuovo in automatico."],
      available: ["Aggiornamento disponibile", "Scarica aggiornamento", "download",
        "Il download da GitHub è di " + mb(s.size) + ". Puoi continuare a usare KitsuStream mentre scarichi."],
      downloading: ["Download in corso", "Annulla", "cancel", "Puoi chiudere questa finestra. Il download continuerà in background."],
      ready: ["Aggiornamento pronto", "Installa e riavvia", "install",
        "File verificato. L’app salverà il punto di riproduzione, chiuderà il player e si riavvierà dopo l’installazione."],
      installing: ["Preparazione al riavvio…", "Attendi", "", "Verifico il file e avvio l’installazione."],
      error: ["Controllo non riuscito", "Riprova", "check", ""],
    };
    const [title, label, action, summary] = texts[s.phase];
    command = action;
    el("heading").textContent = title;
    el("symbol").classList.toggle("spin", !action);
    el("current").textContent = s.current;
    el("target").hidden = !s.version || ["checking","error"].includes(s.phase);
    el("version").textContent = s.version || "";
    el("meter").hidden = s.phase !== "downloading";
    if (!el("meter").hidden) {
      el("progress").value = s.bytes / s.size;
      el("received").textContent = mb(s.bytes) + " di " + mb(s.size);
      el("percent").textContent = Math.floor(s.bytes * 100 / s.size) + "%";
    }
    el("description").textContent = s.message || summary;
    el("description").classList.toggle("notice", Boolean(s.message));
    el("primary").textContent = label;
    el("primary").disabled = !command;
    el("later").hidden = s.phase === "installing";
    el("later").textContent = s.phase === "downloading" ? "Nascondi" : s.version ? "Più tardi" : "Chiudi";
  });
}, { once:true });
