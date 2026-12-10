import Link from "next/link";

export default function NotFound() {
  return (
    <div className="container page">
      <div className="empty">
        <strong>Pagina non trovata</strong>
        <span className="muted">Il titolo o la pagina che cerchi non esiste, o non è più disponibile.</span>
        <Link href="/" className="btn btn-primary btn-sm">Torna alla home</Link>
      </div>
    </div>
  );
}
