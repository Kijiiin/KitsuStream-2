"use client";

/**
 * Storico backup nel browser (localStorage), compatibile con backup.js del
 * vecchio sito: stesse chiavi, stesso formato. I backup già fatti restano.
 */
import type { ListItem } from "./types";

export type BackupAction =
  | "add" | "remove" | "completed" | "completed_date" | "uncompleted" | "move" | "folder_create"
  | "folder_delete" | "clear" | "import" | "restore" | "manual" | "rating";

export interface Backup {
  user: { uid: string; email: string | null; username: string };
  list: ListItem[];
  folders: Record<string, ListItem[]>;
  exportedAt: string;
  totalItems: number;
  version: number;
  type: string;
  action: string;
  description: string;
  source: string;
  details: string;
}

const LABELS: Record<string, (d: string) => string> = {
  add: (d) => `➕ Aggiunto: ${d}`,
  remove: (d) => `➖ Rimosso: ${d}`,
  completed: (d) => `✅ Completato: ${d}`,
  completed_date: (d) => `📅 Data di visione: ${d}`,
  uncompleted: (d) => `↩️ Da completare: ${d}`,
  move: (d) => `📂 Spostato: ${d}`,
  folder_create: (d) => `📁 Creata cartella: ${d}`,
  folder_delete: (d) => `🗑 Eliminata cartella: ${d}`,
  clear: (d) => `🗑 Svuotata ${d}`,
  import: (d) => `📥 Importazione: ${d}`,
  restore: (d) => `⏪ Ripristino: ${d}`,
  manual: () => "💾 Backup manuale",
  rating: (d) => `⭐ Voto: ${d}`,
};

const historyKey = (uid: string) => `kitsustream_backup_history_${uid}`;

export function loadBackups(uid: string): Backup[] {
  try {
    return JSON.parse(localStorage.getItem(historyKey(uid)) || "[]");
  } catch {
    return [];
  }
}

export function saveBackup(
  user: { uid: string; email: string | null },
  username: string,
  action: BackupAction,
  details: string,
  source: string,
  list: ListItem[],
  folders: Record<string, ListItem[]>,
  backupKey = user.uid,
) {
  const total = list.length + Object.values(folders).reduce((n, f) => n + f.length, 0);
  const backup: Backup = {
    user: { uid: user.uid, email: user.email, username },
    list: JSON.parse(JSON.stringify(list)),
    folders: JSON.parse(JSON.stringify(folders)),
    exportedAt: new Date().toISOString(),
    totalItems: total,
    version: Date.now(),
    type: "auto_backup",
    action,
    description: `${(LABELS[action] ?? (() => "🔄 Modifica generica"))(details)} (da ${source})`,
    source,
    details,
  };
  const history = [backup, ...loadBackups(backupKey)].slice(0, 50);
  try {
    localStorage.setItem(historyKey(backupKey), JSON.stringify(history));
    localStorage.setItem(`kitsustream_last_backup_${backupKey}`, JSON.stringify(backup));
  } catch {
    // localStorage pieno: teniamo meno copie
    localStorage.setItem(historyKey(backupKey), JSON.stringify(history.slice(0, 10)));
  }
}

export function deleteBackup(uid: string, index: number) {
  const history = loadBackups(uid);
  history.splice(index, 1);
  localStorage.setItem(historyKey(uid), JSON.stringify(history));
}

export function downloadJson(data: unknown, filename: string) {
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}
