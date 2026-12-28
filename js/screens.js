// Schermate MODALITÀ, COLLEZIONE e IMPOSTAZIONI.
import { topConfusions, reviewWorks, REVIEW_SIZES } from './stats.js';
import { PRIZES, prizesFor, stageOf } from './prizes.js';
import { pictureSvg } from './emblems.js';
import { ask } from './dialog.js';
import { save, MAX_MISTAKES } from './store.js';
import { FAMOUS } from './famous.js';
import { knownIn, fillMarks, marksFor } from './known.js';
import { dotText } from './dots.js';

const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');

function el(tag, className, text) {
  const e = document.createElement(tag);
  if (className) e.className = className;
  if (text !== undefined) e.textContent = text;
  return e;
}

const PITCH = { sm: 1.6, md: 2.1, lg: 4.5 };   // distanza tra i pallini delle cifre, in px

/** Numero a pallini con il resto spento (total → «/19», unit → «%»); una lineetta quando non ci sono dati. */
function numberEl(value, { size = 'sm', unit = '', total = null, amber = false } = {}) {
  const none = value === null || value === undefined;
  const opt = { pitch: PITCH[size], dot: size === 'sm' ? 0.92 : undefined };
  const wrap = el('span', 'value');
  wrap.setAttribute('role', 'img');
  wrap.setAttribute('aria-label', none ? 'nessun dato' : `${value}${unit}${total === null ? '' : ` su ${total}`}`);
  const num = el('span', `num${none ? ' is-none' : ''}${amber && !none ? ' is-amber' : ''}`);
  num.appendChild(dotText(none ? '-' : value, opt));
  wrap.appendChild(num);
  const rest = none ? '' : `${total === null ? '' : `/${total}`}${unit}`;
  if (rest) {
    const r = el('span', 'num is-rest');
    r.appendChild(dotText(rest, opt));
    wrap.appendChild(r);
  }
  return wrap;
}

/** La barra a trattini, la stessa in alto nel quiz: n trattini, accesi fino a part (0–1). */
function barEl(part, n) {
  const bar = el('div', 'known-bar row-bar');
  bar.dataset.part = String(part || 0);
  bar.dataset.n = String(n);
  fillMarks(bar, n, 0);
  return bar;
}

/** I trattini si accendono uno dopo l'altro quando la schermata compare. */
function animateBars(root) {
  const go = () => root.querySelectorAll('.row-bar').forEach((b) => fillMarks(b, Number(b.dataset.n), Number(b.dataset.part)));
  if (reducedMotion.matches) go(); else requestAnimationFrame(() => requestAnimationFrame(go));
}

// ---------------------------------------------------------------- MODALITÀ (prima «Allenati»)

export function renderTrain(root, catalog, state, { onStart, onReview, onDemo, pallino, reviewing }) {
  let movement = state.settings.movement;
  let mode = state.settings.mode;

  root.innerHTML = '';
  const scroll = el('div', 'page-scroll');
  scroll.appendChild(el('h1', 'page-title', 'Modalità'));

  // Come rispondere
  scroll.appendChild(el('p', 'label', 'Rispondi'));
  scroll.appendChild(choices([['options', 'Opzioni'], ['written', 'Scritta']], mode, (v) => { mode = v; rows.forEach(([, , count]) => count()); }));

  // Ripasso: una riga che si sceglie come uno stile, con quanti quadri rivedere
  const REVIEW = 'review';
  const wrong = reviewWorks(catalog, state).length;
  const reviewHead = el('div', 'label-row');
  reviewHead.append(el('p', 'label', 'Ripasso'), el('p', 'label', 'Ultimi sbagliati'));
  scroll.appendChild(reviewHead);
  const reviewBox = el('div', 'review-box');
  const reviewRow = el('button', 'style-row');
  reviewRow.type = 'button';
  reviewRow.disabled = wrong === 0;
  const reviewNote = el('span', 'row-text', wrong ? `Ne hai ${wrong}${wrong === MAX_MISTAKES ? ', il massimo' : ''}` : 'Qui arrivano i quadri che sbagli');
  reviewRow.append(el('span', 'row-name', 'Quadri sbagliati'), reviewNote);
  reviewRow.addEventListener('click', () => { movement = REVIEW; refresh(); });
  reviewBox.appendChild(reviewRow);
  if (wrong) reviewBox.appendChild(sizeChoice(state, () => { movement = REVIEW; refresh(); }));
  scroll.appendChild(reviewBox);

  // Confondi spesso: una sottosezione del ripasso, che si apre con un tocco
  const pairs = topConfusions(catalog, state);
  if (pairs.length) {
    const head = el('button', 'fold-head');
    head.type = 'button';
    head.setAttribute('aria-expanded', 'false');
    head.append(el('span', 'row-name', 'Confondi spesso'), el('span', 'chev', '›'));
    const fold = el('div', 'fold');
    const mix = el('div', 'mix-list');
    mix.inert = true;
    for (const { names, times } of pairs) {
      const r = el('div', 'mix-row');
      const count = el('span', 'row-text mix-times', times === 1 ? '1 volta' : `${times} volte`);
      r.append(el('span', 'mix-names', names.join(' e ')), count);
      mix.appendChild(r);
    }
    fold.appendChild(mix);
    head.addEventListener('click', () => {
      const open = head.getAttribute('aria-expanded') !== 'true';
      head.setAttribute('aria-expanded', String(open));
      mix.inert = !open;
      // le righe sotto si spostano: se Giallo è posato su una di loro la segue
      if (pallino) pallino.follow(new Promise((r) => setTimeout(r, reducedMotion.matches ? 60 : 320)));
    });
    scroll.append(head, fold);
  }

  // Stile
  const styleHead = el('div', 'label-row');
  styleHead.append(el('p', 'label', 'Stile'), el('p', 'label', 'Quadri indovinati'));
  scroll.appendChild(styleHead);
  const list = el('ul', 'style-list');
  const rows = [];
  const addRow = (id, name, note = '') => {
    const li = el('li');
    const b = el('button', 'style-row');
    b.type = 'button';
    const head = el('div', 'row-head');
    const title = el('span', 'row-name', name);
    head.appendChild(title);
    b.appendChild(head);
    if (note) b.appendChild(el('span', 'row-note', note));
    // Opzioni e Scritta hanno conteggi separati: si aggiornano quando si cambia in alto
    const { total } = knownIn(catalog, state, id, mode);
    const bar = barEl(0, marksFor(total));
    b.appendChild(bar);
    let value = null;
    const count = () => {
      const { known } = knownIn(catalog, state, id, mode);
      const next = numberEl(known, { total });
      if (value) value.replaceWith(next); else head.appendChild(next);
      value = next;
      bar.dataset.part = String(known / total);
      if (root.contains(bar)) fillMarks(bar, marksFor(total), known / total);
    };
    count();
    b.addEventListener('click', () => { movement = id; refresh(); });
    li.appendChild(b);
    list.appendChild(li);
    rows.push([id, b, count]);
  };
  // La prova: tre quadri finti, senza conteggi
  const DEMO = 'demo';
  const demoRow = el('button', 'style-row');
  demoRow.type = 'button';
  const demoNote = el('span', 'row-note', '3 quadri finti, non contano');
  const demoHead = el('div', 'row-head');
  demoHead.append(el('span', 'row-name', 'Prova'));
  demoRow.append(demoHead, demoNote);
  demoRow.addEventListener('click', () => { movement = DEMO; refresh(); });
  const demoItem = el('li');
  demoItem.appendChild(demoRow);
  list.appendChild(demoItem);
  rows.push([DEMO, demoRow, () => {}]);

  addRow('famous', 'Celebri', `${FAMOUS.size} artisti`);
  addRow('all', 'Tutti gli stili', `${catalog.artists.length} artisti`);
  for (const m of catalog.movements.slice().sort((a, b) => a.order - b.order)) addRow(m.id, m.name);
  scroll.appendChild(list);
  root.appendChild(scroll);

  // INIZIA
  const footer = el('div', 'page-footer');
  const start = el('button', 'btn', 'Inizia');
  start.type = 'button';
  start.addEventListener('click', async () => {
    if (movement === REVIEW) {
      if (!onReview(mode)) reviewNote.textContent = 'Senza rete questi quadri non si possono mostrare: riprova quando sei online.';
      return;
    }
    if (movement === DEMO) {
      if (!onDemo(mode)) demoNote.textContent = 'Senza rete non si può';
      return;
    }
    const changed = mode !== state.settings.mode || movement !== state.settings.movement;
    if (changed && state.streak > 0 && !(await ask({
      title: `Perdi lo streak di ${state.streak}?`,
      text: `Cambiando modalità la serie riparte da 0. Il record resta ${state.records[state.settings.mode]}.`,
      yes: 'Cambia e ricomincia',
      no: 'Annulla',
    }))) return;
    onStart({ mode, movement });
  });
  footer.appendChild(start);
  root.appendChild(footer);

  function refresh() {
    let selected = movement === REVIEW ? reviewRow : null;
    reviewRow.classList.toggle('is-selected', movement === REVIEW);
    reviewRow.setAttribute('aria-pressed', String(movement === REVIEW));
    rows.forEach(([id, b]) => {
      b.classList.toggle('is-selected', id === movement);
      b.setAttribute('aria-pressed', String(id === movement));
      if (id === movement) selected = b;
    });
    // Il pallino fa da segno sullo stile scelto: si posa a sinistra del nome.
    if (pallino && selected && pallino.perchedOn() !== selected) {
      pallino.perch(selected, {
        clip: scroll,
        pt: (row, r) => {
          const name = row.querySelector('.row-name').getBoundingClientRect();
          return { x: r.left + 0.75, y: name.top + name.height / 2 };
        },
      });
    }
  }
  if (reviewing === 'review' && wrong) movement = REVIEW;
  if (reviewing === 'demo') movement = DEMO;
  refresh();
  animateBars(root);
}

/** Quanti quadri ripassare: gli ultimi 10, 30 o 50 sbagliati (la scelta resta). */
function sizeChoice(state, onPick) {
  return choices(REVIEW_SIZES.map((n) => [n, String(n), `Ultimi ${n}`]), state.settings.reviewSize, (n) => {
    state.settings.reviewSize = n;
    save(state);
    onPick();
  }, 'size-choice');
}

/** La stessa scelta nel riquadro di fine ripasso; count: quanti ce ne sono in tutto. */
export function reviewSizePicker(state, count) {
  const box = el('div', 'size-pick');
  const note = el('p', 'row-text');
  const tell = () => {
    const n = state.settings.reviewSize;
    note.textContent = count >= n ? `Gli ultimi ${n} sbagliati` : count === 1 ? 'Per ora ne hai uno solo' : `Per ora ne hai ${count}: li rivedi tutti`;
  };
  box.append(sizeChoice(state, tell), note);
  tell();
  return box;
}

// ---------------------------------------------------------------- COLLEZIONE (prima «Progressi»)

const MODE_NAMES = { options: 'Opzioni', written: 'Scritta' };
const STAGE_NAMES = ['cornice vuota', 'disegno conquistato', 'a colori'];
const day = (t) => new Date(t).toLocaleDateString('it-IT', { day: 'numeric', month: 'long', year: 'numeric' });

/** La scheda di un quadro: cosa si è conquistato, quando, e cosa manca. */
function showPicture(p, mode) {
  const art = el('div', 'ask-art');
  art.appendChild(pictureSvg(p.id, stageOf(p.won), mode));
  const steps = el('ul', 'steps');
  const step = (stage, name, how, when, extra = null) => {
    const li = el('li', when ? 'step is-won' : 'step');
    const text = el('div', 'step-text');
    text.append(el('p', 'step-name', name), el('p', 'step-how', how));
    if (when) text.appendChild(el('p', 'step-when', `Conquistato il ${day(when)}`));
    else {
      const missing = el('p', 'step-when', 'Da conquistare');
      text.appendChild(missing);
      if (extra) missing.append(' · ', extra);
    }
    li.append(pictureSvg(p.id, when ? stage : 0, mode), text);
    steps.appendChild(li);
  };
  step(1, 'Il disegno', `Indovina tutti e ${p.total} i quadri dello stile`, p.won.known, numberEl(p.known, { total: p.total }));
  step(2, 'I colori', 'Indovinali tutti al primo colpo, nello stesso giro', p.won.first);
  return ask({ title: p.name, text: MODE_NAMES[mode], art, body: steps, no: 'Chiudi' });
}

/** La parete di un modo di rispondere: un quadro per stile. */
function hangWall(wall, styles, mode) {
  if (wall.firstChild) return;
  for (const p of styles) {
    const li = el('li');
    const b = el('button', 'wall-item');
    b.type = 'button';
    const stage = stageOf(p.won);
    b.append(pictureSvg(p.id, stage, mode), el('span', 'wall-name', p.name));
    if (stage === 0) b.appendChild(numberEl(p.known, { total: p.total }));
    b.setAttribute('aria-label', `${p.name}: ${STAGE_NAMES[stage]}`);
    b.addEventListener('click', () => showPicture(p, mode));
    li.appendChild(b);
    wall.appendChild(li);
  }
}

export function renderCollection(root, catalog, state, { pallino }) {
  root.innerHTML = '';
  const scroll = el('div', 'page-scroll');
  scroll.appendChild(el('h1', 'page-title', 'Collezione'));

  // I due record: Giallo si siede accanto a quello del modo in cui si sta giocando
  const big = el('div', 'big-row');
  for (const [mode, label] of [['options', 'Record opzioni'], ['written', 'Record scritta']]) {
    const c = el('div', mode === state.settings.mode ? 'big big-home' : 'big');
    c.append(el('p', 'label', label), numberEl(state.records[mode], { size: 'lg' }));
    big.appendChild(c);
  }
  scroll.appendChild(big);

  // Le due pareti, una accanto all'altra: si passa dall'una all'altra scorrendo di lato o con i due bottoni
  const MODES = ['options', 'written'];
  const styles = Object.fromEntries(MODES.map((m) => [m, prizesFor(catalog, state, m)]));
  const slides = el('div', 'slides');
  const walls = MODES.map((m) => {
    const wall = el('ul', 'wall');
    wall.setAttribute('aria-label', `Quadri vinti con ${MODE_NAMES[m]}`);
    slides.appendChild(wall);
    return wall;
  });
  const hang = (i) => hangWall(walls[i], styles[MODES[i]], MODES[i]);
  const smooth = !window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  let heading = 0;       // tra il tocco su un bottone e l'arrivo, lo scorrimento non cambia il bottone acceso
  const show = (m, animate = true) => {
    const i = MODES.indexOf(m);
    hang(i);
    clearTimeout(heading);
    heading = setTimeout(() => { heading = 0; }, 700);
    slides.scrollTo({ left: walls[i].offsetLeft - walls[0].offsetLeft, behavior: animate && smooth ? 'smooth' : 'instant' });
  };
  const pick = choices(MODES.map((m) => [m, MODE_NAMES[m]]), state.settings.mode, (m) => show(m), 'wall-choice');
  [...pick.children].forEach((b, i) => {
    const list = styles[MODES[i]];
    const won = list.reduce((n, p) => n + PRIZES.filter((t) => p.won[t]).length, 0);
    b.appendChild(numberEl(won, { total: list.length * PRIZES.length }));
  });
  slides.addEventListener('pointerdown', () => { clearTimeout(heading); heading = 0; walls.forEach((_, i) => hang(i)); });
  slides.addEventListener('scroll', () => {
    if (!heading) pick.paint(MODES[Math.round(slides.scrollLeft / (slides.clientWidth || 1)) ? 1 : 0]);
  }, { passive: true });
  scroll.append(pick, slides, el('p', 'prose wall-note', 'Quando indovini tutti i quadri di uno stile, nella cornice compare il disegno. Se li indovini tutti al primo colpo, prende i colori.'));
  root.appendChild(scroll);
  show(state.settings.mode, false);
  // l'altra parete si prepara appena la schermata è comparsa
  setTimeout(() => { if (root.contains(slides)) walls.forEach((_, i) => hang(i)); }, 900);

  // Se dall'ultima visita un record è salito, Giallo lo dice.
  if (pallino) {
    const sum = state.records.options + state.records.written;
    const beaten = sum > (state.recordSeen || 0);
    if (beaten) { state.recordSeen = sum; save(state); }
    pallino.perch(big.querySelector('.big-home .value'), {
      clip: scroll,
      rs: 1.5,
      word: beaten ? 'RECORD!' : null,
      pt: (_, r) => ({ x: r.left + 9, y: r.top + r.height * 0.5 }),
    });
  }
}

// ---------------------------------------------------------------- IMPOSTAZIONI

export const TEXT_SIZES = { s: 0.9, m: 1, l: 1.15, xl: 1.3 };

/** Una riga di scelte (segmented): restituisce la funzione che la ridisegna. */
function choices(options, current, onPick, className = '') {
  const seg = el('div', `segmented ${className}`.trim());
  seg.setAttribute('role', 'group');
  const buttons = options.map(([value, label, aria]) => {
    const b = el('button', '', label);
    b.type = 'button';
    if (aria) b.setAttribute('aria-label', aria);
    b.addEventListener('click', () => { onPick(value); paint(value); });
    seg.appendChild(b);
    return [value, b];
  });
  const paint = (v) => buttons.forEach(([value, b]) => b.setAttribute('aria-pressed', String(value === v)));
  paint(current);
  seg.paint = paint;
  return seg;
}

function switchRow(name, note, value, onToggle) {
  const row = el('div', 'set-row');
  const text = el('span');
  text.appendChild(el('span', 'set-name', name));
  if (note) text.appendChild(el('span', 'set-note', note));
  const sw = el('button', 'switch');
  sw.type = 'button';
  sw.setAttribute('role', 'switch');
  sw.setAttribute('aria-label', name);
  sw.setAttribute('aria-checked', String(value));
  sw.addEventListener('click', () => {
    const on = sw.getAttribute('aria-checked') !== 'true';
    sw.setAttribute('aria-checked', String(on));
    onToggle(on);
  });
  row.append(text, sw);
  return row;
}

/**
 * onChange(chiave) dopo ogni modifica (già salvata in state.settings);
 * onReset() dopo che i progressi sono stati azzerati (con doppia conferma).
 */
export function renderSettings(root, catalog, state, { onChange, onReset, version }) {
  const set = (key, value) => { state.settings[key] = value; save(state); onChange(key); };
  root.innerHTML = '';
  const scroll = el('div', 'page-scroll');
  scroll.appendChild(el('h1', 'page-title', 'Impostazioni'));

  // Aspetto
  scroll.appendChild(el('p', 'label', 'Aspetto'));
  scroll.appendChild(choices(
    [['auto', 'Automatico'], ['dark', 'Scuro'], ['light', 'Chiaro']],
    state.settings.theme || 'auto', (v) => set('theme', v), 'theme-choice',
  ));

  // Testo
  scroll.appendChild(el('p', 'label label-section', 'Dimensione del testo'));
  scroll.appendChild(choices(
    [['s', 'A', 'Piccolo'], ['m', 'A', 'Normale'], ['l', 'A', 'Grande'], ['xl', 'A', 'Molto grande']],
    state.settings.textSize, (v) => set('textSize', v), 'text-size',
  ));
  scroll.appendChild(el('p', 'text-preview', 'Così appaiono le scritte dell’app: le risposte, la scheda del dipinto, la collezione.'));

  // Suoni e vibrazione
  scroll.appendChild(el('p', 'label label-section', 'Suoni e vibrazione'));
  const g1 = el('div', 'set-group');
  g1.appendChild(switchRow('Suoni', 'Dopo ogni risposta', state.settings.sound !== false, (on) => set('sound', on)));
  g1.appendChild(switchRow('Vibrazione', 'Quando sbagli', state.settings.vibration !== false, (on) => set('vibration', on)));
  scroll.appendChild(g1);

  // Altro
  scroll.appendChild(el('p', 'label label-section', 'Altro'));
  const g3 = el('div', 'set-group');
  const info = el('button', 'set-row set-link');
  info.type = 'button';
  info.setAttribute('aria-expanded', 'false');
  info.append(el('span', 'set-name', 'Informazioni e crediti'), el('span', 'chev', '›'));
  const credits = el('div', 'credits');
  credits.hidden = true;
  const bySource = {};
  for (const w of catalog.works) {
    const s = (w.image && w.image.source) || 'Altro';
    bySource[s] = (bySource[s] || 0) + 1;
  }
  const sources = Object.entries(bySource).sort((a, b) => b[1] - a[1]).map(([s, n]) => `${s} (${n})`).join(', ');
  credits.append(
    el('p', 'prose', `GialloArt · ${catalog.works.length} dipinti di ${catalog.artists.length} artisti, ${catalog.movements.length} movimenti.`),
    el('p', 'prose', `Immagini da: ${sources}. Le opere ancora protette non sono incluse nell’app: il telefono le scarica e le tiene solo per uso personale.`),
    el('p', 'prose', 'I progressi restano solo su questo telefono.'),
  );
  const ver = el('p', 'card-meta', 'Versione …');
  credits.appendChild(ver);
  Promise.resolve(version).then((v) => { ver.textContent = `Versione ${v || '—'}`; });
  info.addEventListener('click', () => {
    const open = credits.hidden;
    credits.hidden = !open;
    info.setAttribute('aria-expanded', String(open));
  });
  g3.append(info, credits);

  // Azzera: il primo tocco chiede conferma, il secondo (entro 4 s) azzera davvero
  const reset = el('button', 'set-row set-danger');
  reset.type = 'button';
  const resetName = el('span', 'set-name', 'Azzera progressi');
  const resetNote = el('span', 'set-note', 'Streak, record e collezione');
  const resetText = el('span');
  resetText.append(resetName, resetNote);
  reset.appendChild(resetText);
  let armed = null;
  reset.addEventListener('click', () => {
    if (!armed) {
      reset.classList.add('confirm');
      resetName.textContent = 'Tocca di nuovo per azzerare';
      resetNote.textContent = 'Non si può annullare';
      armed = setTimeout(() => {
        armed = null;
        reset.classList.remove('confirm');
        resetName.textContent = 'Azzera progressi';
        resetNote.textContent = 'Streak, record e collezione';
      }, 4000);
      return;
    }
    clearTimeout(armed);
    armed = null;
    reset.classList.remove('confirm');
    resetName.textContent = 'Progressi azzerati';
    resetNote.textContent = 'Si riparte da zero';
    onReset();
  });
  g3.appendChild(reset);
  scroll.appendChild(g3);

  root.appendChild(scroll);
}
