const query = new URLSearchParams(location.search);
const label = query.get("label") ?? "";
const states = {
  offer: ["Segnare come visto?", "", [["Segna come visto", "confirm"], ["Più tardi", "dismiss"]]],
  busy: ["Salvataggio in corso…", "", []],
  waiting: ["Salvataggio in attesa", "In attesa di una risposta dal sito.", [["Chiudi", "dismiss"]]],
  retry: ["Salvataggio non riuscito", "Puoi riprovare senza perdere il minutaggio.", [["Riprova", "confirm"], ["Chiudi", "dismiss"]]],
  next: ["Segnato come visto", label, [["Prossimo episodio", "next"], ["Più tardi", "dismiss"]]],
  saved: ["Segnato come visto", "", [["Chiudi", "dismiss"]]],
};
const mode = query.get("mode");
const [title, subtitle, actions] = Object.hasOwn(states, mode) ? states[mode] : states.offer;
document.getElementById("title").textContent = title;
const detail = document.getElementById("subtitle");
detail.textContent = subtitle;
detail.hidden = !subtitle;
if (mode === "retry") document.getElementById("symbol").textContent = "!";
if (mode === "busy" || mode === "waiting") document.getElementById("symbol").textContent = "…";
for (const [text, action] of actions) {
  const link = document.createElement("a");
  link.textContent = text;
  link.href = "https://kitsustream.invalid/" + action;
  link.className = "prompt-action prompt-action--" + (action === "dismiss" ? "quiet" : "primary");
  if (action === "next") {
    const arrow = document.createElement("span");
    arrow.textContent = "›";
    arrow.setAttribute("aria-hidden", "true");
    link.append(arrow);
  }
  document.getElementById("actions").append(link);
}
