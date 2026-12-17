"use strict";
const fs=require("node:fs"),path=require("node:path"),{createHash}=require("node:crypto");
const {app,ipcMain}=require("electron");
const base="https://animeunity.cv";
const pos=n=>Number.isSafeInteger(n)&&n>0;
const validSlug=v=>typeof v==="string"&&/^[a-z0-9-]{1,400}$/i.test(v);
const cache=new Map();
async function cached(key,load,ttl=60000){
  const old=cache.get(key);
  if(old&&old.until>Date.now())return old.value;
  const value=load();
  if(cache.size>=100)cache.delete(cache.keys().next().value);
  cache.set(key,{value,until:Date.now()+ttl});
  try{return await value}catch(e){cache.delete(key);throw e}
}
async function request(url,options={}){
  const r=await fetch(url,{...options,signal:AbortSignal.timeout(14000),redirect:"error"});
  if(!r.ok)throw Error(r.status===429?"Troppe richieste. Riprova tra un minuto.":"AnimeUnity non disponibile ("+r.status+").");
  return r;
}
async function media(id,slug){
  if(!pos(id)||!validSlug(slug))throw Error("Titolo non valido.");
  return cached("m:"+id+":"+slug,async()=>{
    const html=await (await request(base+"/anime/"+id+"-"+slug)).text();
    const raw=html.match(/data-page="([^"]+)"/)?.[1];
    if(!raw)throw Error("Scheda non disponibile.");
    const page=JSON.parse(raw.replaceAll("&quot;",'"').replaceAll("&#039;","'").replaceAll("&#39;","'").replaceAll("&lt;","<").replaceAll("&gt;",">").replaceAll("&amp;","&")).props;
    const a=page.anime;
    if(a?.id!==id||!validSlug(a.slug)||typeof a.title!=="string")throw Error("Titolo non confermato.");
    return a;
  });
}
async function episodes(id,start=1){
  if(!pos(id)||!pos(start)||start>100000)throw Error("Intervallo non valido.");
  return cached("ep:"+id+":"+start,async()=>{
    const result=await (await request(base+"/api/anime/"+id+"/episodes?start="+start)).json();
    if(!Array.isArray(result.episodes)||!pos(result.tab_size)||!Number.isSafeInteger(result.total))throw Error("Elenco episodi non disponibile.");
    return result;
  });
}
// The 2.8 library contained only AniList IDs. Resolve those on demand, with an exact ID check.
async function legacy(id){
  if(!pos(id))return null;
  return cached("old:"+id,async()=>{
    const res=await request("https://graphql.anilist.co",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({query:"query($id:Int){Media(type:ANIME,id:$id){title{romaji english}}}",variables:{id}})});
    const title=(await res.json()).data?.Media?.title;
    for(const term of new Set([title?.romaji,title?.english])){
      if(!term)continue;
      const data=await (await request(base+"/api/archive?query="+encodeURIComponent(term))).json();
      const a=data.data?.find(x=>x.anilist_id===id);
      if(a)return a;
    }
    return null;
  },3600000);
}
const ref=a=>pos(a.anilist_id)?a.anilist_id:"au"+a.id;
const key=(a,n)=>ref(a)+":"+n;
const languages=new Set(["ita","jpn","chn","kor","eng"]);
function makeEntry(a,page,row,lang,user){
  const v=row?.videos?.find(v=>v.language===lang&&!v.is_hidden&&pos(v.id));
  const n=Number(row?.number);
  if(!v||!Number.isFinite(n)||n<0)return null;
  const variants=row.videos.filter(v=>!v.is_hidden&&pos(v.id)&&languages.has(v.language))
    .map(v=>({id:v.id,language:v.language}));
  const target={kind:a.type==="movie"?"movie":"tv",animeId:a.id,anilistId:a.anilist_id,title:a.title,episode:n,season:1,name:"Episodio "+n};
  return {url:base+"/anime/"+a.id+"-"+a.slug+"/"+v.id,tracking:{anime:true,owner:user,start:page.start,key:key(a,n),lang,target,slug:a.slug,series:ref(a),episodeId:row.id,variants}};
}
async function entry(a,{n,lang,start,video},user){
  if(!languages.has(lang)||!pos(video)||!Number.isFinite(n)||n<0)throw Error("Versione non valida.");
  const page=await episodes(a.id,start);
  const row=page.episodes.find(e=>Number(e.number)===n&&e.videos.some(v=>v.id===video&&v.language===lang&&!v.is_hidden));
  const item=makeEntry(a,page,row,lang,user);
  if(!item)throw Error("Questa versione non è disponibile. Aggiorna la scheda.");
  return item;
}
async function next(t){
  if(t.target.kind!=="tv")return null;
  const id=t.target.animeId;
  const [a,block]=await Promise.all([media(id,t.slug),episodes(id,t.start)]);
  const index=block.episodes.findIndex(e=>e.id===t.episodeId);
  if(index<0)return null;
  let page=block,row=page.episodes[index+1];
  if(!row&&block.start+block.episodes.length<=block.total&&block.episodes.length){
    page=await episodes(id,block.start+block.episodes.length);row=page.episodes[0];
  }
  if(!row||row.id===t.episodeId||Number(row.number)<=t.target.episode)return null;
  return makeEntry(a,page,row,t.lang,t.owner);
}
function playerChoices(t,tracks){
  const names={ita:"Italiano",jpn:"Giapponese",chn:"Cinese",kor:"Coreano",eng:"Inglese"};
  const audio=t.variants.map(v=>names[v.language]+(v.language==="ita"?"":" · Sub ITA"));
  const audioIndex=t.variants.findIndex(v=>v.language===t.lang);
  const optional=tracks?.subtitles?.length>1;
  return {audio,audioIndex,subtitles:optional?tracks.subtitles:[],subtitleIndex:optional?tracks.subtitleIndex:0,
    notice:optional?"":t.lang==="ita"?"Nessuna traccia sottotitoli separata.":"Sub ITA · Sottotitoli inclusi nel video."};
}
function install({home,owner,play,busy,fromHome}){
  let opening=false;
  const dir=app.getPath("userData");
  function file(user){return path.join(dir,"anime-"+createHash("sha256").update(user||"guest").digest("hex")+".json")}
  function read(user=owner()){
    let value={};
    try{value=JSON.parse(fs.readFileSync(file(user),"utf8"))}catch(e){if(e.code!=="ENOENT")throw e}
    return {list:[],progress:{},catalog:{},language:"ita",...value};
  }
  function change(user,mutate){
    const state=read(user),f=file(user);
    mutate(state);fs.writeFileSync(f+".tmp",JSON.stringify(state));fs.renameSync(f+".tmp",f);
    return state;
  }
  function record(t,seconds,watched){
    change(t.owner,s=>{
      const prior=s.progress[t.key];
      if(!watched&&prior?.watched)return;
      s.progress[t.key]={id:t.series,animeId:t.target.animeId,n:t.target.episode,lang:t.lang,start:t.start,seconds:watched?0:Math.floor(seconds),watched,at:Date.now(),title:t.target.title};
    });
  }
  function launch(e,restore){
    if(!e||busy()||owner()!==e.tracking.owner)return;
    const t=e.tracking,prior=read(t.owner).progress[t.key];
    if(restore)change(t.owner,s=>{s.language=t.lang});
    play(e.url,restore?Math.floor(restore.seconds):prior?.seconds||undefined,{...t,watched:!!prior?.watched,restore});
  }
  function snapshot(user=owner()){
    const s=read(user);
    return {owner:user,list:s.list,progress:s.progress,catalog:s.catalog,language:s.language};
  }
  function refresh(){
    if(!home.isDestroyed())home.send("anime:state",snapshot());
  }
  ipcMain.handle("anime:request",async(e,cmd,args={})=>{
    fromHome(e);
    const user=owner();
    if(cmd==="state")return snapshot(user);
    if(cmd==="media")return media(args.id,args.slug);
    if(cmd==="episodes")return episodes(args.id,args.start);
    if(cmd==="legacy"&&read().list.includes(args.ref)){
      const a=await legacy(args.ref);
      if(owner()!==user)return null;
      if(a)change(user,s=>{s.catalog[ref(a)]=a});
      return a;
    }
    if(busy())throw Error("Player già aperto");
    if(cmd==="remove-position"){
      if(opening||args.owner!==user||!Number.isFinite(args.n)||!Number.isSafeInteger(args.at))throw Error("Posizione non valida");
      change(user,s=>{
        const a=s.catalog[args.id];
        if(!a||ref(a)!==args.id)throw Error("Titolo non disponibile");
        const k=key(a,args.n),p=s.progress[k];
        if(p&&!p.watched&&p.at===args.at)delete s.progress[k];
      });
      refresh();
      return snapshot(user);
    }
    if(!["play","watched"].includes(cmd))throw Error("Azione non valida");
    if(cmd==="play"&&opening)return;
    if(cmd==="play")opening=true;
    try{
      const a=await media(args.id,args.slug);
      if(user!==owner()||busy())throw Error("Profilo o player cambiato");
      if(cmd==="watched"){
        const n=args.n;
        if(!Number.isFinite(n)||n<0||n>100000)throw Error("Episodio non valido.");
        change(user,s=>{
          if(args.watched)s.progress[key(a,n)]={id:ref(a),animeId:a.id,n,lang:args.lang,seconds:0,watched:true,at:Date.now(),title:a.title};
          else delete s.progress[key(a,n)];
          s.catalog[ref(a)]=a;
        });
        return snapshot(user);
      }
      const result=await entry(a,args,user);
      if(user!==owner()||busy())throw Error("Profilo o player cambiato");
      change(user,s=>{s.language=args.lang;s.catalog[ref(a)]=a});
      launch(result);
    }finally{if(cmd==="play")opening=false}
  });
  function switchVersion(t,index){
    const variant=t.variants[index];
    if(!variant||variant.language===t.lang)return;
    return {url:base+"/anime/"+t.target.animeId+"-"+t.slug+"/"+variant.id,tracking:{...t,lang:variant.language}};
  }
  return {refresh,next,launch,record,playerChoices,switchVersion};
}
module.exports={install,media,episodes,next,entry};
