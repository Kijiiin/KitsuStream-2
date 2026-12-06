"use client";

import Image from "next/image";
import Link from "next/link";
import { formatRating, hrefFor, toListItem, yearOf } from "@/lib/format";
import type { CardItem } from "@/lib/types";
import { SaveHeart } from "./SaveHeart";

export function Poster({ src, title, sizes = "176px", priority }: { src: string | null | undefined; title: string; sizes?: string; priority?: boolean }) {
  return src ? (
    <Image src={src} alt="" fill sizes={sizes} priority={priority} style={{ objectFit: "cover" }} />
  ) : (
    <span className="poster-fallback">{title}</span>
  );
}

export function MediaCard({ item, sub }: { item: CardItem; sub?: string }) {
  return (
    <div className="card">
      <Link href={hrefFor(item.type, item.id)} className="poster" aria-label={item.title}>
        <Poster src={item.poster} title={item.title} />
        {item.rating ? <span className="score">★ {formatRating(item.rating)}</span> : null}
      </Link>
      <div className="card-foot">
        <div style={{ minWidth: 0 }}>
          <div className="card-title" title={item.title}>{item.title}</div>
          <div className="card-sub">{sub ?? (yearOf(item.date) || "—")}</div>
        </div>
        <SaveHeart item={toListItem(item)} />
      </div>
    </div>
  );
}
