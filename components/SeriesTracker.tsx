"use client";

import Image from "next/image";
import { createContext, useContext, useEffect, useState } from "react";
import { cmp, epLabel, nextAfter, prevOf, realSeasons, totalEpisodes, watchedCount, type Ep, type SeasonInfo } from "@/lib/episodes";
import { readEpisodePositions, removeEpisodePositions, type EpisodePosition } from "@/lib/desktop-progress";
import { forgetWatchedEpisodes, readWatchedEpisodes } from "@/lib/watch-completion";
import { formatDate, img } from "@/lib/format";
import type { Episode, Season } from "@/lib/tmdb";
import { catalogOffers, EpisodeLanguages, SeasonLanguages, useSeriesLanguages, type EpisodeCatalog } from "./SeriesLanguages";
import { CheckIcon } from "./Icons";
import { formatMoviePosition } from "./MovieProgress";
import { useUser } from "./UserProvider";
import { WatchButton } from "./WatchButton";

interface Ctx {
  tvId: number;
  title: string;
  poster: string | null;
  positions: EpisodePosition[];
  individuallyWatched: Ep[];
  uncheckWatched: (e: Ep) => void;
  last: Ep | null;
  next: Ep | null;
  seasons: SeasonInfo[];
  airedUntil: Ep | null;
  setLast: (e: Ep | null) => void;
  season: number;
  setSeason: (s: number) => void;
}
const TrackerCtx = createContext<Ctx | null>(null);
const useTracker = () => useContext(TrackerCtx)!;

/** Avanzamento della serie: salvato in users/{uid}/progress/tv_{id} come nel vecchio sito. */
export function SeriesTracker({ tvId, title, poster, seasons, airedUntil, children }: { tvId: number; title: string; poster?: string | null; seasons: SeasonInfo[]; airedUntil: Ep | null; children: React.ReactNode }) {
  const { user, ready, data, getProgress, setProgress } = useUser();
  const [last, setLastState] = useState<Ep | null>(null);
  const first = realSeasons(seasons)[0]?.season_number ?? 1;
  const [season, setSeason] = useState(first);

  useEffect(() => {
    if (!ready) return;
    getProgress(tvId).then((p) => {
      if (!p) return;
      const l = { season: p.lastSeason, episode: p.lastEpisode };
      setLastState(l);
      const n = nextAfter(l, seasons);
      setSeason((n ?? l).season);
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, user, tvId]);

  const setLast = (e: Ep | null) => {
    setLastState(e);
    setProgress(tvId, title, e).catch((err) => {
      console.error(err);
      alert("Non sono riuscito a salvare l'avanzamento.");
    });
  };

  const individuallyWatched = readWatchedEpisodes(data?.watchedEpisodes?.[tvId]);
  let next = nextAfter(last, seasons);
  while (next && individuallyWatched.some((entry) => cmp(entry, next!) === 0)) next = nextAfter(next, seasons);

  function uncheckWatched(episode: Ep) {
    if (!user) return;
    void forgetWatchedEpisodes(user.uid, tvId, episode).catch(() => alert("Non sono riuscito a togliere la spunta."));
  }

  return <TrackerCtx.Provider value={{ individuallyWatched, uncheckWatched, tvId, title, poster: poster ?? null, positions: readEpisodePositions(data?.episodePositions).filter((entry) => entry.id === tvId), last, next, seasons, airedUntil, setLast, season, setSeason }}>{children}</TrackerCtx.Provider>;
}

export function ProgressBox() {
  const { tvId, title, poster, positions, individuallyWatched, last, next, seasons, airedUntil, setLast, setSeason } = useTracker();
  const { user } = useUser();
  const total = totalEpisodes(seasons);
  const seen = watchedCount(last, seasons) + individuallyWatched.filter((episode) =>
    (!last || cmp(episode, last) > 0) &&
    seasons.some((season) => season.season_number === episode.season && season.episode_count >= episode.episode),
  ).length;
  const canMark = next && (!airedUntil || cmp(next, airedUntil) <= 0);
  const saved = next && positions.find((entry) => cmp(entry, next) === 0);
  if (!total) return null;
  return (
    <>
      <div className="progress-box">
        <div className="row" style={{ justifyContent: "space-between", fontSize: 14 }}>
          <strong>Hai visto {seen} episodi su {total}</strong>
          <span className="muted">{next ? `Prossimo: ${epLabel(next)}${canMark ? "" : " (non ancora uscito)"}` : "Serie completata"}</span>
        </div>
        <div className="bar"><span style={{ width: `${Math.round((seen / total) * 100)}%` }} /></div>
      </div>
      <div className="row" style={{ gap: 12 }}>
        {next && canMark ? (
          <WatchButton
            kind="tv"
            tmdbId={tvId}
            season={next.season}
            episode={next.episode}
            tracking={{ title, poster }}
            startAt={saved?.seconds}
            label={saved
              ? `Riprendi da ${formatMoviePosition(saved.seconds)} · ${epLabel(next)}`
              : `${last ? "Continua" : "Inizia a guardare"} · ${epLabel(next)}`}
          />
        ) : (
          <button className="btn btn-primary" disabled>{next ? "Episodio non ancora uscito" : "Serie completata"}</button>
        )}
        <button className="btn btn-primary" disabled={!canMark} onClick={() => next && (setLast(next), setSeason(next.season))}>
          <CheckIcon size={18} /> Segna il prossimo come visto
        </button>
        {(last || individuallyWatched.length > 0) && (
          <button className="btn btn-outline btn-sm" onClick={async () => {
            if (!confirm("Azzerare l’avanzamento di questa serie?")) return;
            try {
              if (user && individuallyWatched.length > 0) await forgetWatchedEpisodes(user.uid, tvId);
              setLast(null);
            } catch {
              alert("Non sono riuscito ad azzerare l’avanzamento.");
            }
          }}>Azzera</button>
        )}
      </div>
    </>
  );
}

export function Episodes({ tvId, initial, originalLanguage }: { tvId: number; initial: Season | null; originalLanguage?: string }) {
  const languageResult = useSeriesLanguages(tvId);
  const [selectedCatalog, setSelectedCatalog] = useState<EpisodeCatalog>();
  const { title, poster, positions, individuallyWatched, uncheckWatched, last, next, seasons, airedUntil, setLast, season, setSeason } = useTracker();
  const { user } = useUser();
  const [cache, setCache] = useState<Record<number, Episode[]>>(initial ? { [initial.season_number]: initial.episodes } : {});
  const [error, setError] = useState(false);
  const [removing, setRemoving] = useState(false);
  const [removalStatus, setRemovalStatus] = useState("");
  const list = realSeasons(seasons);

  useEffect(() => {
    if (cache[season]) return;
    setError(false);
    fetch(`/api/tmdb/tv/${tvId}/season/${season}`)
      .then((r) => (r.ok ? r.json() : Promise.reject()))
      .then((s: Season) => setCache((c) => ({ ...c, [season]: s.episodes })))
      .catch(() => setError(true));
  }, [season, tvId, cache]);

  const eps = cache[season];
  const catalogEpisodes = languageResult.status === "ready" ? languageResult.seasons[season]?.episodes : undefined;
  const italianEpisodes = eps?.filter((ep) => catalogOffers(catalogEpisodes?.[ep.episode_number] ?? [], "italian").length > 0);
  const originalEpisodes = eps?.filter((ep) => catalogOffers(catalogEpisodes?.[ep.episode_number] ?? [], "original", originalLanguage).length > 0);
  const counts = italianEpisodes && originalEpisodes ? { italian: italianEpisodes.length, original: originalEpisodes.length } : undefined;
  const hasCatalog = !!counts && counts.italian + counts.original > 0;
  const catalog = selectedCatalog ?? (counts?.italian === 0 && counts.original > 0 ? "original" : "italian");
  const visibleEpisodes = hasCatalog ? (catalog === "italian" ? italianEpisodes : originalEpisodes) : eps;
  const seasonInfo = list.find((s) => s.season_number === season);
  const seasonDone = !!last && !!seasonInfo && cmp(last, { season, episode: seasonInfo.episode_count }) >= 0;

  async function removePosition(episode?: Ep) {
    if (!user || removing) return;
    if (!episode && !confirm("Rimuovere tutti i minutaggi salvati per questa serie?")) return;
    setRemoving(true);
    setRemovalStatus("");
    try {
      await removeEpisodePositions(user.uid, tvId, episode);
      setRemovalStatus(episode ? `Minutaggio rimosso per ${epLabel(episode)}.` : "Tutti i minutaggi della serie sono stati rimossi.");
    } catch {
      setRemovalStatus("Non è stato possibile rimuovere i minutaggi. Riprova.");
    } finally {
      setRemoving(false);
    }
  }

  const toggle = (e: Ep) => {
    if (individuallyWatched.some((entry) => cmp(entry, e) === 0)) {
      uncheckWatched(e);
      if (!last || cmp(e, last) > 0) return;
    }
    const watched = !!last && cmp(e, last) <= 0;
    // Avanzamento lineare: spuntare un episodio segna visti anche i precedenti;
    // togliere la spunta riporta l'avanzamento all'episodio prima.
    setLast(watched ? prevOf(e, seasons) : e);
  };

  return (
    <section className="section">
      <div className="section-head">
        <h2 style={{ fontSize: 24 }}>Episodi</h2>
        <div className="row">
          <div className="seg" role="tablist" aria-label="Stagioni" style={{ flexWrap: "wrap" }}>
            {list.map((s) => (
              <button key={s.season_number} role="tab" aria-selected={season === s.season_number} onClick={() => setSeason(s.season_number)}>
                Stagione {s.season_number}
              </button>
            ))}
          </div>
          {positions.length > 0 && (
            <button type="button" className="btn btn-outline btn-sm" disabled={removing}
              onClick={() => void removePosition()}>
              Rimuovi tutti i minutaggi
            </button>
          )}
          {seasonInfo && (
            <button className="btn btn-outline btn-sm" onClick={() => setLast(seasonDone ? prevOf({ season, episode: 1 }, seasons) : { season, episode: seasonInfo.episode_count })}>
              {seasonDone ? "Segna stagione da vedere" : "Segna stagione come vista"}
            </button>
          )}
        </div>
      </div>
      <p className={removalStatus ? "muted" : "sr-only"} role="status">{removalStatus}</p>
      <SeasonLanguages result={languageResult} season={season} catalog={catalog} onCatalogChange={setSelectedCatalog} counts={counts} original={originalLanguage} />
      <div className="list-box">
        {error && <div style={{ padding: 20 }} className="muted">Impossibile caricare gli episodi. Riprova.</div>}
        {!eps && !error && <div style={{ padding: 20 }} className="muted">Caricamento episodi…</div>}
        {visibleEpisodes?.map((ep) => {
          const e = { season, episode: ep.episode_number };
          const watched = (!!last && cmp(e, last) <= 0) || individuallyWatched.some((entry) => cmp(entry, e) === 0);
          const isNext = !!next && cmp(e, next) === 0;
          const aired = !airedUntil || cmp(e, airedUntil) <= 0;
          const saved = positions.find((entry) => cmp(entry, e) === 0);
          return (
            <div key={ep.id} className={`ep-row${isNext ? " is-next" : ""}`}>
              <span className="still">{ep.still_path ? <Image src={img(ep.still_path, "w342")!} alt="" fill sizes="120px" /> : `E${ep.episode_number}`}</span>
              <span className="info">
                <strong style={{ fontSize: 15 }}>{ep.episode_number}. {ep.name}</strong>
                <span className="muted" style={{ fontSize: 13 }}>
                  {[ep.runtime ? `${ep.runtime} min` : "", ep.air_date ? formatDate(ep.air_date) : "Data da annunciare"].filter(Boolean).join(" · ")}
                </span>
                {saved && (
                  <span className="row" style={{ gap: 8 }}>
                    <span className="tag">Minutaggio salvato · {formatMoviePosition(saved.seconds)}</span>
                    <button type="button" className="btn btn-outline btn-xs" disabled={removing}
                      aria-label={`Rimuovi il minutaggio di ${epLabel(e)}`}
                      onClick={() => void removePosition(e)}>
                      Rimuovi punto
                    </button>
                  </span>
                )}
                {languageResult.status === "ready" && (
                  <EpisodeLanguages
                    offers={hasCatalog
                      ? catalogOffers(catalogEpisodes?.[ep.episode_number] ?? [], catalog, originalLanguage)
                      : catalogEpisodes?.[ep.episode_number] ?? []}
                    original={originalLanguage}
                  />
                )}
                {ep.overview && <p>{ep.overview}</p>}
              </span>
              {isNext && <span className="tag">Prossimo</span>}
              <WatchButton
                kind="tv"
                tmdbId={tvId}
                season={season}
                episode={ep.episode_number}
                tracking={{ title, poster }}
                startAt={saved?.seconds}
                label={saved ? `Riprendi da ${formatMoviePosition(saved.seconds)}` : undefined}
                disabled={removing}
                compact
              />
              <button
                className="check check-lg"
                aria-pressed={watched}
                aria-label={`${watched ? "Segna da vedere" : "Segna visto"} episodio ${ep.episode_number}`}
                disabled={!aired && !watched}
                onClick={() => toggle(e)}
              >
                <CheckIcon size={18} />
              </button>
            </div>
          );
        })}
      </div>
    </section>
  );
}
