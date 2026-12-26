import {metadata} from './data';
import {NextResponse} from './response';
import {GET as search} from '@/app/api/search/route';
import {GET as people} from '@/app/api/troupe/search/route';
import {GET as anime} from '@/app/api/anime/[id]/route';

export function installRoutes(){
  if(!Response.json)Response.json=NextResponse.json;
  const original=window.fetch.bind(window);
  // Only handle the catalog endpoints. The Firebase SDK uses its own transport.
  window.fetch=async (input,options)=>{
    if(typeof input!=='string' || (options?.method && options.method!=='GET'))return original(input,options);
    const signal=options?.signal;
    if(signal?.aborted)throw new DOMException('Interrotto','AbortError');
    const url=new URL(input,location.href);
    if(url.origin==='https://animeunity.cv' && /^\/(api\/|anime\/)/.test(url.pathname))
      return original('/data/anime'+url.pathname+url.search,options);
    if(url.protocol!==location.protocol || url.host!==location.host || !url.pathname.startsWith('/api/'))return original(input,options);
    const path=url.pathname;
    let result;
    if(path==='/api/search')result=await search({nextUrl:url});
    else if(path==='/api/troupe/search')result=await people({nextUrl:url});
    else if(path.startsWith('/api/anime/'))result=await anime(null,{params:{id:path.slice('/api/anime/'.length)}});
    else if(path.startsWith('/api/tmdb/')){
      try {result=NextResponse.json(await metadata(path+url.search,path.includes('/search/')?600:3600))}
      catch(e){result=NextResponse.json({error:'Errore TMDB'},{status:e.status||503})}
    } else return original(input,options);
    if(signal?.aborted)throw new DOMException('Interrotto','AbortError');
    return result;
  };
}
