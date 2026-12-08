"use client";

import { useState } from "react";
import { yearOf } from "@/lib/format";
import type { CardItem, MediaType } from "@/lib/types";
import { MediaCard } from "./MediaCard";

export interface Credit {
  item: CardItem;
  role: string;
  popularity: number | null;
}

type CreditSort = "popular" | "newest" | "oldest" | "rating";

function normalizeTitle(value: string) {
  return value.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
}

function compareDates(a: Credit, b: Credit, oldest = false) {
  const first = a.item.date;
  const second = b.item.date;
  if (!first) return second ? 1 : 0;
  if (!second) return -1;
  return oldest ? first.localeCompare(second) : second.localeCompare(first);
}

const CREDIT_SORTERS: Record<CreditSort, (a: Credit, b: Credit) => number> = {
  popular: (a, b) => (b.popularity ?? -1) - (a.popularity ?? -1) || compareDates(a, b),
  newest: (a, b) => compareDates(a, b),
  oldest: (a, b) => compareDates(a, b, true),
  rating: (a, b) => (b.item.rating ?? 0) - (a.item.rating ?? 0) || compareDates(a, b),
};

export function PersonCredits({ acting, directing, preferDirecting }: { acting: Credit[]; directing: Credit[]; preferDirecting?: boolean }) {
  const [tab, setTab] = useState<"acting" | "directing">(preferDirecting && directing.length ? "directing" : acting.length ? "acting" : "directing");
  const [kind, setKind] = useState<"all" | MediaType>("all");
  const [sort, setSort] = useState<CreditSort>("popular");
  const [query, setQuery] = useState("");
  const words = normalizeTitle(query).match(/[\p{L}\p{N}]+/gu) ?? [];
  const list = (tab === "acting" ? acting : directing)
    .filter((credit) => kind === "all" || credit.item.type === kind)
    .filter((credit) => {
      if (!words.length) return true;
      const title = normalizeTitle(credit.item.title);
      return words.every((word) => title.includes(word));
    })
    .sort(CREDIT_SORTERS[sort]);

  return (
    <section className="section" style={{ background: "var(--surface)", borderRadius: 28, padding: 28 }}>
      <div className="toolbar">
        <div className="seg" role="tablist" aria-label="Ruolo" style={{ background: "var(--bg)" }}>
          <button role="tab" aria-selected={tab === "acting"} onClick={() => setTab("acting")}>Recitazione ({acting.length})</button>
          <button role="tab" aria-selected={tab === "directing"} onClick={() => setTab("directing")}>Regia ({directing.length})</button>
        </div>
        <div className="row">
          <div className="row" role="group" aria-label="Tipo">
            {([["all", "Tutti"], ["movie", "Film"], ["tv", "Serie TV"]] as const).map(([k, l]) => (
              <button key={k} type="button" className="pill" aria-pressed={kind === k} onClick={() => setKind(k)}>{l}</button>
            ))}
          </div>
          <label className="row muted" style={{ fontSize: 13 }}>
            Ordina per
            <select className="input" value={sort} onChange={(event) => setSort(event.target.value as CreditSort)}>
              <option value="popular">Più popolari</option>
              <option value="newest">Uscita: dal più recente</option>
              <option value="oldest">Uscita: dal meno recente</option>
              <option value="rating">Voto: dal più alto</option>
            </select>
          </label>
        </div>
      </div>
      <div style={{ display: "grid", gap: 8, maxWidth: 480 }}>
        <label style={{ display: "grid", gap: 6, fontSize: 14 }}>
          Cerca nella filmografia
          <input
            className="input"
            type="search"
            placeholder="Titolo di un film o di una serie"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
          />
        </label>
        {words.length > 0 && list.length > 0 && (
          <span className="muted" role="status" style={{ fontSize: 13 }}>
            {list.length === 1 ? "1 titolo trovato" : `${list.length} titoli trovati`}
          </span>
        )}
      </div>
      {list.length === 0 ? (
        <div className="empty" style={{ background: "var(--bg)" }}>
          <span className="muted" role="status">
            {words.length > 0 ? "Nessun titolo trovato con la ricerca e i filtri attivi." : "Nessun titolo per questo filtro."}
          </span>
        </div>
      ) : (
        <div className="grid" style={{ gridTemplateColumns: "repeat(auto-fill, minmax(150px, 1fr))" }}>
          {list.map((c) => (
            <MediaCard key={`${c.item.type}-${c.item.id}`} item={c.item} sub={[yearOf(c.item.date) || "In arrivo", c.role].filter(Boolean).join(" · ")} />
          ))}
        </div>
      )}
    </section>
  );
}

