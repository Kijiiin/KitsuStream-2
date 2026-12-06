"use client";

import Image from "next/image";
import Link from "next/link";
import { useEffect, useState } from "react";
import { cmp, epLabel, nextAfter, type Ep } from "@/lib/episodes";
import { hrefFor, img, tmdbIdOf } from "@/lib/format";
import { formatMoviePosition, removeMoviePosition, useMoviePositions } from "./MovieProgress";
import type { TvDetail } from "@/lib/tmdb";
import { useUser } from "./UserProvider";
import { WatchButton } from "./WatchButton";

type Row = {
  id: number;
  title: string;
  poster: string | null;
  tag: string;
  order: number;
} & ({ type: "movie"; seconds: number } | { type: "tv"; line: string });

/** Film e serie da riprendere, ordinati per ultimo avanzamento. */
export function ContinueWatching() {
  const { ready, user, items, getProgress } = useUser();
  const uid = user?.uid;
  const movies = useMoviePositions(uid);
  const [seriesResult, setSeriesResult] = useState<{ uid: string; key: string; rows: Row[] } | null>(null);

  const series = items.filter((i) => i.type === "tv" && !i.completed).map((i) => ({ id: tmdbIdOf(i), title: i.title })).filter((s): s is { id: number; title: string } => s.id != null).slice(0, 16);
  const key = series.map((s) => s.id).join(",");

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
            if (!p) return null;
            const last: Ep = { season: p.lastSeason, episode: p.lastEpisode };
            const next = nextAfter(last, tv.seasons);
            const aired = tv.last_episode_to_air;
            const base = { id: s.id, type: "tv" as const, title: tv.name, poster: img(tv.poster_path, "w185") };

            if (next && aired && cmp(next, { season: aired.season_number, episode: aired.episode_number }) <= 0) {
              return { ...base, line: `Prossimo: ${epLabel(next)}`, tag: `Hai visto fino a ${epLabel(last)}`, order: p.timestamp ?? 0 };
            }
            return null;
          } catch {
            return null;
          }
        }),
      );
      if (alive) setSeriesResult({ uid, key, rows: out.filter((r): r is Row => !!r) });
    })();
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [uid, key]);

  const seriesLoaded = !key || (seriesResult?.uid === uid && seriesResult?.key === key);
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
  const rows = [...pendingMovieRows, ...(seriesLoaded && key ? seriesResult?.rows ?? [] : [])]
    .sort((a, b) => b.order - a.order).slice(0, 8);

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
          <span className="muted">Salva il minutaggio di un film o segna un episodio come visto per riprendere da qui.</span>
        </div>
      ) : (
        <div className="ep-grid">
          {rows.map((row) => row.type === "movie" ? (
            <MovieResumeCard key={`movie-${row.id}`} row={row} uid={user.uid} />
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
        {row.type === "tv" && <span className="muted" style={{ fontSize: 14 }}>{row.line}</span>}
        <span className="tag">{row.tag}</span>
      </span>
    </>
  );
}

function MovieResumeCard({ row, uid }: { row: Extract<Row, { type: "movie" }>; uid: string }) {
  const [removing, setRemoving] = useState(false);
  const [error, setError] = useState("");

  async function remove() {
    if (removing) return;
    setRemoving(true);
    setError("");
    try {
      await removeMoviePosition(uid, row.id);
    } catch {
      setError("Non è stato possibile rimuovere il punto. Riprova.");
    } finally {
      setRemoving(false);
    }
  }

  return (
    <article className="ep-card" style={{ display: "grid", alignItems: "stretch", gap: 12 }}>
      <Link href={hrefFor("movie", row.id)} style={{ display: "flex", alignItems: "center", gap: 14, minWidth: 0 }}>
        <ResumeInfo row={row} />
      </Link>
      <div className="row" style={{ alignSelf: "end", gap: 8 }}>
        <WatchButton kind="movie" tmdbId={row.id} startAt={row.seconds} compact disabled={removing}
          label={`Riprendi da ${formatMoviePosition(row.seconds)}`} />
        <button type="button" className="btn btn-outline btn-xs" onClick={() => void remove()} disabled={removing}
          aria-label={`Rimuovi il punto salvato per ${row.title}`}>
          {removing ? "Rimozione…" : "Rimuovi punto"}
        </button>
      </div>
      {error && <span className="muted" role="status" style={{ fontSize: 13 }}>{error}</span>}
    </article>
  );
}
