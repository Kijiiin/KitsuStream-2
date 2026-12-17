import {notFound} from "next/navigation";
import AnimeDetail from "@/components/anime/AnimeDetail";

type Props={params:Promise<{id:string}>;searchParams:Promise<{ep?:string;audio?:string;da?:string}>};
export default async function Page({params,searchParams}:Props){
 const {id}=await params;
 const match=/^([1-9]\d{0,8})-([a-z0-9-]{1,400})$/i.exec(id);
 if(!match)notFound();
 const {ep,audio,da}=await searchParams;
 const from=typeof da==="string"&&/^\/(?:anime(?:\/archivio)?|lista\/anime(?:\/diario)?)(?:\?.*)?$/.test(da)?da:"/lista/anime";
 return <AnimeDetail key={id+"-"+ep+"-"+audio} id={Number(match[1])} slug={match[2]} ep={ep!=null&&Number.isFinite(+ep)?+ep:undefined} language={typeof audio==="string"?audio:undefined} from={from}/>;
}
