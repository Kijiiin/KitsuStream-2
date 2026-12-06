"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { CheckIcon } from "@/components/Icons";
import { Poster } from "@/components/MediaCard";
import { useUser, type Located } from "@/components/UserProvider";
import { deleteBackup, downloadJson, loadBackups, type Backup } from "@/lib/backup";
import { formatDate, formatRating, hrefFor, tmdbIdOf } from "@/lib/format";
import { convertTvTime, parseTvTime } from "@/lib/tvtime";
import type { ListItem, MediaType } from "@/lib/types";

type Sort = "added" | "title" | "date" | "rating";
type Key = { id: number | string; type: MediaType };
const keyOf = (i: Key) => `${i.type}_${i.id}`;
const COLORS = ["#F2A65A", "#8AA8FF", "#E57BA8", "#9FE3C1", "#FFC2A1", "#B9A8FF", "#F2D27A"];

export default function ListaPage() {
  const u = useUser();
  const { ready, user, items, data } = u;
  const [folder, setFolder] = useState<string | null>(null);
  const [tab, setTab] = useState<"todo" | "done">("todo");
  const [kind, setKind] = useState<"all" | MediaType>("all");
  const [sort, setSort] = useState<Sort>("added");
  const [selecting, setSelecting] = useState(false);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [adding, setAdding] = useState(false);
  const [newFolder, setNewFolder] = useState("");
  const [modal, setModal] = useState<null | "backup" | "import">(null);

  useEffect(() => {
    if (new URLSearchParams(window.location.search).get("backup")) setModal("backup");
  }, []);

  const folderNames = Object.keys(data?.folders ?? {});
  const color = (name: string | null) => (name ? COLORS[folderNames.indexOf(name) % COLORS.length] : "var(--dim)");

  const inTab = items.filter((i) => (tab === "done") === !!i.completed);
  const visible = useMemo(() => {
    const num = (v: unknown) => (typeof v === "number" ? v : Number(v) || 0);
    const dateOf = (i: ListItem) => String(i.release_date || i.first_air_date || i.year || "");
    const list = inTab.filter((i) => (folder === null || i.folder === folder) && (kind === "all" || i.type === kind));
    const sorters: Record<Sort, (a: Located, b: Located) => number> = {
      added: tab === "done" ? (a, b) => String(b.completedDate ?? "").localeCompare(String(a.completedDate ?? "")) : (a, b) => num(b.addedAt) - num(a.addedAt),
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

  if (!ready) return <div className="container page"><p className="muted">Caricamento…</p></div>;
  if (!user)
    return (
      <div className="container page">
        <div className="empty">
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
          <span className="muted" style={{ fontSize: 14 }}>{todoN} da guardare · {doneN} completati · {folderNames.length} cartelle</span>
        </div>
        <div className="row">
          <button className="btn btn-outline btn-sm" onClick={() => setModal("import")}>Importa da TV Time</button>
          <button className="btn btn-sm" onClick={() => setModal("backup")}>Storico backup</button>
        </div>
      </div>

      <div className="split">
        <aside aria-label="Cartelle">
          <div className="side-label">CARTELLE</div>
          <button className="side-btn" aria-pressed={folder === null} onClick={() => setFolder(null)}>
            <span className="swatch" style={{ background: "var(--text)" }} />Tutti<span className="count">{inTab.length}</span>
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
                onClick={() => confirm(`Eliminare la cartella "${f}"? I contenuti torneranno nella lista principale.`) && run(async () => { await u.deleteFolder(f); if (folder === f) setFolder(null); })}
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
              <Link href="/" className="btn btn-primary btn-sm">Scopri qualcosa da vedere</Link>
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
                        <Link href={hrefFor(i.type, tid)} className="poster" aria-label={i.title}><Poster src={i.poster} title={i.title} sizes="180px" /></Link>
                      ) : (
                        <div className="poster"><Poster src={i.poster} title={i.title} sizes="180px" /></div>
                      )}
                      {i.rating ? <span className="score">★ {formatRating(Number(i.rating))}</span> : null}
                      {selecting && <span className="sel-box" aria-hidden="true" data-on={sel}>{sel ? "✓" : ""}</span>}
                    </div>
                    <div className="card-foot" style={{ alignItems: "flex-start" }}>
                      <div style={{ minWidth: 0, display: "flex", flexDirection: "column", gap: 2 }}>
                        <span className="card-title" title={i.title}>{i.title}</span>
                        <span className="card-sub" style={{ display: "flex", alignItems: "center", gap: 6 }}>
                          <span className="swatch" style={{ background: color(i.folder), width: 8, height: 8 }} />
                          {i.year ?? "—"} · {i.type === "tv" ? "Serie TV" : "Film"}
                        </span>
                        {i.completed && i.completedDate && <span className="card-sub">Visto il {formatDate(String(i.completedDate))}</span>}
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
                  </div>
                );
              })}
            </div>
          )}
        </section>
      </div>

      {modal === "backup" && <BackupDrawer onClose={() => setModal(null)} />}
      {modal === "import" && <ImportDialog onClose={() => setModal(null)} />}
    </div>
  );
}

function BackupDrawer({ onClose }: { onClose: () => void }) {
  const { user, data, restore, manualBackup } = useUser();
  const [list, setList] = useState<Backup[]>([]);
  const [confirmIdx, setConfirmIdx] = useState<number | null>(null);
  const [msg, setMsg] = useState("");
  const refresh = () => {
    if (user) setList(loadBackups(user.uid));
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
            const latest = user ? loadBackups(user.uid)[0] : null;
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
                <button className="btn btn-xs" style={{ background: "transparent", color: "var(--muted)" }} onClick={() => user && confirm("Eliminare questo backup?") && (deleteBackup(user.uid, idx), refresh())}>Elimina</button>
              </div>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}

function ImportDialog({ onClose }: { onClose: () => void }) {
  const { importItems } = useUser();
  const [status, setStatus] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);

  const handle = async (file: File, kind: "movies" | "series") => {
    setBusy(true);
    const set = (s: string) => setStatus((st) => ({ ...st, [kind]: s }));
    try {
      const rows = parseTvTime(JSON.parse(await file.text()), kind);
      if (!rows.length) return set("Nessun contenuto completato trovato nel file.");
      const items = await convertTvTime(rows, kind, (d, t) => set(`Cerco i titoli su TMDB (${d}/${t})…`));
      const added = await importItems(items, `${kind === "movies" ? "film" : "serie"} completati da TV Time`);
      set(`Importati ${added} ${kind === "movies" ? "film" : "serie"} tra i Completati (${items.length - added} erano già in lista).`);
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
