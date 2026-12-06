"use client";

import Link from "next/link";
import { collection, deleteDoc, doc, onSnapshot, setDoc } from "firebase/firestore";
import { useEffect, useState, type FormEvent } from "react";
import { db } from "@/lib/firebase";
import { useUser } from "./UserProvider";

interface MoviePosition {
  id: number;
  title: string;
  poster: string | null;
  seconds: number;
  timestamp: number;
}

function positions(uid: string) {
  return collection(db(), "users", uid, "movieProgress");
}

function readPosition(id: string, value: Record<string, unknown> | undefined): MoviePosition | null {
  const movieId = Number(id);
  if (!Number.isSafeInteger(movieId) || movieId < 1 || !value) return null;
  const { title, poster, seconds, timestamp } = value;
  if (typeof title !== "string" || typeof seconds !== "number" || !Number.isSafeInteger(seconds) || seconds < 1) return null;
  return { id: movieId, title, poster: typeof poster === "string" ? poster : null, seconds, timestamp: typeof timestamp === "number" && Number.isFinite(timestamp) ? timestamp : 0 };
}

export function parseMoviePosition(input: string): number | null {
  const value = input.trim();
  if (!/^\d+(?::[0-5]\d){0,2}$/.test(value)) return null;
  const parts = value.split(":").map(Number);
  const seconds = parts.length === 1 ? parts[0] * 60 : parts.reduce((total, part) => total * 60 + part, 0);
  return Number.isSafeInteger(seconds) && seconds > 0 ? seconds : null;
}

export function formatMoviePosition(seconds: number) {
  const minutes = Math.floor(seconds / 60);
  const remainder = String(seconds % 60).padStart(2, "0");
  if (minutes < 60) return `${minutes}:${remainder}`;
  return `${Math.floor(minutes / 60)}:${String(minutes % 60).padStart(2, "0")}:${remainder}`;
}

export function useMoviePositions(uid: string | undefined) {
  const [result, setResult] = useState<{ uid: string; movies: MoviePosition[] } | null>(null);
  useEffect(() => {
    if (!uid) return;
    return onSnapshot(positions(uid), (snapshot) => {
      const movies = snapshot.docs.flatMap((entry) => {
        const movie = readPosition(entry.id, entry.data());
        return movie ? [movie] : [];
      });
      setResult({ uid, movies });
    }, () => setResult({ uid, movies: [] }));
  }, [uid]);
  return uid ? (result?.uid === uid ? result.movies : null) : [];
}

export function MovieProgress({ id, title, poster }: { id: number; title: string; poster: string | null }) {
  const { ready, user } = useUser();
  const uid = user?.uid;
  if (!ready) return null;
  if (!uid) {
    return <Link href="/accedi" className="btn btn-outline btn-sm" style={{ alignSelf: "flex-start" }}>Accedi per salvare il minutaggio</Link>;
  }
  return <MovieProgressForm key={`${uid}/${id}`} uid={uid} id={id} title={title} poster={poster} />;
}

function MovieProgressForm({ uid, id, title, poster }: { uid: string; id: number; title: string; poster: string | null }) {
  const [saved, setSaved] = useState<MoviePosition | null>(null);
  const [editing, setEditing] = useState(false);
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");

  useEffect(() => onSnapshot(doc(positions(uid), String(id)), (snapshot) => {
    setSaved(readPosition(snapshot.id, snapshot.data()));
  }, () => setMessage("Minutaggio salvato non disponibile.")), [uid, id]);

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;

    const seconds = parseMoviePosition(input);
    if (seconds === null) {
      setMessage("Inserisci un minutaggio valido, per esempio 42:15 o 1:02:30.");
      return;
    }

    setBusy(true);
    setMessage("");
    try {
      await setDoc(doc(positions(uid), String(id)), { title, poster, seconds, timestamp: Date.now() });
      setEditing(false);
      setMessage("Minutaggio salvato.");
    } catch {
      setMessage("Non è stato possibile salvare il minutaggio. Riprova.");
    } finally {
      setBusy(false);
    }
  }

  async function remove() {
    if (busy) return;
    setBusy(true);
    setMessage("");
    try {
      await deleteDoc(doc(positions(uid), String(id)));
      setInput("");
      setEditing(false);
      setMessage("Minutaggio rimosso.");
    } catch {
      setMessage("Non è stato possibile rimuovere il minutaggio. Riprova.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div style={{ display: "grid", gap: 8 }}>
      <div className="row">
        {saved && <span className="tag">Riprendi da {formatMoviePosition(saved.seconds)}</span>}
        {!editing && (
          <button type="button" className="btn btn-outline btn-sm" onClick={() => {
            setInput(saved ? formatMoviePosition(saved.seconds) : "");
            setMessage("");
            setEditing(true);
          }}>
            {saved ? "Modifica minutaggio" : "Salva minutaggio"}
          </button>
        )}
      </div>
      {editing && (
        <form className="row" onSubmit={(event) => void save(event)}>
          <label htmlFor="movie-position" className="sr-only">Punto di ripresa</label>
          <input
            id="movie-position"
            className="input"
            style={{ width: 144, height: 40 }}
            autoFocus
            autoComplete="off"
            placeholder="Es. 42:15"
            value={input}
            onChange={(event) => setInput(event.target.value)}
            disabled={busy}
          />
          <button type="submit" className="btn btn-primary btn-sm" disabled={busy}>Salva punto</button>
          <button type="button" className="btn btn-outline btn-sm" disabled={busy} onClick={() => {
            setEditing(false);
            setMessage("");
          }}>Annulla</button>
          {saved && <button type="button" className="btn btn-sm" disabled={busy} onClick={() => void remove()}>Rimuovi punto</button>}
        </form>
      )}
      <span className="muted" role="status" style={{ fontSize: 13 }}>{message}</span>
    </div>
  );
}
