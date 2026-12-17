"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import {
  createUserWithEmailAndPassword,
  onAuthStateChanged,
  signInWithEmailAndPassword,
  signOut,
  type User,
} from "firebase/auth";
import { deleteDoc, doc, getDoc, onSnapshot, runTransaction, setDoc } from "firebase/firestore";
import { auth, db, firebaseConfigured } from "@/lib/firebase";
import { saveBackup, type BackupAction } from "@/lib/backup";
import { useDesktopProgress } from "@/lib/desktop-progress";
import { formatDate, sameItem } from "@/lib/format";
import type { ListItem, MediaType, TvProgress, UserDoc } from "@/lib/types";

/** Un elemento della lista con la cartella in cui si trova (null = lista principale). */
export interface Located extends ListItem {
  folder: string | null;
}

interface Store {
  list: ListItem[];
  folders: Record<string, ListItem[]>;
  ratings: Record<string, number>;
}

interface Ctx {
  anime: boolean;
  backupKey: string;
  configured: boolean;
  ready: boolean;
  user: User | null;
  username: string;
  data: UserDoc | null;
  items: Located[];
  find: (type: MediaType, id: number | string) => Located | undefined;
  login: (email: string, password: string) => Promise<void>;
  register: (username: string, email: string, password: string) => Promise<void>;
  logout: () => Promise<void>;
  toggleSaved: (item: ListItem, source?: string) => Promise<boolean>;
  setCompleted: (items: { id: number | string; type: MediaType }[], completed: boolean, source?: string) => Promise<void>;
  setCompletedDate: (item: ListItem, date: string) => Promise<void>;
  moveItems: (items: { id: number | string; type: MediaType }[], folder: string | null) => Promise<void>;
  removeItems: (items: { id: number | string; type: MediaType }[]) => Promise<void>;
  createFolder: (name: string) => Promise<void>;
  deleteFolder: (name: string) => Promise<void>;
  setRating: (type: MediaType, id: number, value: number) => Promise<void>;
  importItems: (items: ListItem[], label: string) => Promise<number>;
  restore: (list: ListItem[], folders: Record<string, ListItem[]>) => Promise<void>;
  manualBackup: () => void;
  getProgress: (tvId: number) => Promise<TvProgress | null>;
  setProgress: (tvId: number, title: string, p: { season: number; episode: number } | null) => Promise<void>;
}

const UserContext = createContext<Ctx | null>(null);

export function useUser() {
  const ctx = useContext(UserContext);
  if (!ctx) throw new Error("useUser va usato dentro <UserProvider>");
  return ctx;
}

const label = (i: { title?: string; type: MediaType }) => `"${i.title ?? "elemento"}" (${i.type === "movie" ? "Film" : "Serie TV"})`;

export function UserProvider({ children }: { children: React.ReactNode }) {
  const [ready, setReady] = useState(!firebaseConfigured);
  const [user, setUser] = useState<User | null>(null);
  const [data, setData] = useState<UserDoc | null>(null);

  useEffect(() => {
    if (!firebaseConfigured) return;
    let unsubDoc: (() => void) | undefined;
    const unsubAuth = onAuthStateChanged(auth(), (u) => {
      setUser(u);
      unsubDoc?.();
      unsubDoc = undefined;
      if (!u) {
        setData(null);
        setReady(true);
        return;
      }
      unsubDoc = onSnapshot(doc(db(), "users", u.uid), (snap) => {
        const d = snap.data() as Partial<UserDoc> | undefined;
        setData({ list: [], folders: {}, ratings: {}, ...d } as UserDoc);
        setReady(true);
      });
    });
    return () => {
      unsubDoc?.();
      unsubAuth();
    };
  }, []);

  useDesktopProgress(user?.uid);

  return <LibraryScope {...{ready, user, data}}>{children}</LibraryScope>;
}

// The original document stays in place. Anime has its own list, folders and ratings.
export function AnimeLibrary({ children }: { children: React.ReactNode }) {
  const account = useUser();
  const uid = account.user?.uid;
  const [snapshot, setSnapshot] = useState<{uid: string; data: UserDoc | null} | null>(null);
  useEffect(() => {
    if (!uid) { setSnapshot(null); return; }
    return onSnapshot(doc(db(), "users", uid, "libraries", "anime"), snap => {
      const d = snap.data() as Partial<UserDoc> | undefined;
      setSnapshot({ uid, data: {list: [], folders: {}, ratings: {}, ...d} });
    }, () => setSnapshot({uid, data: null}));
  }, [uid]);
  const current = snapshot && snapshot.uid === uid ? snapshot : null;
  if (current && !current.data) return <p className="container page" role="alert">Non riesco ad aprire la lista anime. Controlla la connessione e riprova.</p>;
  return <LibraryScope key={uid || "guest"} anime ready={account.ready && (!uid || !!current)}
    user={account.user} data={current?.data ?? null} name={account.username}>{children}</LibraryScope>;
}

function LibraryScope({children, ready, user, data, name, anime = false}: {
  children: React.ReactNode; ready: boolean; user: User | null; data: UserDoc | null; name?: string; anime?: boolean
}) {
  const username = name || data?.username || user?.email?.split("@")[0] || "";
  const backupKey = (anime ? "anime:" : "") + (user?.uid || "");
  const reference = useCallback((uid: string) => anime
    ? doc(db(), "users", uid, "libraries", "anime")
    : doc(db(), "users", uid), [anime]);

  const items = useMemo<Located[]>(() => {
    if (!data) return [];
    const out: Located[] = data.list.map((i) => ({ ...i, folder: null }));
    for (const [name, list] of Object.entries(data.folders ?? {})) for (const i of list) out.push({ ...i, folder: name });
    return out;
  }, [data]);

  const find = useCallback((type: MediaType, id: number | string) => items.find((i) => sameItem(i, { id, type })), [items]);

  /**
   * Ogni modifica: backup nel browser, poi transazione su Firestore
   * (rilegge il documento aggiornato, applica la modifica, salva).
   */
  const mutate = useCallback(
    async (action: BackupAction, details: string, source: string, fn: (s: Store) => Store | void) => {
      if (!user) throw new Error("Devi accedere");
      if (data) saveBackup(user, username, action, details, source, data.list, data.folders ?? {}, backupKey);
      const ref = reference(user.uid);
      await runTransaction(db(), async (tx) => {
        const snap = await tx.get(ref);
        const d = (snap.data() ?? {}) as Partial<UserDoc>;
        const store: Store = {
          list: [...(d.list ?? [])],
          folders: Object.fromEntries(Object.entries(d.folders ?? {}).map(([k, v]) => [k, [...v]])),
          ratings: { ...(d.ratings ?? {}) },
        };
        const next = fn(store) ?? store;
        if (snap.exists()) tx.update(ref, { list: next.list, folders: next.folders, ratings: next.ratings });
        else tx.set(ref, { list: next.list, folders: next.folders, ratings: next.ratings, email: user.email, username, createdAt: new Date() });
      });
    },
    [user, data, username, reference, backupKey],
  );

  /** Toglie gli elementi da lista e cartelle, restituendo quelli tolti. */
  const pull = (s: Store, targets: { id: number | string; type: MediaType }[]) => {
    const taken: ListItem[] = [];
    const keep = (arr: ListItem[]) =>
      arr.filter((i) => {
        const hit = targets.some((t) => sameItem(i, t));
        if (hit) taken.push(i);
        return !hit;
      });
    s.list = keep(s.list);
    for (const k of Object.keys(s.folders)) s.folders[k] = keep(s.folders[k]);
    return taken;
  };

  const value: Ctx = {
    anime, backupKey,
    configured: firebaseConfigured,
    ready,
    user,
    username,
    data,
    items,
    find,

    login: async (email, password) => {
      await signInWithEmailAndPassword(auth(), email, password);
    },

    register: async (name, email, password) => {
      const cred = await createUserWithEmailAndPassword(auth(), email, password);
      // Stesso documento iniziale del vecchio sito
      await setDoc(doc(db(), "users", cred.user.uid), { list: [], folders: {}, username: name, email, createdAt: new Date() });
    },

    logout: () => signOut(auth()),

    toggleSaved: async (item, source = "Home") => {
      const exists = !!find(item.type, item.id);
      await mutate(exists ? "remove" : "add", label(item), source, (s) => {
        const taken = pull(s, [item]);
        if (!taken.length) s.list.push({ ...item, addedAt: Date.now() });
      });
      return !exists;
    },

    setCompleted: async (targets, completed, source = "Lista") => {
      const first = targets[0] && find(targets[0].type, targets[0].id);
      const details = targets.length === 1 && first ? label(first) : `${targets.length} elementi`;
      await mutate(completed ? "completed" : "uncompleted", details, source, (s) => {
        const today = new Date().toISOString().slice(0, 10);
        const apply = (i: ListItem): ListItem =>
          targets.some((t) => sameItem(i, t))
            ? completed
              ? { ...i, completed: true, completedDate: today, watched_at: new Date().toISOString() }
              : { ...i, completed: false, completedDate: null }
            : i;
        s.list = s.list.map(apply);
        for (const k of Object.keys(s.folders)) s.folders[k] = s.folders[k].map(apply);
      });
    },

    setCompletedDate: async (target, date) => {
      const midnight = new Date(`${date}T00:00:00.000Z`);
      if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !Number.isFinite(midnight.getTime()) || midnight.toISOString().slice(0, 10) !== date) {
        throw new Error("Scegli una data di visione valida.");
      }
      if (date > new Date().toLocaleDateString("sv-SE")) {
        throw new Error("La data di visione non può essere futura.");
      }

      const details = `${label(target)} · ${formatDate(date, { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" })}`;
      await mutate("completed_date", details, "Completati", (store) => {
        let found = false;
        const apply = (item: ListItem): ListItem => {
          if (!item.completed || !sameItem(item, target)) return item;
          found = true;
          const time = item.watched_at?.slice(10);
          const retainedTime = time?.startsWith("T") ? date + time : "";
          return {
            ...item,
            completedDate: date,
            watched_at: Number.isFinite(Date.parse(retainedTime)) ? retainedTime : midnight.toISOString(),
          };
        };
        store.list = store.list.map(apply);
        for (const name of Object.keys(store.folders)) store.folders[name] = store.folders[name].map(apply);
        if (!found) throw new Error("Il titolo non è più tra i completati.");
      });
    },

    moveItems: async (targets, folder) => {
      await mutate("move", `${targets.length} elementi → ${folder ?? "Lista principale"}`, "Lista", (s) => {
        const taken = pull(s, targets);
        if (folder) (s.folders[folder] ??= []).push(...taken);
        else s.list.push(...taken);
      });
    },

    removeItems: async (targets) => {
      const first = targets[0] && find(targets[0].type, targets[0].id);
      await mutate("remove", targets.length === 1 && first ? label(first) : `${targets.length} elementi`, "Lista", (s) => {
        pull(s, targets);
      });
    },

    createFolder: async (name) => {
      await mutate("folder_create", name, "Lista", (s) => {
        if (s.folders[name]) throw new Error("Esiste già una cartella con questo nome");
        s.folders[name] = [];
      });
    },

    deleteFolder: async (name) => {
      // Come nel vecchio sito: i contenuti tornano nella lista principale
      await mutate("folder_delete", name, "Lista", (s) => {
        for (const i of s.folders[name] ?? []) if (!s.list.some((x) => sameItem(x, i))) s.list.push(i);
        delete s.folders[name];
      });
    },

    setRating: async (type, id, v) => {
      await mutate("rating", `${type}_${id} → ${v || "nessuno"}`, type === "movie" ? "Dettaglio Film" : "Dettaglio Serie", (s) => {
        if (v) s.ratings[`${type}_${id}`] = v;
        else delete s.ratings[`${type}_${id}`];
      });
    },

    importItems: async (incoming, what) => {
      let added = 0;
      await mutate("import", what, "Lista", (s) => {
        added = 0;
        const all = [...s.list, ...Object.values(s.folders).flat()];
        for (const i of incoming) {
          if (all.some((x) => sameItem(x, i))) continue;
          s.list.push(i);
          all.push(i);
          added++;
        }
      });
      return added;
    },

    restore: async (list, folders) => {
      await mutate("restore", "da backup", "Lista", (s) => ({ list, folders, ratings: s.ratings }));
    },

    manualBackup: () => {
      if (user && data) saveBackup(user, username, "manual", "Backup manuale", "Lista", data.list, data.folders ?? {}, backupKey);
    },

    getProgress: async (tvId) => {
      if (user) {
        const snap = await getDoc(doc(reference(user.uid), "progress", `tv_${tvId}`));
        if (snap.exists()) return snap.data() as TvProgress;
      }
      try {
        const local = localStorage.getItem(`${anime ? "anime_" : ""}series_progress_${tvId}`);
        return local ? (JSON.parse(local) as TvProgress) : null;
      } catch {
        return null;
      }
    },

    setProgress: async (tvId, title, p) => {
      const key = `${anime ? "anime_" : ""}series_progress_${tvId}`;
      if (!p) {
        localStorage.removeItem(key);
        if (user) await deleteDoc(doc(reference(user.uid), "progress", `tv_${tvId}`));
        return;
      }
      const value: TvProgress = { lastSeason: p.season, lastEpisode: p.episode, timestamp: Date.now(), title, type: "tv" };
      localStorage.setItem(key, JSON.stringify(value));
      if (user) await setDoc(doc(reference(user.uid), "progress", `tv_${tvId}`), value, { merge: true });
    },
  };

  return <UserContext.Provider value={value}>{children}</UserContext.Provider>;
}
