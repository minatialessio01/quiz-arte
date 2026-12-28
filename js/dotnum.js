// Numero a pallini dello streak (griglia 5×7, nello stile di Doto) e le scenette di Giallo.
//
// Risposta giusta: è Giallo a far salire il numero. Tre modi a rotazione (SUCCESSES): una spintarella
// che fa girare le righe della cifra («Lamelle»), un salto sopra, una passata da parte a parte.
//
// Errore: Giallo è un maestro a cui dispiace, non prende in giro (solo movimenti e qualche parola,
// niente faccia). Tre scenette a rotazione (SCENES): cancella il numero, ci si appoggia sconsolato,
// lo guarda cadere. L'ordine riparte da dove si era rimasti, anche dopo aver chiuso l'app.

const GLYPHS = {
  0: ['.###.', '#...#', '#...#', '#...#', '#...#', '#...#', '.###.'],
  1: ['..#..', '.##..', '..#..', '..#..', '..#..', '..#..', '.###.'],
  2: ['.###.', '#...#', '....#', '...#.', '..#..', '.#...', '#####'],
  3: ['.###.', '#...#', '....#', '..##.', '....#', '#...#', '.###.'],
  4: ['...#.', '..##.', '.#.#.', '#..#.', '#####', '...#.', '...#.'],
  5: ['#####', '#....', '####.', '....#', '....#', '#...#', '.###.'],
  6: ['..##.', '.#...', '#....', '####.', '#...#', '#...#', '.###.'],
  7: ['#####', '....#', '...#.', '..#..', '.#...', '.#...', '.#...'],
  8: ['.###.', '#...#', '#...#', '.###.', '#...#', '#...#', '.###.'],
  9: ['.###.', '#...#', '#...#', '.####', '....#', '...#.', '.##..'],
};
const COLS = 5;
const ROWS = 7;
const PITCH = 3;          // distanza tra i centri dei pallini (px)
const SIZE = 2.4;         // diametro di un pallino (px)
const SCENE_KEY = 'quizArte.scena';
const SUCCESS_KEY = 'quizArte.scenaOk';

const on = (d, c, r) => d !== null && GLYPHS[d][r][c] === '#';
const cellsOf = (d) => {
  const out = [];
  if (d === null) return out;
  for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) if (on(d, c, r)) out.push({ c, r });
  return out;
};
const digitsOf = (n) => String(Math.max(0, Math.floor(n))).split('').reverse().map(Number);   // dalle unità in su

/** La prossima scenetta della lista; l'ordine continua anche dopo aver chiuso l'app. */
function nextOf(list, key) {
  let i = 0;
  try { i = parseInt(localStorage.getItem(key), 10) || 0; } catch (e) { /* niente localStorage */ }
  const scene = list[i % list.length];
  try { localStorage.setItem(key, String((i + 1) % list.length)); } catch (e) { /* pazienza */ }
  return scene;
}

/** say(testo, { at, delay, dur, tilt }) e onLayout() li dà Giallo (js/pallino.js). */
export function createDotNumber(container, { reducedMotion, character = null, say = null, onLayout = null } = {}) {
  const dotEl = character || container.parentElement?.querySelector('.streak-dot');
  const DW = (COLS - 1) * PITCH + SIZE;
  const GAP = PITCH;
  const H = (ROWS - 1) * PITCH + SIZE;
  const ctx = { pitch: PITCH, size: SIZE, DW, H };
  container.classList.add('dotnum');
  container.style.height = `${H}px`;
  let slots = [];       // una per cifra, dalle unità: { el, digit, dots: Map "c:r" -> <i> }
  let value = null;
  let pending = [];     // timer della scenetta in corso
  let walk = null;      // il movimento di Giallo nella scenetta in corso

  ctx.add = (slot, c, r) => {
    const e = document.createElement('i');
    e.style.left = `${c * PITCH}px`;
    e.style.top = `${r * PITCH}px`;
    slot.el.appendChild(e);
    return e;
  };
  function makeSlot(i) {
    const e = document.createElement('span');
    e.className = 'slot';
    e.style.width = `${DW}px`;
    e.style.height = `${H}px`;
    e.style.right = `${i * (DW + GAP)}px`;
    container.appendChild(e);
    return { el: e, digit: null, dots: new Map() };
  }
  const widthFor = (len) => `${len * DW + (len - 1) * GAP}px`;
  const later = (ms, fn) => { const p = { fn }; p.id = setTimeout(() => { pending = pending.filter((x) => x !== p); fn(); }, ms); pending.push(p); };

  /** Chiude subito le animazioni in corso, così il numero nuovo parte da uno stato pulito. */
  function settle() {
    const todo = pending;
    pending = [];
    todo.forEach((p) => { clearTimeout(p.id); p.fn(); });
    container.getAnimations({ subtree: true }).forEach((a) => a.finish());
    if (walk) { walk.cancel(); walk = null; }
  }

  function render(ds) {
    container.style.width = widthFor(ds.length);
    container.querySelectorAll('.slot').forEach((e) => e.remove());
    slots = ds.map((d, i) => {
      const s = makeSlot(i);
      s.digit = d;
      cellsOf(d).forEach(({ c, r }) => s.dots.set(`${c}:${r}`, ctx.add(s, c, r)));
      return s;
    });
  }

  const slotLeft = (i, W) => W - i * (DW + GAP) - DW;

  /** Il palcoscenico: misure e attrezzi per una scenetta attorno al numero (null se non si vede). */
  function makeStage() {
    const nr = container.getBoundingClientRect();
    const dr = dotEl ? dotEl.getBoundingClientRect() : { width: 0 };
    if (!nr.width || !dr.width) return null;
    const W = nr.width;
    const s = {
      el: container, P: PITCH, size: SIZE, H, W, mid: H / 2,
      sz: dr.width,
      hx: dr.left + dr.width / 2 - nr.left,
      hy: dr.top + dr.height / 2 - nr.top,
      A: 1.4,             // quanto si gonfia quando entra in scena
      old: [], zero: [],
    };
    // Il corpo: posizione (px dentro il numero), rotazione e schiacciamento.
    // Senza faccia la rotazione si vede solo quando il pallino è allungato (sx ≠ sy).
    s.body = (steps, D) => {
      steps.sort((a, b) => a.t - b.t);
      const frames = steps.map((st) => {
        const f = {
          offset: st.t / D,
          transform: `translate(${(st.x ?? s.hx) - s.hx}px, ${(st.y ?? s.hy) - s.hy}px) rotate(${st.rot ?? 0}deg) scale(${st.sx ?? 1}, ${st.sy ?? st.sx ?? 1})`,
        };
        if (st.easing) f.easing = st.easing;
        return f;
      });
      if (frames[frames.length - 1].offset < 1) frames.push({ offset: 1, transform: 'translate(0px, 0px) rotate(0deg) scale(1, 1)' });
      walk = dotEl.animate(frames, { duration: D });
    };
    s.anim = (e, frames, delay, dur, { easing = 'linear', kill = false } = {}) => {
      const a = e.animate(frames, { duration: dur, delay, easing, fill: kill ? 'both' : 'backwards' });
      if (kill) a.onfinish = () => e.remove();
      return a;
    };
    s.at = (list, total) => list.map(({ t, ...f }) => ({ offset: Math.min(1, t / total), ...f }));
    s.shake = (t, amp) => {
      container.animate([
        { transform: 'translate(0,0)' }, { transform: `translate(${amp}px, ${-amp * 0.4}px)` }, { transform: `translate(${-amp * 0.8}px, 0)` },
        { transform: `translate(${amp * 0.5}px, 0)` }, { transform: `translate(${-amp * 0.25}px, 0)` }, { transform: 'translate(0,0)' },
      ], { duration: 260, delay: t });
    };
    // Una parola detta dal punto (x, y) del numero: la mette Giallo, sempre dentro lo schermo.
    s.say = (x, y, delay, text, dur = 1100) => { if (say) say(text, { at: { x: nr.left + x, y: nr.top + y }, delay, dur }); };
    return s;
  }

  function runError(ds) {
    const s = makeStage();
    if (!s) { render(ds); return 0; }   // non visibile: niente scenetta
    slots.forEach((sl, i) => {
      sl.dots.forEach((e, k) => {
        const [c, r] = k.split(':').map(Number);
        s.old.push({ e, x: slotLeft(i, s.W) + c * PITCH + SIZE / 2, y: r * PITCH + SIZE / 2 });
      });
      sl.dots = new Map();
    });
    const extra = [];
    slots.forEach((sl, i) => {
      if (i < ds.length) {
        sl.digit = ds[i];
        cellsOf(ds[i]).forEach(({ c, r }) => {
          const e = ctx.add(sl, c, r);
          sl.dots.set(`${c}:${r}`, e);
          s.zero.push({ e, x: slotLeft(i, s.W) + c * PITCH + SIZE / 2, y: r * PITCH + SIZE / 2 });
        });
      } else { extra.push(sl); slots[i] = null; }
    });
    slots = slots.filter(Boolean);
    const D = nextOf(SCENES, SCENE_KEY)(s);
    later(D, () => {
      extra.forEach((sl) => sl.el.remove());
      container.style.width = widthFor(ds.length);   // Giallo segue la larghezza che cambia piano (CSS)
    });
    return D;
  }

  function runSuccess(ds) {
    const w0 = container.getBoundingClientRect().width;
    // Se si aggiunge una cifra casa si sposta: qui subito, e Giallo parte da dov'era (shift).
    container.style.transition = 'none';
    container.style.width = widthFor(ds.length);
    void container.offsetWidth;
    if (onLayout) onLayout();
    const s = makeStage();
    container.style.transition = '';
    if (!s) { render(ds); return 0; }
    s.shift = s.W - w0;
    s.ctx = ctx;
    s.changes = [];
    ds.forEach((d, i) => {
      if (!slots[i]) slots[i] = makeSlot(i);
      if (slots[i].digit === d) return;
      s.changes.push({ slot: slots[i], to: d, left: slotLeft(i, s.W), order: s.changes.length });
      slots[i].digit = d;
    });
    return nextOf(SUCCESSES, SUCCESS_KEY)(s);
  }

  /** Cambia il numero; la promessa si risolve quando l'animazione è finita. */
  function set(n, { animate = true } = {}) {
    if (n === value) return Promise.resolve();
    const reset = value !== null && n < value;
    value = n;
    container.setAttribute('aria-label', String(n));
    settle();
    const ds = digitsOf(n);
    const still = !animate || (reducedMotion && reducedMotion.matches) || slots.length === 0;
    if (still) { render(ds); return Promise.resolve(); }
    if (reset) {
      if (!dotEl) { render(ds); return Promise.resolve(); }
      const D = runError(ds);
      return new Promise((resolve) => later(D, resolve));
    }
    const D = runSuccess(ds);
    return new Promise((resolve) => later(D, resolve));
  }

  return { set, finish: settle };
}

/* ------------------------------------------------------------------ risposta giusta: Lamelle */

/** Animazione campionata: fn(t) dà la colonna x (anche fuori griglia), la scala e l'opacità. */
function pathAnim(ctx, e, baseCol, fn, { duration, delay, easing, fill }) {
  const frames = [];
  const N = 28;
  for (let k = 0; k <= N; k++) {
    const t = k / N;
    const { x, s = 1, o = 1 } = fn(t);
    frames.push({ offset: t, transform: `translateX(${(x - baseCol) * ctx.pitch}px) scale(${s})`, opacity: o });
  }
  return e.animate(frames, { duration, delay, easing, fill });
}

function rollSlats(ctx, slot, to, base) {
  const next = new Map();
  for (let r = 0; r < ROWS; r++) {
    const A = [];
    const B = [];
    for (let c = 0; c < COLS; c++) {
      if (slot.dots.has(`${c}:${r}`)) A.push(c);
      if (on(to, c, r)) B.push(c);
    }
    const opts = { duration: 600, delay: base + r * 42, easing: 'cubic-bezier(.45,0,.55,1)' };
    // prima metà del giro: i vecchi pallini si stringono verso il centro (lamella di taglio)
    A.forEach((a) => {
      const e = slot.dots.get(`${a}:${r}`);
      pathAnim(ctx, e, a, (t) => {
        const k = Math.cos(Math.PI * Math.min(t, 0.5));
        return { x: 2 + (a - 2) * k, o: t < 0.5 ? 0.35 + 0.65 * k : 0 };
      }, { ...opts, fill: 'forwards' }).onfinish = () => e.remove();
    });
    // seconda metà: i nuovi si aprono dal centro
    B.forEach((b) => {
      const e = ctx.add(slot, b, r);
      next.set(`${b}:${r}`, e);
      pathAnim(ctx, e, b, (t) => {
        const k = -Math.cos(Math.PI * Math.max(t, 0.5));
        return { x: 2 + (b - 2) * k, o: t < 0.5 ? 0 : 0.35 + 0.65 * k };
      }, { ...opts, fill: 'backwards' });
    });
  }
  slot.dots = next;
}

/* ------------------------------------------------------------------ risposta giusta: Giallo fa salire il numero */

const lastOrder = (s) => s.changes.length - 1;

/** Tappe comuni: parte da dov'era (il numero può essersi allargato) e si carica. */
const ready = (s, t = 110) => [
  { t: 0, x: s.hx + s.shift },
  { t, sx: 1.25, sy: 0.76, easing: 'ease-out' },
];

/** Scambia i pallini di una cifra: dà vecchi e nuovi con la loro posizione nel numero. */
function swapDots(s, { slot, to, left }) {
  const at = (c, r) => ({ c, r, x: left + c * s.P + s.size / 2, y: r * s.P + s.size / 2 });
  const old = [...slot.dots].map(([k, e]) => ({ e, ...at(...k.split(':').map(Number)) }));
  slot.dots = new Map();
  const fresh = cellsOf(to).map(({ c, r }) => {
    const e = s.ctx.add(slot, c, r);
    slot.dots.set(`${c}:${r}`, e);
    return { e, ...at(c, r) };
  });
  return { old, fresh };
}

/** Spintarella: un colpetto di fianco e le righe della cifra girano su sé stesse (Lamelle). */
function winNudge(s) {
  const { hx, hy, sz } = s;
  const hit = 280;
  const touch = -sz * 0.36;
  s.body([
    { t: 0, x: hx + s.shift },
    { t: 150, x: hx - sz * 0.45, sx: 0.82, sy: 1.18, easing: 'cubic-bezier(.6,0,.9,.5)' },
    { t: hit, x: touch, sx: 0.62, sy: 1.35, easing: 'ease-out' },
    { t: 430, x: hx - sz * 0.15, y: hy - sz * 0.75, rot: -180, sx: 0.88, sy: 1.14, easing: 'ease-in' },
    { t: 580, x: hx, rot: -360, sx: 1.2, sy: 0.82, easing: 'ease-out' },
    { t: 680, x: hx, rot: -360, sx: 0.95, sy: 1.05 },
    { t: 760, rot: -360 },
  ], 760);
  s.shake(hit, s.P * 0.35);
  s.changes.forEach((c) => { rollSlats(s.ctx, c.slot, c.to, hit + c.order * 110); });
  return hit + lastOrder(s) * 110 + 600 + (ROWS - 1) * 42;
}

/** Salto sul numero: lo schiaccia col suo peso e la cifra nuova, scattando su, lo rilancia a casa. */
function winJump(s) {
  const { hx, hy, sz, H } = s;
  const land = 400, press = 510, spring = 600;
  const cx = s.W - ((COLS - 1) * s.P + s.size) / 2;      // sopra le unità
  const top = -sz * 0.42;
  s.body([
    ...ready(s),
    { t: 260, x: (hx + cx) / 2, y: top - sz * 0.5, rot: 20, sx: 0.86, sy: 1.16, easing: 'ease-in' },
    { t: land, x: cx, y: top, sx: 1.15, sy: 0.85, easing: 'ease-out' },
    { t: press, x: cx, y: H * 0.62, sx: 1.4, sy: 0.66 },
    { t: spring, x: cx, y: H * 0.62, sx: 1.4, sy: 0.66, easing: 'cubic-bezier(.2,.7,.4,1)' },
    { t: 780, x: cx - (cx - hx) * 0.45, y: top - sz * 0.45, rot: -180, sx: 0.84, sy: 1.18, easing: 'ease-in' },
    { t: 960, x: hx, y: hy, rot: -360, sx: 1.25, sy: 0.78, easing: 'ease-out' },
    { t: 1060, rot: -360, sx: 0.95, sy: 1.05 },
    { t: 1140, rot: -360 },
  ], 1140);
  s.changes.forEach((c) => {
    const { old, fresh } = swapDots(s, c);
    old.forEach((d) => s.anim(d.e, s.at([
      { t: 0, transform: 'none', opacity: 1 },
      { t: land, transform: 'none', opacity: 1, easing: 'ease-in' },
      { t: press, transform: `translateY(${(H - d.y) * 0.82}px) scale(1.15, .6)`, opacity: 1 },
      { t: spring, transform: `translateY(${(H - d.y) * 0.82}px) scale(1.15, .6)`, opacity: 0.9 },
      { t: spring + 40, transform: `translateY(${(H - d.y) * 0.82}px) scale(1.15, .6)`, opacity: 0 },
    ], spring + 40), 0, spring + 40, { kill: true }));
    fresh.forEach((d) => s.anim(d.e, [
      { transform: `translateY(${(H - d.y) * 0.82}px) scale(1.15, .6)`, opacity: 0 },
      { offset: 0.08, opacity: 1 },
      { offset: 0.5, transform: `translateY(${-(H - d.y) * 0.16}px) scale(.96, 1.06)`, opacity: 1 },
      { offset: 0.78, transform: `translateY(${(H - d.y) * 0.05}px) scale(1)`, opacity: 1 },
      { transform: 'none', opacity: 1 },
    ], spring, 520, { easing: 'ease-out' }));
  });
  return 1140;
}

/** Passata: attraversa la cifra e, dietro di lui, i pallini si riordinano nel numero nuovo. */
function winSweep(s) {
  const { hx, hy, sz, mid } = s;
  const t0 = 130, t1 = 470;
  const end = s.W - sz * 0.3;
  const when = (x) => t0 + ((t1 - t0) * (x - hx)) / (end - hx);
  s.body([
    ...ready(s, t0),
    { t: t0 + 60, x: hx + (end - hx) * (60 / (t1 - t0)), y: mid, sx: 1.4, sy: 0.74 },
    { t: t1, x: end, y: mid, sx: 1.4, sy: 0.74, easing: 'ease-out' },
    { t: t1 + 90, x: end, y: mid, sx: 0.8, sy: 1.2, easing: 'ease-out' },
    { t: 760, x: (hx + end) / 2, y: -sz * 0.8, rot: -180, sx: 0.88, sy: 1.14, easing: 'ease-in' },
    { t: 950, x: hx, y: hy, rot: -360, sx: 1.25, sy: 0.78, easing: 'ease-out' },
    { t: 1050, rot: -360, sx: 0.95, sy: 1.05 },
    { t: 1130, rot: -360 },
  ], 1130);
  s.changes.forEach((c) => {
    const { old, fresh } = swapDots(s, c);
    old.forEach((d) => {
      const t = when(d.x);
      s.anim(d.e, s.at([
        { t: 0, transform: 'none', opacity: 1 }, { t, transform: 'none', opacity: 1, easing: 'ease-out' },
        { t: t + 130, transform: `translate(${s.P * 1.6}px, ${(d.y - mid) * 0.35}px) scale(.3)`, opacity: 0 },
      ], t + 130), 0, t + 130, { kill: true });
    });
    fresh.forEach((d) => s.anim(d.e, [
      { transform: `translate(${s.P * 1.4}px, 0) scale(.2)`, opacity: 0 },
      { offset: 0.55, transform: 'translate(-.6px, 0) scale(1.35)', opacity: 1 },
      { transform: 'none', opacity: 1 },
    ], when(d.x) + 90, 300, { easing: 'ease-out' }));
  });
  return 1130;
}

const SUCCESSES = [winNudge, winJump, winSweep];

/* ------------------------------------------------------------------ errore: parti comuni */
// Il tono: un maestro a cui dispiace. Movimenti lenti e pesanti, niente rincorse né risatine.

/** Un sussulto, poi scuote piano la testa: «no…». Finisce al tempo 860. */
function dismay(s, word) {
  const { hx, hy, sz, A } = s;
  s.say(hx, hy, 180, word, 1300);
  return [
    { t: 0 },
    { t: 100, y: hy - sz * 0.35, sx: 0.88, sy: 1.18, easing: 'ease-in' },
    { t: 210, y: hy, sx: 1.22, sy: 0.8, easing: 'ease-out' },
    { t: 320, sx: 1.05, sy: 0.96, easing: 'ease-in-out' },
    { t: 450, x: hx - sz * 0.2, rot: -14, sx: 0.92, sy: 1.1, easing: 'ease-in-out' },      // scuote la testa
    { t: 590, x: hx + sz * 0.2, rot: 14, sx: 0.92, sy: 1.1, easing: 'ease-in-out' },
    { t: 730, x: hx - sz * 0.12, rot: -9, sx: 0.94, sy: 1.08, easing: 'ease-in-out' },
    { t: 860, x: hx, rot: 0, sx: A * 0.74, sy: A * 0.7, easing: 'ease-in-out' },
  ];
}

/** Passi piccoli e pesanti da un punto all'altro. */
function plod(b, x0, x1, t0, n, each, y, h) {
  for (let i = 1; i <= n; i++) {
    const a = x0 + ((x1 - x0) * (i - 1)) / n;
    const z = x0 + ((x1 - x0) * i) / n;
    b.push(
      { t: t0 + (i - 0.5) * each, x: (a + z) / 2, y: y - h, sx: 0.95, sy: 1.06, easing: 'ease-in' },
      { t: t0 + i * each, x: z, y, sx: 1.12, sy: 0.88, easing: 'ease-out' },
    );
  }
  return t0 + n * each;
}

/** Un piccolo cenno, a casa: «si riprova». */
const nod = (s, t) => [
  { t: t + 130, y: s.hy + 1.5, sx: 1.14, sy: 0.84, easing: 'ease-in-out' },
  { t: t + 260, y: s.hy - 1, sx: 0.96, sy: 1.06, easing: 'ease-in-out' },
  { t: t + 380, y: s.hy + 1, sx: 1.08, sy: 0.92, easing: 'ease-in-out' },
  { t: t + 500 },
];

/* ------------------------------------------------------------------ A. La lavagna */
// Scuote la testa, va al numero e lo cancella con calma, su e giù, come una lavagna. Tornando
// indietro lascia dietro di sé lo zero.
function sceneBlackboard(s) {
  const { hx, hy, sz, H, W, mid } = s;
  const b = dismay(s, 'OH NO');
  const t0 = plod(b, hx, 0, 860, 1, 240, mid, sz * 0.3);
  const passes = Math.max(4, Math.round(W / 5));
  const each = Math.max(95, 130 - passes * 4);
  const xOf = (i) => (W * i) / passes;
  const tEnd = t0 + passes * each;
  for (let i = 0; i <= passes; i++) {
    b.push({ t: t0 + i * each + (i === 0 ? 1 : 0), x: xOf(i), y: i % 2 ? H - sz * 0.25 : sz * 0.25, rot: i % 2 ? 12 : -12, sx: 0.95, sy: 1.2, easing: 'ease-in-out' });
  }
  s.old.forEach((d) => {
    const t = t0 + ((d.x + s.P * 0.5) / W) * (tEnd - t0);
    s.anim(d.e, s.at([
      { t: 0, transform: 'none', opacity: 1 }, { t, transform: 'none', opacity: 1, easing: 'ease-out' },
      { t: t + 260, transform: `translate(${s.P * 0.5}px, ${s.P * 2}px) scale(.35)`, opacity: 0 },   // polvere di gesso
    ], t + 260), 0, t + 260, { kill: true });
  });
  const back = tEnd + 120;
  b.push({ t: back, x: W, y: mid, rot: 0, sx: 1.1, sy: 0.9, easing: 'ease-in-out' });
  const home = back + 520;
  b.push({ t: home, x: hx, y: hy, sx: 1.1, sy: 0.92, easing: 'ease-out' });
  s.zero.forEach((z) => s.anim(z.e, [
    { transform: 'scale(.2)', opacity: 0 }, { offset: 0.6, transform: 'scale(1.3)', opacity: 1 }, { transform: 'none', opacity: 1 },
  ], back + 60 + (1 - z.x / W) * 380, 260, { easing: 'ease-out' }));
  b.push(...nod(s, home));
  s.body(b, home + 500);
  return home + 500;
}

/* ------------------------------------------------------------------ B. Sconsolato */
// Va ad appoggiarsi al numero con un sospiro; il numero cede piano sotto il suo peso. Lui se ne
// accorge, si scosta e lo zero si rialza.
const K = 0.14;                                          // quanto resta largo il numero ceduto
function sceneLean(s) {
  const { hx, hy, sz, W, mid } = s;
  const b = dismay(s, 'PECCATO');
  const touch = -sz * 0.42;
  const t0 = plod(b, hx, touch, 860, 2, 190, mid, sz * 0.2);
  const front = W * (1 - K) - sz * 0.42;
  const give = t0 + 260, down = give + 520, free = down + 260;
  b.push(
    { t: t0 + 200, x: touch, y: mid, rot: 14, sx: 0.9, sy: 1.12, easing: 'ease-in-out' },   // si appoggia
    { t: give, x: touch, y: mid + 0.5, rot: 14, sx: 0.98, sy: 1.02, easing: 'cubic-bezier(.5,0,.6,1)' },
    { t: down, x: front, y: mid + 1.5, rot: 14, sx: 0.98, sy: 1.02, easing: 'ease-out' },
    { t: down + 140, x: front, y: mid + 1.5, rot: 0, sx: 1.08, sy: 0.9, easing: 'ease-in-out' },
    { t: free, x: front - sz * 0.5, y: mid - sz * 0.2, sx: 0.92, sy: 1.12, easing: 'ease-in-out' },
  );
  s.old.forEach((d) => {
    const to = `translate(${W - (W - d.x) * K - d.x}px, ${(d.y - mid) * 0.1}px) scale(.5, 1.1)`;
    s.anim(d.e, s.at([
      { t: 0, transform: 'none', opacity: 1 }, { t: give, transform: 'none', opacity: 1, easing: 'cubic-bezier(.5,0,.6,1)' },
      { t: down, transform: to, opacity: 1 }, { t: free, transform: to, opacity: 1 }, { t: free + 120, transform: to, opacity: 0 },
    ], free + 120), 0, free + 120, { kill: true });
  });
  s.zero.forEach((z) => {
    const dx = W - (W - z.x) * K - z.x;
    s.anim(z.e, [
      { transform: `translate(${dx}px, 0) scale(.5, 1.1)`, opacity: 0 }, { offset: 0.15, opacity: 1 },
      { offset: 0.75, transform: `translate(${-dx * 0.05}px, 0) scale(1.03, 1)`, opacity: 1 }, { transform: 'none', opacity: 1 },
    ], free, 620, { easing: 'ease-in-out' });
  });
  const home = plod(b, front - sz * 0.5, hx, free, 3, 200, hy, sz * 0.25);
  b.push(...nod(s, home));
  s.body(b, home + 500);
  return home + 500;
}

/* ------------------------------------------------------------------ C. Il sospiro */
// Si affloscia con un sospiro e i pallini del numero cadono uno a uno; li guarda andare, poi si
// raddrizza, dà un colpetto di incoraggiamento e lo zero sale.
function sceneSigh(s) {
  const { hx, hy, sz, H, W } = s;
  const b = dismay(s, 'OH NO');
  b.push(
    { t: 1080, y: hy - sz * 0.12, sx: 0.96, sy: 1.12, easing: 'ease-in-out' },     // prende fiato
    { t: 1480, y: hy + sz * 0.2, sx: 1.3, sy: 0.66, easing: 'ease-in-out' },       // e si affloscia
    { t: 1620, x: hx + sz * 0.1, y: hy + sz * 0.2, sx: 1.3, sy: 0.66, easing: 'ease-in-out' },
    { t: 2100, x: hx + sz * 0.1, y: hy + sz * 0.2, rot: 8, sx: 1.26, sy: 0.7, easing: 'ease-in-out' },
  );
  s.old.forEach((d) => {
    const t = 1300 + (1 - d.y / H) * 260 + Math.random() * 300;
    s.anim(d.e, s.at([
      { t: 0, transform: 'none', opacity: 1 }, { t, transform: 'none', opacity: 1, easing: 'cubic-bezier(.5,0,1,.7)' },
      { t: t + 420, transform: `translate(${(Math.random() - 0.5) * 5}px, ${H * 0.9 + (H - d.y)}px)`, opacity: 0 },
    ], t + 420), 0, t + 420, { kill: true });
  });
  b.push(
    { t: 2300, x: hx, y: hy, rot: 0, sx: 0.92, sy: 1.1, easing: 'ease-in-out' },
    { t: 2430, x: hx + sz * 0.35, sx: 1.12, sy: 0.92, easing: 'ease-out' },        // colpetto
    { t: 2600, x: hx, sx: 1 },
  );
  s.zero.forEach((z) => s.anim(z.e, [
    { transform: `translateY(${H - z.y}px) scale(.6)`, opacity: 0 }, { offset: 0.2, opacity: 0.8 },
    { offset: 0.75, transform: 'translateY(-1px) scale(1.05)', opacity: 1 }, { transform: 'none', opacity: 1 },
  ], 2420 + (z.x / W) * 90, 460, { easing: 'ease-out' }));
  b.push(...nod(s, 2640));
  s.body(b, 3140);
  return 3140;
}

const SCENES = [sceneBlackboard, sceneLean, sceneSigh];
