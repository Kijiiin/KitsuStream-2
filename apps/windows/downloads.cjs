const {convert,moviePath}=require("./mux.cjs");
"use strict";
const fs = require("node:fs");
const path = require("node:path");
const { randomUUID, createHash } = require("node:crypto");
const {Transfer,modes}=require("./transfer.cjs");

const hash = s => createHash("sha256").update(s).digest("hex");
const check = (v, msg) => { if (!v) throw Error(msg); };
const key = t => [t.kind,t.tmdbId,t.season||0,t.episode||0].join("-");
const track = t => t.LANGUAGE || t.NAME;
function attrs(line) {
  const values = {};
  for (const [,k,v] of line.matchAll(/([A-Z0-9-]+)=("[^"]*"|[^,]*)/g)) values[k]=v.replace(/^"|"$/g,"");
  return values;
}
// Standard HLS identity keys only. Never request a DRM license.
function encryption(line) {
  const a=attrs(line);
  if(a.METHOD==="NONE") return null;
  check(a.METHOD==="AES-128" && (!a.KEYFORMAT || a.KEYFORMAT==="identity"),
    "Contenuto protetto o cifratura non supportata ("+(a.METHOD||"HLS")+")");
  check(a.URI && (!a.IV || /^0x[0-9a-f]{1,32}$/i.test(a.IV)),"Parametri HLS non validi");
  return a;
}
async function sealKey(source,url,signal) {
  const {safeStorage}=require("electron");
  check(safeStorage.isEncryptionAvailable(),"Protezione delle chiavi Windows non disponibile");
  const res=await source.get(url,signal);
  check(res.ok,"La sorgente non autorizza il download della chiave HLS ("+res.status+")");
  const bytes=Buffer.alloc(16);
  let length=0;
  try {
    for await(const part of res.body){
      check(length+part.length<=16,"Formato chiave HLS non supportato");
      bytes.set(part,length);length+=part.length;
    }
    check(length===16,"Chiave HLS incompleta");
    return {sealed:safeStorage.encryptString(bytes.toString("base64")),digest:hash(bytes)};
  } finally {bytes.fill(0)}
}
async function playlist(source,url,signal) {
  const res=await source.get(url,signal);
  check(res.ok,"Playlist non disponibile");
  let text="";
  const decoder=new TextDecoder();
  for await (const chunk of res.body) {
    text+=decoder.decode(chunk,{stream:true});
    check(text.length<8000000,"Playlist troppo grande");
  }
  text+=decoder.decode();
  check(text.trimStart().startsWith("#EXTM3U"),"Formato non riconosciuto");
  for (const line of text.split(/\r?\n/)) if(/^#EXT-X-(?:SESSION-)?KEY:/.test(line.trim())) encryption(line.trim());
  return {lines:text.trim().split(/\r?\n/).map(x=>x.trim()).filter(Boolean),base:res.url||url};
}
async function inspect(source,signal) {
  const simple={quality:"Originale",audio:[],subs:[]};
  if(source.mp4) return [{...simple,mp4:true,url:source.url}];
  const list=await playlist(source,source.url,signal);
  const media=list.lines.filter(l=>l.startsWith("#EXT-X-MEDIA:")).map(attrs);
  const variants=[];
  for(const [i,l] of list.lines.entries()) {
    if(!l.startsWith("#EXT-X-STREAM-INF:")) continue;
    const a=attrs(l);
    if(/hvc1|hev1|dvh1/i.test(a.CODECS||"")) continue;
    const group=k=>media.filter(t=>t.TYPE===k && t["GROUP-ID"]===a[k] && t.URI).map(t=>({...t,url:new URL(t.URI,list.base).href}));
    const height=Number(a.RESOLUTION?.split("x")[1]);
    variants.push({quality:height?height+"p":Math.round(Number(a.BANDWIDTH)/1000)+" kb/s",
      bandwidth:Number(a.BANDWIDTH)||1000000,codecs:a.CODECS,resolution:a.RESOLUTION,
      audio:group("AUDIO"),subs:group("SUBTITLES"),url:new URL(list.lines[i+1],list.base).href});
  }
  if(!variants.length) {
    check(list.lines.includes("#EXT-X-ENDLIST"),"Sono supportati solo video completi e compatibili");
    return [{...simple,url:source.url,list}];
  }
  return variants.sort((a,b)=>b.bandwidth-a.bandwidth).filter((v,i,all)=>all.findIndex(w=>w.quality===v.quality)===i);
}
const quote=s=>'"'+String(s).replace(/["\r\n]/g,"")+'"';
async function plan(source,v,options,signal) {
  const files=[], manifests={};
  if(v.mp4) return {files:[{url:v.url,name:"video.mp4"}],manifests,main:"video.mp4"};
  const keys=new Map();
  const master=["#EXTM3U","#EXT-X-VERSION:6"];
  let info="#EXT-X-STREAM-INF:BANDWIDTH="+(v.bandwidth||4000000);
  if(v.codecs) info+=",CODECS="+quote(v.codecs);
  if(v.resolution) info+=",RESOLUTION="+v.resolution;
  async function add(name,list) {
    check(list.lines.includes("#EXT-X-ENDLIST"),"Le dirette non sono scaricabili");
    let range=null,offset=0;
    function segment(uri,len) {
      const file={url:new URL(uri,list.base).href,name:"s"+files.length+".bin"};
      if(len) {
        const [n,start]=len.split("@").map(Number);
        offset=start??offset;
        check(Number.isSafeInteger(n)&&n>0&&Number.isSafeInteger(offset)&&offset>=0,"Intervallo HLS non valido");
        file.range=[offset,offset+n-1];offset+=n;
      }
      files.push(file);
      return file.name;
    }
    const lines=[];
    for(const l of list.lines) {
      if(l.startsWith("#EXT-X-KEY:")){
        const a=encryption(l);
        if(!a){lines.push("#EXT-X-KEY:METHOD=NONE");continue}
        const url=new URL(a.URI,list.base).href;
        check(url.startsWith("https:") || new URL(list.base).protocol==="http:" && new URL(url).origin===new URL(list.base).origin,"Indirizzo chiave non supportato");
        if(!keys.has(url)){
          check(keys.size<2048,"Troppe chiavi HLS");
          const key=await sealKey(source,url,signal);
          keys.set(url,{...key,name:"key"+keys.size+".dat"});
        }
        lines.push("#EXT-X-KEY:METHOD=AES-128,URI="+quote(keys.get(url).name)+(a.IV?",IV="+a.IV:""));
        continue;
      }
      if(l.startsWith("#EXT-X-BYTERANGE:")) {range=l.split(":")[1];continue}
      if(l.startsWith("#EXT-X-MAP:")){
        const a=attrs(l);lines.push("#EXT-X-MAP:URI="+quote(segment(a.URI,a.BYTERANGE)));continue;
      }
      if(l.startsWith("#")){
        if(/^#(EXTM3U|EXTINF:|EXT-X-(VERSION:|MEDIA-SEQUENCE:|TARGETDURATION:|ENDLIST|DISCONTINUITY|INDEPENDENT-SEGMENTS|PLAYLIST-TYPE:|PROGRAM-DATE-TIME:))/.test(l)) lines.push(l);
      } else { lines.push(segment(l,range));range=null; }
    }
    manifests[name]=lines.join("\n")+"\n";
  }
  await add("video.m3u8",v.list||await playlist(source,v.url,signal));
  check(files.length>0,"Nessun segmento disponibile");
  for(const [type,all,chosen] of [["AUDIO",v.audio,options.audio],["SUBTITLES",v.subs,options.subs]]) {
    const tracks=all.filter(t=>chosen.includes(track(t)));
    if(type==="AUDIO" && all.length) check(tracks.length,"Audio selezionato non disponibile");
    if(!tracks.length) continue;
    info+=","+type+"="+quote(type);
    for(const [i,t] of tracks.entries()){
      const name=type+i+".m3u8";
      await add(name,await playlist(source,t.url,signal));
      master.push("#EXT-X-MEDIA:TYPE="+type+",GROUP-ID="+quote(type)+",NAME="+quote(t.NAME||track(t))+
        ",LANGUAGE="+quote(track(t))+",DEFAULT="+(!i&&type==="AUDIO"?"YES":"NO")+",AUTOSELECT=YES,URI="+quote(name));
    }
  }
  manifests["index.m3u8"]=[...master,info,"video.m3u8",""].join("\n");
  return {files,manifests,keys:[...keys.values()],main:"index.m3u8"};
}
class Library {
  constructor(root,folder,resolve,changed=()=>{}) {
    this.config=path.join(root,"downloads-v1.json");this.folder=folder;this.mode="auto";this.jobs=[];this.resolve=resolve;this.changed=changed;
    if(fs.existsSync(this.config)){
      let data;
      try{
        data=JSON.parse(fs.readFileSync(this.config,"utf8"));
        if(!Array.isArray(data.jobs)||typeof data.folder!=="string")throw Error("Archivio non valido");
      }catch{
        fs.copyFileSync(this.config,this.config+"."+Date.now()+".bak");
        return;
      }
      this.mode=modes.includes(data.mode)?data.mode:"auto";this.folder=data.folder;this.jobs=data.jobs;
      for(const j of this.jobs){delete j.phase;if(["running","queued"].includes(j.state)) j.state="paused";}
    }
  }
  save(){
    fs.writeFileSync(this.config+".tmp",JSON.stringify({mode:this.mode,folder:this.folder,jobs:this.jobs}));
    fs.renameSync(this.config+".tmp",this.config);this.changed();
  }
  async menu(target,signal){
    const src=await this.resolve(target,signal,'menu');
    try{return (await inspect(src,signal)).map(v=>({quality:v.quality,audio:v.audio.map(t=>[track(t),t.NAME]),subs:v.subs.map(t=>[track(t),t.NAME])}))}
    finally{src.close?.()}
  }
  add(targets,options){
    for(const t of targets){
      if(this.jobs.some(j=>key(j.target)===key(t)))continue;
      const id=randomUUID();
      this.jobs.push({id,target:t,options:{...options,format:options.format==="mp4"?"mp4":"mkv"},folder:this.folder,state:"queued",percent:0,bytes:0,position:0});
    }
    this.save();this.pump();
  }
  dir(j){check(/^[0-9a-f-]{36}$/.test(j.id),"ID non valido");return path.join(j.folder,"Kitsu-"+j.id)}
  file(j){return j.output?moviePath(j):path.join(this.dir(j),j.main)}
  remove(j){
    if(j.output){
      const file=this.file(j);
      if(fs.existsSync(file)){
        const stat=fs.lstatSync(file);
        if(!stat.isFile()||stat.size!==j.bytes||Math.abs(stat.mtimeMs-j.modified)>2)
          throw Error("File modificato fuori da KitsuStream. Originale conservato.");
        fs.unlinkSync(file);
      }
    }
    this.clearParts(j);
    this.jobs=this.jobs.filter(x=>x!==j);
  }
  clearParts(j){
    const dir=this.dir(j);
    if(fs.existsSync(dir)){
      check(!fs.lstatSync(dir).isSymbolicLink(),"Cartella cambiata");
      for(const name of fs.readdirSync(dir)){
        if(/^(?:key\d+\.dat|s\d+\.bin|video\.mp4|(?:index|video|AUDIO\d+|SUBTITLES\d+)\.m3u8)(?:\.part)?$/.test(name))fs.unlinkSync(path.join(dir,name));
      }
      if(!fs.readdirSync(dir).length)fs.rmdirSync(dir);
    }
  }
  async action(j,cmd){
    if(cmd==="resume"&&["paused","error"].includes(j.state)){j.state="queued";this.save();this.pump();return}
    if(cmd==="pause"||cmd==="remove"){
      if(this.active===j){this.controller.abort();await this.running}
      if(cmd==="remove")this.remove(j);
      else if(j.state==="queued")j.state="paused";
      this.save();
    }
  }
  setMode(mode){
    if(!modes.includes(mode))throw Error("Modalità non valida");
    if(this.mode!==mode){
      this.mode=mode;
      this.transfer?.reset();
      this.save();
    }
  }
  pump(){
    if(this.active||this.stopping)return;
    const j=this.jobs.find(x=>x.state==="queued");if(!j)return;
    this.active=j;this.controller=new AbortController();
    const signal=this.controller.signal;
    j.state="running";j.error="";this.save();
    this.transfer=new Transfer(this,j,signal);
    const timer=setInterval(()=>this.transfer.tick(),1000);
    this.running=this.download(j,signal).then(()=>{j.state="done";j.percent=100}).catch(e=>{
      j.state=signal.aborted?"paused":"error";j.error=signal.aborted?"":(e.code==="ENOSPC"?"Spazio insufficiente":e.message.replace(/https?:\S+/g,"").slice(0,120));
    }).finally(()=>{clearInterval(timer);delete j.phase;this.transfer=null;this.active=null;this.save();this.pump()});
  }
  async assemble(j,signal){
    j.phase="mux";j.percent=99;this.save();
    const result=await convert(j,this.dir(j),j.options.format,signal);
    j.output=result.name;j.bytes=result.bytes;j.tracks=result.tracks;
    j.modified=fs.statSync(result.file).mtimeMs;
    j.state="done";j.percent=100;delete j.phase;delete j.readyToMux;
    this.save();
    try{this.clearParts(j)}catch{ /* The finished file is independent of the cache. */ }
  }
  async download(j,signal){
    if(j.readyToMux)return this.assemble(j,signal);
    if (!j.cover && j.target.image) {
      try {
        const {net}=require("electron");
        const response=await net.fetch(j.target.image.replace(/\/t\/p\/(w\d+|original)\//,"/t/p/w185/"),{signal:AbortSignal.any([signal,AbortSignal.timeout(3000)]),redirect:"error",credentials:"omit"});
        if(response.ok && /^image\/(jpeg|png)/.test(response.headers.get("content-type"))){
          const image=Buffer.from(await response.arrayBuffer());
          if(image.length<90000)j.cover="data:image/jpeg;base64,"+image.toString("base64");
        }
      } catch {}
    }
    signal.throwIfAborted();
    const source=await this.transfer.retry(()=>this.resolve(j.target,signal));
    try{
      const variants=await this.transfer.retry(()=>inspect(source,signal));
      const v=variants.find(v=>v.quality===j.options.quality);
      check(v,"Qualità non disponibile per questo titolo");
      const {files,manifests,main,keys=[]}=await this.transfer.retry(()=>plan(source,v,j.options,signal));
      const dir=this.dir(j);
      const fingerprint=hash(JSON.stringify([manifests,keys.map(k=>k.digest),files.map(f=>[new URL(f.url).pathname,f.range])]));
      if(j.fingerprint && j.fingerprint!==fingerprint) {
        this.clearParts(j);
      }
      fs.mkdirSync(dir,{recursive:true});
      check(!fs.lstatSync(dir).isSymbolicLink(),"Cartella non valida");
      j.fingerprint=fingerprint;j.main=main;j.bytes=0;j.percent=0;this.save();
      await this.transfer.run(files,dir,source,v.mp4);
      signal.throwIfAborted();
      for(const k of keys)manifests[k.name]=k.sealed;
      for(const [name,body] of Object.entries(manifests)){
        const dest=path.join(dir,name);
        if(fs.existsSync(dest))fs.unlinkSync(dest);
        fs.writeFileSync(dest,body,{flag:"wx"});
      }
      j.options.format ||= "mkv";
      j.readyToMux=true;
      await this.assemble(j,signal);
    }finally{source.close?.()}
  }
}
module.exports={Library,key};

