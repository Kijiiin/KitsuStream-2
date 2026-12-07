import { useEffect } from "react";
import { doc, runTransaction } from "firebase/firestore";
import { auth, db } from "@/lib/firebase";

export type PlaybackTarget =
  { tmdbId: number; title: string; poster: string | null } &
  ({ kind: "movie" } | { kind: "tv"; season: number; episode: number });

type PlaybackProgress = {
  key: string;
  revision: string;
  target: PlaybackTarget;
  seconds: number;
  timestamp: number;
};

declare global {
  interface Window {
    kitsuPlayback?: {
      open: (request: {
        url: string;
        startAt?: number;
        tracking?: { owner: string; target: PlaybackTarget };
      }) => Promise<void>;
      read: (owner: string) => Promise<PlaybackProgress[]>;
      acknowledge: (owner: string, key: string, revision: string) => Promise<void>;
      onChange: (listener: () => void) => () => void;
    };
  }
}

export function episodeKey(id: number, season: number, episode: number) {
  return `${id}_${season}_${episode}`;
}

export type EpisodePosition = {
  id: number;
  season: number;
  episode: number;
  title: string;
  poster: string | null;
  seconds: number;
  timestamp: number;
};

export function readEpisodePositions(records: Record<string, unknown> | undefined): EpisodePosition[] {
  return Object.entries(records ?? {}).flatMap(([key, raw]) => {
    const [id, season, episode] = key.split("_").map(Number);
    if (![id, season, episode].every((part) => Number.isSafeInteger(part) && part > 0) || !raw || typeof raw !== "object") return [];
    const { title, poster, seconds, timestamp } = raw as Partial<EpisodePosition>;
    if (typeof title !== "string" || typeof seconds !== "number" || !Number.isSafeInteger(seconds) || seconds < 1) return [];
    return [{ id, season, episode, title, poster: typeof poster === "string" ? poster : null, seconds, timestamp: timestamp ?? 0 }];
  });
}

export function useDesktopProgress(uid: string | undefined) {
  useEffect(() => {
    const desktop = window.kitsuPlayback;
    if (!uid || !desktop) return;

    const owner = uid;
    const profile = doc(db(), "users", owner);
    let active = true;
    let syncing = false;

    async function sync() {
      if (syncing || !active || auth().currentUser?.uid !== owner || !desktop) return;
      syncing = true;
      try {
        for (const entry of await desktop.read(owner)) {
          if (!active || auth().currentUser?.uid !== owner) break;
          const { target, seconds, timestamp } = entry;
          const field = target.kind === "movie" ? "moviePositions" : "episodePositions";
          const key = target.kind === "movie" ? String(target.tmdbId) : episodeKey(target.tmdbId, target.season, target.episode);
          await runTransaction(db(), async (transaction) => {
            const snapshot = await transaction.get(profile);
            const previous = snapshot.data()?.[field]?.[key];
            if (!active || auth().currentUser?.uid !== owner || Number(previous?.timestamp) > timestamp) return;
            transaction.set(profile, { [field]: { [key]: {
              title: target.title, poster: target.poster, seconds, timestamp,
            } } }, { merge: true });
          });
          if (active && auth().currentUser?.uid === owner) await desktop.acknowledge(owner, entry.key, entry.revision);
        }
      } catch {
        // The app keeps unsent progress and retries when connectivity returns.
      } finally {
        syncing = false;
      }
    }

    const unsubscribe = desktop.onChange(() => void sync());
    const timer = window.setInterval(() => void sync(), 5000);
    void sync();
    return () => {
      active = false;
      unsubscribe();
      window.clearInterval(timer);
    };
  }, [uid]);
}
