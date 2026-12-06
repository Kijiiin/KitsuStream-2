import Image from "next/image";
import Link from "next/link";
import { img, toListItem } from "@/lib/format";
import { toCard, type Person, type ProvidersIT, type RawMedia } from "@/lib/tmdb";
import type { MediaType } from "@/lib/types";
import { MediaCard, Poster } from "./MediaCard";

export function Backdrop({ path }: { path: string | null }) {
  const src = img(path, "w1280");
  return src ? (
    <div className="hero-backdrop" aria-hidden="true">
      <Image src={src} alt="" fill sizes="100vw" priority style={{ objectFit: "cover" }} />
    </div>
  ) : null;
}

export function DetailPoster({ path, title }: { path: string | null; title: string }) {
  return (
    <div className="detail-poster">
      <Poster src={img(path, "w500")} title={title} sizes="300px" priority />
    </div>
  );
}

/** "Dove vederlo in Italia" — dati JustWatch via TMDB (servizi legali). */
export function Providers({ data }: { data: ProvidersIT | undefined }) {
  const groups: [string, keyof ProvidersIT][] = [["In abbonamento", "flatrate"], ["Gratis", "free"], ["Con pubblicità", "ads"], ["Noleggio", "rent"], ["Acquisto", "buy"]];
  const rows = groups.flatMap(([label, k]) => ((data?.[k] as ProvidersIT["flatrate"]) ?? []).map((p) => ({ ...p, label })));
  const seen = new Set<number>();
  const unique = rows.filter((r) => (seen.has(r.provider_id) ? false : (seen.add(r.provider_id), true)));

  return (
    <section className="section" style={{ gap: 16 }}>
      <h2 style={{ fontSize: 24, fontWeight: 600 }}>Dove vederlo in Italia</h2>
      {unique.length ? (
        <div className="providers">
          {unique.map((p) => (
            <a key={p.provider_id} href={data?.link} target="_blank" rel="noreferrer" className="provider">
              {p.logo_path && <Image src={img(p.logo_path, "w185")!} alt="" width={44} height={44} />}
              <span style={{ display: "flex", flexDirection: "column" }}>
                <span style={{ fontWeight: 600, fontSize: 15 }}>{p.provider_name}</span>
                <span className="muted" style={{ fontSize: 13 }}>{p.label}</span>
              </span>
            </a>
          ))}
        </div>
      ) : (
        <p className="muted" style={{ margin: 0 }}>Al momento non risulta disponibile sui servizi italiani.</p>
      )}
      <p className="muted" style={{ margin: 0, fontSize: 13 }}>Disponibilità fornita da JustWatch tramite TMDB.</p>
    </section>
  );
}

export function CastRail({ cast }: { cast: Person[] }) {
  if (!cast.length) return null;
  return (
    <section className="section" style={{ gap: 16 }}>
      <h2 style={{ fontSize: 24, fontWeight: 600 }}>Cast</h2>
      <div className="rail rail-people" style={{ gap: 16 }}>
        {cast.slice(0, 16).map((c) => (
          <Link key={`${c.id}-${c.character}`} href={`/troupe/${c.id}`} className="person-card">
            <span className="face">
              {c.profile_path ? <Image src={img(c.profile_path, "w185")!} alt="" fill sizes="84px" /> : initials(c.name)}
            </span>
            <span style={{ fontWeight: 600, fontSize: 14 }}>{c.name}</span>
            {c.character && <span className="muted" style={{ fontSize: 12 }}>{c.character}</span>}
          </Link>
        ))}
      </div>
    </section>
  );
}

export function SimilarRail({ title, items, type }: { title: string; items: RawMedia[]; type: MediaType }) {
  const cards = items.filter((r) => r.poster_path).slice(0, 14).map((r) => toCard(r, type));
  if (!cards.length) return null;
  return (
    <section className="section" style={{ gap: 16 }}>
      <h2 style={{ fontSize: 24, fontWeight: 600 }}>{title}</h2>
      <div className="rail">
        {cards.map((c) => <MediaCard key={c.id} item={c} />)}
      </div>
    </section>
  );
}

export const initials = (name: string) => name.split(/\s+/).map((p) => p[0]).slice(0, 2).join("").toUpperCase();

export { toListItem };
