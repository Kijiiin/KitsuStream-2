const {convert,run}=require("./mux.cjs");
"use strict";
const {BrowserWindow,WebContentsView,session,dialog,shell,ipcMain,app}=require("electron");
const fs=require("node:fs"),path=require("node:path");

const {pathToFileURL}=require("node:url");
const {Library,key}=require("./downloads.cjs");
const safe=url=>{const u=new URL(url);if(u.protocol!=="https:"||u.username||u.password||u.port)throw Error("Sorgente non valida");return u};
async function resolveSource(target,signal,home,partition='queue'){
  const api=new URL("/api/watch-url",home);
  for(const k of ["kind","tmdbId","season","episode"]) if(target[k])api.searchParams.set(k,target[k]);
  const res=await require("./local.cjs").request(api.href,{signal:AbortSignal.any([signal,AbortSignal.timeout(15000)])});
  if(!res.ok)throw Error("Titolo non disponibile");
  const u=safe((await res.json()).url);
  const ses=session.fromPartition("kitsu-downloads-"+partition,{cache:false});
  ses.setPermissionRequestHandler((wc,p,cb)=>cb(false));
  ses.setPermissionCheckHandler(()=>false);
  if(!ses.listenerCount("will-download"))ses.on("will-download",event=>event.preventDefault());
  let ref=u.href;
  function source(url,mp4){
    return {url,mp4,async get(address,abort,headers={}){
      const dest=safe(address);
      if(/^(localhost|127\.|10\.|192\.168\.|169\.254\.|172\.(1[6-9]|2\d|3[01])\.|\[|0\.)/i.test(dest.hostname))throw Error("Indirizzo non supportato");
      return ses.fetch(dest.href,{signal:AbortSignal.any([abort,AbortSignal.timeout(mp4?3600000:60000)]),headers,referrer:ref,credentials:"include",redirect:"error"});
    }};
  }
  if(/\.(mp4|m3u8)$/i.test(u.pathname))return source(u.href,/\.mp4$/i.test(u.pathname));
  return new Promise((resolve,reject)=>{
    const view=new WebContentsView({webPreferences:{session:ses,sandbox:true,contextIsolation:true,nodeIntegration:false,backgroundThrottling:false,autoplayPolicy:"no-user-gesture-required"}});
    const wc=view.webContents;
    wc.setAudioMuted(true);wc.setWindowOpenHandler(()=>({action:"deny"}));
    wc.on("will-navigate",e=>e.preventDefault());
    let finished=false;
    const stop=()=>finish(null);
    const timer=setTimeout(stop,35000);
    function finish(result){
      if(finished)return;finished=true;clearTimeout(timer);signal.removeEventListener("abort",stop);
      ses.webRequest.onBeforeRequest(null);
      if(!wc.isDestroyed())wc.close();
      if(result)resolve(result);else reject(Error("Nessuna sorgente scaricabile disponibile"));
    }
    signal.addEventListener("abort",stop,{once:true});
    wc.on("did-navigate",(_,url)=>{if(url.startsWith("https://"))ref=url});
    if(signal.aborted){stop();return}
    ses.webRequest.onBeforeRequest({urls:["https://*/*"]},(d,cb)=>{
      const url=new URL(d.url),mp4=/\.mp4$/i.test(url.pathname);
      const match=url.origin===new URL(ref).origin && (url.pathname.includes("/playlist/")||/\.m3u8$/i.test(url.pathname)||mp4&&d.resourceType==="media");
      cb({cancel:match});
      if(match)setImmediate(()=>finish(source(d.url,mp4)));
    });
    wc.loadURL(u.href).catch(stop);
  });
}
function install({win,home,origin,play,isPlaying,owner}){
  let exporting;
  let panel,selection=[],menu=[],probe,active,notify;
  const root=app.getPath("userData");
  const library=new Library(root,path.join(app.getPath("videos"),"KitsuStream"),
    (t,s,p)=>resolveSource(t,s,origin,p),()=>{
      if(!notify)notify=setTimeout(()=>{notify=null;send()},180);
    });
  let catalogTimer,lastDone="";
  const catalog=require("./catalog.cjs").createCatalog(root,origin,library,()=>{
    if(!catalogTimer)catalogTimer=setTimeout(()=>{
      catalogTimer=null;
      catalog.snapshot();
      if(panel&&!panel.isDestroyed())panel.webContents.send("dl:catalog");
    },250);
  });
  const state=()=>({mode:library.mode,metrics:library.transfer?.stats(),folder:library.folder,jobs:library.jobs.map(({id,target,state,error,percent,bytes,options,position,watched,cover,output,phase})=>({id,target,state,error,percent,bytes,options,position,watched,cover,output,phase}))});
  function send(){
    const done=library.jobs.filter(j=>j.state==="done").map(j=>j.id).join();
    if(lastDone!==done){lastDone=done;catalog.snapshot()}
    if(panel&&!panel.isDestroyed()&&!panel.webContents.isLoading())panel.webContents.send("dl:state",state())}
  function show(items=[]){
    selection=items;probe?.abort();menu=[];
    if(!panel||panel.isDestroyed()){
      panel=new BrowserWindow({width:1250,height:820,minWidth:450,minHeight:430,title:"KitsuStream · Download",backgroundColor:"#15122e",autoHideMenuBar:true,icon:path.join(__dirname,"KitsuStream.ico"),webPreferences:{preload:path.join(__dirname,"library-preload.cjs"),contextIsolation:true,nodeIntegration:false,sandbox:true}});
      panel.webContents.on("will-navigate",e=>e.preventDefault());
      panel.webContents.setWindowOpenHandler(()=>({action:"deny"}));
      panel.on("closed",()=>{panel=null;probe?.abort()});
      panel.loadFile(path.join(__dirname,"library.html"));
    }else{
      panel.show();panel.focus();if(!panel.webContents.isLoading())panel.webContents.send("dl:select");
    }
  }
  function clean(x){
    if(!x||!Number.isSafeInteger(x.tmdbId)||x.tmdbId<1||!["movie","tv"].includes(x.kind)||typeof x.title!=="string"||!x.title.trim())throw Error("Titolo non valido");
    const result={kind:x.kind,tmdbId:x.tmdbId,title:x.title.slice(0,400),poster:null};
    if(/^https:\/\/image\.tmdb\.org\/t\/p\/(w\d+|original)\/[a-zA-Z0-9_-]+\.(jpg|png)$/.test(x.image||"")) result.image=x.image;
    if(x.kind==="tv"){
      for(const field of ["season","episode"]){if(!Number.isSafeInteger(x[field])||x[field]<1)throw Error("Episodio non valido");result[field]=x[field]}
      if (x.following && x.following.tmdbId===x.tmdbId && x.following.kind==="tv" &&
          x.following.season===x.season && x.following.episode===x.episode+1) {
        result.following=clean({...x.following,following:null});
      }
      result.name=String(x.name||"").slice(0,250);
    }
    return result;
  }
  ipcMain.on("dl:open",(event,items)=>{
    if(event.sender!==home||event.senderFrame!==home.mainFrame||!home.getURL().startsWith(origin+"/")||!Array.isArray(items)||items.length>1000)return;
    try{show(items.map(clean))}catch{}
  });
  ipcMain.handle("dl:manage",async(event,cmd,arg)=>{
    if(!panel||event.sender!==panel.webContents||event.senderFrame!==event.sender.mainFrame)throw Error("Accesso negato");
    if(cmd==="catalog")return catalog.snapshot();
    if(cmd==="state")return state();
    if(cmd==="mode"){library.setMode(arg);return state()}
    if(cmd==="select"){
      const batch=selection;
      const targets=batch.filter(t=>!library.jobs.some(j=>key(j.target)===key(t)));
      if(!targets.length)return {already:batch.length>0};
      probe?.abort();const request=probe=new AbortController();
      const choices=await library.menu(targets[0],request.signal);
      if(probe!==request)return {};
      menu=choices;return {targets,choices};
    }
    if(cmd==="cancel"){probe?.abort();selection=[];return}
    if(cmd==="folder"){
      const r=await dialog.showOpenDialog(panel,{title:"Cartella per i prossimi download",properties:["openDirectory","createDirectory"]});
      if(!r.canceled){library.folder=r.filePaths[0];library.save()}return state();
    }
    if(cmd==="add"){
      const v=menu.find(x=>x.quality===arg.quality);
      if(!v||!selection.length)throw Error("Selezione scaduta");
      const selected=k=>v[k].map(a=>a[0]).filter(id=>arg[k].includes(id));
      const audio=selected("audio");
      if(v.audio.length&&!audio.length)throw Error("Seleziona almeno una lingua");
      library.add(selection.map(t=>({...t,owner:owner()})),{format:arg.format==="mp4"?"mp4":"mkv",quality:v.quality,audio,subs:selected("subs")});
      selection=[];menu=[];return state();
    }
    if(cmd==="export"){
      const j=library.jobs.find(x=>x.id===arg.id);
      if(!j||j.output||j.state!=="done"||exporting)throw Error("Esportazione non disponibile");
      exporting={job:j,controller:new AbortController()};
      try{
        const result=await convert(j,library.dir(j),arg.format,exporting.controller.signal);
        shell.showItemInFolder(result.file);
        return result.file;
      }finally{exporting=null}
    }
    const j=library.jobs.find(x=>x.id===arg);
    if(!j)throw Error("Download non trovato");
    if(cmd==="following" && j.target.following){
      show([j.target.following]);
      return;
    }
    if(cmd==="reveal"){shell.showItemInFolder(j.output?library.file(j):library.dir(j));return}
    if(cmd==="play"){
      if(isPlaying())throw Error("Chiudi prima il video in riproduzione");
      if(j.state!=="done"||!fs.existsSync(library.file(j)))throw Error("File non disponibile. Controlla la cartella di destinazione.");
      panel.hide();win.show();win.focus();play(j);return;
    }
    if(cmd==="remove"&&(active===j||exporting?.job===j))throw Error("Chiudi prima la riproduzione");
    await library.action(j,cmd);return state();
  });
  win.on("closed",()=>{panel?.destroy();exporting?.controller.abort();library.stopping=true;library.controller?.abort()});
  ipcMain.handle("dl:subtitles",async(event)=>{
    if(!active?.output||event.sender!==activeContents||event.senderFrame!==event.sender.mainFrame)return [];
    const file=library.file(active);
    return Promise.all((active.tracks?.subs||[]).map(async(label,i)=>({
      label,text:await run(["-protocol_whitelist","file","-i",file,"-map","0:s:"+i,"-f","webvtt","pipe:1"],null,true)
    })));
  });
  ipcMain.handle("dl:read",async(event,name)=>{
    if(!active||event.sender!==activeContents||event.senderFrame!==event.sender.mainFrame||!(/^(key\d+\.dat|s\d+\.bin|(index|video|AUDIO\d+|SUBTITLES\d+)\.m3u8)$/).test(name))throw Error("File non valido");
    const data=await fs.promises.readFile(path.join(library.dir(active),name));
    if(/^key/.test(name)) {
      const {safeStorage}=require("electron");
      return Buffer.from(safeStorage.decryptString(data),"base64");
    }
    return data;
  });
  function available(j){try{return fs.statSync(library.file(j)).isFile()}catch{return false}}
  let activeContents;
  return {show,library,get active(){return active},
    get transferring(){return Boolean(library.active || exporting)},
    next(j){const t=j.target;return library.jobs.find(x=>x.state==="done"&&x.target.kind==="tv"&&x.target.tmdbId===t.tmdbId&&x.target.season===t.season&&x.target.episode===t.episode+1&&available(x))},
    open(j,wc){
      active=j;activeContents=wc;
      const file=library.file(j);
      wc.loadFile(path.join(__dirname,"offline.html"),{query:{audio:JSON.stringify(j.tracks?.audio||[]),src:j.output||j.main==="video.mp4"?pathToFileURL(file).href:"index.m3u8"}}).catch(()=>{});
    },
    finish(restore){active=null;activeContents=null;if(restore&&panel&&!panel.isDestroyed()){panel.show();send()}},
    save(j,seconds){if(!j.watched){j.position=seconds;library.save()}},
    watched(j){j.watched=true;j.position=0;library.save()}
  };
}
module.exports={install,resolveSource};

