"use strict";
const fs=require("node:fs"),path=require("node:path"),http=require("node:http");
const {spawn}=require("node:child_process");
const {randomUUID}=require("node:crypto");
const {app,safeStorage}=require("electron");
const exe=()=>app.isPackaged?path.join(process.resourcesPath,"ffmpeg","ffmpeg.exe"):
  path.join(__dirname,"node_modules","@seydx","node-av-ffmpeg-lgpl-win32-x64","ffmpeg.exe");
const pad=n=>String(n).padStart(2,"0");
function clean(value,limit=105){
  let s=String(value||"").normalize("NFC").replace(/[<>:"/\\|?*\x00-\x1f]/g," ").replace(/\s+/g," ").trim().slice(0,limit).replace(/[\ud800-\udbff]$/,"").replace(/[. ]+$/,"");
  if(/^(con|prn|aux|nul|com\d|lpt\d)(\.|$)/i.test(s))s="_"+s;
  return s||"Senza titolo";
}
function destination(j,format,create=true) {
  if(!["mkv","mp4"].includes(format))throw Error("Formato non valido");
  const t=j.target,series=t.kind==="tv",title=clean(t.title,Math.min(96,Math.max(20,Math.floor((220-j.folder.length)/2))));
  let dir=j.folder;
  if(create)fs.mkdirSync(dir,{recursive:true});
  for(const part of series?[title,"Stagione "+pad(t.season)]:[title]){
    dir=path.join(dir,part);
    if(!fs.existsSync(dir)){if(create)fs.mkdirSync(dir);else continue}
    if(fs.lstatSync(dir).isSymbolicLink()||!fs.statSync(dir).isDirectory())throw Error("Cartella di destinazione non valida");
  }
  const label=series?"S"+pad(t.season)+"E"+pad(t.episode)+" - "+clean(t.name||"Episodio "+t.episode,Math.max(16,222-dir.length)):title;
  return {dir,label,format};
}
function moviePath(j){
  if(!j.output||path.basename(j.output)!==j.output||!/\.(mp4|mkv)$/i.test(j.output))throw Error("Nome file non valido");
  return path.join(destination(j,j.options.format,false).dir,j.output);
}
function run(args,signal,stdout=false){
  return new Promise((resolve,reject)=>{
    const child=spawn(exe(),["-hide_banner","-nostdin","-loglevel","error",...args],
      {windowsHide:true,stdio:["ignore",stdout?"pipe":"ignore","pipe"]});
    let err="",out="";
    child.stderr.on("data",b=>err=(err+b).slice(-2000));
    if(stdout){child.stdout.setEncoding("utf8");child.stdout.on("data",b=>{out+=b;if(out.length>25000000)child.kill()})}
    const stop=()=>child.kill();
    signal?.addEventListener("abort",stop,{once:true});if(signal?.aborted)stop();
    child.once("error",reject);
    child.once("close",code=>{
      signal?.removeEventListener("abort",stop);
      if(code===0&&!signal?.aborted)resolve(out);
      else {
        const error=Error(/no space left/i.test(err)?"Spazio insufficiente per creare il file":"Creazione file non riuscita. Riprova o scegli un altro formato.");
        error.detail=err;reject(error);
      }
    });
  });
}
// Serve only the records referenced by the local VOD, for the duration of remuxing.
async function localSource(dir) {
  const token="/"+randomUUID()+"/",records=new Map();
  const playlists=fs.readdirSync(dir).filter(n=>/^(video|AUDIO\d+|SUBTITLES\d+)\.m3u8$/.test(n)).sort((a,b)=>a.localeCompare(b,"en",{numeric:true}));
  const read=name=>fs.readFileSync(path.join(dir,name),"utf8");
  const master=read("index.m3u8");
  const meta=[];
  for(const name of playlists){
    const type=name.startsWith("AUDIO")?"a":name.startsWith("SUB")?"s":"v";
    const list=read(name);
    if(!list.includes("#EXT-X-ENDLIST"))throw Error("Download incompleto");
    const local=[];
    function register(file){
      if(!/^(s\d+\.bin|key\d+\.dat)$/.test(file))throw Error("Risorsa HLS non valida");
      const real=path.join(dir,file);
      if(!fs.lstatSync(real).isFile())throw Error("File locale non valido");
      const alias=file+(file.endsWith(".dat")?".key":type==="s"?".vtt":".ts");
      records.set(alias,{real,key:file.endsWith(".dat")});
      return alias;
    }
    for(const line of list.trim().split(/\r?\n/)){
      if(!line)continue;
      if(!line.startsWith("#"))local.push(register(line));
      else if(line.startsWith("#EXT-X-KEY:")||line.startsWith("#EXT-X-MAP:")){
        if(line.startsWith("#EXT-X-KEY:")&&!/^#EXT-X-KEY:METHOD=(AES-128,|NONE$)/.test(line))throw Error("Protezione non supportata");
        local.push(line.replace(/URI="([^"]+)"/g,(_,n)=>'URI="'+register(n)+'"'));
      }else if(/^#(EXTM3U|EXTINF:|EXT-X-(VERSION:|MEDIA-SEQUENCE:|TARGETDURATION:|ENDLIST|DISCONTINUITY|INDEPENDENT-SEGMENTS|PLAYLIST-TYPE:|PROGRAM-DATE-TIME:))/.test(line))local.push(line);
    }
    records.set(name,{text:local.join("\n")+"\n"});
    const line=master.split("\n").find(s=>s.includes('URI="'+name+'"'))||"";
    const label=line.match(/,NAME="([^"]*)"/)?.[1]||"";
    const lang=line.match(/,LANGUAGE="([^"]*)"/)?.[1]||"und";
    meta.push({name,type,label,lang,forced:/forced|forzati/i.test(label+lang)});
  }
  let failed=false;
  const server=http.createServer((req,res)=>{
    const entry=req.url.startsWith(token)&&records.get(req.url.slice(token.length));
    if(!entry||req.method!=="GET")return res.writeHead(404).end();
    try{
      if(entry.text)return res.writeHead(200,{"Content-Type":"application/vnd.apple.mpegurl"}).end(entry.text);
      if(entry.key)return res.end(Buffer.from(safeStorage.decryptString(fs.readFileSync(entry.real)),"base64"));
      const size=fs.statSync(entry.real).size;
      res.writeHead(200,{"Content-Length":size});
      const stream=fs.createReadStream(entry.real);
      res.on("close",()=>stream.destroy());stream.on("error",()=>{failed=true;res.destroy()});stream.pipe(res);
    }catch{failed=true;res.destroy()}
  });
  await new Promise((yes,no)=>{server.once("error",no);server.listen(0,"127.0.0.1",yes)});
  return {failed:()=>failed,meta,base:"http://127.0.0.1:"+server.address().port+token,close(){server.close();server.closeAllConnections()}};
}
async function convert(j,dir,format,signal){
  const dst=destination(j,format);
  const tmp=path.join(dst.dir,"."+randomUUID()+".part");
  let source;
  try{
    const args=["-y","-progress","pipe:1","-nostats"],maps=[],labels=[],tracks={audio:[],subs:[]};
    if(j.main==="video.mp4"){
      args.push("-protocol_whitelist","file","-f","mov","-i",path.join(dir,"video.mp4"));
      maps.push("-map","0:v:0","-map","0:a?","-map","0:s?");
    }else{
      source=await localSource(dir);
      const inputs=source.meta.sort((a,b)=>Number(b.type==="v")-Number(a.type==="v"));
      const separate=inputs.some(t=>t.type==="a");
      for(const [i,t] of inputs.entries()){
        args.push("-protocol_whitelist","http,tcp,crypto","-allowed_extensions","ALL","-allowed_segment_extensions","ALL","-extension_picky","0","-f","hls","-i",source.base+t.name);
        maps.push("-map",i+":"+t.type+":0");
        if(t.type==="v"){
          if(!separate)maps.push("-map",i+":a?");
          continue;
        }
        const arr=t.type==="s"?tracks.subs:tracks.audio;
        const spec=t.type+":"+arr.length;
        const code=t.lang.toLowerCase().split("-")[0];
        const lang=({it:"ita",en:"eng",fr:"fra",de:"deu",es:"spa",ja:"jpn"})[code]||(/^[a-z]{3}$/.test(code)?code:"und");
        labels.push("-metadata:s:"+spec,"language="+lang,"-metadata:s:"+spec,"title="+t.label,"-metadata:s:"+spec,"handler_name="+t.label);
        if(t.forced&&t.type==="s")labels.push("-disposition:"+spec,"forced");
        arr.push(t.label||lang);
      }
    }
    args.push(...maps,...labels,"-c:v","copy","-c:a","copy","-c:s",format==="mp4"?"mov_text":"srt","-metadata","title="+(j.target.name||j.target.title));
    if(format==="mp4")args.push("-movflags","+faststart");
    args.push("-f",format==="mp4"?"mp4":"matroska",tmp);
    await run(args,signal,true);
    if(source){
      const report=await run(['-protocol_whitelist','file','-progress','pipe:1','-i',tmp,'-map','0:v:0','-c','copy','-f','null','-'],signal,true);
      const seconds=[...fs.readFileSync(path.join(dir,"video.m3u8"),"utf8").matchAll(/^#EXTINF:([\d.]+)/gm)].reduce((s,m)=>s+Number(m[1]),0);
      const end=Number([...report.matchAll(/out_time_us=(\d+)/g)].at(-1)?.[1]||0)/1e6;
      if(source.failed()||end+Math.max(2,seconds*0.002)<seconds)throw Error("Video incompleto ("+end+" / "+seconds+" s). Originali conservati.");
    }
    signal.throwIfAborted();
    const bytes=fs.statSync(tmp).size;
    if(bytes<1024)throw Error("Video incompleto");
    for(let i=1;i<=1000;i++){
      const name=dst.label+(i===1?"":" ("+i+")")+"."+format;
      const file=path.join(dst.dir,name);
      if(fs.existsSync(file))continue;
      try{
        try{await fs.promises.link(tmp,file)}
        catch(e){
          if(e.code==="EEXIST")throw e;
          await fs.promises.copyFile(tmp,file,fs.constants.COPYFILE_EXCL);
        }
      }catch(e){if(e.code==="EEXIST")continue;throw e}
      return {name,file,bytes,tracks};
    }
    throw Error("Troppi file con lo stesso nome");
  }finally{source?.close();await fs.promises.unlink(tmp).catch(()=>{})}
}
module.exports={convert,moviePath,destination,run};

