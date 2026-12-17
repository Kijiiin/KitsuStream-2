import type { Anime } from "@/lib/anime";

export async function GET(_request:Request,{params}:{params:Promise<{id:string}>}){
 const {id}=await params;
 const match=/^([1-9]\d{0,8})-([a-z0-9-]{1,400})$/i.exec(id);
 if(!match)return Response.json({error:"Titolo non valido"},{status:400});
 try {
   const r=await fetch("https://animeunity.cv/anime/"+id,{redirect:"error",signal:AbortSignal.timeout(12000),next:{revalidate:60}});
   if(!r.ok)throw new Error();
   const raw=(await r.text()).match(/data-page="([^"]+)"/)?.[1];
   if(!raw)throw new Error();
   const anime:Anime=JSON.parse(raw.replaceAll("&quot;",'"').replaceAll("&#039;","'").replaceAll("&#39;","'").replaceAll("&lt;","<").replaceAll("&gt;",">").replaceAll("&amp;","&")).props.anime;
   if(anime?.id!==Number(match[1])||!anime.title)throw new Error();
   return Response.json(anime,{headers:{"Cache-Control":"public, max-age=60"}});
 }catch{return Response.json({error:"Scheda non disponibile"},{status:502})}
}
