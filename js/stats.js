// I pittori scambiati e i quadri da ripassare, mostrati in Modalità.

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

export const REVIEW_SIZES = [10, 30, 50];

/** Gli ultimi quadri sbagliati, dal più recente (max: quanti). Ci restano anche dopo averli indovinati. */
export function reviewWorks(catalog, state, max = Infinity) {
  const byId = new Map(catalog.works.map((w) => [w.id, w]));
  return state.mistakes.map((id) => byId.get(id)).filter(Boolean).slice(0, max);
}
