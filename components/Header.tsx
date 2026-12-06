"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { FoxLogo, SearchIcon } from "./Icons";
import { useUser } from "./UserProvider";

const NAV = [
  { href: "/", label: "Home" },
  { href: "/film", label: "Film" },
  { href: "/serie", label: "Serie TV" },
  { href: "/troupe", label: "Troupe" },
  { href: "/lista", label: "La mia lista" },
];

export function Header() {
  const path = usePathname();
  const router = useRouter();
  const { user, username, logout, ready } = useUser();
  const [open, setOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => setOpen(false), [path]);
  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => {
      if (!menuRef.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("click", close);
    return () => document.removeEventListener("click", close);
  }, [open]);

  const isActive = (href: string) => (href === "/" ? path === "/" : path.startsWith(href));

  return (
    <header className="header">
      <div className="container header-inner">
        <Link href="/" className="logo" aria-label="KitsuStream, home">
          <FoxLogo />
          kitsu<span>stream</span>
        </Link>
        <nav className="nav" aria-label="Principale">
          {NAV.map((n) => (
            <Link key={n.href} href={n.href} aria-current={isActive(n.href) ? "page" : undefined}>
              {n.label}
            </Link>
          ))}
        </nav>
        <form
          className="search"
          role="search"
          onSubmit={(e) => {
            e.preventDefault();
            const q = new FormData(e.currentTarget).get("q")?.toString().trim();
            router.push(q ? `/cerca?q=${encodeURIComponent(q)}` : "/cerca");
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
          <input id="q" name="q" type="search" placeholder="Cerca film, serie…" autoComplete="off" />
        </form>
        {ready && !user && (
          <Link href="/accedi" className="btn btn-primary btn-sm">Accedi</Link>
        )}
        {user && (
          <div style={{ position: "relative" }} ref={menuRef}>
            <button className="avatar" aria-label="Menu profilo" aria-expanded={open} onClick={() => setOpen((o) => !o)}>
              {username.slice(0, 2)}
            </button>
            {open && (
              <div className="menu">
                <div className="menu-who">Accesso come <strong style={{ color: "var(--text)" }}>{username}</strong></div>
                <Link href="/lista">La mia lista</Link>
                <Link href="/lista?backup=1">Storico backup</Link>
                <button style={{ color: "var(--accent-soft)" }} onClick={() => logout()}>Esci</button>
              </div>
            )}
          </div>
        )}
      </div>
    </header>
  );
}
