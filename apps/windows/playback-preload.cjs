const { contextBridge, ipcRenderer } = require("electron");

if (location.origin === "https://kitsu-stream-2.vercel.app") {
  const anime = (cmd, args) => ipcRenderer.invoke("anime:request", cmd, args);
  contextBridge.exposeInMainWorld("kitsuAnime", {
    state: () => anime("state"),
    media: (id,slug) => anime("media",{id,slug}),
    episodes: (id,start) => anime("episodes",{id,start}),
    removePosition: ({id,n,at,owner}) => anime("remove-position",{id,n,at,owner}),
    legacy: ref => anime("legacy",{ref}),
    watched: ({id,slug,n,lang,watched}) => anime("watched",{id,slug,n,lang,watched}),
    play: ({id,slug,n,lang,start,video}) => anime("play",{id,slug,n,lang,start,video}),
    onChange: listener => {
      const notify = (_event, state) => listener(state);
      ipcRenderer.on("anime:state",notify);
      return () => ipcRenderer.removeListener("anime:state",notify);
    },
  });
  ipcRenderer.on("anime:navigate",()=>document.querySelector('.header-inner .nav a[href="/anime"]')?.click());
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

if(location.origin==="https://kitsu-stream-2.vercel.app"){
  window.addEventListener("DOMContentLoaded",()=>{
    function add(parent,id,label,items){
      if(!parent||parent.querySelector("[data-kitsu-download="+id+"]"))return;
      const b=document.createElement("button");
      b.type="button";b.className="btn btn-outline btn-sm";b.dataset.kitsuDownload=id;b.textContent="↓ "+label;
      b.onclick=e=>{if(e.isTrusted){e.preventDefault();e.stopPropagation();ipcRenderer.send("dl:open",items())}};
      parent.append(b);
    }
    function target(row){
      const match=location.pathname.match(/^\/(film|serie)\/(\d+)\/?$/);
      const title=document.querySelector(".detail-text h1")?.textContent.trim();
      if(!match||!title)return null;
      const t={kind:row?"tv":"movie",tmdbId:Number(match[2]),title};
      try {
        const img=(row||document.querySelector(".detail-text")?.parentElement)?.querySelector("img");
        const u=new URL(img.currentSrc||img.src);
        t.image=u.searchParams.get("url")||u.href;
      }catch{}
      if(row){
        if(row.querySelector(".check:disabled"))return null;
        const season=Number(document.querySelector('[aria-label="Stagioni"] [role=tab][aria-selected=true]')?.textContent.match(/\d+/)?.[0]);
        const ep=row.querySelector(".info strong")?.textContent.trim().match(/^(\d+)\.\s*(.*)/);
        if(!ep||!season)return null;
        Object.assign(t,{season,episode:Number(ep[1]),name:ep[2]});
      }
      return t;
    }
    const rows=()=>Array.from(document.querySelectorAll(".ep-row"));
    function episodeList(){
      const episodes=rows().map(target).filter(Boolean);
      return episodes.map((item,i)=>{
        const next=episodes[i+1];
        return next && next.episode===item.episode+1 ? {...item,following:next} : item;
      });
    }
    let pending=false;
    function update(){
      pending=false;
      add(document.querySelector(".header-inner .nav")||document.querySelector(".header-inner"),"library","Download",()=>[]);
      const detail=document.querySelector(".detail-text");
      if(!detail)return;
      if(location.pathname.startsWith("/film/"))add(detail.querySelector(".row")||detail,"movie","Scarica film",()=>[target()].filter(Boolean));
      if(location.pathname.startsWith("/serie/")){
        const episodes=rows();
        for(const row of episodes)if(target(row))add(row.querySelector(".info"),"episode","Scarica",()=>episodeList().filter(t=>t.episode===target(row)?.episode));
        if(episodes.length)add(document.querySelector('[aria-label="Stagioni"]')?.parentElement||detail,"season","Scarica stagione",()=>episodeList());
      }
    }
    new MutationObserver(()=>{if(!pending){pending=true;requestAnimationFrame(update)}}).observe(document.body,{childList:true,subtree:true,attributes:true,attributeFilter:["aria-selected","disabled"]});
    update();
  });
}

