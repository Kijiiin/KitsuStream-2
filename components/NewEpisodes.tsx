"use client";

import Image from "next/image";
import Link from "next/link";
import { useEffect, useState } from "react";
import { cmp, epLabel, nextAfter, type Ep } from "@/lib/episodes";
import { hrefFor, img, tmdbIdOf } from "@/lib/format";
import type { MediaType } from "@/lib/types";
import { formatMoviePosition, useMoviePositions } from "./MovieProgress";
import type { TvDetail } from "@/lib/tmdb";
import { useUser } from "./UserProvider";

interface Row {
  id: number;
  type: MediaType;
  title: string;
  poster: string | null;
  line: string;
  tag: string;
  order: number;
}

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
    line: `Riprendi da ${formatMoviePosition(movie.seconds)}`,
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
          {rows.map((r) => (
            <Link key={`${r.type}-${r.id}`} href={hrefFor(r.type, r.id)} className="ep-card">
              <span className="thumb">{r.poster && <Image src={r.poster} alt="" fill sizes="72px" />}</span>
              <span className="info">
                <span className="name">{r.title}</span>
                <span className="muted" style={{ fontSize: 14 }}>{r.line}</span>
                <span className="tag">{r.tag}</span>
              </span>
            </Link>
          ))}
        </div>
      )}
    </section>
  );
}
