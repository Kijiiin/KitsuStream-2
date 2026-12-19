# KitsuStream per Android TV 1.0.0

La nuova serie di release usa i tag `v1.0.0`, `v1.0.1` e successivi. La versione interna della TV sale a 9. **Aggiornamenti** è raggiungibile con il telecomando nella barra del catalogo. Per compilare serve anche la cartella condivisa [android-updates](../android-updates/README.md).

## Compatibilità mantenuta dalla versione precedente

La 1.3.1 corregge il caricamento di AnimeUnity su WebView prive di `AbortSignal.any` o `AbortSignal.timeout`. Mantiene la pagina e i filtri di ricerca anche sulle versioni più vecchie di `URLSearchParams`. La correzione è inclusa nell’APK e non richiede un nuovo deploy del sito.

Per verificare la compatibilità del catalogo, eseguire `node --test app/src/test/js/catalog-compat.test.cjs` con Node 22 o successivo dalla cartella `apps/android-tv`.

Il pacchetto `app.kitsustream.tv` usa il catalogo principale con navigazione per telecomando, player a schermo intero e libreria dei download. L'interfaccia TV è contenuta nell'APK. Al primo avvio dopo la versione 1.2.1 può essere necessario accedere di nuovo perché cambia il dominio del catalogo. Utilizzare Android 8 o successivo e Android System WebView aggiornato.

## Telecomando

| Comando | Risultato |
| --- | --- |
| Frecce | Spostano il riquadro di selezione. Nella Home si passa direttamente tra locandine. |
| OK | Apre una scheda, conferma una scelta o apre la tastiera su un campo. |
| Indietro | Chiude il menu o la finestra, poi torna alla pagina precedente. |
| OK con comandi nascosti | Mette in pausa o riprende il video. |
| OK tenuto per almeno 0,6 secondi | Avanza di 85 secondi. |
| Sinistra e destra con comandi nascosti | Spostano il video di 10 secondi per pressione. |
| Su o giù nel video | Mostra i comandi e riporta il cursore sui pulsanti dopo un salto. |
| Su dalla fila di riproduzione | Raggiunge Segna come visto e Prossimo episodio quando disponibili. |
| Indietro durante il video | Nasconde i comandi aperti. Se sono già nascosti, esce dal player. |

Per aggiungere un titolo alla lista, aprire la scheda e scegliere **Salva nella lista**. Per le serie, **AutoNext** è inizialmente disattivato. La preferenza resta memorizzata sulla TV. Quando si passa all'episodio successivo, manualmente o con AutoNext, il player attende la conferma del salvataggio prima di avanzare. Il completamento rimuove il punto di ripresa.

## Dati e download

- Per film e serie online servono l'accesso e un profilo attivo per sincronizzare il minutaggio e abilitare i comandi di completamento.
- Anime usa la lista e le cartelle dedicate del sito. I minutaggi e gli episodi visti sono locali alla TV e separati per profilo. L'episodio successivo deve essere disponibile nella stessa lingua. I sottotitoli incorporati nel video restano visibili.
- Film e serie scaricabili possono essere salvati come MKV o MP4. Si possono scegliere le risoluzioni compatibili con le tracce disponibili. La libreria dei download si apre anche senza connessione. L'avanzamento offline richiede che il file dell'episodio successivo sia disponibile. Le conferme di visione vengono accodate per il profilo attivo.
- La scelta manuale della cartella dipende dalla presenza del selettore di file di Android. Su Android 10 e successivi è disponibile anche la destinazione predefinita Download. Per i contenuti protetti o non compatibili il download potrebbe non essere disponibile.

## Compilazione

JDK 17, Android SDK 35 e Gradle 8.11.1. Dalla cartella `apps/android-tv` eseguire

```powershell
gradle :app:testDebugUnitTest :app:lintRelease :app:assembleRelease
```

La versione standard usa FFmpeg per MKV, MP4 e sottotitoli nei file. Supporta ARM64 e x86_64. Per sistemi a 32 bit o per un APK più piccolo compilare con `gradle -PkitsuTvCompat=true :app:testDebugUnitTest :app:lintRelease :app:assembleRelease`. Questa versione usa il multiplexer MP4 di Android e non include le librerie native. Non incorpora sottotitoli nei nuovi download. Restano disponibili le tracce dello streaming e dei file importati. Entrambe le versioni hanno lo stesso identificativo e sono alternative.

Per un ambiente di prova, impostare `-PkitsuTvUrl=https://dominio-del-catalogo` oppure `KITSU_TV_URL`. Il valore predefinito è `https://kitsu-stream-2.vercel.app`. Usare soltanto un dominio HTTPS di fiducia che offra le stesse API del catalogo principale. Gradle genera un APK release da firmare con la chiave della distribuzione precedente. Le credenziali di firma vanno conservate fuori dal repository.

I test Robolectric coprono la navigazione del player, i comandi multimediali, la visibilità dei pulsanti, il completamento con conferma, il recupero dagli errori, la separazione dei profili e le preferenze dei download. Per un collaudo sul dispositivo verificare tastiera e telecomando reali, ripresa dopo standby, tracce, spazio libero, selettore di file e riproduzione in modalità offline.
