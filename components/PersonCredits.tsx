"use client";

import { useState } from "react";
import { yearOf } from "@/lib/format";
import type { CardItem, MediaType } from "@/lib/types";
import { MediaCard } from "./MediaCard";

export interface Credit {
  item: CardItem;
  role: string;
}

export function PersonCredits({ acting, directing, preferDirecting }: { acting: Credit[]; directing: Credit[]; preferDirecting?: boolean }) {
  const [tab, setTab] = useState<"acting" | "directing">(preferDirecting && directing.length ? "directing" : acting.length ? "acting" : "directing");
  const [kind, setKind] = useState<"all" | MediaType>("all");
  const list = (tab === "acting" ? acting : directing).filter((c) => kind === "all" || c.item.type === kind);

  return (
    <section className="section" style={{ background: "var(--surface)", borderRadius: 28, padding: 28 }}>
      <div className="toolbar">
        <div className="seg" role="tablist" aria-label="Ruolo" style={{ background: "var(--bg)" }}>
          <button role="tab" aria-selected={tab === "acting"} onClick={() => setTab("acting")}>Recitazione ({acting.length})</button>
          <button role="tab" aria-selected={tab === "directing"} onClick={() => setTab("directing")}>Regia ({directing.length})</button>
        </div>
        <div className="row" role="group" aria-label="Tipo">
          {([["all", "Tutti"], ["movie", "Film"], ["tv", "Serie TV"]] as const).map(([k, l]) => (
            <button key={k} className="pill" aria-pressed={kind === k} onClick={() => setKind(k)}>{l}</button>
          ))}
        </div>
      </div>
      {list.length === 0 ? (
        <div className="empty" style={{ background: "var(--bg)" }}><span className="muted">Nessun titolo per questo filtro.</span></div>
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
