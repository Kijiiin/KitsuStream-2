export function TmdbNotice({error}) {
  const invalid=error?.status===401;
  return <div className="empty">
    <strong>{invalid?'Credenziale TMDB non valida':'TMDB non risponde'}</strong>
    <span className="muted">{invalid?'Controlla la chiave e riprova.':'Riprova tra qualche minuto.'}</span>
    <button className="btn btn-sm" onClick={()=>invalid?window.kitsuSetup():location.reload()}>{invalid?'Configura TMDB':'Riprova'}</button>
  </div>;
}
