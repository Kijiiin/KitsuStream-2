"use client";

import Image from "next/image";
import Link from "next/link";
import { useEffect, useState } from "react";
import { cmp, epLabel, nextAfter, type Ep } from "@/lib/episodes";
import { formatDate, img, tmdbIdOf } from "@/lib/format";
import type { TvDetail } from "@/lib/tmdb";
import { useUser } from "./UserProvider";

interface Row {
  id: number;
  title: string;
  poster: string | null;
  line: string;
  tag: string;
  order: number;
}

const DAY = 86400000;

/** Le serie della tua lista con episodi appena usciti o in arrivo. */
export function NewEpisodes() {
  const { ready, user, items, getProgress } = useUser();
  const [rows, setRows] = useState<Row[] | null>(null);

  const series = items.filter((i) => i.type === "tv" && !i.completed).map((i) => ({ id: tmdbIdOf(i), title: i.title })).filter((s): s is { id: number; title: string } => s.id != null).slice(0, 16);
  const key = series.map((s) => s.id).join(",");

  useEffect(() => {
    if (!user || !key) {
      setRows([]);
      return;
    }
    let alive = true;
    (async () => {
      const now = Date.now();
      const out = await Promise.all(
        series.map(async (s): Promise<Row | null> => {
          try {
            const res = await fetch(`/api/tmdb/tv/${s.id}`);
            if (!res.ok) return null;
            const tv: TvDetail = await res.json();
            const p = await getProgress(s.id);
            const last: Ep | null = p ? { season: p.lastSeason, episode: p.lastEpisode } : null;
            const next = nextAfter(last, tv.seasons);
            const aired = tv.last_episode_to_air;
            const upcoming = tv.next_episode_to_air;
            const base = { id: s.id, title: tv.name, poster: img(tv.poster_path, "w185") };

            if (next && aired && cmp(next, { season: aired.season_number, episode: aired.episode_number }) <= 0) {
              const airedAt = aired.air_date ? new Date(aired.air_date).getTime() : 0;
              const recent = now - airedAt < 14 * DAY;
              return { ...base, line: `${epLabel(next)} — da guardare`, tag: recent ? `Uscito ${formatDate(aired.air_date, { day: "numeric", month: "short" })}` : "Da recuperare", order: recent ? airedAt : airedAt - 365 * DAY };
            }
            if (upcoming?.air_date) {
              const t = new Date(upcoming.air_date).getTime();
              if (t - now < 21 * DAY) {
                return { ...base, line: epLabel({ season: upcoming.season_number, episode: upcoming.episode_number }), tag: `Esce ${formatDate(upcoming.air_date, { weekday: "long", day: "numeric", month: "short" })}`, order: now - (t - now) - 30 * DAY };
              }
            }
            return null;
          } catch {
            return null;
          }
        }),
      );
      if (alive) setRows(out.filter((r): r is Row => !!r).sort((a, b) => b.order - a.order).slice(0, 8));
    })();
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user, key]);

  if (!ready) return null;

  return (
    <section className="section">
      <div className="section-head">
        <h2>Nuovi episodi per te</h2>
        {user && <Link href="/lista" className="muted" style={{ fontSize: 14 }}>La mia lista</Link>}
      </div>
      {!user ? (
        <div className="empty" style={{ padding: 32 }}>
          <span className="muted">Accedi e salva le tue serie: qui vedrai gli episodi nuovi da guardare.</span>
          <Link href="/accedi" className="btn btn-primary btn-sm">Accedi</Link>
        </div>
      ) : rows === null ? (
        <div className="ep-grid" aria-busy="true">
          {[0, 1, 2, 3].map((i) => <div key={i} className="ep-card" style={{ height: 132, opacity: 0.5 }} />)}
        </div>
      ) : rows.length === 0 ? (
        <div className="empty" style={{ padding: 32 }}>
          <span className="muted">Nessun episodio nuovo per le serie nella tua lista. Sei in pari!</span>
        </div>
      ) : (
        <div className="ep-grid">
          {rows.map((r) => (
            <Link key={r.id} href={`/serie/${r.id}`} className="ep-card">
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
