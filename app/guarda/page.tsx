import Link from "next/link";
import { createWatchUrl, type WatchTarget } from "@/lib/video-provider";

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };

function asPositiveInteger(value: string | string[] | undefined) {
  const number = Number(Array.isArray(value) ? value[0] : value);
  return Number.isInteger(number) && number > 0 ? number : null;
}

function targetFromParams(params: Awaited<Props["searchParams"]>): WatchTarget | null {
  const kind = Array.isArray(params.kind) ? params.kind[0] : params.kind;
  const tmdbId = asPositiveInteger(params.tmdbId);
  if (!tmdbId) return null;
  if (kind === "movie") return { kind, tmdbId };
  if (kind !== "tv") return null;
  const season = asPositiveInteger(params.season);
  const episode = asPositiveInteger(params.episode);
  return season && episode ? { kind, tmdbId, season, episode } : null;
}

export default async function WatchPage({ searchParams }: Props) {
  const target = targetFromParams(await searchParams);
  if (!target) return <main className="container page"><h1>Contenuto non valido</h1></main>;

  try {
    const src = createWatchUrl(target);
    return (
      <main className="container page">
        <div className="row" style={{ justifyContent: "space-between", gap: 16 }}>
          <div>
            <Link className="back-link" href={target.kind === "movie" ? `/film/${target.tmdbId}` : `/serie/${target.tmdbId}`}>← Torna al dettaglio</Link>
            <h1 style={{ marginTop: 10 }}>Guarda</h1>
          </div>
          <a className="btn btn-outline" href={src} target="_blank" rel="noreferrer">Apri in una nuova scheda</a>
        </div>
        <div className="embed-player">
          <iframe
            src={src}
            title="Player video"
            allow="autoplay; fullscreen; picture-in-picture"
            allowFullScreen
            referrerPolicy="strict-origin-when-cross-origin"
          />
        </div>
      </main>
    );
  } catch (error) {
    return (
      <main className="container page">
        <h1>Player non disponibile</h1>
        <p className="muted">{error instanceof Error ? error.message : "La sorgente non è configurata."}</p>
        <Link className="btn btn-outline" href={target.kind === "movie" ? `/film/${target.tmdbId}` : `/serie/${target.tmdbId}`}>Indietro</Link>
      </main>
    );
  }
}
