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
  // This view only consumes completed files verified by the main process.
  const shelf=$("shelf"), queue=$("queue"), search=$("search"), results=$("results");
  let page="all", selected="", season=0, catalog={}, signature="", requestNo=0;
  let previousPage="all", savedScroll=0;
  const textTime=s=>Math.floor(s/60)+":"+String(s%60).padStart(2,"0");
  const normalize=s=>s.toLocaleLowerCase("it").normalize("NFD").replace(/[\u0300-\u036f]/g,"");
  const titleKey=j=>j.target.kind+"-"+j.target.tmdbId;
  const fmt=j=>j.output?j.output.split(".").pop().toUpperCase():j.options.format?.toUpperCase()||"Archivio";
  const length=n=>n>=60?Math.floor(n/60)+" h "+(n%60)+" min":n+" min";
  const fileInfo=j=>[fmt(j),j.options.quality,mb(j.bytes)].filter(Boolean).join(" · ");
  const episodeName=j=>j.target.name||catalog[j.id]?.episode?.name||"Episodio "+j.target.episode;
  function art(src,alt,cls){
    const box=element("div",null,cls);
    if(src){
      const img=element("img");img.alt="";img.src=src;img.loading="lazy";
      img.onerror=()=>{img.remove();box.prepend(element("strong",alt))};
      box.append(img);
    }else box.append(element("strong",alt));
    return box;
  }
  function groups(){
    const map=new Map();
    for(const j of current?.jobs||[]){
      if(j.state!=="done"||!catalog[j.id])continue;
      const key=titleKey(j);
      if(!map.has(key))map.set(key,[]);
      map.get(key).push(j);
    }
    for(const rows of map.values())rows.sort((a,b)=>a.target.season-b.target.season||a.target.episode-b.target.episode);
    return map;
  }
  function primary(rows){
    return rows.find(j=>j.position&&!j.watched)||rows.find(j=>!j.watched)||rows[0];
  }
  function meter(j){
    const bar=element("div",null,"watchbar"), fill=element("i");
    const mins=catalog[j.id].episode?.runtime||catalog[j.id].runtime;
    if(mins)fill.style.width=Math.min(100,j.position/(mins*60)*100)+"%";
    else return document.createDocumentFragment();
    bar.append(fill);return bar;
  }
  function showPage(next){
    selected="";season=0;page=next;
    $("message").textContent="";
    if(page!=="queue")search.value="";
    render(current);window.scrollTo(0,0);
    if(page!=="queue")refreshShelf();
  }
  function playButton(j){
    return button(j.position?"▶  Riprendi da "+textTime(j.position):"▶  Riproduci",()=>invoke("play",j.id),"primary");
  }
  function backToShelf(){
    selected="";season=0;page=previousPage;drawShelf();
    window.scrollTo(0,savedScroll);
  }
  function drawShelf(){
    if(!current||page==="queue")return;
    const map=groups(), rows=map.get(selected);
    if(!rows)selected="";
    $("browse").hidden=!!rows;
    const detail=$("profile");detail.hidden=!rows;
    detail.replaceChildren();results.replaceChildren();
    if(rows){drawTitle(rows,detail);return}
    const all=[...map.values()],shows=all.filter(a=>a[0].target.kind==="tv");
    const n=shows.reduce((sum,a)=>sum+a.length,0);
    $("totals").textContent=(all.length-shows.length)+" film · "+shows.length+" serie TV · "+n+(n===1?" episodio":" episodi");
    const query=normalize(search.value.trim());
    for(const entries of all.reverse()){
      const first=entries[0],t=first.target,series=t.kind==="tv",m=catalog[first.id],j=primary(entries);
      if(page!=="all"&&page!==t.kind)continue;
      if(query&&!normalize(t.title).includes(query)&&!entries.some(x=>series&&normalize(episodeName(x)).includes(query)))continue;
      const card=button("",()=>{
        previousPage=page;savedScroll=window.scrollY;selected=titleKey(first);season=0;
        drawShelf();window.scrollTo(0,0);$("toGrid").focus({preventScroll:true});
      },"tile");
      const cover=art(m.poster||(!series&&first.cover),t.title,"shelfPoster");
      cover.append(element("span",series?entries.length+(entries.length===1?" episodio":" episodi"):"Film","label"));
      if(j.position)cover.append(meter(j));
      const desc=j.position?"Riprendi · "+(series?"S"+j.target.season+" E"+j.target.episode:textTime(j.position)):
        entries.every(x=>x.watched)?"✓ Visto":[m.year,series?"Serie TV":m.runtime?length(m.runtime):fmt(j)].filter(Boolean).join(" · ");
      card.append(cover,element("b",t.title),element("small",desc));
      results.append(card);
    }
    if(!results.children.length)results.append(element("p",all.length?"Nessun titolo corrispondente.":"Non ci sono ancora file disponibili. Scarica un titolo o ricollega il disco dei download.","empty"));
  }
  function drawTitle(rows,holder){
    const first=rows[0],t=first.target,m=catalog[first.id],series=t.kind==="tv",j=primary(rows);
    const hero=element("section",null,"hero"),inner=element("div",null,"inner");
    if(m.backdrop)hero.append(art(m.backdrop,"","background"));
    const copy=element("div",null,"copy"),back=button("←  Scaricati　›　"+(series?"Serie TV":"Film"),backToShelf,"backlink");
    back.id="toGrid";copy.append(back,element("h1",t.title));
    const tags=element("div",null,"tags");
    for(const v of [m.year,series?rows.length+(rows.length===1?" episodio scaricato":" episodi scaricati"):m.runtime?length(m.runtime):"",m.genres?.join(" · ")])if(v)tags.append(element("span",v));
    if(m.rating)tags.append(element("span","★ "+Number(m.rating).toFixed(1).replace(".",",")+" TMDB","rating"));
    tags.append(element("span","✓ Offline","ok"));copy.append(tags);
    if(m.tagline)copy.append(element("em",m.tagline));
    if(m.overview)copy.append(element("p",m.overview,"overview"));
    if(m.authors?.length)copy.append(element("small",(series?"Ideata da ":"Regia di ")+m.authors.join(", ")));
    const action=element("div",null,"playbox"),summary=element("div");
    summary.append(element("b",series?"S"+j.target.season+" E"+j.target.episode+" · "+episodeName(j):t.title),element("small",fileInfo(j)));
    action.append(summary,playButton(j));copy.append(action);
    inner.append(art(m.poster||(!series&&first.cover),t.title,"shelfPoster large"),copy);
    hero.append(inner);holder.append(hero);
    const list=element("section",null,"episodeList"),head=element("div",null,"between");
    head.append(element("h2",series?"Episodi scaricati":"File sul dispositivo"));
    if(series){
      const tabs=element("div",null,"seasons");
      if(!rows.some(k=>k.target.season===season))season=j.target.season;
      for(const value of new Set(rows.map(k=>k.target.season))){
        const b=button("Stagione "+value,()=>{season=value;drawShelf()});
        b.setAttribute("aria-pressed",String(season===value));tabs.append(b);
      }
      head.append(tabs);
    }
    list.append(head);
    for(const k of rows){
      const e=k.target,ep=catalog[k.id].episode;
      if(series&&e.season!==season)continue;
      const line=element("article",null,"ep"),info=element("div",null,"detail");
      if(series)line.append(art(ep?.still||k.cover||m.backdrop,"E"+e.episode,"still"));
      info.append(element("b",series?e.episode+". "+episodeName(k):k.output||t.title));
      info.append(element("small",[ep?.runtime?length(ep.runtime):"",fileInfo(k)].filter(Boolean).join(" · ")));
      if(ep?.overview)info.append(element("p",ep.overview,"synopsis"));
      if(k.watched||k.position)info.append(element("small",k.watched?"✓ Visto":"Minutaggio salvato · "+textTime(k.position),k.watched?"ok":"accent"));
      const tools=element("div",null,"controls");
      if(series)tools.append(playButton(k));
      tools.append(button("Cartella",()=>invoke("reveal",k.id),"plain"));
      if(!k.output)tools.append(button("Esporta",()=>exportFile(k)));
      tools.append(button("Rimuovi",()=>removeFile(k),"plain"));
      line.append(info,tools);list.append(line);
    }
    holder.append(list);
  }
  function removeFile(j){
    start("Eliminare il video?");
    body.append(element("p",title(j.target)+" · Il file verrà eliminato dal dispositivo."),button("Conferma",async()=>{
      render(await invoke("remove",j.id));modal.close();
    },"primary"));
  }
  async function refreshShelf(){
    const token=++requestNo;
    try{
      const data=await invoke("catalog");
      if(token!==requestNo)return;
      catalog=data;drawShelf();
    }catch(e){error(e)}
  }
  for(const b of document.querySelectorAll("[data-page]"))b.onclick=()=>showPage(b.dataset.page);
  search.oninput=drawShelf;
  window.addEventListener("keydown",ev=>{
    if(ev.key==="Escape"&&!modal.open&&selected)backToShelf();
  });
  ipc.on("dl:catalog",refreshShelf);
  window.addEventListener("focus",()=>{if(current&&page!=="queue")refreshShelf()});


  function render(state){
    current=state;
    shelf.hidden=page==="queue";queue.hidden=!shelf.hidden;
    for(const b of document.querySelectorAll("[data-page]")){
      b.classList.toggle("active",b.dataset.page===page);
      b.setAttribute("aria-pressed",String(b.dataset.page===page));
    }
    const next=JSON.stringify(state.jobs.filter(j=>j.state==="done").map(j=>[j.id,j.watched,j.position]));
    if(signature!==next){signature=next;refreshShelf()}
    if(page!=="queue"){if(!selected||!$("profile").children.length||!groups().has(selected))drawShelf();return}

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
        tab="all";page="queue";render(await invoke("add",{format:format.value,quality:quality.value,audio:selected("audio"),subs:selected("subs")}));modal.close();
      },"primary"));
  }
  $("close").onclick=()=>modal.close();
  modal.onclose=()=>{if(!modal.open){version++;invoke("cancel").catch(()=>{})}};
  $("folder").onclick=()=>chooseFolder().catch(error);
  $("back").onclick=()=>window.close();
  for(const b of document.querySelectorAll("nav button"))b.onclick=()=>{tab=b.dataset.tab;render(current)};
  ipc.on("dl:state",(_,s)=>render(s));ipc.on("dl:select",()=>{showPage("all");select().catch(error)});
  invoke("state").then(render).then(select).catch(error);
});
