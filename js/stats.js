// Quello che Collezione mostra oltre a record e premi: i pittori scambiati e i quadri da ripassare.

const MIN_TIMES = 2;         // uno scambio capitato una volta sola è un caso

/** Le coppie di pittori scambiate più spesso, in un verso o nell'altro. */
export function topConfusions(catalog, state, max = 3) {
  const pairs = new Map();
  for (const [key, n] of Object.entries(state.confusions)) {
    const ids = key.split('>');
    if (!ids.every((id) => catalog.artistById[id])) continue;
    const id = ids.slice().sort().join('>');
    pairs.set(id, (pairs.get(id) || 0) + n);
  }
  return [...pairs]
    .filter(([, n]) => n >= MIN_TIMES)
    .sort((a, b) => b[1] - a[1])
    .slice(0, max)
    .map(([key, times]) => ({ names: key.split('>').map((id) => catalog.artistById[id].surname || catalog.artistById[id].name), times }));
}

/** I quadri sbagliati l'ultima volta che sono usciti, dal più vecchio. */
export function reviewWorks(catalog, state) {
  const rec = (w) => state.works[w.id];
  return catalog.works
    .filter((w) => rec(w) && rec(w).seen > 0 && rec(w).box === 0)
    .sort((a, b) => rec(a).last - rec(b).last);
}
