"use client";

import { PlayIcon } from "./Icons";

type Props =
  | { kind: "movie"; tmdbId: number; compact?: boolean }
  | { kind: "tv"; tmdbId: number; season: number; episode: number; compact?: boolean };

export function WatchButton(props: Props) {
  function openPlayer() {
    const query = new URLSearchParams({ kind: props.kind, tmdbId: String(props.tmdbId) });
    if (props.kind === "tv") {
      query.set("season", String(props.season));
      query.set("episode", String(props.episode));
    }
    window.location.assign(`/guarda?${query}`);
  }

  return (
    <button className={`btn btn-primary${props.compact ? " btn-sm" : ""}`} onClick={openPlayer}>
      <PlayIcon size={props.compact ? 16 : 18} /> Guarda
    </button>
  );
}
