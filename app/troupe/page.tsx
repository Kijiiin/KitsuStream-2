import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { initials } from "@/components/DetailParts";
import { SearchIcon } from "@/components/Icons";
import { TmdbNotice } from "@/components/TmdbNotice";
import { img } from "@/lib/format";
import { getPeople, type Person } from "@/lib/tmdb";

export const metadata: Metadata = { title: "Troupe" };

const DEPT: Record<string, string> = { Acting: "Recitazione", Directing: "Regia", Writing: "Sceneggiatura", Production: "Produzione", Sound: "Musica", Camera: "Fotografia" };

export default async function TroupePage({ searchParams }: { searchParams: Promise<{ q?: string }> }) {
  const q = ((await searchParams).q ?? "").trim().slice(0, 100);
  let people: Person[] = [];
  let error: unknown = null;
  try {
    people = await getPeople(q || undefined);
  } catch (e) {
    error = e;
  }

  return (
    <div className="container page" style={{ gap: 28 }}>
      <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
        <h1 className="page-title">Troupe</h1>
        <form action="/troupe" className="search" role="search" style={{ height: 56, maxWidth: 620, flex: "none" }}>
          <SearchIcon size={20} />
          <label htmlFor="tq" className="sr-only">Cerca un attore o un regista</label>
          <input id="tq" name="q" type="search" defaultValue={q} placeholder="Cerca un attore o un regista…" style={{ fontSize: 16 }} />
        </form>
        <span className="muted" style={{ fontSize: 13, fontWeight: 600, letterSpacing: "0.08em" }}>{q ? `RISULTATI PER «${q.toUpperCase()}»` : "PERSONE DEL MOMENTO"}</span>
      </div>

      {error ? <TmdbNotice error={error} /> : null}
      {!error && people.length === 0 && <div className="empty"><strong>Nessuna persona trovata</strong><span className="muted">Prova con un altro nome.</span></div>}

      <div className="grid" style={{ gridTemplateColumns: "repeat(auto-fill, minmax(150px, 1fr))" }}>
        {people.map((p) => (
          <Link key={p.id} href={`/troupe/${p.id}`} className="person-card" style={{ flex: "none" }}>
            <span className="face" style={{ width: 110, height: 110 }}>
              {p.profile_path ? <Image src={img(p.profile_path, "w185")!} alt="" fill sizes="110px" /> : initials(p.name)}
            </span>
            <span style={{ fontWeight: 600, fontSize: 15 }}>{p.name}</span>
            {p.known_for_department && <span className="muted" style={{ fontSize: 12 }}>{DEPT[p.known_for_department] ?? p.known_for_department}</span>}
          </Link>
        ))}
      </div>
    </div>
  );
}
