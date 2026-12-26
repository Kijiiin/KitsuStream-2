(() => {
  if (window !== window.top || typeof KitsuAndroid === "undefined") return;
  const pending = new Map();
  const subscribers = { progress: new Set(), finish: new Set() };
  let sequence = 0;
  const send = (method, args) => new Promise((resolve, reject) => {
    const id = ++sequence;
    const timeout = setTimeout(() => {
      pending.delete(id);
      reject(new Error("L’app non ha risposto."));
    }, method === "download" ? 600000 : 10000);
    pending.set(id, { resolve, reject, timeout });
    KitsuAndroid.postMessage(JSON.stringify({ id, method, args }));
  });

  KitsuAndroid.onmessage = ({ data }) => {
    const message = JSON.parse(data);
    if (message.event) {
      for (const listener of subscribers[message.event] ?? []) listener(message.value);
      return;
    }
    const request = pending.get(message.id);
    if (!request) return;
    clearTimeout(request.timeout);
    pending.delete(message.id);
    if (message.error) request.reject(new Error(message.error));
    else request.resolve(message.value);
  };

  function subscribe(key, listener) {
    subscribers[key].add(listener);
    return () => subscribers[key].delete(listener);
  }

  window.kitsuSetToken = value => send("setCatalogToken", [value]);
  window.kitsuDownloadsLibrary = () => send("openDownloads", []);
  subscribers.updates = new Set();
  window.kitsuUpdates = {
    open: () => send("openUpdates", []),
    state: () => send("updateState", []),
    subscribe: listener => subscribe("updates", listener),
  };
  window.kitsuOffline = {
    play: (request) => send("offlinePlay", [request]),
    read: (request) => send("downloadStatus", [request]),
    subscribe: (listener) => subscribe("downloads", listener),
  };
  subscribers.downloads = new Set();
  window.kitsuDownload = (request) => {
    if (request.kind) return send("download", [request]);
    // The previous mobile site sent only the URL and suggested filename.
    const page = location.pathname.match(/^\/(film|serie)\/(\d+)\/?$/);
    const ep = request.title?.match(/ S(\d+)E(\d+)$/);
    const identity = page && (page[1] === "film" || ep) ? {
      kind: page[1] === "film" ? "movie" : "tv", tmdbId: Number(page[2]),
      ...(page[1] === "serie" && ep ? { season: Number(ep[1]), episode: Number(ep[2]) } : {}),
    } : {};
    return send("download", [{ ...request, ...identity }]);
  };
// Mobile playback shares the main site's public anime API. Keep positions separate
  // from films, from other profiles and from other WebViews.
  let owner=null;
  const listeners=new Set();
  const base="https://animeunity.cv/api/";
  const languages=new Set(["ita","jpn","kor","chn","eng"]);
  const positive=x=>Number.isSafeInteger(x)&&x>0;
  const reference=a=>positive(a.anilist_id)?a.anilist_id:"au"+a.id;
  const cache=new Map();
  const stored=()=>owner===null?"kitsu.mobile.anime.guest":"kitsu.mobile.anime.user."+owner;
  function state(){
    const saved=JSON.parse(localStorage.getItem(stored())||"{}");
    return {owner,list:[],language:"ita",catalog:{},progress:{},...saved};
  }
  function notify(s){for(const callback of listeners)callback(s);return s;}
  function change(fn){
    const s=state();fn(s);
    localStorage.setItem(stored(),JSON.stringify({language:s.language,catalog:s.catalog,progress:s.progress}));
    return notify(s);
  }
  function remember(s,a){
    // Retain only the fields used for resume cards to limit WebView storage.
    const {id,slug,title,type,year,anilist_id,variants,images,total_episodes}=a;
    s.catalog[reference(a)]={id,slug,title,type,year,anilist_id,variants,images,total_episodes};
  }
  async function json(url){
    const ctrl=new AbortController(),timer=setTimeout(()=>ctrl.abort(),12000);
    try{
      const response=await fetch(url,{signal:ctrl.signal,credentials:"omit",referrerPolicy:"no-referrer",cache:"no-store"});
      if(!response.ok)throw Error("Servizio anime non disponibile.");
      return await response.json();
    }finally{clearTimeout(timer);}
  }
  async function cached(key,load){
    const prior=cache.get(key);
    if(prior?.until>Date.now())return prior.value;
    if(cache.size>=20)cache.delete(cache.keys().next().value);
    const value=load();
    cache.set(key,{value,until:Date.now()+60000});
    try{return await value;}catch(error){cache.delete(key);throw error;}
  }
  async function media(id,slug){
    if(!positive(id)||!/^[a-z0-9-]{1,400}$/i.test(slug))throw Error("Titolo non valido.");
    return cached("m:"+id,async()=>{
      let result;
      try{result=await json("/api/anime/"+id+"-"+slug);}catch{}
      if(result?.id!==id){
        const words=slug.split("-").filter(Boolean);
        for(const term of new Set([words.join(" "),words.slice(0,3).join(" ")])){
          const page=await json(base+"archive?query="+encodeURIComponent(term));
          result=page.data?.find(a=>a.id===id);
          if(result)break;
        }
      }
      if(result?.id!==id||!result.title||!/^[a-z0-9-]{1,400}$/i.test(result.slug))throw Error("Scheda non disponibile.");
      return result;
    });
  }
  async function episodes(id,start=1){
    if(!positive(id)||!positive(start)||start>100000)throw Error("Intervallo non valido.");
    return cached("e:"+id+":"+start,async()=>{
      const block=await json(base+"anime/"+id+"/episodes?start="+start);
      if(!Array.isArray(block.episodes)||!positive(block.tab_size))throw Error("Episodi non disponibili.");
      return block;
    });
  }
  function episode(a,block,row,lang){
    const variants=row.videos.filter(v=>!v.is_hidden&&positive(v.id)&&languages.has(v.language))
        .map(({id,language})=>({id,language}));
    const ref=reference(a),n=Number(row.number),p=state().progress[ref+":"+n];
    if(!Number.isFinite(n)||n<0||!variants.some(v=>v.language===lang))return null;
    return {owner,animeId:a.id,slug:a.slug,title:a.title,series:a.type!=="movie",id:ref,start:block.start,
        n,lang,variants,episodeId:row.id,resume:p?.seconds||0,watched:!!p?.watched};
  }
  function record(s,t,seconds,watched){
    const {id,animeId,n,lang,start,title}=t,key=id+":"+n;
    if(!watched&&s.progress[key]?.watched)return;
    s.language=lang;
    s.progress[key]={id,animeId,n,lang,start,title,seconds:watched?0:Math.floor(seconds),watched,at:Date.now()};
  }
  subscribers.animeProgress=new Set([async({item,requestId,seconds})=>{
    let ok=false;
    try{
      if(item.owner!==owner)return;
      change(s=>record(s,item,seconds,!!requestId));ok=true;
    }finally{
      if(requestId)await send("animeSaved",[requestId,ok]);
    }
  }]);
  subscribers.animePrepare=new Set([async({token,item:t})=>{
    if(t.owner!==owner)return;
    try{
      let block=await episodes(t.animeId,t.start);
      const index=block.episodes.findIndex(e=>e.id===t.episodeId);
      if(index<0)return;
      let row=block.episodes[index+1];
      const next=block.start+block.episodes.length;
      if(!row&&next<=block.total&&block.episodes.length){
        block=await episodes(t.animeId,next);
        row=block.episodes[0];
      }
      if(!row||Number(row.number)<=t.n||t.owner!==owner)return;
      const a=state().catalog[t.id];
      if(!a||a.id!==t.animeId)return;
      const candidate=episode(a,block,row,t.lang);
      if(candidate)await send("animeNext",[token,candidate]);
    }catch{ /* playback remains available if the next page is offline */ }
  }]);
  window.kitsuAnime={
    state:async()=>state(),onChange:fn=>{listeners.add(fn);return ()=>listeners.delete(fn);},
    media,episodes,legacy:async ref=>state().catalog[ref]||null,
    async play({id,slug,n,lang,start,video}){
      const user=owner;
      const [a,block]=await Promise.all([media(id,slug),episodes(id,start)]);
      const row=block.episodes.find(e=>Number(e.number)===n&&e.videos.some(v=>v.id===video&&v.language===lang&&!v.is_hidden));
      const entry=row&&episode(a,block,row,lang);
      if(!entry||user!==owner)throw Error("Versione non disponibile. Riapri la scheda.");
      change(s=>{remember(s,a);s.language=lang;});
      await send("animePlay",[entry]);
    },
    async watched({id,slug,n,lang,watched}){
      const user=owner,a=await media(id,slug);
      if(owner!==user||!Number.isFinite(n)||n<0)throw Error("Episodio non valido.");
      return change(s=>{
        remember(s,a);
        if(watched)record(s,{id:reference(a),animeId:a.id,n,lang,title:a.title},0,true);
        else delete s.progress[reference(a)+":"+n];
      });
    },
    async removePosition({owner:user,id,n,at}){
      if(user!==owner)return state();
      return change(s=>{
        const key=id+":"+n,p=s.progress[key];
        if(p&&!p.watched&&p.at===at)delete s.progress[key];
      });
    }
  };

  window.kitsuPlayback = {
    open: (request) => send("open", [request]),
    read: (owner) => send("read", [owner]),
    acknowledge: (owner, key, revision) => send("ack", [owner, key, revision]),
    onChange: (listener) => subscribe("progress", listener),
    setFinishOwner: (user) => {owner=user||null;notify(state());return send("finishOwner",[owner]);},
    onFinishRequest: (listener) => subscribe("finish", listener),
    replyToFinish: (id, result) => send("finishResult", [id, result]),
  };
})();
