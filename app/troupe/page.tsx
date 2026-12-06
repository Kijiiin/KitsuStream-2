import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { initials } from "@/components/DetailParts";
import { TmdbNotice } from "@/components/TmdbNotice";
import { TroupeSearch } from "@/components/TroupeSearch";
import { img } from "@/lib/format";
import { getCatalog, getPeople, tmdb, type Person } from "@/lib/tmdb";

export const metadata: Metadata = { title: "Troupe" };

const DEPARTMENTS: Record<string, string> = {
  Acting: "Recitazione", Directing: "Regia", Writing: "Sceneggiatura",
  Production: "Produzione", Sound: "Musica", Camera: "Fotografia",
};

async function getFeaturedDirectors() {
  const { items } = await getCatalog("movie", "popolari", [], 1);
  const credits = await Promise.allSettled(items.slice(0, 10).map(({ id }) =>
    tmdb<{ crew: Person[] }>(`/movie/${id}/credits`, {}, 21600),
  ));

  const directors = new Map<number, Person>();
  for (const result of credits) {
    if (result.status !== "fulfilled") continue;
    for (const person of result.value.crew) {
      if (person.job === "Director" && !directors.has(person.id)) {
        directors.set(person.id, { ...person, known_for_department: "Directing" });
      }
    }
  }
  return [...directors.values()];
}

function PeopleSection({ title, people }: { title: string; people: Person[] }) {
  return (
    <section className="section">
      <div className="section-head"><h2>{title}</h2></div>
      {people.length === 0 ? (
        <p className="muted" style={{ margin: 0 }}>Nessun profilo disponibile al momento.</p>
      ) : (
        <div className="grid" style={{ gridTemplateColumns: "repeat(auto-fill, minmax(140px, 1fr))" }}>
          {people.map((person) => {
            const department = person.known_for_department;
            return (
              <Link key={person.id} href={`/troupe/${person.id}`} className="person-card">
                <span className="face" style={{ width: 96, height: 96 }}>
                  {person.profile_path ? <Image src={img(person.profile_path, "w185")!} alt="" fill sizes="96px" /> : initials(person.name)}
                </span>
                <span style={{ fontWeight: 600, fontSize: 15 }}>{person.name}</span>
                {department && <span className="muted" style={{ fontSize: 12 }}>{DEPARTMENTS[department] ?? department}</span>}
              </Link>
            );
          })}
        </div>
      )}
    </section>
  );
}

export default async function TroupePage({ searchParams }: { searchParams: Promise<{ q?: string | string[] }> }) {
  const { q: value } = await searchParams;
  const query = typeof value === "string" ? value.trim().slice(0, 100) : "";
  let people: Person[] = [];
  let featuredDirectors: Person[] = [];
  let error: unknown = null;

  try {
    [people, featuredDirectors] = await Promise.all([
      getPeople(query || undefined),
      query ? Promise.resolve([]) : getFeaturedDirectors().catch(() => []),
    ]);
  } catch (reason) {
    error = reason;
  }

  const actors = people.filter((person) => person.known_for_department === "Acting");
  const directors = new Map(featuredDirectors.map((person) => [person.id, person]));
  for (const person of people) {
    if (person.known_for_department === "Directing" && !directors.has(person.id)) directors.set(person.id, person);
  }
  const others = query ? people.filter((person) => !actors.includes(person) && !directors.has(person.id)) : [];

  return (
    <div className="container page" style={{ gap: 28 }}>
      <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
        <h1 className="page-title">Troupe</h1>
        <TroupeSearch key={query} initialQuery={query} />
        {query && <p className="muted" style={{ margin: 0 }}>Risultati per «{query}»</p>}
      </div>

      {error ? <TmdbNotice error={error} /> : null}
      {!error && query && !people.length && (
        <div className="empty">
          <strong>Nessuna persona trovata</strong><span className="muted">Prova con un altro nome.</span>
        </div>
      )}
      {!error && (!query || actors.length > 0) && <PeopleSection title="Attori" people={actors} />}
      {!error && (!query || directors.size > 0) && <PeopleSection title="Registi" people={[...directors.values()]} />}
      {!error && others.length > 0 && <PeopleSection title="Altri professionisti" people={others} />}
    </div>
  );
}
