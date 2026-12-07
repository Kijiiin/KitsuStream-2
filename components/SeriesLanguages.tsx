"use client";

import { useEffect, useState } from "react";
import type { SeriesLanguages, TrackOffer } from "@/app/api/series-languages/[id]/route";

type Result =
  | { status: "loading" | "unavailable" | "not-configured" }
  | { status: "ready"; seasons: SeriesLanguages };

export function useSeriesLanguages(tvId: number) {
  const [result, setResult] = useState<{ tvId: number; data: Result }>();

  useEffect(() => {
    const controller = new AbortController();
    async function load() {
      try {
        const response = await fetch(`/api/series-languages/${tvId}`, { signal: controller.signal });
        const payload = await response.json();
        if (controller.signal.aborted) return;
        if (!response.ok) {
          setResult({ tvId, data: { status: payload.error === "not-configured" ? "not-configured" : "unavailable" } });
          return;
        }
        setResult({ tvId, data: { status: "ready", seasons: payload.seasons } });
      } catch {
        if (!controller.signal.aborted) setResult({ tvId, data: { status: "unavailable" } });
      }
    }
    void load();
    return () => controller.abort();
  }, [tvId]);

  return result?.tvId === tvId ? result.data : { status: "loading" } as const;
}

const languageNames = new Intl.DisplayNames("it", { type: "language" });
const trackLabels = {
  italianAudio: "Audio italiano",
  originalAudio: "Audio originale",
  italianSubtitles: "Sottotitoli italiani",
};

function tracksOf(offer: TrackOffer, original?: string) {
  return {
    italianAudio: offer.audios.includes("it"),
    originalAudio: !!original && offer.audios.includes(original),
    italianSubtitles: offer.subtitles.includes("it"),
  };
}

function offerLines(offers: TrackOffer[], original?: string) {
  const lines = new Set<string>();
  for (const offer of offers) {
    const tracks = tracksOf(offer, original);
    const labels = [
      tracks.italianAudio && original !== "it" && trackLabels.italianAudio,
      original && tracks.originalAudio && `${trackLabels.originalAudio} (${languageNames.of(original)})`,
      tracks.italianSubtitles && trackLabels.italianSubtitles,
    ].filter(Boolean);
    if (labels.length) lines.add(`${offer.service} — ${labels.join(" · ")}`);
  }
  return [...lines];
}

export function EpisodeLanguages({ offers, original }: { offers: TrackOffer[]; original?: string }) {
  const lines = offerLines(offers, original);
  if (!lines.length) return <span className="muted" style={{ fontSize: 13 }}>Audio e sottotitoli da verificare</span>;
  return (
    <details style={{ fontSize: 13 }}>
      <summary style={{ cursor: "pointer" }}>Audio e sottotitoli</summary>
      <ul className="muted" style={{ margin: "4px 0", paddingInlineStart: 18 }}>
        {lines.map((line) => <li key={line}>{line}</li>)}
      </ul>
    </details>
  );
}

export function SeasonLanguages({ result, season, episodeNumbers, original }: {
  result: Result;
  season: number;
  episodeNumbers?: number[];
  original?: string;
}) {
  const catalog = result.status === "ready" ? result.seasons[season] : undefined;
  const seasonLines = offerLines(catalog?.offers ?? [], original);
  const counts = { italian: 0, original: 0, originalWithSubtitles: 0, subtitles: 0 };
  for (const episode of episodeNumbers ?? []) {
    const tracks = (catalog?.episodes[episode] ?? []).map((offer) => tracksOf(offer, original));
    if (tracks.some((track) => track.italianAudio)) counts.italian += 1;
    if (tracks.some((track) => track.originalAudio)) counts.original += 1;
    if (tracks.some((track) => track.originalAudio && track.italianSubtitles)) counts.originalWithSubtitles += 1;
    if (tracks.some((track) => track.italianSubtitles)) counts.subtitles += 1;
  }
  const highlights = [
    { label: trackLabels.italianAudio, count: original === "it" ? 0 : counts.italian },
    { label: original ? `${trackLabels.originalAudio} (${languageNames.of(original)})` : trackLabels.originalAudio, count: counts.original },
    { label: "Audio originale con sottotitoli italiani", count: counts.originalWithSubtitles },
    { label: trackLabels.italianSubtitles, count: counts.subtitles },
  ].filter(({ count }) => count > 0);

  function statusText() {
    if (result.status === "loading") return "Caricamento disponibilità…";
    if (result.status === "not-configured") return "Informazioni sulle lingue non disponibili.";
    if (result.status === "unavailable") return "Catalogo temporaneamente non disponibile.";
    if (!episodeNumbers && catalog) return "In attesa dell’elenco degli episodi.";
    return "Tracce delle singole puntate da verificare.";
  }

  return (
    <div className="progress-box" style={{ display: "grid", gap: 8 }}>
      <h3 style={{ margin: 0, fontSize: 16 }}>Audio e sottotitoli · Stagione {season}</h3>
      <div role="status">
        {highlights.length ? (
          <ul style={{ margin: 0, paddingInlineStart: 18, fontSize: 14 }}>
            {highlights.map(({ label, count }) => (
              <li key={label}>{label} · {count} su {episodeNumbers?.length} episodi</li>
            ))}
          </ul>
        ) : <span className="muted" style={{ fontSize: 14 }}>{statusText()}</span>}
      </div>
      {seasonLines.length > 0 && (
        <details style={{ fontSize: 13 }}>
          <summary style={{ cursor: "pointer" }}>Servizi per la stagione in Italia</summary>
          <ul className="muted" style={{ margin: "4px 0", paddingInlineStart: 18 }}>
            {seasonLines.map((line) => <li key={line}>{line}</li>)}
          </ul>
        </details>
      )}
      {result.status === "ready" && (
        <small className="muted">Disponibilità in Italia fornita da <a href="https://www.movieofthenight.com/about/api">Streaming Availability API di Movie of the Night</a></small>
      )}
    </div>
  );
}
