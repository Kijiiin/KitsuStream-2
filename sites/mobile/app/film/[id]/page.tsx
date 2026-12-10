import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { notFound } from "next/navigation";
import { TmdbNotice } from "@/components/TmdbNotice";
import { TmdbRating } from "@/components/TmdbRating";
import { DetailActions } from "@/components/DetailActions";
import { MovieDownloadStatus } from "@/components/LocalDownloads";
import { MovieProgress } from "@/components/MovieProgress";
import { Backdrop, CastRail, DetailPoster, Providers, SimilarRail } from "@/components/DetailParts";
import { formatDate, formatRuntime, img, toListItem, yearOf } from "@/lib/format";
import { getCollection, getMovie, pickTrailer, toCard } from "@/lib/tmdb";

type Props = { params: Promise<{ id: string }> };

async function load(id: string) {
  const n = Number(id);
  if (!Number.isInteger(n) || n <= 0) return null;
  return getMovie(n);
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const m = await load((await params).id).catch(() => null);
  return m ? { title: m.title, description: m.overview?.slice(0, 160) } : { title: "Film" };
}

export default async function MoviePage({ params }: Props) {
  let m: Awaited<ReturnType<typeof load>>;
  try {
    m = await load((await params).id);
  } catch (e) {
    return <div className="container page"><TmdbNotice error={e} /></div>;
  }
  if (!m) notFound();

  const card = toCard({ ...m, genre_ids: m.genres.map((g) => g.id) }, "movie");
  const directors = m.credits.crew.filter((c) => c.job === "Director");
  const writers = m.credits.crew.filter((c) => c.job === "Screenplay" || c.job === "Writer").slice(0, 3);
  const trailer = pickTrailer(m.videos.results);
  const collection = m.belongs_to_collection ? await getCollection(m.belongs_to_collection.id).catch(() => null) : null;

  return (
    <>
      <section className="detail-hero">
        <Backdrop path={m.backdrop_path} />
        <div className="container detail-inner">
          <DetailPoster path={m.poster_path} title={m.title} />
          <div className="detail-text">
            <div className="muted" style={{ fontSize: 14 }}>
              <Link href="/film">Film</Link>{m.genres[0] ? ` › ${m.genres[0].name}` : ""}
            </div>
            <h1>{m.title}</h1>
            {m.original_title !== m.title && <div className="muted" style={{ marginTop: -8 }}>{m.original_title}</div>}
            <div className="meta">
              {m.release_date && <span>{formatDate(m.release_date)}</span>}
              {m.runtime ? <span>{formatRuntime(m.runtime)}</span> : null}
              {m.genres.length > 0 && <span>{m.genres.slice(0, 3).map((g) => g.name).join(" · ")}</span>}
              <TmdbRating value={m.vote_average} className="meta-hot" showSource />
            </div>
            {m.tagline && <p className="tagline">{m.tagline}</p>}
            {m.overview && <p className="overview">{m.overview}</p>}
            <div className="credits-line">
              {directors.length > 0 && (
                <span>Regia {directors.map((d, i) => <span key={d.id}>{i ? ", " : " "}<Link href={`/troupe/${d.id}`}><strong>{d.name}</strong></Link></span>)}</span>
              )}
              {writers.length > 0 && <span>Sceneggiatura <strong>{writers.map((w) => w.name).join(", ")}</strong></span>}
            </div>
            <MovieDownloadStatus tmdbId={m.id} title={m.title} />
            <MovieProgress id={m.id} title={m.title} poster={img(m.poster_path, "w185")}>
              <DetailActions item={toListItem(card)} trailerKey={trailer?.key} trailerTitle={`${m.title} · ${trailer?.name ?? "Trailer"}`} />
            </MovieProgress>
          </div>
        </div>
      </section>

      <div className="container page" style={{ paddingTop: 40 }}>
        <Providers data={m["watch/providers"]?.results?.IT} />
        <CastRail cast={m.credits.cast} />

        {collection && collection.parts.length > 1 && (
          <section className="section" style={{ gap: 16 }}>
            <h2 style={{ fontSize: 24, fontWeight: 600 }}>{collection.name}</h2>
            <div className="row" style={{ gap: 16, alignItems: "stretch" }}>
              {[...collection.parts].sort((a, b) => (a.release_date || "9999").localeCompare(b.release_date || "9999")).map((p) => (
                <Link key={p.id} href={`/film/${p.id}`} className={`mini${p.id === m.id ? " is-current" : ""}`} aria-current={p.id === m.id ? "page" : undefined}>
                  <span className="thumb">{p.poster_path && <Image src={img(p.poster_path, "w185")!} alt="" fill sizes="64px" />}</span>
                  <span style={{ display: "flex", flexDirection: "column", gap: 4 }}>
                    <span style={{ fontWeight: 600 }}>{p.title}</span>
                    <span className="muted" style={{ fontSize: 13 }}>{yearOf(p.release_date) || "In arrivo"}{p.vote_average ? <>{" · "}<TmdbRating value={p.vote_average} /></> : null}</span>
                  </span>
                </Link>
              ))}
            </div>
          </section>
        )}

        <SimilarRail title="Film simili" items={m.similar.results} type="movie" />
      </div>
    </>
  );
}
