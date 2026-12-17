# KitsuStream Mobile 1.4.0 · Android 8 o successivo

## Aggiornamento

1. Unisci le cartelle `apps/android` e `sites/mobile` alla radice del repository. Lo ZIP contiene solo i file nuovi e modificati. Lascia al loro posto gli altri file.
2. Pubblica il progetto Vercel con Root Directory `sites/mobile`, mantenendo le variabili esistenti di Firebase e TMDB. L’app carica l’interfaccia da [KitsuStream Mobile](https://kitsustream-mobile.vercel.app). La scheda Anime compare dopo il deploy e la riapertura dell’app.
3. Installa uno dei due APK sul telefono o sul tablet. Entrambi usano `app.kitsustream.phone`, versione 19, con la stessa firma della 1.3.0. Puoi aggiornare direttamente quella versione. Mantieni aggiornato Android System WebView.

| APK | Dispositivi | Nuovi download di film e serie TV |
| --- | --- | --- |
| Completo | ARM64 e x86-64 | MKV predefinito o MP4, con scelta di qualità, audio e sottotitoli disponibili |
| Compat | Anche Android a 32 bit | MP4 senza incorporare sottotitoli nel nuovo file |

Usa la stessa variante per completare un download già in pausa. Disponibilità, tracce e risoluzioni dipendono dalla sorgente. I video protetti da DRM restano esclusi.

## Cosa trovi nell’app

- In **Anime** trovi le ultime uscite e l’archivio con filtri. Nella scheda puoi selezionare la versione italiana o quella originale sottotitolata quando disponibili. **Continua a guardare** mostra soltanto gli anime.
- **Lista → Anime** mantiene cartelle, completati e diario separati dai film e dalle serie. La lista è collegata al tuo account Firebase. La posizione degli anime rimane sul dispositivo, separata per profilo. Se cancelli i dati dell’app perdi le posizioni locali.
- Il player ha il salto **+85 s**, l’orario di fine a sinistra e i titoli degli episodi in evidenza quando disponibili. **Segna come visto** e **Prossimo episodio** restano nella barra in alto. Con AutoNext attivo, alla fine di un episodio viene cercato il successivo. Sia il passaggio manuale sia quello automatico registrano il visto e rimuovono il minuto di ripresa. Per gli anime il passaggio automatico richiede la stessa lingua.
- **Scaricati** raggruppa i film e le serie TV già salvati. Da qui puoi aprire gli episodi disponibili offline.

## Compilazione

Usa JDK 17, Android SDK 35 e Gradle 8.11.1. Dalla cartella `apps/android` esegui il comando per la variante desiderata.

```powershell
gradle :app:testDebugUnitTest :app:lintRelease :app:assembleRelease
gradle "-PkitsuMobileCompat=true" :app:testDebugUnitTest :app:lintRelease :app:assembleRelease
```

Le due varianti scrivono nello stesso percorso di output. Sposta il primo APK prima di compilare la seconda variante. Per un dominio differente passa `-PkitsuMobileUrl=https://tuo-dominio`. Firma i pacchetti di distribuzione con la chiave esistente, conservata al di fuori del repository.
