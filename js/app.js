// Avvio dell'app.
import { load, save, requestPersistence, migrateToCatalog } from './store.js';
import { createQuiz } from './quiz.js';
import { createDotNumber } from './dotnum.js';
import { renderTrain, renderStats } from './screens.js';
import { createViewer } from './viewer.js';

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
    // Solo la tastiera deve cambiare l'altezza dell'app: con uno zoom (scala diversa da 1)
    // la parte visibile si riduce, ma la pagina non va ridisegnata.
    if (Math.abs(vv.scale - 1) > 0.01) return;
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

/**
 * Service worker per l'uso offline. Sul server locale di sviluppo si attiva solo con
 * localStorage['quizArte.sw'] = '1', altrimenti la cache nasconderebbe le modifiche.
 */
function registerServiceWorker() {
  if (!('serviceWorker' in navigator)) return;
  const isLocal = ['localhost', '127.0.0.1'].includes(location.hostname);
  if (isLocal && localStorage.getItem('quizArte.sw') !== '1') return;
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('sw.js').catch((e) => console.warn('Service worker non registrato:', e));
  });
}

async function main() {
  registerServiceWorker();
  syncViewport();
  // iPhone ignora user-scalable=no: si blocca qui il pizzico sulla pagina
  // (la vista a tutto schermo gestisce i suoi gesti con i pointer event).
  document.addEventListener('gesturestart', (e) => e.preventDefault());

  const els = {
    screen: $('#screenQuiz'),
    stage: $('#stage'),
    answers: $('#answers'),
    card: $('#card'),
    written: $('#written'),
    input: $('#answerInput'),
    sendBtn: $('#sendBtn'),
    streakNum: $('#streakNum'),
    footer: $('#quizFooter'),
    continueBtn: $('#continueBtn'),
    modeLabel: $('#modeLabel'),
  };

  const state = load();
  els.streak = createDotNumber(els.streakNum, { reducedMotion: window.matchMedia('(prefers-reduced-motion: reduce)') });
  els.streak.set(state.streak, { animate: false });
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

  migrateToCatalog(state, catalog);
  applyUrlSettings(state, catalog);
  if (state.settings.movement !== 'all' && !catalog.movementById[state.settings.movement]) {
    state.settings.movement = 'all';
  }
  els.modeLabel.textContent = modeLabelText(state, catalog);

  // Le misure della cornice dipendono dall'altezza delle risposte: si aspettano i font.
  if (document.fonts && document.fonts.ready) {
    await Promise.race([document.fonts.ready, new Promise((r) => setTimeout(r, 1500))]);
  }

  const viewer = createViewer();
  const quiz = createQuiz({ catalog, state, els, viewer });
  await quiz.ready;
  setupRouter({ catalog, state, els, quiz });
}

// ---------------------------------------------------------------- navigazione
// #allenati e #statistiche sono voci della cronologia: il gesto «indietro» torna al quiz.

function setupRouter({ catalog, state, els, quiz }) {
  const screens = { quiz: els.screen, train: $('#screenTrain'), stats: $('#screenStats') };
  let currentRoute = null;
  let pushedFromQuiz = false;
  let pendingRestart = false;

  const routeOf = () => {
    if (location.hash === '#allenati') return 'train';
    if (location.hash === '#statistiche') return 'stats';
    return 'quiz';
  };

  function go(route) {
    const hash = route === 'train' ? '#allenati' : route === 'stats' ? '#statistiche' : '';
    if (route === 'quiz') { back(); return; }
    if (currentRoute === 'quiz') {
      pushedFromQuiz = true;
      location.hash = hash;
    } else {
      location.replace(hash);
    }
  }

  function back() {
    if (pushedFromQuiz) {
      pushedFromQuiz = false;
      history.back();
    } else {
      history.replaceState(null, '', location.pathname + location.search);
      render();
    }
  }

  function render() {
    const route = routeOf();
    if (route === currentRoute) return;
    if (currentRoute === 'quiz') quiz.onHide();
    currentRoute = route;

    for (const [name, node] of Object.entries(screens)) node.hidden = name !== route;
    const onQuiz = route === 'quiz';
    els.modeLabel.textContent = onQuiz ? modeLabelText(state, catalog) : '‹ Quiz';
    els.modeLabel.setAttribute('aria-label', onQuiz ? 'Apri Allenati' : 'Torna al quiz');

    if (route === 'train') renderTrain(screens.train, catalog, state, onStart);
    if (route === 'stats') renderStats(screens.stats, catalog, state);
    if (onQuiz) {
      if (pendingRestart) { pendingRestart = false; quiz.restart(); } else quiz.onShow();
    }
  }

  function onStart({ mode, movement }) {
    const changed = mode !== state.settings.mode || movement !== state.settings.movement;
    state.settings.mode = mode;
    state.settings.movement = movement;
    save(state);
    pendingRestart = changed;
    back();
  }

  els.modeLabel.addEventListener('click', () => {
    if (currentRoute === 'quiz') go('train'); else back();
  });
  $('#streak').addEventListener('click', () => {
    if (currentRoute === 'stats') back(); else go('stats');
  });
  window.addEventListener('hashchange', render);

  render();
}

main();
