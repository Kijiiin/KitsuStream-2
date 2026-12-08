"use client";

import { useState } from "react";
import { yearOf } from "@/lib/format";
import type { CardItem, MediaType } from "@/lib/types";
import { MediaCard } from "./MediaCard";
import styles from "./PersonCredits.module.css";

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
    <section className={styles.filmography} aria-label="Filmografia">
      <div className={styles.controls}>
        <h2 className={styles.heading}>Filmografia</h2>
        <div className={`seg ${styles.roles}`} role="group" aria-label="Ruolo">
          <button type="button" aria-pressed={tab === "acting"} onClick={() => setTab("acting")}>Recitazione ({acting.length})</button>
          <button type="button" aria-pressed={tab === "directing"} onClick={() => setTab("directing")}>Regia ({directing.length})</button>
        </div>
        <label className={styles.search}>
          <span className="sr-only">Cerca nella filmografia</span>
          <input
            className="input"
            type="search"
            placeholder="Cerca nella filmografia"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
          />
        </label>
        <div className={styles.filters}>
          <div className={styles.types} role="group" aria-label="Tipo di titolo">
            {([["all", "Tutti"], ["movie", "Film"], ["tv", "Serie TV"]] as const).map(([k, label]) => (
              <button key={k} type="button" className="pill" aria-pressed={kind === k} onClick={() => setKind(k)}>{label}</button>
            ))}
          </div>
          <label className={`muted ${styles.order}`}>
            <span>Ordina per</span>
            <select className="input" value={sort} onChange={(event) => setSort(event.target.value as CreditSort)}>
              <option value="popular">Più popolari</option>
              <option value="newest">Più recenti</option>
              <option value="oldest">Meno recenti</option>
              <option value="rating">Voto più alto</option>
            </select>
          </label>
        </div>
      </div>
      {list.length === 0 ? (
        <div className="empty">
          <span className="muted" role="status">
            {words.length > 0 ? "Nessun titolo trovato con la ricerca e i filtri attivi." : "Nessun titolo per questo filtro."}
          </span>
        </div>
      ) : (
        <>
          {words.length > 0 && (
            <p className={`muted ${styles.resultCount}`} role="status">
              {list.length === 1 ? "1 titolo trovato" : `${list.length} titoli trovati`}
            </p>
          )}
          <div className={styles.grid}>
            {list.map((credit) => (
              <MediaCard
                key={`${credit.item.type}-${credit.item.id}`}
                item={credit.item}
                sub={[yearOf(credit.item.date) || "In arrivo", credit.role].filter(Boolean).join(" · ")}
              />
            ))}
          </div>
        </>
      )}
    </section>
  );
}
