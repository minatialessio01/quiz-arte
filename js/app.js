// Avvio dell'app.
import { load, save, requestPersistence, migrateToCatalog, resetProgress, resetStreak } from './store.js';
import { createQuiz } from './quiz.js';
import { createDotNumber } from './dotnum.js';
import { createPallino } from './pallino.js';
import { renderTrain, renderCollection, reviewSizePicker, renderSettings, TEXT_SIZES } from './screens.js';
import { createTabbar } from './tabbar.js';
import { useSettings } from './feedback.js';
import { createViewer } from './viewer.js';
import { createIntro } from './intro.js';
import { applyTheme, themeStatusBar } from './theme.js';
import { isMix, mixName } from './famous.js';
import { watchKeyboard } from './keyboard.js';
import { syncPrizes, stageOf } from './prizes.js';
import { ask } from './dialog.js';
import { party } from './party.js';
import { warmFrames } from './emblems.js';
import { demoSession } from './demo.js';
import { guardExit } from './exit.js';
import { reviewWorks } from './stats.js';
import { createKnownBar, knownIn, selectionKey } from './known.js';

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
 *   ?modo=scritta | ?modo=opzioni     ?stile=impressionismo | ?stile=tutti | ?stile=celebri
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
  else if (stile === 'celebri') state.settings.movement = 'famous';
  else if (stile && catalog.movementById[stile]) state.settings.movement = stile;
  save(state);
  history.replaceState(null, '', location.pathname);
}

/** In alto a sinistra: il nome della selezione e, sotto, la barra dei quadri conosciuti. */
function createHeader(state, catalog, reducedMotion, reviewing) {
  const bar = createKnownBar($('#knownBar'), $('#knownCount'), reducedMotion);
  return (animate = false) => {
    const review = reviewing();
    if (review) {
      const title = review.kind === 'demo' ? 'Prova' : 'Ripasso';
      $('#modeLabel').textContent = title;
      $('#modeBlock').setAttribute('aria-label', `${title}: ${review.done} quadri su ${review.total}. Cambia modalità`);
      bar.set(review.done, review.total, { animate });
      return;
    }
    const { movement } = state.settings;
    const mov = catalog.movementById[movement];
    const name = mov ? mov.name : mixName(movement);
    const { known, total } = knownIn(catalog, state, movement);
    $('#modeLabel').textContent = name;
    $('#modeBlock').setAttribute('aria-label', `${name}: conosci ${known} quadri su ${total}. Cambia modalità`);
    bar.set(known, total, { animate });
  };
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
  };

  const state = load();
  useSettings(state.settings);
  applyTextSize(state);
  applyTheme(state.settings.theme);
  markAndroidApp();
  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
  // Il pallino ambra: un solo personaggio, che ha casa accanto allo streak.
  const pallino = createPallino({ home: $('.streak-home'), number: els.streakNum, reducedMotion });
  const intro = createIntro(pallino, reducedMotion, themeStatusBar);   // all'inizio è il pallino al centro del logo
  els.streak = createDotNumber(els.streakNum, { reducedMotion, character: pallino.el, say: pallino.say, onLayout: pallino.sync });
  pallino.onSettle(() => els.streak.finish());
  els.streak.set(state.streak, { animate: false });
  requestPersistence();

  let catalog;
  try {
    catalog = await loadCatalog();
  } catch (e) {
    console.error(e);
    els.screen.hidden = true;
    $('#bootError').hidden = false;
    pallino.goHome();
    intro.fade();
    return;
  }

  setTimeout(warmFrames, 2500);
  migrateToCatalog(state, catalog);
  syncPrizes(catalog, state);
  applyUrlSettings(state, catalog);
  if (!isMix(state.settings.movement) && !catalog.movementById[state.settings.movement]) {
    state.settings.movement = 'all';
  }
  let quiz = null;
  const header = createHeader(state, catalog, reducedMotion, () => quiz && quiz.reviewing());
  header();

  // Le misure della cornice dipendono dall'altezza delle risposte: si aspettano i font.
  if (document.fonts && document.fonts.ready) {
    await Promise.race([document.fonts.ready, new Promise((r) => setTimeout(r, 1500))]);
  }

  const viewer = createViewer({ pallino });
  const toast = createToast($('#toast'));
  // Lo streak si chiude a fine giro: non è una serie persa, il record è già salvato.
  const closeStreak = () => { resetStreak(state); els.streak.set(0, { animate: false }); };
  let router = null;
  async function onLapEnd({ perfect, fresh, demo, seen }) {
    const { movement } = state.settings;
    const mode = demo ? demo.mode : state.settings.mode;
    const total = demo ? demo.total : knownIn(catalog, state, movement).total;
    const won = demo ? demo.won : state.prizes[selectionKey(movement, mode)];
    const name = demo ? 'Prova' : catalog.movementById[movement].name;
    const round = perfect ? 'Giro perfetto' : 'Giro completo';
    const all = perfect ? `Tutti e ${total} i quadri al primo colpo` : `Hai indovinato tutti e ${total} i quadri`;
    const next = won.first ? '' : ' Un giro senza errori gli darà i colori.';
    const no = demo ? 'Esci' : 'Cambia stile';
    let again;
    if (fresh.length) {        // un premio nuovo: si festeggia
      again = await party({
        id: demo ? demo.style : movement,
        mode,
        from: fresh.includes('known') ? 0 : 1,
        to: stageOf(won),
        eyebrow: round,
        title: name,
        text: `${all}: ${fresh.length === 2 ? 'disegno e colori insieme.' : fresh[0] === 'first' ? 'il quadro prende i colori.' : `il disegno è tuo.${next}`}`,
        yes: 'Un altro giro', no, pallino, seen,
      });
    } else {
      again = await ask({ title: `${name}: ${round.toLowerCase()}`, text: `${all}.${next}`, yes: 'Un altro giro', no });
    }
    if (demo) {
      if (again) again = demoSession(quiz.showable(catalog.works), mode, demo);
      if (again === false) router.leaveReview();
      return again;
    }
    if (again !== null) closeStreak();
    if (again === false) router.go('train');
    return again;
  }
  async function onReviewEnd({ total, mode }) {
    const again = await ask({
      title: 'Ripasso finito',
      text: total === 1 ? 'Un quadro rivisto.' : `${total} quadri rivisti.`,
      body: reviewSizePicker(state, reviewWorks(catalog, state).length),
      yes: 'Un altro giro',
      no: 'Esci',
    });
    if (again === null) return null;
    const works = again ? quiz.showable(reviewWorks(catalog, state, state.settings.reviewSize)) : [];
    if (works.length) return { kind: 'review', works, mode };
    router.leaveReview();
    return false;
  }
  quiz = createQuiz({
    catalog, state, els, viewer, pallino, intro,
    onScore: header,
    onLapEnd,
    onNewLap: () => { closeStreak(); header(); },
    onReviewEnd,
  });
  await quiz.ready;
  router = setupRouter({ catalog, state, els, quiz, pallino, intro, header });

  // Con la tastiera aperta la barra delle sezioni le lascia il posto, e sotto la casella compaiono
  // il suggerimento e INVIA; con la tastiera chiusa resta solo la casella.
  const app = $('.app');
  watchKeyboard(els.input, ({ open, writing }) => {
    app.classList.toggle('typing', open);
    app.classList.toggle('writing', writing);
    if (router.route() === 'quiz') quiz.relayout();
  });
  guardExit({ isQuiz: () => router.route() === 'quiz', toast });

  // Gesti a riposo solo nel quiz, con la vista a tutto schermo e i riquadri chiusi.
  pallino.startIdle(() => router.route() === 'quiz' && !viewer.isOpen() && !document.querySelector('dialog[open]'));
  intro.done.then(() => greet(state, pallino));
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) { state.lastVisit = Date.now(); save(state); } else greet(state, pallino);
  });

  if (new URLSearchParams(location.search).has('prova')) {
    import('../tools/prova.js').then((m) => m.mountProva({ state, els, quiz, pallino }));
  }
}

/** Un avviso breve sopra la barra; toast(null) lo toglie. */
function createToast(node) {
  return (text) => {
    if (text) node.textContent = text;
    node.classList.toggle('in', Boolean(text));
  };
}

/** Dimensione del testo scelta in Impostazioni: tutte le scritte usano calc(… * var(--fs)). */
function applyTextSize(state) {
  document.documentElement.style.setProperty('--fs', String(TEXT_SIZES[state.settings.textSize] || 1));
}

/**
 * App installata su Android, con l'app che finisce sopra la fascia del gesto «home» (Chrome non
 * dà margine di sicurezza in basso). Con ?taratura nell'indirizzo si prova anche sul PC.
 */
function isAndroidApp() {
  if (new URLSearchParams(location.search).has('taratura')) return true;
  const installed = window.matchMedia('(display-mode: standalone)').matches;
  if (!installed || !/Android/i.test(navigator.userAgent)) return false;
  const probe = document.createElement('div');
  probe.style.cssText = 'position:fixed;visibility:hidden;padding-bottom:env(safe-area-inset-bottom)';
  document.body.appendChild(probe);
  const inset = parseFloat(getComputedStyle(probe).paddingBottom) || 0;
  probe.remove();
  return inset === 0;
}

/** La barra in basso scende verso la fascia del gesto (vedi .android-app nello stile). */
function markAndroidApp() {
  document.querySelector('.app').classList.toggle('android-app', isAndroidApp());
}

/** La versione dell'app è quella del service worker (sw.js, aggiornata a ogni pubblicazione). */
function appVersion() {
  return fetch('sw.js', { cache: 'no-cache' })
    .then((r) => r.text())
    .then((t) => (t.match(/const VERSION = '([^']+)'/) || [])[1] || null)
    .catch(() => null);
}

/** Primo avvio della giornata, o ritorno dopo più di 12 ore: il pallino saluta. */
function greet(state, pallino) {
  const now = Date.now();
  const last = state.lastVisit || 0;
  const newDay = new Date(last).toDateString() !== new Date(now).toDateString();
  state.lastVisit = now;
  save(state);
  if (!last || newDay || now - last > 12 * 3600 * 1000) setTimeout(() => pallino.hello(), 700);
}

// ---------------------------------------------------------------- navigazione
// Quattro sezioni nella barra in basso. #modalita, #collezione e #impostazioni sono voci della
// cronologia: il gesto «indietro» torna al quiz. Ogni cambio passa da Giallo (pallino.nav), che
// cade come una goccia sulla scheda e ne colora la pod.

function setupRouter({ catalog, state, els, quiz, pallino, intro, header }) {
  const screens = { quiz: els.screen, train: $('#screenTrain'), stats: $('#screenStats'), settings: $('#screenSettings') };
  const HASH = { train: '#modalita', stats: '#collezione', settings: '#impostazioni' };
  let currentRoute = null;
  let pushedFromQuiz = false;
  let pendingRestart = false;   // alla prossima apertura del quiz si riparte…
  let pendingReview = null;     // …con questo ripasso, o con la prova
  let version = null;

  const tabbar = createTabbar($('#tabbar'), { reducedMotion: window.matchMedia('(prefers-reduced-motion: reduce)'), onSelect: (r) => go(r) });

  const routeOf = () => Object.keys(HASH).find((r) => HASH[r] === location.hash) || 'quiz';

  function go(route) {
    if (route === currentRoute) return;
    if (route === 'quiz') { back(); return; }
    if (currentRoute === 'quiz') {
      pushedFromQuiz = true;
      location.hash = HASH[route];
    } else {
      location.replace(HASH[route]);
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
    const first = currentRoute === null;
    currentRoute = route;

    // prima Giallo parte verso la barra; le schermate gli dicono poi dove posarsi (perch / goHome)
    if (first) tabbar.set(route); else pallino.nav(tabbar.tab(route), tabbar);
    if (first && route !== 'quiz') intro.fade();

    for (const [name, node] of Object.entries(screens)) node.hidden = name !== route;
    header();

    if (route === 'train') showTrain();
    if (route === 'stats') renderCollection(screens.stats, catalog, state, { pallino });
    if (route === 'settings') {
      if (!version) version = appVersion();
      if (first) pallino.goHome();
      renderSettings(screens.settings, catalog, state, { onChange, onReset, version });
    }
    if (route === 'quiz') {
      if (!first) pallino.goHome();
      if (pendingRestart) {
        const review = pendingReview;
        pendingRestart = false;
        pendingReview = null;
        quiz.restart(review);
        header();
      } else quiz.onShow();
    }
  }

  function showTrain() {
    renderTrain(screens.train, catalog, state, { onStart, onReview, onDemo, pallino, reviewing: (quiz.reviewing() || {}).kind });
  }

  function onStart({ mode, movement }) {
    const changed = mode !== state.settings.mode || movement !== state.settings.movement;
    state.settings.mode = mode;
    state.settings.movement = movement;
    if (quiz.reviewing()) pendingRestart = true;           // INIZIA chiude il ripasso
    if (changed) {
      // una modalità nuova è una serie nuova
      pendingRestart = true;
      resetStreak(state);
      els.streak.set(0, { animate: false });
    }
    save(state);
    go('quiz');
  }

  /** Ripasso degli ultimi quadri sbagliati, senza toccare lo streak; false se offline non se ne può mostrare nessuno. */
  function onReview(mode) {
    const works = quiz.showable(reviewWorks(catalog, state, state.settings.reviewSize));
    if (works.length === 0) return false;
    return openSession({ kind: 'review', works, mode });
  }

  /** Tre quadri finti per vedere cosa succede a fine giro (js/demo.js). */
  const onDemo = (mode) => openSession(demoSession(quiz.showable(catalog.works), mode));

  function openSession(session) {
    if (!session) return false;
    pendingReview = session;
    pendingRestart = true;
    go('quiz');
    return true;
  }

  /** Fuori dal ripasso: si torna in Modalità, da dove era partito; il quiz riprende con lo streak di prima. */
  function leaveReview() {
    quiz.stopReview();
    pendingReview = null;
    pendingRestart = true;
    if (currentRoute === 'train') { header(); showTrain(); } else go('train');
  }

  function onChange(key) {
    if (key === 'textSize') applyTextSize(state);
    if (key === 'theme') applyTheme(state.settings.theme);
    if (key === 'mode') pendingRestart = true;
    header();
  }

  function onReset() {
    resetProgress(state);
    quiz.stopReview();
    pendingRestart = true;
    header();
  }

  // scorciatoie in alto: lo stile apre MODALITÀ, lo streak la COLLEZIONE
  $('#modeBlock').addEventListener('click', () => go('train'));
  $('#streak').addEventListener('click', () => go('stats'));
  window.addEventListener('hashchange', render);

  render();
  return { route: () => currentRoute, go, leaveReview };
}

main();
