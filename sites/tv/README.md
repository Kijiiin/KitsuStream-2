# KitsuStream TV Web

Porting web separato dell'app Android TV del repository Kijiiin/KitsuStream-2 (commit 4fa7c89). Non richiede modifiche alle altre app o ai due siti esistenti.

## 1. Installazione su Windows
Installa Node.js 24 LTS (il progetto originale richiede almeno 20.9).
Estrai lo ZIP, apri PowerShell nella cartella KitsuStream-TV-Web ed esegui:

```powershell
npm ci
Copy-Item .env.example .env.local
notepad .env.local
npm run dev
```

Apri http://localhost:3000. Compila .env.local prima di avviare: copia dal progetto Vercel mobile esistente il token TMDB, la configurazione Firebase e i template delle sorgenti autorizzate. Non pubblicare .env.local su GitHub.

## 2. Pubblicazione su Vercel
1. Crea un repository nuovo, oppure una cartella separata sites/tv nel tuo repository esistente.
2. Carica i file di questa cartella (non node_modules, .next, .env.local).
3. In Vercel crea un nuovo progetto, seleziona il repository e il preset Next.js. Root Directory: radice per un repository nuovo, sites/tv per il monorepo.
4. In Settings > Environment Variables inserisci i valori effettivi elencati in .env.example. Copiali dal sito mobile già configurato; non serve creare un altro database.
5. In Firebase Console > Authentication > Settings > Authorized domains aggiungi il dominio Vercel del nuovo sito (e localhost se necessario). Mantieni le regole Firestore già in uso; il file incluso è una copia di riferimento. Non sovrascrivere regole più recenti.
6. Esegui Deploy. Il sito TV avrà un indirizzo distinto.
7. Verifica accesso, ricerca, lista, ripresa e player con una sorgente di cui disponi dei diritti.

## 3. File e modifiche rispetto al sito mobile
- app/layout.tsx: titolo TV e caricamento del bridge browser e motore TV.
- public/tv/tv-layout.js: layout Android TV originale, con supporto per il tasto BrowserBack/GoBack.
- public/tv/remote-engine.js: motore di navigazione Android TV originale, senza modifiche.
- public/tv/player.js: sostituisce il bridge nativo Android con un player web, controlli, outbox locale, sincronizzazione e completamento.
- app/tv-player.css: riproduce i colori, la barra dei controlli e il popup del player Android.
- Tutto il resto del sito mobile (app, components, lib, public, API e package-lock) è riutilizzato per conservare le funzionalità.
- .gitignore e README.md: istruzioni e file locali esclusi.

## 4. Funzioni
Home, film, serie, ricerca, catalogo, cast/troupe, dettagli, lista e cartelle, diario, backup, episodi visti, prossime uscite, account Firebase, recupero posizione su dispositivi sincronizzati. Layout e navigazione TV con frecce e Invio, focus visibile e memorizzazione del focus per pagina. Mouse e touch restano disponibili.

Il player offre Indietro, play/pausa, ±10 secondi, schermo intero, segna come visto, prossimo episodio e popup al 95%. Il minutaggio dei video diretti viene ripristinato e salvato usando il protocollo kitsuPlayback originale e le funzioni Firebase originali. La funzione prossimo episodio usa le stesse API del progetto.

## 5. Limiti del browser
- Video diretti HTTPS con estensione mp4, webm, ogv, ogg, mov o m3u8 (quest'ultimo solo nei browser con supporto HLS nativo): controlli e avanzamento automatico disponibili se il browser supporta il codec.
- Le pagine player esterne si aprono in iframe sandbox, se il fornitore consente l'incorporamento. La policy same-origin impedisce di leggere e controllare il video interno di un iframe esterno. Per tali sorgenti, usa i controlli del fornitore, la marcatura manuale e il prossimo episodio. Se il sito blocca gli iframe, usa Apri sorgente.
- Alcuni telecomandi/browser TV non inoltrano tutti i tasti; dentro un iframe esterno la gestione del telecomando dipende dal fornitore. Il browser non può replicare le API native Android o il download offline nativo. Il supporto al fullscreen dipende dal browser.
- Se la sorgente diretta ha URL senza estensione, occorre integrare il tipo MIME/risolutore autorizzato del proprio provider. Non si presume alcun API segreto o meccanismo per aggirare restrizioni.

## 6. Test
```powershell
npm run typecheck
npm run build
npm start
```
Il codice è stato verificato con TypeScript e compilazione Next.js. Le credenziali effettive non erano presenti nel repository; il catalogo reale, autenticazione, compatibilità dei provider e sincronizzazione cloud richiedono un test con la configurazione del tuo progetto. Nessun aggiornamento GitHub è stato eseguito.
