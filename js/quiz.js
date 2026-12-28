// Ciclo del quiz: domanda → risposta → scheda → continua. Due modalità: a opzioni e scritta.
import { pickNext } from './scheduler.js';
import { pickDistractors, shuffle } from './distractors.js';
import { createFrame, sizeFrame, fitFrame, smallFrame, preload, PAD_LARGE } from './frame.js';
import { playCorrect, playWrong, vibrateWrong } from './feedback.js';
import { recordAnswer, markShown } from './store.js';
import { judge } from './match.js';
import { PRIZES, lapDone, isLapOver, isPerfect, awardPrizes, newLap } from './prizes.js';
import { DEMO_YES, demoOptions } from './demo.js';

const ICON_OK = '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linecap="square"><path d="M3 8.6l3.2 3.1L13 4.6"/></svg>';
const ICON_KO = '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linecap="square"><path d="M4 4l8 8M12 4l-8 8"/></svg>';

const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const nextFrame = () => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));

export function createQuiz({ catalog, state, els, viewer, pallino, intro, onScore, onReviewEnd, onLapEnd, onNewLap }) {
  let current = null;   // { work, artist, options, chosen, ok, written }
  let upcoming = null;  // opera già scelta (e precaricata) per la domanda successiva
  let frameEl = null;
  let answered = false;
  let busy = false;
  // Fuori dal quiz normale: il ripasso degli ultimi sbagliati (kind 'review') o la prova (kind 'demo', js/demo.js).
  // I quadri sono mescolati e quelli che si sbagliano tornano in coda. Ha il suo modo di rispondere e il suo
  // streak, che parte da 0 e non conta; quello vero resta dov'è. null = quiz normale.
  let training = null;       // { kind, works, mode, queue, done, total, streak, missed }
  function setTraining(session) {
    training = session && { ...session, queue: shuffle(session.works.slice()), done: 0, total: session.works.length, streak: 0, missed: new Set() };
    upcoming = null;
    els.streak.set(streak(), { animate: false });
  }
  const streak = () => (training ? training.streak : state.streak);

  // ------------------------------------------------------------ offline
  // Senza rete si scelgono solo i dipinti con l'immagine già salvata dal service worker.
  const IMG_CACHE = 'quiz-arte-img-v1';
  const unavailable = new Set();   // opere la cui immagine non si è caricata in questa sessione
  let cachedUrls = null;           // indirizzi delle immagini salvate (null = sconosciuto)

  async function refreshCached() {
    try {
      if (!('caches' in window)) return;
      const keys = await (await caches.open(IMG_CACHE)).keys();
      cachedUrls = new Set(keys.map((r) => r.url.split('?')[0]));
    } catch (e) { cachedUrls = null; }
  }

  function canShow(work) {
    if (unavailable.has(work.id)) return false;
    if (navigator.onLine || !cachedUrls) return true;
    // Indirizzo completo: le immagini di WikiArt non stanno sul sito dell'app.
    return cachedUrls.has(new URL(work.image.src, location.href).href.split('?')[0]);
  }

  const ready = refreshCached();
  window.addEventListener('offline', refreshCached);

  const movement = () => state.settings.movement;
  /** Il prossimo quadro: dalla coda del ripasso, se c'è, altrimenti lo sceglie il quiz. */
  const nextWork = () => (training ? training.queue[0] || null : pickNext(catalog, state, movement(), canShow, lapDone(state)));
  const isWritten = () => (training ? training.mode : state.settings.mode) === 'written';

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
    if (viewer) { const own = frameEl; own.addEventListener('click', () => viewer.show(work.image.src, own)); }
    frameEl.classList.add('no-anim');
    els.stage.appendChild(frameEl);
    applyLayout(frameEl, work);
    // Se il dipinto tarda ad arrivare il pallino batte il piede.
    const img = frameEl.querySelector('img');
    if (img && !img.complete) {
      pallino.waitFor(new Promise((resolve) => {
        img.addEventListener('load', resolve, { once: true });
        img.addEventListener('error', resolve, { once: true });
      }));
    }

    const el = frameEl;
    // Il primo dipinto dopo l'avvio nasce dal logo della schermata iniziale (js/intro.js).
    if (!intro.isOver()) {
      await intro.hold();
      el.classList.remove('no-anim');
      await intro.handoff(el);
      if (el.classList.contains('shown')) return;
    }

    if (old) {
      old.classList.remove('shown');
      setTimeout(() => old.remove(), 550);
    }
    await nextFrame();
    // È sempre Giallo a presentare il quadro nuovo.
    if (el === frameEl) pallino.unveil(el);
    el.classList.add('shown');
    el.classList.remove('no-anim');
  }

  function onImageError(work) {
    console.warn('Immagine non caricata:', work.image.src);
    unavailable.add(work.id);
    if (upcoming === work) upcoming = null;
    if (training) {                       // non si può mostrare: esce dal ripasso
      training.queue = training.queue.filter((w) => w !== work);
      training.total = training.done + training.queue.length;
      onScore(false);
    }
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
    // le immagini del ripasso non si caricano (rete caduta): si torna al quiz normale
    if (training && training.queue.length === 0) { setTraining(null); onScore(false); }
    if (!training && isLapOver(catalog, state)) {    // giro nuovo: si riparte da zero, anche con lo streak
      newLap(state);
      upcoming = null;
      onNewLap();
    }
    const work = upcoming || nextWork();
    upcoming = null;
    const artist = work.demo ? DEMO_YES : catalog.artistById[work.artist];
    const written = isWritten();
    const options = written ? [] : work.demo ? demoOptions()
      : shuffle([artist.id, ...pickDistractors(catalog, artist, state, training ? 'all' : movement())]).map((id) => catalog.artistById[id]);
    current = { work, artist, options, chosen: null, ok: null, written };
    answered = false;
    if (!work.demo) markShown(state, work);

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

  let recordCelebrated = false;   // il «RECORD!» si dice una volta per serie
  let hadError = false;
  let wasZero = false;            // lo streak era già a zero prima di questa risposta
  let lap = null;                 // questa risposta ha finito il giro: { perfect, fresh: premi nuovi, demo, seen }
  let giallo = null;              // si risolve quando Giallo ha finito di reagire alla risposta
  let sorryTurn = 0;
  const SORRY = ['OH NO', 'PECCATO', 'CORAGGIO'];

  /** Registra la risposta e sceglie subito la prossima opera, così l'immagine si scarica mentre si legge la scheda. */
  function commit(ok, chosenId) {
    const prevRecord = state.records[state.settings.mode];
    wasZero = streak() === 0;
    current.ok = ok;
    current.chosen = chosenId ? catalog.artistById[chosenId] : null;
    if (!current.work.demo) recordAnswer(state, current.work, chosenId, ok, { training: Boolean(training) });
    lap = null;
    if (training) {
      training.streak = ok ? training.streak + 1 : 0;
      training.queue = training.queue.filter((w) => w !== current.work);
      if (ok) training.done += 1;
      else { training.queue.push(current.work); training.missed.add(current.work.id); }
      if (training.kind === 'demo' && training.queue.length === 0) {     // i premi della prova valgono solo lì
        const perfect = training.missed.size === 0;
        const fresh = PRIZES.filter((p) => !training.won[p] && (p === 'known' || perfect));
        fresh.forEach((p) => { training.won[p] = Date.now(); });
        lap = { perfect, fresh, demo: training };
      }
    } else if (ok && isLapOver(catalog, state)) {
      lap = { perfect: isPerfect(state), fresh: awardPrizes(state) };
    }
    upcoming = lap ? null : nextWork();
    if (upcoming) preload(upcoming);
    refreshCached();
    return prevRecord;
  }

  const WORDS = { 10: 'WOW!', 25: 'SUPER!', 50: 'MITICO!', 100: 'LEGGENDA!' };

  /** Cosa fa il pallino dopo essere tornato a casa con una risposta giusta. */
  function reactionFor(n, prevRecord) {
    if (training && !lap && training.queue.length === 0) return { kind: 'word', text: training.missed.size ? 'FATTO!' : 'PERFETTO!' };
    if (lap) return { kind: 'word', text: lap.perfect ? 'PERFETTO!' : 'COMPLETO!' };
    if (!training && n > prevRecord && n >= 5 && !recordCelebrated) {
      recordCelebrated = true;
      return { kind: 'record' };
    }
    if (WORDS[n]) return { kind: 'word', text: WORDS[n] };
    if (n > 100 && n % 100 === 0) return { kind: 'word', text: 'LEGGENDA!' };
    if (n === 3 && hadError) return { kind: 'relief' };
    return null;
  }

  /**
   * Il pallino vola sul riquadro e diventa ✓ o ✗; tornato a casa aggiorna lo streak:
   * le righe della cifra girano su sé stesse («Lamelle»), oppure lo schiaccia (scenette a rotazione).
   * Si risolve quando atterra sul riquadro: true se il segno lo disegna lui.
   */
  function react(box, ok, prevRecord, quasi = false, onLeave = null, onMarked = null) {
    const n = streak();
    const finished = signal();
    giallo = finished.wait(6000);
    if (!ok) { hadError = true; if (!training) recordCelebrated = false; }
    return pallino.answer(box, ok, {
      quasi,
      // Se il numero era già a zero non c'è scenetta: a Giallo dispiace lo stesso.
      after: ok ? reactionFor(n, prevRecord) : (wasZero ? { kind: 'sorry', text: SORRY[sorryTurn++ % SORRY.length] } : null),
      onLeave,
      onMarked,
      onDone: finished.fire,
      onHome: (animate) => { onScore(animate); return els.streak.set(n, { animate }); },
    });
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
    const prevRecord = commit(ok, chosenId);
    // Si spengono tutte tranne quella scelta: la giusta si accende solo dopo la X (niente spoiler).
    buttons.forEach((b) => { if (b !== btn) b.classList.add('dim'); });

    const leave = leaveSignal();
    const marked = signal();
    const byPallino = await react(btn, ok, prevRecord, false, leave.fire, marked.fire);
    btn.classList.toggle('chosen', byPallino);
    if (ok) {
      playCorrect();
      btn.classList.add('correct');
      if (!byPallino) await wait(reducedMotion.matches ? 500 : 900);
    } else {
      playWrong();
      vibrateWrong();
      btn.classList.add('wrong');
      await (byPallino ? marked.wait() : wait(300));
      await wait(120);
      right.classList.remove('dim');
      right.classList.add('correct');
      if (!byPallino) await wait(reducedMotion.matches ? 900 : 1300);
    }
    const dur = byPallino ? await leave.wait() : null;
    if (current === q) showCard(dur);
  }

  /** INVIA si vede con la tastiera aperta o se c'è del testo; senza testo è spento (js/keyboard.js). */
  function updateSendState() {
    const has = els.input.value.trim() !== '';
    els.sendBtn.setAttribute('aria-disabled', String(!has));
    const was = els.written.classList.contains('has-text');
    els.written.classList.toggle('has-text', has);
    if (was !== has && !answered) relayout();
  }

  async function onWrittenSubmit(e) {
    e.preventDefault();
    if (answered || !current || !current.written) return;
    const text = els.input.value.trim();
    if (!text) { els.input.focus(); return; }
    answered = true;
    const q = current;

    const { ok, exact, matched } = judge(text, current.artist, catalog);
    els.input.blur();
    const prevRecord = commit(ok, ok ? current.artist.id : (matched ? matched.id : null));

    els.written.classList.add('collapsed');
    // Con una svista accettata si mostra il nome giusto; con un errore si mostra quello che è stato scritto.
    const typed = makeBox(ok ? current.artist.name : text);
    typed.dataset.keep = '1';
    els.answers.appendChild(typed);
    await nextFrame();

    const leave = leaveSignal();
    const marked = signal();
    const byPallino = await react(typed, ok, prevRecord, ok && !exact, leave.fire, marked.fire);
    typed.classList.toggle('chosen', byPallino);
    if (ok) {
      playCorrect();
      typed.classList.add('correct');
      if (!byPallino) await wait(reducedMotion.matches ? 500 : 900);
    } else {
      playWrong();
      vibrateWrong();
      typed.classList.add('wrong');
      await (byPallino ? marked.wait() : wait(300));
      await wait(120);
      const right = makeBox(current.artist.name);
      right.dataset.keep = '1';
      els.answers.appendChild(right);
      await nextFrame();
      right.classList.add('correct');
      if (!byPallino) await wait(reducedMotion.matches ? 900 : 1300);
    }
    const dur = byPallino ? await leave.wait() : null;
    if (current === q) showCard(dur);
  }

  /**
   * Il momento in cui Giallo lascia la risposta per tornare a casa: lì parte la scheda.
   * wait() dà la durata del suo viaggio (null se è stato interrotto o se tarda troppo).
   */
  function leaveSignal() {
    let fire;
    const p = new Promise((r) => { fire = r; });
    return { fire, wait: () => Promise.race([p, wait(4000).then(() => null)]) };
  }

  /** Un avviso da aspettare, ma non all'infinito (segno finito, reazione finita). */
  function signal() {
    let fire;
    const p = new Promise((r) => { fire = r; });
    return { fire: () => fire(), wait: (max = 3000) => Promise.race([p, wait(max)]) };
  }

  // ------------------------------------------------------------ scheda

  /** dur: se c'è, la scheda sale insieme a Giallo, con la sua durata e la sua andatura. */
  async function showCard(dur = null) {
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
    if (dur) {
      els.card.style.setProperty('--card-dur', `${dur}ms`);
      els.card.style.setProperty('--card-ease', 'cubic-bezier(.45, 0, .55, 1)');
    } else {
      els.card.style.removeProperty('--card-dur');
      els.card.style.removeProperty('--card-ease');
    }
    await nextFrame();
    if (!reducedMotion.matches && !dur) await wait(120);
    els.card.classList.add('in');
    els.footer.classList.add('in');
    if (lap) lapEndSoon();
  }

  /** Giro finito: appena la scheda è salita e Giallo ha esultato, il riquadro si apre da solo. */
  async function lapEndSoon() {
    const own = lap;
    await Promise.all([giallo, wait(reducedMotion.matches ? 1400 : 700)]);
    while (viewer && viewer.isOpen()) await wait(300);       // si sta guardando il quadro da vicino
    if (lap !== own || own.seen || els.screen.hidden) return;   // in un'altra sezione: quando si torna (onShow)
    onContinue();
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
    if (lap) {
      // giro finito: un altro giro (true, o la prossima prova), altrove (false) o, chiudendo, si resta sulla scheda (null)
      const own = lap;
      const again = await onLapEnd(own);
      own.seen = true;
      if (!again) { busy = false; return; }
      lap = null;
      if (own.demo) { setTraining(again); onScore(false); }
    } else if (training && training.queue.length === 0) {
      // ripasso finito: un altro giro ({ works, mode }), fuori (false) o, chiudendo, si resta sulla scheda (null)
      const next = await onReviewEnd(training);
      if (!next) { busy = false; return; }
      setTraining(next);
      onScore(false);
    }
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
  // Toccando INVIA il cursore resta nella casella: se la perdesse, tastiera e barra si muoverebbero
  // sotto il dito e il primo tocco andrebbe a vuoto.
  els.sendBtn.addEventListener('mousedown', (e) => e.preventDefault());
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
    restart(session = null) {   // session: { kind, works, mode } per il ripasso o la prova
      lap = null;
      setTraining(session);
      started = true;
      busy = false;
      recordCelebrated = false;
      hadError = false;
      showQuestion();
    },
    /** Di questi quadri, quelli che adesso si possono mostrare (offline: solo i già scaricati). */
    showable: (works) => works.filter(canShow),
    /** Fuori dal ripasso a metà: chi chiama fa ripartire il quiz con restart(). */
    stopReview() { setTraining(null); lap = null; },
    /** null oppure { kind, done, total }: a che punto è il ripasso (o la prova). */
    reviewing: () => training && { kind: training.kind, done: training.done, total: training.total },
    /** Lo spazio sotto il quadro è cambiato (tastiera aperta o chiusa). */
    relayout,
    /** La schermata torna visibile: si ricalcola la cornice. */
    onShow() {
      if (!started) { this.start(); return; }
      relayout();
      if (lap && !lap.seen && els.screen.classList.contains('is-card')) lapEndSoon();
    },
    /** Solo per la pagina di prova: risponde da solo, giusto, sbagliato o con una svista. */
    debugAnswer(kind) {
      if (answered || !current) return;
      if (current.written) {
        const s = current.artist.surname;
        els.input.value = kind === 'ok' ? s : kind === 'quasi' ? s.slice(0, -2) + s.slice(-1) : 'Zzzz';
        updateSendState();
        els.written.requestSubmit();
        return;
      }
      const want = kind !== 'ko';
      const b = [...els.answers.querySelectorAll('button.answer')].find((x) => (x.dataset.artist === current.artist.id) === want);
      if (b) b.click();
    },
    /** Si lascia il quiz: si chiude la tastiera. */
    onHide() {
      if (document.activeElement === els.input) els.input.blur();
    },
  };
}
