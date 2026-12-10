# KitsuStream

Due siti su Vercel e tre app installabili, con lo stesso account Firebase.

| Progetto | Sorgenti | Dove si usa |
| --- | --- | --- |
| Sito principale | [sites/main/](sites/main/) | [KitsuStream](https://kitsu-stream-2.vercel.app/) e app Windows |
| Sito mobile | [sites/mobile/](sites/mobile/) | [KitsuStream Mobile](https://kitsustream-mobile.vercel.app/) e le due app Android |
| App Windows | [apps/windows/](apps/windows/) | Installer EXE |
| App Android | [apps/android/](apps/android/) | APK per telefono |
| App Android TV | [apps/android-tv/](apps/android-tv/) | APK per TV |

## Dove fare una modifica

- **Pagine web** — usa [sites/main/app/](sites/main/app/) per il sito principale e [sites/mobile/app/](sites/mobile/app/) per quello mobile. Entrambi hanno cartelle `components`, `lib` e `public`.
- **Windows** — [main.cjs](apps/windows/main.cjs) gestisce l'app Electron. Dalla cartella [apps/windows](apps/windows/) esegui `npm ci` e `npm run build:windows` per compilare l'installer.
- **Telefono Android** — apri [apps/android/](apps/android/) in Android Studio. Usa Android SDK 35 e JDK 17. Da PowerShell puoi compilare una prova con `.\gradlew.bat "-PkitsuMobileUrl=https://kitsustream-mobile.vercel.app" assembleDebug`. Il sorgente dichiara la versione 1.0.0. L'APK 1.1.1 distribuito separatamente proviene da sorgenti più recenti.
- **Android TV** — apri [apps/android-tv/](apps/android-tv/) in Android Studio. Usa Android SDK 35, JDK 17 e Gradle 8.11.1. Compila con `gradle "-PkitsuMobileUrl=https://kitsustream-mobile.vercel.app" :app:assembleRelease`. Icona e banner sono sotto [app/src/main/res](apps/android-tv/app/src/main/res/).

## Deploy e distribuzione

- Imposta la Root Directory del progetto Vercel principale su `sites/main` e quella del progetto mobile su `sites/mobile`.
- Mantieni la configurazione nei progetti Vercel. I file [.env.example del sito principale](sites/main/.env.example) e [.env.example del sito mobile](sites/mobile/.env.example) elencano le variabili. Le [regole Firestore](firestore.rules) restano nella radice.
- Per aggiornare un APK installato usa la stessa firma e un `versionCode` più alto della versione distribuita. Conserva la chiave di firma fuori dal repository. Pubblica i file installabili nelle [Releases](https://github.com/Kijiiin/KitsuStream-2/releases).
