import {createRoot} from 'react-dom/client';
import {useEffect, useLayoutEffect, useState} from 'react';
import {afterNavigation, missing, useLocation} from './navigation';
import {installRoutes} from './routes';
import Layout from '@/app/layout';
import AnimeLayout from '@/app/anime/layout';
import Home from '@/app/page';
import {Catalog} from '@/components/Catalog';
import Movie from '@/app/film/[id]/page';
import Tv from '@/app/serie/[id]/page';
import Search from '@/app/cerca/page';
import Cast from '@/app/troupe/page';
import Person from '@/app/troupe/[id]/page';
import Anime from '@/app/anime/page';
import Archive from '@/app/anime/archivio/page';
import Detail from '@/app/anime/[id]/page';
import List from '@/app/lista/page';
import Diary from '@/app/lista/diario/page';
import Login from '@/app/accedi/page';
import NotFound from '@/app/not-found';
import {TmdbNotice} from './notice';

installRoutes();
const pages={'/accedi':Login,'/lista':List,'/lista/diario':Diary,'/lista/anime':List,
  '/lista/anime/diario':Diary,'/anime':Anime,'/anime/archivio':Archive};
const loaders={'/':Home,'/cerca':Search,'/troupe':Cast,
  '/film':props=>Catalog({...props,type:'movie'}),'/serie':props=>Catalog({...props,type:'tv'})};
const details={film:Movie,serie:Tv,troupe:Person,anime:Detail};
function AsyncPage({path,query}){
  const [result,set]=useState(null);
  useEffect(()=>{
    let active=true;
    const match=path.match(/^\/(film|serie|troupe|anime)\/([^/]+)$/);
    const load=match?details[match[1]]:loaders[path];
    // Resolve the original async page functions outside React's render phase.
    (async()=>{
      if(!load)return <NotFound/>;
      return load({params:Promise.resolve({id:match?.[2]}),
        searchParams:Promise.resolve(Object.fromEntries(new URLSearchParams(query)))});
    })().then(node=>{if(active)set(node)},e=>{
      if(active)set(e===missing?<NotFound/>:<div className="container page"><TmdbNotice error={e}/></div>);
    });
    return ()=>{active=false};
  },[path,query]);
  useLayoutEffect(()=>{if(result)afterNavigation()},[result]);
  return result||<div role="status" className="container page">Caricamento…</div>;
}
function Routes(){
  const url=useLocation();
  const path=location.pathname.replace(/\/$/,'')||'/';
  const Page=pages[path];
  useLayoutEffect(()=>{if(Page)afterNavigation()},[url,Page]);
  // Preserve filters, cursor and dialogs on same-page history.replaceState().
  const node=Page?<Page key={path}/>:<AsyncPage key={url} path={path} query={location.search}/>;
  return <Layout>{/^\/(?:lista\/)?anime(?:\/|$)/.test(path)?<AnimeLayout>{node}</AnimeLayout>:node}</Layout>;
}
function Setup(){
  const [error,setError]=useState('');
  async function submit(e){
    e.preventDefault();
    const key=e.target.elements.token.value.trim().replace(/^Bearer\s+/i,'');
    if(!/^[a-zA-Z0-9._-]{20,1500}$/.test(key))return setError('Verifica la chiave o il token di lettura.');
    try{
      await window.kitsuSetToken(key);
      location.replace('/');
    }catch{setError('Salvataggio non riuscito. Riprova.')}
  }
  return <main className="container page" style={{maxWidth:550,margin:'12vh auto'}}>
    <form onSubmit={submit} style={{display:'grid',gap:20}}>
      <h1 className="page-title">KitsuStream</h1>
      <label htmlFor="token">Inserisci la tua chiave API o il token di lettura TMDB. La credenziale rimane su questo dispositivo.</label>
      <input id="token" name="token" type="password" autoComplete="off" autoFocus required aria-label="Chiave TMDB"
        style={{color:'var(--text)',background:'var(--surface)',border:'1px solid var(--line)',padding:16,borderRadius:14,font:'inherit'}}/>
      {error&&<span role="alert">{error}</span>}
      <button className="btn btn-primary">Salva e continua</button>
      <span className="muted">Trovi la chiave in themoviedb.org/settings/api</span>
      {window.kitsuDownloadsLibrary&&<button type="button" className="btn" onClick={()=>window.kitsuDownloadsLibrary()}>Scaricati</button>}
    </form>
  </main>;
}
const root=createRoot(document.getElementById('kitsu-root'));
window.kitsuSetup=()=>root.render(<Setup/>);
fetch('/api/ready',{cache:'no-store'}).then(r=>r.json()).then(data=>{
  if(data.ready)root.render(<Routes/>);
  else window.kitsuSetup();
}).catch(()=>root.render(<div className="container page">Errore di avvio del catalogo. <button className="btn" onClick={()=>location.reload()}>Riprova</button></div>));
