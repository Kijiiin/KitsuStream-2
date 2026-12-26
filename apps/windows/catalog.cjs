"use strict";

const fs = require("node:fs");
const path = require("node:path");
const { pathToFileURL } = require("node:url");
const { net } = require("electron");

// Cache public artwork and descriptions separately from playback state.
function createCatalog(root, origin, library, notify) {
  const folder = path.join(root, "offline-art-v1");
  const memory = new Map(), pending = new Map(), retry = new Map();
  let slots = 3;
  const waiting = [];

  async function limited(fn) {
    if (slots) slots--;
    else await new Promise(resolve => waiting.push(resolve));
    try { return await fn(); }
    finally { if (waiting.length) waiting.shift()(); else slots++; }
  }

  function cache(name, ext, load) {
    const file = path.join(folder, name + "." + ext);
    if (memory.has(file)) return memory.get(file);
    if (fs.existsSync(file)) {
      if (ext === "jpg") return pathToFileURL(file).href;
      try { const data=JSON.parse(fs.readFileSync(file,"utf8")); memory.set(file,data); return data; } catch {}
    }
    if (!pending.has(file) && !(retry.get(file) > Date.now())) {
      const job = limited(async () => {
        const bytes = await load();
        await fs.promises.mkdir(folder, {recursive:true});
        await fs.promises.writeFile(file + ".part", bytes);
        await fs.promises.rename(file + ".part", file);
        notify();
      }).catch(() => retry.set(file, Date.now()+60000)).finally(() => pending.delete(file));
      pending.set(file, job);
    }
    return null;
  }

  async function request(url) {
    const result = await (url.startsWith(origin+"/") ? require("./local.cjs").request : net.fetch)(url, {credentials:"omit",signal:AbortSignal.timeout(10000)});
    if (!result.ok) throw Error("Metadati non disponibili");
    return result;
  }

  function image(name, value, size) {
    if (!/^\/[a-zA-Z0-9_-]+\.(jpg|png)$/.test(value || "")) return null;
    return cache(name,"jpg",async()=>{
      const res = await request("https://image.tmdb.org/t/p/"+size+value);
      if (!/^image\/(jpeg|png|webp)/.test(res.headers.get("content-type")||"")) throw Error("Immagine non valida");
      const data = Buffer.from(await res.arrayBuffer());
      if (!data.length || data.length>6000000) throw Error("Dimensione non valida");
      return data;
    });
  }

  function metadata(t) {
    const id = t.kind+"-"+t.tmdbId;
    const url = origin+"/api/tmdb/"+t.kind+"/"+t.tmdbId;
    const item = cache(id,"json",async()=>{
      const d = await (await request(url)).json();
      if (d.id !== t.tmdbId) throw Error("Titolo non valido");
      return JSON.stringify({
        year:(d.release_date||d.first_air_date||"").slice(0,4),
        genres:(d.genres||[]).map(g=>g.name).slice(0,3),
        rating:d.vote_average||0, tagline:d.tagline||"", overview:d.overview||"",
        poster:d.poster_path, backdrop:d.backdrop_path, runtime:d.runtime,
        authors:(d.created_by||d.credits?.crew?.filter(p=>p.job==="Director")||[]).map(p=>p.name),
      });
    }) || {};
    const meta = {...item, poster:image(id,item.poster,"w500"), backdrop:image(id+"-bg",item.backdrop,"w1280")};
    if (t.kind==="tv") {
      const season = id+"-"+t.season;
      const records = cache(season,"json",async()=>{
        const d = await (await request(url+"/season/"+t.season)).json();
        if (!Array.isArray(d.episodes)) throw Error("Stagione non valida");
        return JSON.stringify(Object.fromEntries(d.episodes.map(e=>[e.episode_number,
          {name:e.name,overview:e.overview,still:e.still_path,runtime:e.runtime,date:e.air_date}])));
      });
      const episode = records?.[t.episode]||{};
      meta.episode = {...episode,still:image(season+"-"+t.episode,episode.still,"w342")};
    }
    return meta;
  }

  function snapshot() {
    const result = {};

    for (const j of library.jobs) {
      if (j.state!=="done") continue;
      try {
        const file = library.file(j);
        const info = fs.statSync(file);
        if (!info.isFile() || !info.size) continue;
        const t=j.target;
        if(!Number.isSafeInteger(t.tmdbId)||!["movie","tv"].includes(t.kind))continue;
        if(t.kind==="tv" && (!Number.isSafeInteger(t.season)||!Number.isSafeInteger(t.episode)))continue;
        result[j.id]=metadata(t);
      } catch { /* Missing drive or file: keep the download record for reconnection. */ }
    }
    return result;
  }
  return {snapshot};
}
module.exports={createCatalog};

