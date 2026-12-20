// Scelta del prossimo dipinto.
// Fase 1: scelta casuale che evita le ultime opere e l'artista appena visto.
// Fase 2: qui arriverà la ripetizione spaziata a scatole.

export function poolFor(catalog, movement) {
  if (!movement || movement === 'all') return catalog.works;
  return catalog.works.filter((w) => w.movement === movement);
}

export function pickNext(catalog, state, movement = 'all') {
  const pool = poolFor(catalog, movement);
  const recent = new Set(state.recentWorks.slice(-5));

  let candidates = pool.filter((w) => !recent.has(w.id) && w.artist !== state.lastArtist);
  if (candidates.length === 0) candidates = pool.filter((w) => !recent.has(w.id));
  if (candidates.length === 0) candidates = pool;

  return candidates[Math.floor(Math.random() * candidates.length)];
}
