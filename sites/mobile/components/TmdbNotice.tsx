/** Mostrato quando TMDB non risponde o la chiave non è configurata. */
export function TmdbNotice({ error }: { error?: unknown }) {
  const missing = !process.env.TMDB_READ_TOKEN && !process.env.TMDB_API_KEY;
  if (error) console.error(error);
  return (
    <div className="empty">
      <strong>{missing ? "Manca la chiave di TMDB" : "TMDB non risponde"}</strong>
      <span className="muted">
        {missing
          ? "Aggiungi TMDB_READ_TOKEN (o TMDB_API_KEY) in .env.local o nelle variabili d'ambiente di Vercel, poi riavvia."
          : "Riprova tra qualche minuto."}
      </span>
    </div>
  );
}
