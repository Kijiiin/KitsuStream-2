"use client";

import { useEffect, useState } from "react";
import { usePathname } from "next/navigation";

declare global {
  interface Window {
    kitsuDownload?: (request: { url: string; title: string; kind: "movie" | "tv"; tmdbId: number; season?: number; episode?: number }) => Promise<void>;
  }
}
import type { PlaybackTarget } from "@/lib/desktop-progress";
import { useUser } from "./UserProvider";
import { PlayIcon } from "./Icons";

type Props = { tracking?: Pick<PlaybackTarget, "title" | "poster">; startAt?: number } & (
  | { kind: "movie"; tmdbId: number; compact?: boolean; label?: string; disabled?: boolean }
  | { kind: "tv"; tmdbId: number; season: number; episode: number; compact?: boolean; label?: string; disabled?: boolean });

export function WatchButton(props: Props) {
  const { user } = useUser();
  const [loading, setLoading] = useState(false);

  const [androidDownload, setAndroidDownload] = useState(false);
  const [preparing, setPreparing] = useState(false);
  const path = usePathname();
  useEffect(() => setAndroidDownload(typeof window.kitsuDownload === "function"), []);
  const detail = props.kind === "movie" ? "/film/" : "/serie/";
  const showDownload = androidDownload && path?.replace(/\/$/, "") === detail + props.tmdbId
    && (props.kind === "movie" || props.compact);

  async function openWatchUrl(download = false) {
    if (download) setPreparing(true);
    else setLoading(true);
    const query = new URLSearchParams({ kind: props.kind, tmdbId: String(props.tmdbId) });
    if (props.kind === "tv") {
      query.set("season", String(props.season));
      query.set("episode", String(props.episode));
    } else if (!download && props.startAt !== undefined) {
      query.set("startAt", String(props.startAt));
    }
    try {
      const response = await fetch(`/api/watch-url?${query}`);
      const body = (await response.json()) as { url?: string; error?: string };
      if (!response.ok || !body.url) throw new Error(body.error ?? "Link non disponibile.");
      if (download) {
        if (!window.kitsuDownload) throw new Error("Download non disponibile in questa app.");
        const name = props.tracking?.title || document.querySelector("h1")?.textContent?.trim() || "KitsuStream";
        const title = props.kind === "tv"
          ? name + " S" + String(props.season).padStart(2, "0") + "E" + String(props.episode).padStart(2, "0")
          : name;
        await window.kitsuDownload({ url: body.url, title, kind: props.kind, tmdbId: props.tmdbId,
          ...(props.kind === "tv" ? { season: props.season, episode: props.episode } : {}) });
        return;
      }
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
      if (download) setPreparing(false);
      else setLoading(false);
    }
  }

  return (
    <>
    <button type="button" className={`btn btn-primary${props.compact ? " btn-sm" : ""}`} onClick={() => openWatchUrl()} disabled={loading || preparing || props.disabled}>
      <PlayIcon size={props.compact ? 16 : 18} /> {loading ? "Apertura…" : (props.label ?? "Guarda")}
    </button>
    {showDownload && (
      <button type="button" className={props.compact ? "btn btn-outline btn-sm" : "btn btn-outline"}
        onClick={() => openWatchUrl(true)} disabled={loading || preparing || props.disabled}
        aria-label={props.kind === "tv" ? `Scarica stagione ${props.season}, episodio ${props.episode}` : "Scarica film"}>
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor"
          strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M12 3v12m-5-5 5 5 5-5M4 16v4h16v-4" />
        </svg>
        {preparing ? "Preparazione…" : !props.compact && "Scarica"}
      </button>
    )}
    </>
  );
}
