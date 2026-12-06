export type WatchTarget =
  | { kind: "movie"; tmdbId: number; startAt?: number }
  | { kind: "tv"; tmdbId: number; season: number; episode: number };

type TemplateName = "VIDEO_MOVIE_URL_TEMPLATE" | "VIDEO_TV_URL_TEMPLATE";

function getTemplate(name: TemplateName) {
  const template = process.env[name];
  if (!template) throw new Error("La sorgente video non è ancora configurata.");
  return template;
}

function isPositiveInteger(value: number) {
  return Number.isSafeInteger(value) && value > 0;
}

/**
 * Crea il link di una sorgente autorizzata configurata nell'ambiente.
 * I template restano sul server e non sono inclusi nel bundle del browser.
 */
export function createWatchUrl(target: WatchTarget) {
  if (!isPositiveInteger(target.tmdbId)) throw new Error("ID TMDB non valido.");
  if (target.kind === "tv" && (!isPositiveInteger(target.season) || !isPositiveInteger(target.episode))) {
    throw new Error("Stagione o episodio non valido.");
  }

  const template = getTemplate(target.kind === "movie" ? "VIDEO_MOVIE_URL_TEMPLATE" : "VIDEO_TV_URL_TEMPLATE");
  const url = template.replace(/\{(tmdbId|season|episode)\}/g, (_, key: keyof WatchTarget) => String(target[key] ?? ""));
  const parsed = new URL(url);
  if (parsed.protocol !== "https:") throw new Error("La sorgente video deve usare HTTPS.");
  if (target.kind === "movie" && target.startAt !== undefined) {
    if (!isPositiveInteger(target.startAt)) throw new Error("Minutaggio non valido.");
    parsed.searchParams.delete("startAt");
    parsed.searchParams.append("startAt", String(target.startAt));
  }

  return parsed.toString();
}
