import type { CardItem, ListItem, MediaType } from "./types";

export const IMG = "https://image.tmdb.org/t/p";

export function img(path: string | null | undefined, size: "w185" | "w342" | "w500" | "w780" | "w1280" | "original" = "w500") {
  return path ? `${IMG}/${size}${path}` : null;
}

/** 8.234 -> "8,2" */
export function formatRating(v: number | null | undefined) {
  if (v == null || !Number.isFinite(v) || v === 0) return "–";
  return v.toFixed(1).replace(".", ",");
}

export function yearOf(date: string | null | undefined) {
  return date ? date.slice(0, 4) : "";
}

export function formatDate(date: string | null | undefined, opts: Intl.DateTimeFormatOptions = { day: "numeric", month: "short", year: "numeric" }) {
  if (!date) return "";
  const d = new Date(date);
  return Number.isNaN(d.getTime()) ? date : d.toLocaleDateString("it-IT", opts);
}

export function formatRuntime(min: number | null | undefined) {
  if (!min) return "";
  const h = Math.floor(min / 60);
  const m = min % 60;
  return h ? `${h} h ${m.toString().padStart(2, "0")} min` : `${m} min`;
}

export function hrefFor(type: MediaType, id: number | string) {
  return `/${type === "movie" ? "film" : "serie"}/${id}`;
}

/** L'id TMDB numerico di un elemento della lista (gestisce gli import da TV Time). */
export function tmdbIdOf(item: ListItem): number | null {
  if (typeof item.tmdb_id === "number") return item.tmdb_id;
  if (typeof item.id === "number") return item.id;
  if (typeof item.id === "string" && /^\d+$/.test(item.id)) return Number(item.id);
  return null;
}

export function sameItem(a: { id: unknown; type: MediaType }, b: { id: unknown; type: MediaType }) {
  // == come nel vecchio sito: id numerici e stringhe numeriche si equivalgono
  // eslint-disable-next-line eqeqeq
  return a.id == b.id && a.type === b.type;
}

/** Converte una card TMDB nel formato salvato in Firestore (identico al vecchio sito). */
export function toListItem(c: CardItem): ListItem {
  const item: ListItem = {
    id: c.id,
    title: c.title,
    poster: c.poster,
    rating: c.rating ?? 0,
    year: yearOf(c.date) || "N/D",
    type: c.type,
    mediaType: c.type === "movie" ? "Film" : "Serie TV",
  };
  if (c.date) {
    if (c.type === "movie") item.release_date = c.date;
    else item.first_air_date = c.date;
  }
  return item;
}
