# KitsuStream

Le app per Windows, Android e Android TV includono il catalogo e usano lo stesso account Firebase. I siti rimangono separati. Per compilare le app parti dalla [guida al catalogo installato](apps/client/README.md).

| Progetto | Sorgenti | Dove si usa |
| --- | --- | --- |
| Sito principale | [sites/main/](sites/main/) | [KitsuStream](https://kitsu-stream-2.vercel.app/) |
| Sito mobile | [sites/mobile/](sites/mobile/) | [KitsuStream Mobile](https://kitsustream-mobile.vercel.app/) |
| App Windows | [apps/windows/](apps/windows/) | Installer EXE |
| App Android | [apps/android/](apps/android/) | APK per telefono |
| App Android TV | [apps/android-tv/](apps/android-tv/) | APK per TV |

## Dove fare una modifica

- **Pagine web** — usa [sites/main/app/](sites/main/app/) per il sito principale e [sites/mobile/app/](sites/mobile/app/) per quello mobile. Entrambi hanno cartelle `components`, `lib` e `public`.
- **App installabili** — [apps/client/](apps/client/) prepara le due interfacce dai sorgenti esistenti. Compila prima questo progetto.
- **Windows** — [apps/windows/](apps/windows/) contiene l'app Electron e il gestore del catalogo locale.
- **Telefono e TV** — [apps/android/](apps/android/) e [apps/android-tv/](apps/android-tv/) condividono [android-local](apps/android-local/) e [android-updates](apps/android-updates/).

## Deploy e distribuzione

- Imposta la Root Directory del progetto Vercel principale su `sites/main` e quella del progetto mobile su `sites/mobile`.
- Mantieni la configurazione nei progetti Vercel. I file [.env.example del sito principale](sites/main/.env.example) e [.env.example del sito mobile](sites/mobile/.env.example) elencano le variabili. Le [regole Firestore](firestore.rules) restano nella radice.
- Per aggiornare un APK installato usa la stessa firma e un `versionCode` più alto della versione distribuita. Conserva la chiave di firma fuori dal repository. Pubblica i file installabili nelle [Releases](https://github.com/Kijiiin/KitsuStream-2/releases).
