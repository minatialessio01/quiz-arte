// Numero a pallini dello streak (griglia 5×7, nello stile di Doto) e le scenette del pallino ambra.
//
// Risposta giusta («Lamelle»): ogni riga della cifra fa mezzo giro attorno all'asse verticale;
// i pallini si stringono al centro e si riaprono nella forma nuova, una riga dopo l'altra.
//
// Errore: il pallino ambra diventa un personaggio (solo movimenti e qualche parola, niente
// faccia). Prende la rincorsa, schiaccia il numero a fisarmonica contro il bordo destro e lo zero
// ne esce a molla. Tre scenette si alternano a ogni errore, ripartendo da dove si era rimasti.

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

const on = (d, c, r) => d !== null && GLYPHS[d][r][c] === '#';
const cellsOf = (d) => {
  const out = [];
  if (d === null) return out;
  for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) if (on(d, c, r)) out.push({ c, r });
  return out;
};
const digitsOf = (n) => String(Math.max(0, Math.floor(n))).split('').reverse().map(Number);   // dalle unità in su

/** La prossima scenetta di errore; l'ordine continua anche dopo aver chiuso l'app. */
function nextScene() {
  let i = 0;
  try { i = parseInt(localStorage.getItem(SCENE_KEY), 10) || 0; } catch (e) { /* niente localStorage */ }
  const scene = SCENES[i % SCENES.length];
  try { localStorage.setItem(SCENE_KEY, String((i + 1) % SCENES.length)); } catch (e) { /* pazienza */ }
  return scene;
}

export function createDotNumber(container, { reducedMotion, character = null } = {}) {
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
    [container, dotEl].forEach((e) => e && e.getAnimations({ subtree: true }).forEach((a) => a.finish()));
    container.querySelectorAll('.say').forEach((w) => w.remove());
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

  function runError(ds) {
    const nr = container.getBoundingClientRect();
    const dr = dotEl.getBoundingClientRect();
    if (!nr.width || !dr.width) { render(ds); return 0; }   // non visibile: niente scenetta
    const W = nr.width;
    const s = {
      el: container, P: PITCH, size: SIZE, H, W, mid: H / 2,
      sz: dr.width,
      hx: dr.left + dr.width / 2 - nr.left,
      hy: dr.top + dr.height / 2 - nr.top,
      A: 1.4,             // quanto si gonfia quando entra in scena
      old: [], zero: [],
    };
    s.asz = s.sz * s.A;
    const slotLeft = (i) => W - i * (DW + GAP) - DW;
    slots.forEach((sl, i) => {
      sl.dots.forEach((e, k) => {
        const [c, r] = k.split(':').map(Number);
        s.old.push({ e, x: slotLeft(i) + c * PITCH + SIZE / 2, y: r * PITCH + SIZE / 2 });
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
          s.zero.push({ e, x: slotLeft(i) + c * PITCH + SIZE / 2, y: r * PITCH + SIZE / 2 });
        });
      } else { extra.push(sl); slots[i] = null; }
    });
    slots = slots.filter(Boolean);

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
      dotEl.animate(frames, { duration: D });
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
    // Una parola che esce dal pallino, sale e svanisce.
    s.say = (x, y, t, text, tilt = 0, dur = 640) => {
      const w = document.createElement('span');
      w.className = 'say';
      w.textContent = text;
      w.style.left = `${x}px`;
      w.style.top = `${y}px`;
      container.appendChild(w);
      s.anim(w, [
        { transform: `translate(-50%, 0) rotate(${tilt}deg) scale(.4)`, opacity: 0 },
        { offset: 0.2, transform: `translate(-50%, ${-s.asz * 0.25}px) rotate(${tilt}deg) scale(1.15)`, opacity: 1 },
        { offset: 0.7, transform: `translate(-50%, ${-s.asz * 0.5}px) rotate(${tilt}deg) scale(1)`, opacity: 1 },
        { transform: `translate(-50%, ${-s.asz * 0.75}px) rotate(${tilt}deg) scale(.9)`, opacity: 0 },
      ], t, dur, { easing: 'ease-out', kill: true });
    };

    const D = nextScene()(s);
    later(D, () => {
      extra.forEach((sl) => sl.el.remove());
      container.style.width = widthFor(ds.length);
    });
    return D;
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
    container.style.width = widthFor(ds.length);
    let last = 0;
    ds.forEach((d, i) => {
      if (!slots[i]) slots[i] = makeSlot(i);
      const s = slots[i];
      if (s.digit === d) return;
      rollSlats(ctx, s, d, i * 110);   // il riporto sulle decine parte un attimo dopo
      last = Math.max(last, i * 110 + 600 + (ROWS - 1) * 42);
      s.digit = d;
    });
    return new Promise((resolve) => later(last, resolve));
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

/* ------------------------------------------------------------------ errore: parti comuni */

const K = 0.12;                                        // quanto resta largo il numero schiacciato
const squeezeX = (s, x, k) => s.W - (s.W - x) * k;
const frontA = (s, k) => squeezeX(s, 0, k) - s.asz * 0.42;   // dove sta il pallino che spinge

function squeezed(s, d, k) {
  const dx = squeezeX(s, d.x, k) - d.x;
  const dy = (d.y - s.mid) * 0.16 * (1 - k);
  return `translate(${dx}px, ${dy}px) scale(${0.45 + 0.55 * k}, ${1 + 0.15 * (1 - k)})`;
}

/** Il numero si schiaccia a fisarmonica contro il bordo destro e lo zero ne esce a molla. */
function crushNumber(s, tHit, tCrush, tRelease) {
  s.old.forEach((d) => {
    s.anim(d.e, s.at([
      { t: 0, transform: 'translate(0,0) scale(1)', opacity: 1 },
      { t: tHit - 20 + (d.x / s.W) * 40, transform: 'translate(0,0) scale(1)', opacity: 1 },
      { t: tCrush, transform: squeezed(s, d, K), opacity: 1 },
      { t: tRelease, transform: squeezed(s, d, K), opacity: 1 },
      { t: tRelease + 100, transform: squeezed(s, d, 0.05), opacity: 0 },
    ], tRelease + 100), 0, tRelease + 100, { kill: true });
  });
  s.shake(tCrush - 40, s.P * 0.5);
  s.zero.forEach((z) => {
    const dx = squeezeX(s, z.x, K) - z.x;
    s.anim(z.e, [
      { transform: `translate(${dx}px, 0) scale(.4, 1)`, opacity: 0 },
      { offset: 0.1, opacity: 1 },
      { offset: 0.55, transform: `translate(${-dx * 0.14}px, 0) scale(1.1, .94)`, opacity: 1 },
      { offset: 0.8, transform: `translate(${dx * 0.04}px, 0) scale(.98, 1.02)`, opacity: 1 },
      { transform: 'translate(0, 0) scale(1)', opacity: 1 },
    ], tRelease, 560, { easing: 'ease-out' });
  });
}

/** Lo scatto dalla posizione di carica e lo schianto contro il numero. */
function dashAndCrush(s, b, tHit, tCrush, tRelease, rot = 0) {
  const { A, mid } = s;
  b.push(
    { t: tHit, x: frontA(s, 1), y: mid, rot, sx: A * 1.8, sy: A * 0.6, easing: 'cubic-bezier(.2,.8,.3,1)' },
    { t: tCrush, x: frontA(s, K), y: mid, rot, sx: A * 0.6, sy: A * 1.4 },
    { t: tRelease - 50, x: frontA(s, K), y: mid, rot, sx: A * 0.6, sy: A * 1.4 },
    { t: tRelease, x: frontA(s, K), y: mid, rot, sx: A * 0.65, sy: A * 1.35, easing: 'ease-out' },
  );
  crushNumber(s, tHit, tCrush, tRelease);
}

/** Un saltello da x0 a x1 che atterra al tempo t, alto h. */
function hop(b, s, x0, x1, t, dur, h, { tilt = 0, rot = 0, y = s.hy, land = 1 } = {}) {
  const { A } = s;
  b.push(
    { t: t - dur / 2, x: (x0 + x1) / 2, y: y - h, rot: rot + tilt, sx: A * 0.88, sy: A * 1.14, easing: 'ease-in' },
    { t, x: x1, y, rot, sx: land * 1.18, sy: land * 0.84, easing: 'ease-out' },
  );
}

/* ------------------------------------------------------------------ A. Muto: il gatto */
// Si avvicina in punta di piedi e sbircia il numero. Due grandi balzi all'indietro, si acquatta
// e scodinzola come un gatto prima del balzo, poi lo schianto. Dopo si raddrizza fiero, gonfia
// il petto due volte, fa un inchino e torna a casa a passi lenti e soddisfatti.
function sceneCat(s) {
  const { hx, hy, sz, asz, A, mid } = s;
  const tHit = 1490, tCrush = 1610, tRel = 1720;
  const peek = hx + asz * 0.7;
  const xr = hx - asz * 1.9;
  const b = [
    { t: 0 },
    { t: 110, sx: A * 1.2, sy: A * 0.85, easing: 'ease-out' },
    { t: 190, sx: A * 0.92, sy: A * 1.08 },
    { t: 250, sx: A, easing: 'ease-out' },
    { t: 320, x: hx + asz * 0.22, y: hy - asz * 0.12, sx: A * 0.94, sy: A * 1.06, easing: 'ease-in' },
    { t: 390, x: hx + asz * 0.4, y: hy, sx: A * 1.04, sy: A * 0.96, easing: 'ease-out' },
    { t: 460, x: hx + asz * 0.58, y: hy - asz * 0.12, sx: A * 0.94, sy: A * 1.06, easing: 'ease-in' },
    { t: 530, x: hx + asz * 0.66, y: hy, sx: A, easing: 'ease-in-out' },
    { t: 620, x: peek, y: hy, rot: 28, sx: A * 0.84, sy: A * 1.2 },                                       // sbircia
    { t: 760, x: peek, y: hy, rot: 28, sx: A * 0.84, sy: A * 1.2, easing: 'ease-out' },
  ];
  hop(b, s, peek, hx - asz * 0.7, 960, 200, asz * 0.95, { tilt: -15, land: A });
  hop(b, s, hx - asz * 0.7, xr, 1170, 200, asz * 0.75, { tilt: -12, land: A });
  b.push(
    { t: 1230, x: xr, y: hy + asz * 0.12, sx: A * 1.3, sy: A * 0.7 },                                    // si acquatta
    { t: 1270, x: xr + sz * 0.18, y: hy + asz * 0.12, rot: 10, sx: A * 1.3, sy: A * 0.7 },                // scodinzola
    { t: 1310, x: xr - sz * 0.18, y: hy + asz * 0.12, rot: -10, sx: A * 1.3, sy: A * 0.7 },
    { t: 1350, x: xr + sz * 0.18, y: hy + asz * 0.12, rot: 10, sx: A * 1.3, sy: A * 0.7 },
    { t: 1390, x: xr - sz * 0.1, y: hy + asz * 0.1, rot: 0, sx: A * 1.34, sy: A * 0.68, easing: 'cubic-bezier(.7,0,1,.6)' },
  );
  dashAndCrush(s, b, tHit, tCrush, tRel);
  const back = frontA(s, K) - asz * 2.2;
  b.push(
    { t: 1880, x: back, y: mid, sx: A * 1.1, sy: A * 0.9, easing: 'ease-in-out' },
    { t: 1990, x: back, y: mid - asz * 0.15, sx: A * 0.88, sy: A * 1.25, easing: 'ease-in-out' },          // fiero
    { t: 2100, x: back, y: mid - asz * 0.1, sx: A * 1.25, sy: A * 1.25, easing: 'ease-in-out' },          // gonfia il petto
    { t: 2200, x: back, y: mid, sx: A * 1.05, easing: 'ease-in-out' },
    { t: 2300, x: back, y: mid - asz * 0.1, sx: A * 1.3, sy: A * 1.3, easing: 'ease-in-out' },
    { t: 2420, x: back, y: mid, sx: A, easing: 'ease-in-out' },
    { t: 2540, x: back + asz * 0.1, y: mid + asz * 0.08, rot: 25, sx: A * 0.82, sy: A * 1.14 },             // inchino
    { t: 2680, x: back + asz * 0.1, y: mid + asz * 0.08, rot: 25, sx: A * 0.82, sy: A * 1.14, easing: 'ease-in-out' },
    { t: 2760, x: back, y: mid, rot: 0, sx: A },
  );
  const n = 3, step = (hx - back) / n;
  for (let i = 1; i <= n; i++) hop(b, s, back + step * (i - 1), back + step * i, 2760 + i * 190, 190, asz * 0.4, { land: i === n ? 1 : A });
  const D = 2760 + n * 190 + 80;
  b.push({ t: D, x: hx, y: hy, sx: 1 });
  s.body(b, D);
  return D;
}

/* ------------------------------------------------------------------ B. «Hi hi»: il saltellino */
// Spunta con una giravolta e ride sotto i baffi («HI HI»), tremando. Torna indietro con tanti
// saltellini veloci, fa una giravolta per caricarsi e schiaccia il numero. Rimbalza via con una
// capriola all'indietro, fa due passi di balletto e torna a casa saltellando a zig zag.
function sceneGiggle(s) {
  const { hx, hy, sz, asz, A, mid } = s;
  const tHit = 1440, tCrush = 1560, tRel = 1670;
  const b = [
    { t: 0 },
    { t: 90, sx: A * 1.15, sy: A * 0.88, easing: 'ease-in' },
    { t: 180, y: hy - asz * 0.3, rot: 180, sx: A * 0.8, sy: A * 1.22 },                                   // giravolta
    { t: 270, y: hy, rot: 360, sx: A * 1.15, sy: A * 0.88, easing: 'ease-out' },
    { t: 330, rot: 360, sx: A },
  ];
  for (let k = 0; k < 6; k++) {                                                                           // ride sotto i baffi
    b.push({ t: 370 + k * 40, x: hx + (k % 2 ? -1 : 1) * sz * 0.09, rot: 360, sx: A * (k % 2 ? 0.95 : 1.06), sy: A * (k % 2 ? 1.05 : 0.94) });
  }
  b.push({ t: 620, x: hx, rot: 360, sx: A, easing: 'ease-out' });
  s.say(hx, hy - asz * 1.7, 340, 'HI HI', -8, 760);
  const st = asz * 0.45;
  for (let i = 0; i < 5; i++) {                                                                          // saltellini veloci
    hop(b, s, hx - i * st, hx - (i + 1) * st, 730 + i * 100, 100, asz * 0.38, { tilt: i % 2 ? 10 : -10, rot: 360, land: A });
  }
  const xr = hx - 5 * st;
  b.push(
    { t: 1230, x: xr, y: hy - asz * 0.3, rot: 540, sx: A * 0.8, sy: A * 1.22, easing: 'ease-in' },          // giravolta di carica
    { t: 1320, x: xr, y: hy, rot: 720, sx: A * 1.3, sy: A * 0.72 },
    { t: 1360, x: xr - sz * 0.1, y: hy, rot: 720, sx: A * 1.32, sy: A * 0.7, easing: 'cubic-bezier(.7,0,1,.6)' },
  );
  dashAndCrush(s, b, tHit, tCrush, tRel, 720);
  const back = frontA(s, K) - asz * 2.6;
  b.push(
    { t: 1850, x: frontA(s, K) - asz * 1.5, y: mid - asz * 1.7, rot: 540, sx: A * 0.82, sy: A * 1.18, easing: 'ease-in' }, // capriola
    { t: 2000, x: back, y: mid, rot: 360, sx: A * 1.25, sy: A * 0.8, easing: 'ease-out' },
  );
  hop(b, s, back, back - asz * 0.6, 2200, 200, asz * 0.5, { tilt: -18, rot: 360, y: mid, land: A });     // balletto
  hop(b, s, back - asz * 0.6, back, 2400, 200, asz * 0.5, { tilt: 18, rot: 360, y: mid, land: A });
  const n = 3, step = (hx - back) / n;                                                                    // zig zag verso casa
  for (let i = 1; i <= n; i++) hop(b, s, back + step * (i - 1), back + step * i, 2400 + i * 150, 150, asz * (i % 2 ? 0.6 : 0.25), { tilt: i % 2 ? 12 : -12, rot: 360, land: i === n ? 1 : A });
  const D = 2400 + n * 150 + 80;
  b.push({ t: D, x: hx, y: hy, rot: 360, sx: 1 });
  s.body(b, D);
  return D;
}

/* ------------------------------------------------------------------ C. «Ops!»: il finto innocente */
// Si guarda intorno per controllare che nessuno lo veda, poi indietreggia con tre passi lenti e
// alti in punta di piedi. Schianto, ma resta stordito e barcolla. Si accorge del disastro, fa un
// saltino («OPS!»), scappa a casa in punta di piedi e lì alza le spalle.
function sceneOops(s) {
  const { hx, hy, sz, asz, A, mid } = s;
  const tHit = 1730, tCrush = 1850, tRel = 1960;
  const b = [
    { t: 0 },
    { t: 110, sx: A * 1.2, sy: A * 0.85, easing: 'ease-out' },
    { t: 190, sx: A * 0.92, sy: A * 1.08 },
    { t: 250, sx: A, easing: 'ease-in-out' },
    { t: 360, x: hx - sz * 0.15, rot: -22, sx: A * 0.86, sy: A * 1.16 },                                   // guarda a sinistra
    { t: 480, x: hx - sz * 0.15, rot: -22, sx: A * 0.86, sy: A * 1.16, easing: 'ease-in-out' },
    { t: 600, x: hx + sz * 0.15, rot: 22, sx: A * 0.86, sy: A * 1.16 },                                    // guarda a destra
    { t: 720, x: hx + sz * 0.15, rot: 22, sx: A * 0.86, sy: A * 1.16, easing: 'ease-in-out' },
    { t: 800, x: hx, rot: 0, sx: A, easing: 'ease-in-out' },
  ];
  const st = asz * 0.65;
  for (let i = 0; i < 3; i++) {                                                                          // passi lenti in punta di piedi
    const x0 = hx - i * st, x1 = hx - (i + 1) * st, t0 = 800 + i * 250;
    b.push(
      { t: t0 + 110, x: (x0 + x1) / 2, y: hy - asz * 0.45, sx: A * 0.84, sy: A * 1.22, easing: 'ease-in-out' },
      { t: t0 + 210, x: x1, y: hy, sx: A * 1.04, sy: A * 0.96 },
      { t: t0 + 250, x: x1, y: hy, sx: A, easing: 'ease-in-out' },
    );
  }
  const xr = hx - 3 * st;
  b.push({ t: 1620, x: xr - sz * 0.1, y: hy, sx: A * 1.3, sy: A * 0.72, easing: 'cubic-bezier(.7,0,1,.6)' });
  dashAndCrush(s, b, tHit, tCrush, tRel);
  const base = frontA(s, K) - asz * 0.9;
  b.push({ t: 2080, x: base, y: mid, sx: A * 1.1, sy: A * 0.9, easing: 'ease-out' });
  for (let k = 0; k < 6; k++) {                                                                          // stordito, barcolla
    const a = (k * Math.PI) / 2;
    b.push({ t: 2150 + k * 70, x: base + Math.cos(a) * asz * 0.15, y: mid - Math.abs(Math.sin(a)) * asz * 0.1, rot: k % 2 ? 14 : -14, sx: A * 0.9, sy: A * 1.1, easing: 'ease-in-out' });
  }
  b.push(
    { t: 2580, x: base, y: mid, rot: 0, sx: A, easing: 'ease-in' },
    { t: 2650, x: base, y: mid - asz * 0.4, sx: A * 0.85, sy: A * 1.22, easing: 'ease-in' },                // saltino: «OPS!»
    { t: 2730, x: base, y: mid, sx: A * 1.08, sy: A * 0.92 },
    { t: 2820, x: base, y: mid, sx: A, easing: 'ease-out' },
  );
  s.say(base, mid - asz * 1.6, 2610, 'OPS!', 0, 700);
  const n = 5, step = (hx - base) / n;                                                                    // scappa in punta di piedi
  for (let i = 1; i <= n; i++) hop(b, s, base + step * (i - 1), base + step * i, 2820 + i * 80, 80, asz * 0.15, { land: i === n ? 1 : A });
  b.push(
    { t: 3300, x: hx, y: hy - sz * 0.12, sx: 0.9, sy: 1.15, easing: 'ease-out' },                         // alza le spalle
    { t: 3370, x: hx, y: hy, sx: 1.05, sy: 0.95 },
    { t: 3430, x: hx, y: hy, sx: 1 },
  );
  s.body(b, 3430);
  return 3430;
}

const SCENES = [sceneCat, sceneGiggle, sceneOops];
