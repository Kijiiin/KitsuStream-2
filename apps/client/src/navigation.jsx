import {useMemo,useSyncExternalStore} from 'react';
const listeners = new Set();
const subscribe=fn=>{listeners.add(fn);return ()=>listeners.delete(fn)};
const current=()=>location.pathname+location.search+location.hash;
const notify=()=>{ for(const fn of listeners)fn() };
const replace=history.replaceState.bind(history);
history.replaceState=(...args)=>{replace(...args);notify()};
const scroll=new Map();
let previous=current();
function remember(){
  if(scroll.size>=100)scroll.delete(scroll.keys().next().value);
  scroll.set(previous,window.scrollY);
}
let restore;
if ('scrollRestoration' in history) history.scrollRestoration='manual';
addEventListener('popstate',()=>{remember();previous=current();restore=scroll.get(previous)||0;notify()});
export function afterNavigation(){
  if(restore===undefined)return;
  const offset=restore;
  restore=undefined;
  const target=document.getElementById(location.hash.slice(1));
  if(target)target.scrollIntoView();
  else window.scrollTo({top:offset,behavior:'instant'});
}
function navigate(href,replacePage=false,options={}){
  const u=new URL(href, location.href);
  if(u.protocol!==location.protocol || u.host!==location.host || u.username || u.password)return;
  remember();
  if(replacePage || u.href===location.href)replace(null,'',u.href);
  else history.pushState(null,'',u.href);
  previous=current();
  restore=options.scroll===false?undefined:0;
  notify();
}
const router={push:(url,opts)=>navigate(url,false,opts),replace:(url,opts)=>navigate(url,true,opts),
  back:()=>history.back(),forward:()=>history.forward(),refresh:()=>location.reload()};
export const useRouter=()=>router;
export const useLocation=()=>useSyncExternalStore(subscribe,current);
export function usePathname(){useLocation();return location.pathname}
export function useSearchParams(){useLocation();return useMemo(()=>new URLSearchParams(location.search),[location.search])}
export const missing=Symbol('404');
export function notFound(){throw missing}
export default function Link({href,onClick,onNavigate,replace,scroll,prefetch,shallow,locale,...props}){
  return <a {...props} href={href} onClick={e=>{
    onClick?.(e);
    if(e.defaultPrevented||e.button!==0||e.ctrlKey||e.shiftKey||e.metaKey||e.altKey||props.target||props.download)return;
    const u=new URL(e.currentTarget.href);
    if(u.protocol!==location.protocol || u.host!==location.host)return;
    e.preventDefault();
    let cancelled=false;
    onNavigate?.({preventDefault:()=>{cancelled=true}});
    if(!cancelled)navigate(u.href,replace,{scroll});
  }}/>;
}
