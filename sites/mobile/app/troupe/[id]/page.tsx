import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { notFound } from "next/navigation";
import { TmdbNotice } from "@/components/TmdbNotice";
import { initials } from "@/components/DetailParts";
import { PersonCredits, type Credit } from "@/components/PersonCredits";
import { formatDate, img } from "@/lib/format";
import { getPerson, toCard } from "@/lib/tmdb";

type Props = { params: Promise<{ id: string }> };

async function load(id: string) {
  const n = Number(id);
  return Number.isInteger(n) && n > 0 ? getPerson(n) : null;
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const p = await load((await params).id).catch(() => null);
  return { title: p?.name ?? "Troupe" };
}

export default async function PersonPage({ params }: Props) {
  let p: Awaited<ReturnType<typeof load>>;
  try {
    p = await load((await params).id);
  } catch (e) {
    return <div className="container page"><TmdbNotice error={e} /></div>;
  }
  if (!p) notFound();

  const dedupe = (arr: Credit[]) => {
    const seen = new Map<string, Credit>();
    for (const c of arr) {
      const k = `${c.item.type}-${c.item.id}`;
      const prev = seen.get(k);
      if (prev) {
        prev.role = [prev.role, c.role].filter(Boolean).join(", ");
        if (c.popularity !== null && (prev.popularity === null || c.popularity > prev.popularity)) {
          prev.popularity = c.popularity;
        }
      } else {
        seen.set(k, c);
      }
    }
    return [...seen.values()];
  };

  const acting = dedupe(p.combined_credits.cast.filter((c) => c.media_type === "movie" || c.media_type === "tv").map((c) => ({ item: toCard(c), role: c.character ?? "", popularity: c.popularity ?? null })));
  const directing = dedupe(
    p.combined_credits.crew
      .filter((c) => (c.media_type === "movie" || c.media_type === "tv") && (c.job === "Director" || c.job === "Creator"))
      .map((c) => ({ item: toCard(c), role: c.job === "Creator" ? "Ideazione" : "Regia", popularity: c.popularity ?? null })),
  );

  const life = [p.birthday && `nato/a il ${formatDate(p.birthday)}`, p.place_of_birth, p.deathday && `morto/a il ${formatDate(p.deathday)}`].filter(Boolean).join(" · ");

  return (
    <div className="container page" style={{ gap: 28 }}>
      <Link href="/troupe" className="back-link">← Troupe</Link>
      <section className="row" style={{ gap: 28, alignItems: "flex-start", flexWrap: "wrap" }}>
        <span className="face" style={{ width: 160, height: 160, fontSize: 44 }}>
          {p.profile_path ? <Image src={img(p.profile_path, "w342")!} alt="" fill sizes="160px" priority /> : initials(p.name)}
        </span>
        <div style={{ flex: "1 1 420px", minWidth: 0, display: "flex", flexDirection: "column", gap: 10 }}>
          <h1 className="page-title">{p.name}</h1>
          {life && <span className="muted" style={{ fontSize: 14 }}>{life}</span>}
          {p.biography && <p style={{ margin: 0, maxWidth: 820, lineHeight: 1.6, color: "var(--soft)", whiteSpace: "pre-line" }}>{p.biography.length > 900 ? p.biography.slice(0, 900) + "…" : p.biography}</p>}
        </div>
      </section>
      <PersonCredits acting={acting} directing={directing} preferDirecting={p.known_for_department === "Directing"} />
    </div>
  );
}
