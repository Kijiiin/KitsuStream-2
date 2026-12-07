"use client";

import Image from "next/image";
import Link from "next/link";
import { useEffect, useState } from "react";
import { cmp, epLabel, nextAfter, type Ep } from "@/lib/episodes";
import { episodeKey, readEpisodePositions, removeEpisodePositions, type EpisodePosition } from "@/lib/desktop-progress";
import { hrefFor, img, tmdbIdOf } from "@/lib/format";
import { formatMoviePosition, removeMoviePosition, useMoviePositions } from "./MovieProgress";
import { readWatchedEpisodes } from "@/lib/watch-completion";
import type { TvDetail } from "@/lib/tmdb";
import { useUser } from "./UserProvider";
import { WatchButton } from "./WatchButton";

type Row = {
  id: number;
  title: string;
  poster: string | null;
  tag: string;
  order: number;
} & ({ type: "movie"; seconds: number } | { type: "tv"; line: string } | { type: "episode"; season: number; episode: number; seconds: number; line: string });

/** Film e serie da riprendere, ordinati per ultimo avanzamento. */
export function ContinueWatching() {
  const { ready, user, items, data, getProgress } = useUser();
  const uid = user?.uid;
  const movies = useMoviePositions(uid);
  const [seriesResult, setSeriesResult] = useState<{ uid: string; key: string; rows: Row[] } | null>(null);

  const series = items.filter((i) => i.type === "tv" && !i.completed).map((i) => ({ id: tmdbIdOf(i), title: i.title })).filter((s): s is { id: number; title: string } => s.id != null).slice(0, 16);
  const key = series.map((s) => s.id).join(",");
  const watchedKey = JSON.stringify(series.map((s) => data?.watchedEpisodes?.[s.id] ?? null));
  const resultKey = key + ":" + watchedKey;

  useEffect(() => {
    if (!uid || !key) return;
    let alive = true;
    (async () => {
      const out = await Promise.all(
        series.map(async (s): Promise<Row | null> => {
          try {
            const res = await fetch(`/api/tmdb/tv/${s.id}`);
            if (!res.ok) return null;
            const tv: TvDetail = await res.json();
            const p = await getProgress(s.id);
            const records = data?.watchedEpisodes?.[s.id];
            const watched = readWatchedEpisodes(records);
            const last: Ep | null = p ? { season: p.lastSeason, episode: p.lastEpisode } : null;
            if (!last && watched.length === 0) return null;
            let next = nextAfter(last, tv.seasons);
            while (next && watched.some((entry) => cmp(entry, next!) === 0)) next = nextAfter(next, tv.seasons);
            const lastExplicit = watched.sort((a, b) => cmp(b, a))[0];
            const aired = tv.last_episode_to_air;
            const base = { id: s.id, type: "tv" as const, title: tv.name, poster: img(tv.poster_path, "w185") };

            if (next && aired && cmp(next, { season: aired.season_number, episode: aired.episode_number }) <= 0) {
              const tag = lastExplicit && (!last || cmp(lastExplicit, last) > 0)
                ? `Episodio visto: ${epLabel(lastExplicit)}`
                : last ? `Hai visto fino a ${epLabel(last)}` : "Serie TV";
              return { ...base, line: `Prossimo: ${epLabel(next)}`, tag, order: Math.max(p?.timestamp ?? 0, ...Object.values(records ?? {})) };
            }
            return null;
          } catch {
            return null;
          }
        }),
      );
      if (alive) setSeriesResult({ uid, key: resultKey, rows: out.filter((r): r is Row => !!r) });
    })();
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [uid, key, resultKey]);

  const seriesLoaded = !key || (seriesResult?.uid === uid && seriesResult?.key === resultKey);
  const completedMovies = new Set(items.filter((item) => item.type === "movie" && item.completed).map(tmdbIdOf));
  const pendingMovieRows: Row[] = (movies ?? []).filter((movie) => !completedMovies.has(movie.id)).map((movie) => ({
    id: movie.id,
    type: "movie",
    title: movie.title,
    poster: movie.poster,
    seconds: movie.seconds,
    tag: "Film",
    order: movie.timestamp,
  }));
  const latestEpisodeBySeries = new Map<number, EpisodePosition>();
  for (const entry of readEpisodePositions(data?.episodePositions)) {
    const previous = latestEpisodeBySeries.get(entry.id);
    if (!previous || entry.timestamp > previous.timestamp) latestEpisodeBySeries.set(entry.id, entry);
  }
  const pendingEpisodeRows: Row[] = [...latestEpisodeBySeries.values()].map((entry) => ({
    ...entry, type: "episode", line: epLabel(entry), tag: "Episodio", order: entry.timestamp,
  }));
  const nextEpisodes = seriesLoaded && key
    ? seriesResult?.rows.filter((entry) => !latestEpisodeBySeries.has(entry.id)) ?? []
    : [];
  const resumable = [...pendingMovieRows, ...pendingEpisodeRows].sort((a, b) => b.order - a.order);
  const rows = [...resumable, ...nextEpisodes.sort((a, b) => b.order - a.order)].slice(0, 8);

  if (!ready) return null;

  return (
    <section className="section">
      <div className="section-head">
        <h2>Continua a guardare</h2>
        {user && <Link href="/lista" className="muted" style={{ fontSize: 14 }}>La mia lista</Link>}
      </div>
      {!user ? (
        <div className="empty" style={{ padding: 32 }}>
          <span className="muted">Accedi per riprendere film e serie.</span>
          <Link href="/accedi" className="btn btn-primary btn-sm">Accedi</Link>
        </div>
      ) : rows.length === 0 && (!seriesLoaded || movies === null) ? (
        <div className="ep-grid" aria-busy="true">
          {[0, 1, 2, 3].map((i) => <div key={i} className="ep-card" style={{ height: 132, opacity: 0.5 }} />)}
        </div>
      ) : rows.length === 0 ? (
        <div className="empty" style={{ padding: 32 }}>
          <span className="muted">Qui compaiono i minutaggi di film e puntate e i prossimi episodi delle serie che segui.</span>
        </div>
      ) : (
        <div className="ep-grid">
          {rows.map((row) => row.type !== "tv" ? (
            <ResumeCard key={row.type === "movie" ? `movie-${row.id}` : `episode-${episodeKey(row.id, row.season, row.episode)}`} row={row} uid={user.uid} />
          ) : (
            <Link key={`tv-${row.id}`} href={hrefFor("tv", row.id)} className="ep-card">
              <ResumeInfo row={row} />
            </Link>
          ))}
        </div>
      )}
    </section>
  );
}

function ResumeInfo({ row }: { row: Row }) {
  return (
    <>
      <span className="thumb">{row.poster && <Image src={row.poster} alt="" fill sizes="72px" />}</span>
      <span className="info">
        <span className="name">{row.title}</span>
        {row.type !== "movie" && <span className="muted" style={{ fontSize: 14 }}>{row.line}</span>}
        <span className="tag">{row.tag}</span>
      </span>
    </>
  );
}

function ResumeCard({ row, uid }: { row: Exclude<Row, { type: "tv" }>; uid: string }) {
  const [removing, setRemoving] = useState(false);
  const [error, setError] = useState("");

  async function remove() {
    if (removing) return;
    setRemoving(true);
    setError("");
    try {
      if (row.type === "movie") {
        await removeMoviePosition(uid, row.id);
      } else {
        await removeEpisodePositions(uid, row.id, row);
      }
    } catch {
      setError("Non è stato possibile rimuovere il punto. Riprova.");
    } finally {
      setRemoving(false);
    }
  }

  return (
    <article className="ep-card" style={{ display: "grid", alignItems: "stretch", gap: 12 }}>
      <Link href={hrefFor(row.type === "movie" ? "movie" : "tv", row.id)} style={{ display: "flex", alignItems: "center", gap: 14, minWidth: 0 }}>
        <ResumeInfo row={row} />
      </Link>
      <div className="row" style={{ alignSelf: "end", gap: 8 }}>
        {row.type === "movie" ? (
          <WatchButton kind="movie" tmdbId={row.id} startAt={row.seconds} compact disabled={removing}
            tracking={{ title: row.title, poster: row.poster }} label={`Riprendi da ${formatMoviePosition(row.seconds)}`} />
        ) : (
          <WatchButton kind="tv" tmdbId={row.id} season={row.season} episode={row.episode} startAt={row.seconds}
            tracking={{ title: row.title, poster: row.poster }} compact disabled={removing} label={`Riprendi da ${formatMoviePosition(row.seconds)}`} />
        )}
        <button type="button" className="btn btn-outline btn-xs" onClick={() => void remove()} disabled={removing}
          aria-label={`Rimuovi il punto salvato per ${row.title}${row.type === "episode" ? `, ${epLabel(row)}` : ""}`}>
          {removing ? "Rimozione…" : "Rimuovi punto"}
        </button>
      </div>
      {error && <span className="muted" role="status" style={{ fontSize: 13 }}>{error}</span>}
    </article>
  );
}
