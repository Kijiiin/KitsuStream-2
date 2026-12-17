"use client";
import Link from "next/link";
import {useEffect,useRef,useState} from "react";
import {DetailActions} from "@/components/DetailActions";
import {PlayIcon,CheckIcon} from "@/components/Icons";
import {useUser} from "@/components/UserProvider";
import {AnimeCard} from "./AnimeCatalog";
import {useAnimeState} from "./useAnimeState";
import {type Anime,type Episode,type Block,type Page,type Video,animeItem,art,audio,auPath,count,format,getAnime,getBlock,origin,readJSON,reference,seasons,statusNames,time,animeGenres} from "@/lib/anime";

export default function AnimeDetail({id,slug,ep,language,from}:{id:number;slug:string;ep?:number;language?:string;from:string}){
 const [a,setAnime]=useState<Anime|null>(null);
 const [related,setRelated]=useState<Anime[]>([]);
 const [retry,setRetry]=useState(0);
 const [failed,setFailed]=useState(false);
 const [open,setOpen]=useState(false);
 const {ready}=useUser();
 const player=useAnimeState();
 useEffect(()=>{
   const abort=new AbortController();
   setFailed(false);
   getAnime(id,slug,abort.signal).then(result=>{
     if(abort.signal.aborted)return;
     setAnime(result);
     const query=new URLSearchParams({sort_by:"views",type:result.type==="movie"?"movie":"tv"});
     for(const g of result.genres?.slice(0,2)||[])query.append("genres[]",String(g.id));
     readJSON<Page<Anime>>(origin+"/api/archive?"+query,abort.signal).then(p=>{
      if(!abort.signal.aborted)setRelated(p.data.filter(x=>x.id!==id&&!(x as Anime&{is_adult?:boolean}).is_adult).slice(0,5))
     }).catch(()=>{});
   }).catch(()=>{if(!abort.signal.aborted)setFailed(true)});
   return ()=>abort.abort()
 },[id,slug,retry]);
 const back=<Link className="back-link" href={from}>← {from.startsWith("/lista")?"La mia lista":from.startsWith("/anime/archivio")?"Archivio":"Ultimi episodi"}</Link>;
 if(failed)return <div className="container page">{back}<p role="alert">Scheda non disponibile.</p><button className="btn" onClick={()=>setRetry(r=>r+1)}>Riprova</button></div>;
 if(!a)return <div className="container page">{back}<p>Caricamento…</p></div>;
 const poster=art(a,"poster",460)||art(a),banner=art(a,"banner",1900)||art(a,"cover",1900)||poster;
 const movie=a.type==="movie";
 const genres=a.genres?.slice(0,3).map(g=>animeGenres.find(x=>x.id===g.id)?.name||g.name).join(" · ");
 const plot=(a.plot||"").replace(/<br\s*\/?>/gi,"\n").replace(/<[^>]+>/g,"").trim();
 const alt=[a.title_ja,a.title_it].find(t=>t&&t!==a.title);
 const total=a.total_episodes||count(a);
 const item=animeItem(a);
 const controls=ready&&player.state?<EpisodeActions key={id} {...{a,player,ep,language}}/>:<p className="muted">Caricamento episodi…</p>;
 return <div className="anime-page au-detail">
  <section className="detail-hero">
   <div className="hero-backdrop">{banner&&<img src={banner} referrerPolicy="no-referrer" alt=""/>}</div>
   <div className="container detail-inner">
    <div className="detail-poster">{poster&&<img src={poster} alt={a.title} referrerPolicy="no-referrer"/>}</div>
    <div className="detail-text">{back}
     <div className="au-title"><h1>{a.title}</h1>{alt&&<p className="original">{alt}</p>}</div>
     <div className="meta">{[a.year,format[a.type],!movie&&total?total+" episodi":null,a.episode_runtime?a.episode_runtime+" min":null,genres].filter(Boolean).map(tag=><span key={String(tag)}>{tag}</span>)}
      {Number(a.score)>0&&<span className="meta-hot">★ {String(a.score).replace(".",",")} AnimeUnity</span>}
      {a.default_status&&<span className="meta-ok">{statusNames[a.default_status]||a.default_status}</span>}</div>
     {plot&&<div className="au-description"><p className={"overview "+(!open&&plot.length>320?"au-short":"")}>{plot}</p>
      {plot.length>320&&<button className="au-expand" aria-expanded={open} onClick={()=>setOpen(!open)}>{open?"Mostra meno":"Leggi di più"}</button>}</div>}
     <div className="credits-line">{!!a.studios?.length&&<span>Studio　<strong>{a.studios.map(s=>s.name).join(", ")}</strong></span>}
       {a.season&&<span>Stagione　<strong>{seasons[a.season]} {a.year}</strong></span>}</div>
     {controls}
     {ready&&<DetailActions item={item}/>}
    </div>
   </div>
  </section>
  <div className="container page au-under">
   {!movie&&<div id="au-outlet"/>}
   {!!related.length&&<section className="section"><h2>{movie?"Film simili":"Anime simili"}</h2><div className="release-grid">{related.map(other=><AnimeCard key={other.id} a={other} from={from}/>)}</div></section>}
  </div>
 </div>
}

import {createPortal} from "react-dom";
type Controls={a:Anime;player:ReturnType<typeof useAnimeState>;ep?:number;language?:string};
const visible=(e:Episode)=>e.videos.filter(v=>!v.is_hidden&&v.id>0);
function EpisodeActions({a,player,ep,language}:Controls){
 const {state,inApp,saveBrowser,setSnapshot}=player;
 const movie=a.type==="movie",id=a.id,ref=reference(a);
 const history=Object.values(state?.progress||{}).filter(x=>x.id===ref||x.animeId===id).sort((x,y)=>y.at-x.at);
 const last=history[0];
 const seen=new Set(history.filter(x=>x.watched).map(x=>x.n));
 const first=last?(last.watched&&last.n<count(a)?last.n+1:last.n):1;
 const [target,setTarget]=useState(movie?1:ep??first);
 const [lang,setLang]=useState(language||(!last?.watched&&ep==null&&last?.lang)||state?.language||"ita");
 const [start,setStart]=useState(1);
 const [block,setBlock]=useState<Block|null>(null);
 const [page,setPage]=useState(0);
 const [error,setError]=useState("");
 const [retry,setRetry]=useState(0);
 const [busy,setBusy]=useState(false);
 const [outlet,setOutlet]=useState<HTMLElement|null>(null);
 const [notice,setNotice]=useState("");
 const played=useRef(0),reveal=useRef(false);
 const total=block?.total??count(a),offset=block?.offset??1;
 const size=block?.tab_size||120,per=[20,15,12,10,5,1].find(n=>size%n===0)||1;
 const group=Math.floor(page*per/size)*size+1;
 const displayed=block?.start===group?block.episodes.slice(page*per%size,page*per%size+per):[];
 const selected=displayed.find(v=>Number(v.number)===target)||displayed[0];
 const versions=selected?visible(selected):[];
 const preferred=(v:Video[])=>v.find(t=>t.language===lang)||v.find(t=>t.language==="ita")||v[0];
 const current=preferred(versions);
 function go(n:number,scroll=true){
   const next=Math.max(0,Math.floor((n-offset)/per));
   setTarget(n);setPage(next);setStart(Math.floor(next*per/size)*size+1);reveal.current=scroll
 }
 useEffect(()=>{setOutlet(document.getElementById("au-outlet"))},[]);
 useEffect(()=>{
   if(!played.current||!last||last.at<played.current)return;
   played.current=0;
   if(last.lang)setLang(last.lang);
   go(first,false);
 },[state]);
 useEffect(()=>{
   const ctl=new AbortController();
   setError("");
   getBlock(id,start,ctl.signal).then(p=>{
    if(ctl.signal.aborted)return;
    const step=[20,15,12,10,5,1].find(n=>p.tab_size%n===0)||1;
    const next=Math.max(0,Math.floor((Math.min(target,p.offset+p.total-1)-p.offset)/step));
    const base=1+Math.floor(next*step/p.tab_size)*p.tab_size;
    setBlock(p);setPage(next);if(base!==start)setStart(base)
   }).catch(()=>{if(!ctl.signal.aborted)setError("Elenco episodi non disponibile.")});
   return ()=>ctl.abort()
 },[id,start,retry]);
 useEffect(()=>{
   if(!reveal.current||!selected||Number(selected.number)!==target)return;
   reveal.current=false;
   const node=document.querySelector("#au-episodes .is-next");
   node?.scrollIntoView({block:"center"})
 },[target,block,page,selected]);
 async function mark(e:Episode){
   if(busy)return;
   setBusy(true);setNotice("");
   const n=Number(e.number),watched=!seen.has(n);
   try{
    if(window.kitsuAnime)setSnapshot(await window.kitsuAnime.watched({id,slug:a.slug,n,lang,watched}));
    else saveBrowser(ref+":"+n,watched?{animeId:id,id:ref,n,watched,seconds:0,at:Date.now(),title:a.title,lang}:null,a);
    if(watched&&n===target&&n<offset+total-1)go(n+1,false)
   }catch{setNotice("Non ho potuto salvare la puntata. Riprova.")}
   finally{setBusy(false)}
 }
 function playButton(e:Episode,big=false){
   const v=preferred(visible(e)),n=Number(e.number);
   if(!v||!block)return <span className="muted">Non disponibile</span>;
   const pos=state?.progress[ref+":"+n];
   const resume=pos&&!pos.watched&&pos.seconds>0;
   const text=big?(resume?"Riprendi da "+time(pos.seconds):movie?"Guarda il film":"Guarda episodio "+n):(resume?"Riprendi":"Guarda");
   const title=text+" · "+audio(v.language);
   const css="btn "+(big?"btn-primary au-watch":"btn-outline btn-sm au-play-row");
   const content=<><PlayIcon/><span>{text}</span></>;
   if(!inApp)return <a className={css} href={origin+auPath(a)+"/"+v.id} target="_blank" rel="noopener noreferrer" title={title+" · AnimeUnity"}>{content}</a>;
   return <button className={css} type="button" disabled={busy} title={title} aria-label={title} onClick={async()=>{
    setBusy(true);setNotice("");played.current=Date.now();
    try{await window.kitsuAnime!.play({id,slug:a.slug,n,lang:v.language,start:block.start,video:v.id})}
    catch{played.current=0;setNotice("Impossibile aprire questa versione. Aggiorna la scheda o riprova.")}
    finally{setBusy(false)}
   }}>{content}</button>
 }
 const rows=<section className="section" id="au-episodes">
  <div className="section-head"><h2>Episodi <span>{total||""}</span></h2>
   {total>per&&<div className="row au-nav">
     <form id="au-jump" onSubmit={e=>{e.preventDefault();go(Number(new FormData(e.currentTarget).get("n")))}}>
       <input required name="n" type="number" aria-label="Numero episodio" min={offset} max={offset+total-1} placeholder="N. episodio"/><button className="btn btn-sm">Vai</button>
     </form>
     <div className="row au-pages">
      <button className="icon-btn" aria-label="Episodi precedenti" disabled={!page} onClick={()=>go(offset+(page-1)*per,false)}>‹</button>
      <select className="pill" id="au-group" aria-label="Intervallo episodi" value={page} onChange={e=>go(offset+Number(e.target.value)*per,false)}>
       {Array.from({length:Math.ceil(total/per)},(_,i)=><option key={i} value={i}>{offset+i*per} – {offset+Math.min(total,(i+1)*per)-1}</option>)}
      </select>
      <button className="icon-btn" aria-label="Episodi successivi" disabled={(page+1)*per>=total} onClick={()=>go(offset+(page+1)*per,false)}>›</button>
     </div>
   </div>}
  </div>
  <div className="list-box">{displayed.map(e=>{
   const n=Number(e.number),v=preferred(visible(e)),done=seen.has(n),pos=state?.progress[ref+":"+n];
   const label="Episodio "+n;
   return <div key={e.id} className={"ep-row "+(selected?.id===e.id?"is-next":"")} data-num={n}>
    <button className="still" onClick={()=>setTarget(n)}>E{n}</button>
    <div className="info"><button className="au-row-title" onClick={()=>{setTarget(n);document.getElementById("au-controls")?.scrollIntoView({block:"center"})}}>{label}</button>
     <p>{[v?.runtime?Math.round(v.runtime/60)+" min":"",v?audio(v.language):"",e.is_filler?"Filler":"",done?"Visto":pos?.seconds?"Riprendi da "+time(pos.seconds):""].filter(Boolean).join(" · ")}</p></div>
    {selected?.id===e.id&&<span className="tag">Selezionato</span>}
    {playButton(e)}<button className="check check-lg" disabled={busy} aria-label={label+(done?" · Segna come non visto":" · Segna come visto")} aria-pressed={done} onClick={()=>mark(e)}><CheckIcon/></button>
   </div>
  })}</div>
 </section>;
 return <div id="au-controls">
  {versions.length>0&&<div className="au-lang"><span>Audio</span><div className="seg">{versions.map(v=>
   <button key={v.id} data-choice={v.language} aria-pressed={v.id===current?.id} onClick={()=>setLang(v.language)}>{audio(v.language)}</button>)}</div></div>}
  {!movie&&!!seen.size&&total>0&&<div className="progress-box"><span>{seen.size} di {total} episodi visti</span><div className="bar"><span style={{width:Math.min(100,seen.size/total*100)+"%"}}/></div></div>}
  <div className="row au-buttons">{error?<><span>{error}</span><button className="btn" onClick={()=>setRetry(n=>n+1)}>Riprova</button></>:selected?playButton(selected,true):<span>{block&&!block.episodes.length?"In arrivo":"Caricamento…"}</span>}
   {!movie&&!!displayed.length&&<button className="btn btn-outline" onClick={()=>document.getElementById("au-episodes")?.scrollIntoView({block:"start"})}>Episodi ↓</button>}
  </div>
  {notice&&<p role="alert">{notice}</p>}
  {outlet&&!movie&&createPortal(rows,outlet)}
 </div>
}
