"use client";
import Link from "next/link";
import {useState} from "react";
import {useUser} from "@/components/UserProvider";
import {auPath,animeItem,time,reference} from "@/lib/anime";
import {useAnimeState} from "./useAnimeState";

export function AnimeTransfer(){
 const {state,desktop}=useAnimeState();
 const {find,importItems}=useUser();
 const [message,setMessage]=useState("");
 const [busy,setBusy]=useState(false);
 if(!state||!desktop)return null;
 const catalog=state.catalog;
 const missing=state.list.filter(key=>{
   const a=catalog[key];
   return !a||!find(animeItem(a).type,a.id);
 });
 async function migrate(){
  if(!state||!window.kitsuAnime||busy)return;
  setBusy(true);
  try{
   const items=[];
   for(const ref of missing){
    const a=state.catalog[ref]||await window.kitsuAnime.legacy(ref);
    if(a&&reference(a)===ref)items.push({...animeItem(a),addedAt:Date.now()})
   }
   const n=await importItems(items,"Anime salvati su Windows");
   setMessage("Titoli importati da Windows · "+n);
  }catch{setMessage("Importazione non riuscita. Riprova.")}
  finally{setBusy(false)}
 }
 return <>{!!missing.length&&<div className="row"><button type="button" className="btn btn-sm" disabled={busy} onClick={migrate}>{busy?"Importazione…":"Importa dalla vecchia lista Windows ("+missing.length+")"}</button></div>}
 {message&&<span role="status">{message}</span>}<ContinueAnime state={state}/></>
}

export function ContinueAnime({state}:{state:NonNullable<ReturnType<typeof useAnimeState>["state"]>}){
 const rows=Object.values(state.progress).filter(v=>!v.watched&&v.seconds>0&&state.catalog[v.id]).sort((a,b)=>b.at-a.at);
 const recent=rows.filter((p,i)=>rows.findIndex(x=>x.id===p.id)===i).slice(0,8);
 if(!recent.length)return null;
 return <section className="section"><h2>Continua a guardare</h2><div className="ep-grid">{recent.map(p=>{
   const a=state.catalog[p.id];
   return <Link key={p.id} className="ep-card" href={auPath(a)+"?ep="+p.n+"&audio="+encodeURIComponent(p.lang)}>
    <span className="info"><span className="name">{a.title}</span><span className="tag">{a.type==="movie"?"":"E"+p.n+" · "}Riprendi da {time(p.seconds)}</span></span></Link>
 })}</div></section>
}
