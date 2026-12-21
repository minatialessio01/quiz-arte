// Ciclo del quiz: domanda → risposta → scheda → continua. Due modalità: a opzioni e scritta.
import { pickNext } from './scheduler.js';
import { pickDistractors, shuffle } from './distractors.js';
import { createFrame, sizeFrame, fitFrame, smallFrame, preload, PAD_LARGE } from './frame.js';
import { playCorrect, playWrong, vibrateWrong } from './feedback.js';
import { recordAnswer, markShown } from './store.js';
import { judge } from './match.js';

const ICON_OK = '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linecap="square"><path d="M3 8.6l3.2 3.1L13 4.6"/></svg>';
const ICON_KO = '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linecap="square"><path d="M4 4l8 8M12 4l-8 8"/></svg>';

const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const nextFrame = () => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));

export function createQuiz({ catalog, state, els, viewer }) {
  let current = null;   // { work, artist, options, chosen, ok, written }
  let upcoming = null;  // opera già scelta (e precaricata) per la domanda successiva
  let frameEl = null;
  let answered = false;
  let busy = false;

  // ------------------------------------------------------------ offline
  // Senza rete si scelgono solo i dipinti con l'immagine già salvata dal service worker.
  const IMG_CACHE = 'quiz-arte-img-v1';
  const unavailable = new Set();   // opere la cui immagine non si è caricata in questa sessione
  let cachedPaths = null;          // percorsi delle immagini salvate (null = sconosciuto)

  async function refreshCached() {
    try {
      if (!('caches' in window)) return;
      const keys = await (await caches.open(IMG_CACHE)).keys();
      cachedPaths = new Set(keys.map((r) => new URL(r.url).pathname));
    } catch (e) { cachedPaths = null; }
  }

  function canShow(work) {
    if (unavailable.has(work.id)) return false;
    if (navigator.onLine || !cachedPaths) return true;
    return cachedPaths.has(new URL(work.image.src, location.href).pathname);
  }

  const ready = refreshCached();
  window.addEventListener('offline', refreshCached);

  const movement = () => state.settings.movement;
  const isWritten = () => state.settings.mode === 'written';

  // ------------------------------------------------------------ cornice

  // Stessa cornice nelle due modalità: il dipinto occupa lo spazio sopra le risposte o il campo.
  function quizLayout(work) {
    const rect = els.stage.getBoundingClientRect();
    const maxH = Math.min(rect.height, window.innerHeight * 0.62);
    const size = fitFrame(work.image.w, work.image.h, rect.width, maxH, PAD_LARGE);
    return { size, top: Math.max(0, Math.round((rect.height - size.height) / 2)), stageH: null };
  }

  function applyLayout(el, work) {
    const { size, top, stageH } = quizLayout(work);
    if (stageH !== null) els.stage.style.height = `${stageH}px`;
    sizeFrame(el, size, top);
  }

  async function swapFrame(work) {
    const old = frameEl;
    frameEl = createFrame(work, onImageError);
    if (viewer) frameEl.addEventListener('click', () => viewer.show(work.image.src));
    frameEl.classList.add('no-anim');
    els.stage.appendChild(frameEl);
    applyLayout(frameEl, work);

    if (old) {
      old.classList.remove('shown');
      setTimeout(() => old.remove(), 550);
    }
    const el = frameEl;
    await nextFrame();
    el.classList.add('shown');
    el.classList.remove('no-anim');
  }

  function onImageError(work) {
    console.warn('Immagine non caricata:', work.image.src);
    unavailable.add(work.id);
    if (upcoming === work) upcoming = null;
    if (current && current.work === work && !answered) {
      setTimeout(() => { if (current && current.work === work && !answered) { upcoming = null; showQuestion(); } }, 1200);
    }
  }

  function relayout() {
    if (!frameEl || !current || els.screen.classList.contains('is-card')) return;
    // Nella modalità scritta il dipinto si adatta con un'animazione quando si apre la tastiera.
    if (!current.written) frameEl.classList.add('no-anim');
    applyLayout(frameEl, current.work);
    const el = frameEl;
    requestAnimationFrame(() => el.classList.remove('no-anim'));
  }

  // ------------------------------------------------------------ domanda

  function showQuestion() {
    const work = upcoming || pickNext(catalog, state, movement(), canShow);
    upcoming = null;
    const artist = catalog.artistById[work.artist];
    const written = isWritten();
    const options = written
      ? []
      : shuffle([artist.id, ...pickDistractors(catalog, artist, state, movement())]).map((id) => catalog.artistById[id]);
    current = { work, artist, options, chosen: null, ok: null, written };
    answered = false;
    markShown(state, work);

    // Ritorno alla disposizione del quiz.
    els.screen.classList.remove('is-card');
    els.screen.classList.toggle('mode-written', written);
    els.screen.scrollTop = 0;
    els.card.hidden = true;
    els.card.className = 'card';
    els.footer.hidden = true;
    els.footer.classList.remove('in', 'leaving');
    els.card.innerHTML = '';
    els.stage.style.height = '';
    els.stage.style.flex = '';
    els.answers.innerHTML = '';
    els.answers.className = 'answers';

    if (written) {
      els.written.hidden = false;
      els.written.classList.remove('collapsed');
      els.input.value = '';
      updateSendState();
    } else {
      els.written.hidden = true;
      renderAnswers();
    }
    swapFrame(work);
  }

  function makeBox(text, tag = 'div') {
    const b = document.createElement(tag);
    b.className = 'answer';
    b.innerHTML = `<span class="answer-name"></span><span class="mark mark-ok" aria-hidden="true">${ICON_OK}</span><span class="mark mark-ko" aria-hidden="true">${ICON_KO}</span>`;
    b.querySelector('.answer-name').textContent = text;
    return b;
  }

  function renderAnswers() {
    els.answers.classList.add('fade-in');
    for (const a of current.options) {
      const b = makeBox(a.name, 'button');
      b.type = 'button';
      b.dataset.artist = a.id;
      b.addEventListener('click', () => onChoice(b, a.id));
      els.answers.appendChild(b);
    }
  }

  // ------------------------------------------------------------ risposta

  /** Registra la risposta e sceglie subito la prossima opera, così l'immagine si scarica mentre si legge la scheda. */
  function commit(ok, chosenId) {
    current.ok = ok;
    current.chosen = chosenId ? catalog.artistById[chosenId] : null;
    recordAnswer(state, current.work, chosenId, ok);
    upcoming = pickNext(catalog, state, movement(), canShow);
    preload(upcoming);
    refreshCached();
  }

  async function onChoice(btn, chosenId) {
    if (answered) return;
    answered = true;
    const q = current;

    const ok = chosenId === current.artist.id;
    const buttons = [...els.answers.querySelectorAll('.answer')];
    const right = buttons.find((b) => b.dataset.artist === current.artist.id);
    buttons.forEach((b) => { b.disabled = true; });
    btn.dataset.keep = '1';
    right.dataset.keep = '1';
    commit(ok, chosenId);

    if (ok) {
      playCorrect();
      btn.classList.add('correct');
      buttons.forEach((b) => { if (b !== btn) b.classList.add('dim'); });
      updateStreak(true);
      await wait(reducedMotion.matches ? 500 : 900);
    } else {
      playWrong();
      vibrateWrong();
      btn.classList.add('wrong');
      buttons.forEach((b) => { if (b !== btn && b !== right) b.classList.add('dim'); });
      updateStreak(false);
      await wait(300);
      right.classList.add('correct');
      await wait(reducedMotion.matches ? 900 : 1300);
    }
    if (current === q) showCard();
  }

  function updateSendState() {
    els.sendBtn.disabled = els.input.value.trim() === '';
  }

  async function onWrittenSubmit(e) {
    e.preventDefault();
    if (answered || !current || !current.written) return;
    const text = els.input.value.trim();
    if (!text) { els.input.focus(); return; }
    answered = true;
    const q = current;

    const { ok, matched } = judge(text, current.artist, catalog);
    els.input.blur();
    commit(ok, ok ? current.artist.id : (matched ? matched.id : null));

    els.written.classList.add('collapsed');
    // Con una svista accettata si mostra il nome giusto; con un errore si mostra quello che è stato scritto.
    const typed = makeBox(ok ? current.artist.name : text);
    typed.dataset.keep = '1';
    els.answers.appendChild(typed);
    await nextFrame();

    if (ok) {
      playCorrect();
      typed.classList.add('correct');
      updateStreak(true);
      await wait(reducedMotion.matches ? 500 : 900);
    } else {
      playWrong();
      vibrateWrong();
      typed.classList.add('wrong');
      updateStreak(false);
      await wait(300);
      const right = makeBox(current.artist.name);
      right.dataset.keep = '1';
      els.answers.appendChild(right);
      await nextFrame();
      right.classList.add('correct');
      await wait(reducedMotion.matches ? 900 : 1300);
    }
    if (current === q) showCard();
  }

  /** Lo streak cambia muovendo i pallini: sale di uno con la risposta giusta, torna a zero con l'errore. */
  function updateStreak(ok) {
    els.streak.set(ok ? state.streak : 0);
  }

  // ------------------------------------------------------------ scheda

  async function showCard() {
    els.answers.querySelectorAll('.answer').forEach((b) => {
      if (!b.dataset.keep) b.classList.add('collapse');
    });

    // Il dipinto si rimpicciolisce in alto.
    const small = smallFrame(current.work.image.w, current.work.image.h);
    const stageH = els.stage.getBoundingClientRect().height;
    els.stage.style.flex = 'none';
    els.stage.style.height = `${stageH}px`;
    void els.stage.offsetHeight;
    els.screen.classList.add('is-card');
    els.stage.style.height = `${small.height + 16}px`;
    frameEl.classList.remove('medium');
    frameEl.classList.add('small');
    sizeFrame(frameEl, small, 8);

    renderCard();
    els.card.hidden = false;
    els.footer.classList.remove('in', 'leaving');
    els.footer.hidden = false;
    await nextFrame();
    if (!reducedMotion.matches) await wait(120);
    els.card.classList.add('in');
    els.footer.classList.add('in');
  }

  function renderCard() {
    const { work, artist } = current;
    const mov = catalog.movementById[work.movement];
    const meta = [work.year, mov && mov.name, work.technique].filter(Boolean).join(' · ');

    els.card.innerHTML = `
      <h2 class="card-artist" data-f="artist"></h2>
      <p class="card-title" data-f="title"></p>
      <p class="card-meta" data-f="meta"></p>
      <p class="card-meta" data-f="museum"></p>
      <div class="card-block">
        <p class="label">Come riconoscerlo</p>
        <p class="prose" data-f="recognize"></p>
      </div>`;

    const f = (name) => els.card.querySelector(`[data-f="${name}"]`);
    f('artist').textContent = artist.name;
    f('title').textContent = work.title;
    f('meta').textContent = meta;
    f('museum').textContent = work.museum || '';
    f('recognize').textContent = artist.recognize;
  }

  async function onContinue() {
    if (busy || !answered) return;
    busy = true;
    // Su iPhone la tastiera si apre solo se il focus arriva durante il tocco: per questo il campo
    // resta nel documento anche mentre si legge la scheda.
    if (isWritten()) {
      els.written.hidden = false;
      els.input.value = '';
      els.input.focus({ preventScroll: true });
    }
    els.answers.classList.add('leaving');
    els.card.classList.add('leaving');
    els.footer.classList.add('leaving');
    await wait(200);
    showQuestion();
    busy = false;
  }

  // ------------------------------------------------------------ eventi

  els.written.addEventListener('submit', onWrittenSubmit);
  els.input.addEventListener('input', updateSendState);
  // Nel campo (una textarea) Invio manda la risposta invece di andare a capo.
  els.input.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') { e.preventDefault(); els.written.requestSubmit(); }
  });
  els.continueBtn.addEventListener('click', onContinue);

  let resizeTimer = 0;
  const onResize = () => {
    clearTimeout(resizeTimer);
    // Uno zoom della pagina non deve ridisegnare il quiz: conta solo la tastiera.
    if (window.visualViewport && Math.abs(window.visualViewport.scale - 1) > 0.01) return;
    resizeTimer = setTimeout(relayout, 80);
  };
  window.addEventListener('resize', onResize);
  if (window.visualViewport) window.visualViewport.addEventListener('resize', onResize);

  let started = false;

  return {
    ready,
    /** Mostra la prima domanda (solo quando la schermata del quiz è visibile, per misurarla). */
    start() {
      if (started) return;
      started = true;
      showQuestion();
    },
    /** Nuove impostazioni da ALLENATI: si riparte con un dipinto della nuova selezione. */
    restart() {
      started = true;
      upcoming = null;
      busy = false;
      showQuestion();
    },
    /** La schermata torna visibile: si ricalcola la cornice. */
    onShow() {
      if (!started) { this.start(); return; }
      relayout();
    },
    /** Si lascia il quiz: si chiude la tastiera. */
    onHide() {
      if (document.activeElement === els.input) els.input.blur();
    },
  };
}
