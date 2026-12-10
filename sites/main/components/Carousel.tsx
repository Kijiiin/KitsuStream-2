"use client";

import { useEffect, useId, useRef, useState, type CSSProperties, type MouseEvent, type PointerEvent, type ReactNode } from "react";
import { ChevronLeft, ChevronRight } from "./Icons";

type DragEvent = PointerEvent<HTMLDivElement>;
type DragState = { id: number; x: number; y: number; offset: number; dragging: boolean };

export function useCarouselDrag({
  enabled,
  touch = false,
  onStart,
  onMove,
  onEnd,
}: {
  enabled: boolean;
  touch?: boolean;
  onStart?: (element: HTMLDivElement) => void;
  onMove: (element: HTMLDivElement, offset: number) => void;
  onEnd: (element: HTMLDivElement, offset: number, cancelled: boolean) => void;
}) {
  const pointer = useRef<DragState | null>(null);
  const swallowClick = useRef(false);

  function finish(event: DragEvent, cancelled: boolean) {
    const current = pointer.current;
    if (!current || current.id !== event.pointerId) return;
    pointer.current = null;
    if (!current.dragging) return;

    const element = event.currentTarget;
    swallowClick.current = !cancelled;
    onEnd(element, current.offset, cancelled);
    if (element.hasPointerCapture(event.pointerId)) element.releasePointerCapture(event.pointerId);
  }

  return {
    onPointerDown(event: DragEvent) {
      swallowClick.current = false;
      if (!enabled || !event.isPrimary || event.button !== 0 || (!touch && event.pointerType !== "mouse")) return;
      if (event.target instanceof Element && event.target.closest("button, input, select, textarea, [contenteditable]")) return;
      pointer.current = { id: event.pointerId, x: event.clientX, y: event.clientY, offset: 0, dragging: false };
    },
    onPointerMove(event: DragEvent) {
      const current = pointer.current;
      if (!current || current.id !== event.pointerId) return;

      const dx = event.clientX - current.x;
      if (!current.dragging) {
        const dy = event.clientY - current.y;
        if (Math.abs(dy) >= 6 && Math.abs(dy) > Math.abs(dx)) {
          pointer.current = null;
          return;
        }
        if (Math.abs(dx) < 6) return;
        current.dragging = true;
        event.currentTarget.setPointerCapture(event.pointerId);
        onStart?.(event.currentTarget);
      }

      current.offset = dx;
      event.preventDefault();
      onMove(event.currentTarget, dx);
    },
    onPointerUp: (event: DragEvent) => finish(event, false),
    onPointerCancel: (event: DragEvent) => finish(event, true),
    onLostPointerCapture(event: DragEvent) {
      if (event.target === event.currentTarget) finish(event, true);
    },
    onPointerLeave(event: DragEvent) {
      if (!pointer.current?.dragging) finish(event, true);
    },
    onClickCapture(event: MouseEvent<HTMLDivElement>) {
      if (!swallowClick.current || event.detail === 0) return;
      swallowClick.current = false;
      event.preventDefault();
      event.stopPropagation();
    },
  };
}

export function ScrollableCarousel({
  title,
  children,
  actions,
  trackClassName,
  trackStyle,
  navigation = false,
  resetKey,
}: {
  title: string;
  children: ReactNode;
  actions?: ReactNode;
  trackClassName?: string;
  trackStyle?: CSSProperties;
  navigation?: boolean;
  resetKey?: string;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const origin = useRef(0);
  const id = useId();
  const [edges, setEdges] = useState({ previous: false, next: false });
  const overflowing = edges.previous || edges.next;
  const drag = useCarouselDrag({
    enabled: overflowing,
    onStart(element) {
      origin.current = element.scrollLeft;
      element.style.scrollSnapType = "none";
      element.style.scrollBehavior = "auto";
      element.style.cursor = "grabbing";
    },
    onMove(element, offset) {
      element.scrollLeft = origin.current - offset;
    },
    onEnd(element) {
      element.style.scrollSnapType = "";
      element.style.scrollBehavior = "";
      element.style.cursor = "grab";
    },
  });

  function updateEdges() {
    const element = ref.current;
    if (!element) return;
    const previous = element.scrollLeft > 2;
    const next = element.scrollLeft < element.scrollWidth - element.clientWidth - 2;
    setEdges((current) => current.previous === previous && current.next === next ? current : { previous, next });
  }

  useEffect(() => {
    ref.current?.scrollTo({ left: 0, behavior: "instant" });
    updateEdges();
  }, [resetKey]);

  useEffect(() => {
    const element = ref.current;
    if (!element) return;
    updateEdges();

    const observer = new ResizeObserver(updateEdges);
    observer.observe(element);
    for (const child of element.children) observer.observe(child);
    return () => observer.disconnect();
  }, [children]);

  function scroll(direction: 1 | -1) {
    const element = ref.current;
    if (element) element.scrollBy({ left: direction * element.clientWidth * 0.85 });
  }

  return (
    <section className="section" style={navigation ? { gap: 8 } : undefined}>
      <div className="section-head">
        <h2>{title}</h2>
        {(actions || overflowing) && (
          <div className="row" style={{ marginLeft: "auto", justifyContent: "flex-end" }}>
            {actions}
            {overflowing && (
              <>
                <button type="button" className="icon-btn" aria-controls={id} aria-label={`Scorri indietro: ${title}`}
                  disabled={!edges.previous} style={{ opacity: edges.previous ? 1 : 0.4 }} onClick={() => scroll(-1)}>
                  <ChevronLeft />
                </button>
                <button type="button" className="icon-btn" aria-controls={id} aria-label={`Scorri avanti: ${title}`}
                  disabled={!edges.next} style={{ opacity: edges.next ? 1 : 0.4 }} onClick={() => scroll(1)}>
                  <ChevronRight />
                </button>
              </>
            )}
          </div>
        )}
      </div>
      <div
        id={id}
        ref={ref}
        className={trackClassName ? `rail ${trackClassName}` : "rail"}
        role={navigation ? "navigation" : "group"}
        aria-label={title}
        tabIndex={overflowing ? 0 : undefined}
        style={{ ...trackStyle, cursor: overflowing ? "grab" : undefined, userSelect: overflowing ? "none" : undefined }}
        onDragStart={(event) => {
          if (overflowing) event.preventDefault();
        }}
        onScroll={updateEdges}
        {...drag}
      >
        {children}
      </div>
    </section>
  );
}
