"use client";

import { createContext, useContext, useEffect, useState, type ReactNode } from "react";

type Episode = { season: number; episode: number };
type Status = { movie: boolean; episodes: Episode[] };
type Title = { kind: "movie" | "tv"; tmdbId: number; title: string };

declare global {
  interface Window {
    kitsuOffline?: {
      play?: (request: Title & Partial<Episode>) => Promise<void>;
      read: (title: Title) => Promise<Status>;
      subscribe: (listener: () => void) => () => void;
    };
  }
}

function useDownloads(kind: Title["kind"], tmdbId: number, title: string) {
  const identity = kind + "/" + tmdbId;
  const [snapshot, setSnapshot] = useState<{ identity: string; status: Status } | null>(null);
  useEffect(() => {
    const bridge = window.kitsuOffline;
    if (!bridge) return;
    let revision = 0;
    function refresh() {
      const current = ++revision;
      bridge!.read({ kind, tmdbId, title }).then(status => {
        if (revision === current) setSnapshot({ identity, status });
      }).catch(() => { if (revision === current) setSnapshot(null); });
    }
    function onVisibility() { if (!document.hidden) refresh(); }
    const unsubscribe = bridge.subscribe(refresh);
    window.addEventListener("focus", refresh);
    document.addEventListener("visibilitychange", onVisibility);
    refresh();
    return () => {
      revision++;
      unsubscribe();
      window.removeEventListener("focus", refresh);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [identity, kind, tmdbId, title]);
  return snapshot?.identity === identity ? snapshot.status : null;
}

function OfflineButton({ request }: { request: Title & Partial<Episode> }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const play = typeof window !== "undefined" ? window.kitsuOffline?.play : undefined;
  if (!play) return null;
  async function open() {
    if (!play || busy) return;
    setBusy(true);
    setError("");
    try { await play(request); }
    catch (e) { setError(e instanceof Error ? e.message : "Impossibile aprire il file."); }
    finally { setBusy(false); }
  }
  return <>
    <button type="button" className="btn btn-outline btn-sm" onClick={open} disabled={busy}
      aria-label={request.kind === "tv" ? `Guarda offline stagione ${request.season}, episodio ${request.episode}` : "Guarda offline"}>
      {busy ? "Apertura…" : "Guarda offline"}
    </button>
    {error && <span role="alert">{error}</span>}
  </>;
}

export function MovieDownloadStatus({ tmdbId, title }: Omit<Title, "kind">) {
  const state = useDownloads("movie", tmdbId, title);
  if (!state) return null;
  return <div><span className={state.movie ? "tag" : "muted"}>{state.movie ? "✓ Scaricato sul telefono" : "Film non scaricato"}</span> {state.movie && <OfflineButton request={{kind:"movie",tmdbId,title}} />}</div>;
}

const SeriesContext = createContext<(Status & Pick<Title, "tmdbId" | "title">) | null>(null);
export function SeriesDownloads({ tmdbId, title, children }: Omit<Title, "kind"> & { children: ReactNode }) {
  const state = useDownloads("tv", tmdbId, title);
  return <SeriesContext.Provider value={state && { ...state, tmdbId, title }}>{children}</SeriesContext.Provider>;
}

export function EpisodeDownloadBadge({ season, episode }: Episode) {
  const state = useContext(SeriesContext);
  if (!state?.episodes.some(e => e.season === season && e.episode === episode)) return null;
  return <><span className="tag">✓ Scaricato</span> <OfflineButton request={{kind:"tv", tmdbId:state.tmdbId, title:state.title, season, episode}} /></>;
}

export function SeriesDownloadSummary() {
  const state = useContext(SeriesContext);
  if (!state) return null;
  const count = state.episodes.length;
  if (!count) return <div className="muted">Nessun episodio scaricato sul telefono</div>;
  const seasons = new Map<number, number[]>();
  for (const { season, episode } of [...state.episodes].sort((a,b) => a.season-b.season || a.episode-b.episode)) {
    if (!seasons.has(season)) seasons.set(season, []);
    seasons.get(season)!.push(episode);
  }
  return <details>
    <summary style={{ cursor: "pointer", color: "var(--accent)", paddingBlock: 6 }}>
      {count === 1 ? "1 episodio scaricato" : count + " episodi scaricati"} sul telefono
    </summary>
    {Array.from(seasons, ([season, episodes]) =>
      <div key={season} style={{ marginBlock: 6 }}>
        <strong>{season === 0 ? "Speciali" : "Stagione " + season}</strong>
        {" · "}{episodes.map(e => "E" + String(e).padStart(2, "0")).join(", ")}
      </div>
    )}
  </details>;
}
