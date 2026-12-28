// La barra dei quadri conosciuti, in alto sotto il nome dello stile: un trattino per quadro
// (o per un gruppo di quadri, quando sono tanti) e il conteggio, per esempio 7/19.
//
// Un quadro è «conosciuto» se l'ultima risposta data era giusta: indovinarlo aggiunge uno,
// sbagliarne uno che si conosceva toglie uno, sbagliarne uno mai indovinato non cambia nulla.
// Ogni selezione (Celebri, Tutti gli stili, un singolo stile) conta solo le partite giocate lì:
// finché non la si prova resta a 0.

import { poolFor } from './scheduler.js';
import { dotText } from './dots.js';

const MAX_MARKS = 40;

/** Riempie un elemento .known-bar con n trattini, accesi fino a `part` (0–1). È l'unica barra dell'app. */
export function fillMarks(bar, n, part) {
  if (bar.children.length !== n) bar.replaceChildren(...Array.from({ length: n }, () => document.createElement('i')));
  const marks = [...bar.children];
  marks.forEach((m, i) => {
    m.style.setProperty('--i', String(i));
    m.style.setProperty('--f', String(Math.max(0, Math.min(1, part * n - i))));
  });
  return marks;
}
export const marksFor = (total) => Math.min(total, MAX_MARKS);

/** Dove si contano i quadri di una selezione: Opzioni e Scritta hanno conteggi separati. */
export const selectionKey = (movement, mode) => (mode === 'written' ? `${movement}+scritta` : movement);

export function isKnown(state, work, movement, mode = state.settings.mode) {
  const set = state.known[selectionKey(movement, mode)];
  return Boolean(set && set[work.id]);
}

export function knownIn(catalog, state, movement, mode = state.settings.mode) {
  const pool = poolFor(catalog, movement);
  return { known: pool.filter((w) => isKnown(state, w, movement, mode)).length, total: pool.length };
}

export function createKnownBar(bar, count, reducedMotion) {
  let marks = [];
  let shown = { known: null, total: null };

  function set(known, total, { animate = false } = {}) {
    if (known === shown.known && total === shown.total) return;
    const n = marksFor(total);
    const at = (k) => (k / total) * n;
    marks = fillMarks(bar, n, known / total);
    const value = document.createElement('span');
    value.className = 'known-value';
    value.appendChild(dotText(known, { pitch: 1.6, fixed: true, dot: 0.92 }));
    count.replaceChildren(value, dotText(`/${total}`, { pitch: 1.6, fixed: true, dot: 0.92 }));

    if (animate && shown.total === total && !reducedMotion.matches) {
      // il trattino toccato si accende d'ambra: cresce se il quadro è conquistato, cade se è perso
      const up = known > shown.known;
      const m = marks[Math.min(n - 1, Math.ceil(at(Math.max(known, shown.known)) - 1e-6) - 1)];
      m.animate(up
        ? [{ background: 'var(--amber)', transform: 'scaleY(1)' }, { background: 'var(--amber)', transform: 'scale(1.6, 3.4)', offset: 0.3 }, { background: 'var(--amber)', transform: 'none', offset: 0.75 }, { transform: 'none' }]
        : [{ background: 'var(--amber)', transform: 'none', opacity: 1 }, { background: 'var(--amber)', transform: 'translateY(9px)', opacity: 0, offset: 0.55 }, { transform: 'none', opacity: 0, offset: 0.56 }, { transform: 'none', opacity: 1 }],
      { duration: up ? 900 : 800, easing: 'ease-out' });
      value.animate([{ color: 'var(--amber-ink)' }, { color: 'var(--amber-ink)', offset: 0.6 }, {}], { duration: 1100 });
    }
    shown = { known, total };
  }
  return { set };
}
