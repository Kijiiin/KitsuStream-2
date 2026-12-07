"use client";

import Image from "next/image";
import Link from "next/link";
import { useRef, useState } from "react";
import { hrefFor, toListItem, yearOf } from "@/lib/format";
import { genreName } from "@/lib/genres";
import type { CardItem, MediaType } from "@/lib/types";
import { ChevronLeft, ChevronRight } from "./Icons";
import { SaveHeart } from "./SaveHeart";
import { TmdbRating } from "./TmdbRating";

export function MobileFeature({ trending }: { trending: Record<MediaType, CardItem[]> }) {
  const [choice, setChoice] = useState<MediaType>(trending.movie.length ? "movie" : "tv");
  const [active, setActive] = useState(0);
  const [unavailableImages, setUnavailableImages] = useState<Set<string>>(() => new Set());
  const track = useRef<HTMLDivElement>(null);
  const slides = trending[choice];

  function select(kind: MediaType) {
    if (choice === kind || !trending[kind].length) return;
    track.current?.scrollTo({ left: 0, behavior: "instant" });
    setChoice(kind);
    setActive(0);
  }

  function go(index: number) {
    const current = track.current;
    if (!current) return;
    const target = Math.min(slides.length - 1, Math.max(0, index));
    current.scrollTo({
      left: current.clientWidth * target,
      behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth",
    });
  }

  if (!slides.length) return null;

  return (
    <section className="mobile-feature" aria-label="In tendenza" aria-roledescription="carosello">
      <div className="feature-top">
        <h1>In tendenza</h1>
        <div className="feature-tabs" role="group" aria-label="Tendenze per tipo">
          {(["movie", "tv"] as const).map((kind) =>
            <button type="button" key={kind} aria-pressed={kind === choice}
              disabled={!trending[kind].length} onClick={() => select(kind)}>
              {kind === "movie" ? "Film" : "Serie TV"}
            </button>
          )}
        </div>
      </div>
      <div className="feature-track" ref={track} onScroll={(event) => {
        const element = event.currentTarget;
        if (element.clientWidth) setActive(Math.min(slides.length - 1, Math.round(element.scrollLeft / element.clientWidth)));
      }}>
        {slides.map((slide, index) => {
          const backdrop = slide.backdrop && !unavailableImages.has(slide.backdrop) ? slide.backdrop : null;
          const poster = slide.poster && !unavailableImages.has(slide.poster) ? slide.poster : null;
          const image = backdrop || poster;
          const genres = slide.genreIds?.map((id) => genreName(slide.type, id)).filter(Boolean).slice(0, 2);
          const titleHref = hrefFor(slide.type, slide.id);
          return (
            <article key={`${slide.type}-${slide.id}`} className="feature-slide" aria-hidden={active !== index}>
              {image && (
                <Image key={image} src={image} alt="" fill sizes="(max-width: 760px) 100vw, 840px"
                  priority={index === 0} className={backdrop ? "feature-image" : "feature-image feature-image--poster"}
                  onError={() => setUnavailableImages((previous) => new Set(previous).add(image))} />
              )}
              <div className="feature-shade" />
              <div className="feature-content">
                <div className="feature-meta">
                  {yearOf(slide.date) && <span>{yearOf(slide.date)}</span>}
                  {!!genres?.length && <span>{genres.join(" · ")}</span>}
                  <TmdbRating value={slide.rating} />
                </div>
                <h2>{slide.title}</h2>
                <div className="feature-actions">
                  <Link href={titleHref} tabIndex={active === index ? undefined : -1} className="btn btn-primary">
                    Apri scheda <ChevronRight size={17} />
                  </Link>
                  <SaveHeart item={toListItem(slide)} tabIndex={active === index ? undefined : -1} />
                </div>
              </div>
            </article>
          );
        })}
      </div>
      {slides.length > 1 && (
        <div className="feature-footer">
          <span className="feature-position" aria-live="polite">
            <span className="sr-only">Titolo </span>{active + 1} <span aria-hidden="true">/</span><span className="sr-only"> di </span> {slides.length}
          </span>
          <div className="feature-arrows">
            <button type="button" aria-label="Titolo precedente" onClick={() => go(active - 1)} disabled={active === 0}><ChevronLeft /></button>
            <button type="button" aria-label="Titolo successivo" onClick={() => go(active + 1)} disabled={active >= slides.length - 1}><ChevronRight /></button>
          </div>
        </div>
      )}
    </section>
  );
}
