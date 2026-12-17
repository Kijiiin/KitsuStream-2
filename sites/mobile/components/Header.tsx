"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { FoxLogo, SearchIcon, HeartIcon } from "./Icons";
import { useUser } from "./UserProvider";

const NAV = [
  { href: "/", label: "Home", icon: "home" },
  { href: "/film", label: "Film", icon: "film" },
  { href: "/serie", label: "Serie", icon: "series" },
  { href: "/anime", label: "Anime", icon: "anime" },
  { href: "/cerca", label: "Cerca", icon: "search" },
  { href: "/lista", label: "Lista", icon: "list" },
] as const;

export function Header() {
  const path = usePathname();
  const inAnime = path.startsWith("/anime") || path.startsWith("/lista/anime");
  const library = inAnime ? "/lista/anime" : "/lista";
  const [downloads, setDownloads] = useState<(() => Promise<unknown>) | null>(null);
  useEffect(() => {
    const open = (window as Window & { kitsuDownloadsLibrary?: () => Promise<unknown> }).kitsuDownloadsLibrary;
    if (open) setDownloads(() => open);
  }, []);
  const { user, username, logout, ready } = useUser();
  const [menuPath, setMenuPath] = useState<string | null>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const open = menuPath === path;

  useEffect(() => {
    if (!open) return;
    function closeOutside(event: PointerEvent) {
      if (!menuRef.current?.contains(event.target as Node)) setMenuPath(null);
    }
    function closeOnEscape(event: KeyboardEvent) {
      if (event.key === "Escape") setMenuPath(null);
    }
    window.addEventListener("pointerdown", closeOutside);
    window.addEventListener("keydown", closeOnEscape);
    return () => {
      window.removeEventListener("pointerdown", closeOutside);
      window.removeEventListener("keydown", closeOnEscape);
    };
  }, [open]);

  function isActive(href: string) {
    if (href === "/cerca" && (path === "/troupe" || path.startsWith("/troupe/"))) return true;
    return href === "/" ? path === href : path === href || path.startsWith(href + "/");
  }

  return (
    <>
      <header className="mobile-header">
        <div className="container mobile-top">
          <Link href="/" className="mobile-logo" aria-label="KitsuStream, home">
            <FoxLogo size={32} />
            <span>Kitsu<span>Stream</span></span>
          </Link>
          {downloads && <button className="mobile-downloads" type="button" aria-label="Scaricati"
            onClick={() => downloads().catch(() => alert("Impossibile aprire Scaricati."))}>
            <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor"
              strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M12 3v12m-5-5 5 5 5-5M4 16v4h16v-4" />
            </svg>
          </button>}
          {!user && ready && <Link href="/accedi" className="mobile-account">Accedi</Link>}
          {user && (
            <div className="mobile-profile" ref={menuRef}>
              <button type="button" className="mobile-account avatar" aria-label="Menu profilo"
                aria-expanded={open} aria-controls="mobile-profile-menu"
                onClick={() => setMenuPath(open ? null : path)}>
                {username.slice(0, 2)}
              </button>
              {open && (
                <div className="menu" id="mobile-profile-menu">
                  <div className="menu-who">{username}</div>
                  <Link onClick={() => setMenuPath(null)} href={library}>La mia lista</Link>
                  <Link onClick={() => setMenuPath(null)} href={library + "/diario"}>Diario di visione</Link>
                  <Link onClick={() => setMenuPath(null)} href={library + "?backup=1"}>Storico backup</Link>
                  <button type="button" onClick={() => { setMenuPath(null); void logout(); }}>Esci</button>
                </div>
              )}
            </div>
          )}
        </div>
      </header>
      <nav className="mobile-nav" aria-label="Navigazione principale">
        <div className="mobile-nav-inner">
          {NAV.map(({ href: destination, label, icon }) => {
            const href = icon === "list" ? library : destination;
            return (
            <Link key={href} href={href} aria-current={isActive(href) ? "page" : undefined}>
              <span className="mobile-nav-icon" aria-hidden="true">
                {icon === "anime" ? <svg width="22" height="22" viewBox="0 0 24 24" fill="none"
                  stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M10 3c.6 6 3.2 8.5 9 9-5.8.7-8.4 3.2-9 9-.7-5.8-3.1-8.3-9-9 5.9-.5 8.3-3 9-9ZM19 2v6m-3-3h6"/>
                </svg> : icon === "search" ? <SearchIcon size={19} /> : icon === "list" ? <HeartIcon size={22} /> :
                  <span className={`mobile-symbol mobile-symbol--${icon}`} />}
              </span>
              <span>{label}</span>
            </Link>
          );})}
        </div>
      </nav>
    </>
  );
}
