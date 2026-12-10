"use client";

import Link from "next/link";
import { useState, useSyncExternalStore } from "react";
import { Poster } from "@/components/MediaCard";
import { hrefFor, IMG } from "@/lib/format";
import type { MediaType } from "@/lib/types";

interface RecentDetail {
  id: number;
  type: MediaType;
  title: string;
  poster: string | null;
  year: string | number | null;
}

const STORAGE_KEY = "kitsustream_recent_details_v1";
const CHANGE_EVENT = "kitsustream:recent-details";
const MAX_DETAILS = 30;

function readSnapshot() {
  try {
    return window.localStorage.getItem(STORAGE_KEY) ?? "";
  } catch {
    return "";
  }
}

function emptySnapshot() {
  return "";
}

function subscribe(onChange: () => void) {
  function onStorage(event: StorageEvent) {
    if (event.key === STORAGE_KEY || event.key === null) onChange();
  }

  window.addEventListener("storage", onStorage);
  window.addEventListener(CHANGE_EVENT, onChange);
  return () => {
    window.removeEventListener("storage", onStorage);
    window.removeEventListener(CHANGE_EVENT, onChange);
  };
}

function parseDetails(snapshot: string): RecentDetail[] {
  try {
    const details: unknown = JSON.parse(snapshot);
    if (!Array.isArray(details)) return [];
    return details.filter((detail): detail is RecentDetail =>
      detail &&
      Number.isSafeInteger(detail.id) && detail.id > 0 &&
      (detail.type === "movie" || detail.type === "tv") &&
      typeof detail.title === "string" &&
      (detail.poster === null || (typeof detail.poster === "string" && detail.poster.startsWith(IMG + "/"))) &&
      (detail.year === null || typeof detail.year === "string" || typeof detail.year === "number"),
    ).slice(0, MAX_DETAILS);
  } catch {
    return [];
  }
}

function saveDetails(details: RecentDetail[]) {
  try {
    if (details.length) window.localStorage.setItem(STORAGE_KEY, JSON.stringify(details));
    else window.localStorage.removeItem(STORAGE_KEY);
  } catch {
    return false;
  }
  window.dispatchEvent(new Event(CHANGE_EVENT));
  return true;
}

function sameDetail(a: RecentDetail, b: RecentDetail) {
  return a.id === b.id && a.type === b.type;
}

export function recordRecentDetail(detail: RecentDetail) {
  const snapshot = readSnapshot();
  const details = parseDetails(snapshot);
  const updated = [detail, ...details.filter((entry) => !sameDetail(entry, detail))].slice(0, MAX_DETAILS);
  if (JSON.stringify(updated) !== snapshot) saveDetails(updated);
}

export function RecentDetails() {
  const snapshot = useSyncExternalStore(subscribe, readSnapshot, emptySnapshot);
  const details = parseDetails(snapshot);
  const [message, setMessage] = useState("");

  function remove(detail: RecentDetail) {
    const latest = parseDetails(readSnapshot());
    const saved = saveDetails(latest.filter((entry) => !sameDetail(entry, detail)));
    setMessage(saved ? "Scheda rimossa dalla cronologia." : "Non è stato possibile rimuovere la scheda.");
  }

  function clear() {
    if (!window.confirm("Vuoi cancellare tutte le schede recenti da questo browser?")) return;
    setMessage(saveDetails([]) ? "Cronologia svuotata." : "Non è stato possibile svuotare la cronologia.");
  }

  return (
    <section className="section" id="schede-recenti" aria-labelledby="schede-recenti-title">
      <div className="section-head">
        <h2 id="schede-recenti-title">Ultime schede aperte</h2>
        {details.length > 0 && (
          <button type="button" className="btn btn-outline btn-sm" onClick={clear}>Svuota cronologia</button>
        )}
      </div>
      {details.length === 0 ? (
        <p className="muted" style={{ margin: 0 }}>Apri la scheda di un film o di una serie per ritrovarla qui.</p>
      ) : (
        <ul className="ep-grid" style={{ listStyle: "none", padding: 0, margin: 0, gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 290px), 1fr))" }}>
          {details.map((detail) => (
            <li className="ep-card" key={`${detail.type}-${detail.id}`} style={{ justifyContent: "space-between", transform: "none" }}>
              <Link href={hrefFor(detail.type, detail.id)} style={{ display: "flex", alignItems: "center", gap: 12, minWidth: 0 }}>
                <span className="thumb" style={{ flexBasis: 48 }}>
                  <Poster src={detail.poster} title={detail.title} sizes="48px" />
                </span>
                <span className="info">
                  <span className="name" style={{ overflowWrap: "anywhere" }}>{detail.title}</span>
                  <span className="muted" style={{ fontSize: 13 }}>
                    {detail.type === "movie" ? "Film" : "Serie TV"}{detail.year && detail.year !== "N/D" ? ` · ${detail.year}` : ""}
                  </span>
                </span>
              </Link>
              <button
                type="button"
                className="btn btn-outline btn-sm"
                style={{ flexShrink: 0 }}
                aria-label={`Rimuovi ${detail.title} dalla cronologia`}
                onClick={() => remove(detail)}
              >
                Rimuovi
              </button>
            </li>
          ))}
        </ul>
      )}
      <p className="sr-only" role="status">{message}</p>
    </section>
  );
}
