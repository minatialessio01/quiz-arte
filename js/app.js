// Avvio dell'app.
import { load, requestPersistence } from './store.js';
import { createQuiz } from './quiz.js';

const $ = (sel) => document.querySelector(sel);

async function loadCatalog() {
  const res = await fetch('data/catalog.json', { cache: 'no-cache' });
  if (!res.ok) throw new Error(`catalog.json: ${res.status}`);
  const catalog = await res.json();
  catalog.artistById = Object.fromEntries(catalog.artists.map((a) => [a.id, a]));
  catalog.movementById = Object.fromEntries(catalog.movements.map((m) => [m.id, m]));
  return catalog;
}

async function main() {
  const els = {
    screen: $('#screenQuiz'),
    stage: $('#stage'),
    answers: $('#answers'),
    card: $('#card'),
    streakNum: $('#streakNum'),
    modeLabel: $('#modeLabel'),
  };

  const state = load();
  els.streakNum.textContent = String(state.streak);
  requestPersistence();

  let catalog;
  try {
    catalog = await loadCatalog();
  } catch (e) {
    console.error(e);
    els.screen.hidden = true;
    $('#bootError').hidden = false;
    return;
  }

  if (state.settings.movement !== 'all' && !catalog.movementById[state.settings.movement]) {
    state.settings.movement = 'all';
  }
  const mov = catalog.movementById[state.settings.movement];
  els.modeLabel.textContent = mov ? mov.name : 'Tutti gli stili';

  // Le misure della cornice dipendono dall'altezza delle risposte: si aspettano i font.
  if (document.fonts && document.fonts.ready) {
    await Promise.race([document.fonts.ready, new Promise((r) => setTimeout(r, 1500))]);
  }

  createQuiz({ catalog, state, els }).start();
}

main();
