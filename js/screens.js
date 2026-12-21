// Schermate ALLENATI e STATISTICHE.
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
  wrap.appendChild(el('span', `num num-${size}${amber ? ' is-amber' : ''}`, String(value)));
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

// ---------------------------------------------------------------- ALLENATI

export function renderTrain(root, catalog, state, onStart, pallino) {
  const stats = computeStats(catalog, state);
  let mode = state.settings.mode;
  let movement = state.settings.movement;

  root.innerHTML = '';
  const scroll = el('div', 'page-scroll');
  scroll.appendChild(el('h1', 'page-title', 'Allenati'));

  // Modalità
  scroll.appendChild(el('p', 'label', 'Modalità'));
  const seg = el('div', 'segmented');
  seg.setAttribute('role', 'group');
  const modes = [['options', 'Opzioni'], ['written', 'Scritta']];
  const segButtons = modes.map(([value, label]) => {
    const b = el('button', '', label);
    b.type = 'button';
    b.addEventListener('click', () => { mode = value; refresh(); });
    seg.appendChild(b);
    return [value, b];
  });
  scroll.appendChild(seg);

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
    segButtons.forEach(([value, b]) => b.setAttribute('aria-pressed', String(value === mode)));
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
  scroll.appendChild(el('h1', 'page-title', 'Statistiche'));

  // Due numeri grandi
  const big = el('div', 'big-row');
  const bigCell = (label, value, amber) => {
    const c = el('div', 'big');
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
  const streakNum = big.querySelector('.num');
  if (pallino && streakNum) {
    const beaten = state.record > (state.recordSeen || 0);
    if (beaten) { state.recordSeen = state.record; save(state); }
    pallino.perch(streakNum, {
      clip: scroll,
      rs: 1.5,
      word: beaten ? 'RECORD!' : null,
      pt: (_, r) => ({ x: r.left - 14, y: r.top + r.height * 0.46 }),
    });
  }
}
