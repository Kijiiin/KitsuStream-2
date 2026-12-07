import type { Metadata } from "next";
import Link from "next/link";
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
      <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
        <h1 className="page-title">{q ? `Risultati per «${q}»` : "Cerca"}</h1>
        {q ? (
          <Link href="/cerca#schede-recenti" className="btn btn-outline btn-sm" style={{ alignSelf: "flex-start" }}>Ultime schede aperte</Link>
        ) : (
          <p className="muted" style={{ margin: 0 }}>Scrivi un titolo nella barra in alto.</p>
        )}
      </div>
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
