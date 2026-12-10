import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { TmdbNotice } from "@/components/TmdbNotice";
import { TmdbRating } from "@/components/TmdbRating";
import { DetailActions } from "@/components/DetailActions";
import { Backdrop, CastRail, DetailPoster, Providers, SimilarRail } from "@/components/DetailParts";
import { SeriesDownloads, SeriesDownloadSummary } from "@/components/LocalDownloads";
import { Episodes, ProgressBox, SeriesTracker } from "@/components/SeriesTracker";
import { realSeasons } from "@/lib/episodes";
import { img, toListItem, yearOf } from "@/lib/format";
import { getSeason, getTv, pickTrailer, toCard } from "@/lib/tmdb";

type Props = { params: Promise<{ id: string }> };

const STATUS: Record<string, string> = {
  "Returning Series": "In corso",
  Ended: "Conclusa",
  Canceled: "Cancellata",
  "In Production": "In produzione",
  Planned: "Annunciata",
};

async function load(id: string) {
  const n = Number(id);
  if (!Number.isInteger(n) || n <= 0) return null;
  return getTv(n);
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const t = await load((await params).id).catch(() => null);
  return t ? { title: t.name, description: t.overview?.slice(0, 160) } : { title: "Serie TV" };
}

export default async function TvPage({ params }: Props) {
  let t: Awaited<ReturnType<typeof load>>;
  try {
    t = await load((await params).id);
  } catch (e) {
    return <div className="container page"><TmdbNotice error={e} /></div>;
  }
  if (!t) notFound();

  const card = toCard({ ...t, genre_ids: t.genres.map((g) => g.id) }, "tv");
  const seasons = realSeasons(t.seasons);
  const firstSeason = seasons[0]?.season_number;
  const initial = firstSeason != null ? await getSeason(t.id, firstSeason).catch(() => null) : null;
  const trailer = pickTrailer(t.videos.results);
  const aired = t.last_episode_to_air ? { season: t.last_episode_to_air.season_number, episode: t.last_episode_to_air.episode_number } : null;
  const years = `${yearOf(t.first_air_date)}${t.status === "Ended" || t.status === "Canceled" ? "" : " –"}`;

  return (
    <SeriesDownloads tmdbId={t.id} title={t.name}>
    <SeriesTracker tvId={t.id} title={t.name} poster={img(t.poster_path, "w185")} seasons={t.seasons} airedUntil={aired}>
      <section className="detail-hero">
        <Backdrop path={t.backdrop_path} />
        <div className="container detail-inner">
          <DetailPoster path={t.poster_path} title={t.name} />
          <div className="detail-text">
            <div className="muted" style={{ fontSize: 14 }}>
              <Link href="/serie">Serie TV</Link>{t.genres[0] ? ` › ${t.genres[0].name}` : ""}
            </div>
            <h1>{t.name}</h1>
            <div className="meta">
              {t.first_air_date && <span>{years}</span>}
              <span>{t.number_of_seasons} {t.number_of_seasons === 1 ? "stagione" : "stagioni"} · {t.number_of_episodes} episodi</span>
              {t.genres.length > 0 && <span>{t.genres.slice(0, 3).map((g) => g.name).join(" · ")}</span>}
              <TmdbRating value={t.vote_average} className="meta-hot" showSource />
              {STATUS[t.status] && <span className="meta-ok">{STATUS[t.status]}</span>}
            </div>
            {t.tagline && <p className="tagline">{t.tagline}</p>}
            {t.overview && <p className="overview">{t.overview}</p>}
            {t.created_by.length > 0 && (
              <div className="credits-line">
                <span>Ideata da {t.created_by.map((c, i) => <span key={c.id}>{i ? ", " : " "}<Link href={`/troupe/${c.id}`}><strong>{c.name}</strong></Link></span>)}</span>
              </div>
            )}
            <ProgressBox />
            <SeriesDownloadSummary />
            <DetailActions item={toListItem(card)} trailerKey={trailer?.key} trailerTitle={`${t.name} · ${trailer?.name ?? "Trailer"}`} />
          </div>
        </div>
      </section>

      <div className="container page" style={{ paddingTop: 40 }}>
        {seasons.length > 0 && <Episodes tvId={t.id} initial={initial} />}
        <Providers data={t["watch/providers"]?.results?.IT} />
        <CastRail cast={t.credits.cast} />
        <SimilarRail title="Serie simili" items={t.similar.results} type="tv" />
      </div>
    </SeriesTracker>
    </SeriesDownloads>
  );
}
