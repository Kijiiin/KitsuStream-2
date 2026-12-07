"use client";

import Image from "next/image";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState, type KeyboardEvent } from "react";
import { hrefFor } from "@/lib/format";
import { SearchIcon } from "./Icons";

type Suggestion = {
  id: number;
  type: "movie" | "tv" | "person";
  title: string;
  poster: string | null;
  year?: string;
};

type Suggestions = { query: string; items: Suggestion[]; failed?: boolean };

export function LiveSearch({ initialValue }: { initialValue: string }) {
  const path = usePathname();
  const router = useRouter();
  const [value, setValue] = useState(initialValue);
  const [active, setActive] = useState(false);
  const [composing, setComposing] = useState(false);
  const [selected, setSelected] = useState(-1);
  const [result, setResult] = useState<Suggestions | null>(null);
  const query = value.trim().slice(0, 100);
  const expanded = active && !composing && query.length >= 2;
  const current = result?.query === query ? result : null;
  const items = current?.items ?? [];
  const selectedItem = expanded ? items[selected] : undefined;

  useEffect(() => {
    close();
  }, [path]);

  useEffect(() => {
    if (!expanded) return;
    const controller = new AbortController();
    const { signal } = controller;

    const timer = window.setTimeout(async () => {
      try {
        const response = await fetch(`/api/search?q=${encodeURIComponent(query)}`, { signal });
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
      document.getElementById(`header-search-option-${selected}`)?.scrollIntoView({ block: "nearest" });
    }
  }, [expanded, selected]);

  function close() {
    setActive(false);
    setSelected(-1);
  }

  function goToItem(item: Suggestion) {
    close();
    router.push(item.type === "person" ? `/troupe/${item.id}` : hrefFor(item.type, item.id));
  }

  function handleKey(event: KeyboardEvent<HTMLInputElement>) {
    if (composing || event.nativeEvent.isComposing) return;
    if (event.key === "Escape" && expanded) {
      event.preventDefault();
      close();
    } else if (event.key === "Enter" && selectedItem) {
      event.preventDefault();
      goToItem(selectedItem);
    } else if (query.length >= 2 && (event.key === "ArrowDown" || event.key === "ArrowUp")) {
      event.preventDefault();
      setActive(true);
      if (!items.length) return;
      const direction = event.key === "ArrowDown" ? 1 : -1;
      setSelected((previous) => previous < 0
        ? (direction === 1 ? 0 : items.length - 1)
        : (previous + direction + items.length) % items.length);
    }
  }

  return (
    <form
      className="search mobile-search"
      role="search"
      style={{ position: "relative", minWidth: 0 }}
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) close();
      }}
      onSubmit={(event) => {
        event.preventDefault();
        close();
        router.push(query ? `/cerca?q=${encodeURIComponent(query)}` : "/cerca");
      }}
    >
      <button
        type="submit"
        className="icon-btn"
        aria-label="Cerca o apri le schede recenti"
        style={{ width: 32, height: 32, flexShrink: 0, background: "transparent" }}
      >
        <SearchIcon />
      </button>
      <label htmlFor="q" className="sr-only">Cerca</label>
      <input
        id="q"
        name="q"
        type="search"
        role="combobox"
        aria-autocomplete="list"
        aria-controls="header-search-results"
        aria-expanded={expanded}
        aria-activedescendant={selectedItem ? `header-search-option-${selected}` : undefined}
        value={value}
        maxLength={100}
        placeholder="Titolo, attore o regista"
        autoComplete="off"
        onFocus={() => setActive(true)}
        onClick={() => setActive(true)}
        onChange={(event) => {
          setValue(event.target.value);
          setActive(true);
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
          position: "absolute", top: "calc(100% + 6px)", left: 0, right: 0, zIndex: 51,
          padding: 6, border: "1px solid var(--line)", borderRadius: 16,
          background: "var(--surface)", boxShadow: "0 16px 40px rgba(0, 0, 0, .4)",
          maxHeight: "min(360px, 52dvh)", overflowY: "auto",
        }}
      >
        {!items.length && (
          <p role="status" className="muted" style={{ fontSize: 13, margin: "8px 10px" }}>
            {!current ? "Cerco…" : current.failed ? "Suggerimenti non disponibili." : "Nessun suggerimento."}
          </p>
        )}
        <ul id="header-search-results" role="listbox" aria-label="Suggerimenti di ricerca" style={{ listStyle: "none", padding: 0, margin: 0 }}>
          {items.map((item, index) => (
            <li
              id={`header-search-option-${index}`}
              key={`${item.type}-${item.id}`}
              role="option"
              aria-selected={index === selected}
              onMouseDown={(event) => event.preventDefault()}
              onMouseMove={() => setSelected(index)}
              onClick={() => goToItem(item)}
              style={{
                display: "flex", alignItems: "center", gap: 8, minHeight: 44,
                padding: "5px 8px", borderRadius: 10, cursor: "pointer",
                background: index === selected ? "var(--surface-2)" : undefined,
              }}
            >
              <span className="thumb" style={{ width: 26, height: 37, flexShrink: 0, overflow: "hidden", borderRadius: 5, background: "var(--bg)" }}>
                {item.poster && <Image src={item.poster} alt="" fill sizes="26px" style={{ objectFit: "cover" }} />}
              </span>
              <span style={{ display: "grid", gap: 2, minWidth: 0, lineHeight: 1.2 }}>
                <strong style={{ fontSize: 13, overflowWrap: "anywhere" }}>{item.title}</strong>
                <span className="muted" style={{ fontSize: 12 }}>
                  {item.type === "movie" ? "Film" : item.type === "tv" ? "Serie TV" : "Persona"}{item.year ? ` · ${item.year}` : ""}
                </span>
              </span>
            </li>
          ))}
        </ul>
      </div>
    </form>
  );
}
