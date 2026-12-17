(() => {
  if(window!==window.top||window.KitsuTvNavigation)return;
  function start(){
    const style=document.createElement("style");
    style.textContent=`
      html:root {scroll-padding-top:80px;scroll-padding-bottom:28px;scroll-behavior:auto!important}
      html:root *, html:root *::after {scroll-behavior:auto!important;transition-duration:0s!important}
      html:root body {overflow-x:hidden}
      html:root .container {width:100%;max-width:1750px;padding-inline:3.3vw}
      html:root .header {background:#15122e;backdrop-filter:none}
      html:root .header-inner {gap:12px;padding-block:12px;flex-wrap:nowrap}
      html:root .header-inner .logo {font-size:0;gap:0;flex-shrink:0}
      html:root .header-inner .logo svg {width:36px;height:36px}
      html:root .header-inner .nav {order:0;flex:0 1 auto;width:auto;gap:3px;padding:6px;justify-content:flex-start;overflow-x:auto}
      html:root .nav a,html:root .nav button {font:600 clamp(14px,1.36vw,22px) var(--font-body,sans-serif);height:38px;display:flex;align-items:center;color:inherit;background:transparent;border:0;border-radius:28px;padding-inline:clamp(9px,1vw,18px)!important}
      html:root .nav [aria-current=page]{color:#1c1531;background:#f8f2ff}
      html:root .header-inner .search {order:0;flex:1 1 155px;min-width:94px;max-width:254px;height:42px;padding-inline:9px}
      html:root .search input {min-width:0;height:35px}
      html:root .search [role=listbox]{min-width:0}
      html:root .header .search>div:not([hidden]){left:auto!important;min-width:min(400px,65vw)}
      html:root .header-inner>.btn {padding:0 12px;min-width:70px}
      html:root .hero-slide {height:clamp(295px,32vw,460px);min-height:0;padding:64px 32px 18px!important;flex-wrap:nowrap}
      html:root .hero-text {gap:10px;flex-basis:60%}
      html:root .hero-title,html:root .detail-text h1 {font-size:clamp(30px,3.8vw,60px);display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden}
      html:root .hero-text p {font-size:16px;-webkit-line-clamp:2}
      html:root .hero-art {height:100%;flex-basis:32%;display:flex}
      html:root .hero-art .front {width:clamp(120px,14vw,205px)}
      html:root .hero-art .fan {width:clamp(95px,11vw,160px)}
      html:root .heart,html:root .hero-text button[aria-pressed],html:root .hero-controls,html:root .section-head button[aria-label^="Scorri "] {display:none!important}
      html:root .grid,html:root .release-grid {grid-template-columns:repeat(6,minmax(0,1fr));gap:22px 16px}
      html:root .rail {padding:9px 7px;scroll-snap-type:none;gap:16px;scroll-padding-inline:8px}
      html:root .rail>.card {flex-basis:calc((100% - 80px)/6)}
      html:root .rail .card-title,html:root .ep-title {font-size:clamp(14px,1.3vw,20px)}
      html:root .detail-inner {gap:30px;flex-wrap:nowrap;padding-block:28px}
      html:root .detail-poster {flex:0 0 23%;max-width:300px;align-self:flex-start;display:block}
      html:root .detail-text {flex:1 1 70%;min-width:0;gap:13px}
      html:root .detail-text .overview {font-size:16px;line-height:1.4}
      html:root .detail-text .row[data-tv-item] > .btn-primary:first-child {order:-3}
      html:root .detail-text .row[data-tv-item] > [data-tv-action=local] {order:-2}
      html:root .detail-text .row[data-tv-item] > [data-tv-action=download] {order:-1}
      html:root .ep-card {scroll-margin-block:72px 14px}
      html:root .ep-row {gap:11px;padding:12px}
      html:root .ep-row .info {min-width:0}
      html:root .ep-row .still {flex-basis:94px}
      html:root .ep-row .btn {padding-inline:13px}
      html:root .ep-row:has([data-tv-focus]) {background:#31274c}
      html:root [data-tv-focus], html:root label:has(select[data-tv-focus]),html:root .search:has(input[data-tv-focus]) {
        outline:3px solid #fff!important;outline-offset:3px!important;box-shadow:0 0 0 7px #ff8a4c!important;scroll-margin:10px;z-index:2
      }
      html:root :is(.btn,.nav a,button,.seg a,.pagination a,.menu a)[data-tv-focus] {background:#ffc29e!important;color:#211c45!important}
      html:root .search input[data-tv-focus]{box-shadow:none!important;outline:none!important}
      html:root .card:has([data-tv-focus]) .card-title{color:#ffc29e;font-weight:700}
      html:root .card .poster[data-tv-focus],html:root .open-ep[data-tv-focus] {border-radius:16px;scroll-margin-bottom:56px}
      html:root .ar-pick:has([data-tv-focus]) {outline:3px solid white;outline-offset:2px}
      html:root .section {gap:12px}
      html:root .hero-slide .hero-text {gap:8px}
      html:root .hero-slide {height:clamp(325px,34vw,480px)}
      html:root .detail-text .overview.tv-short {-webkit-line-clamp:3;display:-webkit-box;-webkit-box-orient:vertical;overflow:hidden}
      html:root .tv-more {font:inherit;font-weight:600;align-self:flex-start;border:0;background:transparent;color:var(--accent-soft);padding:4px 0}
      html:root .search input {text-overflow:ellipsis}
      html:root .release-grid .open-ep[data-tv-focus] {scroll-margin-bottom:18px}
      @media(max-width:850px){
        html:root .header-inner .logo{display:none}
        html:root .header-inner{gap:7px}
        html:root .grid,html:root .release-grid{grid-template-columns:repeat(5,minmax(0,1fr))}
        html:root .rail>.card{flex-basis:calc((100% - 64px)/5)}
      }
    `;
    if("adoptedStyleSheets" in document && CSSStyleSheet.prototype.replaceSync){
      const sheet=new CSSStyleSheet();
      sheet.replaceSync(style.textContent);
      document.adoptedStyleSheets=[...document.adoptedStyleSheets,sheet];
    }else{
      document.head.append(style);
      new MutationObserver(()=>{if(!style.isConnected)document.head.append(style);})
        .observe(document.head,{childList:true});
    }
    const remote=window.KitsuTvNavigation=KitsuRemoteEngine.createRemote(document.body,{remember:true});
    document.addEventListener("click",event=>{
      if(event.target.closest(".au-buttons button")&&event.target.closest("button").textContent.includes("Episodi"))
        requestAnimationFrame(()=>remote.jump("#au-episodes .is-next .au-play-row")||remote.jump("#au-episodes .au-play-row"));
    },true);
    const add=(parent,key,label,action)=>{
      if(!parent||parent.querySelector('[data-tv-action="'+key+'"]'))return;
      const b=document.createElement("button");
      b.type="button";b.dataset.tvAction=key;b.className="btn btn-outline btn-sm";b.textContent=label;
      b.onclick=async()=>{
        if(b.dataset.busy)return;
        b.dataset.busy="true";b.textContent="Attendi…";
        try{await action();}
        catch(e){alert(e.message||"Operazione non disponibile.");}
        finally{delete b.dataset.busy;b.textContent=label;}
      };
      parent.append(b);
    };
    let page="",available,revision=0;
    function drawDownloads(){
      if(!window.kitsuOffline)return;
      add(document.querySelector(".header-inner .nav"),"library","Download",window.kitsuDownloadsLibrary);
      const path=location.pathname;
      const match=path.match(/^\/(film|serie)\/(\d+)\/?$/);
      if(!match){page="";available=null;return;}
      const detail=document.querySelector(".detail-text");
      const title=detail?.querySelector("h1")?.textContent.trim();
      if(!title)return;
      const plot=detail.querySelector("p.overview");
      if(plot&&!plot.dataset.tvBound){
        plot.dataset.tvBound="yes";
        if(plot.clientHeight>parseFloat(getComputedStyle(plot).lineHeight)*3.1){
          const toggle=document.createElement("button");
          toggle.type="button";toggle.className="tv-more";toggle.textContent="Leggi di più";
          plot.classList.add("tv-short");plot.after(toggle);
          toggle.onclick=()=>{toggle.textContent=plot.classList.toggle("tv-short")?"Leggi di più":"Mostra meno";};
        }
      }
      const kind=match[1]==="film"?"movie":"tv",tmdbId=Number(match[2]);
      const request={kind,tmdbId,title};
      if(page!==path){
        page=path;available=null;
        const id=++revision;
        window.kitsuOffline.read(request).then(result=>{
          if(id===revision&&location.pathname===path){available=result;drawDownloads();}
        }).catch(()=>{});
      }
      function offer(parent,target,hasFile){
        if(!parent)return;
        const token=[path,title,target.season,target.episode,!!hasFile].join("|");
        if(parent.dataset.tvItem===token&&parent.querySelector('[data-tv-action="download"]'))return;
        parent.dataset.tvItem=token;
        parent.querySelectorAll('[data-tv-action="download"],[data-tv-action="local"]').forEach(b=>b.remove());
        if(hasFile)add(parent,"local","Guarda offline",()=>window.kitsuOffline.play(target));
        add(parent,"download",kind==="movie"?"Scarica film":"Scarica",async()=>{
          const {title,...params}=target;
          const response=await fetch("/api/watch-url?"+new URLSearchParams(params));
          const {url}=await response.json();
          if(!response.ok||!url)throw Error("Video non disponibile.");
          const name=kind==="movie"?title:title+" S"+String(target.season).padStart(2,"0")+"E"+String(target.episode).padStart(2,"0");
          await window.kitsuDownload({...target,title:name,url});
        });
      }
      if(kind==="movie")offer(detail.querySelector(".row"),request,available?.movie);
      else {
        const season=Number(document.querySelector('[aria-label="Stagioni"] [role=tab][aria-selected=true]')?.textContent.match(/\d+/)?.[0]);
        if(!season)return;
        for(const row of document.querySelectorAll(".ep-row")){
          const episode=Number(row.querySelector(".info strong")?.textContent.trim().match(/^(\d+)\./)?.[1]);
          if(!episode||row.querySelector(".check:disabled"))continue;
          offer(row,{...request,season,episode},available?.episodes?.some(e=>e.season===season&&e.episode===episode));
        }
      }
    }
    let pending;
    function refresh(){
      if(!pending)pending=requestAnimationFrame(()=>{pending=null;drawDownloads();remote.sync();});
    }
    window.kitsuOffline?.subscribe(()=>{page="";refresh();});
    new MutationObserver(refresh).observe(document.body,{subtree:true,childList:true,attributes:true,attributeFilter:["aria-selected"]});
    addEventListener("popstate",refresh);
    document.addEventListener("keydown",event=>{
      if(event.isComposing||event.altKey||event.ctrlKey||event.metaKey||
         event.target.matches?.("input,textarea,select,[contenteditable=true]"))return;
      const dir={ArrowLeft:"left",ArrowRight:"right",ArrowUp:"up",ArrowDown:"down"}[event.key];
      if(dir){event.preventDefault();remote.move(dir);}
    },true);
    refresh();
  }
  if(document.readyState==="loading")document.addEventListener("DOMContentLoaded",start,{once:true});
  else start();
})();
