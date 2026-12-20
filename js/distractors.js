// Scelta delle risposte sbagliate: artisti plausibili, pesati.
//   confusioni personali 6 · confusedWith curato 5 · stesso movimento 3 · movimento vicino o stessa epoca 1

const W_PERSONAL = 6;
const W_CURATED = 5;
const W_SAME_MOVEMENT = 3;
const W_NEAR = 1;
const W_FILL = 0.2;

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
 * @param movement  'all' oppure l'id del movimento su cui ci si allena
 * @returns array di id di artisti (n elementi se possibile)
 */
export function pickDistractors(catalog, artist, state, movement = 'all', n = 3) {
  const order = (id) => (catalog.movementById[id] ? catalog.movementById[id].order : 0);
  const weights = new Map();
  const add = (id, w) => {
    if (id === artist.id || !catalog.artistById[id]) return;
    weights.set(id, (weights.get(id) || 0) + w);
  };

  for (const [key, count] of Object.entries(state.confusions || {})) {
    const [right, chosen] = key.split('>');
    if (count > 0 && right === artist.id) add(chosen, W_PERSONAL);
    if (count > 0 && chosen === artist.id) add(right, W_PERSONAL / 2);
  }
  for (const id of artist.confusedWith || []) add(id, W_CURATED);

  for (const other of catalog.artists) {
    if (other.id === artist.id) continue;
    if (other.movement === artist.movement) add(other.id, W_SAME_MOVEMENT);
    else if (Math.abs(order(other.movement) - order(artist.movement)) <= 1 || lifeOverlap(other, artist) >= 15) add(other.id, W_NEAR);
    else add(other.id, W_FILL);
  }

  // Allenamento su un solo movimento: si resta nel movimento finché bastano gli artisti.
  if (movement !== 'all') {
    const inMovement = new Map([...weights].filter(([id]) => catalog.artistById[id].movement === movement));
    if (inMovement.size >= n) return weightedSample(inMovement, n);
    const picked = [...inMovement.keys()];
    for (const id of picked) weights.delete(id);
    return picked.concat(weightedSample(weights, n - picked.length));
  }

  // Tutti gli stili: i riempitivi servono solo se mancano candidati veri.
  const strong = new Map([...weights].filter(([, w]) => w > W_FILL));
  if (strong.size >= n) return weightedSample(strong, n);
  return weightedSample(weights, n);
}

export function shuffle(arr) {
  const a = arr.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}
