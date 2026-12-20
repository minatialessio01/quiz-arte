// Ciclo del quiz: domanda → risposta → scheda → continua.
import { pickNext } from './scheduler.js';
import { pickDistractors, shuffle } from './distractors.js';
import { createFrame, sizeFrame, fitFrame, smallFrame, preload, PAD_LARGE } from './frame.js';
import { recordAnswer, markShown } from './store.js';

const ICON_OK = '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linecap="square"><path d="M3 8.6l3.2 3.1L13 4.6"/></svg>';
const ICON_KO = '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linecap="square"><path d="M4 4l8 8M12 4l-8 8"/></svg>';
const WHY_NOT_PLACEHOLDER = 'Il confronto tra i due artisti arriverà in una prossima versione.';

const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const nextFrame = () => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));

export function createQuiz({ catalog, state, els }) {
  let current = null;   // { work, artist, options, chosen, ok }
  let upcoming = null;  // opera già scelta (e precaricata) per la domanda successiva
  let frameEl = null;
  let answered = false;
  let busy = false;

  const movement = () => state.settings.movement;

  // ------------------------------------------------------------ cornice

  function quizLayout(work) {
    const rect = els.stage.getBoundingClientRect();
    const maxH = Math.min(rect.height, window.innerHeight * 0.62);
    const size = fitFrame(work.image.w, work.image.h, rect.width, maxH, PAD_LARGE);
    return { size, top: Math.max(0, Math.round((rect.height - size.height) / 2)) };
  }

  async function swapFrame(work) {
    const old = frameEl;
    frameEl = createFrame(work, onImageError);
    frameEl.classList.add('no-anim');
    els.stage.appendChild(frameEl);
    const { size, top } = quizLayout(work);
    sizeFrame(frameEl, size, top);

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
    if (current && current.work === work && !answered) setTimeout(() => showQuestion(), 1200);
  }

  function relayout() {
    if (!frameEl || !current || els.screen.classList.contains('is-card')) return;
    frameEl.classList.add('no-anim');
    const { size, top } = quizLayout(current.work);
    sizeFrame(frameEl, size, top);
    const el = frameEl;
    requestAnimationFrame(() => el.classList.remove('no-anim'));
  }

  // ------------------------------------------------------------ domanda

  function showQuestion() {
    const work = upcoming || pickNext(catalog, state, movement());
    upcoming = null;
    const artist = catalog.artistById[work.artist];
    const ids = shuffle([artist.id, ...pickDistractors(catalog, artist, state, movement())]);
    current = { work, artist, options: ids.map((id) => catalog.artistById[id]), chosen: null, ok: null };
    answered = false;
    markShown(state, work);

    // Ritorno alla disposizione del quiz.
    els.screen.classList.remove('is-card');
    els.screen.scrollTop = 0;
    els.card.hidden = true;
    els.card.className = 'card';
    els.card.innerHTML = '';
    els.stage.style.height = '';
    els.stage.style.flex = '';

    renderAnswers();
    swapFrame(work);
  }

  function renderAnswers() {
    els.answers.innerHTML = '';
    els.answers.className = 'answers fade-in';
    for (const a of current.options) {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'answer';
      b.dataset.artist = a.id;
      b.innerHTML = `<span class="answer-name"></span><span class="mark mark-ok" aria-hidden="true">${ICON_OK}</span><span class="mark mark-ko" aria-hidden="true">${ICON_KO}</span>`;
      b.querySelector('.answer-name').textContent = a.name;
      b.addEventListener('click', () => onAnswer(b, a.id));
      els.answers.appendChild(b);
    }
  }

  // ------------------------------------------------------------ risposta

  async function onAnswer(btn, chosenId) {
    if (answered) return;
    answered = true;

    const ok = chosenId === current.artist.id;
    const buttons = [...els.answers.querySelectorAll('.answer')];
    const right = buttons.find((b) => b.dataset.artist === current.artist.id);
    buttons.forEach((b) => { b.disabled = true; });

    current.chosen = catalog.artistById[chosenId];
    current.ok = ok;
    recordAnswer(state, current.work, chosenId, ok);

    // Si sceglie subito la prossima opera, così l'immagine si scarica mentre si legge la scheda.
    upcoming = pickNext(catalog, state, movement());
    preload(upcoming);

    if (ok) {
      btn.classList.add('correct');
      buttons.forEach((b) => { if (b !== btn) b.classList.add('dim'); });
      updateStreak(true);
      await wait(reducedMotion.matches ? 500 : 900);
    } else {
      btn.classList.add('wrong');
      buttons.forEach((b) => { if (b !== btn && b !== right) b.classList.add('dim'); });
      updateStreak(false);
      await wait(300);
      right.classList.add('correct');
      await wait(reducedMotion.matches ? 900 : 1300);
    }
    showCard(buttons, btn, right);
  }

  function updateStreak(ok) {
    const num = els.streakNum;
    if (ok) {
      num.textContent = String(state.streak);
      num.classList.remove('flicker');
      void num.offsetWidth; // riavvia l'animazione
      num.classList.add('flicker');
    } else {
      num.classList.add('off');
      setTimeout(() => {
        num.textContent = '0';
        num.classList.remove('off');
      }, 260);
    }
  }

  // ------------------------------------------------------------ scheda

  async function showCard(buttons, chosenBtn, rightBtn) {
    buttons.forEach((b) => { if (b !== chosenBtn && b !== rightBtn) b.classList.add('collapse'); });

    // Il dipinto si rimpicciolisce in alto.
    const small = smallFrame(current.work.image.w, current.work.image.h);
    const stageH = els.stage.getBoundingClientRect().height;
    els.stage.style.flex = 'none';
    els.stage.style.height = `${stageH}px`;
    void els.stage.offsetHeight;
    els.screen.classList.add('is-card');
    els.stage.style.height = `${small.height + 16}px`;
    frameEl.classList.add('small');
    sizeFrame(frameEl, small, 8);

    renderCard();
    els.card.hidden = false;
    await nextFrame();
    if (!reducedMotion.matches) await wait(120);
    els.card.classList.add('in');
  }

  function renderCard() {
    const { work, artist, chosen, ok } = current;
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
      </div>
      ${ok ? '' : `
      <div class="why-not">
        <p class="label" data-f="whyLabel"></p>
        <p class="prose" data-f="whyText"></p>
      </div>`}
      <p class="card-source"><a data-f="source" target="_blank" rel="noopener"></a></p>
      <button class="btn" type="button" data-f="continue">Continua</button>`;

    const f = (name) => els.card.querySelector(`[data-f="${name}"]`);
    f('artist').textContent = artist.name;
    f('title').textContent = work.title;
    f('meta').textContent = meta;
    f('museum').textContent = work.museum || '';
    f('recognize').textContent = artist.recognize;
    if (!ok) {
      f('whyLabel').textContent = `Perché non ${chosen.name}`;
      f('whyText').textContent = WHY_NOT_PLACEHOLDER;
    }
    const src = f('source');
    src.textContent = `Immagine: ${work.image.source} · ${work.image.license}`;
    src.href = work.image.sourceUrl;
    f('continue').addEventListener('click', onContinue);
  }

  async function onContinue() {
    if (busy) return;
    busy = true;
    els.answers.classList.add('leaving');
    els.card.classList.add('leaving');
    await wait(200);
    showQuestion();
    busy = false;
  }

  // ------------------------------------------------------------ avvio

  let resizeTimer = 0;
  window.addEventListener('resize', () => {
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(relayout, 120);
  });

  return { start: showQuestion };
}
