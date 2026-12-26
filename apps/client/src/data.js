// Public metadata only. Never cache account, playback or authentication traffic.
const pending=new Map();
let database;
function db(){
  return database??=new Promise((resolve,reject)=>{
    const req=indexedDB.open('kitsu.catalog',1);
    req.onupgradeneeded=()=>req.result.createObjectStore('meta').createIndex('at','at');
    req.onsuccess=()=>resolve(req.result);
    req.onerror=req.onblocked=()=>reject(new Error('Cache non disponibile'));
  });
}
async function read(key){
  const database=await db();
  return new Promise((resolve,reject)=>{
    const q=database.transaction('meta').objectStore('meta').get(key);
    q.onsuccess=()=>resolve(q.result);
    q.onerror=()=>reject(q.error);
  });
}
async function write(key,data){
  const store=(await db()).transaction('meta','readwrite').objectStore('meta');
  store.put({data,at:Date.now()},key);
  const count=store.count();
  count.onsuccess=()=>{
    let n=count.result-400;
    if(n<=0)return;
    const c=store.index('at').openCursor();
    c.onsuccess=()=>{if(c.result && n-->0){c.result.delete();c.result.continue()}};
  };
}
const nativeFetch=window.fetch.bind(window);
export function metadata(url,ttl=3600){
  if(pending.has(url))return pending.get(url);
  const task=(async()=>{
    const old=await read(url).catch(()=>null);
    if(old && Date.now()-old.at<ttl*1000)return old.data;
    try{
      const response=await nativeFetch(url,{signal:AbortSignal.timeout(18000),cache:'no-store'});
      if(!response.ok)throw Object.assign(Error('TMDB '+response.status),{status:response.status});
      const data=await response.json();
      write(url,data).catch(()=>{});
      return data;
    }catch(e){
      if(old && (!e.status||e.status>=500||e.status===429))return old.data;
      throw e;
    }
  })();
  pending.set(url,task);
  return task.finally(()=>pending.delete(url));
}
export const localTmdb=ErrorType=>async(path,params={},ttl=3600)=>{
  const query=new URLSearchParams();
  for(const [k,v] of Object.entries(params))if(v!=null&&v!=='')query.set(k,String(v));
  try{return await metadata('/api/tmdb'+path+'?'+query,ttl)}
  catch(e){throw new ErrorType(e.status||503,'TMDB non disponibile')}
};
