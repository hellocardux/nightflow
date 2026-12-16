# Nightflow · 0.6.0

![Un lupo osserva il villaggio sotto la luna](assets/cover/village.webp)

Assistente del narratore per partite dal vivo con 8–24 giocatori. L’app è bilingue, funziona nel browser e conserva le partite sul dispositivo. Non richiede account.

## Iscrizioni Live · 0.6.0

1. Il narratore seleziona **Apri iscrizioni** e mostra il QR o copia l’invito. I giocatori inseriscono il nome e confermano. L’elenco si aggiorna automaticamente.
2. **Chiudi iscrizioni** blocca gli ingressi. Segui il senso orario, a partire dal primo posto. Trascina le maniglie o scegli il numero di posto. Tocca i nomi per correggerli, distingui gli omonimi, aggiungi chi non ha telefono o riapri le iscrizioni.
3. Con 8–24 giocatori puoi verificare e modificare il mazzo. **Invia le carte coperte** consegna la carta a ciascun browser già registrato. Il narratore può controllare chi ha aperto la carta e consultare in privato le carte manuali. Avvia la notte quando tutti sono pronti.
4. A fine partita scegli **Rigioca con lo stesso gruppo**, **Modifica il gruppo** o **Chiudi stanza**. Il primo comando mantiene i posti, il secondo riapre le iscrizioni. Le carte della partita successiva arrivano allo stesso indirizzo.

Ogni iscrizione è legata a un cookie del browser per quella stanza. Usa lo stesso browser anche se riapri l’invito. Chiunque abbia il link può iscriversi finché la raccolta è aperta. Non è prevista verifica anagrafica. Prima della distribuzione il server comunica ai partecipanti solo il proprio nome, il conteggio e lo stato delle iscrizioni. I posti manuali non sono prenotabili con il link. Se un telefono cambia dopo la distribuzione, il narratore può liberare il posto, che diventa temporaneamente selezionabile da chi ha l’invito.

La versione 0.6.0 usa le stesse cinque tabelle della 0.5.0. Nessuna migrazione per chi ha già installato Live. Distribuire insieme il client e i due file PHP nella cartella di anteprima.

## Inserimento manuale e Live con scelta del posto

La modalità Classica resta locale. In Live, dopo aver verificato il mazzo, premi **Distribuisci con QR**. Ogni partecipante inquadra il codice, sceglie il proprio posto e conferma. La carta si apre subito. Chi non ha telefono può giocare con l’aiuto del narratore. Con **Inizia la notte** si bloccano gli ingressi. Il narratore continua a condurre la partita e a registrare i voti dal suo dispositivo.

Il primo che conferma occupa il posto. La stanza è pensata per gruppi di fiducia e non verifica l’identità. Un altro browser può occupare un posto ancora libero. Mostra il QR solo al tavolo. In caso di errore libera il posto dalla barra Live, uno alla volta dopo l’avvio. Se un ruolo è trapelato, rimescola in sala d’attesa. La revoca non cancella ciò che è già stato visto. Le carte finali sono pubbliche nella stanza e il finale Live è definitivo. Usa un solo browser del narratore, anche per riprendere dall’archivio.

In Live si inviano al server i nomi, i ruoli, gli stati e la cronaca pubblica. Il narratore conserva localmente scelte notturne, voti e note. I telefoni rileggono lo stato quando sono in primo piano. Offline il narratore può continuare e inviare l’ultimo stato alla riconnessione. Evita di uscire prima della conferma. Il file HTML autonomo rimane solo Classico.

### Installazione di prova

- PHP 8.4 con PDO MySQL e database InnoDB. Servire il branch Live su HTTPS in una directory separata `/nightflow-preview/` del dominio. Nessun accesso in scrittura alla cartella di produzione. Non condividere la preview pubblicamente prima dei test su hosting e dei limiti sulle richieste.
- Il file di configurazione rimane un livello sopra DOCUMENT_ROOT, in `nightflow-config/database.php`. Restituisce un array con host, port opzionale, database, username e password. Eseguire una volta `scripts/setup.php` da CLI accanto a questo file. Non inserire mai le credenziali nel repository.
- Le stanze scadono dopo sei ore dalla creazione o dall’ultimo aggiornamento di gioco. **Chiudi stanza** elimina subito i dati dal database. Le nuove stanze innescano anche una pulizia. Per una rimozione periodica indipendente dal traffico copiare `scripts/cleanup.php` accanto a database.php ed eseguirlo da CLI ogni 15 minuti.
- In anteprima usare solo nomi fittizi. Il limite complessivo di 100 stanze è una precauzione per i test. Prima di aprire al pubblico configurare limiti per la creazione sul provider e misurare il carico effettivo.
- Test con `node --test`. Per `node qa/live-api.cjs` e `node qa/lobby-api.cjs` usare solo un database di prova e un server locale su 127.0.0.1:8082, con più worker PHP. Le richieste di prova generano e chiudono stanze reali sul server locale.
- QR generati sul dispositivo con qrcode-generator 2.0.4 (Kazuhiko Arase, MIT, licenza in qr.js).

## Avvio rapido

Dalla radice del progetto esegui il comando seguente oppure usa `avvia-app.bat` su Windows.

```sh
python -m http.server 5173 --bind 127.0.0.1
```

Apri [la pagina locale](http://127.0.0.1:5173/). Premi **Prova con 12 nomi**, poi **Verifica i ruoli**. Puoi cambiare mazzo, rimescolare e mostrare le assegnazioni prima di iniziare. Per una partita reale inserisci i nomi in ordine di posto, in senso orario. Due nomi uguali si distinguono dal posto.

La pagina usa moduli ES e richiede un server HTTP. Per ottenere la versione autonoma scaricabile esegui `node scripts/preview.mjs` con Node 22 o successivo. Apri `Nightflow-0.6.0.html` in un browser. Contiene le stesse schermate, le regole e le risorse grafiche. Usa un archivio separato e non registra il service worker. La persistenza di un file locale dipende dal browser.

## Partita

- **Modalità Master** è disattivata di default. Puoi attivarla da **Opzioni partita** o durante il gioco dalla barra superiore e dal menu. La barra modifica solo la partita in corso, anche dopo una ricarica. Le copie importate ripartono in modalità normale. Usa il lucchetto prima di passare il dispositivo. Anche in modalità normale il Tavolo e i responsi privati restano riservati al narratore.
- In **Impostazioni** scegli **Dimensione icone Master** (Piccole o Normali). La preferenza resta memorizzata per tutte le partite sul dispositivo, si applica subito con Master attivo e mantiene inalterati testo e comandi.
- Le indicazioni Master usano il ruolo attuale, anche per il Mitomane. Il copione pubblico resta separato. In **Tavolo** i nomi degli eliminati appaiono in rosso con lo stato in chiaro e il totale dei vivi e degli eliminati.
- **Nascondi automaticamente** è disattivato di default. In **Opzioni partita** scegli la preferenza iniziale. Dal menu puoi cambiarla per la sola partita in corso. Se attivo, lo schermo si copre al cambio app o dopo 30, 60 o 300 secondi di inattività. Ogni interazione riavvia il conto. Il lucchetto manuale rimane disponibile. Tieni premuto per 900 ms o usa la conferma alternativa per scoprire lo schermo. I dati locali e gli export non sono cifrati.
- Apri il libro per consultare le nove schede dei ruoli. Ogni scheda contiene obiettivo, tempi di intervento, istruzioni per il narratore e un esempio.
- Leggi la chiamata e seleziona un posto o **Nessuno**. Il Veggente riceve subito il responso privato. Le chiamate restano in copione per i fantasmi, che non usano poteri. Il riepilogo consente di correggere una scelta prima della fine della notte.
- L’opzione della prima notte risparmia il tavolo. Altrimenti i Lupi scelgono un giocatore vivo che non sia Lupo. Dalla seconda notte la Guardia può proteggere un altro giocatore. Il Criceto è immune ai Lupi. Se individuato dal Veggente, muore soltanto insieme a una vittima effettiva dei Lupi.
- I Massoni si riconoscono alla prima notte. Dalla seconda il Medium conosce l’esito dell’ultimo voto. Alla fine della seconda il Mitomane può copiare un Lupo o il Veggente. Se ci sono due Veggenti, condividono la singola scelta prevista dal regolamento dell’app.
- **Discussione**. Parlano solo i vivi. I fantasmi ascoltano senza comunicare o rivelare il ruolo, di notte chiudono gli occhi e possono vincere con la fazione. Il timer è facoltativo e parte da tre minuti nelle nuove installazioni.
- **Due turni con arringhe** è la modalità iniziale e segue la votazione del [regolamento di Lupus in Tabula](https://www.dvgiochi.com/giochi/lupusintabula/download/LupusInTabulaITARules.pdf). Partendo dal posto successivo al Benvenuto, tutti indicano un vivo. I fantasmi lo fanno in silenzio. I due più votati si difendono. Gli altri vivi votano in segreto e mostrano i gettoni contemporaneamente. Registra solo i due totali. Le parità si risolvono in senso orario dal Benvenuto, anche per scegliere il secondo indiziato se il primo riceve tutti i voti.
- Con **Voto unico con fantasmi**, variante rapida usata anche per riprendere i salvataggi della 0.2.1, il primo voto decide direttamente l’eliminazione.
- Gli umani vincono eliminando i Lupi. I Lupi vincono raggiungendo la parità con gli umani. L’Indemoniato conta come umano ma vince con i Lupi. Il Criceto è escluso dal conteggio e vince da solo se ancora vivo al termine.
- **Annulla** ripristina una transizione di fase. A partita finita puoi ripartire dallo stesso elenco, verificare i posti e generare nuovi ruoli.

## Dati e aggiornamenti

L’app riusa gli archivi `cardux-db` e `cardux:` della 0.1.1 sulla stessa origine. Preferisce IndexedDB, poi localStorage e infine la memoria temporanea. In caso di problemi esportare la partita prima di chiudere. In **Archivio** si può importare un file JSON o incollare il contenuto. L’import crea una copia con nuovo ID e senza cronologia di annullamento. I file con assegnazioni incompatibili vengono rifiutati. Le partite precedenti già salvate localmente mantengono le assegnazioni originali.

Per l’installazione PWA usare HTTPS o localhost. Attendere **Disponibile offline** dopo la prima apertura online. A ogni nuova versione aggiornare il suffisso della cache in `sw.js` e l’elenco delle risorse, poi chiudere le vecchie schede e riaprire l’app. Prima di un rilascio verificare l’aggiornamento della cache e la ripresa offline su dispositivo.

## Sviluppo e prove

Nessuna compilazione richiesta per il sito statico. `app.js` gestisce l’interfaccia, `engine.js` regole e transizioni, `storage.js` persistenza e importazione, `i18n.js` testi italiani e inglesi. Le icone vettoriali sono in `assets/roles`. I font locali Inter e Lora mantengono le licenze OFL in `assets/fonts`.

```sh
node --test
node scripts/preview.mjs
```

### Verifica al tavolo prima della pubblicazione

Coinvolgere tre narratori. Per ogni prova annotare dispositivo, lingua, numero di giocatori, tempo di voto, correzioni, aiuti richiesti e rivelazioni involontarie. Confrontare con la 0.1.1 a parità di gruppo.

1. Preparare 8, 12 o 24 posti. Provare due omonimi e una modifica dopo la prima distribuzione.
2. Completare due cicli con timer acceso, correzione di un voto, blocco per inattività e ripresa dopo una ricarica. Provare un pareggio e una Guardia eliminata.
3. Chiudere la PWA, disattivare la connessione e riaprire. Provare importazione, ritorno all’archivio e nuova partita.
4. Registrare se tutti e tre completano due cicli senza aiuti e senza mostrare ruoli privati.

## Modifiche rispetto alla 0.1.1

- **0.1.2** — Correzioni al motore, alle assegnazioni e al blocco automatico.
- **0.1.3** — Moduli ES, salvataggi, timer indipendente dalla vista, importazione come copia e cache dedicata.
- **0.2.0** — Chiamate guidate, annuncio pubblico, correzione dei voti, riepilogo e rivincita.
- **0.2.1** — Marchio, illustrazione, icone, temi Blu notte e Nebbia rossa, font locali e anteprima autonoma.
- **0.3.0** — Copertura automatica facoltativa, discussione separata, doppio voto, guida bilingue e icone gotiche.
- **0.4.0** — Modalità Master, stato del tavolo e icone illustrate distinte per sagoma e colore.
- **0.4.1** — Dimensione delle icone Master configurabile.

Un progetto di [Massimo Cardolicchio](https://cardux.it).
