"use client";

import Link from "next/link";
import {useEffect,useRef,useState} from "react";
import {useRouter,useSearchParams} from "next/navigation";
import {art,animeGenres,auPath,count,format,language,origin,readJSON,seasons,statusNames,type Anime,type Release,type Page} from "@/lib/anime";
import {SaveHeart} from "@/components/SaveHeart";
import { ContinueWatchingAnime } from "./ContinueWatchingAnime";
import {animeItem} from "@/lib/anime";
import options from "@/lib/anime-filters.json";

const latest="/anime",archive="/anime/archivio";
const langOptions={all:"Tutti",sub:"Sub",dub:"Dub"};
const number=(s:string|null,max=9999)=>Math.min(max,Math.max(1,parseInt(s||"",10)||1));
const target=(base:string,p:URLSearchParams)=>base+(p.size?"?"+p:"");
function withPage(params:URLSearchParams,n:number){
 const next=new URLSearchParams(params);next.set("page",String(n));return next
}
function Pages({params,max,isArchive}:{params:URLSearchParams;max:number;isArchive:boolean}){
 const page=number(params.get("page"));
 const router=useRouter();
 if(max<=1)return null;
 const path=isArchive?archive:latest;
 const href=(n:number)=>target(path,withPage(params,n));
 return <nav className={"pagination "+(isArchive?"ar-nav":"feed-pages")} aria-label="Pagine anime">
 {page>1?<Link aria-label="Pagina precedente" href={href(page-1)} prefetch={false}>‹</Link>:<span className="off">‹</span>}
 {max<=300?<select aria-label="Scegli pagina" className="page-select" value={page}
   onChange={event=>router.push(href(Number(event.target.value)))}>
   {Array.from({length:max},(_,i)=><option value={i+1} key={i}>Pagina {i+1} di {max}</option>)}
 </select>:<form className="page-jump" onSubmit={event=>{
   event.preventDefault();
   const n=Number(new FormData(event.currentTarget).get("n"));
   if(Number.isInteger(n)&&n>=1&&n<=max)router.push(href(n));
 }}>
   <input key={page} name="n" type="number" aria-label="Numero pagina" inputMode="numeric" min={1} max={max} required defaultValue={page}/>
   <button className="btn btn-sm" type="submit">Vai</button>
 </form>}
 {page<max?<Link aria-label="Pagina successiva" href={href(page+1)} prefetch={false}>›</Link>:<span className="off">›</span>}
 </nav>;
}

export function AnimeCard({a,r,from,lang}:{a:Anime;r?:Release;from?:string;lang?:string}){
 const params=new URLSearchParams();
 if(from)params.set("da",from);
 if(r)params.set("ep",r.episode.number);
 if(lang||r)params.set("audio",r?.language||lang||"");
 const langs=r?[r.language]:a.variants?.map(v=>v.language)||[];
 const badges=<>{langs.includes("ita")&&<span className="language ita">DUB ITA</span>}{langs.some(l=>l!=="ita")&&<span className="language">SUB ITA</span>}</>;
 const image=art(a);
 return <article className="release" data-anime={a.id} data-episode={r?.id}>
  <Link href={target(auPath(a),params)} prefetch={false} className="open-ep">
   <span className="poster"><span className="poster-fallback">{a.title}</span>
    {image&&<img src={image} alt="" loading="lazy" referrerPolicy="no-referrer" onError={e=>e.currentTarget.hidden=true}/>}
    {r?<><span className="ep-tag">EP {r.episode.number}</span>{badges}</>:<>
     {Number(a.score)>0&&<span className="ar-score">★ {a.score.replace(".",",")}</span>}
     <span className="arc-badges">{badges}</span></>}
   </span>
   <span className="arc-foot"><span className="ep-title">{a.title}</span>
   {!r&&<span className="muted">{[a.year,format[a.type],a.type==="movie"?a.episode_runtime&&a.episode_runtime+" min":(a.total_episodes||count(a))?(a.total_episodes||count(a))+" ep.":""].filter(Boolean).join(" · ")}</span>}</span>
  </Link>
  {!r&&<SaveHeart item={animeItem(a)} source="Archivio anime"/>}
 </article>
}
const named=(list:{id:number;name:string}[])=>Object.fromEntries(list.map(x=>[x.id,x.name]));
const years=Object.fromEntries(Array.from({length:new Date().getFullYear()-1968},(_,i)=>[i+1970,String(i+1970)]));
const choices:Record<string,[string,Record<string,string>]>={
 "genres[]":["Genere",named(animeGenres)],type:["Formato",format],language:["Audio",language],status:["Stato",statusNames],
 year_from:["Anno iniziale",years],year_to:["Anno finale",years],season:["Stagione",seasons],"studio[]":["Studio",named(options.animeStudios)],
 country:["Paese",{JP:"Giappone",CN:"Cina",KR:"Corea",TW:"Taiwan",US:"Stati Uniti"}],
 source:["Origine",Object.fromEntries(options.animeSources.map(v=>[v,v.replaceAll("_"," ")]))],
 sort_by:["Ordina per",{views:"Più visti",score:"Più votati",members:"Più seguiti",latest:"Ultimi aggiunti",title_az:"Titolo A–Z",title_za:"Titolo Z–A"}],
};
const main=["genres[]","type","language","status"],more=["year_from","year_to","season","studio[]","country","source"];
function Filters({params}:{params:URLSearchParams}){
 const query=params.get("query")||"";
 const [text,setText]=useState(query);
 const [extra,setExtra]=useState(more.some(k=>params.has(k)));
 const timer=useRef<ReturnType<typeof setTimeout>|null>(null);
 function cancel(){if(timer.current)clearTimeout(timer.current)}
 useEffect(()=>{setText(query);return cancel},[query]);
 function apply(p:URLSearchParams){
  cancel();p.delete("page");
  window.history.replaceState(null,"",target(archive,p))
 }
 function update(key:string,value:string,remove=false){
  const p=new URLSearchParams(params);
  const title=key==="query"?value.trim():text.trim();
  if(title)p.set("query",title);else p.delete("query");
  if(key!=="query"){
    if(key==="genres[]"){
     if(remove)p.delete(key,value);else if(value&&!p.getAll(key).includes(value))p.append(key,value)
    }else if(value)p.set(key,value);else p.delete(key);
    if(p.has("year_from")&&p.has("year_to")&&Number(p.get("year_from"))>Number(p.get("year_to")))p.set(key==="year_from"?"year_to":"year_from",value)
  }
  apply(p)
 }
 function pick(k:string){
  const [label,values]=choices[k],multi=k==="genres[]",selected=params.getAll(k),val=multi?"":selected[0]||"";
  const first=k==="sort_by"?(query?"Pertinenza":"Più visti"):label;
  const entries=Object.entries(values);
  if(k.startsWith("year_"))entries.reverse();
  else if(multi||k==="studio[]")entries.sort((a,b)=>a[1].localeCompare(b[1],"it"));
  return <label key={k} className={"ar-pick"+(selected.length?" on":"")} data-key={k}>
   <span>{multi&&selected.length?"Genere ("+selected.length+")":values[val]||first}</span>⌄
   <select aria-label={label} name={k} value={val} onChange={e=>update(k,e.target.value)}>
    <option value="">{first}</option>
    {entries.map(([v,name])=><option key={v} disabled={multi&&selected.includes(v)} value={v}>{name}</option>)}
   </select></label>
 }
 return <form id="arc-form" role="search" onSubmit={e=>{e.preventDefault();update("query",text)}}>
  <div className="ar-field"><input type="search" id="arc-q" aria-label="Cerca anime" maxLength={100} value={text} placeholder="Cerca un anime per titolo…" onChange={e=>{
    const v=e.target.value;setText(v);cancel();timer.current=setTimeout(()=>update("query",v),420)
  }}/><button className="btn btn-primary btn-sm">Cerca</button></div>
  <div className="ar-row"><div className="ar-controls">{main.map(pick)}
  <button type="button" className="filter-more" aria-expanded={extra} onClick={()=>setExtra(!extra)}>Altri filtri</button></div>
  {pick("sort_by")}</div>
  {extra&&<div id="ar-extra">{more.map(pick)}</div>}
  {Array.from(params.keys()).some(k=>k!=="page")&&<div className="ar-chosen">
   {[...params].map(([k,v])=>choices[k]?.[1][v]?<button type="button" className="picked" key={k+v} onClick={()=>update(k,v,true)}>{choices[k][0]} · {choices[k][1][v]} ×</button>:null)}
   <button type="button" className="filter-reset" onClick={()=>{setText("");apply(new URLSearchParams())}}>Azzera tutto</button>
  </div>}
 </form>
}
type Snapshot={url:string;page:Page<Release|Anime>;stamp:number};
function cached(url:string):Snapshot|null{
 try{const item=JSON.parse(localStorage.getItem(url)||"null");return item?.url===url&&Array.isArray(item.page?.data)?item:null}catch{return null}
}
export default function AnimeCatalog({isArchive=false}:{isArchive?:boolean}){
 const args=useSearchParams();
 const params=new URLSearchParams();
 if(isArchive){
   const q=args.get("query")?.slice(0,100).trim();if(q)params.set("query",q);
   for(const [k,v] of args)if(choices[k]?.[1]?.[v]){if(k==="genres[]"){if(!params.getAll(k).includes(v))params.append(k,v)}else params.set(k,v)}
 }else if(["sub","dub"].includes(args.get("language")||""))params.set("language",args.get("language")!);
 const page=number(args.get("page"),isArchive?9999:9);
 if(page!==1)params.set("page",String(page));
 const nav=target(isArchive?archive:latest,params);
 const request=new URLSearchParams(params);
 if(!isArchive)request.set("per_page","20");
 else if(!request.has("query")&&!request.has("sort_by"))request.set("sort_by","views");
 const url=origin+(isArchive?"/api/archive?":"/api/home/latest-episodes?")+request;
 const [snapshot,setSnapshot]=useState<Snapshot|null>(null);
 const [error,setError]=useState("");
 const [loading,setLoading]=useState(true);
 const [reload,setReload]=useState(0);
 useEffect(()=>{
  let stopped=false,requesting=false,timer:ReturnType<typeof setTimeout>|undefined;
  const ctl=new AbortController();
  setSnapshot(!isArchive?cached(url):null);setError("");
  async function load(){
   if(requesting||stopped||document.hidden)return;
   requesting=true;setLoading(true);clearTimeout(timer);
   try{
    const result=await readJSON<Page<Release|Anime>>(url,ctl.signal);
    if(stopped)return;
    if(!Array.isArray(result.data)||result.current_page!==page)throw Error("Pagina non disponibile");
    const now={page:result,url,stamp:Date.now()};
    setSnapshot(now);setError("");
    if(!isArchive)try{localStorage.setItem(url,JSON.stringify(now))}catch{}
   }catch(e){if(!stopped)setError(e instanceof Error?e.message:"Errore di rete")}
   finally{requesting=false;if(!stopped){setLoading(false);if(!isArchive)timer=setTimeout(load,60000)}}
  }
  load();
  document.addEventListener("visibilitychange",load);window.addEventListener("online",load);
  return ()=>{stopped=true;ctl.abort();clearTimeout(timer);document.removeEventListener("visibilitychange",load);window.removeEventListener("online",load)}
 },[url,isArchive,page,reload]);
 const data=snapshot?.url===url?snapshot.page:null;
 const max=isArchive?data?.last_page||1:9;
 const pages=<Pages params={params} max={max} isArchive={isArchive}/>;
 const summary=<span id="ep-count">{data?data.total.toLocaleString("it-IT")+" "+(isArchive?"titoli":"uscite")+" · Pagina "+page+" di "+max:loading?"Caricamento…":""}</span>;
 return <div className={"container page anime-page "+(isArchive?"archive":"latest")}>
  {!isArchive && <ContinueWatchingAnime from={nav} />}
  <div className="anime-head"><h1 className="page-title">{isArchive?"Archivio anime":"Ultimi episodi"}</h1>
   <nav className="anime-toggle" aria-label="Sezioni anime"><Link href={latest} aria-current={!isArchive?"page":undefined}>Ultimi episodi</Link><Link href={archive} aria-current={isArchive?"page":undefined}>Archivio</Link></nav></div>
  {isArchive?<><Filters params={params}/><div className="ar-total">{summary}{pages}</div></>:<>
    <div className="feed-head muted">{summary}<div className="sync"><span id="fresh" data-status={error?"offline":loading?"loading":"live"}>{loading?"Aggiornamento…":(error?"Copia salvata":"Aggiornato alle")}{data&&snapshot&&!loading?" "+new Date(snapshot.stamp).toLocaleTimeString("it-IT"):""}</span><button className="pill" id="reload" disabled={loading} onClick={()=>setReload(n=>n+1)}>Aggiorna</button></div></div>
    <div className="toolbar"><div className="seg">{Object.entries(langOptions).map(([v,label])=><Link key={v} href={latest+(v==="all"?"":"?language="+v)} aria-current={(params.get("language")||"all")===v?"page":undefined}>{label}</Link>)}</div>{pages}</div>
  </>}
  {error&&!data&&<div className="empty" role="alert">Non riesco a caricare AnimeUnity. <button className="btn" onClick={()=>setReload(n=>n+1)}>Riprova</button></div>}
  {data&&!data.data.length&&<div className="empty">Nessun titolo trovato. Prova con un altro titolo o togli un filtro.</div>}
  <div className="release-grid">{data?.data.map(row=>"episode" in row?<AnimeCard key={row.id} a={row.episode.anime} r={row} from={nav}/>:<AnimeCard key={row.id} a={row} from={nav} lang={params.get("language")||undefined}/>)}</div>
  {data&&pages}
 </div>
}
