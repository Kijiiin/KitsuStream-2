const query = new URLSearchParams(location.search);
const saved = query.get("saved") === "true";
const busy = query.get("busy") === "true";
const next = query.get("next");

function addControl({ label, route, kind, icon, detail }) {
  const control = document.createElement(route ? "a" : "span");
  control.className = "action action--" + kind;
  if (route) control.href = "https://kitsustream.invalid/" + route;
  else if (busy) control.setAttribute("aria-disabled", "true");
  const symbol = document.createElement("span");
  symbol.className = "action-symbol";
  symbol.setAttribute("aria-hidden", "true");
  symbol.textContent = icon;
  const text = document.createElement("span");
  text.className = "action-text";
  text.textContent = label;
  if (detail) {
    const subtitle = document.createElement("small");
    subtitle.textContent = detail;
    text.append(subtitle);
  }
  if (kind === "next") control.append(text, symbol);
  else control.append(symbol, text);
  document.getElementById("actions").append(control);
}

addControl({
  label: saved ? "Segnato come visto" : "Segna come visto",
  route: saved ? null : "open",
  kind: "mark",
  icon: "✓",
});
if (next) addControl({ label: "Prossimo episodio", route: busy ? null : "next", kind: "next", icon: "›", detail: next });
