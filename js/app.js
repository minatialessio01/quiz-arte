// Avvio dell'app.
import { load, save, requestPersistence } from './store.js';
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

/**
 * L'altezza dell'app segue la parte visibile dello schermo: quando si apre la tastiera
 * il pulsante INVIA resta subito sopra.
 */
function syncViewport() {
  const vv = window.visualViewport;
  if (!vv) return;
  const update = () => {
    document.documentElement.style.setProperty('--app-h', `${Math.round(vv.height)}px`);
    // iPhone a volte fa scorrere la pagina per mostrare il campo: la si riporta in cima.
    if (vv.offsetTop > 0 || window.scrollY > 0) window.scrollTo(0, 0);
  };
  vv.addEventListener('resize', update);
  vv.addEventListener('scroll', update);
  update();
}

/**
 * Finché non c'è la schermata ALLENATI (fase 3) modalità e stile si scelgono dall'indirizzo:
 *   ?modo=scritta | ?modo=opzioni     ?stile=impressionismo | ?stile=tutti
 * La scelta resta salvata.
 */
function applyUrlSettings(state, catalog) {
  const params = new URLSearchParams(location.search);
  if (!params.has('modo') && !params.has('stile')) return;
  const modo = params.get('modo');
  if (modo === 'scritta') state.settings.mode = 'written';
  if (modo === 'opzioni') state.settings.mode = 'options';
  const stile = params.get('stile');
  if (stile === 'tutti') state.settings.movement = 'all';
  else if (stile && catalog.movementById[stile]) state.settings.movement = stile;
  save(state);
  history.replaceState(null, '', location.pathname);
}

export function modeLabelText(state, catalog) {
  const mov = catalog.movementById[state.settings.movement];
  const parts = [mov ? mov.name : 'Tutti gli stili'];
  if (state.settings.mode === 'written') parts.push('Scritta');
  return parts.join(' · ');
}

async function main() {
  syncViewport();

  const els = {
    screen: $('#screenQuiz'),
    stage: $('#stage'),
    answers: $('#answers'),
    card: $('#card'),
    written: $('#written'),
    input: $('#answerInput'),
    sendBtn: $('#sendBtn'),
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

  applyUrlSettings(state, catalog);
  if (state.settings.movement !== 'all' && !catalog.movementById[state.settings.movement]) {
    state.settings.movement = 'all';
  }
  els.modeLabel.textContent = modeLabelText(state, catalog);

  // Le misure della cornice dipendono dall'altezza delle risposte: si aspettano i font.
  if (document.fonts && document.fonts.ready) {
    await Promise.race([document.fonts.ready, new Promise((r) => setTimeout(r, 1500))]);
  }

  createQuiz({ catalog, state, els }).start();
}

main();
