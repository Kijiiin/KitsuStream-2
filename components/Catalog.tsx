import Link from "next/link";
import { GENRES } from "@/lib/genres";
import { getCatalog, type Sort } from "@/lib/tmdb";
import type { MediaType } from "@/lib/types";
import { MediaCard } from "./MediaCard";
import { TmdbNotice } from "./TmdbNotice";
import { yearOf } from "@/lib/format";
import { TmdbRating } from "./TmdbRating";

export type CatalogParams = Promise<{ ordina?: string; generi?: string; pagina?: string }>;

const SORTS: { id: Sort; label: string }[] = [
  { id: "popolari", label: "Popolari" },
  { id: "piu-votati", label: "Più votati" },
  { id: "ultime-uscite", label: "Ultime uscite" },
];

/** Catalogo di Film o Serie TV. Filtri e pagine sono link: funziona anche senza JavaScript. */
export async function Catalog({ type, searchParams }: { type: MediaType; searchParams: CatalogParams }) {
  const sp = await searchParams;
  const sort: Sort = SORTS.some((s) => s.id === sp.ordina) ? (sp.ordina as Sort) : "popolari";
  const valid = new Set(GENRES[type].map((g) => g.id));
  const genres = (sp.generi ?? "").split(",").filter((g) => valid.has(g));
  const page = Math.max(1, Math.min(500, Number(sp.pagina) || 1));

  const base = type === "movie" ? "/film" : "/serie";
  const href = (o: { ordina?: Sort; generi?: string[]; pagina?: number }) => {
    const q = new URLSearchParams();
    const s = o.ordina ?? sort;
    const g = o.generi ?? genres;
    if (s !== "popolari") q.set("ordina", s);
    if (g.length) q.set("generi", g.join(","));
    if (o.pagina && o.pagina > 1) q.set("pagina", String(o.pagina));
    const str = q.toString();
    return str ? `${base}?${str}` : base;
  };

  let result: Awaited<ReturnType<typeof getCatalog>> | null = null;
  let error: unknown = null;
  try {
    result = await getCatalog(type, sort, genres, page);
  } catch (e) {
    error = e;
  }

  const kindName = type === "movie" ? "Film" : "Serie TV";
  const sortName = { popolari: "popolari", "piu-votati": "più votati", "ultime-uscite": type === "movie" ? "al cinema e appena usciti" : "in onda ora" }[sort];
  const genreNames = genres.map((g) => GENRES[type].find((x) => x.id === g)?.name).filter(Boolean);
  const pages = result ? pageWindow(page, result.totalPages) : [];

  return (
    <div className="container page" style={{ gap: 28 }}>
      <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
        <Link href="/" className="back-link">← Home</Link>
        <h1 className="page-title">{kindName} {sortName}</h1>
        <p className="muted" style={{ margin: 0, fontSize: 15 }}>
          {result ? `Pagina ${page} di ${result.totalPages}` : ""}
          {genreNames.length ? ` · ${genreNames.join(", ")}` : " · tutti i generi"}
        </p>
      </div>

      <div className="toolbar">
        <div className="seg" aria-label="Tipo">
          <Link href={type === "movie" ? "/film" : "/serie"} aria-current="page">{kindName}</Link>
          <Link href={type === "movie" ? "/serie" : "/film"}>{type === "movie" ? "Serie TV" : "Film"}</Link>
        </div>
        <div className="row" aria-label="Ordina">
          {SORTS.map((s) => (
            <Link key={s.id} href={href({ ordina: s.id, pagina: 1 })} className="pill" aria-current={s.id === sort ? "page" : undefined}>{s.label}</Link>
          ))}
        </div>
      </div>

      <div className="row" aria-label="Generi" style={{ gap: 8 }}>
        {GENRES[type].map((g) => {
          const on = genres.includes(g.id);
          return (
            <Link key={g.id} href={href({ generi: on ? genres.filter((x) => x !== g.id) : [...genres, g.id], pagina: 1 })} className="chip" aria-pressed={on} style={{ height: 40, fontSize: 13 }}>
              {g.name}
            </Link>
          );
        })}
        {genres.length > 0 && <Link href={href({ generi: [], pagina: 1 })} style={{ color: "var(--accent-soft)", fontWeight: 600, fontSize: 13, textDecoration: "underline" }}>Azzera filtri</Link>}
      </div>

      {error ? <TmdbNotice error={error} /> : null}
      {result && result.items.length === 0 && (
        <div className="empty">
          <strong>Nessun titolo con questi filtri</strong>
          <Link href={href({ generi: [], pagina: 1 })} className="btn btn-primary btn-sm">Azzera filtri</Link>
        </div>
      )}
      {result && (
        <div className="grid">
          {result.items.map((i) => (
            <MediaCard key={i.id} item={i} sub={<>{yearOf(i.date) || "—"}{i.rating ? <>{" · "}<TmdbRating value={i.rating} /></> : null}</>} />
          ))}
        </div>
      )}

      {result && result.totalPages > 1 && (
        <nav className="pagination" aria-label="Pagine">
          {page > 1 ? <Link href={href({ pagina: page - 1 })}>← Precedente</Link> : <span className="off">← Precedente</span>}
          {pages.map((p, i) =>
            p === null ? <span key={`gap${i}`} aria-hidden="true">…</span> : (
              <Link key={p} href={href({ pagina: p })} aria-current={p === page ? "page" : undefined}>{p}</Link>
            ),
          )}
          {page < result.totalPages ? <Link href={href({ pagina: page + 1 })}>Successiva →</Link> : <span className="off">Successiva →</span>}
        </nav>
      )}
    </div>
  );
}

function pageWindow(cur: number, total: number): (number | null)[] {
  const set = new Set([1, total, cur - 1, cur, cur + 1].filter((p) => p >= 1 && p <= total));
  const sorted = [...set].sort((a, b) => a - b);
  const out: (number | null)[] = [];
  sorted.forEach((p, i) => {
    if (i && p - sorted[i - 1] > 1) out.push(null);
    out.push(p);
  });
  return out;
}
