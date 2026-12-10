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
  { href: "/cerca", label: "Cerca", icon: "search" },
  { href: "/lista", label: "Lista", icon: "list" },
] as const;

export function Header() {
  const path = usePathname();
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
                  <Link onClick={() => setMenuPath(null)} href="/lista">La mia lista</Link>
                  <Link onClick={() => setMenuPath(null)} href="/lista/diario">Diario di visione</Link>
                  <Link onClick={() => setMenuPath(null)} href="/lista?backup=1">Storico backup</Link>
                  <button type="button" onClick={() => { setMenuPath(null); void logout(); }}>Esci</button>
                </div>
              )}
            </div>
          )}
        </div>
      </header>
      <nav className="mobile-nav" aria-label="Navigazione principale">
        <div className="mobile-nav-inner">
          {NAV.map(({ href, label, icon }) => (
            <Link key={href} href={href} aria-current={isActive(href) ? "page" : undefined}>
              <span className="mobile-nav-icon" aria-hidden="true">
                {icon === "search" ? <SearchIcon size={19} /> : icon === "list" ? <HeartIcon size={22} /> :
                  <span className={`mobile-symbol mobile-symbol--${icon}`} />}
              </span>
              <span>{label}</span>
            </Link>
          ))}
        </div>
      </nav>
    </>
  );
}
