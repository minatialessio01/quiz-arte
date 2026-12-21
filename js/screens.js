// Schermate ALLENATI, PROGRESSI (statistiche) e IMPOSTAZIONI.
import { computeStats } from './stats.js';
import { save } from './store.js';

const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');

function el(tag, className, text) {
  const e = document.createElement(tag);
  if (className) e.className = className;
  if (text !== undefined) e.textContent = text;
  return e;
}

/** Numero in Doto con unità facoltativa; «—» quando non ci sono dati. */
function numberEl(value, { size = 'sm', unit = '', amber = false } = {}) {
  const wrap = el('span', 'value');
  if (value === null || value === undefined) {
    wrap.appendChild(el('span', 'value-none', '—'));
    return wrap;
  }
  // Doto disegna lo 0 con una barra (sembra un rombo): si mostra la O, tonda e larga uguale,
  // come lo zero a pallini dello streak. Chi usa la lettura vocale sente il numero vero.
  const num = el('span', `num num-${size}${amber ? ' is-amber' : ''}`, String(value).replace(/0/g, 'O'));
  num.setAttribute('aria-label', String(value));
  wrap.appendChild(num);
  if (unit) wrap.appendChild(el('span', 'unit', unit));
  return wrap;
}

function barEl(percent, weak) {
  const bar = el('div', `bar${weak ? ' is-weak' : ''}`);
  const fill = el('div', 'bar-fill');
  fill.dataset.w = percent === null ? '0' : String(percent);
  bar.appendChild(fill);
  return bar;
}

/** Riempie le barre con l'animazione di 600 ms quando la schermata compare. */
function animateBars(root) {
  const fills = root.querySelectorAll('.bar-fill');
  fills.forEach((f) => { f.style.transition = 'none'; f.style.width = '0'; });
  const go = () => fills.forEach((f) => {
    f.style.transition = '';
    f.style.width = `${f.dataset.w}%`;
  });
  if (reducedMotion.matches) {
    fills.forEach((f) => { f.style.width = `${f.dataset.w}%`; });
    return;
  }
  requestAnimationFrame(() => requestAnimationFrame(go));
}

// ---------------------------------------------------------------- MODALITÀ (prima «Allenati»)

export function renderTrain(root, catalog, state, onStart, pallino) {
  const stats = computeStats(catalog, state);
  let movement = state.settings.movement;
  let mode = state.settings.mode;

  root.innerHTML = '';
  const scroll = el('div', 'page-scroll');
  scroll.appendChild(el('h1', 'page-title', 'Modalità'));

  // Come rispondere
  scroll.appendChild(el('p', 'label', 'Rispondi'));
  scroll.appendChild(choices([['options', 'Opzioni'], ['written', 'Scritta']], mode, (v) => { mode = v; }));

  // Stile
  scroll.appendChild(el('p', 'label label-section', 'Stile'));
  const list = el('ul', 'style-list');
  const rows = [];
  const addRow = (id, name, percent, weak, mix) => {
    const li = el('li');
    const b = el('button', 'style-row');
    b.type = 'button';
    const head = el('div', 'row-head');
    const title = el('span', 'row-name', name);
    head.appendChild(title);
    if (mix) head.appendChild(el('span', 'row-note', 'Mix'));
    head.appendChild(numberEl(percent, { unit: percent === null ? '' : '%' }));
    b.appendChild(head);
    b.appendChild(barEl(percent, weak));
    b.addEventListener('click', () => { movement = id; refresh(); });
    li.appendChild(b);
    list.appendChild(li);
    rows.push([id, b]);
  };
  addRow('all', 'Tutti gli stili', stats.recentPct, false, true);
  for (const m of stats.movements) addRow(m.id, m.name, m.pct, m.id === stats.weakestId, false);
  scroll.appendChild(list);
  root.appendChild(scroll);

  // INIZIA
  const footer = el('div', 'page-footer');
  const start = el('button', 'btn', 'Inizia');
  start.type = 'button';
  start.addEventListener('click', () => onStart({ mode, movement }));
  footer.appendChild(start);
  root.appendChild(footer);

  function refresh() {
    let selected = null;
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
  refresh();
  animateBars(root);
}

// ---------------------------------------------------------------- STATISTICHE

export function renderStats(root, catalog, state, pallino) {
  const s = computeStats(catalog, state);
  root.innerHTML = '';
  const scroll = el('div', 'page-scroll');
  scroll.appendChild(el('h1', 'page-title', 'Progressi'));

  // Due numeri grandi
  const big = el('div', 'big-row');
  const bigCell = (label, value, amber) => {
    const c = el('div', amber ? 'big big-streak' : 'big');
    c.appendChild(el('p', 'label', label));
    c.appendChild(numberEl(value, { size: 'lg', amber }));
    big.appendChild(c);
  };
  bigCell('Streak', s.streak, true);
  bigCell('Record', s.record, false);
  scroll.appendChild(big);

  // Righe
  const row = (label, valueNode) => {
    const r = el('div', 'stat-row');
    r.appendChild(el('span', 'label label-inline', label));
    r.appendChild(valueNode);
    scroll.appendChild(r);
  };
  row(`Precisione · ultime ${Math.min(100, s.recentTotal) || 100}`, numberEl(s.recentPct, { size: 'md', unit: s.recentPct === null ? '' : '%' }));
  row('Dipinti visti', numberEl(s.seen, { size: 'md', unit: `/ ${s.totalWorks}` }));

  // Precisione per movimento
  scroll.appendChild(el('p', 'label label-section', 'Per movimento'));
  const list = el('div', 'mov-list');
  for (const m of s.movements) {
    const weak = m.id === s.weakestId;
    const item = el('div', `mov-row${weak ? ' is-weak' : ''}`);
    const head = el('div', 'row-head');
    head.appendChild(el('span', 'row-name row-name-sm', m.name));
    head.appendChild(numberEl(m.pct, { unit: m.pct === null ? '' : '%', amber: weak }));
    item.appendChild(head);
    item.appendChild(barEl(m.pct, weak));
    list.appendChild(item);
  }
  scroll.appendChild(list);

  // Da ripassare
  const last = el('div', 'stat-row stat-row-last');
  last.appendChild(el('span', 'label label-inline', 'Da ripassare'));
  last.appendChild(numberEl(s.review, { size: 'md', amber: true }));
  scroll.appendChild(last);

  root.appendChild(scroll);
  animateBars(root);

  // Il pallino si posa accanto al numero grande dello streak, come il suo pallino in alto;
  // se dall'ultima visita il record è salito, lo dice.
  // Giallo si siede dentro la pagina, nel posto lasciato a sinistra del numero (come in alto).
  const streakNum = big.querySelector('.big-streak .value');
  if (pallino && streakNum) {
    const beaten = state.record > (state.recordSeen || 0);
    if (beaten) { state.recordSeen = state.record; save(state); }
    pallino.perch(streakNum, {
      clip: scroll,
      rs: 1.5,
      word: beaten ? 'RECORD!' : null,
      pt: (_, r) => ({ x: r.left + 9, y: r.top + r.height * 0.46 }),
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

/** Nome (e nota) sopra, scelte a tutta larghezza sotto. */
function choiceRow(name, note, seg) {
  const row = el('div', 'set-row set-row-stack');
  const text = el('span');
  text.appendChild(el('span', 'set-name', name));
  if (note) text.appendChild(el('span', 'set-note', note));
  row.append(text, seg);
  return row;
}

/**
 * onChange(chiave) dopo ogni modifica (già salvata in state.settings);
 * onReset() dopo che i progressi sono stati azzerati (con doppia conferma).
 */
export function renderSettings(root, catalog, state, { onChange, onReset, version, barTuning = false }) {
  const set = (key, value) => { state.settings[key] = value; save(state); onChange(key); };
  root.innerHTML = '';
  const scroll = el('div', 'page-scroll');
  scroll.appendChild(el('h1', 'page-title', 'Impostazioni'));

  // Testo
  scroll.appendChild(el('p', 'label', 'Dimensione del testo'));
  scroll.appendChild(choices(
    [['s', 'A', 'Piccolo'], ['m', 'A', 'Normale'], ['l', 'A', 'Grande'], ['xl', 'A', 'Molto grande']],
    state.settings.textSize, (v) => set('textSize', v), 'text-size',
  ));
  scroll.appendChild(el('p', 'text-preview', 'Così appaiono le scritte dell’app: le risposte, la scheda del dipinto, le statistiche.'));

  // Barra in basso: solo nell'app installata su Android, dove sotto c'è la fascia del gesto «home»
  if (barTuning) {
    scroll.appendChild(el('p', 'label label-section', 'Barra in basso'));
    const row = el('div', 'set-row');
    const text = el('span');
    text.append(
      el('span', 'set-name', 'Distanza dal fondo'),
      el('span', 'set-note', 'Finché sembra equidistante dai bordi'),
    );
    const step = el('div', 'stepper');
    const minus = el('button', '', '−');
    const plus = el('button', '', '+');
    const value = el('span', 'stepper-value');
    minus.type = plus.type = 'button';
    minus.setAttribute('aria-label', 'Abbassa la barra');
    plus.setAttribute('aria-label', 'Alza la barra');
    let v = state.settings.barBottom ?? 4;
    const show = () => { value.textContent = String(v); minus.disabled = v <= 0; plus.disabled = v >= 24; };
    const change = (d) => { v = Math.max(0, Math.min(24, v + d)); show(); set('barBottom', v); };
    minus.addEventListener('click', () => change(-1));
    plus.addEventListener('click', () => change(1));
    show();
    step.append(minus, value, plus);
    row.append(text, step);
    const g0 = el('div', 'set-group');
    g0.appendChild(row);
    scroll.appendChild(g0);
  }

  // Suoni e vibrazione
  scroll.appendChild(el('p', 'label label-section', 'Suoni e vibrazione'));
  const g1 = el('div', 'set-group');
  g1.appendChild(switchRow('Suoni', 'Dopo ogni risposta', state.settings.sound !== false, (on) => set('sound', on)));
  g1.appendChild(switchRow('Vibrazione', 'Quando sbagli', state.settings.vibration !== false, (on) => set('vibration', on)));
  scroll.appendChild(g1);

  // Gioco
  scroll.appendChild(el('p', 'label label-section', 'Giallo'));
  const g2 = el('div', 'set-group');
  g2.appendChild(choiceRow('Scenette di Giallo', 'Quando non tocchi lo schermo', choices(
    [['all', 'Spesso'], ['few', 'Di rado'], ['off', 'Mai']], state.settings.scenes || 'all', (v) => set('scenes', v),
  )));
  scroll.appendChild(g2);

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
    el('p', 'prose', `Quiz Arte · ${catalog.works.length} dipinti di ${catalog.artists.length} artisti, ${catalog.movements.length} movimenti.`),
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
  const resetNote = el('span', 'set-note', 'Streak, record e statistiche');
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
        resetNote.textContent = 'Streak, record e statistiche';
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
