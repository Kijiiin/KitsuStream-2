"use client";

import Image from "next/image";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState, type CSSProperties } from "react";
import { hrefFor, toListItem, yearOf } from "@/lib/format";
import { genreName } from "@/lib/genres";
import type { CardItem, MediaType } from "@/lib/types";
import { useCarouselDrag } from "./Carousel";
import { ChevronLeft, ChevronRight } from "./Icons";
import { SaveHeart } from "./SaveHeart";
import { TmdbRating } from "./TmdbRating";

const INTERVAL = 6000;

const controlSurface: CSSProperties = {
  color: "var(--text)",
  background: "rgba(15, 12, 33, 0.58)",
  backdropFilter: "blur(10px)",
  boxShadow: "inset 0 0 0 1px rgba(255, 255, 255, 0.14)",
  pointerEvents: "auto",
};

export function HeroCarousel({ trending }: { trending: Record<MediaType, CardItem[]> }) {
  const [preferredKind, setPreferredKind] = useState<MediaType>("movie");
  const [position, setPosition] = useState(0);
  const [paused, setPaused] = useState(false);
  const [dragOffset, setDragOffset] = useState<number | null>(null);
  const timer = useRef<ReturnType<typeof setInterval> | null>(null);
  const kind = trending[preferredKind].length ? preferredKind : preferredKind === "movie" ? "tv" : "movie";
  const slides = trending[kind];
  const n = slides.length;
  const index = Math.min(position, Math.max(0, n - 1));

  function pickKind(next: MediaType) {
    if (kind === next || !trending[next].length) return;
    setPreferredKind(next);
    setPosition(0);
    setDragOffset(null);
  }

  const go = useCallback((i: number) => setPosition(((i % n) + n) % n), [n]);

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
    timer.current = setInterval(() => setPosition((i) => (Math.min(i, n - 1) + 1) % n), INTERVAL);
    return () => {
      if (timer.current) clearInterval(timer.current);
    };
  }, [paused, dragOffset, n, index, kind]);

  if (!n) return null;

  return (
    <section
      className={`hero${(paused || dragOffset !== null) ? " is-paused" : ""}`}
      aria-roledescription="carosello"
      aria-label="In evidenza"
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      onFocus={() => setPaused(true)}
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) setPaused(false);
      }}
    >
      <div
        className="section-head"
        style={{
          position: "absolute", top: 14, insetInline: "clamp(12px, 3vw, 48px)", zIndex: 2,
          gap: 8, flexWrap: "nowrap", pointerEvents: "none",
        }}
      >
        <div className="seg" role="group" aria-label="Tipo di tendenze" style={controlSurface}>
          {(["movie", "tv"] as const).map((type) => (
            <button
              key={type}
              type="button"
              aria-pressed={kind === type}
              disabled={!trending[type].length}
              onClick={() => pickKind(type)}
              style={{
                height: 34, padding: "0 12px", whiteSpace: "nowrap", color: "var(--text)",
                background: kind === type ? "rgba(255, 255, 255, 0.16)" : "transparent",
              }}
            >
              {type === "movie" ? "Film" : "Serie TV"}
            </button>
          ))}
        </div>
        {n > 1 && (
          <div className="row" style={{ marginLeft: "auto", gap: 6, flexWrap: "nowrap" }}>
            <button type="button" className="icon-btn" style={controlSurface} aria-label="In evidenza precedente" onClick={() => go(index - 1)}><ChevronLeft /></button>
            <button type="button" className="icon-btn" style={controlSurface} aria-label="In evidenza successivo" onClick={() => go(index + 1)}><ChevronRight /></button>
          </div>
        )}
      </div>
      <div
        key={kind}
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
            <div key={`${s.type}-${s.id}`} className="hero-slide" style={{ paddingTop: 72 }} aria-hidden={!active} aria-roledescription="slide" aria-label={`${i + 1} di ${n}`}>
              {s.backdrop && (
                <div className="hero-backdrop" aria-hidden="true">
                  <Image src={s.backdrop} alt="" fill sizes="100vw" priority={i === 0} style={{ objectFit: "cover" }} />
                </div>
              )}
              <div className="hero-text">
                <span className="badge">{kind === "movie" ? "Film di tendenza" : "Serie TV di tendenza"}</span>
                <Link href={hrefFor(s.type, s.id)} className="hero-title" tabIndex={tab}>{s.title}</Link>
                <div className="meta">
                  {yearOf(s.date) && <span>{s.type === "movie" ? "Film" : "Serie"} · {yearOf(s.date)}</span>}
                  {genres && <span>{genres}</span>}
                  <TmdbRating value={s.rating} className="meta-hot" />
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
            <button type="button" key={i} className="dot" aria-label={`Vai a ${s.title}`} aria-current={i === index} onClick={() => go(i)}>
              {i === index && <span key={index} className="dot-bar" />}
            </button>
          ))}
        </div>
      </div>
    </section>
  );
}
