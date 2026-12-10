export type MediaType = "movie" | "tv";

/**
 * Un titolo salvato nella lista. È lo STESSO formato del vecchio sito
 * (documento Firestore users/{uid}, campi `list` e `folders`), così le
 * liste esistenti continuano a funzionare senza migrazioni.
 */
export interface ListItem {
  /** id TMDB (number). I titoli importati da TV Time possono avere un id stringa e `tmdb_id`. */
  id: number | string;
  title: string;
  /** URL completo della locandina (https://image.tmdb.org/t/p/w500/...) */
  poster: string | null;
  rating: number | null;
  year: string | number | null;
  type: MediaType;
  mediaType?: "Film" | "Serie TV";
  release_date?: string;
  first_air_date?: string;
  addedAt?: number;
  completed?: boolean;
  /** YYYY-MM-DD */
  completedDate?: string | null;
  watched_at?: string;
  tmdb_id?: number | null;
  [extra: string]: unknown;
}

export interface UserDoc {
  list: ListItem[];
  folders: Record<string, ListItem[]>;
  username?: string;
  email?: string;
  createdAt?: unknown;
  episodePositions?: Record<string, unknown>;
  watchedEpisodes?: Record<string, Record<string, number>>;
  /** Nuovo: voto personale 1–5, chiave "movie_123" / "tv_456". */
  ratings?: Record<string, number>;
}

/** users/{uid}/progress/tv_{id} — come nel vecchio sito. */
export interface TvProgress {
  lastSeason: number;
  lastEpisode: number;
  timestamp?: number;
  title?: string;
  type?: "tv";
}

/** Titolo come lo mostriamo nelle card (ricavato da TMDB). */
export interface CardItem {
  id: number;
  type: MediaType;
  title: string;
  poster: string | null;
  backdrop?: string | null;
  rating: number | null;
  date: string | null;
  overview?: string;
  genreIds?: number[];
}
