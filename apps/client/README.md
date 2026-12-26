# KitsuStream 1.0.1 · Catalogo installato

Windows e Android TV incorporano l'interfaccia di `sites/main`. Il telefono incorpora quella di `sites/mobile`. Le pagine, i componenti React e gli stili vengono letti solo durante la build. Modificare o spegnere un sito già pubblicato non cambia le app installate. Ogni aggiornamento dell'interfaccia delle app richiede una nuova build.

## Configurazione

Usa Node 24, JDK 17, Android SDK 35 e Gradle 8.11.1. Dalla radice del repository, in PowerShell, esegui

```powershell
Copy-Item apps/client/.env.example apps/client/.env.local
```

Compila una volta il file locale. In alternativa imposta `KITSU_CONFIG` sul percorso assoluto di un file di configurazione esterno al repository. Usa il progetto Firebase esistente con accesso email/password e Firestore. Mantieni i nomi delle variabili `NEXT_PUBLIC_FIREBASE_*` già usate dai siti. Le regole Firestore continuano a controllare l'accesso ai dati di ciascun utente.

Imposta i template HTTPS per le sorgenti autorizzate con `{tmdbId}` e, per le serie, `{season}` ed `{episode}`. I template e la configurazione web Firebase sono leggibili nel pacchetto. Non inserirvi credenziali private.

## Compilazione

Dalla radice del repository, esegui prima la build condivisa

```powershell
npm --prefix apps/client ci
npm --prefix apps/client run build:github
node --test apps/client/test/catalog.test.mjs apps/windows/updates.test.cjs apps/android-tv/app/src/test/js/catalog-compat.test.cjs
```

La release GitHub usa `build:github`. Configura `TMDB_API_KEY` nel file locale prima di compilare. In alternativa puoi usare `TMDB_READ_TOKEN`. Il comando si interrompe se manca la credenziale. Al primo avvio le app aprono il catalogo senza chiedere la chiave TMDB.

**Chiunque scarichi un pacchetto può estrarre la credenziale TMDB.** Il file `.env.local` resta fuori dal repository. Per richiedere una chiave diversa a ciascun utente usa `npm --prefix apps/client run build` al posto di `build:github`. Le due modalità usano la stessa directory di uscita. Dopo ogni cambio ricompila l'installer e gli APK.

Per Windows x64, da Windows

```powershell
npm --prefix apps/windows ci
npm --prefix apps/windows run build:windows
```

L'installer si trova in `apps/windows/dist`. Gli aggiornamenti usano GitHub Releases. L'app non avvia un server locale e non apre porte TCP.

Per Android esegui dalla radice

```powershell
gradle -p apps/android :app:testDebugUnitTest :app:lintRelease :app:assembleRelease
gradle -p apps/android-tv :app:testDebugUnitTest :app:lintRelease :app:assembleRelease
```

Copia ogni `app/build/outputs/apk/release/app-release-unsigned.apk` prima di passare alle build compatibili con sistemi a 32 bit. Ripeti i comandi aggiungendo rispettivamente `-PkitsuMobileCompat=true` e `-PkitsuTvCompat=true`. Firma i quattro APK con lo stesso certificato dell'app precedente. Per i nomi esatti dei cinque file da allegare alla release stabile `v1.0.1` vedi [Aggiornamenti](../android-updates/README.md).

## Funzionamento

- Vite produce due interfacce in `apps/client/out`. Il router locale mantiene gli indirizzi interni, la navigazione indietro, i filtri e la sezione anime. Gli adattatori riutilizzano la logica di ricerca e le pagine asincrone del progetto.
- Su Windows il protocollo interno `kitsu://catalog/` serve il pacchetto nella sessione riservata al catalogo. Su Android `WebViewAssetLoader` legge le risorse dall'APK. I player continuano a usare viste separate.
- Le richieste ai servizi di metadati passano per il codice nativo, con host e percorsi consentiti. I link di riproduzione sono generati sul dispositivo. I dati pubblici TMDB hanno una cache IndexedDB di 400 voci con scadenza e riuso in caso di guasto temporaneo. Account, progressi e URL video sono esclusi da questa cache.
- Alla prima apertura su un'installazione aggiornata, il recupero della cronologia usa documenti in memoria. I vecchi domini identificano soltanto l'archivio locale. La procedura non trasferisce sessioni Firebase e non sovrascrive i valori già presenti nella nuova interfaccia. Può essere necessario accedere nuovamente.
- Le sorgenti video, le immagini ed eventuali servizi di terze parti richiedono connettività. La libreria dei download rimane locale. Non servono nuove funzioni Firebase, un hosting per il catalogo o modifiche ai siti.

## Verifiche

Con la chiave integrata, `KITSU_LIVE_TEST=1` abilita nei test Android anche le richieste a TMDB e al catalogo anime. I test normali non richiedono account. Prima di distribuire prova su telefono e TV reali il telecomando, la modalità immagine nell'immagine, i download, il salvataggio dei progressi e il passaggio da un dispositivo all'altro.
