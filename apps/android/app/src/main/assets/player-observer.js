(() => {
  const frame = globalThis.crypto?.randomUUID?.() || String(Math.random());
  const anime=location.hostname==="animeunity.cv";
  const embed=location.hostname==="vixcloud.cc" && location.pathname.startsWith("/embed/");
  function styles(){
    const style=document.createElement("style");
    style.textContent=(anime?`
  html:has(iframe[src^="https://vixcloud.cc/embed/"]), body:has(iframe[src^="https://vixcloud.cc/embed/"]) {
    --page-zoom: 1 !important;
    zoom: 1 !important;
    overflow: hidden !important;
    background: black !important;
  }
  body *:has(iframe[src^="https://vixcloud.cc/embed/"]) {
    transform: none !important;
    contain: none !important;
    filter: none !important;
    isolation: auto !important;
    z-index: auto !important;
    overflow: visible !important;
  }
  iframe[src^="https://vixcloud.cc/embed/"] {
    position: fixed !important;
    inset: 0 !important;
    width: 100% !important;
    height: 100% !important;
    max-width: none !important;
    max-height: none !important;
    border: 0 !important;
    margin: 0 !important;
    background: black !important;
    z-index: 2147483647 !important;
  }
`:"")+`
      video {object-fit:contain!important;object-position:center!important}
      html.kitsu-cinema .vjs-control-bar,html.kitsu-cinema .vjs-big-play-button,
      html.kitsu-cinema .jw-controls,html.kitsu-cinema .plyr__controls,
      html.kitsu-cinema .plyr__control--overlaid {display:none!important}
    `;
    (document.head||document.documentElement).append(style);
  }
  if(document.readyState==="loading")document.addEventListener("DOMContentLoaded",styles,{once:true});else styles();
  const attempted=new WeakSet();
  let selected = null;
  let previousPause = true;

  function report() {
    const videos = Array.from(document.querySelectorAll("video"));
    if(embed)for(const video of videos){
      if(!attempted.has(video)&&video.readyState>=1&&video.paused&&!video.ended){
        attempted.add(video);video.play().catch(()=>{});
      }
    }
    const eligible = videos.filter(video => {
      const box = video.getBoundingClientRect();
      return video.readyState >= 1 && Number.isFinite(video.duration) &&
        box.width >= 96 && box.height >= 54 && getComputedStyle(video).visibility === "visible";
    });
    const video = eligible.find(video => video === selected) ||
      eligible.sort((a, b) => Number(a.paused) - Number(b.paused) || b.duration - a.duration)[0];
    if (!video) {
      if (selected) KitsuMedia.postMessage(JSON.stringify({ frame, inactive: true }));
      selected = null;
      return;
    }
    selected = video;
    KitsuMedia.postMessage(JSON.stringify({
      frame, seconds: video.currentTime, duration: video.duration,
      ended: video.ended, started: video.played.length > 0, paused: video.paused, justPaused: video.paused && !previousPause,
      playing: !video.paused && !video.ended && (video.played.length > 0 || video.readyState >= 2),
      width: video.videoWidth, height: video.videoHeight,
    }));
    previousPause = video.paused;
  }

  function trackControls(video) {
    // Prefer the provider's public player API when it manages the HLS renditions.
    const jwRoot=video.closest(".jwplayer");
    const jw=jwRoot && typeof window.jwplayer==="function" && window.jwplayer(jwRoot.id);
    if(jw && typeof jw.getAudioTracks==="function" && typeof jw.getCaptionsList==="function"){
      return {
        audio:jw.getAudioTracks(), subtitles:jw.getCaptionsList(),
        audioIndex:jw.getCurrentAudioTrack(),subIndex:jw.getCurrentCaptions(),
        audioAt:i=>jw.setCurrentAudioTrack(i),subAt:i=>jw.setCurrentCaptions(i)
      };
    }
    const vjsRoot=video.closest(".video-js");
    const api=vjsRoot && window.videojs?.getPlayer?.(vjsRoot.id);
    const audio=Array.from(api?.audioTracks?.() || video.audioTracks || []);
    const text=Array.from(api?.textTracks?.() || video.textTracks || []).filter(t=>["subtitles","captions"].includes(t.kind));
    return {audio,subtitles:text.length?[{label:"Disattivati"},...text]:[],
      audioIndex:audio.findIndex(t=>t.enabled),subIndex:text.findIndex(t=>t.mode==="showing")+1,
      audioAt:i=>{audio.forEach((t,n)=>{t.enabled=n===i})},
      subAt:i=>{text.forEach((t,n)=>{t.mode=n+1===i?"showing":"disabled"})}};
  }
  function cinema(command,value){
    if(!selected)return;
    const root=selected.closest(".jwplayer");
    const jw=root && typeof window.jwplayer==="function" && window.jwplayer(root.id);
    if(command==="controls"){
      document.documentElement.classList.toggle("kitsu-cinema",!value);
      if(jw && typeof jw.setControls==="function")jw.setControls(Boolean(value));
      else if(value===0 && selected.controls){selected.dataset.kitsuNativeControls="1";selected.controls=false}
      else if(value===1 && selected.dataset.kitsuNativeControls){selected.controls=true;delete selected.dataset.kitsuNativeControls}
      return;
    }
    if(command==="toggle" || command==="play" || command==="pause"){
      // Repeated taps on the same PiP icon must not invert the requested state.
      if((command==="play" && !selected.paused) || (command==="pause" && selected.paused))return report();
      if(jw && typeof jw.play==="function"){
        if(selected.paused)jw.play(true);else jw.pause(true);
      }else if(selected.paused)selected.play().catch(()=>KitsuMedia.postMessage(JSON.stringify({frame,playBlocked:true})));
      else selected.pause();
    }else if((command==="position" || command==="skip") && Number.isFinite(value)){
      const target=command==="skip"?selected.currentTime+value:value;
      const time=Math.max(0,Math.min(selected.duration,target));
      if(jw && typeof jw.seek==="function")jw.seek(time);else selected.currentTime=time;
    }else{
      let tracks;
      try{tracks=trackControls(selected)}catch(_){tracks={audio:[],subtitles:[]}}
      const labels=a=>Array.from(a || []).slice(0,80).map((t,i)=>String(t.label || t.name || t.language || "Traccia "+(i+1)).slice(0,80));
      if(command==="tracks")KitsuMedia.postMessage(JSON.stringify({frame,cinemaTracks:true,audio:labels(tracks.audio),
        subs:labels(tracks.subtitles),audioIndex:tracks.audioIndex,subIndex:tracks.subIndex}));
      if(command==="audio" && Number.isInteger(value) && tracks.audio[value])tracks.audioAt(value);
      if(command==="subs" && Number.isInteger(value) && tracks.subtitles[value])tracks.subAt(value);
    }
    report();
  }
  KitsuMedia.onmessage = ({ data }) => {
    const request=JSON.parse(data);
    if(request.cinema){cinema(request.cinema,request.value);return}
    const seek = Number(request.seek);
    if (!selected || !Number.isFinite(seek) || seek <= 0 || selected.currentTime > 12) return;
    for (let index = 0; index < selected.seekable.length; index++) {
      if (selected.seekable.start(index) <= seek && seek < selected.seekable.end(index)) {
        selected.currentTime = seek;
        break;
      }
    }
  };

  setInterval(report, 1000);
  document.addEventListener("loadedmetadata", report, true);
  document.addEventListener("playing", report, true);
  document.addEventListener("pause", report, true);
  document.addEventListener("emptied", report, true);
  document.addEventListener("ended", report, true);
})();
