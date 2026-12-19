;(() => {
  if (window !== window.top || !window.kitsuUpdates) return;
  const api = window.kitsuUpdates;
  function install() {
    const button = document.createElement("button");
    const menu = document.createElement("button");
    button.type = menu.type = "button";
    button.dataset.tvAction = "updates";
    button.className = "btn btn-outline btn-sm";
    button.onclick = menu.onclick = () => api.open().catch(()=>{});
    let next = "", scheduled = false;
    function draw() {
      scheduled = false;
      const label = next ? "Aggiorna a " + next : "Aggiornamenti";
      const nav = document.querySelector(".header-inner .nav");
      const profile = document.querySelector("#mobile-profile-menu") ||
        document.querySelector(".header-inner .menu-who")?.parentElement;
      const tools = document.querySelector(".mobile-top");
      if (profile && menu.parentElement !== profile) profile.insertBefore(menu, profile.querySelector("button"));
      if (menu.textContent !== label) menu.textContent = label;
      if (nav) {
        const text = next ? "Aggiorna" : "Aggiornamenti";
        if (button.textContent !== text) button.textContent = text;
        if (button.parentElement !== nav) nav.append(button);
      } else if (tools) {
        if (button.textContent !== "↻") {
          button.className = "mobile-downloads";
          button.textContent = "↻";
          button.style.cssText = "position:relative;flex:none;margin-left:0;font:24px/1 sans-serif;cursor:pointer";
          const css=document.createElement("style");
          css.textContent=".mobile-top:has([data-tv-action=updates]){gap:6px}.mobile-top [data-tv-action=updates][data-new]::after{content:'';position:absolute;right:3px;top:3px;width:9px;height:9px;border-radius:50%;background:#ffb48a}@media(max-width:375px){.mobile-top:has([data-tv-action=updates]) .mobile-logo{font-size:17px}.mobile-top:has([data-tv-action=updates]) .mobile-logo svg{width:24px}}@media(max-width:330px){.mobile-top:has([data-tv-action=updates]) .mobile-logo svg{display:none}}";
          document.head.append(css);
        }
        const library = tools.querySelector(".mobile-downloads:not([data-tv-action])");
        if (library && library.nextElementSibling !== button) library.after(button);
        else if (!library && button.parentElement!==tools) tools.append(button);
      }
      button.title = label;
      button.setAttribute("aria-label",label);
      button.toggleAttribute("data-new",!!next);
      button.style.backgroundColor = next ? "#553872" : "";
    }
    function sync(data) { next = data?.version || ""; draw(); }
    api.subscribe(sync);
    api.state().then(sync).catch(()=>{});
    new MutationObserver(()=>{
      if (!scheduled) { scheduled=true; requestAnimationFrame(draw); }
    }).observe(document.body,{childList:true,subtree:true});
    draw();
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded",install,{once:true});
  else install();
})();
