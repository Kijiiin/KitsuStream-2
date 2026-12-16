const video=document.querySelector("video"),src=new URLSearchParams(location.search).get("src");
function fail(){document.querySelector("p").textContent="Video non leggibile. Verifica i file scaricati o riprova il download."}
video.addEventListener("error",fail);
if(src.startsWith("file:")){
  video.src=src;
  window.localAudioNames=JSON.parse(new URLSearchParams(location.search).get("audio")||"[]");
  window.localMedia.subtitles().then(tracks=>{
    for(const {label,text} of tracks){
      const track=document.createElement("track");
      track.kind="subtitles";track.label=label;
      track.src=URL.createObjectURL(new Blob([text],{type:"text/vtt"}));
      video.appendChild(track);
    }
  }).catch(()=>{});
}
else{
  class LocalLoader extends Hls.DefaultConfig.loader {
    load(context,config,cb){
      this.context=context;
      const stats=this.stats;
      stats.loading.start=performance.now();
      window.localMedia.read(new URL(context.url).pathname.slice(1)).then(bytes=>{
        if(stats.aborted)return;
        stats.loading.first=stats.loading.end=performance.now();
        stats.loaded=stats.total=bytes.byteLength;
        const data=context.responseType==="arraybuffer"?bytes.slice().buffer:new TextDecoder().decode(bytes);
        cb.onSuccess({url:context.url,data,code:200},stats,context,null);
      }).catch(()=>{if(!stats.aborted)cb.onError({code:404,text:"File non trovato"},context,null,stats)});
    }
    abort(){this.stats.aborted=true}
    destroy(){this.abort()}
  }
  const h=window.offlineHls=new Hls({loader:LocalLoader,enableWorker:false});
  h.on(Hls.Events.ERROR,(_,data)=>{if(data.fatal)fail()});
  h.attachMedia(video);
  h.loadSource("https://offline.invalid/index.m3u8");
}
video.addEventListener("canplay",()=>video.play().catch(()=>{}),{once:true});
