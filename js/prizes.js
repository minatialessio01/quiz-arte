// I giri e i premi.
//
// Nei singoli stili si gioca a giri: un quadro indovinato non torna finché non si sono indovinati
// tutti. Finito il giro lo streak si chiude (il record resta) e si può farne un altro.
// Celebri e Tutti gli stili non hanno giri né premi: lì lo streak non ha limite.
//
// Quattro premi per ogni stile: conoscerne tutti i quadri ('known') e indovinarli tutti al primo
// colpo in uno stesso giro ('first'), con le opzioni e con la scritta. Una volta vinti restano.

import { knownIn, selectionKey } from './known.js';
import { isMix } from './famous.js';
import { save } from './store.js';

export const PRIZES = ['known', 'first'];
const keyOf = (state) => selectionKey(state.settings.movement, state.settings.mode);
const wonIn = (state, key) => state.prizes[key] || (state.prizes[key] = {});

/** I quadri già indovinati nel giro in corso; null dove non si gioca a giri. */
export const lapDone = (state) => (isMix(state.settings.movement) ? null : state.known[keyOf(state)] || {});

/** Il giro dello stile in gioco è finito? */
export function isLapOver(catalog, state) {
  const { movement } = state.settings;
  if (isMix(movement)) return false;
  const { known, total } = knownIn(catalog, state, movement);
  return known >= total;
}

/** Nessun errore nel giro in corso. */
export const isPerfect = (state) => state.slips[keyOf(state)] === 0;

/** A giro finito: assegna i premi e dice quali sono nuovi. */
export function awardPrizes(state) {
  const won = wonIn(state, keyOf(state));
  const fresh = PRIZES.filter((p) => !won[p] && (p === 'known' || isPerfect(state)));
  fresh.forEach((p) => { won[p] = Date.now(); });
  save(state);
  return fresh;
}

/** Si ricomincia: nessun quadro indovinato, nessun errore. */
export function newLap(state) {
  const key = keyOf(state);
  state.known[key] = {};
  state.slips[key] = 0;
  save(state);
}

/** Gli stili in ordine, con i premi vinti e a che punto è il giro. */
export function prizesFor(catalog, state, mode) {
  return catalog.movements.slice().sort((a, b) => a.order - b.order).map((m) => ({
    id: m.id,
    name: m.name,
    won: state.prizes[selectionKey(m.id, mode)] || {},
    ...knownIn(catalog, state, m.id, mode),
  }));
}

/** All'avvio: chi aveva già completato uno stile prima dei premi riceve il primo. */
export function syncPrizes(catalog, state) {
  for (const mode of ['options', 'written']) for (const p of prizesFor(catalog, state, mode)) {
    if (p.known === p.total && !p.won.known) wonIn(state, selectionKey(p.id, mode)).known = Date.now();
  }
  save(state);
}

/** A che punto è il quadro di uno stile: 0 cornice vuota, 1 disegno, 2 a colori. */
export const stageOf = (won) => (won.first ? 2 : won.known ? 1 : 0);
