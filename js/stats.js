// Calcolo delle statistiche mostrate in ALLENATI e STATISTICHE.
import { reviewCount, poolFor } from './scheduler.js';

const MIN_FOR_WEAKEST = 5; // risposte minime perché un movimento possa essere il «più debole»

function pct(values) {
  if (!values || values.length === 0) return null;
  const ok = values.reduce((s, v) => s + (v ? 1 : 0), 0);
  return Math.round((100 * ok) / values.length);
}

export function computeStats(catalog, state) {
  const movements = catalog.movements
    .slice()
    .sort((a, b) => a.order - b.order)
    .map((m) => {
      const answers = state.byMovement[m.id] || [];
      return { id: m.id, name: m.name, total: answers.length, pct: pct(answers) };
    });

  let weakestId = null;
  let weakestPct = Infinity;
  for (const m of movements) {
    if (m.total >= MIN_FOR_WEAKEST && m.pct < weakestPct) {
      weakestPct = m.pct;
      weakestId = m.id;
    }
  }
  // Con un solo movimento valutabile non ha senso indicarlo come «più debole».
  if (movements.filter((m) => m.total >= MIN_FOR_WEAKEST).length < 2) weakestId = null;

  const seen = catalog.works.filter((w) => state.works[w.id] && state.works[w.id].seen > 0).length;

  const famousIds = new Set(poolFor(catalog, 'famous').map((w) => w.id));

  return {
    streak: state.streak,
    record: state.record,
    recentPct: pct(state.history.map((h) => h.ok)),
    famousPct: pct(state.history.filter((h) => famousIds.has(h.w)).map((h) => h.ok)),
    recentTotal: state.history.length,
    seen,
    totalWorks: catalog.works.length,
    movements,
    weakestId,
    review: reviewCount(state),
  };
}
