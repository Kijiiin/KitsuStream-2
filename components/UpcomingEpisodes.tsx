"use client";

import Image from "next/image";
import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { epLabel } from "@/lib/episodes";
import { formatDate, hrefFor, img, tmdbIdOf } from "@/lib/format";
import type { Collection, MovieDetail, RawMedia, TvDetail } from "@/lib/tmdb";
import type { ListItem, MediaType } from "@/lib/types";
import { useUser } from "./UserProvider";

interface Title {
  id: number;
  type: MediaType;
  completed: boolean;
}

interface Release {
  key: string;
  id: number;
  type: MediaType;
  title: string;
  poster: string | null;
  label: string;
  date: string;
}

const WINDOW_DAYS = 60;
const BATCH_SIZE = 8;

async function getDetails<T>(path: string, signal: AbortSignal): Promise<T> {
  const response = await fetch(`/api/tmdb/${path}`, { signal });
  if (!response.ok) throw new Error("Impossibile recuperare la data di uscita");
  return response.json();
}

async function loadInBatches<T, R>(items: T[], load: (item: T) => Promise<R>, signal: AbortSignal) {
  const values: R[] = [];
  let failures = 0;

  for (let offset = 0; offset < items.length && !signal.aborted; offset += BATCH_SIZE) {
    const results = await Promise.allSettled(items.slice(offset, offset + BATCH_SIZE).map(load));
    for (const result of results) {
      if (result.status === "fulfilled") values.push(result.value);
      else failures++;
    }
  }

  return { values, failures };
}

async function getTitleDetails(title: Title, signal: AbortSignal) {
  const path = `${title.type}/${title.id}`;
  if (title.type === "movie") {
    return { type: title.type, completed: title.completed, movie: await getDetails<MovieDetail>(path, signal) };
  }
  return { type: title.type, completed: title.completed, tv: await getDetails<TvDetail>(path, signal) };
}

function getMovieRelease(movie: MovieDetail | RawMedia, label: string): Release {
  return {
    key: `movie-${movie.id}`,
    id: movie.id,
    type: "movie",
    title: movie.title || "Senza titolo",
    poster: img(movie.poster_path, "w185"),
    label,
    date: movie.release_date ?? "",
  };
}

function getTvReleases(tv: TvDetail, completed: boolean): Release[] {
  const releases = new Map<string, Release>();
  const series = { id: tv.id, type: "tv" as const, title: tv.name, poster: img(tv.poster_path, "w185") };

  for (const season of tv.seasons) {
    if (season.season_number <= 1 || !season.air_date) continue;
    const key = `tv-${tv.id}-season-${season.season_number}`;
    releases.set(key, {
      ...series,
      key,
      label: `Nuova stagione · Stagione ${season.season_number}`,
      date: season.air_date,
    });
  }

  const episode = tv.next_episode_to_air;
  if (episode?.air_date) {
    const newSeason = episode.episode_number === 1 && episode.season_number > 1;
    const key = newSeason ? `tv-${tv.id}-season-${episode.season_number}` : `tv-${tv.id}-episode`;
    const label = epLabel({ season: episode.season_number, episode: episode.episode_number });
    if (newSeason || !completed) {
      releases.set(key, { ...series, key, label: newSeason ? `Nuova stagione · ${label}` : label, date: episode.air_date });
    }
  }

  return [...releases.values()];
}

async function loadReleases(titles: Title[], signal: AbortSignal) {
  const now = new Date();
  // TMDB restituisce giorni di calendario senza orario o fuso.
  const year = now.getFullYear();
  const month = now.getMonth();
  const day = now.getDate();
  const start = Date.UTC(year, month, day);
  const end = Date.UTC(year, month, day + WINDOW_DAYS);
  const releases = new Map<string, Release>();
  const collections = new Map<number, Set<number>>();

  function addRelease(release: Release) {
    const date = Date.parse(release.date);
    if (date >= start && date <= end) releases.set(release.key, release);
  }

  const details = await loadInBatches(titles, (title) => getTitleDetails(title, signal), signal);
  for (const detail of details.values) {
    if (detail.type === "tv") {
      getTvReleases(detail.tv, detail.completed).forEach(addRelease);
      continue;
    }

    const movie = detail.movie;
    if (!detail.completed) addRelease(getMovieRelease(movie, "Film"));

    const collection = movie.belongs_to_collection;
    if (collection) {
      const saved = collections.get(collection.id) ?? new Set<number>();
      saved.add(movie.id);
      collections.set(collection.id, saved);
    }
  }

  const sagas = await loadInBatches([...collections], async ([id, saved]) => {
    const collection = await getDetails<Collection>(`collection/${id}`, signal);
    const firstSavedDate = collection.parts
      .flatMap((movie) => saved.has(movie.id) && movie.release_date ? [movie.release_date] : [])
      .sort()[0];
    if (!firstSavedDate) return [];

    // TMDB raggruppa i film in saghe. Le uscite successive possono includere prequel e spin-off.
    return collection.parts
      .filter((movie) => movie.release_date && movie.release_date > firstSavedDate)
      .map((movie) => getMovieRelease(movie, "Film · Stessa saga"));
  }, signal);

  for (const saga of sagas.values) saga.forEach(addRelease);

  return {
    releases: [...releases.values()].sort((a, b) => a.date.localeCompare(b.date)),
    failures: details.failures + sagas.failures,
    total: titles.length + collections.size,
  };
}

function ReleaseList({ items }: { items: ListItem[] }) {
  const titles = useMemo(() => {
    const saved = new Map<string, Title>();
    for (const item of items) {
      const id = tmdbIdOf(item);
      if (id == null) continue;
      const key = `${item.type}-${id}`;
      const completed = Boolean(item.completed) && (saved.get(key)?.completed ?? true);
      saved.set(key, { id, type: item.type, completed });
    }
    return [...saved.values()];
  }, [items]);
  const [result, setResult] = useState<(Awaited<ReturnType<typeof loadReleases>> & { titles: Title[] }) | null>(null);

  useEffect(() => {
    if (!titles.length) return;
    const controller = new AbortController();
    const { signal } = controller;

    void loadReleases(titles, signal).then((result) => {
      if (!signal.aborted) setResult({ ...result, titles });
    });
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
          {result.failures === result.total
            ? "Al momento non riesco a caricare le uscite. Riprova tra poco."
            : "Non è stato possibile verificare le date di alcuni titoli."}
        </p>
      )}
      {result.releases.length > 0 ? (
        <div className="ep-grid">
          {result.releases.map((release) => (
            <Link key={release.key} href={hrefFor(release.type, release.id)} className="ep-card">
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
      ) : result.failures < result.total && (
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

  return (
    <section className="section" style={{ gap: 16 }}>
      <div className="section-head">
        <div>
          <h2>Calendario uscite</h2>
          <p className="muted" style={{ margin: "4px 0 0", fontSize: 14 }}>
            Le uscite dei prossimi 60 giorni, anche per i titoli completati.
          </p>
        </div>
        <button type="button" className="btn btn-outline btn-sm" aria-expanded={open} onClick={() => setOpen((value) => !value)}>
          {open ? "Nascondi ↑" : "Mostra ↓"}
        </button>
      </div>

      {open && (!ready ? (
        <p className="muted" role="status">Caricamento della tua lista…</p>
      ) : user ? (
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
