"use client";

import Link from "next/link";
import { collection, doc, onSnapshot, setDoc } from "firebase/firestore";
import { useEffect, useState, type FormEvent, type ReactNode } from "react";
import { db } from "@/lib/firebase";
import { WatchButton } from "./WatchButton";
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
  const value = input.trim().replaceAll(".", ":");
  if (!/^\d+(?::[0-5]\d){0,2}$/.test(value)) return null;
  const parts = value.split(":").map(Number);
  const seconds = parts.length === 1 ? parts[0] * 60 : parts.reduce((total, part) => total * 60 + part, 0);
  return Number.isSafeInteger(seconds) && seconds > 0 ? seconds : null;
}

export function formatMoviePosition(seconds: number) {
  const minutes = Math.floor(seconds / 60);
  const remainder = String(seconds % 60).padStart(2, "0");
  if (minutes < 60) return `${minutes}.${remainder}`;
  return `${Math.floor(minutes / 60)}.${String(minutes % 60).padStart(2, "0")}.${remainder}`;
}

type StoredPositions = Record<string, Record<string, unknown> | null>;

function profile(uid: string) {
  return doc(db(), "users", uid);
}

function storePosition(uid: string, id: number, value: Omit<MoviePosition, "id"> | null) {
  return setDoc(profile(uid), { moviePositions: { [String(id)]: value } }, { merge: true });
}

export function removeMoviePosition(uid: string, id: number) {
  return storePosition(uid, id, null);
}

function positionError(error: unknown, action: "salvare" | "rimuovere") {
  const code = error && typeof error === "object" && "code" in error ? error.code : "";
  if (code === "permission-denied") {
    return "Firestore ha negato l’accesso al profilo (permission-denied).";
  }
  if (code === "unauthenticated") {
    return "Sessione scaduta. Accedi di nuovo e riprova.";
  }
  if (code === "unavailable") {
    return "Firestore non è raggiungibile. Controlla la connessione e riprova.";
  }
  return `Non è stato possibile ${action} il minutaggio. Riprova.`;
}

function useMoviePositionRecords(uid: string | undefined, id?: number) {
  const cacheKey = uid ? `${uid}/${id ?? "all"}` : "";
  const [current, setCurrent] = useState<{ cacheKey: string; positions: StoredPositions } | null>(null);
  const [legacy, setLegacy] = useState<{ cacheKey: string; positions: StoredPositions } | null>(null);

  useEffect(() => {
    if (!uid) return;

    const stopProfile = onSnapshot(profile(uid), (snapshot) => {
      const data = snapshot.data()?.moviePositions;
      const positions = data && typeof data === "object" && !Array.isArray(data) ? data as StoredPositions : {};
      setCurrent({ cacheKey, positions });
    }, () => setCurrent({ cacheKey, positions: {} }));

    // I punti creati dalla prima versione restano disponibili anche dopo l'aggiornamento.
    const unavailable = () => setLegacy({ cacheKey, positions: {} });
    const stopLegacy = id === undefined
      ? onSnapshot(positions(uid), (snapshot) => {
          setLegacy({ cacheKey, positions: Object.fromEntries(snapshot.docs.map((entry) => [entry.id, entry.data()])) });
        }, unavailable)
      : onSnapshot(doc(positions(uid), String(id)), (snapshot) => {
          const value = snapshot.data();
          setLegacy({ cacheKey, positions: value ? { [snapshot.id]: value } : {} });
        }, unavailable);

    return () => {
      stopProfile();
      stopLegacy();
    };
  }, [uid, id, cacheKey]);

  if (!uid) return [];
  const profilePositions = current?.cacheKey === cacheKey ? current.positions : null;
  const legacyPositions = legacy?.cacheKey === cacheKey ? legacy.positions : null;
  if (!profilePositions) return null;

  const hasSavedPosition = id === undefined
    ? Object.values(profilePositions).some(Boolean)
    : Object.hasOwn(profilePositions, String(id));
  if (!legacyPositions && !hasSavedPosition) return null;

  // Un valore null nel profilo rimuove anche un eventuale punto della prima versione.
  const merged = { ...legacyPositions, ...profilePositions };
  const entries = id === undefined ? Object.entries(merged) : [[String(id), merged[String(id)]]] as const;
  return entries.flatMap(([movieId, value]) => {
    const position = readPosition(movieId, value ?? undefined);
    return position ? [position] : [];
  });
}

export function useMoviePositions(uid: string | undefined) {
  return useMoviePositionRecords(uid);
}

interface MovieProgressProps {
  id: number;
  title: string;
  poster: string | null;
  children: ReactNode;
}

export function MovieProgress({ id, title, poster, children }: MovieProgressProps) {
  const { ready, user } = useUser();
  const uid = user?.uid;
  if (!ready || !uid) {
    return (
      <>
        <div className="row" style={{ gap: 12 }}>
          <WatchButton kind="movie" tmdbId={id} />
          {children}
        </div>
        {ready && <Link href="/accedi" className="btn btn-outline btn-sm" style={{ alignSelf: "flex-start" }}>Accedi per salvare il minutaggio</Link>}
      </>
    );
  }
  return <MovieProgressForm key={`${uid}/${id}`} uid={uid} id={id} title={title} poster={poster}>{children}</MovieProgressForm>;
}

function MovieProgressForm({ uid, id, title, poster, children }: MovieProgressProps & { uid: string }) {
  const records = useMoviePositionRecords(uid, id);
  const saved = records?.[0];
  const [editing, setEditing] = useState(false);
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");


  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;

    const seconds = parseMoviePosition(input);
    if (seconds === null) {
      setMessage("Inserisci un minutaggio valido, per esempio 42.15 o 1.02.30.");
      return;
    }

    setBusy(true);
    setMessage("");
    try {
      const position = { title, poster, seconds, timestamp: Date.now() };
      await storePosition(uid, id, position);
      setEditing(false);
      setMessage("Minutaggio salvato.");
    } catch (error) {
      setMessage(positionError(error, "salvare"));
    } finally {
      setBusy(false);
    }
  }

  async function remove() {
    if (busy) return;
    setBusy(true);
    setMessage("");
    try {
      await removeMoviePosition(uid, id);
      setInput("");
      setEditing(false);
      setMessage("Minutaggio rimosso.");
    } catch (error) {
      setMessage(positionError(error, "rimuovere"));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div style={{ display: "grid", gap: 8 }}>
      <div className="row" style={{ gap: 12 }}>
        <WatchButton
          kind="movie"
          tmdbId={id}
          tracking={{ title, poster }}
          startAt={saved?.seconds}
          label={saved ? `Riprendi da ${formatMoviePosition(saved.seconds)}` : undefined}
          disabled={records === null || busy}
        />
        {children}
      </div>
      {(saved || !editing) && (
        <div className="row">
          {saved ? (
            <button type="button" className="btn btn-outline btn-sm" disabled={busy} onClick={() => void remove()}>
              Rimuovi punto
            </button>
          ) : (
            <button type="button" className="btn btn-outline btn-sm" disabled={records === null || busy} onClick={() => {
              setInput("");
              setMessage("");
              setEditing(true);
            }}>
              Salva minutaggio
            </button>
          )}
        </div>
      )}
      {!saved && editing && (
        <form className="row" onSubmit={(event) => void save(event)}>
          <label htmlFor="movie-position" className="sr-only">Punto di ripresa</label>
          <input
            id="movie-position"
            className="input"
            style={{ width: 144, height: 40 }}
            autoFocus
            autoComplete="off"
            placeholder="Es. 42.15" aria-describedby="movie-position-format"
            value={input}
            onChange={(event) => setInput(event.target.value)}
            disabled={busy}
          />
          <button type="submit" className="btn btn-primary btn-sm" disabled={busy}>Salva punto</button>
          <button type="button" className="btn btn-outline btn-sm" disabled={busy} onClick={() => {
            setEditing(false);
            setMessage("");
          }}>Annulla</button>
          <span id="movie-position-format" className="muted" style={{ fontSize: 13, flexBasis: "100%" }}>Usa minuti interi, minuti.secondi o ore.minuti.secondi.</span>
        </form>
      )}
      <span className={message ? "muted" : "sr-only"} role="status" style={{ fontSize: 13 }}>{message}</span>
    </div>
  );
}
