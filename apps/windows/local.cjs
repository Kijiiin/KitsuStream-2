"use strict";
const path = require("node:path");
const fs = require("node:fs");
const ORIGIN = "kitsu://catalog";
const HOME = ORIGIN+"/";
const local = value => typeof value === "string" && value.startsWith(HOME);
const tmdb = /^\/(?:trending\/(?:movie|tv|all)\/week|(?:movie|tv)\/(?:popular|top_rated|now_playing|on_the_air|\d+)|tv\/\d+\/season\/\d+|movie\/\d+\/credits|discover\/(?:movie|tv)|search\/(?:multi|movie|tv|person)|collection\/\d+|person\/(?:popular|\d+))$/;
const anime = /^\/(?:api\/(?:home\/latest-episodes|archive|anime\/[1-9]\d{0,8}\/episodes)|anime\/[1-9]\d{0,8}-[a-z0-9-]{1,400})$/i;
const headers = {"Cache-Control":"no-store","X-Content-Type-Options":"nosniff","Cross-Origin-Resource-Policy":"same-origin"};
const json=(body,status=200)=>Response.json(body,{status,headers});
const error=(status=400)=>json({error:"Richiesta non disponibile."},status);
const types={".html":"text/html",".css":"text/css",".js":"text/javascript",".woff2":"font/woff2",
  ".woff":"font/woff",".png":"image/png",".ico":"image/x-icon"};
function watch(params,config){
  const kind=params.get("kind"), movie=kind==="movie";
  if(!movie && kind!=="tv")return error();
  const valid=k=>/^[1-9]\d*$/.test(params.get(k))&&Number.isSafeInteger(Number(params.get(k)));
  if (!valid("tmdbId") || (!movie&&(!valid("season")||!valid("episode"))))return error();
  const u=new URL(config[kind].replace(/\{(tmdbId|season|episode)\}/g,(_,k)=>params.get(k)||""));
  if(u.protocol!=="https:"||u.username||u.password)return error();
  if(movie&&params.has("startAt")){
    if(!valid("startAt"))return error();
    u.searchParams.set("startAt",params.get("startAt"));
  }
  return json({url:u.href});
}
function createService(folder,config,transport=fetch){
  const root=path.join(folder,"ui");
  return async function request(input,options={}){
    const address=String(input);
    if(!local(address)||address.length>8192)return error();
    const u=new URL(address);
    const p=u.pathname;
    if(p==="/api/ready")return json({ready:!!config.token});
    if(p==="/api/watch-url")return watch(u.searchParams,config);
    const isTmdb=p.startsWith("/api/tmdb/"), isAnime=p.startsWith("/data/anime/");
    if(isTmdb||isAnime){
      const route=p.slice(isTmdb?9:11);
      if(!(isTmdb?tmdb:anime).test(route))return error();
      const url=new URL((isTmdb?"https://api.themoviedb.org/3":"https://animeunity.cv")+route+u.search);
      const opts={credentials:"omit",redirect:"error",headers:{},signal:options.signal?
        AbortSignal.any([options.signal,AbortSignal.timeout(15000)]):AbortSignal.timeout(15000)};
      if(isTmdb){
        if(!config.token)return error(401);
        url.searchParams.set("language","it-IT");
        url.searchParams.delete("api_key");
        if(/^[a-f0-9]{32}$/i.test(config.token))url.searchParams.set("api_key",config.token);
        else opts.headers.Authorization="Bearer "+config.token;
      }
      try{
        const r=await transport(url,opts);
        if(!r.ok)return error(r.status>=400?r.status:502);
        const body=await r.arrayBuffer();
        if(body.byteLength>8*1024*1024)return error(502);
        // Anime detail HTML is parsed as text only and is never executed locally.
        return new Response(body,{headers:{...headers,"Content-Type":isAnime?"text/plain; charset=utf-8":"application/json"}});
      }catch{return error(502)}
    }
    if(/^\/(?:api|data)\//.test(p))return error(404);
    const file = /^\/(?:assets\/)?[\w-]+\.(?:js|css|woff2?|png|ico)$/.test(p)?p.slice(1):"index.html";
    try{
      const data=await fs.promises.readFile(path.join(root,file));
      const extra=file==="index.html"?{"Content-Security-Policy":
        "script-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; frame-src https:; form-action 'self'"}:{};
      return new Response(data,{headers:{...headers,...extra,"Content-Type":types[path.extname(file)]}});
    }catch{return error(404)}
  };
}
let service;
function install({app,session,safeStorage,ipcMain}){
  const folder=path.join(__dirname,"client");
  const config=JSON.parse(fs.readFileSync(path.join(folder,"providers.json"),"utf8"));
  const file=path.join(app.getPath("userData"),"tmdb.bin");
  try{config.token=safeStorage.decryptString(fs.readFileSync(file))}catch{}
  service=createService(folder,config);
  const ses=session.fromPartition("persist:kitsu-ui");
  ses.setPermissionRequestHandler((wc,p,cb)=>cb(p==="fullscreen"));
  ses.setPermissionCheckHandler((wc,p)=>p==="fullscreen");
  ses.protocol.handle("kitsu",req=>req.method==="GET"?service(req.url,{signal:req.signal}):error(405));
  ipcMain.handle("catalog:token",(e,token)=>{
    if(e.sender.session!==ses || e.senderFrame!==e.sender.mainFrame || !local(e.senderFrame.url) ||
      typeof token!=="string"||!/^[a-zA-Z0-9._-]{20,1500}$/.test(token))throw Error("Credenziale non valida");
    fs.writeFileSync(file,safeStorage.encryptString(token));
    config.token=token;
    return true;
  });
}
module.exports={ORIGIN,HOME,local,createService,install,request:(u,opts)=>service(u,opts)};
