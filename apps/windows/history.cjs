"use strict";
// Old and new origins are storage identifiers. Empty data documents never
// request the previous site. Only local history and backup entries are copied.
const fs=require("node:fs");
const path=require("node:path");
async function migrate({app,WebContentsView},origin){
  const root=app.getPath("userData"),mark=path.join(root,"catalog-history-v1");
  if(fs.existsSync(mark))return;
  const views=[];
  let timer;
  async function document(partition,baseURLForDataURL){
    const view=new WebContentsView({webPreferences:{partition,sandbox:true,contextIsolation:true,nodeIntegration:false}});
    views.push(view);
    const contents=view.webContents;
    await contents.loadURL("data:text/html,"+encodeURIComponent('<meta http-equiv="Content-Security-Policy" content="default-src \'none\'">'),{baseURLForDataURL});
    if(await contents.executeJavaScript("self.origin")!==baseURLForDataURL.slice(0,-1))throw Error("Storage unavailable");
    return contents;
  }
  async function copy(){
    const old=await document("","https://kitsu-stream-2.vercel.app/");
    const values=await old.executeJavaScript(String.raw`(()=>Object.fromEntries(Object.keys(localStorage)
      .filter(k=>/^(kitsu\.anime\.positions\.|kitsustream_(recent_details|last_backup|backup_history)|(?:anime_)?series_progress_)/.test(k))
      .map(k=>[k,localStorage.getItem(k)])))()`);
    if(Object.keys(values).length){
      const target=await document("persist:kitsu-ui",origin);
      await target.executeJavaScript("for (const [k,v] of Object.entries("+JSON.stringify(values)+")) if(localStorage.getItem(k)===null)localStorage.setItem(k,v)");
    }
    fs.writeFileSync(mark,"ok");
  }
  try{
    await Promise.race([copy(),new Promise(resolve=>{timer=setTimeout(resolve,2200)})]);
  }catch{ /* The app can start even when the previous profile is missing. */ }
  finally{
    clearTimeout(timer);
    for(const view of views)if(!view.webContents.isDestroyed())view.webContents.close();
  }
}
module.exports={migrate};
