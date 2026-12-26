# Aggiornamenti Android e Android TV

Il codice in questa cartella è condiviso dai progetti `apps/android` e `apps/android-tv`. Prima di compilare segui la [guida condivisa](../client/README.md). Non occorre aggiornare i siti.

## Prima installazione

Chi usa la 1.0.0 può aggiornare direttamente alla 1.0.1 senza disinstallare l’app. L’installazione manuale è possibile anche se il sito è irraggiungibile. Usa la stessa variante già installata e conserva la firma.

Su telefono e tablet apri l’icona accanto a Scaricati o la voce **Aggiornamenti** del profilo. Sulla TV usa le frecce e il tasto OK sulla voce **Aggiornamenti** della barra principale. La verifica parte anche all’apertura dell’app e viene ripetuta dopo sei ore di utilizzo del catalogo. Se è disponibile una nuova versione compare **Aggiorna** sulla TV e un indicatore sull’icona del telefono.

Scegli **Scarica aggiornamento**. Puoi nascondere la schermata mentre usi l’app. Terminato il download scegli **Installa aggiornamento**. Android potrebbe chiedere di autorizzare le installazioni da KitsuStream nelle impostazioni. Torna all’app e conferma l’aggiornamento nel programma di installazione di sistema. Se necessario, riapri KitsuStream al termine.

## Pubblicazione su GitHub

Usa una release pubblica stabile in [Kijiiin/KitsuStream-2](https://github.com/Kijiiin/KitsuStream-2/releases). Usa il tag **v1.0.1**. Allega i file con questi nomi esatti, rispettando le maiuscole.

| Variante | File per v1.0.1 | Codice interno |
| --- | --- | --- |
| Telefono e tablet | `KitsuStream-Android-1.0.1.apk` | 23 |
| Telefono e tablet Compat | `KitsuStream-Android-32bit-1.0.1.apk` | 23 |
| Android TV | `KitsuStream-Android-TV-1.0.1.apk` | 10 |
| Android TV Compat | `KitsuStream-Android-TV-32bit-1.0.1.apk` | 10 |
| Windows | `KitsuStream-Windows-1.0.1-x64.exe` | — |

Per la prossima release aumenta sia la versione che il codice interno e usa un nuovo tag corrispondente. Compila prima le interfacce con `npm --prefix apps/client run build:github`. La chiave TMDB è estraibile dai pacchetti. Tieni il file di configurazione e le chiavi di firma fuori dal repository. Il programma di aggiornamento ignora bozze e prerelease.

La build standard include le librerie native ARM64 e x86_64. Quella Compat è adatta anche ai sistemi a 32 bit. L'app cerca sempre la variante installata, anche se il processore supporta entrambe le versioni.

## Compilazione e verifiche

Servono JDK 17, Android SDK 35 e Gradle 8.11.1. Esegui i comandi nella rispettiva cartella di progetto e conserva l’APK di ogni build prima di passare alla successiva. Gradle usa lo stesso percorso di uscita per entrambe le varianti.

Per Android, da `apps/android`

```powershell
gradle -PkitsuMobileCompat=false :app:testDebugUnitTest :app:lintRelease :app:assembleRelease
gradle -PkitsuMobileCompat=true :app:testDebugUnitTest :app:lintRelease :app:assembleRelease
```

Per Android TV, da `apps/android-tv`

```powershell
gradle -PkitsuTvCompat=false :app:testDebugUnitTest :app:lintRelease :app:assembleRelease
gradle -PkitsuTvCompat=true :app:testDebugUnitTest :app:lintRelease :app:assembleRelease
node --test app/src/test/js/catalog-compat.test.cjs
```

La chiave e le password di firma restano fuori dal repository. Prima di aprire il programma di installazione, l’app controlla dimensione e SHA-256 indicati da GitHub, firma dell’APK, identificativo, variante e numeri di versione. Il permesso di lettura temporaneo è limitato al file dell’aggiornamento.
