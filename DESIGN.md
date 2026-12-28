# Design brief – App quiz opere d’arte (PWA)

## Contesto

Web app PWA installabile, per uso personale, da usare in verticale su telefono. Quiz infinito «di chi è questo dipinto?» con ripetizione spaziata. I dipinti arrivano da fonti aperte (Wikimedia Commons, Met Open Access). Questo documento descrive solo lo stile grafico e il comportamento dell’interfaccia, non l’architettura.

## Concept

Parete di museo di notte: sfondo blu navy molto scuro, dipinto incorniciato da un passe-partout avorio con filo sottile, nomi in maiuscolo spaziato come targhette, e un’ispirazione Nothing (numeri a matrice di punti, etichette monospaziate in maiuscolo, un solo colore di accento). Sobrio, ariosissimo, niente decorazioni.

Regole generali:

- Un solo colore di accento (ambra), usato per streak, errori e piccoli segnali.
- Angoli quasi vivi: raggio 0–2 px su pulsanti e riquadri.
- Bordi sempre sottili (0,5–1 px), niente ombre, niente gradienti.
- Tutto il testo di interfaccia in MAIUSCOLO con spaziatura tra le lettere.
- Sezioni separate da filetti, non da riquadri o card.

## Palette

| Ruolo | Nome | Hex |
| --- | --- | --- |
| Sfondo (parete) | navy scuro | `#060E1F` |
| Passe-partout, risposta giusta | avorio | `#E9E6DD` |
| Filo del passe-partout | grigio acciaio | `#9AA3AE` |
| Testo principale | bianco-azzurro | `#ECEEF3` |
| Testo secondario (scheda) | grigio-blu chiaro | `#AEB8CC` |
| Testo spento / etichette | grigio-blu | `#6F7E9C` |
| Risposte non scelte dopo la risposta | blu spento | `#4A5B7F` |
| Filetti e bordi risposte | blu scuro | `#1C2A47` |
| Filetti in evidenza | blu medio | `#2B3F68` |
| Tracce delle barre | blu scurissimo | `#16233F` |
| Accento (streak, errore, segnali) | ambra | `#F2A93B` |

Note: `#6F7E9C` su `#060E1F` ha un contrasto al limite, da usare solo per etichette piccole non essenziali; verificarlo con un controllo di contrasto in fase di sviluppo. Meta tag `theme-color` e `background_color` del manifest: `#060E1F`.

## Tipografia

Tutti i font sono open source (Google Fonts), da includere in locale per l’uso offline della PWA.

| Uso | Font | Stile |
| --- | --- | --- |
| Nomi degli artisti, risposte, titoli di scheda | Cinzel | 400/500, 12–14 px, maiuscolo, spaziatura 0,1 em |
| Etichette, pulsanti, metadati | DM Mono | 400/500, 11 px, maiuscolo, spaziatura 0,08–0,2 em |
| Numeri (streak, statistiche, percentuali) | cifre a pallini tondi (`js/dots.js`), uguali ovunque | A pallini solo i numeri che misurano come vai (streak, record, quadri indovinati, percentuali); quelli dentro una frase restano nel carattere del testo |
| Testo discorsivo (spiegazioni nella scheda) | sans leggibile, per esempio Inter | 12–13 px, interlinea 1,5, colore testo secondario; il testo «Perché non…» in corsivo |

## Componenti

**Barra superiore**

- A sinistra l’etichetta della modalità in DM Mono (per esempio `TUTTI GLI STILI`, oppure `IMPRESSIONISMO · SCRITTA`).
- A destra lo streak: un pallino ambra di 6 px e il numero a pallini.
- Streak = numero di risposte corrette consecutive; si azzera al primo errore. Nei singoli stili si gioca a giri: un quadro indovinato non torna finché non si sono indovinati tutti, poi lo streak si chiude (il record resta) e si sceglie fra un altro giro e un altro stile. In Celebri e Tutti gli stili non ha limite. I due record si vedono in Collezione.
- Nessun contatore di progresso: il quiz è un loop infinito.

**Dipinto con cornice**

- Passe-partout avorio che avvolge l’immagine con spessore uniforme (padding 9 px nella schermata di quiz, 6–7 px quando il dipinto si rimpicciolisce).
- Filo sottile `#9AA3AE` da 0,5 px tracciato all’interno del passe-partout, a circa 5 px dal bordo.
- La cornice si adatta alle proporzioni dell’opera: il passe-partout «segue» l’immagine, con larghezza e altezza massime (circa 62 % dell’altezza dello schermo e larghezza dello schermo meno 64 px), così funziona uguale per orizzontali e verticali.
- Caricamento: passe-partout vuoto con una fila di puntini che pulsa piano.

**Riquadri delle risposte** (nessuna numerazione)

- Altezza minima 48 px (area toccabile), bordo 0,5 px `#1C2A47`, nome in Cinzel centrato, distanza di 8–9 px tra una risposta e l’altra.
- Risposta giusta dopo la scelta: sfondo avorio, testo navy, spunta a destra.
- Risposta sbagliata scelta: bordo e testo ambra, X a destra.
- Le altre: testo e bordo spenti (`#4A5B7F`, bordo `#22335A`).

**Modalità scritta (difficile)**

- Al posto delle opzioni: un campo con solo la riga sotto (0,5 px `#3A4C74`), testo in Cinzel 15 px, cursore ambra.
- Sotto il campo la nota `BASTA IL COGNOME` in DM Mono.
- Pulsante `INVIA` a bordo avorio sopra la tastiera.
- Il confronto della risposta deve tollerare piccole sviste di battitura (per esempio «Pisaro») e accettare solo il cognome.

**Pulsanti** (`CONTINUA`, `INVIA`, `INIZIA`)

- Larghezza piena, bordo 0,5 px avorio, testo DM Mono 11 px con spaziatura 0,2 em, sfondo trasparente. Nessun pulsante pieno, salvo la risposta giusta.

**Scheda dopo la risposta**

- Il dipinto si rimpicciolisce in alto (larghezza circa 104–112 px) e sotto restano visibili la risposta giusta e quella scelta.
- Poi un filetto e la scheda: nome in Cinzel 13 px, riga DM Mono con anno · movimento · tecnica, museo.
- Blocco `PERCHÉ NON <ARTISTA SCELTO>`: filetto ambra a sinistra di 1,5 px, etichetta ambra in DM Mono, testo in corsivo. Contenuto da definire in seguito; per ora segnaposto.
- In fondo il pulsante `CONTINUA`.

**Barre di precisione**

- La stessa barra a trattini ovunque (`fillMarks` in `js/known.js`): un trattino per quadro, al massimo 40; per le percentuali 20 trattini da 5%. Numero a pallini a destra, con `/` e `%` lisci.

## Schermate

1. **Quiz a opzioni**: barra superiore, dipinto grande al centro, quattro risposte sotto. Niente domanda scritta: bastano le opzioni.
2. **Quiz scritto**: dipinto più piccolo (larghezza circa 132 px), campo di testo, `INVIA`, tastiera di sistema.
3. **Scheda dopo la risposta**: descritta sopra; lo streak mostra già il nuovo valore (azzerato dopo un errore).
4. **Allenati**: titolo `ALLENATI`; interruttore a due voci `OPZIONI | SCRITTA` (voce attiva avorio con testo navy); elenco `STILE` con `TUTTI GLI STILI` (mix) e un riga per movimento con nome in Cinzel, quadri indovinati in quella selezione (`7/19`, 0 finché non la si gioca) e barra a trattini; la riga selezionata ha filetto ambra a sinistra e testo ambra; in fondo `INIZIA`; se la scelta è cambiata e lo streak non è 0 chiede conferma. Scegliendo uno stile il loop continua solo con opere di quel movimento. Sopra gli stili c’è il **Ripasso** degli ultimi 10, 30 o 50 quadri sbagliati (la scelta resta): non tocca streak e conteggi, i quadri sbagliati di nuovo tornano in coda, e alla fine chiede se fare un altro giro o uscire (si torna in Modalità). I quadri restano nella lista anche se indovinati; ne escono solo quando ce ne sono 50 più recenti. Il ripasso ha uno streak suo, che parte da 0 e non conta per il record; quello del quiz riprende dopo. Dentro il Ripasso, «Confondi spesso» è una tendina con le coppie di pittori scambiate. La voce **Prova** (`js/demo.js`) mostra 3 quadri finti con tre `No` e un `Sì` e serve a vedere i premi di fine giro: non tocca nessun progresso.
5. **Collezione** (prima «Progressi»): due record a pallini (opzioni e scritta); due pareti di quadri sempre in vista, affiancate: si passa dall’una all’altra scorrendo di lato o con i bottoni `OPZIONI | SCRITTA` (che restano in alto), una per le opzioni (cornice avorio liscia) e una per la scritta (cornice barocca tutta d’oro, con volute, foglie d’acanto e perle). Ogni stile ha un disegno originale (`js/emblems.js`) che si completa: cornice vuota, disegno a due toni (tutti i quadri indovinati), colori (tutti al primo colpo nello stesso giro); quello che è vinto resta. A fine giro il riquadro si apre da solo; se c’è un premio nuovo è una festa (`js/party.js`): Giallo dipinge il disegno a pennellate, poi si tuffa e ne escono i colori, con coriandoli che partono da lui; un tocco salta alla fine. Toccando un quadro si apre la scheda con le conquiste, le date e cosa manca.

## Animazioni (morbide e cinematografiche)

- Cambio di dipinto: dissolvenza incrociata di 500 ms; sul dipinto uno zoom lentissimo (da 1,00 a 1,03 in 12 s).
- Risposta giusta: il riquadro si riempie di avorio in 250 ms; lo streak sale con un breve sfarfallio dei punti (150 ms) sul numero.
- Risposta sbagliata: il bordo diventa ambra in 200 ms; dopo 300 ms la risposta giusta si riempie d’avorio; lo streak si spegne e torna a 0.
- Passaggio alla scheda: il dipinto si rimpicciolisce in 400 ms (ease-out) e la scheda entra dal basso in 350 ms con dissolvenza.
- Barre delle statistiche: riempimento in 600 ms alla comparsa della schermata.
- Rispettare `prefers-reduced-motion`: solo dissolvenze brevi, senza zoom né sfarfallio.

## Note per lo sviluppo

- Tema scuro fisso, niente tema chiaro.
- Tutto in italiano; testo dell’interfaccia sempre in maiuscolo via CSS (`text-transform`), non nel testo.
- Aree toccabili minime di 48 px; spazi generosi, la schermata non deve mai sembrare piena.
- I dipinti nelle anteprime erano segnaposto; nell’app usare le immagini reali da Commons e Met, indicando l’origine nella scheda.
- Da definire più avanti: contenuto e generazione della spiegazione «Perché non è…» e regole di scelta del prossimo dipinto (ripetizione spaziata).

## Come verificare

- Confrontare le cinque schermate costruite con le anteprime approvate in chat (quiz, scritto, scheda, allenati, statistiche).
- Provare dipinti orizzontali, verticali e quasi quadrati: il passe-partout deve avere sempre lo stesso spessore e nulla deve uscire dallo schermo.
- Controllare lo streak: sale con ogni risposta giusta, si azzera con l’errore, il record si aggiorna.
- Controllare il contrasto del testo spento e la leggibilità dei numeri a pallini sul telefono reale.
- Installare la PWA e verificare colori della barra di stato e della schermata di avvio.
