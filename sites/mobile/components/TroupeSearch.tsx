"use client";

import Image from "next/image";
import { useRouter } from "next/navigation";
import { useEffect, useState, type KeyboardEvent } from "react";
import { img } from "@/lib/format";
import type { Person } from "@/lib/tmdb";
import { SearchIcon } from "./Icons";

type Suggestion = Pick<Person, "id" | "name" | "profile_path" | "known_for_department">;
type Suggestions = { query: string; items: Suggestion[]; failed?: boolean };

export function TroupeSearch({ initialQuery }: { initialQuery: string }) {
  const router = useRouter();
  const [value, setValue] = useState(initialQuery);
  const [open, setOpen] = useState(false);
  const [composing, setComposing] = useState(false);
  const [selected, setSelected] = useState(-1);
  const [result, setResult] = useState<Suggestions | null>(null);
  const query = value.trim().slice(0, 100);
  const expanded = open && !composing && query.length >= 2;
  const current = result?.query === query ? result : null;
  const items = current?.items ?? [];
  const selectedItem = expanded ? items[selected] : undefined;

  useEffect(() => {
    if (!expanded) return;
    const controller = new AbortController();
    const { signal } = controller;

    const timer = window.setTimeout(async () => {
      try {
        const response = await fetch(`/api/troupe/search?q=${encodeURIComponent(query)}`, { signal });
        if (!response.ok) throw new Error("Suggerimenti non disponibili");
        const items: Suggestion[] = await response.json();
        if (!signal.aborted) setResult({ query, items });
      } catch {
        if (!signal.aborted) setResult({ query, items: [], failed: true });
      }
    }, 250);

    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [expanded, query]);

  useEffect(() => {
    if (expanded && selected >= 0) {
      document.getElementById(`troupe-option-${selected}`)?.scrollIntoView({ block: "nearest" });
    }
  }, [expanded, selected]);

  function close() {
    setOpen(false);
    setSelected(-1);
  }

  function goToPerson(id: number) {
    close();
    router.push(`/troupe/${id}`);
  }

  function handleKey(event: KeyboardEvent<HTMLInputElement>) {
    if (composing || event.nativeEvent.isComposing) return;
    if (event.key === "Escape" && expanded) {
      event.preventDefault();
      close();
    } else if (event.key === "Enter" && selectedItem) {
      event.preventDefault();
      goToPerson(selectedItem.id);
    } else if (query.length >= 2 && (event.key === "ArrowDown" || event.key === "ArrowUp")) {
      event.preventDefault();
      setOpen(true);
      if (!items.length) return;
      const direction = event.key === "ArrowDown" ? 1 : -1;
      setSelected((previous) => previous < 0
        ? (direction === 1 ? 0 : items.length - 1)
        : (previous + direction + items.length) % items.length);
    }
  }

  return (
    <form
      action="/troupe"
      className="search"
      role="search"
      aria-label="Ricerca nella troupe"
      style={{ height: 56, width: "100%", maxWidth: 620, flex: "none", margin: 0, position: "relative", zIndex: 2 }}
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) close();
      }}
      onSubmit={(event) => {
        event.preventDefault();
        close();
        router.push(query ? `/troupe?q=${encodeURIComponent(query)}` : "/troupe");
      }}
    >
      <button type="submit" className="icon-btn" aria-label="Cerca nella troupe" style={{ background: "transparent", width: 32, height: 32 }}>
        <SearchIcon size={20} />
      </button>
      <label htmlFor="tq" className="sr-only">Cerca un attore o un regista</label>
      <input
        id="tq"
        name="q"
        type="search"
        role="combobox"
        aria-autocomplete="list"
        aria-controls="troupe-options"
        aria-expanded={expanded}
        aria-activedescendant={selectedItem ? `troupe-option-${selected}` : undefined}
        value={value}
        maxLength={100}
        autoComplete="off"
        placeholder="Cerca un attore o un regista…"
        style={{ fontSize: 16 }}
        onFocus={() => setOpen(true)}
        onClick={() => setOpen(true)}
        onChange={(event) => {
          setValue(event.target.value);
          setOpen(true);
          setSelected(-1);
        }}
        onCompositionStart={() => setComposing(true)}
        onCompositionEnd={(event) => {
          setValue(event.currentTarget.value);
          setComposing(false);
        }}
        onKeyDown={handleKey}
      />
      <div
        hidden={!expanded}
        style={{
          position: "absolute", top: "calc(100% + 6px)", left: 0, right: 0,
          padding: 6, border: "1px solid var(--line)", borderRadius: 16, background: "var(--surface)",
          boxShadow: "0 16px 40px rgba(0, 0, 0, .4)", maxHeight: "min(400px, 52dvh)", overflowY: "auto",
        }}
      >
        {!items.length && (
          <p role="status" className="muted" style={{ fontSize: 13, margin: "8px 10px" }}>
            {!current ? "Cerco…" : current.failed ? "Suggerimenti non disponibili." : "Nessun suggerimento."}
          </p>
        )}
        <ul id="troupe-options" role="listbox" aria-label="Suggerimenti troupe" style={{ listStyle: "none", padding: 0, margin: 0 }}>
          {items.map((item, index) => {
            const photo = img(item.profile_path, "w185");
            const department = item.known_for_department;
            return (
              <li
                id={`troupe-option-${index}`}
                key={item.id}
                role="option"
                aria-selected={index === selected}
                onMouseDown={(event) => event.preventDefault()}
                onMouseMove={() => setSelected(index)}
                onClick={() => goToPerson(item.id)}
                style={{
                  display: "flex", alignItems: "center", gap: 10, padding: "6px 10px", minHeight: 48,
                  borderRadius: 10, cursor: "pointer", background: index === selected ? "var(--surface-2)" : undefined,
                }}
              >
                <span className="face" style={{ width: 34, height: 34, fontSize: 14 }}>
                  {photo ? <Image src={photo} alt="" fill sizes="34px" /> : item.name.slice(0, 1).toUpperCase()}
                </span>
                <span style={{ display: "grid", gap: 2, minWidth: 0 }}>
                  <strong style={{ fontSize: 14, overflowWrap: "anywhere" }}>{item.name}</strong>
                  {(department === "Acting" || department === "Directing") && (
                    <span className="muted" style={{ fontSize: 12 }}>{department === "Acting" ? "Recitazione" : "Regia"}</span>
                  )}
                </span>
              </li>
            );
          })}
        </ul>
      </div>
    </form>
  );
}
