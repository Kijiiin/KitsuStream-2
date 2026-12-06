"use client";

import Link from "next/link";
import { useRef, useState } from "react";
import type { CardItem, MediaType } from "@/lib/types";
import { ChevronLeft, ChevronRight } from "./Icons";
import { MediaCard } from "./MediaCard";

/** Carosello orizzontale con selettore Film / Serie TV e "Vedi tutti". */
export function Rail({
  title,
  data,
  allHref,
}: {
  title: string;
  data: Record<MediaType, CardItem[]>;
  allHref: Record<MediaType, string>;
}) {
  const [kind, setKind] = useState<MediaType>("movie");
  const ref = useRef<HTMLDivElement>(null);

  const scroll = (dir: 1 | -1) => {
    const el = ref.current;
    if (el) el.scrollBy({ left: dir * el.clientWidth * 0.8 });
  };
  const pick = (k: MediaType) => {
    setKind(k);
    if (ref.current) ref.current.scrollLeft = 0;
  };

  return (
    <section className="section">
      <div className="section-head">
        <h2>{title}</h2>
        <div className="row">
          <div className="seg" role="group" aria-label="Tipo">
            <button aria-pressed={kind === "movie"} onClick={() => pick("movie")}>Film</button>
            <button aria-pressed={kind === "tv"} onClick={() => pick("tv")}>Serie TV</button>
          </div>
          <button className="icon-btn" aria-label="Scorri indietro" onClick={() => scroll(-1)}><ChevronLeft /></button>
          <button className="icon-btn" aria-label="Scorri avanti" onClick={() => scroll(1)}><ChevronRight /></button>
          <Link href={allHref[kind]} className="link-accent">Vedi tutti</Link>
        </div>
      </div>
      <div className="rail" ref={ref}>
        {data[kind].map((item) => (
          <MediaCard key={`${item.type}-${item.id}`} item={item} />
        ))}
      </div>
    </section>
  );
}
