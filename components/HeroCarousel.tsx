"use client";

import Image from "next/image";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { formatRating, hrefFor, toListItem, yearOf } from "@/lib/format";
import { genreName } from "@/lib/genres";
import type { CardItem } from "@/lib/types";
import { useCarouselDrag } from "./Carousel";
import { ChevronLeft, ChevronRight } from "./Icons";
import { SaveHeart } from "./SaveHeart";

const INTERVAL = 6000;

export function HeroCarousel({ slides }: { slides: CardItem[] }) {
  const [index, setIndex] = useState(0);
  const [paused, setPaused] = useState(false);
  const [dragOffset, setDragOffset] = useState<number | null>(null);
  const timer = useRef<ReturnType<typeof setInterval> | null>(null);
  const n = slides.length;

  const go = useCallback((i: number) => setIndex(((i % n) + n) % n), [n]);

  const drag = useCarouselDrag({
    enabled: n > 1,
    touch: true,
    onMove(element, offset) {
      const boundary = (index === 0 && offset > 0) || (index === n - 1 && offset < 0);
      const distance = Math.min(Math.abs(offset), element.clientWidth);
      setDragOffset(Math.sign(offset) * distance * (boundary ? 0.22 : 1));
    },
    onEnd(element, offset, cancelled) {
      setDragOffset(null);
      if (!cancelled && Math.abs(offset) >= Math.min(60, element.clientWidth * 0.15)) {
        go(index + (offset < 0 ? 1 : -1));
      }
    },
  });

  // Avanza da solo ogni 6 secondi; ripartenza del timer a ogni cambio.
  useEffect(() => {
    if (paused || dragOffset !== null || n < 2) return;
    timer.current = setInterval(() => setIndex((i) => (i + 1) % n), INTERVAL);
    return () => {
      if (timer.current) clearInterval(timer.current);
    };
  }, [paused, dragOffset, n, index]);

  if (!n) return null;

  return (
    <section
      className={`hero${(paused || dragOffset !== null) ? " is-paused" : ""}`}
      aria-roledescription="carosello"
      aria-label="In evidenza"
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      onFocus={() => setPaused(true)}
      onBlur={() => setPaused(false)}
    >
      <div
        className="hero-track"
        style={{
          transform: `translateX(calc(${-index * 100}% + ${dragOffset ?? 0}px))`,
          cursor: n > 1 ? (dragOffset === null ? "grab" : "grabbing") : undefined,
          transition: dragOffset === null ? undefined : "none",
          userSelect: n > 1 ? "none" : undefined,
          touchAction: "pan-y",
        }}
        onDragStart={(event) => { if (n > 1) event.preventDefault(); }}
        {...drag}
      >
        {slides.map((s, i) => {
          const active = i === index;
          const tab = active ? 0 : -1;
          const genres = (s.genreIds ?? []).slice(0, 2).map((g) => genreName(s.type, g)).filter(Boolean).join(" · ");
          const left = slides[(i + 1) % n];
          const right = slides[(i + 2) % n];
          return (
            <div key={`${s.type}-${s.id}`} className="hero-slide" aria-hidden={!active} aria-roledescription="slide" aria-label={`${i + 1} di ${n}`}>
              {s.backdrop && (
                <div className="hero-backdrop" aria-hidden="true">
                  <Image src={s.backdrop} alt="" fill sizes="100vw" priority={i === 0} style={{ objectFit: "cover" }} />
                </div>
              )}
              <div className="hero-text">
                <span className="badge">{s.type === "movie" ? "Film di tendenza" : "Serie di tendenza"}</span>
                <Link href={hrefFor(s.type, s.id)} className="hero-title" tabIndex={tab}>{s.title}</Link>
                <div className="meta">
                  {yearOf(s.date) && <span>{s.type === "movie" ? "Film" : "Serie"} · {yearOf(s.date)}</span>}
                  {genres && <span>{genres}</span>}
                  {s.rating ? <span className="meta-hot">★ {formatRating(s.rating)}</span> : null}
                </div>
                {s.overview && <p>{s.overview}</p>}
                <div className="row" style={{ paddingTop: 6 }}>
                  <Link href={hrefFor(s.type, s.id)} className="btn btn-primary" tabIndex={tab}>Apri la scheda</Link>
                  {active && <SaveHeart item={toListItem(s)} big source="Home" />}
                </div>
              </div>
              <Link href={hrefFor(s.type, s.id)} className="hero-art" tabIndex={-1} aria-hidden="true">
                <span className="fan fan-l">{left?.poster && <Image src={left.poster} alt="" fill sizes="180px" />}</span>
                <span className="fan fan-r">{right?.poster && <Image src={right.poster} alt="" fill sizes="180px" />}</span>
                <span className="front">{s.poster && <Image src={s.poster} alt="" fill sizes="220px" priority={i === 0} />}</span>
              </Link>
            </div>
          );
        })}
      </div>
      <div className="hero-controls">
        <div className="dots">
          {slides.map((s, i) => (
            <button key={i} className="dot" aria-label={`Vai a ${s.title}`} aria-current={i === index} onClick={() => go(i)}>
              {i === index && <span key={index} className="dot-bar" />}
            </button>
          ))}
        </div>
      </div>
      {n > 1 && (
        <div className="row" style={{ position: "absolute", top: 12, right: 12, gap: 6 }}>
          <button type="button" className="icon-btn" style={{ background: "var(--surface-2)" }} aria-label="In evidenza precedente" onClick={() => go(index - 1)}><ChevronLeft /></button>
          <button type="button" className="icon-btn" style={{ background: "var(--surface-2)" }} aria-label="In evidenza successivo" onClick={() => go(index + 1)}><ChevronRight /></button>
        </div>
      )}
    </section>
  );
}
