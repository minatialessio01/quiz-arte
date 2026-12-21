# Quiz Arte

PWA personale per imparare ad associare i dipinti ai loro autori. Stile grafico: `DESIGN.md`.
HTML, CSS e JavaScript puri (moduli ES), senza framework e senza build.

## Provare sul PC

```powershell
powershell -ExecutionPolicy Bypass -File tools\serve.ps1
```

Poi apri http://localhost:8080/ (meglio con la vista «telefono» degli strumenti per sviluppatori del browser).

Navigazione: tocco sull'etichetta in alto a sinistra → ALLENATI (modalità e stile, poi INIZIA);
tocco sullo streak in alto a destra → STATISTICHE. Modalità e stile si possono anche passare
nell'indirizzo: `?modo=scritta`, `?modo=opzioni`, `?stile=impressionismo`, `?stile=tutti`.

Autotest di confronto scritto, distrattori e ripetizione spaziata: http://localhost:8080/tools/selftest.html
(lavora su dati finti, i progressi salvati non vengono toccati).

## Catalogo

- `tools/curated.json` è l'elenco curato a mano: movimenti, artisti (nome italiano, varianti, frase «come riconoscerlo», artisti con cui si confonde) e opere (QID Wikidata; facoltativi `title`, `year`, `technique`, `museum`, `commons` per correggere i dati).
- `tools/build-catalog.ps1` legge l'elenco, prende i metadati da Wikidata e le immagini da Wikimedia Commons (solo pubblico dominio o CC0), le riduce a 1280 px e scrive `data/catalog.json` e `img/works/`.

```powershell
powershell -ExecutionPolicy Bypass -File tools\build-catalog.ps1
```

Gli avvisi finiscono in `tools/build-report.txt`. Con `-Force` riscarica tutte le immagini.
I font si scaricano con `tools/get-fonts.ps1` (già fatto: sono in `fonts/`).

## Offline (service worker)

`sw.js` salva l'app intera in una cache con la versione nel nome, e ogni dipinto visto o precaricato
in una cache delle immagini. Senza rete il quiz sceglie solo dipinti già salvati.

**Prima di ogni pubblicazione** va aggiornata la versione (e l'elenco dei file dell'app):

```powershell
powershell -ExecutionPolicy Bypass -File tools\bump-sw.ps1
```

Sul server locale il service worker è spento (altrimenti la cache nasconderebbe le modifiche);
per provarlo: `localStorage.setItem('quizArte.sw', '1')` nella console del browser.
Le icone si rigenerano con `tools\make-icons.ps1`.

## Pubblicare su GitHub Pages

```powershell
git init; git add .; git commit -m "Quiz Arte"
gh repo create quiz-arte --public --source . --push
gh api repos/<utente>/quiz-arte/pages -X POST -f "source[branch]=main" -f "source[path]=/"
```

L'app sarà su `https://<utente>.github.io/quiz-arte/`. Su Android: Chrome → menu → «Installa app». Su iPhone: Safari → Condividi → «Aggiungi alla schermata Home».

## Struttura

```
index.html, css/, js/        app
data/catalog.json            catalogo generato
img/works/                   dipinti
fonts/                       font in locale (SIL Open Font License)
tools/                       script per catalogo, font e server di prova
```
