/** Logica episodi condivisa (avanzamento lineare, come nel vecchio sito). */

export interface Ep {
  season: number;
  episode: number;
}

export interface SeasonInfo {
  season_number: number;
  episode_count: number;
}

export const cmp = (a: Ep, b: Ep) => (a.season - b.season) || (a.episode - b.episode);

/** Stagioni "vere" (senza gli speciali, stagione 0). */
export const realSeasons = (s: SeasonInfo[]) => s.filter((x) => x.season_number > 0 && x.episode_count > 0).sort((a, b) => a.season_number - b.season_number);

/** Episodio successivo a `last` (null = nessun episodio visto). */
export function nextAfter(last: Ep | null, seasons: SeasonInfo[]): Ep | null {
  const list = realSeasons(seasons);
  if (!list.length) return null;
  if (!last) return { season: list[0].season_number, episode: 1 };
  const cur = list.find((s) => s.season_number === last.season);
  if (cur && last.episode < cur.episode_count) return { season: last.season, episode: last.episode + 1 };
  const following = list.find((s) => s.season_number > last.season);
  return following ? { season: following.season_number, episode: 1 } : null;
}

/** Episodio precedente (per togliere la spunta all'ultimo visto). */
export function prevOf(ep: Ep, seasons: SeasonInfo[]): Ep | null {
  if (ep.episode > 1) return { season: ep.season, episode: ep.episode - 1 };
  const before = realSeasons(seasons).filter((s) => s.season_number < ep.season).pop();
  return before ? { season: before.season_number, episode: before.episode_count } : null;
}

/** Quanti episodi sono stati visti fino a `last` compreso. */
export function watchedCount(last: Ep | null, seasons: SeasonInfo[]) {
  if (!last) return 0;
  return realSeasons(seasons).reduce((n, s) => {
    if (s.season_number < last.season) return n + s.episode_count;
    if (s.season_number === last.season) return n + Math.min(last.episode, s.episode_count);
    return n;
  }, 0);
}

export const totalEpisodes = (seasons: SeasonInfo[]) => realSeasons(seasons).reduce((n, s) => n + s.episode_count, 0);

export const epLabel = (e: Ep) => `S${e.season} · E${e.episode}`;
