"use client";

import Link from "next/link";
import { useState } from "react";
import type { CardItem, MediaType } from "@/lib/types";
import { ScrollableCarousel } from "./Carousel";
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

  return (
    <ScrollableCarousel
      title={title}
      resetKey={kind}
      actions={
        <>
          <div className="seg" role="group" aria-label="Tipo">
            <button type="button" aria-pressed={kind === "movie"} onClick={() => setKind("movie")}>Film</button>
            <button type="button" aria-pressed={kind === "tv"} onClick={() => setKind("tv")}>Serie TV</button>
          </div>
          <Link href={allHref[kind]} className="link-accent">Vedi tutti</Link>
        </>
      }
    >
      {data[kind].map((item) => (
        <MediaCard key={`${item.type}-${item.id}`} item={item} />
      ))}
    </ScrollableCarousel>
  );
}
