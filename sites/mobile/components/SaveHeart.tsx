"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import type { ListItem } from "@/lib/types";
import { HeartIcon } from "./Icons";
import { useUser } from "./UserProvider";

/** Cuore "salva nella lista". Se non hai fatto l'accesso ti porta al login. */
export function SaveHeart({ item, big, source, tabIndex }: { item: ListItem; big?: boolean; source?: string; tabIndex?: number }) {
  const { user, find, toggleSaved } = useUser();
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const saved = !!find(item.type, item.id);

  async function onClick() {
    if (!user) return router.push("/accedi");
    setBusy(true);
    try {
      await toggleSaved(item, source);
    } catch (e) {
      alert("Salvataggio non riuscito. Riprova.");
      console.error(e);
    } finally {
      setBusy(false);
    }
  }

  if (big) {
    return (
      <button className={`btn ${saved ? "btn-light" : ""}`} aria-pressed={saved} tabIndex={tabIndex} onClick={onClick} disabled={busy}>
        <HeartIcon size={18} filled={saved} />
        {saved ? "Nella tua lista" : "Salva nella lista"}
      </button>
    );
  }
  return (
    <button className="heart" aria-pressed={saved} aria-label={saved ? `Rimuovi ${item.title} dalla lista` : `Salva ${item.title} nella lista`} tabIndex={tabIndex} onClick={onClick} disabled={busy}>
      <HeartIcon filled={saved} />
    </button>
  );
}
