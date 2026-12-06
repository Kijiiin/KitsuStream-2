import Link from "next/link";
import { ScrollableCarousel } from "@/components/Carousel";
import { HeroCarousel } from "@/components/HeroCarousel";
import { ContinueWatching } from "@/components/NewEpisodes";
import { UpcomingEpisodes } from "@/components/UpcomingEpisodes";
import { Rail } from "@/components/Rail";
import { TmdbNotice } from "@/components/TmdbNotice";
import { GENRES } from "@/lib/genres";
import { getCatalog, getTrending } from "@/lib/tmdb";

export const revalidate = 3600;
const TRENDING_LIMIT = 10;

async function load() {
  const [trendingMovies, trendingTv, popMovie, popTv, topMovie, topTv] = await Promise.all([
    getTrending("movie").catch(() => []),
    getTrending("tv").catch(() => []),
    getCatalog("movie", "popolari", [], 1),
    getCatalog("tv", "popolari", [], 1),
    getCatalog("movie", "piu-votati", [], 1),
    getCatalog("tv", "piu-votati", [], 1),
  ]);
  const trending = { movie: trendingMovies.slice(0, TRENDING_LIMIT), tv: trendingTv.slice(0, TRENDING_LIMIT) };
  return { trending, popMovie, popTv, topMovie, topTv };
}

export default async function Home() {
  let data: Awaited<ReturnType<typeof load>>;
  try {
    data = await load();
  } catch (e) {
    return (
      <div className="container page">
        <TmdbNotice error={e} />
      </div>
    );
  }
  const { trending, popMovie, popTv, topMovie, topTv } = data;

  return (
    <div className="container page" style={{ gap: 44, paddingTop: 8 }}>
      <HeroCarousel trending={trending} />

      <ContinueWatching />

      <UpcomingEpisodes />

      <ScrollableCarousel title="Generi" navigation trackStyle={{ gap: 10, padding: 0 }}>
        {GENRES.movie.map((g) => (
          <Link key={g.id} href={`/film?generi=${g.id}`} className="chip" style={{ flex: "0 0 auto" }}>{g.name}</Link>
        ))}
      </ScrollableCarousel>

      <Rail
        title="Popolari ora"
        data={{ movie: popMovie.items, tv: popTv.items }}
        allHref={{ movie: "/film", tv: "/serie" }}
      />
      <Rail
        title="Più votati"
        data={{ movie: topMovie.items, tv: topTv.items }}
        allHref={{ movie: "/film?ordina=piu-votati", tv: "/serie?ordina=piu-votati" }}
      />
    </div>
  );
}
