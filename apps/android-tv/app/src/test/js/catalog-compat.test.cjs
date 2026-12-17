const test = require("node:test");
const assert = require("node:assert/strict");
const vm = require("node:vm");
const fs = require("node:fs");
const path = require("node:path");
const source = fs.readFileSync(path.resolve(__dirname, "../../main/assets/catalog-compat.js"),"utf8");

function webview(route = "/anime", old = true) {
  const window = {};
  window.top = window;
  const env = vm.createContext({
    window, AbortSignal, AbortController, URLSearchParams, DOMException,
    setTimeout, location: { pathname: route }, retries: 0,
  });
  vm.runInContext('globalThis.document = {querySelector: () => ({click: () => retries++})}', env);
  if (old) vm.runInContext([
    "globalThis.AbortSignal = function() {};",
    "const Params = URLSearchParams;",
    "globalThis.URLSearchParams = class extends Params { delete(key) { super.delete(key) } };",
    "Object.setPrototypeOf(URLSearchParams.prototype, new Proxy(Params.prototype, {",
    "  has(target, key) { return key !== 'size' && Reflect.has(target, key) }",
    "}));"
  ].join("\n"), env);
  vm.runInContext(source, env);
  return env;
}

test("Una WebView recente mantiene le funzioni native", () => {
  const env = webview("/anime", false);
  assert.equal(env.AbortSignal.any, AbortSignal.any);
  assert.equal(env.AbortSignal.timeout, AbortSignal.timeout);
  assert.equal(env.retries, 0);
});

test("Il cambio pagina annulla la richiesta anche con un segnale già scaduto", () => {
  const api = webview().AbortSignal;
  const page = new AbortController();
  const timer = new AbortController();
  const signal = api.any([page.signal, timer.signal]);
  assert.equal(signal.aborted, false);
  page.abort("navigation");
  timer.abort("timeout");
  assert.equal(signal.reason, "navigation");
  assert.equal(api.any([timer.signal]).aborted, true);
});

test("Il timeout annulla una richiesta senza risposta", async () => {
  const api = webview().AbortSignal;
  const signal = api.any([new AbortController().signal, api.timeout(2)]);
  await new Promise(resolve => signal.addEventListener("abort", resolve, {once:true}));
  assert.equal(signal.reason.name, "TimeoutError");
});

test("Paginazione e rimozione di un solo filtro conservano gli altri parametri", () => {
  const env = webview();
  const p = new env.URLSearchParams("g=1&query=One+Piece&g=2&page=3");
  assert.equal(p.size, 4);
  p.delete("g","1");
  assert.equal(p.size, 3);
  assert.equal(p.toString(), "query=One+Piece&g=2&page=3");
  p.delete("page");
  assert.equal(p.toString(), "query=One+Piece&g=2");
});

test("Un caricamento tardivo ritenta una volta solo nelle pagine del catalogo anime", () => {
  for (const route of ["/anime","/anime/archivio"]) {
    const env = webview(route);
    vm.runInContext(source, env);
    assert.equal(env.retries, 1);
  }
  assert.equal(webview("/serie").retries, 0);
});
