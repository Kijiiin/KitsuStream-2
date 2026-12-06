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
const CONCURRENT_REQUESTS = 8;
const REQUEST_TIMEOUT_MS = 12_000;
const CACHE_FRESH_MS = 60 * 60 * 1000;
const CACHE_MAX_AGE_MS = 7 * 24 * CACHE_FRESH_MS;

function releaseWindow() {
  const now = new Date();
  // TMDB restituisce giorni di calendario senza orario o fuso.
  const year = now.getFullYear();
  const month = now.getMonth();
  const day = now.getDate();
  return { start: Date.UTC(year, month, day), end: Date.UTC(year, month, day + WINDOW_DAYS) };
}

function readCalendarCache(key: string, signature: string) {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return null;
    const saved = JSON.parse(raw) as { signature: string; updatedAt: number; releases: Release[] } | null;
    if (saved?.signature !== signature || !Array.isArray(saved.releases)) return null;

    const age = Date.now() - saved.updatedAt;
    if (!Number.isFinite(age) || age < 0 || age > CACHE_MAX_AGE_MS) return null;

    const { start, end } = releaseWindow();
    return {
      fresh: age < CACHE_FRESH_MS,
      releases: saved.releases.filter((release) => {
        const date = Date.parse(release?.date);
        return date >= start && date <= end;
      }),
    };
  } catch {
    return null;
  }
}

async function getDetails<T>(path: string, signal: AbortSignal): Promise<T> {
  const response = await fetch(`/api/tmdb/${path}`, {
    signal: AbortSignal.any([signal, AbortSignal.timeout(REQUEST_TIMEOUT_MS)]),
  });
  if (!response.ok) throw new Error("Impossibile recuperare la data di uscita");
  return response.json();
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

interface CalendarResult {
  releases: Release[];
  checked: number;
  failures: number;
  total: number;
}

async function loadReleases(titles: Title[], signal: AbortSignal, onProgress?: (result: CalendarResult) => void) {
  const { start, end } = releaseWindow();
  const releases = new Map<string, Release>();
  const collections = new Map<number, Promise<Collection | null>>();
  let failures = 0;
  let checked = 0;
  let nextTitle = 0;

  function addRelease(release: Release) {
    const date = Date.parse(release.date);
    if (date < start || date > end || !Number.isFinite(date)) return;

    const existing = releases.get(release.key);
    if (!existing || release.label !== "Film") releases.set(release.key, release);
  }

  function snapshot(): CalendarResult {
    return {
      releases: [...releases.values()].sort((a, b) => a.date.localeCompare(b.date)),
      checked,
      failures,
      total: titles.length,
    };
  }

  function publish() {
    if (!signal.aborted) onProgress?.(snapshot());
  }

  function getCollection(id: number) {
    const existing = collections.get(id);
    if (existing) return existing;

    const request = getDetails<Collection>(`collection/${id}`, signal).catch(() => {
      failures++;
      return null;
    });
    collections.set(id, request);
    return request;
  }

  async function checkTitle(title: Title) {
    if (title.type === "tv") {
      const tv = await getDetails<TvDetail>(`tv/${title.id}`, signal);
      getTvReleases(tv, title.completed).forEach(addRelease);
      return;
    }

    const movie = await getDetails<MovieDetail>(`movie/${title.id}`, signal);
    if (!title.completed) {
      addRelease(getMovieRelease(movie, "Film"));
      publish();
    }

    const collectionId = movie.belongs_to_collection?.id;
    if (!collectionId || signal.aborted) return;

    const collection = await getCollection(collectionId);
    if (!collection) return;

    const savedDate = collection.parts.find((part) => part.id === movie.id)?.release_date || movie.release_date;
    if (!savedDate) return;

    // TMDB raggruppa i film in saghe. Le uscite successive possono includere prequel e spin-off.
    for (const part of collection.parts) {
      if (part.release_date && part.release_date > savedDate) {
        addRelease(getMovieRelease(part, "Film · Stessa saga"));
      }
    }
  }

  async function worker() {
    while (!signal.aborted && nextTitle < titles.length) {
      const title = titles[nextTitle++];
      try {
        await checkTitle(title);
      } catch {
        failures++;
      }
      checked++;
      publish();
    }
  }

  await Promise.all(Array.from({ length: Math.min(titles.length, CONCURRENT_REQUESTS) }, worker));
  return snapshot();
}

function ReleaseList({ userId, items }: { userId: string; items: ListItem[] }) {
  const titles = useMemo(() => {
    const saved = new Map<string, Title>();
    for (const item of items) {
      const id = tmdbIdOf(item);
      if (id == null) continue;
      const key = `${item.type}-${id}`;
      const completed = Boolean(item.completed) && (saved.get(key)?.completed ?? true);
      saved.set(key, { id, type: item.type, completed });
    }
    return [...saved.values()].sort((a, b) => Number(a.completed) - Number(b.completed));
  }, [items]);
  const signature = useMemo(
    () => JSON.stringify(titles.map(({ type, id, completed }) => `${type}:${id}:${completed}`).sort()),
    [titles],
  );
  const cacheKey = `kitsustream_release_calendar_v1_${userId}`;
  const [cache, setCache] = useState<(NonNullable<ReturnType<typeof readCalendarCache>> & { signature: string }) | null>(null);
  const [progress, setProgress] = useState<(CalendarResult & { signature: string }) | null>(null);

  useEffect(() => {
    if (!titles.length) return;
    const cached = readCalendarCache(cacheKey, signature);
    setCache(cached ? { ...cached, signature } : null);
    if (cached?.fresh) return;

    const controller = new AbortController();
    const { signal } = controller;

    void loadReleases(titles, signal, (result) => setProgress({ ...result, signature })).then((result) => {
      if (signal.aborted || result.failures > 0) return;
      try {
        localStorage.setItem(cacheKey, JSON.stringify({
          signature,
          updatedAt: Date.now(),
          releases: result.releases,
        }));
      } catch {
        // Il calendario continua a funzionare se il browser blocca il salvataggio.
      }
    });
    return () => controller.abort();
  }, [cacheKey, signature, titles]);

  if (!titles.length) {
    return <p className="muted">Aggiungi un film o una serie alla tua lista per vedere le prossime uscite.</p>;
  }

  const result = progress?.signature === signature ? progress : null;
  const cached = cache?.signature === signature ? cache : null;
  const loading = !cached?.fresh && (!result || result.checked < result.total);
  const failures = result?.failures ?? 0;
  let releases = result?.releases ?? [];
  if (cached && (loading || !result || failures > 0)) {
    const merged = new Map(cached.releases.map((release) => [release.key, release]));
    for (const release of releases) merged.set(release.key, release);
    releases = [...merged.values()].sort((a, b) => a.date.localeCompare(b.date));
  }

  return (
    <>
      {loading && (
        <p className="muted" role="status">
          {cached
            ? "Aggiornamento delle date in corso…"
            : `Sto cercando le prossime uscite… ${result?.checked ?? 0} di ${titles.length} titoli verificati.`}
        </p>
      )}
      {!loading && failures > 0 && (
        <p className="muted" role="status">
          {releases.length === 0
            ? "Nessuna uscita trovata. Non è stato possibile verificare tutti i titoli."
            : "Non è stato possibile verificare le date di alcuni titoli."}
        </p>
      )}
      {releases.length > 0 ? (
        <div className="ep-grid">
          {releases.map((release) => (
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
      ) : !loading && failures === 0 && (
        <div className="empty" style={{ padding: 28 }}>
          <span className="muted">
            Nessuna uscita prevista nei prossimi 60 giorni.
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
        <button
          type="button"
          className="btn btn-outline btn-sm"
          aria-expanded={open}
          onClick={() => setOpen((value) => !value)}
        >
          {open ? "Nascondi ↑" : "Mostra ↓"}
        </button>
      </div>

      <div hidden={!open}>
        {!ready ? (
          <p className="muted" role="status">Caricamento della tua lista…</p>
        ) : user ? (
          <ReleaseList key={user.uid} userId={user.uid} items={items} />
        ) : (
          <div className="empty" style={{ padding: 28 }}>
            <span className="muted">Accedi per vedere le prossime uscite dei titoli nella tua lista.</span>
            <Link href="/accedi" className="btn btn-primary btn-sm">Accedi</Link>
          </div>
        )}
      </div>
    </section>
  );
}
