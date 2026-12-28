// Scelta delle risposte sbagliate: artisti plausibili, pesati.
//   confusioni personali 6 · confusedWith curato 5 · stesso movimento 3
//   · movimento vicino o stessa epoca: 2 in tutto, divisi fra tutti i candidati vicini.
// Un artista che hai confuso con quello giusto ha in più un posto quasi assicurato fra le opzioni.

import { FAMOUS, isMix } from './famous.js';

const W_PERSONAL = 6;
const W_CURATED = 5;
const W_SAME_MOVEMENT = 3;
const W_NEAR = 1;
const NEAR_SHARE = 2;        // peso complessivo dei «vicini»: come 2 artisti vicini
const W_FILL = 0.2;
const P_PERSONAL = 0.9;      // probabilità di riproporre una tua confusione

function lifeOverlap(a, b) {
  if (!a.born || !a.died || !b.born || !b.died) return 0;
  return Math.min(a.died, b.died) - Math.max(a.born, b.born);
}

function weightedSample(weights, n) {
  const entries = [...weights.entries()].filter(([, w]) => w > 0);
  const out = [];
  while (out.length < n && entries.length > 0) {
    const total = entries.reduce((s, [, w]) => s + w, 0);
    let r = Math.random() * total;
    let i = 0;
    for (; i < entries.length - 1; i++) {
      r -= entries[i][1];
      if (r <= 0) break;
    }
    out.push(entries[i][0]);
    entries.splice(i, 1);
  }
  return out;
}

/**
 * @param catalog   catalogo con artistById e movementById
 * @param artist    artista giusto
 * @param state     stato salvato (per le confusioni personali)
 * @param movement  'all', 'famous' (solo artisti celebri, anche fra le risposte) oppure l'id del movimento su cui ci si allena
 * @returns array di id di artisti (n elementi se possibile)
 */
export function pickDistractors(catalog, artist, state, movement = 'all', n = 3) {
  const order = (id) => (catalog.movementById[id] ? catalog.movementById[id].order : 0);
  const weights = new Map();
  const add = (id, w) => {
    if (id === artist.id || !catalog.artistById[id]) return;
    weights.set(id, (weights.get(id) || 0) + w);
  };

  const personal = new Map();     // artisti scelti al posto di questo, con quante volte
  for (const [key, count] of Object.entries(state.confusions || {})) {
    const [right, chosen] = key.split('>');
    if (count > 0 && right === artist.id) { add(chosen, W_PERSONAL); if (catalog.artistById[chosen]) personal.set(chosen, count); }
    if (count > 0 && chosen === artist.id) add(right, W_PERSONAL / 2);
  }
  // Prima una tua confusione (quasi sempre), poi il resto per pesi.
  const pick = (pool) => {
    const mine = new Map([...personal].filter(([id]) => pool.has(id)));
    const first = mine.size > 0 && Math.random() < P_PERSONAL ? weightedSample(mine, 1) : [];
    const rest = new Map([...pool].filter(([id]) => !first.includes(id)));
    return first.concat(weightedSample(rest, n - first.length));
  };
  for (const id of artist.confusedWith || []) add(id, W_CURATED);

  // Gli artisti «vicini» (movimento accanto o stessa epoca) si dividono un peso complessivo fisso:
  // nel Novecento quasi tutti sono contemporanei di tutti e altrimenti coprirebbero lo stesso movimento.
  const near = [];
  const fill = new Set();
  for (const other of catalog.artists) {
    if (other.id === artist.id) continue;
    if (other.movement === artist.movement) add(other.id, W_SAME_MOVEMENT);
    else if (Math.abs(order(other.movement) - order(artist.movement)) <= 1 || lifeOverlap(other, artist) >= 15) near.push(other.id);
    else if (!weights.has(other.id)) { add(other.id, W_FILL); fill.add(other.id); }
  }
  for (const id of near) add(id, (W_NEAR * NEAR_SHARE) / near.length);

  // Allenamento su un solo movimento: si resta nel movimento finché bastano gli artisti.
  if (!isMix(movement)) {
    const inMovement = new Map([...weights].filter(([id]) => catalog.artistById[id].movement === movement));
    if (inMovement.size >= n) return pick(inMovement);
    const picked = [...inMovement.keys()];
    for (const id of picked) weights.delete(id);
    return picked.concat(weightedSample(weights, n - picked.length));
  }

  if (movement === 'famous') for (const id of [...weights.keys()]) if (!FAMOUS.has(id)) weights.delete(id);

  // Tutti gli stili: i riempitivi servono solo se mancano candidati veri.
  const strong = new Map([...weights].filter(([id]) => !fill.has(id)));
  return pick(strong.size >= n ? strong : weights);
}

export function shuffle(arr) {
  const a = arr.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}
