"use client";

import { useEffect, useState } from "react";
import type { SeriesLanguages, TrackOffer } from "@/lib/series-languages";

type Result =
  | { status: "loading" | "unavailable" | "not-configured" }
  | { status: "ready"; seasons: SeriesLanguages };

export function useSeriesLanguages(tvId: number) {
  const [result, setResult] = useState<{ tvId: number; data: Result }>();

  useEffect(() => {
    const controller = new AbortController();
    async function load() {
      try {
        const response = await fetch(`/api/series-languages?id=${tvId}`, { signal: controller.signal });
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

export type EpisodeCatalog = "italian" | "original";

export function catalogOffers(offers: TrackOffer[], catalog: EpisodeCatalog, original?: string) {
  const language = catalog === "italian" ? "it" : original;
  return language ? offers.filter((offer) => offer.audios.includes(language)) : [];
}

export function SeasonLanguages({ result, season, catalog, onCatalogChange, counts, original }: {
  result: Result;
  season: number;
  catalog: EpisodeCatalog;
  onCatalogChange: (catalog: EpisodeCatalog) => void;
  counts?: Record<EpisodeCatalog, number>;
  original?: string;
}) {
  const seasonOffers = result.status === "ready" ? result.seasons[season]?.offers ?? [] : [];
  const seasonLines = offerLines(catalogOffers(seasonOffers, catalog, original), original);
  const hasCatalog = !!counts && counts.italian + counts.original > 0;
  let message: string;
  if (result.status === "loading") message = "Verifica delle lingue in corso…";
  else if (result.status === "unavailable") message = "Catalogo temporaneamente non disponibile. Qui sotto trovi tutti gli episodi della stagione.";
  else if (result.status === "not-configured") message = "Catalogo lingue non disponibile. Qui sotto trovi tutti gli episodi della stagione.";
  else if (!counts) message = "In attesa dell’elenco degli episodi.";
  else if (!hasCatalog) message = "Lingue da verificare. Qui sotto trovi tutti gli episodi della stagione.";
  else if (catalog === "original" && !original) message = "Lingua originale da verificare.";
  else if (!counts[catalog]) message = "Nessun episodio confermato per questa lingua nella stagione.";
  else message = counts[catalog] === 1 ? "1 episodio confermato" : `${counts[catalog]} episodi confermati`;

  return (
    <div className="progress-box" style={{ display: "grid", gap: 8 }}>
      <h3 style={{ margin: 0, fontSize: 16 }}>Catalogo episodi · Stagione {season}</h3>
      <div className="seg" role="group" aria-label="Lingua del catalogo" style={{ flexWrap: "wrap" }}>
        <button type="button" aria-pressed={catalog === "italian"} disabled={!hasCatalog} onClick={() => onCatalogChange("italian")}>
          Italiano{hasCatalog ? ` (${counts.italian})` : ""}
        </button>
        <button type="button" aria-pressed={catalog === "original"} disabled={!hasCatalog} onClick={() => onCatalogChange("original")}>
          Lingua originale{hasCatalog ? ` (${counts.original})` : ""}
        </button>
      </div>
      <div className="muted" role="status" style={{ fontSize: 14 }}>{message}</div>
      {hasCatalog && seasonLines.length > 0 && (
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
