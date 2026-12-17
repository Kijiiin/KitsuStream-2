import type { ListItem } from "./types";
import filters from "./anime-filters.json";

export const origin = "https://animeunity.cv";
export const animeGenres = filters.animeGenres;
type Named = {id:number;name:string};
export type Anime = {
 id:number; slug:string; title:string; title_it?:string; title_ja?:string; type:string;
 year:number; season:string; episode_runtime:number; total_episodes:number; default_status:string;
 score:string; plot?:string; anilist_id?:number; genres?:Named[]; studios?:Named[];
 variants?:{language:string; episodes_count:number}[];
 images?:Record<string,string>; image_variants?:Record<string,Record<string,string>>;
};
export type Video = { id:number; language:string; runtime:number; is_hidden:boolean };
export type Episode = {id:number; number:string; videos:Video[]; is_filler:boolean};
export type Block = {episodes:Episode[];start:number;tab_size:number;total:number;offset:number};
export type Release = {id:number;language:string;episode:{number:string;anime:Anime}};
export type Page<T> = {current_page:number;last_page:number;total:number;data:T[]};
export type Position = {id:number|string; animeId?:number;start?:number;n:number;lang:string;seconds:number;watched:boolean;at:number;title:string};
export type PlayerState = {
 list:(string|number)[];catalog:Record<string,Anime>;progress:Record<string,Position>;language:string;owner:string|null;
};
export type PlayArgs = {id:number;slug:string;n:number;lang:string;start:number;video:number};
declare global {
 interface Window {
  kitsuAnime?:{
    state:()=>Promise<PlayerState>;
    onChange:(fn:(s:PlayerState)=>void)=>()=>void;
    media:(id:number,slug:string)=>Promise<Anime>;
    episodes:(id:number,start:number)=>Promise<Block>;
    removePosition?:(args:Pick<Position,"id"|"n"|"at"> & {owner:string|null})=>Promise<PlayerState>;
    play:(args:PlayArgs)=>Promise<void>;
    watched:(args:{id:number;slug:string;n:number;lang:string;watched:boolean})=>Promise<PlayerState>;
    legacy:(ref:number|string)=>Promise<Anime|null>;
  };
 }
}
export const language:Record<string,string>={ita:"Italiano",jpn:"Giapponese",chn:"Cinese",kor:"Coreano",eng:"Inglese"};
export const audio=(l:string)=>l==="ita"?"Italiano":(language[l]||l)+" · Sub ITA";
export const format:Record<string,string>={movie:"Film",tv:"Serie TV",tv_short:"Serie breve",ova:"OVA",ona:"ONA",special:"Special"};
export const statusNames:Record<string,string>={completed:"Concluso",ongoing:"In corso",dropped:"Interrotto",upcoming:"In arrivo"};
export const seasons:Record<string,string>={winter:"Inverno",spring:"Primavera",summer:"Estate",fall:"Autunno"};
export const count=(a:Anime)=>Math.max(0,...(a.variants||[]).map(v=>v.episodes_count||0));
export const reference=(a:Anime)=>a.anilist_id&&a.anilist_id>0?a.anilist_id:"au"+a.id;
export function art(a:Anime,kind="poster",width=384) {
 const u=a.image_variants?.[kind]?.[width]||a.images?.[kind];
 return u?.startsWith("https://img.animeunity.cv/")?u:"";
}
export const animeHref=(i:ListItem)=>"/anime/"+i.id+"-"+encodeURIComponent(String(i.animeSlug));
export const auPath=(a:Anime)=>"/anime/"+a.id+"-"+encodeURIComponent(a.slug);
export function animeItem(a:Anime):ListItem {
 const movie=a.type==="movie";
 return {id:a.id,animeSlug:a.slug,type:movie?"movie":"tv",mediaType:movie?"Film":"Serie TV",year:a.year||null,
 title:a.title,poster:art(a)||null,rating:Number(a.score)||null};
}
export function time(n:number) {
 return Math.floor(n/60)+":"+String(Math.floor(n%60)).padStart(2,"0");
}
export async function readJSON<T>(url:string, signal?:AbortSignal):Promise<T> {
 const timeout=AbortSignal.timeout(15000);
 const r=await fetch(url,{credentials:"omit",referrerPolicy:"no-referrer",cache:"no-store",signal:signal?AbortSignal.any([signal,timeout]):timeout});
 if(!r.ok)throw new Error(r.status===429?"Troppe richieste. Riprova tra un minuto.":"AnimeUnity non disponibile. Riprova.");
 return r.json();
}
export async function getAnime(id:number,slug:string,signal?:AbortSignal):Promise<Anime>{
 if(!Number.isSafeInteger(id)||id<1||!/^[a-z0-9-]{1,400}$/i.test(slug))throw new Error("Titolo non valido");
 if(typeof window!=="undefined"&&window.kitsuAnime)return window.kitsuAnime.media(id,slug);
 try{return await readJSON<Anime>("/api/anime/"+id+"-"+slug,signal)}
 catch(e){
  if(signal?.aborted)throw e;
  const r=await readJSON<Page<Anime>>(origin+"/api/archive?query="+encodeURIComponent(slug.replaceAll("-"," ")),signal);
  const a=r.data.find(t=>t.id===id);if(!a)throw e;return a
 }
}
export async function getBlock(id:number,start:number,signal?:AbortSignal):Promise<Block>{
 if(window.kitsuAnime)return window.kitsuAnime.episodes(id,start);
 return readJSON<Block>(origin+"/api/anime/"+id+"/episodes?start="+start,signal)
}
type Imported={title?:string;name?:string;year?:number;watched_at?:string;created_at?:string;seasons?:{episodes?:{watched_at?:string}[]}[]};
export async function importAnime(rows:Imported[],kind:"movies"|"series",progress:(n:number,total:number)=>void){
 const out:ListItem[]=[];
 const normalize=(s:string)=>s.toLowerCase().normalize("NFKC").replace(/[^\p{L}\p{N}]+/gu,"");
 let i=0;
 for(const row of rows){
   const title=row.title||row.name;
   if(title){
    const p=new URLSearchParams({query:title});
    if(kind==="movies")p.set("type","movie");
    const page=await readJSON<Page<Anime>>(origin+"/api/archive?"+p);
    const matches=page.data.filter(a=>(a.type==="movie")===(kind==="movies")&&(!row.year||a.year===Number(row.year))&&
      [a.title,a.title_it,a.title_ja].some(t=>t&&normalize(t)===normalize(title)));
    if(matches.length===1){
     const date=row.watched_at||row.seasons?.flatMap(s=>s.episodes?.map(e=>e.watched_at)||[]).filter(Boolean).sort().at(-1)||row.created_at||new Date().toISOString();
     out.push({...animeItem(matches[0]),addedAt:Date.now(),completed:true,completedDate:date.slice(0,10),watched_at:date});
    }
   }
   progress(++i,rows.length);
 }
 return out;
}
