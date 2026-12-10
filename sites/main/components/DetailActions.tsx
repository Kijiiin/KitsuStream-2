"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import type { ListItem } from "@/lib/types";
import { CheckIcon, PlayIcon } from "./Icons";
import { SaveHeart } from "./SaveHeart";
import { recordRecentDetail } from "./RecentDetails";
import { useUser } from "./UserProvider";

/** Bottoni della scheda: trailer, salva, visto, cartella, voto. */
export function DetailActions({ item, trailerKey, trailerTitle, showSeen = true }: { item: ListItem; trailerKey?: string | null; trailerTitle?: string; showSeen?: boolean }) {
  const { user, find, toggleSaved, setCompleted, moveItems, data, setRating } = useUser();
  const router = useRouter();
  const [trailer, setTrailer] = useState(false);
  const [folderOpen, setFolderOpen] = useState(false);
  const popRef = useRef<HTMLDivElement>(null);
  const saved = find(item.type, item.id);
  const source = item.type === "movie" ? "Dettaglio Film" : "Dettaglio Serie";
  const folders = Object.keys(data?.folders ?? {});
  const rating = data?.ratings?.[`${item.type}_${item.id}`] ?? 0;

  const { id, type, title, poster, year } = item;
  useEffect(() => {
    if (typeof id === "number") recordRecentDetail({ id, type, title, poster, year });
  }, [id, type, title, poster, year]);

  useEffect(() => {
    if (!trailer) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setTrailer(false);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [trailer]);

  useEffect(() => {
    if (!folderOpen) return;
    const close = (e: MouseEvent) => !popRef.current?.contains(e.target as Node) && setFolderOpen(false);
    document.addEventListener("click", close);
    return () => document.removeEventListener("click", close);
  }, [folderOpen]);

  const needLogin = () => {
    if (user) return false;
    router.push("/accedi");
    return true;
  };

  const run = async (fn: () => Promise<unknown>) => {
    try {
      await fn();
    } catch (e) {
      console.error(e);
      alert("Operazione non riuscita. Riprova.");
    }
  };

  const toggleSeen = () =>
    !needLogin() &&
    run(async () => {
      if (!saved) {
        await toggleSaved({ ...item, completed: true, completedDate: new Date().toISOString().slice(0, 10), watched_at: new Date().toISOString() }, source);
      } else {
        await setCompleted([item], !saved.completed, source);
      }
    });

  const moveTo = (folder: string | null) =>
    !needLogin() &&
    run(async () => {
      setFolderOpen(false);
      if (!saved) await toggleSaved(item, source);
      await moveItems([item], folder);
    });

  return (
    <>
      <div className="row" style={{ gap: 12, paddingTop: 6 }}>
        {trailerKey && (
          <button className="btn btn-primary" onClick={() => setTrailer(true)}>
            <PlayIcon /> Guarda il trailer
          </button>
        )}
        <SaveHeart item={item} big source={source} />
        {showSeen && (
          <button className={`btn btn-outline${saved?.completed ? " btn-ok" : ""}`} aria-pressed={!!saved?.completed} onClick={toggleSeen}>
            <CheckIcon size={18} /> {saved?.completed ? "Visto" : "Segna come visto"}
          </button>
        )}
        <div style={{ position: "relative" }} ref={popRef}>
          <button className="btn btn-outline" aria-expanded={folderOpen} onClick={() => !needLogin() && setFolderOpen((o) => !o)} style={{ fontWeight: 500 }}>
            {saved?.folder ? `Cartella: ${saved.folder}` : "Sposta in cartella"} ▾
          </button>
          {folderOpen && (
            <div className="popover">
              {folders.length === 0 && <span className="muted" style={{ padding: "10px 12px", fontSize: 13 }}>Nessuna cartella. Creane una in La mia lista.</span>}
              {folders.map((f) => (
                <button key={f} aria-pressed={saved?.folder === f} onClick={() => moveTo(f)}>{f}</button>
              ))}
              {saved?.folder && <button onClick={() => moveTo(null)}>Togli dalla cartella</button>}
            </div>
          )}
        </div>
      </div>

      {user && (
        <div className="row" style={{ gap: 12 }}>
          <span className="muted" style={{ fontSize: 14 }}>Il tuo voto</span>
          <div className="stars" role="group" aria-label="Il tuo voto">
            {[1, 2, 3, 4, 5].map((n) => (
              <button key={n} className={n <= rating ? "on" : ""} aria-label={`${n} stelle su 5`} aria-pressed={rating === n} onClick={() => run(() => setRating(item.type, Number(item.id), rating === n ? 0 : n))}>★</button>
            ))}
          </div>
          <span style={{ fontSize: 14, fontWeight: 600, color: "var(--accent-soft)" }}>{rating ? `${rating} / 5` : "Non ancora votato"}</span>
        </div>
      )}

      {trailer && trailerKey && (
        <div className="overlay" role="dialog" aria-modal="true" aria-label="Trailer" onClick={() => setTrailer(false)}>
          <div className="video" onClick={(e) => e.stopPropagation()}>
            <div className="row" style={{ justifyContent: "space-between" }}>
              <strong style={{ fontFamily: "var(--font-display)", fontSize: 20 }}>{trailerTitle ?? "Trailer"}</strong>
              <button className="btn btn-sm" onClick={() => setTrailer(false)} autoFocus>Chiudi ✕</button>
            </div>
            <iframe
              src={`https://www.youtube-nocookie.com/embed/${trailerKey}?autoplay=1&rel=0`}
              title={trailerTitle ?? "Trailer"}
              allow="autoplay; encrypted-media; picture-in-picture"
              allowFullScreen
            />
          </div>
        </div>
      )}
    </>
  );
}
