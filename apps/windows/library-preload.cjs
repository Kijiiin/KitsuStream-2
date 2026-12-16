const {ipcRenderer:ipc}=require("electron");
window.addEventListener("DOMContentLoaded",()=>{
  const $=id=>document.getElementById(id), modal=document.querySelector("dialog"), body=$("body");
  const invoke=(cmd,arg)=>ipc.invoke("dl:manage",cmd,arg);
  let current,tab="all",version=0;
  function element(tag,text,cls){
    const e=document.createElement(tag);if(text)e.textContent=text;if(cls)e.className=cls;return e;
  }
  function error(e){$(modal.open?"warning":"message").textContent=e.message.split("Error: ").pop()}
  function button(text,fn,cls){
    const b=element("button",text,cls);
    b.onclick=()=>Promise.resolve().then(fn).catch(error);return b;
  }
  function start(title){
    $("heading").textContent=title;body.replaceChildren();$("warning").textContent="";
    if(!modal.open)modal.showModal();
  }
  function title(t){return t.kind==="movie"?t.title:t.title+" · S"+t.season+" E"+t.episode}
  const speedButtons=document.querySelectorAll("[data-mode]");
  for(const b of speedButtons)b.onclick=()=>invoke("mode",b.dataset.mode).then(render).catch(error);
  const mb=n=>(n/1e6).toLocaleString("it-IT",{maximumFractionDigits:1})+" MB";
  function duration(n){
    if(!n)return "—";
    const h=Math.floor(n/3600),m=Math.floor(n/60)%60;
    return h?h+" h "+m+" min":m?m+" min "+n%60+" s":n+" s";
  }
  function metrics(card,j,m){
    const grid=element("div",null,"metrics");
    const rate=(m.rate/1e6).toLocaleString("it-IT",{minimumFractionDigits:2,maximumFractionDigits:2});
    const total=m.total?" / "+(m.estimated?"≈ ":"")+mb(m.total):"";
    for(const [label,value] of [
      ["Velocità",rate+" MB/s"],["Scaricati",mb(j.bytes)+total],
      ["Tempo stimato",duration(m.eta)],["Flussi attivi",String(m.active)]
    ]){
      const cell=element("div");cell.append(element("small",label),element("b",value));grid.append(cell);
    }
    card.append(grid);
    if(m.retry)card.append(element("small","Nuovo tentativo automatico tra "+m.retry+" s. I segmenti completati sono conservati.","accent retry"));
  }
  function formatList(){
    const list=element("select");list.id="format";list.setAttribute("aria-label","Formato video");
    list.add(new Option("MKV · Matroska","mkv"));
    list.add(new Option("MP4","mp4"));
    return list;
  }
  function exportFile(j){
    start("Esporta file video");
    const format=formatList(),message=element("p","La copia originale resta nella libreria.");
    const launch=button("Esporta",async()=>{
      launch.disabled=true;
      message.textContent="Preparazione del file…";
      try{
        const file=await invoke("export",{id:j.id,format:format.value});
        message.textContent="Salvato in "+file;
        launch.remove();
      }finally{launch.disabled=false}
    },"primary");
    body.append(element("p",title(j.target)),format,message,launch);
  }
  function render(state){
    for(const b of speedButtons)b.setAttribute("aria-pressed",String(b.dataset.mode===state.mode));
    current=state;$("location").textContent="Destinazione · "+state.folder;
    for(const b of document.querySelectorAll("nav button"))b.classList.toggle("active",b.dataset.tab===tab);
    const list=$("items"),focused=document.activeElement?.dataset.focus;
    list.replaceChildren();
    for(const j of state.jobs.filter(x=>tab==="all"||(tab==="done")===(x.state==="done")).sort((a,b)=>Number(a.state==="done")-Number(b.state==="done"))){
      const t=j.target,done=j.state==="done",card=element("article"),info=element("div",null,"detail"),buttons=element("div",null,"controls");
      card.append(element("div",t.kind==="movie"?"FILM":"S"+t.season+" E"+t.episode,"cover"),info,buttons);
      if(j.cover){
        const img=element("img");img.src=j.cover;img.alt="";card.firstElementChild.replaceChildren(img);
      }
      info.append(element("small",t.kind==="movie"?"Film":title(t)),element("h3",t.name||t.title));
      if(!done){const bar=element("progress");bar.max=100;bar.value=j.percent;info.append(bar)}
      const status={done:j.watched?"✓ Visto · Offline":"✓ Disponibile offline",running:"In corso · "+j.percent+"%",paused:"In pausa · "+j.percent+"%",queued:"In coda",error:j.error||"Errore"};
      info.append(element("small",status[j.state]+" · "+j.options.quality+(j.state==="running"?"":" · "+mb(j.bytes)),done?"ok":""));
      if(j.output)info.append(element("p",j.output));
      if(j.phase==="mux")info.append(element("p","Creazione "+j.options.format.toUpperCase()+"…","accent"));
      if(j.state==="running"&&!j.phase&&state.metrics)metrics(card,j,state.metrics);
      const act=(cmd)=>invoke(cmd,j.id).then(s=>{if(s)render(s)});
      if(done){
        buttons.append(button(j.position?"▷ Riprendi da "+Math.floor(j.position/60)+":"+String(j.position%60).padStart(2,"0"):"▷ Riproduci",()=>act("play")),button("Cartella",()=>act("reveal"),"plain"));
        if(!j.output)buttons.append(button("Esporta",()=>exportFile(j)));
      }else if(j.state==="paused"||j.state==="error")buttons.append(button(j.state==="error"?"Riprova":"Riprendi",()=>act("resume")));
      else buttons.append(button("Pausa",()=>act("pause")));
      buttons.append(button(done?"Rimuovi":"Annulla",()=>{
        start(done?"Eliminare il video?":"Annullare il download?");
        body.append(element("p",title(t)+" · I file locali di questo download verranno eliminati."),button("Conferma",async()=>{await act("remove");modal.close()},"primary"));
      },"plain"));
      [...buttons.children].forEach((b,i)=>b.dataset.focus=j.id+i);list.append(card);
    }
    if(tab==="all"){
      const suggestions=state.jobs.filter(j=>j.target.following && !state.jobs.some(x=>
        x.target.kind==="tv" && x.target.tmdbId===j.target.tmdbId && x.target.season===j.target.season &&
        x.target.episode===j.target.following.episode));
      if(suggestions.length)list.append(element("h2","Continua la stagione"));
      for(const j of suggestions){
        const t=j.target.following,card=element("article"),info=element("div",null,"detail");
        info.append(element("small",title(t)),element("h3",t.name||"Episodio "+t.episode));
        card.append(info,button("↓ Scarica",()=>invoke("following",j.id)));
        list.append(card);
      }
    }
    if(focused)list.querySelector('[data-focus="'+focused+'"]')?.focus({preventScroll:true});
    if(!list.children.length)list.append(element("p","Nessun titolo in questa sezione."));
  }
  async function chooseFolder(){render(await invoke("folder"))}
  async function select(){
    const token=++version;
    tab="all";if(current)render(current);
    $("message").textContent="";
    if(modal.open)modal.close();
    start("Preparazione download");body.append(element("p","Controllo delle tracce disponibili…"));
    const {targets,choices,already}=await invoke("select");
    if(token!==version)return;
    if(!targets){modal.close();if(already)$("message").textContent="I titoli selezionati sono già in libreria.";return}
    const first=targets[0];start(targets.length>1?"Scarica stagione":"Scarica "+(first.kind==="tv"?"episodio":"film"));
    body.append(element("p",targets.length>1?first.title+" · "+targets.length+" episodi mancanti":title(first)));
    const format=formatList(),quality=element("select"),tracks=element("div");
    for(const v of choices)quality.add(new Option(v.quality,v.quality));
    function fill(){
      tracks.replaceChildren();
      const v=choices[quality.selectedIndex];
      for(const k of ["audio","subs"]){
        tracks.append(element("h3",k==="audio"?"Audio":"Sottotitoli"));
        if(!v[k].length)tracks.append(element("small",k==="audio"?"Audio originale":"Nessuna traccia separata"));
        for(const [id,name] of v[k]){
          const label=element("label"),box=element("input");
          box.type="checkbox";box.name=k;box.value=id;box.checked=k==="audio";
          label.append(box," "+(name||id));tracks.append(label);
        }
      }
    }
    quality.onchange=fill;fill();
    const folder=element("p",current.folder);
    body.append(element("h3","Formato video"),format,element("h3","Qualità video"),quality,tracks,element("h3","Cartella di destinazione"),folder,button("Cambia cartella",async()=>{await chooseFolder();folder.textContent=current.folder}),
      button("Avvia download",async()=>{
        const selected=k=>Array.from(tracks.querySelectorAll("input:checked")).filter(x=>x.name===k).map(x=>x.value);
        tab="all";render(await invoke("add",{format:format.value,quality:quality.value,audio:selected("audio"),subs:selected("subs")}));modal.close();
      },"primary"));
  }
  $("close").onclick=()=>modal.close();
  modal.onclose=()=>{if(!modal.open){version++;invoke("cancel").catch(()=>{})}};
  $("folder").onclick=()=>chooseFolder().catch(error);
  $("back").onclick=()=>window.close();
  for(const b of document.querySelectorAll("nav button"))b.onclick=()=>{tab=b.dataset.tab;render(current)};
  ipc.on("dl:state",(_,s)=>render(s));ipc.on("dl:select",()=>select().catch(error));
  invoke("state").then(render).then(select).catch(error);
});
