// The TV uses the main site's catalog. Some Android WebViews have fetch and
// AbortController but lack the static AbortSignal helpers used by that site.
(() => {
  if (window !== window.top || typeof AbortController !== "function" || typeof AbortSignal !== "function") return;
  const needsSignals = typeof AbortSignal.any !== "function" || typeof AbortSignal.timeout !== "function";

  if (typeof AbortSignal.timeout !== "function") {
    AbortSignal.timeout = function timeout(ms) {
      const controller = new AbortController();
      setTimeout(() => controller.abort(new DOMException("Timeout", "TimeoutError")), ms);
      return controller.signal;
    };
  }
  if (typeof AbortSignal.any !== "function") {
    AbortSignal.any = function any(inputs) {
      const signals = Array.from(new Set(inputs));
      const controller = new AbortController();
      function cancel(signal) {
        for (const other of signals) other.removeEventListener("abort", onAbort);
        controller.abort(signal.reason);
      }
      function onAbort(event) { cancel(event.target); }
      const aborted = signals.find(signal => signal.aborted);
      if (aborted) cancel(aborted);
      else for (const signal of signals) signal.addEventListener("abort", onAbort);
      return controller.signal;
    };
  }

  // Keep the page, search and selected filters in links on older WebViews.
  const params = URLSearchParams.prototype;
  if (!("size" in params)) {
    Object.defineProperty(params, "size", {
      configurable: true, enumerable: true,
      get() {
        let count = 0;
        this.forEach(() => count++);
        return count;
      }
    });
  }
  const probe = new URLSearchParams("g=a&g=b");
  probe.delete("g", "a");
  if (!probe.has("g")) {
    const remove = params.delete;
    params.delete = function(name, value) {
      if (value === undefined) return remove.call(this, name);
      const key = String(name), match = String(value);
      const pairs = Array.from(this);
      if (!pairs.some(([k,v]) => k === key && v === match)) return;
      for (const k of new Set(this.keys())) remove.call(this, k);
      for (const [k,v] of pairs) if (k !== key || v !== match) this.append(k, v);
    };
  }

  // With no document-start injection the first effect may already have failed.
  // Retry that one request once, without reloading the page or changing focus.
  if (needsSignals && /^\/anime(?:\/archivio)?\/?$/.test(location.pathname)) {
    document.querySelector(".anime-page [role=alert] button")?.click();
  }
})();
