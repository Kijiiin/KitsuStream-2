"use client";

import { useState } from "react";
import type { PlaybackTarget } from "@/lib/desktop-progress";
import { useUser } from "./UserProvider";
import { PlayIcon } from "./Icons";

type Props = { tracking?: Pick<PlaybackTarget, "title" | "poster">; startAt?: number } & (
  | { kind: "movie"; tmdbId: number; compact?: boolean; label?: string; disabled?: boolean }
  | { kind: "tv"; tmdbId: number; season: number; episode: number; compact?: boolean; label?: string; disabled?: boolean });

export function WatchButton(props: Props) {
  const { user } = useUser();
  const [loading, setLoading] = useState(false);

  async function openWatchUrl() {
    setLoading(true);
    const query = new URLSearchParams({ kind: props.kind, tmdbId: String(props.tmdbId) });
    if (props.kind === "tv") {
      query.set("season", String(props.season));
      query.set("episode", String(props.episode));
    } else if (props.startAt !== undefined) {
      query.set("startAt", String(props.startAt));
    }
    try {
      const response = await fetch(`/api/watch-url?${query}`);
      const body = (await response.json()) as { url?: string; error?: string };
      if (!response.ok || !body.url) throw new Error(body.error ?? "Link non disponibile.");
      if (window.kitsuPlayback) {
        const tracking: { owner: string; target: PlaybackTarget } | undefined = user && props.tracking ? {
          owner: user.uid,
          target: props.kind === "movie"
            ? { ...props.tracking, kind: props.kind, tmdbId: props.tmdbId }
            : { ...props.tracking, kind: props.kind, tmdbId: props.tmdbId, season: props.season, episode: props.episode },
        } : undefined;
        await window.kitsuPlayback.open({ url: body.url, startAt: props.startAt, tracking });
      } else {
        window.open(body.url, "_blank", "noopener,noreferrer");
      }
    } catch (error) {
      alert(error instanceof Error ? error.message : "Link non disponibile.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <button type="button" className={`btn btn-primary${props.compact ? " btn-sm" : ""}`} onClick={openWatchUrl} disabled={loading || props.disabled}>
      <PlayIcon size={props.compact ? 16 : 18} /> {loading ? "Apertura…" : (props.label ?? "Guarda")}
    </button>
  );
}
