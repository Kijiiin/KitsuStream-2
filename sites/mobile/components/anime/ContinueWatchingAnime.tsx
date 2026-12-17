"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { PlayIcon } from "@/components/Icons";
import { useUser } from "@/components/UserProvider";
import { art, audio, auPath, getBlock, time, type Anime, type PlayerState, type Position } from "@/lib/anime";
import { useAnimeState } from "./useAnimeState";

type Row = { anime: Anime; position: Position; episode: number };

function recentAnime(state: PlayerState) {
  const pending = new Map<number, Row>();
  const next = new Map<number, Row>();
  const history = Object.values(state.progress).sort((a, b) => b.at - a.at);
  const handled = new Set<number>();
  for (const p of history) {
    const anime = state.catalog[p.id];
    if (!anime || !Number.isFinite(p.n)) continue;
    if (!p.watched && p.seconds > 0) {
      if (!pending.has(anime.id)) pending.set(anime.id, { anime, position: p, episode: p.n });
    } else if (p.watched && anime.type !== "movie" && !handled.has(anime.id)) {
      handled.add(anime.id);
      const available = anime.variants?.find(v => v.language === p.lang)?.episodes_count ?? 0;
      let n = p.n + 1;
      while (n <= available && state.progress[p.id + ":" + n]?.watched) n++;
      if (n <= available) next.set(anime.id, { anime, position: p, episode: n });
    }
  }
  for (const id of pending.keys()) next.delete(id);
  return [...pending.values(), ...next.values()].slice(0, 8);
}

export function ContinueWatchingAnime({ from }: { from: string }) {
  const { user, ready } = useUser();
  const { state, inApp, setSnapshot, saveBrowser } = useAnimeState();
  if (!ready || !state) return null;
  const rows = recentAnime(state);
  return (
    <section className="section" aria-label="Continua a guardare anime">
      <div className="section-head">
        <h2>Continua a guardare</h2>
        {user && <Link href="/lista/anime" className="muted" style={{ fontSize: 14 }}>La mia lista</Link>}
      </div>
      {rows.length === 0 ? (
        <div className="empty" style={{ padding: 24 }}>
          <span className="muted">{inApp
            ? "Qui troverai gli anime da riprendere e i prossimi episodi."
            : "Segna un episodio come visto per trovare qui il successivo."}</span>
        </div>
      ) : (
        <div className="ep-grid">
          {rows.map(row => (
            <ResumeAnimeCard key={[state.owner, row.anime.id, row.position.at].join(":")}
              row={row} from={from} owner={state.owner} inApp={inApp}
              onRemove={async () => {
                const { anime: a, position: p } = row;
                const api = window.kitsuAnime;
                if (!api) return saveBrowser(p.id + ":" + p.n, null);
                const fresh = api.removePosition
                  ? await api.removePosition({ owner: state.owner, id: p.id, n: p.n, at: p.at })
                  : await api.watched({ id: a.id, slug: a.slug, n: p.n, lang: p.lang, watched: false });
                if (fresh.owner === state.owner) setSnapshot(fresh);
              }} />
          ))}
        </div>
      )}
    </section>
  );
}

function ResumeAnimeCard({ row, owner, from, inApp, onRemove }: {
  row: Row; owner: string | null; from: string; inApp: boolean; onRemove: () => Promise<void>;
}) {
  const { anime: a, position: p, episode } = row;
  const [busy, setBusy] = useState<"opening" | "removing" | null>(null);
  const [error, setError] = useState("");
  const active = useRef(true);
  useEffect(() => {
    active.current = true;
    return () => { active.current = false; };
  }, []);
  const poster = art(a);
  const href = auPath(a) + "?" + new URLSearchParams({ ep: String(episode), audio: p.lang, da: from });
  const label = p.watched ? "Guarda episodio " + episode : "Riprendi da " + time(p.seconds);

  async function run(action: "opening" | "removing") {
    if (busy) return;
    setError("");
    setBusy(action);
    try {
      if (action === "removing") return await onRemove();
      const api = window.kitsuAnime;
      if (!api) return;
      // I punti creati prima della 3.0.2 non contengono il blocco di episodi.
      let block = await getBlock(a.id, p.start || 1);
      if (!block.episodes.some(e => Number(e.number) === episode)) {
        const start = 1 + Math.max(0, Math.floor((episode - block.offset) / block.tab_size)) * block.tab_size;
        if (start !== block.start) block = await getBlock(a.id, start);
      }
      const ep = block.episodes.find(e => Number(e.number) === episode);
      const video = ep?.videos.find(v => !v.is_hidden && v.language === p.lang);
      if (!video) throw new Error();
      if ((await api.state()).owner !== owner || !active.current) return;
      await api.play({ id: a.id, slug: a.slug, n: episode, start: block.start, lang: p.lang, video: video.id });
    } catch {
      setError(action === "opening" ? "Apri la scheda per verificare le versioni disponibili." : "Non è stato possibile rimuovere il punto. Riprova.");
    } finally {
      setBusy(null);
    }
  }

  return (
    <article className="ep-card" style={{ display: "grid", alignItems: "stretch", gap: 12 }}>
      <Link href={href} prefetch={false} style={{ display: "flex", alignItems: "center", gap: 14, minWidth: 0 }}>
        <span className="thumb">{poster && <img src={poster} alt="" referrerPolicy="no-referrer" />}</span>
        <span className="info">
          <span className="name">{a.title}</span>
          <span className="muted" style={{ fontSize: 14 }}>{a.type === "movie" ? "Film" : p.watched ? "Prossimo episodio " + episode : "Episodio " + episode}</span>
          <span className="tag">{audio(p.lang)}</span>
        </span>
      </Link>
      <div className="row" style={{ alignSelf: "end", gap: 8 }}>
        {inApp ? <button className="btn btn-primary btn-sm" disabled={!!busy} onClick={() => void run("opening")}>
          <PlayIcon size={16} /> {busy === "opening" ? "Apertura…" : label}
        </button> : <Link className="btn btn-primary btn-sm" href={href}><PlayIcon size={16} /> {label}</Link>}
        {!p.watched && <button className="btn btn-outline btn-xs" disabled={!!busy} onClick={() => void run("removing")}
          aria-label={"Rimuovi il punto salvato per " + a.title}>{busy === "removing" ? "Rimozione…" : "Rimuovi punto"}</button>}
      </div>
      {error && <span className="muted" role="status" style={{ fontSize: 13 }}>{error}</span>}
    </article>
  );
}
