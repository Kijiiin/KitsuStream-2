"use client";

import Link from "next/link";
import { Instrument_Serif } from "next/font/google";
import { useId, useMemo, useState, useSyncExternalStore } from "react";
import { Poster } from "@/components/MediaCard";
import { useUser } from "@/components/UserProvider";
import { animeHref } from "@/lib/anime";
import { hrefFor, tmdbIdOf } from "@/lib/format";
import type { ListItem } from "@/lib/types";
import styles from "./diario.module.css";

const serif = Instrument_Serif({ subsets: ["latin"], weight: "400", display: "swap", variable: "--diary-serif" });
const monthFormat = new Intl.DateTimeFormat("it-IT", { month: "long", timeZone: "UTC" });
const compactDate = new Intl.DateTimeFormat("it-IT", { day: "numeric", month: "short", timeZone: "UTC" });
const fullDate = new Intl.DateTimeFormat("it-IT", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });
const MOBILE = "(max-width: 560px)";

type Entry = { key: string; item: ListItem; date: string; tmdbId: number | null };

function validDate(value: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const parsed = new Date(value);
  return Number.isFinite(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
}

function readDiary(items: ListItem[]) {
  const unique = new Map<string, Entry>();
  for (const item of items) {
    if (!item.completed) continue;
    const tmdbId = tmdbIdOf(item);
    const key = `${item.type}-${tmdbId ?? item.id}`;
    const date = [item.completedDate, item.watched_at?.slice(0, 10)].find((value) => value && validDate(value)) ?? "";
    const previous = unique.get(key);
    if (!previous || date > previous.date) unique.set(key, { key, item, date, tmdbId });
  }
  return [...unique.values()].sort((a, b) => b.date.localeCompare(a.date) || a.item.title.localeCompare(b.item.title, "it"));
}

function subscribeToWidth(callback: () => void) {
  const media = window.matchMedia(MOBILE);
  media.addEventListener("change", callback);
  return () => media.removeEventListener("change", callback);
}

const getColumns = () => window.matchMedia(MOBILE).matches ? 3 : 6;
const getServerColumns = () => 6;

function DiaryReel({ title, entries, columns }: { title: string; entries: Entry[]; columns: number }) {
  const id = useId();
  const [expanded, setExpanded] = useState(false);
  const shown = expanded ? entries : entries.slice(0, columns);

  return (
    <section className={styles.reel} aria-labelledby={`${id}-heading`}>
      <header className={styles.month}>
        <h2 id={`${id}-heading`}>{title}</h2>
        <div className={styles.monthActions}>
          <span>{entries.length} {entries.length === 1 ? "titolo" : "titoli"}</span>
          {entries.length > columns && (
            <button type="button" className={styles.more} aria-expanded={expanded} aria-controls={id}
              onClick={() => setExpanded((open) => !open)}>
              {expanded ? "Mostra meno" : `Mostra tutti (${entries.length})`}
            </button>
          )}
        </div>
      </header>
      <div className={styles.filmStack} id={id}>
        {Array.from({ length: Math.ceil(shown.length / columns) }, (_, index) => (
          <ul key={index} className={styles.film}>
            {shown.slice(index * columns, (index + 1) * columns).map((entry) => (
              <DiaryFrame key={entry.key} entry={entry} />
            ))}
          </ul>
        ))}
      </div>
    </section>
  );
}

function DiaryFrame({ entry }: { entry: Entry }) {
  const { item, tmdbId, date } = entry;
  const kind = item.type === "movie" ? "Film" : "Serie TV";
  const label = `${item.title}, ${kind}${date ? `, visto il ${fullDate.format(new Date(date))}` : ""}`;
  const content = (
    <>
      <span className={styles.poster}><Poster src={item.poster} title={item.title} sizes="142px" /></span>
      <span className={styles.frameTitle} title={item.title}>{item.title}</span>
      {date && <time className={styles.frameDate} dateTime={date}>{compactDate.format(new Date(date))}</time>}
    </>
  );

  return (
    <li className={styles.frame}>
      {tmdbId ? <Link className={styles.frameLink} href={item.animeSlug ? animeHref(item) : hrefFor(item.type, tmdbId)} aria-label={label}>{content}</Link>
        : <div className={styles.frameLink}>{content}</div>}
    </li>
  );
}

export default function DiaryPage() {
  const { ready, user, items, anime } = useUser();
  const columns = useSyncExternalStore(subscribeToWidth, getColumns, getServerColumns);
  const thisYear = String(new Date().getFullYear());
  const [selectedYear, setSelectedYear] = useState(thisYear);
  const entries = useMemo(() => readDiary(items), [items]);
  const years = [...new Set([thisYear, ...entries.flatMap((entry) => entry.date ? [entry.date.slice(0, 4)] : [])])].sort((a, b) => b.localeCompare(a));
  const year = years.includes(selectedYear) ? selectedYear : thisYear;
  const byMonth = new Map<string, Entry[]>();
  const undated: Entry[] = [];
  let films = 0;
  let series = 0;
  for (const entry of entries) {
    if (!entry.date) {
      undated.push(entry);
      continue;
    }
    if (!entry.date.startsWith(year + "-")) continue;
    if (entry.item.type === "movie") films++;
    else series++;
    const month = entry.date.slice(0, 7);
    const bucket = byMonth.get(month) ?? [];
    bucket.push(entry);
    byMonth.set(month, bucket);
  }

  if (!ready) return <div className="container page"><p className="muted" role="status">Caricamento…</p></div>;
  if (!user) {
    return (
      <div className="container page">
        <div className="empty">
          <strong>Accedi per aprire il tuo diario</strong>
          <Link href="/accedi" className="btn btn-primary btn-sm">Accedi</Link>
        </div>
      </div>
    );
  }

  return (
    <div className="container page">
      <div className={`${styles.diary} ${serif.variable}`}>
        <div className={styles.toolbar}>
          <Link href={anime ? "/lista/anime?tab=completati" : "/lista?tab=completati"} className={styles.back}>← Completati</Link>
          <label className={styles.picker}>Anno
            <select value={year} onChange={(event) => setSelectedYear(event.target.value)}>
              {years.map((value) => <option key={value} value={value}>{value}</option>)}
            </select>
          </label>
        </div>
        <header className={styles.cover}>
          <h1>Diario<br />di visione<span>.</span></h1>
          <div className={styles.summary} aria-live="polite">
            <strong>{films + series}</strong>
            <div><b>Titoli completati</b><div>{films} film · {series} serie TV</div></div>
          </div>
        </header>
        <div className={styles.reels}>
          {!byMonth.size && <p className={styles.empty}>Nessun titolo completato con data di visione nel {year}.</p>}
          {[...byMonth].map(([month, group]) => {
            const name = monthFormat.format(new Date(month + "-01"));
            return <DiaryReel key={month} title={name[0].toUpperCase() + name.slice(1)} entries={group} columns={columns} />;
          })}
          {undated.length > 0 && <DiaryReel key="undated" title="Senza data" entries={undated} columns={columns} />}
        </div>
      </div>
    </div>
  );
}
