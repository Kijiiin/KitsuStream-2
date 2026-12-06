"use client";

import Image from "next/image";
import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { epLabel } from "@/lib/episodes";
import { formatDate, hrefFor, img, tmdbIdOf } from "@/lib/format";
import type { MovieDetail, TvDetail } from "@/lib/tmdb";
import type { ListItem, MediaType } from "@/lib/types";
import { useUser } from "./UserProvider";

interface Title {
  id: number;
  type: MediaType;
}

interface Release extends Title {
  title: string;
  poster: string | null;
  label: string;
  date: string;
}

const WINDOW_DAYS = 60;
const SERIES_LIMIT = 20;
const BATCH_SIZE = 8;

async function getRelease(title: Title, signal: AbortSignal): Promise<Release | null> {
  const response = await fetch(`/api/tmdb/${title.type}/${title.id}`, { signal });
  if (!response.ok) throw new Error("Impossibile recuperare la data di uscita");

  if (title.type === "movie") {
    const movie: MovieDetail = await response.json();
    if (!movie.release_date) return null;
    return {
      ...title,
      title: movie.title,
      poster: img(movie.poster_path, "w185"),
      label: "Film",
      date: movie.release_date,
    };
  }

  const tv: TvDetail = await response.json();
  const episode = tv.next_episode_to_air;
  if (!episode?.air_date) return null;
  return {
    ...title,
    title: tv.name,
    poster: img(tv.poster_path, "w185"),
    label: epLabel({ season: episode.season_number, episode: episode.episode_number }),
    date: episode.air_date,
  };
}

function ReleaseList({ items }: { items: ListItem[] }) {
  const titles = useMemo(() => {
    const movies = new Set<number>();
    const series = new Set<number>();
    for (const item of items) {
      const id = tmdbIdOf(item);
      if (item.completed || id == null) continue;
      if (item.type === "movie") movies.add(id);
      if (item.type === "tv" && series.size < SERIES_LIMIT) series.add(id);
    }
    return [
      ...Array.from(series, (id): Title => ({ type: "tv", id })),
      ...Array.from(movies, (id): Title => ({ type: "movie", id })),
    ];
  }, [items]);
  const [result, setResult] = useState<{ titles: Title[]; releases: Release[]; failures: number } | null>(null);

  useEffect(() => {
    if (!titles.length) return;
    const controller = new AbortController();
    const { signal } = controller;

    async function load() {
      const now = new Date();
      // TMDB restituisce giorni di calendario senza orario o fuso.
      const year = now.getFullYear();
      const month = now.getMonth();
      const day = now.getDate();
      const start = Date.UTC(year, month, day);
      const end = Date.UTC(year, month, day + WINDOW_DAYS);
      const releases: Release[] = [];
      let failures = 0;

      for (let offset = 0; offset < titles.length; offset += BATCH_SIZE) {
        const batch = titles.slice(offset, offset + BATCH_SIZE);
        const results = await Promise.allSettled(batch.map((title) => getRelease(title, signal)));
        if (signal.aborted) return;

        for (const entry of results) {
          if (entry.status === "rejected") {
            failures++;
            continue;
          }
          if (!entry.value) continue;
          const date = Date.parse(entry.value.date);
          if (date >= start && date <= end) releases.push(entry.value);
        }
      }

      releases.sort((a, b) => a.date.localeCompare(b.date));
      setResult({ titles, releases, failures });
    }

    void load();
    return () => controller.abort();
  }, [titles]);

  if (!titles.length) {
    return <p className="muted">Aggiungi un film o una serie alla tua lista per vedere le prossime uscite.</p>;
  }

  if (!result || result.titles !== titles) {
    return (
      <div className="ep-grid" aria-busy="true" aria-label="Caricamento delle prossime uscite">
        {[0, 1, 2].map((index) => <div key={index} className="ep-card" style={{ height: 132, opacity: 0.5 }} />)}
      </div>
    );
  }

  return (
    <>
      {result.failures > 0 && (
        <p className="muted" role="status">
          {result.failures === titles.length
            ? "Al momento non riesco a caricare le uscite. Riprova tra poco."
            : "Non è stato possibile verificare le date di alcuni titoli."}
        </p>
      )}
      {result.releases.length > 0 ? (
        <div className="ep-grid">
          {result.releases.map((release) => (
            <Link key={`${release.type}-${release.id}`} href={hrefFor(release.type, release.id)} className="ep-card">
              <span className="thumb">{release.poster && <Image src={release.poster} alt="" fill sizes="72px" />}</span>
              <span className="info">
                <span className="name">{release.title}</span>
                <span className="muted" style={{ fontSize: 14 }}>{release.label}</span>
                <time className="tag" dateTime={release.date}>
                  {formatDate(release.date, { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" })}
                </time>
              </span>
            </Link>
          ))}
        </div>
      ) : result.failures < titles.length && (
        <div className="empty" style={{ padding: 28 }}>
          <span className="muted">
            {result.failures ? "Nessuna uscita trovata per i titoli verificati." : "Nessuna uscita prevista nei prossimi 60 giorni."}
          </span>
        </div>
      )}
    </>
  );
}

export function UpcomingEpisodes() {
  const { ready, user, items } = useUser();
  const [open, setOpen] = useState(false);

  if (!ready) return null;

  return (
    <section className="section" style={{ gap: 16 }}>
      <div className="section-head">
        <div>
          <h2>Calendario uscite</h2>
          <p className="muted" style={{ margin: "4px 0 0", fontSize: 14 }}>
            Le uscite dei prossimi 60 giorni per i film e le serie nella tua lista.
          </p>
        </div>
        <button type="button" className="btn btn-outline btn-sm" aria-expanded={open} onClick={() => setOpen((value) => !value)}>
          {open ? "Nascondi ↑" : "Mostra ↓"}
        </button>
      </div>

      {open && (user ? (
        <ReleaseList key={user.uid} items={items} />
      ) : (
        <div className="empty" style={{ padding: 28 }}>
          <span className="muted">Accedi per vedere le prossime uscite dei titoli nella tua lista.</span>
          <Link href="/accedi" className="btn btn-primary btn-sm">Accedi</Link>
        </div>
      ))}
    </section>
  );
}
