"use client";

/**
 * Import dei "completati" dai file JSON esportati da TV Time
 * (tvtime-movies-*.json e tvtime-series-*.json), come nel vecchio sito.
 * Ogni titolo viene cercato su TMDB per avere id, locandina e voto.
 */
import { img } from "./format";
import type { ListItem } from "./types";

/* eslint-disable @typescript-eslint/no-explicit-any */
type Raw = any;

function isSeriesCompleted(s: Raw) {
  let total = 0;
  let watched = 0;
  for (const season of s.seasons ?? []) for (const ep of season.episodes ?? []) {
    total++;
    if (ep.is_watched === true) watched++;
  }
  return total > 0 && watched === total;
}

function lastWatched(s: Raw): string | null {
  let last: string | null = null;
  for (const season of s.seasons ?? []) for (const ep of season.episodes ?? []) if (ep.is_watched && ep.watched_at && (!last || ep.watched_at > last)) last = ep.watched_at;
  return last;
}

export function parseTvTime(json: Raw, kind: "movies" | "series"): Raw[] {
  const arr: Raw[] = Array.isArray(json) ? json : json?.[kind] ?? [];
  return kind === "movies" ? arr.filter((m) => m.is_watched === true) : arr.filter(isSeriesCompleted);
}

async function searchTmdb(title: string, year: string | number | undefined, type: "movie" | "tv") {
  const q = new URLSearchParams({ query: title });
  if (year) q.set("year", String(year));
  const res = await fetch(`/api/tmdb/search/${type}?${q}`);
  if (!res.ok) return null;
  const data = await res.json();
  const results: Raw[] = data.results ?? [];
  if (!results.length) return null;
  const y = year ? Number(year) : null;
  return (y && results.find((r) => Number((r.release_date || r.first_air_date || "").slice(0, 4)) === y)) || results[0];
}

export async function convertTvTime(rows: Raw[], kind: "movies" | "series", onProgress: (done: number, total: number) => void): Promise<ListItem[]> {
  const out: ListItem[] = [];
  const type = kind === "movies" ? "movie" : "tv";
  let done = 0;
  const queue = [...rows];
  const worker = async () => {
    while (queue.length) {
      const r = queue.shift();
      const title: string = r.title || r.name || "Senza titolo";
      const match = await searchTmdb(title, kind === "movies" ? r.year : undefined, type).catch(() => null);
      const when: string = (kind === "movies" ? r.watched_at || r.created_at : lastWatched(r) || r.created_at) || new Date().toISOString();
      const date = match ? (type === "movie" ? match.release_date : match.first_air_date) : undefined;
      out.push({
        // Se troviamo il titolo su TMDB usiamo il suo id: così la scheda si apre.
        id: match?.id ?? (kind === "movies" ? r.id?.imdb : r.id?.tvdb) ?? r.uuid ?? `${type}_${Date.now()}_${Math.random()}`,
        tmdb_id: match?.id ?? null,
        title: match ? (type === "movie" ? match.title : match.name) : title,
        poster: img(match?.poster_path, "w500"),
        rating: match?.vote_average ? Number(match.vote_average.toFixed(1)) : null,
        year: date ? date.slice(0, 4) : r.year ?? null,
        type,
        mediaType: type === "movie" ? "Film" : "Serie TV",
        ...(date ? (type === "movie" ? { release_date: date } : { first_air_date: date }) : {}),
        addedAt: Date.now(),
        completed: true,
        completedDate: when.slice(0, 10),
        watched_at: when,
      });
      onProgress(++done, rows.length);
    }
  };
  await Promise.all([worker(), worker(), worker(), worker()]);
  return out;
}
