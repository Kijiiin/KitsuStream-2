# Aggiornamenti Android e Android TV

Il codice in questa cartella è condiviso dai progetti `apps/android` e `apps/android-tv`. Includi tutte e tre le cartelle quando aggiorni i sorgenti. Non occorre aggiornare i siti.

## Prima installazione

Chi aveva una versione precedente installa manualmente una volta l’APK 1.0.0 della propria variante, senza disinstallare l’app. Lo stesso identificativo e la stessa firma consentono l’aggiornamento. Il numero interno passa da 21 a 22 sul telefono e da 8 a 9 sulla TV.

Su telefono e tablet apri l’icona accanto a Scaricati o la voce **Aggiornamenti** del profilo. Sulla TV usa le frecce e il tasto OK sulla voce **Aggiornamenti** della barra principale. La verifica parte anche all’apertura dell’app e viene ripetuta dopo sei ore di utilizzo del catalogo. Se è disponibile una nuova versione compare **Aggiorna** sulla TV e un indicatore sull’icona del telefono.

Scegli **Scarica aggiornamento**. Puoi nascondere la schermata mentre usi l’app. Terminato il download scegli **Installa aggiornamento**. Android potrebbe chiedere di autorizzare le installazioni da KitsuStream nelle impostazioni. Torna all’app e conferma l’aggiornamento nel programma di installazione di sistema. Se necessario, riapri KitsuStream al termine.

## Pubblicazione su GitHub

Usa una release pubblica stabile in [Kijiiin/KitsuStream-2](https://github.com/Kijiiin/KitsuStream-2/releases). Per la prima release comune usa il tag **v1.0.0**. Allega i file con questi nomi esatti, rispettando le maiuscole.

| Variante | File per v1.0.0 | Codice interno |
| --- | --- | --- |
| Telefono e tablet | `KitsuStream-Android-1.0.0.apk` | 22 |
| Telefono e tablet Compat | `KitsuStream-Android-32bit-1.0.0.apk` | 22 |
| Android TV | `KitsuStream-Android-TV-1.0.0.apk` | 9 |
| Android TV Compat | `KitsuStream-Android-TV-32bit-1.0.0.apk` | 9 |
| Windows | `KitsuStream-Windows-1.0.0-x64.exe` | — |

Per la prossima release imposta `versionName '1.0.1'` e aumenta `versionCode` a 23 per Android e 10 per la TV nei rispettivi `app/build.gradle`. Ricompila e firma le quattro varianti con la stessa chiave, aggiorna i nomi dei file e pubblicali con tag `v1.0.1`. I tag precedenti privi della v, le bozze e le prerelease sono ignorati. Il pacchetto sorgenti ZIP serve al repository, non al programma di installazione.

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
