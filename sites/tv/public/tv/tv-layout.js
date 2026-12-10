(() => {
  if (window !== window.top || window.KitsuTvNavigation) return;
  function start() {
    if (!window.KitsuRemoteEngine) { setTimeout(start, 100); return; }
    if (window.KitsuTvNavigation) return;
    document.documentElement.classList.add('kitsu-tv');
    const style = document.createElement('style');
    style.textContent = "html.kitsu-tv {\n  --tv-edge: clamp(32px, 5vw, 112px);\n  --tv-content: 1760px;\n  --tv-focus: #f5e1ff;\n  scroll-padding-top: 144px;\n  scroll-padding-bottom: 48px;\n}\nhtml.kitsu-tv body { padding-bottom: 0; font-size: 17px; }\n.kitsu-tv .container { max-width: var(--tv-content); width: 100%; padding-inline: var(--tv-edge); }\n.kitsu-tv .page { gap: 34px; padding-block: 27px 48px; }\n.kitsu-tv .page-title { font-size: clamp(35px, 4vw, 62px); }\n.kitsu-tv .section-head h2, .kitsu-tv h2 { font-size: clamp(24px, 2.5vw, 37px); }\n.kitsu-tv .mobile-header { position: sticky; top: 0; padding: 0; }\n.kitsu-tv .mobile-top { min-height: 66px; }\n.kitsu-tv .mobile-logo { font-size: 28px; }\n.kitsu-tv .mobile-account { min-width: 48px; min-height: 48px; font-size: 17px; }\n.kitsu-tv .mobile-nav { position: sticky; top: 66px; bottom: auto; padding: 0; box-shadow: none; background: #1c1628; }\n.kitsu-tv .mobile-nav-inner { min-height: auto; width: 100%; max-width: var(--tv-content); padding: 7px var(--tv-edge); gap: 12px; }\n.kitsu-tv .mobile-nav a { min-height: 47px; display: flex; justify-content: center; align-items: center; gap: 8px; padding: 4px; font-size: 16px; }\n.kitsu-tv .mobile-nav-icon { width: 27px; height: 25px; }\n.kitsu-tv .mobile-nav a[aria-current=\"page\"] { background: #44305d; color: #fff3ff; }\n.kitsu-tv .mobile-nav a[aria-current=\"page\"] .mobile-nav-icon { background: transparent; }\n.kitsu-tv .mobile-profile .menu { z-index: 90; min-width: 230px; }\n.kitsu-tv .mobile-header:focus-within { z-index: 60; }\n.kitsu-tv .menu button, .kitsu-tv .menu a { min-height: 45px; font-size: 16px; }\n.kitsu-tv .btn, .kitsu-tv .chip, .kitsu-tv .pill,\n.kitsu-tv .input, .kitsu-tv .seg > *, .kitsu-tv .side-btn { min-height: 45px; font-size: 16px; }\n.kitsu-tv .input, .kitsu-tv textarea { scroll-margin-block: 30px; }\n.kitsu-tv .card-title { font-size: clamp(14px, 1.4vw, 20px); line-height: 1.3; }\n.kitsu-tv .card-sub { font-size: 13px; overflow-wrap: anywhere; }\n.kitsu-tv .check, .kitsu-tv .heart { min-width: 40px; min-height: 40px; }\n.kitsu-tv .grid { grid-template-columns: repeat(auto-fill, minmax(clamp(132px, 13vw, 206px), 1fr)) !important; gap: 22px 16px !important; }\n.kitsu-tv .rail { margin-inline: -8px; padding-inline: 8px; padding-block: 10px 12px; gap: 16px; scroll-padding-inline: 8px; }\n.kitsu-tv .rail > * { flex-basis: clamp(132px, 15vw, 213px); }\n.kitsu-tv .section, .kitsu-tv .card, .kitsu-tv .ep-row, .kitsu-tv .list-box { min-width: 0; }\n.kitsu-tv .feature-slide { min-height: clamp(290px, 48vh, 550px); }\n.kitsu-tv .feature-content { padding-inline: clamp(24px, 5vw, 80px); }\n.kitsu-tv .feature-content h2 { max-width: 18ch; font-size: clamp(38px, 5vw, 76px); }\n.kitsu-tv .feature-top h1, .kitsu-tv .feature-tabs button, .kitsu-tv .feature-position { font-size: 15px; }\n.kitsu-tv .hero-slide { min-height: 320px; }\n.kitsu-tv .detail-inner { gap: 36px; align-items: center; min-height: min(390px, 60vh); }\n.kitsu-tv .detail-poster { width: clamp(144px, 19vw, 255px); }\n.kitsu-tv .detail-text { flex: 1 1 350px; }\n.kitsu-tv .detail-text h1 { font-size: clamp(36px, 5vw, 70px); }\n.kitsu-tv .detail-text .overview { max-width: 70ch; font-size: 18px; }\n.kitsu-tv .detail-text .meta > span { font-size: 15px; }\n.kitsu-tv .ep-grid { grid-template-columns: repeat(auto-fit, minmax(min(100%, 340px), 1fr)) !important; }\n.kitsu-tv .ep-row { display: flex; flex-wrap: wrap; align-items: center; gap: 12px; }\n.kitsu-tv .ep-row > .still { display: grid; flex-basis: 110px; }\n.kitsu-tv .ep-row > .info { flex: 1 1 230px; }\n.kitsu-tv .ep-row > :is(button, a) { flex-shrink: 0; }\n.kitsu-tv .split { display: grid; grid-template-columns: minmax(155px, 23%) minmax(0, 1fr); align-items: start; gap: 20px; }\n.kitsu-tv .split > .main, .kitsu-tv .split > aside { min-width: 0; }\n.kitsu-tv .auth { width: 100%; max-width: 880px; margin-inline: auto; }\n.kitsu-tv .auth-form { max-width: 720px; margin-inline: auto; }\n.kitsu-tv .mobile-auth-panel { width: 100%; }\n.kitsu-tv .overlay { padding: clamp(24px, 4vw, 64px); }\n.kitsu-tv .dialog, .kitsu-tv .drawer { overscroll-behavior: contain; scroll-padding-block: 14px; }\n.kitsu-tv .dialog { max-height: min(90vh, 850px); }\n.kitsu-tv .mobile-search.search, .kitsu-tv .search input { min-height: 48px; font-size: 17px; }\n.kitsu-tv .poster:hover { transform: none; }\n.kitsu-tv :is(a, button, input, select, textarea, summary, [tabindex]):focus-visible {\n  outline: 5px solid var(--tv-focus) !important;\n  outline-offset: 2px;\n  box-shadow: 0 0 0 3px #160d1e, 0 0 18px 4px #d490f669;\n}\n.kitsu-tv :is(.poster, .mobile-nav a):focus-visible { outline-offset: -5px; }\n.kitsu-tv .rail :is(a, button, [tabindex]) { scroll-margin-inline: 8px; }\n@media (max-width: 820px) {\n  .kitsu-tv { --tv-edge: 29px; }\n  .kitsu-tv .ep-row > .still { display: none; }\n}\n\n.kitsu-tv [data-tv-focus] {\n  outline: 5px solid #fff0ff !important;\n  outline-offset: 3px;\n  box-shadow: 0 0 0 2px #1a1127, 0 0 20px #c784f5a6;\n}\n.kitsu-tv :is(.mobile-nav a,.poster)[data-tv-focus] { outline-offset: -5px; }\n.kitsu-tv .rail { scroll-margin-block: 145px 34px; padding-block: 14px; }\n.kitsu-tv .heart,\n.kitsu-tv :is(.hero-track,.feature-track) button[aria-pressed][aria-label^=\"Salva \"],\n.kitsu-tv :is(.hero-track,.feature-track) button[aria-pressed][aria-label^=\"Rimuovi \"] {\n  display: none !important;\n}";
    document.head.append(style);
    const remote = KitsuRemoteEngine.createRemote(document.body, {remember:true});
    window.KitsuTvNavigation = remote;
    remote.sync();
    addEventListener('popstate', () => requestAnimationFrame(() => remote.sync()));
    // Browser TV: usa gli eventi del telecomando anche con nomi o codici legacy.
    const directions = {
      ArrowLeft:'left', Left:'left', DPadLeft:'left', DPAD_LEFT:'left',
      ArrowRight:'right', Right:'right', DPadRight:'right', DPAD_RIGHT:'right',
      ArrowUp:'up', Up:'up', DPadUp:'up', DPAD_UP:'up',
      ArrowDown:'down', Down:'down', DPadDown:'down', DPAD_DOWN:'down'
    };
    const legacy = {37:'left',38:'up',39:'right',40:'down'};
    const android = {19:'up',20:'down',21:'left',22:'right'};
    const okKeys = new Set(['Enter','Select','Accept','OK','DPadCenter','DPAD_CENTER','NumpadEnter']);
    const backKeys = new Set(['BrowserBack','GoBack','Back']);
    const editing = el => el?.matches?.('input:not([type=button]):not([type=submit]):not([type=checkbox]):not([type=radio]),textarea,select,[contenteditable=true]');
    const debug = new URLSearchParams(location.search).get('tvdebug') === '1';
    let info, count = 0, lastKey = 'nessun tasto ricevuto';
    if (debug) {
      info = document.createElement('div');
      info.setAttribute('aria-hidden','true');
      Object.assign(info.style,{position:'fixed',bottom:'12px',left:'12px',padding:'12px',background:'#241832',border:'2px solid #e5ccff',color:'#fff',zIndex:'2147483647',font:'16px monospace',pointerEvents:'none',whiteSpace:'pre-wrap',maxWidth:'90vw'});
      document.body.append(info);
    }
    function report(event) {
      if (!info) return;
      if (event) { count++; lastKey = 'key=' + event.key + ' | code=' + event.code + ' | keyCode=' + (event.keyCode || event.which || 0); }
      info.textContent = 'KitsuStream TV · test telecomando\nTasti: ' + count + ' · ' + lastKey + '\nFocus: ' + (document.activeElement?.tagName || '-') + ' · ' + (document.activeElement?.getAttribute('aria-label') || document.activeElement?.textContent?.trim().slice(0,40) || '-') + '\nPremi le frecce e OK. Se il contatore resta a 0, cambia modalità nel browser.';
    }
    report();
    style.textContent += '\nhtml.kitsu-tv.kitsu-dpad, html.kitsu-tv.kitsu-dpad * { cursor: none !important; }';
    window.addEventListener('pointermove', event => {
      if (event.pointerType === 'mouse') document.documentElement.classList.remove('kitsu-dpad');
    }, {passive:true});
    window.addEventListener('keydown', event => {
      report(event);
      if (event.isComposing || event.altKey || event.ctrlKey || event.metaKey) return;
      const code = event.keyCode || event.which || 0;
      const unknown = !event.key || event.key === 'Unidentified' || event.key === 'Process';
      const direction = directions[event.key] || directions[event.code] || legacy[code] || (unknown ? android[code] : undefined);
      const ok = okKeys.has(event.key) || okKeys.has(event.code) || code === 13 || (unknown && (code === 23 || code === 66));
      const back = backKeys.has(event.key) || (unknown && (code === 4 || code === 461 || code === 10009));
      const consume = () => { event.preventDefault(); event.stopImmediatePropagation(); };
      if (back) {
        if (document.querySelector('.tv-player')) return; // il player gestisce il proprio Back/Escape
        if (remote.back()) consume();
        return;
      }
      if (editing(document.activeElement)) return; // conserva tastiera e input
      if (direction) {
        consume();
        document.documentElement.classList.add('kitsu-dpad');
        remote.move(direction);
        report();
      } else if (ok) {
        consume();
        document.documentElement.classList.add('kitsu-dpad');
        if (!event.repeat) remote.press();
        report();
      }
    }, true);
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start, {once:true});
  else start();
})();
