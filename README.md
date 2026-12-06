# KitsuStream 2.0

La nuova versione di KitsuStream: **Next.js 16 (App Router) + React 19 + TypeScript**, pronta per **Vercel**.
Stessi account, stesse liste, stesse cartelle, stessi progressi delle serie: legge e scrive sullo **stesso database Firebase** del vecchio sito, quindi nessuno perde niente.

## Cosa cambia rispetto al vecchio sito

- **Grafica nuova**: tema viola/arancio, font Sora + Inter, home con carosello delle tendenze, "Nuovi episodi" delle serie che segui, file di titoli popolari e più votati.
- **Pagine**: Home, Film, Serie TV (filtri per genere e ordinamento, paginazione), scheda film/serie, Troupe (ricerca e profilo delle persone), Cerca, La mia lista, Accedi/Registrati.
- **Scheda serie**: episodi per stagione, spunta "visto", barra di avanzamento, "Segna il prossimo come visto".
- **"Dove vederlo"**: piattaforme ufficiali in Italia (abbonamento, gratis, noleggio, acquisto), dai dati TMDB/JustWatch.
- **Trailer**: si apre in una finestra sopra la pagina (YouTube senza cookie).
- **La mia lista**: cartelle, schede "Da guardare" e "Completati", filtri, ordinamento, selezione multipla (sposta / completa / rimuovi), storico backup con ripristino, import da TV Time.
- **Voto personale** da 1 a 5 stelle su ogni titolo (nuovo, salvato nel documento dell'utente).
- **La riproduzione in streaming è stata tolta di proposito**: il sito gestisce le liste e rimanda alle piattaforme ufficiali.
- **Pulsante “Guarda” configurabile**: genera lato server un URL di una sorgente autorizzata usando l'ID TMDB; per le serie passa anche stagione ed episodio.
- **Player incorporato**: il pulsante apre `/guarda`, una pagina interna con iframe e un collegamento di riserva per l'apertura in una nuova scheda. La sorgente deve consentire l'incorporamento via iframe.
- **La chiave TMDB non sta più nel browser**: le chiamate passano dal server (`lib/tmdb.ts` e la route `/api/tmdb/...`, che permette solo le poche chiamate necessarie).

## Requisiti

- Node.js **20.9 o successivo** (consigliato Node 22 LTS)
- Una chiave **TMDB**: <https://www.themoviedb.org/settings/api>
- Il progetto Firebase esistente (Authentication email/password + Firestore)

## Avvio in locale

```bash
npm install
cp .env.example .env.local     # su Windows: copy .env.example .env.local
# è già tutto compilato: chiave TMDB e Firebase del vecchio sito
npm run dev                    # http://localhost:3000
```

Altri comandi:

```bash
npm run build      # build di produzione
npm run start      # avvia la build
npm run typecheck  # controllo TypeScript
```

### Variabili d'ambiente

| Variabile | Dove trovarla |
|---|---|
| `TMDB_READ_TOKEN` | TMDB → Impostazioni → API → "API Read Access Token" (consigliato) |
| `TMDB_API_KEY` | **Già compilata** in `.env.example` con la chiave del vecchio sito. In alternativa si può usare il token qui sopra: ne basta una delle due. |
| `NEXT_PUBLIC_FIREBASE_*` | **Già compilate** in `.env.example` con il `firebaseConfig` del vecchio sito (progetto `kitsustream-454e8`) |
| `VIDEO_MOVIE_URL_TEMPLATE` | Template HTTPS autorizzato per i film, ad es. `https://video.example/movie/{tmdbId}` |
| `VIDEO_TV_URL_TEMPLATE` | Template HTTPS autorizzato per gli episodi, ad es. `https://video.example/tv/{tmdbId}/{season}/{episode}` |

Le variabili TMDB non hanno il prefisso `NEXT_PUBLIC_`: restano sul server e non arrivano mai al browser.
Anche i due template video non devono avere il prefisso `NEXT_PUBLIC_`: il browser chiede un link temporaneo alla route `/api/watch-url`, che accetta solo ID TMDB e numeri di stagione/episodio validi.
La configurazione web di Firebase invece è pubblica per natura (la sicurezza la fanno le regole di Firestore, vedi sotto).


## Pubblicare su Vercel

1. Metti il progetto su un repository GitHub (`.env.local` è escluso da `.gitignore`: non va caricato).
2. Su <https://vercel.com> → **Add New → Project** → importa il repository. Vercel riconosce Next.js da solo.
3. In **Environment Variables** aggiungi le stesse variabili di `.env.local`.
4. **Deploy**. Da lì in poi ogni `git push` pubblica in automatico.
5. In **Firebase Console → Authentication → Impostazioni → Domini autorizzati** aggiungi il dominio di Vercel (es. `kitsustream.vercel.app`) ed eventuali domini tuoi, altrimenti l'accesso non funziona.

Le immagini arrivano direttamente da TMDB senza passare dall'ottimizzazione di Vercel (`images.unoptimized` in `next.config.ts`), così non consumi la quota del piano gratuito.

## Regole di Firestore

Controlla che le regole in Firebase Console → Firestore → Regole facciano leggere e scrivere a ogni utente **solo i propri dati**.
C'è un esempio pronto in [`firestore.rules`](firestore.rules):

```
match /users/{uid} {
  allow read, write: if request.auth != null && request.auth.uid == uid;
  match /{sub=**} { allow read, write: if request.auth != null && request.auth.uid == uid; }
}
```

Se il vecchio sito usava altre raccolte, aggiungile prima di pubblicare le regole.

## Compatibilità dei dati

La struttura dei dati è quella del vecchio sito, invariata:

- `users/{uid}`: `{ list: [...], folders: { "Nome": [...] }, username, email, createdAt }`
  - un titolo sta o in `list` o in una cartella, mai in entrambe (come prima);
  - campi di ogni elemento: `id, title, poster, rating, year, type ('movie'|'tv'), mediaType, release_date|first_air_date, addedAt, completed, completedDate, watched_at` (+ `tmdb_id` per gli elementi importati da TV Time);
  - **nuovo** (opzionale): `ratings: { "movie_603": 4, "tv_1399": 5 }` per i voti personali. Il vecchio sito lo ignora e basta.
- `users/{uid}/progress/tv_{id}`: `{ lastSeason, lastEpisode, timestamp, title, type: 'tv' }` (avanzamento lineare, come prima; viene copiato anche in `localStorage` come `series_progress_{id}`).
- Backup locali: `localStorage` → `kitsustream_backup_history_{uid}` (ultimi 50) e `kitsustream_last_backup_{uid}`, stesso formato del vecchio `backup.js`. I vecchi file `.json` di backup si ripristinano da "La mia lista → Storico backup → Ripristina da file".

Quindi il vecchio e il nuovo sito possono anche convivere sullo stesso database mentre fai le prove.

## Struttura del progetto

```
app/                 pagine (App Router)
  page.tsx           home
  film/, serie/      cataloghi e scheda ([id])
  troupe/            persone e profilo ([id])
  cerca/             risultati di ricerca
  lista/             La mia lista (cartelle, backup, import TV Time)
  accedi/            accesso / registrazione
  api/tmdb/[...path] proxy verso TMDB per i componenti client (con allowlist)
  globals.css        tutto il design system (colori in :root)
components/          UI (Header, MediaCard, HeroCarousel, SeriesTracker, ...)
  UserProvider.tsx   accesso + letture/scritture su Firestore (lista, cartelle, progressi, backup)
lib/
  tmdb.ts            chiamate a TMDB lato server, con cache
  firebase.ts        inizializzazione Firebase
  backup.ts          backup locali (formato vecchio)
  tvtime.ts          import da TV Time
  episodes.ts        logica dell'avanzamento delle serie
```

Per cambiare i colori basta modificare le variabili in cima a `app/globals.css` (`--bg`, `--surface`, `--accent`, ...).

---

I dati e le immagini di film e serie vengono da TMDB. Questo prodotto usa l'API di TMDB ma non è approvato né certificato da TMDB. Dati delle piattaforme di streaming: JustWatch.
