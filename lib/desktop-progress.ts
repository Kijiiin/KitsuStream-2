import { useEffect } from "react";
import { doc, FieldPath, runTransaction } from "firebase/firestore";
import { auth, db } from "@/lib/firebase";
import type { Ep } from "@/lib/episodes";
import { finishPlayback, type CompletionRequest, type CompletionResult } from "@/lib/watch-completion";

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
      setFinishOwner?: (owner: string | null) => Promise<void>;
      onFinishRequest?: (listener: (request: CompletionRequest) => void) => () => void;
      replyToFinish?: (requestId: string, result: CompletionResult) => Promise<void>;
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
    if (key !== episodeKey(id, season, episode) || ![id, season, episode].every((part) => Number.isSafeInteger(part) && part > 0) || !raw || typeof raw !== "object") return [];
    const { title, poster, seconds, timestamp } = raw as Partial<EpisodePosition>;
    if (typeof title !== "string" || typeof seconds !== "number" || !Number.isSafeInteger(seconds) || seconds < 1) return [];
    return [{ id, season, episode, title, poster: typeof poster === "string" ? poster : null, seconds, timestamp: typeof timestamp === "number" && Number.isFinite(timestamp) ? timestamp : 0 }];
  });
}

export function removeEpisodePositions(uid: string, id: number, episode?: Ep) {
  const profile = doc(db(), "users", uid);
  const removedAt = Date.now();

  return runTransaction(db(), async (transaction) => {
    const snapshot = await transaction.get(profile);
    if (!snapshot.exists()) return;
    const records = (snapshot.data().episodePositions ?? {}) as Record<string, unknown>;

    if (episode) {
      const key = episodeKey(id, episode.season, episode.episode);
      const current = records[key] as Partial<EpisodePosition> | undefined;
      if ((current?.timestamp ?? 0) <= removedAt) {
        transaction.update(profile, new FieldPath("episodePositions", key), { removedAt });
      }
      return;
    }

    const remaining = Object.fromEntries(Object.entries(records).filter(([key, raw]) => {
      const current = raw as Partial<EpisodePosition> | null;
      return !key.startsWith(`${id}_`) || (current?.timestamp ?? 0) > removedAt;
    }));
    const previousCutoff = snapshot.data().episodePositionsClearedAt?.[id] ?? 0;
    transaction.update(profile,
      new FieldPath("episodePositions"), remaining,
      new FieldPath("episodePositionsClearedAt", String(id)), Math.max(removedAt, previousCutoff),
    );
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
            const data = snapshot.data();
            const previous = data?.[field]?.[key];
            if (!active || auth().currentUser?.uid !== owner || Number(previous?.timestamp) > timestamp) return;
            const seriesCutoff = target.kind === "tv" ? data?.episodePositionsClearedAt?.[target.tmdbId] ?? 0 : 0;
            if (Math.max(previous?.removedAt ?? 0, seriesCutoff) >= timestamp) return;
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
    const unsubscribeFinish = desktop.onFinishRequest?.((request) => {
      if (!active || request.owner !== owner || auth().currentUser?.uid !== owner) return;
      void finishPlayback(request).then((result) => {
        if (active) return desktop.replyToFinish?.(request.requestId, result);
      }).catch(() => {});
    });
    void desktop.setFinishOwner?.(owner).catch(() => {});
    const timer = window.setInterval(() => void sync(), 5000);
    void sync();
    return () => {
      active = false;
      unsubscribe();
      unsubscribeFinish?.();
      void desktop.setFinishOwner?.(null).catch(() => {});
      window.clearInterval(timer);
    };
  }, [uid]);
}
