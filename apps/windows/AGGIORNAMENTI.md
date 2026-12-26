# Aggiornamenti di KitsuStream per Windows

La versione 1.0.0 introduce il controllo delle release condivise di [Kijiiin/KitsuStream-2](https://github.com/Kijiiin/KitsuStream-2/releases). La prima installazione di questa serie è manuale. Chi arriva dalla 3.0.4 può chiudere KitsuStream e avviare il nuovo installer sullo stesso account Windows, senza disinstallare la versione precedente. L’identificativo dell’app e la cartella dei dati restano gli stessi.

Dalla versione 1.0.1 compila prima il [catalogo locale](../client/README.md) con `npm --prefix apps/client run build:github` dalla radice del repository. L'installer include la chiave TMDB, estraibile da chiunque lo scarichi.

## Pubblicare una release

1. Crea una release pubblica e stabile nello stesso repository. Per la prima usa il tag `v1.0.0`.
2. Allega `KitsuStream-Windows-1.0.0-x64.exe` tra i file della release. Nella stessa release puoi allegare anche gli APK Android e Android TV, comprese le due versioni a 32 bit. L'app Windows ignora i file APK.
3. Pubblica la release quando l’EXE è stato caricato completamente. Il solo caricamento dei sorgenti e la sola creazione del tag non rendono disponibile l’aggiornamento.
4. Per le versioni successive incrementa la versione incorporata nell’app prima di compilarla. Mantieni la stessa versione nel tag e nel nome dell’installer. Non rinominare un installer di una vecchia build.

| Versione nell’app | Tag GitHub | Allegato Windows |
| --- | --- | --- |
| 1.0.0 | `v1.0.0` | `KitsuStream-Windows-1.0.0-x64.exe` |
| 1.0.1 | `v1.0.1` | `KitsuStream-Windows-1.0.1-x64.exe` |
| 1.1.0 | `v1.1.0` | `KitsuStream-Windows-1.1.0-x64.exe` |

I vecchi tag senza la lettera `v` restano separati. Le bozze, le prerelease e le release prive dell’EXE Windows corrispondente vengono ignorate. Per la release di una versione già distribuita usa sempre un nuovo numero di versione più alto.

## Compilare la prossima versione

Da `apps/windows` su Windows x64, per esempio per la 1.0.1, esegui questi comandi con Node.js e npm installati.

```powershell
npm.cmd ci
npm.cmd version 1.0.1 --no-git-tag-version
npm.cmd run test:updates
npm.cmd run build:windows
```

La build crea l’installer in `dist`. Lo script di build non pubblica su GitHub. Conserva nei sorgenti sia `package.json` sia `package-lock.json` aggiornati.

## Aggiornare dal PC

L’app controlla le release all’avvio e ogni sei ore. Apri **Aggiornamenti** dal menu profilo, dall’icona accanto a **Download** o con **Ctrl+U**. Se una nuova versione è disponibile, scegli **Scarica aggiornamento**. Puoi nascondere la finestra durante il download. Alla fine scegli **Installa e riavvia**. Termina o metti in pausa eventuali download di video e attendi la fine delle esportazioni prima di riavviare.

L’app verifica la dimensione e l’impronta SHA-256 indicate per l’EXE nell’[API delle release GitHub](https://docs.github.com/en/rest/releases/releases#list-releases). Ripete la verifica prima di avviare l’installer. La distribuzione resta senza firma digitale Windows. L’accesso in scrittura alle release del repository determina chi può distribuire aggiornamenti.
