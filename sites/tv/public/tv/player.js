(() => {
  if (window.kitsuPlayback || window !== window.top) return;
  const prefix = "kitsustream-tv-progress:";
  const listeners = { progress: new Set(), finish: new Set() };
  const emit = (event, value) => listeners[event].forEach(fn => fn(value));
  const subscribe = (event, fn) => { listeners[event].add(fn); return () => listeners[event].delete(fn); };
  const uid = () => globalThis.crypto?.randomUUID?.() || Date.now() + "-" + Math.random();
  const read = owner => { try { return JSON.parse(localStorage.getItem(prefix + owner) || "[]"); } catch { return []; } };
  const write = (owner, entries) => localStorage.setItem(prefix + owner, JSON.stringify(entries));
  let finishOwner = null, active = null;
  const label = t => t.kind === "tv" ? t.title + " · S" + String(t.season).padStart(2,"0") + "E" + String(t.episode).padStart(2,"0") : t.title;
  const safeURL = value => { const url = new URL(value); if (url.protocol !== "https:") throw Error("La sorgente deve usare HTTPS."); return url; };
  const button = (text, action, primary = false) => {
    const b = document.createElement("button"); b.type = "button"; b.textContent = text; b.className = primary ? "tv-primary" : ""; b.onclick = action; return b;
  };
  function save(s) {
    if (!s.tracking || !s.video || s.completed || s.request || !s.started || !s.resumeReady) return;
    const seconds = Math.floor(s.video.currentTime);
    if (!Number.isFinite(seconds) || seconds < 1 || seconds === s.saved) return;
    const { owner, target } = s.tracking;
    const key = target.kind === "movie" ? "movie:" + target.tmdbId : "tv:" + [target.tmdbId,target.season,target.episode].join(":");
    try {
      write(owner, [...read(owner).filter(e => e.key !== key), {key, revision:uid(), target, seconds, timestamp:Date.now()}]);
      s.saved = seconds; emit("progress");
    } catch { s.status.textContent = "Memoria locale non disponibile: minutaggio non salvato."; }
  }
  async function getNext(s) {
    const t = s.tracking?.target;
    if (t?.kind !== "tv") return;
    try {
      const r = await fetch("/api/tmdb/tv/" + t.tmdbId, {signal:AbortSignal.timeout(7000)});
      if (!r.ok) return;
      const data = await r.json();
      const seasons = data.seasons.filter(x => x.season_number > 0 && x.episode_count > 0).sort((a,b) => a.season_number-b.season_number);
      let season=t.season, episode=t.episode+1;
      if (episode > (seasons.find(x => x.season_number === season)?.episode_count || 0)) {
        season=seasons.find(x => x.season_number > season)?.season_number; episode=1;
      }
      const aired=data.last_episode_to_air;
      if (!season || !aired || season > aired.season_number || (season === aired.season_number && episode > aired.episode_number)) return;
      const w=await fetch("/api/watch-url?" + new URLSearchParams({kind:"tv",tmdbId:t.tmdbId,season,episode}), {signal:AbortSignal.timeout(7000)});
      if (!w.ok) return;
      const {url}=await w.json(); safeURL(url);
      if (active !== s) return;
      s.next={url,target:{...t,season,episode}}; refresh(s);
      if (s.completed && !s.dismissed) prompt(s,"next");
    } catch {}
  }
  function refresh(s) {
    s.mark.hidden = !s.tracking || s.tracking.owner !== finishOwner;
    s.mark.disabled = !!s.request || s.completed;
    s.mark.textContent = s.completed ? "✓ Visto" : "Segna come visto";
    s.nextButton.hidden = !s.next;
    s.nextButton.disabled = !!s.request;
    if (s.next) s.nextButton.textContent = "Successivo › S" + String(s.next.target.season).padStart(2,"0") + "E" + String(s.next.target.episode).padStart(2,"0");
    s.play.textContent = !s.video || s.video.paused ? "▶ Riproduci" : "Ⅱ Pausa";
  }
  function prompt(s, mode) {
    s.prompt.replaceChildren(); s.prompt.hidden=false;
    const title=document.createElement("strong");
    title.textContent = {offer:"Segnare come visto?",busy:"Salvataggio in corso…",retry:"Salvataggio non riuscito",saved:"Segnato come visto",next:"Segnato come visto"}[mode];
    s.prompt.append(title, button("×", () => {s.prompt.hidden=true; s.dismissed=true; s.back.focus();}));
    if (mode === "offer" || mode === "retry") s.prompt.append(button(mode === "retry" ? "Riprova" : "Segna come visto", () => complete(s), true));
    if (mode === "next") s.prompt.append(button("Prossimo episodio", () => advance(s), true));
    if (mode !== "busy") s.prompt.append(button("Più tardi", () => {s.prompt.hidden=true; s.dismissed=true; s.back.focus();}));
    s.prompt.querySelector("button")?.focus();
  }
  function complete(s) {
    if (!s.tracking || s.tracking.owner !== finishOwner || s.request || s.completed) return;
    save(s); s.request=uid(); refresh(s); prompt(s,"busy");
    const id=s.request;
    emit("finish",{requestId:id,owner:s.tracking.owner,target:s.tracking.target});
    setTimeout(() => {if(active===s && s.request===id){s.request=null;refresh(s);prompt(s,"retry");}},30000);
  }
  function close() {
    const s=active; if(!s) return;
    save(s); clearInterval(s.timer); s.video?.pause();
    if(document.fullscreenElement === s.root) document.exitFullscreen().catch(()=>{});
    s.root.remove(); active=null; s.previous?.focus(); window.KitsuTvNavigation?.sync();
  }
  function advance(s) {
    if (!s.next || s.request) return;
    const next=s.next, owner=s.tracking.owner; close(); open({url:next.url,tracking:{owner,target:next.target}});
  }
  function open(request) {
    const url=safeURL(request.url); if(active) close();
    const root=document.createElement("section"); root.className="tv-player"; root.setAttribute("role","dialog"); root.setAttribute("aria-modal","true"); root.setAttribute("aria-label","Player KitsuStream");
    const toolbar=document.createElement("div"); toolbar.className="tv-player-toolbar"; toolbar.setAttribute("data-tv-row","");
    const area=document.createElement("div"); area.className="tv-player-area";
    const statusBar=document.createElement("div"); statusBar.className="tv-player-status";
    const status=document.createElement("span"); status.setAttribute("role","status"); statusBar.append(status);
    const panel=document.createElement("div"); panel.className="tv-player-prompt"; panel.hidden=true;
    const s={root, status, prompt:panel, tracking:request.tracking, previous:document.activeElement, started:false, resumeReady:!request.startAt, saved:0, completed:false, dismissed:false};
    active=s;
    const direct=/\.(mp4|webm|ogv|ogg|mov|m3u8)$/i.test(url.pathname);
    if (direct) {
      const v=document.createElement("video"); s.video=v; v.controls=true; v.playsInline=true; v.preload="metadata"; v.src=url.href;
      v.addEventListener("loadedmetadata",()=>{if(request.startAt && request.startAt<v.duration){v.currentTime=request.startAt;} s.resumeReady=true;});
      v.addEventListener("playing",()=>{s.started=true;refresh(s);}); v.addEventListener("pause",()=>{save(s);refresh(s);});
      v.addEventListener("timeupdate",()=>{if(!s.completed && !s.dismissed && panel.hidden && s.tracking?.owner===finishOwner && Number.isFinite(v.duration) && v.duration>0 && v.currentTime/v.duration>=.95) prompt(s,"offer");});
      v.addEventListener("error",()=>{status.textContent="Il browser non riesce a riprodurre questo formato. Apri la sorgente originale.";});
      area.append(v);
    } else {
      const frame=document.createElement("iframe"); frame.src=url.href; frame.title="Player della sorgente video"; frame.tabIndex=0; frame.allow="autoplay; fullscreen; encrypted-media; picture-in-picture"; frame.allowFullscreen=true; frame.referrerPolicy="strict-origin-when-cross-origin"; frame.sandbox="allow-scripts allow-same-origin allow-presentation allow-forms"; area.append(frame);
      status.textContent="Player esterno: usa i controlli della sorgente. Il browser non può leggere il minutaggio di un iframe esterno.";
    }
    const seek = delta => {if(s.video && Number.isFinite(s.video.duration)) s.video.currentTime=Math.max(0,Math.min(s.video.duration,s.video.currentTime+delta));};
    s.back=button("‹ Indietro",close);
    const rewind=button("−10 s",()=>seek(-10)); rewind.disabled=!s.video;
    s.play=button("▶ Riproduci",()=>{if(s.video) s.video.paused?s.video.play().catch(()=>{status.textContent="Premi Riproduci nel video.";}):s.video.pause();},true); s.play.disabled=!s.video;
    const forward=button("+10 s",()=>seek(10)); forward.disabled=!s.video;
    const full=button("Schermo intero",()=>{if(document.fullscreenElement) document.exitFullscreen().catch(()=>{});else if(root.requestFullscreen) root.requestFullscreen().catch(()=>{status.textContent="Schermo intero non disponibile.";});});
    s.mark=button("Segna come visto",()=>{s.dismissed=false;prompt(s,"offer");}); s.nextButton=button("Prossimo episodio",()=>advance(s),true);
    toolbar.append(s.back,rewind,s.play,forward,full,s.mark,s.nextButton);
    const external=document.createElement("a"); external.href=url.href; external.target="_blank"; external.rel="noopener noreferrer"; external.textContent="Apri sorgente ↗";
    statusBar.append(external);
    root.append(toolbar,area,statusBar,panel); document.body.append(root); refresh(s); s.back.focus();
    s.timer=setInterval(()=>save(s),15000); void getNext(s);
  }
  window.kitsuPlayback={
    open:async request=>open(request),
    read:async owner=>read(owner),
    acknowledge:async(owner,key,revision)=>write(owner,read(owner).filter(e=>e.key!==key || e.revision!==revision)),
    onChange:fn=>subscribe("progress",fn),
    setFinishOwner:async owner=>{finishOwner=owner;if(active)refresh(active);},
    onFinishRequest:fn=>subscribe("finish",fn),
    replyToFinish:async(id,result)=>{
      const s=active;if(!s || s.request!==id)return;s.request=null;s.completed=!!result.ok;
      if(result.ok && result.next) {safeURL(result.next.url);s.next=result.next;}
      refresh(s); if(!s.dismissed)prompt(s,result.ok?(s.next?"next":"saved"):"retry");
    }
  };
  addEventListener("pagehide",()=>{if(active)save(active);});
  addEventListener("keydown",event=>{
    if(!active)return;
    if(["Escape","BrowserBack","GoBack"].includes(event.key)){event.preventDefault();event.stopImmediatePropagation();if(!active.prompt.hidden){active.prompt.hidden=true;active.dismissed=true;active.back.focus();}else close();}
  },true);
})();
