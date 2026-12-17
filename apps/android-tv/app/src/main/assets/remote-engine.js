(() => {
  function createRemote(root,{page=()=>location.pathname+location.search,remember=false}={}){
    const doc=root.ownerDocument;
    const selector='a[href],button,input:not([type=hidden]),select,textarea,summary,[tabindex],[role=option]';
    const overlays='dialog[open],[role=dialog],.menu,.popover,.overlay,.modal-backdrop,.drawer-backdrop';
    const rows='.rail,.grid,.release-grid,.ep-grid,.ep-row,.header-inner,.hero-slide,.list-box';
    const editing='textarea,input:not([type=button]):not([type=checkbox]):not([type=radio]):not([type=submit]),[contenteditable=true]';
    let active,modal,previous,route,frame,waiting;
    function usable(el){
      if(!el?.isConnected||el.matches(':disabled,[aria-disabled=true],[tabindex="-1"]:not([role=tab]),.rail,.heart,.hero .dot,.hero-title,.header .logo,.ep-row button.still')||
         el.closest('[hidden],[inert],[aria-hidden=true]'))return false;
      const closed=el.closest('details:not([open])');
      if(closed&&closed.querySelector('summary')!==el)return false;
      const rect=el.getBoundingClientRect();
      return rect.width>=4&&rect.height>=4&&getComputedStyle(el).visibility==='visible';
    }
    function targets(container){return [...container.querySelectorAll(selector)].filter(usable);}
    function getModal(){return [...root.querySelectorAll(overlays)].reverse().find(el=>el.getClientRects().length);}
    function focus(el,reveal=true){
      if(!el)return false;
      root.querySelectorAll("[data-tv-focus]").forEach(node=>{if(node!==el)node.removeAttribute("data-tv-focus");});
      active?.removeAttribute('data-tv-focus');active=el;
      el.setAttribute('data-tv-focus','');
      // Highlight text fields without opening the software keyboard until the user presses OK.
      if(el.matches(editing)){
        if(doc.activeElement!==el)doc.activeElement?.blur();
      }else if(!el.matches('[role=option]'))el.focus({preventScroll:true});
      if(reveal&&el.closest('.header')&&!el.closest('.menu,[role=listbox]')){
        const nav=el.closest('.nav');
        if(nav){
          const box=el.getBoundingClientRect(),band=nav.getBoundingClientRect();
          if(box.right>band.right-7)nav.scrollLeft+=box.right-band.right+7;
          if(box.left<band.left+7)nav.scrollLeft+=box.left-band.left-7;
        }
      }else if(reveal)(el.closest('.ep-card')||el).scrollIntoView({block:'nearest',inline:'nearest',behavior:'instant'});
      return true;
    }
    const identity=el=>el.id?'#'+el.id:el.getAttribute('href')||[el.getAttribute('aria-label'),el.getAttribute('name'),
      el.closest('.ep-row')?.querySelector('strong,.au-row-title')?.textContent,el.textContent.trim().slice(0,100)].join('|');
    function save(){
      if(!remember||modal||!active?.isConnected||!route)return;
      const key=identity(active);
      const n=[...root.querySelectorAll(selector)].filter(el=>identity(el)===key).indexOf(active);
      if(n>=0)try{sessionStorage.setItem('kitsu-tv-focus:'+route,JSON.stringify([key,n]));}catch{}
    }
    function sync(force=false){
      const current=page(),changed=current!==route,next=getModal();
      if(changed){
        route=current;waiting=null;
        if(remember)try{waiting=JSON.parse(sessionStorage.getItem('kitsu-tv-focus:'+route));}catch{}
      }
      if(next!==modal){
        if(next&&!modal)previous=active;
        modal=next;force=true;
        if(!next&&!changed&&usable(previous))return focus(previous);
      }
      if(waiting&&!modal){
        const [key,n]=waiting;
        const match=[...root.querySelectorAll(selector)].filter(el=>identity(el)===key)[n];
        if(usable(match)){waiting=null;return focus(match);}
      }
      if(!force&&!changed&&usable(active)&&(!modal||modal.contains(active)))return true;
      if(!force&&!changed&&!modal&&remember&&!waiting&&active){
        try{waiting=JSON.parse(sessionStorage.getItem('kitsu-tv-focus:'+route));}catch{}
      }
      const list=targets(modal||root);
      const first=list.find(e=>e.matches('[data-tv-entry]'))||
        list.find(e=>e.matches('.nav [aria-current=page]'))||list[0];
      if(!first){active?.removeAttribute('data-tv-focus');active=null;return false;}
      return focus(first);
    }
    function move(axis){
      if(!sync())return false;
      waiting=null;
      const horizontal=axis==='left'||axis==='right',sign=axis==='left'||axis==='up'?-1:1;
      const search=active.closest('.search');
      if(search&&!horizontal){
        const options=targets(search).filter(e=>e.matches('[role=option]'));
        if(options.length){
          const index=options.indexOf(active);
          if(index>=0||sign>0)return focus(options[index+sign]||search.querySelector('input'));
        }
      }
      if(axis==='down'&&active.closest('.header')&&!modal&&!search){
        // Enter the actual playback actions instead of stepping through breadcrumbs and credits.
        const actions=targets(root.querySelector('.detail-text')||doc.createDocumentFragment());
        const play=actions.find(el=>el.matches('.au-watch')||
          (el.matches('button.btn-primary')&&/^(Guarda|Riprendi|Continua)/i.test(el.textContent.trim())&&!/trailer/i.test(el.textContent)));
        if(play)return focus(play);
        const first=targets(root).find(e=>e.matches('.anime-page .ep-card .btn-primary,.anime-page .ep-card a,.anime-toggle [aria-current=page]'));
        if(first)return focus(first);
      }
      const group=horizontal&&active.closest(rows);
      const scope=group&&(!modal||modal.contains(group))?group:modal||root;
      const a=active.getBoundingClientRect(),header=active.closest('.header');
      let best,score=Infinity;
      for(const candidate of targets(scope)){
        if(candidate===active)continue;
        const b=candidate.getBoundingClientRect();
        const lane=candidate.closest('.rail,.nav');
        if(!horizontal&&lane){
          const band=lane.getBoundingClientRect();
          if(b.right<=band.left+8||b.left>=band.right-8)continue;
        }
        const dy=b.top+b.height/2-a.top-a.height/2,dx=b.left+b.width/2-a.left-a.width/2;
        const forward=sign*(horizontal?dx:dy);
        if(forward<6)continue;
        const overlap=horizontal?Math.min(a.bottom,b.bottom)-Math.max(a.top,b.top):Math.min(a.right,b.right)-Math.max(a.left,b.left);
        if(horizontal&&overlap<Math.min(12,.4*Math.min(a.height,b.height)))continue;
        if(!horizontal&&Math.abs(dy)<.42*Math.min(a.height,b.height))continue;
        if(!horizontal&&sign>0&&!header&&candidate.closest('.header'))continue;
        const lateral=Math.abs(horizontal?dy:dx);
        // Prefer a card in the same column over a small action in the adjacent column.
        let rank=forward+lateral*(overlap>2 ? .38 : 1.55)+(overlap>2?0:22);
        if(!horizontal&&!header&&candidate.closest('.header')&&scrollY>8)rank+=innerHeight;
        if(rank<score){score=rank;best=candidate;}
      }
      if(best)return focus(best);
      if(!horizontal)(modal?.querySelector('.dialog,.drawer')||modal||doc.scrollingElement)?.scrollBy({top:sign*135,behavior:'instant'});
      return false;
    }
    function point(){
      if(!sync())return null;
      waiting=null;
      for(let attempt=0;attempt<2;attempt++){
        const r=active.getBoundingClientRect();
        const x=(r.left+r.right)/2,y=(r.top+r.bottom)/2;
        if(x>0&&x<innerWidth&&y>0&&y<innerHeight&&active.contains(doc.elementFromPoint(x,y))){
          save();return [x/innerWidth,y/innerHeight];
        }
        active.scrollIntoView({block:'center',inline:'nearest',behavior:'instant'});
      }
      return null;
    }
    function jump(selector){
      const el=[...root.querySelectorAll(selector)].find(usable);
      if(el){waiting=null;return focus(el);}
      return false;
    }
    function press(){if(point())active.click();}
    function back(){
      if(doc.activeElement?.matches(editing)){doc.activeElement.blur();return true;}
      const open=getModal();
      if(!open)return false;
      const closer=targets(open).find(item=>/^(chiudi\b|annulla\b|indietro\b|torna indietro\b|×$|✕$)/i.test(
        (item.getAttribute('aria-label')||item.textContent).trim()));
      if(closer)closer.click();
      else if(open.matches('.menu,.popover'))(open.parentElement.querySelector('[aria-expanded=true]')||root).click();
      else root.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true}));
      return true;
    }
    function schedule(){
      if(!frame)frame=requestAnimationFrame(()=>{frame=0;sync();});
    }
    root.addEventListener('focusin',event=>{
      const el=event.target;
      if(el!==active&&el.matches(selector)&&usable(el)&&(!modal||modal.contains(el)))focus(el,false);
    });
    new MutationObserver(schedule).observe(root,{subtree:true,childList:true,attributes:true,
      attributeFilter:['hidden','open','inert','aria-hidden','aria-expanded','disabled','aria-current']});
    addEventListener('pagehide',save);
    return {move,point,press,back,sync,jump};
  }
  window.KitsuRemoteEngine={createRemote};
})();
