# KitsuStream Mobile

Copia la cartella `mobile/` nella radice di KitsuStream su GitHub.
Nello stesso commit aggiungi `"mobile"` all'array `exclude` del `tsconfig.json` **nella radice del repository**. Così la compilazione del sito principale esclude il progetto separato. Per la configurazione originale, la riga diventa `"exclude": ["node_modules", "mobile"]`.

- `web/` è il frontend Next.js per telefono, con navigazione inferiore, ricerca in tempo reale, cataloghi, schede, calendario, lista, diario e punti di ripresa.
- `android/` è il progetto Android Studio con player interno, salvataggio, schermo intero, conferma al 95% e prossima puntata.

## Pubblicazione su Vercel

1. Crea un progetto Vercel e importa lo stesso repository.
2. Seleziona `mobile/web` come **Root Directory**, con preset **Next.js**.
3. Copia nel nuovo progetto i valori elencati in `web/.env.example` dalle impostazioni Vercel di KitsuStream. Usa lo stesso progetto Firebase per accedere alle liste, ai completati e ai progressi esistenti. Copia i valori nelle variabili di Vercel e tieni sul repository il solo file di esempio.
4. Fai il deploy. L’indirizzo HTTPS di produzione è quello da usare per compilare Android.

Per provare il sito in locale, dalla cartella `mobile/web` copia `.env.example` in `.env.local` e inserisci i valori. Poi esegui `npm ci` e `npm run dev`. Per validare usa `npm run typecheck` e `npm run build`.

## Compilazione Android

Apri `mobile/android` in Android Studio. Installa Android SDK 35 e seleziona JDK 17 per Gradle. Per un APK di prova, da PowerShell nella cartella `mobile/android` esegui:

```powershell
.\gradlew.bat "-PkitsuMobileUrl=https://il-tuo-progetto-mobile.vercel.app" assembleDebug
```

L’APK sarà in `app/build/outputs/apk/debug/app-debug.apk`. Sostituisci l’indirizzo di esempio con il dominio HTTPS del deploy mobile, senza percorso. Puoi anche impostare `kitsuMobileUrl` nel tuo `~/.gradle/gradle.properties`.

Per distribuire una release da Android Studio, usa **Generate Signed Bundle / APK** e conserva la tua chiave di firma fuori dal repository. La versione richiede Android 8 o successivo e Android System WebView aggiornato per leggere i progressi. Il minutaggio effettivo dipende dal player video configurato.

## Dati e permessi

Le due interfacce usano gli stessi documenti Firebase per l’account. Le regole di riferimento sono in `web/firestore.rules`. Il progetto include solo la configurazione di esempio per Firebase, TMDb e il provider video.
