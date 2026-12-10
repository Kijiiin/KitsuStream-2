(() => {
  function createRemote(root, { page = () => location.pathname + location.search, remember = false } = {}) {
    const selector = 'a[href],button,input:not([type=hidden]),select,textarea,summary,[tabindex]';
    const rows = '[data-tv-row],.rail,.feature-track,.hero-track,.mobile-nav,.grid,.seg,[role=group],[role=tablist]';
    const dialogs = 'dialog[open],[role=dialog][aria-modal=true],.mobile-profile .menu';
    const storage = 'kitsu-tv-focus:';
    const doc = root.ownerDocument;
    let active;
    let modal;
    let previous;
    let route;
    let lastFrame;

    function targets(container) {
      return [...container.querySelectorAll(selector)].filter(element => {
        if (element.matches(':disabled,[aria-disabled=true],[tabindex="-1"]') ||
            element.closest('[hidden],[inert],[aria-hidden=true]')) return false;
        const closed = element.closest('details:not([open])');
        if (closed && closed.querySelector('summary') !== element) return false;
        const rect = element.getBoundingClientRect();
        return rect.width >= 4 && rect.height >= 4 && getComputedStyle(element).visibility === 'visible';
      });
    }

    function getModal() {
      return [...root.querySelectorAll(dialogs)].reverse().find(node => node.getClientRects().length);
    }

    function focus(element, reveal = true) {
      if (!element) return false;
      active?.removeAttribute('data-tv-focus');
      active = element;
      active.setAttribute('data-tv-focus', '');
      active.focus({preventScroll: true});
      if (reveal) active.scrollIntoView({block:'nearest',inline:'nearest',behavior:'instant'});
      return true;
    }

    function identity(element) {
      return [element.id, element.getAttribute('href'), element.getAttribute('aria-label'),
        element.getAttribute('name'), element.textContent.trim().slice(0,100)].join('|');
    }

    function save() {
      if (!remember || modal || !active?.isConnected || !route) return;
      const name = identity(active);
      const index = targets(root).filter(element => identity(element) === name).indexOf(active);
      if (index >= 0) try { sessionStorage.setItem(storage + route, JSON.stringify([name,index])); } catch {}
    }

    function restored(candidates) {
      if (remember) try {
        const value = JSON.parse(sessionStorage.getItem(storage + route));
        if (Array.isArray(value)) return candidates.filter(item => identity(item) === value[0])[value[1]];
      } catch {}
    }

    function sync(force = false) {
      const current = page();
      const changed = current !== route;
      const next = getModal();
      const candidates = targets(next || root);
      if (next !== modal) {
        if (next && !modal) previous = active;
        if (!next && !changed && candidates.includes(previous)) {
          modal = next;
          const target = previous;
          previous = null;
          return focus(target);
        }
        modal = next;
        force = true;
      }
      route = current;
      if (!force && !changed && candidates.includes(active)) return true;
      const first = (!modal && restored(candidates)) ||
        candidates.find(item => item.matches('[data-tv-entry]')) ||
        candidates.find(item => item.matches('.mobile-nav [aria-current=page]')) || candidates[0];
      if (!first && active) {
        active.removeAttribute('data-tv-focus');
        active = undefined;
      }
      return focus(first);
    }

    function move(axis) {
      if (!sync()) return false;
      const scope = modal || root;
      const horizontal = axis === 'left' || axis === 'right';
      const sign = axis === 'left' || axis === 'up' ? -1 : 1;
      const group = horizontal && active.closest(rows);
      const limit = group && scope.contains(group) ? group : scope;
      const a = active.getBoundingClientRect();
      let best;
      let min = Infinity;
      for (const candidate of targets(limit)) {
        if (candidate === active) continue;
        const b = candidate.getBoundingClientRect();
        const lane = candidate.closest('.rail,.feature-track,.hero-track');
        if (!horizontal && lane) {
          const band = lane.getBoundingClientRect();
          if (b.right <= band.left + 5 || b.left >= band.right - 5) continue;
        }
        const forward = sign * (horizontal ? b.left + b.width / 2 - a.left - a.width / 2
                                           : b.top + b.height / 2 - a.top - a.height / 2);
        if (forward < 6) continue;
        const overlap = horizontal ? Math.min(a.bottom,b.bottom)-Math.max(a.top,b.top)
                                   : Math.min(a.right,b.right)-Math.max(a.left,b.left);
        if (horizontal && overlap < Math.min(16, 0.4 * Math.min(a.height,b.height))) continue;
        const lateral = horizontal ? Math.abs(b.top + b.height/2 - a.top - a.height/2)
                                   : Math.abs(b.left + b.width/2 - a.left - a.width/2);
        const rank = forward + lateral * (overlap > 3 ? 0.45 : 2.4) + (overlap > 3 ? 0 : 34);
        if (rank < min) { min = rank; best = candidate; }
      }
      if (best) { focus(best); save(); return true; }
      if (!horizontal) {
        const scroller = modal?.querySelector('.dialog,.drawer') || modal || doc.scrollingElement;
        scroller?.scrollBy({top:sign * 135,behavior:'instant'});
      }
      return false;
    }

    function point() {
      if (!sync()) return null;
      const rect = active.getBoundingClientRect();
      const x = Math.max(2, Math.min(innerWidth - 2, rect.left + rect.width / 2));
      const y = Math.max(2, Math.min(innerHeight - 2, rect.top + rect.height / 2));
      const hit = doc.elementFromPoint(x,y);
      if (hit && active.contains(hit)) { save(); return [x/innerWidth,y/innerHeight]; }
      return null;
    }

    function press() {
      if (sync()) { save(); active.click(); }
    }

    function back() {
      const editing = doc.activeElement;
      if (editing?.matches('textarea,select,input:not([type=button]):not([type=checkbox]):not([type=radio]):not([type=range]):not([type=submit]),[contenteditable=true]')) {
        editing.blur();
        return true;
      }
      const open = getModal();
      if (!open) return false;
      const closer = targets(open).find(item => /^(chiudi\b|annulla\b|indietro\b|torna indietro\b|×$|✕$)/i.test(
        (item.getAttribute('aria-label') || item.textContent).trim()));
      if (closer) { closer.click(); return true; }
      if (open.matches('.mobile-profile .menu')) {
        open.closest('.mobile-profile')?.querySelector('button[aria-expanded=true]')?.click();
        return true;
      }
      root.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true}));
      return true;
    }

    function schedule() {
      if (lastFrame) return;
      lastFrame = requestAnimationFrame(() => { lastFrame = 0; sync(); });
    }

    root.addEventListener('focusin', event => {
      if (!event.target.matches(selector) || !targets(modal || root).includes(event.target) || event.target === active) return;
      active?.removeAttribute('data-tv-focus');
      active = event.target;
      active.setAttribute('data-tv-focus','');
      save();
    });
    new MutationObserver(schedule).observe(root,{subtree:true,childList:true,attributes:true,
      attributeFilter:['disabled','aria-hidden','hidden','open','inert']});
    return { move, point, press, back, sync };
  }
  window.KitsuRemoteEngine = { createRemote };
})();
