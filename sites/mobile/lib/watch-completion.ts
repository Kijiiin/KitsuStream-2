import { doc, FieldPath, runTransaction, updateDoc, deleteField } from "firebase/firestore";
import { auth, db } from "@/lib/firebase";
import { cmp, epLabel, nextAfter, type Ep } from "@/lib/episodes";
import { tmdbIdOf } from "@/lib/format";
import type { ListItem, UserDoc } from "@/lib/types";
import type { TvDetail } from "@/lib/tmdb";
import type { PlaybackTarget } from "@/lib/desktop-progress";

export type CompletionRequest = { requestId: string; owner: string; target: PlaybackTarget };
export type NextPlayback = { url: string; target: Extract<PlaybackTarget, { kind: "tv" }>; label: string };
export type CompletionResult = { ok: true; next?: NextPlayback } | { ok: false };

export function watchedEpisodeKey(episode: Ep) {
  return `${episode.season}_${episode.episode}`;
}

export function readWatchedEpisodes(records: Record<string, number> | undefined): Ep[] {
  return Object.keys(records ?? {}).flatMap((key) => {
    const [season, episode] = key.split("_").map(Number);
    return key === watchedEpisodeKey({ season, episode }) &&
      [season, episode].every((part) => Number.isSafeInteger(part) && part > 0) ? [{ season, episode }] : [];
  });
}

export function forgetWatchedEpisodes(uid: string, id: number, episode?: Ep) {
  const field = episode
    ? new FieldPath("watchedEpisodes", String(id), watchedEpisodeKey(episode))
    : new FieldPath("watchedEpisodes", String(id));
  return updateDoc(doc(db(), "users", uid), field, deleteField());
}

export async function finishPlayback({ owner, target }: CompletionRequest): Promise<CompletionResult> {
  const profile = doc(db(), "users", owner);
  const completedAt = new Date();
  const timestamp = completedAt.getTime();
  try {
    await runTransaction(db(), async (transaction) => {
      const snapshot = await transaction.get(profile);
      if (auth().currentUser?.uid !== owner) throw new Error("Sessione cambiata.");

      if (target.kind === "tv") {
        const key = `${target.tmdbId}_${target.season}_${target.episode}`;
        transaction.set(profile, {
          watchedEpisodes: { [String(target.tmdbId)]: { [watchedEpisodeKey(target)]: timestamp } },
        }, { merge: true });
        transaction.update(profile, new FieldPath("episodePositions", key), { removedAt: timestamp });
        return;
      }

      const data = (snapshot.data() ?? {}) as Partial<UserDoc>;
      const date = completedAt.toLocaleDateString("sv-SE");
      const completion = { completed: true, completedDate: date, watched_at: completedAt.toISOString() };
      let found = false;
      function markMovie(item: ListItem): ListItem {
        if (item.type !== "movie" || tmdbIdOf(item) !== target.tmdbId) return item;
        found = true;
        return item.completed ? item : { ...item, ...completion };
      }
      const list = (data.list ?? []).map(markMovie);
      const folders = Object.fromEntries(Object.entries(data.folders ?? {}).map(
        ([name, items]) => [name, items.map(markMovie)],
      ));
      if (!found) {
        list.push({
          id: target.tmdbId, title: target.title, poster: target.poster, rating: null, year: null,
          type: "movie", mediaType: "Film", addedAt: timestamp, ...completion,
        });
      }
      transaction.set(profile, { list, folders }, { merge: true });
      transaction.update(profile, new FieldPath("moviePositions", String(target.tmdbId)), { removedAt: timestamp });
    });
  } catch {
    return { ok: false };
  }

  if (target.kind !== "tv") return { ok: true };
  try {
    const response = await fetch(`/api/tmdb/tv/${target.tmdbId}`, { signal: AbortSignal.timeout(5000) });
    if (!response.ok) return { ok: true };
    const tv: TvDetail = await response.json();
    const next = nextAfter(target, tv.seasons);
    const aired = tv.last_episode_to_air;
    if (!next || !aired || cmp(next, { season: aired.season_number, episode: aired.episode_number }) > 0) return { ok: true };
    const query = new URLSearchParams({
      kind: "tv", tmdbId: String(target.tmdbId), season: String(next.season), episode: String(next.episode),
    });
    const watch = await fetch(`/api/watch-url?${query}`, { signal: AbortSignal.timeout(5000) });
    if (!watch.ok) return { ok: true };
    const { url }: { url?: string } = await watch.json();
    return url ? { ok: true, next: { url, target: { ...target, ...next }, label: epLabel(next) } } : { ok: true };
  } catch {
    return { ok: true };
  }
}
