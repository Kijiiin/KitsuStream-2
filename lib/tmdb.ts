/**
 * Client TMDB lato SERVER. La chiave sta nelle variabili d'ambiente e non
 * arriva mai nel browser. Le risposte vengono messe in cache da Next.js
 * (revalidate) così il sito è veloce e fa poche chiamate.
 */
import { img } from "./format";
import type { CardItem, MediaType } from "./types";

const BASE = "https://api.themoviedb.org/3";

type Params = Record<string, string | number | undefined>;

export class TmdbError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

export async function tmdb<T>(path: string, params: Params = {}, revalidate = 3600): Promise<T> {
  const token = process.env.TMDB_READ_TOKEN;
  const key = process.env.TMDB_API_KEY;
  if (!token && !key) {
    throw new TmdbError(500, "Manca TMDB_READ_TOKEN (o TMDB_API_KEY) nelle variabili d'ambiente.");
  }
  const url = new URL(BASE + path);
  url.searchParams.set("language", "it-IT");
  for (const [k, v] of Object.entries(params)) if (v !== undefined && v !== "") url.searchParams.set(k, String(v));
  if (!token && key) url.searchParams.set("api_key", key);

  const res = await fetch(url, {
    headers: token ? { Authorization: `Bearer ${token}`, accept: "application/json" } : { accept: "application/json" },
    next: { revalidate },
  });
  if (!res.ok) throw new TmdbError(res.status, `TMDB ${res.status} su ${path}`);
  return res.json() as Promise<T>;
}

/** Come tmdb(), ma restituisce null se il titolo non esiste (404). */
async function tmdbOrNull<T>(path: string, params: Params = {}, revalidate = 3600): Promise<T | null> {
  try {
    return await tmdb<T>(path, params, revalidate);
  } catch (e) {
    if (e instanceof TmdbError && e.status === 404) return null;
    throw e;
  }
}

/* ---------- tipi delle risposte (solo i campi che usiamo) ---------- */

export interface RawMedia {
  id: number;
  media_type?: "movie" | "tv" | "person";
  title?: string;
  name?: string;
  poster_path: string | null;
  backdrop_path?: string | null;
  vote_average?: number;
  release_date?: string;
  first_air_date?: string;
  overview?: string;
  genre_ids?: number[];
  popularity?: number;
}

interface Paged<T> {
  page: number;
  results: T[];
  total_pages: number;
  total_results: number;
}

export interface Person {
  id: number;
  name: string;
  profile_path: string | null;
  known_for_department?: string;
  character?: string;
  job?: string;
}

export interface Video {
  key: string;
  site: string;
  type: string;
  official?: boolean;
  iso_639_1?: string;
  name: string;
}

export interface Provider {
  provider_id: number;
  provider_name: string;
  logo_path: string | null;
}

export interface ProvidersIT {
  link?: string;
  flatrate?: Provider[];
  rent?: Provider[];
  buy?: Provider[];
  free?: Provider[];
  ads?: Provider[];
}

interface Common {
  id: number;
  overview: string;
  tagline?: string;
  poster_path: string | null;
  backdrop_path: string | null;
  vote_average: number;
  genres: { id: number; name: string }[];
  credits: { cast: Person[]; crew: Person[] };
  videos: { results: Video[] };
  "watch/providers": { results: Record<string, ProvidersIT> };
  similar: Paged<RawMedia>;
}

export interface MovieDetail extends Common {
  title: string;
  original_title: string;
  release_date: string;
  runtime: number | null;
  belongs_to_collection: { id: number; name: string } | null;
}

export interface TvDetail extends Common {
  name: string;
  original_name: string;
  original_language?: string;
  first_air_date: string;
  status: string;
  in_production: boolean;
  number_of_seasons: number;
  number_of_episodes: number;
  episode_run_time: number[];
  created_by: { id: number; name: string }[];
  seasons: { season_number: number; episode_count: number; name: string; air_date: string | null }[];
  next_episode_to_air: Episode | null;
  last_episode_to_air: Episode | null;
}

export interface Episode {
  id: number;
  name: string;
  overview: string;
  season_number: number;
  episode_number: number;
  air_date: string | null;
  runtime: number | null;
  still_path: string | null;
}

export interface Season {
  season_number: number;
  name: string;
  episodes: Episode[];
}

export interface Collection {
  id: number;
  name: string;
  parts: RawMedia[];
}

export interface PersonDetail {
  id: number;
  name: string;
  biography: string;
  birthday: string | null;
  deathday: string | null;
  place_of_birth: string | null;
  profile_path: string | null;
  known_for_department: string;
  combined_credits: {
    cast: (RawMedia & { character?: string })[];
    crew: (RawMedia & { job?: string; department?: string })[];
  };
}

/* ---------- conversione in card ---------- */

export function toCard(r: RawMedia, forced?: MediaType): CardItem {
  const type: MediaType = forced ?? (r.media_type === "tv" ? "tv" : r.title !== undefined ? "movie" : "tv");
  return {
    id: r.id,
    type,
    title: (type === "movie" ? r.title : r.name) ?? r.title ?? r.name ?? "Senza titolo",
    poster: img(r.poster_path, "w500"),
    backdrop: img(r.backdrop_path, "w1280"),
    rating: r.vote_average ?? null,
    date: (type === "movie" ? r.release_date : r.first_air_date) || null,
    overview: r.overview,
    genreIds: r.genre_ids,
  };
}

/* ---------- chiamate ---------- */

export async function getTrending(type?: MediaType) {
  const data = await tmdb<Paged<RawMedia>>(`/trending/${type ?? "all"}/week`, {}, 3600);
  return data.results
    .filter((r) => (type || r.media_type === "movie" || r.media_type === "tv") && r.backdrop_path && r.poster_path)
    .map((r) => toCard(r, type));
}

export type Sort = "popolari" | "piu-votati" | "ultime-uscite";

export async function getCatalog(type: MediaType, sort: Sort, genres: string[], page: number) {
  const today = new Date().toISOString().slice(0, 10);
  let path: string;
  let params: Params = { page };

  if (genres.length === 0 && sort === "popolari") path = `/${type}/popular`;
  else if (genres.length === 0 && sort === "piu-votati") path = `/${type}/top_rated`;
  else if (genres.length === 0 && sort === "ultime-uscite") {
    path = type === "movie" ? "/movie/now_playing" : "/tv/on_the_air";
    params.region = "IT";
  } else {
    path = `/discover/${type}`;
    const dateField = type === "movie" ? "primary_release_date" : "first_air_date";
    params = {
      ...params,
      with_genres: genres.join(","),
      sort_by: sort === "piu-votati" ? "vote_average.desc" : sort === "ultime-uscite" ? `${dateField}.desc` : "popularity.desc",
      "vote_count.gte": sort === "piu-votati" ? 300 : sort === "ultime-uscite" ? 20 : undefined,
      [`${dateField}.lte`]: today,
    };
  }
  const data = await tmdb<Paged<RawMedia>>(path, params, 3600);
  return {
    items: data.results.map((r) => toCard(r, type)),
    page: data.page,
    totalPages: Math.min(data.total_pages, 500),
  };
}

const VIDEO_LANGS = { include_video_language: "it,en,null" };

export const getMovie = (id: number) =>
  tmdbOrNull<MovieDetail>(`/movie/${id}`, { append_to_response: "credits,videos,watch/providers,similar", ...VIDEO_LANGS }, 21600);

export const getTv = (id: number) =>
  tmdbOrNull<TvDetail>(`/tv/${id}`, { append_to_response: "credits,videos,watch/providers,similar", ...VIDEO_LANGS }, 21600);

export const getSeason = (id: number, season: number) => tmdbOrNull<Season>(`/tv/${id}/season/${season}`, {}, 21600);

export const getCollection = (id: number) => tmdbOrNull<Collection>(`/collection/${id}`, {}, 86400);

export async function searchMulti(q: string, page = 1) {
  const data = await tmdb<Paged<RawMedia>>("/search/multi", { query: q, page, include_adult: "false" }, 600);
  return {
    items: data.results.filter((r) => r.media_type === "movie" || r.media_type === "tv").map((r) => toCard(r)),
    people: data.results.filter((r) => r.media_type === "person") as unknown as Person[],
    totalPages: Math.min(data.total_pages, 500),
  };
}

export async function getPeople(q?: string) {
  const data = q
    ? await tmdb<Paged<Person>>("/search/person", { query: q, include_adult: "false" }, 600)
    : await tmdb<Paged<Person>>("/person/popular", {}, 86400);
  return data.results;
}

export const getPerson = (id: number) => tmdbOrNull<PersonDetail>(`/person/${id}`, { append_to_response: "combined_credits" }, 86400);

/** Trailer migliore: ufficiale, YouTube, in italiano se c'è. */
export function pickTrailer(videos: Video[]) {
  const yt = videos.filter((v) => v.site === "YouTube" && (v.type === "Trailer" || v.type === "Teaser"));
  const score = (v: Video) => (v.type === "Trailer" ? 4 : 0) + (v.official ? 2 : 0) + (v.iso_639_1 === "it" ? 1 : 0);
  return yt.sort((a, b) => score(b) - score(a))[0] ?? null;
}
