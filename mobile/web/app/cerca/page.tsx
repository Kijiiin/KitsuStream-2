import type { Metadata } from "next";
import Link from "next/link";
import { LiveSearch } from "@/components/LiveSearch";
import { RecentDetails } from "@/components/RecentDetails";
import { MediaCard } from "@/components/MediaCard";
import { TmdbRating } from "@/components/TmdbRating";
import { TmdbNotice } from "@/components/TmdbNotice";
import { yearOf } from "@/lib/format";
import { searchMulti } from "@/lib/tmdb";

export const metadata: Metadata = { title: "Cerca" };

export default async function SearchPage({ searchParams }: { searchParams: Promise<{ q?: string }> }) {
  const q = ((await searchParams).q ?? "").trim().slice(0, 100);
  let res: Awaited<ReturnType<typeof searchMulti>> | null = null;
  let error: unknown = null;
  if (q) {
    try {
      res = await searchMulti(q);
    } catch (e) {
      error = e;
    }
  }

  return (
    <div className="container page" style={{ gap: 28 }}>
      <header className="mobile-search-head">
        <h1 className="page-title">Cerca</h1>
        <LiveSearch key={q} initialValue={q} />
        <nav className="mobile-search-links" aria-label="Altre ricerche">
          <Link href="/troupe" className="chip">Attori e registi</Link>
          {q && <Link href="/cerca#schede-recenti" className="chip">Ultime schede aperte</Link>}
        </nav>
      </header>
      {q && <h2 className="mobile-results-title">Risultati per «{q}»</h2>}
      {!q && <RecentDetails />}
      {error ? <TmdbNotice error={error} /> : null}
      {res && res.people.length > 0 && (
        <div className="row">
          <span className="muted" style={{ fontSize: 14 }}>Persone:</span>
          {res.people.slice(0, 6).map((p) => <Link key={p.id} href={`/troupe/${p.id}`} className="chip" style={{ height: 40, fontSize: 13 }}>{p.name}</Link>)}
        </div>
      )}
      {res && res.items.length === 0 && <div className="empty"><strong>Nessun film o serie trovato</strong><span className="muted">Controlla come hai scritto il titolo.</span></div>}
      {res && (
        <div className="grid">
          {res.items.map((i) => (
            <MediaCard key={`${i.type}-${i.id}`} item={i} sub={<>{i.type === "movie" ? "Film" : "Serie"} · {yearOf(i.date) || "—"}{i.rating ? <>{" · "}<TmdbRating value={i.rating} /></> : null}</>} />
          ))}
        </div>
      )}
    </div>
  );
}
