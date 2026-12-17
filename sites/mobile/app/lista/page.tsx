"use client";

import Link from "next/link";
import { animeHref, getAnime, animeGenres, importAnime } from "@/lib/anime";
import { useEffect, useMemo, useRef, useState, type RefObject } from "react";
import { CheckIcon, ChevronRight } from "@/components/Icons";
import { Poster } from "@/components/MediaCard";
import { TmdbRating } from "@/components/TmdbRating";
import { useUser, type Located } from "@/components/UserProvider";
import { deleteBackup, downloadJson, loadBackups, type Backup } from "@/lib/backup";
import { formatDate, formatRuntime, hrefFor, img, tmdbIdOf, yearOf } from "@/lib/format";
import { GENRES } from "@/lib/genres";
import type { MovieDetail } from "@/lib/tmdb";
import { convertTvTime, parseTvTime } from "@/lib/tvtime";
import type { ListItem, MediaType } from "@/lib/types";

type Sort = "added" | "title" | "date" | "rating";
type Key = { id: number | string; type: MediaType };
const keyOf = (i: Key) => `${i.type}_${i.id}`;
const completedDateOf = (item: ListItem) => item.completedDate || item.watched_at?.slice(0, 10) || "";
const COLORS = ["#F2A65A", "#8AA8FF", "#E57BA8", "#9FE3C1", "#FFC2A1", "#B9A8FF", "#F2D27A"];

type ListView = { folder: string | null | undefined; tab: "todo" | "done" };

function readListView(params: URLSearchParams): ListView {
  const name = params.get("cartella");
  return {
    folder: name === null ? undefined : name || null,
    tab: params.get("tab") === "completati" ? "done" : "todo",
  };
}

function replaceListParam(name: "cartella" | "tab", value?: string) {
  const url = new URL(window.location.href);
  if (!/^\/lista(?:\/anime)?\/?$/.test(url.pathname)) return null;
  if (value === undefined) url.searchParams.delete(name);
  else url.searchParams.set(name, value);
  window.history.replaceState(null, "", url);
  return readListView(url.searchParams);
}

export default function ListaPage() {
  const u = useUser();
  const { ready, user, items, data, anime } = u;
  const [view, setView] = useState<ListView | null>(null);
  const [library, setLibrary] = useState<(() => Promise<unknown>) | null>(null);
  useEffect(() => {
    const open = (window as Window & { kitsuDownloadsLibrary?: () => Promise<unknown> }).kitsuDownloadsLibrary;
    if (open) setLibrary(() => open);
  }, []);
  const downloadsButton = library && (
    <button className="btn btn-outline btn-sm" onClick={() => library().catch(() => alert("Impossibile aprire Scaricati."))}>Scaricati</button>
  );
  const folder = view?.folder;
  const tab = view?.tab ?? "todo";
  const [kind, setKind] = useState<"all" | MediaType>("all");
  const [sort, setSort] = useState<Sort>("added");
  const [selecting, setSelecting] = useState(false);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [adding, setAdding] = useState(false);
  const [newFolder, setNewFolder] = useState("");
  const [modal, setModal] = useState<null | "backup" | "import" | "random">(null);

  useEffect(() => {
    const syncView = () => setView(readListView(new URLSearchParams(window.location.search)));
    syncView();
    const showBackups = () => setModal("backup");
    if (new URLSearchParams(window.location.search).get("backup")) showBackups();
    window.addEventListener("kitsu:open-backups", showBackups);
    window.addEventListener("popstate", syncView);
    return () => {
      window.removeEventListener("kitsu:open-backups", showBackups);
      window.removeEventListener("popstate", syncView);
    };
  }, []);

  function setFolder(next: ListView["folder"]) {
    const updated = replaceListParam("cartella", next === null ? "" : next);
    if (updated) setView(updated);
  }

  function setTab(next: ListView["tab"]) {
    const updated = replaceListParam("tab", next === "done" ? "completati" : undefined);
    if (updated) setView(updated);
  }

  const folderNames = Object.keys(data?.folders ?? {});
  const color = (name: string | null) => (name ? COLORS[folderNames.indexOf(name) % COLORS.length] : "var(--dim)");

  const inTab = items.filter((i) => (tab === "done") === !!i.completed);
  const visible = useMemo(() => {
    const num = (v: unknown) => (typeof v === "number" ? v : Number(v) || 0);
    const dateOf = (i: ListItem) => String(i.release_date || i.first_air_date || i.year || "");
    const list = inTab.filter((i) => (folder === undefined || i.folder === folder) && (kind === "all" || i.type === kind));
    const sorters: Record<Sort, (a: Located, b: Located) => number> = {
      added: tab === "done" ? (a, b) => completedDateOf(b).localeCompare(completedDateOf(a)) : (a, b) => num(b.addedAt) - num(a.addedAt),
      title: (a, b) => a.title.localeCompare(b.title, "it"),
      date: (a, b) => dateOf(b).localeCompare(dateOf(a)),
      rating: (a, b) => num(b.rating) - num(a.rating),
    };
    return [...list].sort(sorters[sort]);
  }, [inTab, folder, kind, sort, tab]);

  const targets = (): Key[] => items.filter((i) => selected.has(keyOf(i))).map((i) => ({ id: i.id, type: i.type }));
  const run = async (fn: () => Promise<unknown>) => {
    try {
      await fn();
      setSelected(new Set());
    } catch (e) {
      alert(e instanceof Error ? e.message : "Operazione non riuscita");
    }
  };

  if (!ready || !view) return <div className="container page"><p className="muted">Caricamento…</p>{downloadsButton}</div>;
  if (!user)
    return (
      <div className="container page">
        <div className="empty">
          {downloadsButton}
          <strong>Accedi per vedere la tua lista</strong>
          <span className="muted">La lista è salvata nel tuo account e la ritrovi su ogni dispositivo.</span>
          <Link href="/accedi" className="btn btn-primary btn-sm">Accedi</Link>
        </div>
      </div>
    );

  const todoN = items.filter((i) => !i.completed).length;
  const doneN = items.length - todoN;

  return (
    <div className="container page" style={{ gap: 24 }}>
      <div className="toolbar" style={{ alignItems: "flex-end" }}>
        <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
          <h1 className="page-title">La mia lista</h1>
          <span className="muted" style={{ fontSize: 14 }}>{todoN} da guardare · {doneN} {doneN === 1 ? "completato" : "completati"} · {folderNames.length} {folderNames.length === 1 ? "cartella" : "cartelle"}</span>
        </div>
        <div className="row">
          {downloadsButton}
          <button type="button" className="btn btn-primary btn-sm" onClick={() => setModal("random")}>Scegli un film per me</button>
          <button className="btn btn-outline btn-sm" onClick={() => setModal("import")}>Importa da TV Time</button>
          <button className="btn btn-sm" onClick={() => setModal("backup")}>Storico backup</button>
        </div>
      </div>

      <nav className="seg" aria-label="Raccolta">
        <Link href="/lista" aria-current={!anime ? "page" : undefined}>Film e Serie TV</Link>
        <Link href="/lista/anime" aria-current={anime ? "page" : undefined}>Anime</Link>
      </nav>
      <Link
        href={anime ? "/lista/anime/diario" : "/lista/diario"}
        className="row"
        style={{
          justifyContent: "space-between", gap: "10px 20px", padding: "16px 20px", borderRadius: 18,
          border: "1px solid #815541", color: "#fff1e0",
          background: "radial-gradient(ellipse at 86% 0%, #703d31, transparent 70%), #2a1c20",
        }}
      >
        <span style={{ display: "grid", gap: 3 }}>
          <strong style={{ fontFamily: "var(--font-display)", fontSize: 20 }}>Diario di visione</strong>
          <span style={{ fontSize: 14, color: "#e9c9b8" }}>Le tue locandine, mese per mese</span>
        </span>
        <span className="btn btn-primary btn-sm" aria-hidden="true">Apri <ChevronRight size={16} /></span>
      </Link>

      <div className="split">
        <aside aria-label="Cartelle">
          <details className="mobile-folders">
            <summary><strong>Cartelle</strong><span>{folder === undefined ? "Tutti" : folder ?? "Lista principale"}</span><ChevronRight size={17} /></summary>
            <div className="mobile-folders-options">
              <button type="button" className="side-btn" aria-pressed={folder === undefined} onClick={() => setFolder(undefined)}>
                <span className="swatch" style={{ background: "var(--text)" }} />Tutti<span className="count">{inTab.length}</span>
              </button>
              <button type="button" className="side-btn" aria-pressed={folder === null} onClick={() => setFolder(null)}>
                <span className="swatch" style={{ background: "var(--dim)" }} />Lista principale
                <span className="count">{inTab.filter((i) => i.folder === null).length}</span>
              </button>
              {folderNames.map((f) => (
                <div key={f} className="row" style={{ gap: 4, flexWrap: "nowrap" }}>
                  <button className="side-btn" aria-pressed={folder === f} onClick={() => setFolder(f)}>
                    <span className="swatch" style={{ background: color(f) }} />
                    <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{f}</span>
                    <span className="count">{inTab.filter((i) => i.folder === f).length}</span>
                  </button>
                  <button
                    className="icon-btn"
                    style={{ width: 36, height: 36, background: "transparent", color: "var(--muted)" }}
                    aria-label={`Elimina la cartella ${f}`}
                    onClick={() => confirm(`Eliminare la cartella "${f}"? I contenuti torneranno nella lista principale.`) && run(async () => { await u.deleteFolder(f); if (folder === f) setFolder(undefined); })}
                  >✕</button>
                </div>
              ))}
              {adding ? (
                <form
                  className="row"
                  style={{ gap: 6, flexWrap: "nowrap", padding: "6px 0" }}
                  onSubmit={(e) => {
                    e.preventDefault();
                    const name = newFolder.trim();
                    if (!name) return setAdding(false);
                    run(async () => { await u.createFolder(name); setFolder(name); setNewFolder(""); setAdding(false); });
                  }}
                >
                  <label style={{ flex: 1, minWidth: 0 }}>
                    <span className="sr-only">Nome cartella</span>
                    <input className="input" style={{ height: 44 }} autoFocus value={newFolder} onChange={(e) => setNewFolder(e.target.value)} placeholder="Nome cartella" maxLength={40} />
                  </label>
                  <button type="submit" className="btn btn-primary btn-sm" style={{ borderRadius: 12 }}>Crea</button>
                </form>
              ) : (
                <button className="side-btn" style={{ border: "1px dashed var(--line)", color: "var(--muted)", marginTop: 6 }} onClick={() => setAdding(true)}>+ Nuova cartella</button>
              )}
            </div>
          </details>
        </aside>

        <section className="main">
          <div className="toolbar">
            <div className="seg" role="tablist" aria-label="Stato">
              <button role="tab" aria-selected={tab === "todo"} onClick={() => (setTab("todo"), setSelected(new Set()))}>Da guardare ({todoN})</button>
              <button role="tab" aria-selected={tab === "done"} onClick={() => (setTab("done"), setSelected(new Set()))}>Completati ({doneN})</button>
            </div>
            <div className="row" style={{ gap: 8 }}>
              {([["all", "Tutti"], ["movie", "Film"], ["tv", "Serie TV"]] as const).map(([k, l]) => (
                <button key={k} className="pill" aria-pressed={kind === k} onClick={() => setKind(k)}>{l}</button>
              ))}
              <label className="row muted" style={{ gap: 8, fontSize: 13 }}>
                Ordina
                <select className="input" value={sort} onChange={(e) => setSort(e.target.value as Sort)}>
                  <option value="added">{tab === "done" ? "Completati di recente" : "Ultima aggiunta"}</option>
                  <option value="title">Titolo</option>
                  <option value="date">Data uscita</option>
                  <option value="rating">Voto</option>
                </select>
              </label>
              <button className={`btn btn-xs ${selecting ? "btn-light" : ""}`} style={{ height: 40 }} aria-pressed={selecting} onClick={() => (setSelecting((s) => !s), setSelected(new Set()))}>
                {selecting ? "Fine" : "Seleziona"}
              </button>
            </div>
          </div>

          {selecting && (
            <div className="select-bar">
              <strong style={{ fontSize: 14, flex: "1 1 auto" }}>{selected.size} selezionati</strong>
              <button className="btn btn-xs" onClick={() => setSelected(new Set(visible.map(keyOf)))}>Seleziona tutti</button>
              <span style={{ fontSize: 13, color: "var(--soft)" }}>Sposta in:</span>
              <button className="btn btn-xs" disabled={!selected.size} onClick={() => run(() => u.moveItems(targets(), null))}>Lista principale</button>
              {folderNames.map((f) => (
                <button key={f} className="btn btn-xs" disabled={!selected.size} onClick={() => run(() => u.moveItems(targets(), f))}>
                  <span className="swatch" style={{ background: color(f) }} />{f}
                </button>
              ))}
              <button className="btn btn-xs" style={{ background: "var(--ok)", color: "var(--bg)" }} disabled={!selected.size} onClick={() => run(() => u.setCompleted(targets(), tab !== "done"))}>
                {tab === "done" ? "Rimetti da guardare" : "Segna completati"}
              </button>
              <button className="btn btn-xs" style={{ background: "transparent", color: "var(--danger)", textDecoration: "underline" }} disabled={!selected.size} onClick={() => confirm(`Rimuovere ${selected.size} elementi dalla lista?`) && run(() => u.removeItems(targets()))}>
                Rimuovi
              </button>
            </div>
          )}

          {visible.length === 0 ? (
            <div className="empty">
              <strong>Qui non c&apos;è ancora niente</strong>
              <span className="muted">Salva un titolo con il cuore, oppure cambia filtro.</span>
              <Link href={anime ? "/anime" : "/"} className="btn btn-primary btn-sm">Scopri qualcosa da vedere</Link>
            </div>
          ) : (
            <div className="grid" style={{ gridTemplateColumns: "repeat(auto-fill, minmax(160px, 1fr))", gap: "24px 18px" }}>
              {visible.map((i) => {
                const k = keyOf(i);
                const sel = selected.has(k);
                const tid = tmdbIdOf(i);
                const toggleSel = () => setSelected((s) => { const n = new Set(s); if (n.has(k)) n.delete(k); else n.add(k); return n; });
                return (
                  <div key={k} className={`card${sel ? " is-selected" : ""}`}>
                    <div style={{ position: "relative" }}>
                      {selecting ? (
                        <button className="poster" style={{ border: 0, padding: 0, width: "100%" }} onClick={toggleSel} aria-label={`${sel ? "Deseleziona" : "Seleziona"} ${i.title}`}>
                          <Poster src={i.poster} title={i.title} sizes="180px" />
                        </button>
                      ) : tid ? (
                        <Link href={anime ? animeHref(i) : hrefFor(i.type, tid)} className="poster" aria-label={i.title}><Poster src={i.poster} title={i.title} sizes="180px" /></Link>
                      ) : (
                        <div className="poster"><Poster src={i.poster} title={i.title} sizes="180px" /></div>
                      )}
                      <TmdbRating value={i.rating === null ? null : Number(i.rating)} className="score" source={anime ? "AnimeUnity" : "TMDb"} />
                      {selecting && <span className="sel-box" aria-hidden="true" data-on={sel}>{sel ? "✓" : ""}</span>}
                    </div>
                    <div className="card-foot" style={{ alignItems: "flex-start" }}>
                      <div style={{ minWidth: 0, display: "flex", flexDirection: "column", gap: 2 }}>
                        <span className="card-title" title={i.title}>{i.title}</span>
                        <span className="card-sub" style={{ display: "flex", alignItems: "center", gap: 6 }}>
                          <span className="swatch" style={{ background: color(i.folder), width: 8, height: 8 }} />
                          {i.year ?? "—"} · {i.type === "tv" ? "Serie TV" : "Film"}
                        </span>
                        {tab === "done" && completedDateOf(i) && (
                          <span className="card-sub">
                            Visto il {formatDate(completedDateOf(i), { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" })}
                          </span>
                        )}
                      </div>
                      <button
                        className="check"
                        aria-pressed={!!i.completed}
                        aria-label={i.completed ? `Rimetti ${i.title} da guardare` : `Segna ${i.title} come visto`}
                        onClick={() => run(() => u.setCompleted([i], !i.completed))}
                      >
                        <CheckIcon />
                      </button>
                    </div>
                    {tab === "done" && !selecting && <CompletedDateEditor item={i} onSave={u.setCompletedDate} />}
                  </div>
                );
              })}
            </div>
          )}
        </section>
      </div>

      {modal === "random" && <RandomMovieDialog items={items} folderNames={folderNames} onClose={() => setModal(null)} />}
      {modal === "backup" && <BackupDrawer onClose={() => setModal(null)} />}
      {modal === "import" && <ImportDialog onClose={() => setModal(null)} />}
    </div>
  );
}

type FolderMode = "all" | "include" | "exclude";
type MoviePick = { id: number; item: Located; movie?: MovieDetail; loading?: boolean };

function RandomMovieDialog({
  items, folderNames, onClose,
}: {
  items: Located[];
  folderNames: string[];
  onClose: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const resultLink = useRef<HTMLAnchorElement>(null);
  const request = useRef<AbortController | null>(null);
  const moviesById = useRef(new Map<number, MovieDetail>());
  const [picked, setPicked] = useState<MoviePick | null>(null);
  const [genre, setGenre] = useState("");
  const [folderMode, setFolderMode] = useState<FolderMode>("all");
  const [folders, setFolders] = useState<Set<string | null>>(() => new Set());
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");

  useEffect(() => {
    dialog.current?.showModal();
    return () => request.current?.abort();
  }, []);

  const pickedId = picked?.id;
  useEffect(() => {
    if (pickedId !== undefined) resultLink.current?.focus();
  }, [pickedId]);

  const { anime } = useUser();
  const candidatesById = new Map<number, Located>();
  for (const item of items) {
    if (item.type !== "movie" || item.completed) continue;
    if (folderMode === "include" && !folders.has(item.folder)) continue;
    if (folderMode === "exclude" && folders.has(item.folder)) continue;
    const id = tmdbIdOf(item);
    if (id !== null && Number.isSafeInteger(id) && id > 0) candidatesById.set(id, item);
  }

  function resetResult() {
    request.current?.abort();
    setPicked(null);
    setMessage("");
  }

  async function getMovie(id: number, signal: AbortSignal): Promise<MovieDetail> {
    const cached = moviesById.current.get(id);
    if (cached) return cached;
    if (anime) {
      const entry = candidatesById.get(id)!;
      const a = await getAnime(id, String(entry.animeSlug), signal);
      const movie = { title: a.title, genres: a.genres || [], overview: a.plot || "", runtime: a.episode_runtime, vote_average: Number(a.score) } as MovieDetail;
      moviesById.current.set(id, movie);
      return movie;
    }
    const response = await fetch(`/api/tmdb/movie/${id}`, {
      signal: AbortSignal.any([signal, AbortSignal.timeout(8_000)]),
    });
    if (!response.ok) throw new Error("Dettagli non disponibili");
    const movie: MovieDetail = await response.json();
    moviesById.current.set(id, movie);
    return movie;
  }

  async function pickMovie() {
    if (busy || !candidatesById.size) return;

    const candidates = [...candidatesById];
    for (let index = candidates.length - 1; index > 0; index--) {
      const other = Math.floor(Math.random() * (index + 1));
      [candidates[index], candidates[other]] = [candidates[other], candidates[index]];
    }
    const previousIndex = candidates.findIndex(([id]) => id === pickedId);
    if (previousIndex >= 0) candidates.push(...candidates.splice(previousIndex, 1));

    request.current?.abort();
    const controller = new AbortController();
    const { signal } = controller;
    request.current = controller;
    setMessage("");

    if (!genre) {
      const [id, item] = candidates[0];
      const cached = moviesById.current.get(id);
      setPicked({ id, item, movie: cached, loading: !cached });
      if (cached) return;

      try {
        const movie = await getMovie(id, signal);
        if (!signal.aborted) setPicked({ id, item, movie });
      } catch {
        if (!signal.aborted) setPicked({ id, item });
      }
      return;
    }

    setBusy(true);
    let incomplete = false;
    const batchSize = 6;
    const genreId = Number(genre);
    try {
      for (let offset = 0; offset < candidates.length; offset += batchSize) {
        const batch = candidates.slice(offset, offset + batchSize);
        const results = await Promise.allSettled(batch.map(([id]) => getMovie(id, signal)));
        if (signal.aborted) return;

        for (const [index, result] of results.entries()) {
          if (result.status === "rejected") {
            incomplete = true;
            continue;
          }
          if (result.value.genres.some((entry) => entry.id === genreId)) {
            const [id, item] = batch[index];
            setPicked({ id, item, movie: result.value });
            return;
          }
        }
      }

      setMessage(incomplete
        ? "Non è stato possibile verificare tutti i film. Riprova tra poco."
        : "Nessun film da guardare corrisponde al genere scelto.");
    } finally {
      if (!signal.aborted) setBusy(false);
    }
  }

  return (
    <dialog
      ref={dialog}
      aria-labelledby="random-movie-title"
      onClose={onClose}
      onCancel={() => request.current?.abort()}
      style={{
        padding: 0, border: 0, borderRadius: 24, background: "transparent", color: "var(--text)",
        width: "min(680px, calc(100% - 32px))", maxHeight: "calc(100% - 32px)",
      }}
    >
      <form className="dialog" style={{ width: "100%" }} onSubmit={(event) => {
        event.preventDefault();
        void pickMovie();
      }}>
        <div className="row" style={{ justifyContent: "space-between" }}>
          <h2 id="random-movie-title" style={{ fontSize: 22 }}>Scegli un film per me</h2>
          <button type="button" className="btn btn-sm" onClick={() => {
            request.current?.abort();
            dialog.current?.close();
          }}>Chiudi ✕</button>
        </div>

        <label className="row" style={{ justifyContent: "space-between" }}>
          Genere
          <select className="input" value={genre} disabled={busy} onChange={(event) => {
            setGenre(event.target.value);
            resetResult();
          }}>
            <option value="">Qualsiasi genere</option>
            {(anime ? animeGenres : GENRES.movie).map((entry) => <option key={entry.id} value={entry.id}>{entry.name}</option>)}
          </select>
        </label>

        <label className="row" style={{ justifyContent: "space-between" }}>
          Cartelle
          <select className="input" value={folderMode} disabled={busy} onChange={(event) => {
            setFolderMode(event.target.value as FolderMode);
            resetResult();
          }}>
            <option value="all">Tutta la lista</option>
            <option value="include">Solo quelle selezionate</option>
            <option value="exclude">Escludi quelle selezionate</option>
          </select>
        </label>

        {folderMode !== "all" && (
          <fieldset disabled={busy} style={{ border: 0, padding: 0 }}>
            <legend className="sr-only">Seleziona le cartelle</legend>
            <div className="row">
              {[null, ...folderNames].map((name) => (
                <label key={name === null ? "main" : `folder-${name}`} className="row" style={{ gap: 6 }}>
                  <input type="checkbox" checked={folders.has(name)} onChange={(event) => {
                    const checked = event.target.checked;
                    setFolders((previous) => {
                      const next = new Set(previous);
                      if (checked) next.add(name);
                      else next.delete(name);
                      return next;
                    });
                    resetResult();
                  }} />
                  {name ?? "Senza cartella"}
                </label>
              ))}
            </div>
          </fieldset>
        )}

        {!candidatesById.size && (
          <p className="muted" role="status">
            {folderMode === "include" && !folders.size
              ? "Seleziona almeno una cartella o la voce Senza cartella."
              : "Nessun film da guardare nelle cartelle scelte."}
          </p>
        )}
        {message && <p className="muted" role="status">{message}</p>}
        {picked && <RandomMovieResult picked={picked} linkRef={resultLink} />}
        <button type="submit" className={`btn ${picked ? "btn-outline" : "btn-primary"}`} disabled={busy || !candidatesById.size}>
          {busy ? "Cerco un film…" : picked ? "Pesca di nuovo" : "Pesca un film"}
        </button>
      </form>
    </dialog>
  );
}


function RandomMovieResult({
  picked, linkRef,
}: {
  picked: MoviePick;
  linkRef: RefObject<HTMLAnchorElement | null>;
}) {
  const { id, item, movie } = picked;
  const title = movie?.title || item.title;
  const poster = img(movie?.poster_path, "w342") || item.poster;
  const rating = Number(movie?.vote_average || item.rating);
  const facts = [
    yearOf(movie?.release_date || item.release_date) || (item.year && item.year !== "N/D" ? item.year : ""),
    formatRuntime(movie?.runtime),
  ].filter(Boolean);

  return (
    <Link
      ref={linkRef}
      href={item.animeSlug ? animeHref(item) : hrefFor("movie", id)}
      aria-label={`Apri la scheda di ${title}`}
      style={{
        display: "flex", flexWrap: "wrap", alignItems: "flex-start", gap: 18,
        border: "1px solid var(--line)", borderRadius: 18, background: "var(--bg)", padding: 16,
      }}
    >
      <div className="poster" style={{ width: "clamp(96px, 30vw, 148px)", flexShrink: 0 }}>
        <Poster src={poster} title={title} sizes="148px" />
      </div>
      <div style={{ flex: "1 1 200px", minWidth: 0, display: "grid", gap: 8 }}>
        <h3 style={{ margin: 0, fontSize: 24 }}>{title}</h3>
        {(facts.length > 0 || rating > 0) && (
          <p className="muted" style={{ margin: 0 }}>
            {facts.join(" · ")}
            {rating > 0 && <>{facts.length > 0 && " · "}<TmdbRating value={rating} source={item.animeSlug ? "AnimeUnity" : "TMDb"} /></>}
          </p>
        )}
        {!!movie?.genres?.length && (
          <div className="row" style={{ gap: 6 }}>
            {movie.genres.map((entry) => <span key={entry.id} className="tag">{entry.name}</span>)}
          </div>
        )}
        {item.folder && <p className="muted" style={{ margin: 0, fontSize: 13 }}>Nella cartella {item.folder}</p>}
        {picked.loading && <p className="muted" style={{ margin: 0 }} role="status">Carico la trama…</p>}
        {movie?.overview && <p style={{ margin: 0, lineHeight: 1.5 }}>{movie.overview}</p>}
        <span className="btn btn-primary btn-sm" style={{ justifySelf: "start" }}>Apri scheda →</span>
      </div>
    </Link>
  );
}

function CompletedDateEditor({ item, onSave }: {
  item: ListItem;
  onSave: (item: ListItem, date: string) => Promise<void>;
}) {
  const [editing, setEditing] = useState(false);
  const [date, setDate] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const original = completedDateOf(item);

  if (!editing) {
    return (
      <button type="button" className="btn btn-outline btn-xs" style={{ alignSelf: "flex-start" }}
        aria-label={`${original ? "Modifica" : "Aggiungi"} data di visione per ${item.title}`}
        onClick={() => {
          setDate(original);
          setError("");
          setEditing(true);
        }}>
        {original ? "Modifica data" : "Aggiungi data"}
      </button>
    );
  }

  return (
    <form className="row" style={{ gap: 6 }} onSubmit={async (event) => {
      event.preventDefault();
      if (saving || !date) return;
      setSaving(true);
      setError("");
      try {
        await onSave(item, date);
        setEditing(false);
      } catch (reason) {
        setError(reason instanceof Error ? reason.message : "Impossibile salvare la data.");
      } finally {
        setSaving(false);
      }
    }}>
      <input type="date" className="input" style={{ height: 36, padding: "0 8px", fontSize: 13 }}
        aria-label={`Data di visione di ${item.title}`} value={date} max={new Date().toLocaleDateString("sv-SE")}
        onChange={(event) => setDate(event.target.value)} required autoFocus disabled={saving} />
      <button type="submit" className="btn btn-primary btn-xs" disabled={saving || !date || date === original}>Salva</button>
      <button type="button" className="btn btn-outline btn-xs" disabled={saving} onClick={() => setEditing(false)}>Annulla</button>
      {error && <span className="muted" role="status" style={{ fontSize: 13 }}>{error}</span>}
    </form>
  );
}

function BackupDrawer({ onClose }: { onClose: () => void }) {
  const { user, data, restore, manualBackup, backupKey } = useUser();
  const [list, setList] = useState<Backup[]>([]);
  const [confirmIdx, setConfirmIdx] = useState<number | null>(null);
  const [msg, setMsg] = useState("");
  const refresh = () => {
    if (user) setList(loadBackups(backupKey));
  };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(refresh, [user]);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const doRestore = async (b: { list: ListItem[]; folders?: Record<string, ListItem[]> }) => {
    try {
      await restore(b.list, b.folders ?? {});
      setMsg("Backup ripristinato.");
      setConfirmIdx(null);
      refresh();
    } catch {
      setMsg("Ripristino non riuscito.");
    }
  };

  return (
    <div className="overlay right" role="dialog" aria-modal="true" aria-label="Storico backup" onClick={onClose}>
      <div className="drawer" onClick={(e) => e.stopPropagation()}>
        <div className="row" style={{ justifyContent: "space-between" }}>
          <h2 style={{ fontSize: 22 }}>Storico backup</h2>
          <button className="btn btn-sm" onClick={onClose}>Chiudi ✕</button>
        </div>
        <p className="muted" style={{ margin: 0, fontSize: 14, lineHeight: 1.5 }}>Prima di ogni modifica alla lista viene salvata una copia in questo browser. Si tengono le ultime 50.</p>
        <div className="row">
          <button className="btn btn-primary btn-sm" onClick={() => {
            manualBackup();
            const latest = user ? loadBackups(backupKey)[0] : null;
            if (latest) downloadJson(latest, `backup_manual_${new Date().toISOString().replace(/[:.]/g, "-").slice(0, 19)}.json`);
            refresh();
          }}>Crea e scarica un backup</button>
          <label className="btn btn-outline btn-sm" style={{ cursor: "pointer" }}>
            Ripristina da file
            <input type="file" accept=".json,application/json" className="sr-only" onChange={async (e) => {
              const file = e.target.files?.[0];
              e.target.value = "";
              if (!file) return;
              try {
                const json = JSON.parse(await file.text());
                if (!Array.isArray(json.list)) throw new Error();
                if (confirm(`Ripristinare il backup del file "${file.name}"?\nSostituirà completamente la lista attuale.`)) await doRestore(json);
              } catch {
                setMsg("File non valido: serve un backup .json di KitsuStream.");
              }
            }} />
          </label>
        </div>
        {msg && <div className="success" role="status">{msg}</div>}
        {data && <div className="muted" style={{ fontSize: 13 }}>Ora: {data.list.length + Object.values(data.folders ?? {}).flat().length} elementi · {Object.keys(data.folders ?? {}).length} cartelle</div>}
        {list.length === 0 && <div className="muted">Nessun backup in questo browser.</div>}
        {list.map((b, idx) => (
          <div key={b.version + "-" + idx} className="backup">
            <div className="row" style={{ justifyContent: "space-between", flexWrap: "nowrap", alignItems: "flex-start" }}>
              <strong style={{ fontSize: 14 }}>{b.description}</strong>
              <span className="muted" style={{ fontSize: 12, whiteSpace: "nowrap" }}>{formatDate(b.exportedAt, { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}</span>
            </div>
            <span className="muted" style={{ fontSize: 12 }}>{b.totalItems} elementi · {Object.keys(b.folders ?? {}).length} cartelle</span>
            {confirmIdx === idx ? (
              <div className="row" style={{ gap: 8, fontSize: 13, color: "var(--accent-soft)" }}>
                Sostituisce tutta la lista attuale. Confermi?
                <button className="btn btn-primary btn-xs" onClick={() => doRestore(b)}>Sì, ripristina</button>
                <button className="btn btn-xs" onClick={() => setConfirmIdx(null)}>Annulla</button>
              </div>
            ) : (
              <div className="row" style={{ gap: 8 }}>
                <button className="btn btn-outline btn-xs" onClick={() => setConfirmIdx(idx)}>Ripristina</button>
                <button className="btn btn-outline btn-xs" onClick={() => downloadJson(b, `backup_${b.exportedAt.replace(/[:.]/g, "-").slice(0, 19)}_v${b.version}.json`)}>Scarica .json</button>
                <button className="btn btn-xs" style={{ background: "transparent", color: "var(--muted)" }} onClick={() => user && confirm("Eliminare questo backup?") && (deleteBackup(backupKey, idx), refresh())}>Elimina</button>
              </div>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}

function ImportDialog({ onClose }: { onClose: () => void }) {
  const { importItems, anime } = useUser();
  const [status, setStatus] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);

  const handle = async (file: File, kind: "movies" | "series") => {
    setBusy(true);
    const set = (s: string) => setStatus((st) => ({ ...st, [kind]: s }));
    try {
      const rows = parseTvTime(JSON.parse(await file.text()), kind);
      if (!rows.length) return set("Nessun contenuto completato trovato nel file.");
      const items = await (anime ? importAnime : convertTvTime)(rows, kind, (d, t) => set(`Cerco i titoli su ${anime ? "AnimeUnity" : "TMDB"} (${d}/${t})…`));
      const added = await importItems(items, `${kind === "movies" ? "film" : "serie"} completati da TV Time`);
      set(`Importati ${added} ${kind === "movies" ? "film" : "serie"} tra i Completati (${items.length - added} erano già in lista).${anime ? " Senza corrispondenza certa: " + (rows.length - items.length) : ""}`);
    } catch (e) {
      console.error(e);
      set("File non valido o errore durante l'importazione.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="overlay" role="dialog" aria-modal="true" aria-label="Importa da TV Time" onClick={() => !busy && onClose()}>
      <div className="dialog" onClick={(e) => e.stopPropagation()}>
        <div className="row" style={{ justifyContent: "space-between" }}>
          <h2 style={{ fontSize: 22 }}>Importa da TV Time</h2>
          <button className="icon-btn" style={{ background: "var(--surface-2)" }} aria-label="Chiudi" onClick={onClose} disabled={busy}>✕</button>
        </div>
        <ol style={{ margin: 0, paddingLeft: 20, fontSize: 14, lineHeight: 1.7, color: "var(--soft)" }}>
          <li>Esporta i tuoi dati da TV Time.</li>
          <li>Carica qui i file <strong>tvtime-movies-….json</strong> e <strong>tvtime-series-….json</strong>.</li>
          <li>I titoli visti finiscono tra i Completati.</li>
        </ol>
        {(["movies", "series"] as const).map((k) => (
          <div key={k} className="backup" style={{ background: "var(--bg)" }}>
            <label className="btn btn-outline btn-sm" style={{ cursor: busy ? "wait" : "pointer", alignSelf: "flex-start" }}>
              {k === "movies" ? "Scegli il file dei film" : "Scegli il file delle serie"}
              <input type="file" accept=".json,application/json" className="sr-only" disabled={busy} onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) handle(f, k); }} />
            </label>
            {status[k] && <span role="status" style={{ fontSize: 14 }}>{status[k]}</span>}
          </div>
        ))}
      </div>
    </div>
  );
}
