// Numero a pallini (griglia 5×7, nello stile di Doto). Quando il valore cambia, i pallini
// non si ridisegnano: quelli comuni restano fermi, gli altri scivolano verso la nuova forma,
// quelli in più si spengono e quelli che mancano nascono vicino al pallino più vicino.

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

const PITCH = 3;          // distanza tra i centri dei pallini (px)
const COLS = 5;
const ROWS = 7;
const GAP = 3;            // spazio tra due cifre (px)
const DIGIT_W = COLS * PITCH;
const MOVE_MS = 520;

/** Posizioni dei pallini accesi, misurate dal bordo destro (così le unità restano ferme). */
function dotsFor(n) {
  const digits = String(Math.max(0, Math.floor(n))).split('').reverse();
  const out = [];
  digits.forEach((d, i) => {
    const right = i * (DIGIT_W + GAP);
    GLYPHS[d].forEach((row, r) => {
      for (let c = 0; c < COLS; c++) {
        if (row[c] === '#') out.push({ x: right + (COLS - 1 - c) * PITCH, y: r * PITCH });
      }
    });
  });
  return { dots: out, width: digits.length * DIGIT_W + (digits.length - 1) * GAP };
}

const key = (p) => `${p.x},${p.y}`;
const dist2 = (a, b) => (a.x - b.x) ** 2 + (a.y - b.y) ** 2;

export function createDotNumber(container, { reducedMotion } = {}) {
  container.classList.add('dotnum');
  container.style.height = `${(ROWS - 1) * PITCH + 3}px`;
  let live = [];   // { el, x, y }
  let value = null;

  function place(el, p) {
    el.style.transform = `translate(${-p.x}px, ${p.y}px)`;
  }

  function spawn(p) {
    const el = document.createElement('i');
    place(el, p);
    container.appendChild(el);
    return el;
  }

  function set(n, { animate = true } = {}) {
    if (n === value) return;
    value = n;
    const { dots: target, width } = dotsFor(n);
    container.style.width = `${width}px`;
    container.setAttribute('aria-label', String(n));

    const instant = !animate || (reducedMotion && reducedMotion.matches) || live.length === 0;
    if (instant) {
      live.forEach((d) => d.el.remove());
      live = target.map((p) => ({ el: spawn(p), ...p }));
      return;
    }

    // 1. I pallini già nella posizione giusta restano.
    const targetKeys = new Set(target.map(key));
    const liveKeys = new Set(live.map(key));
    const stay = live.filter((d) => targetKeys.has(key(d)));
    let free = live.filter((d) => !targetKeys.has(key(d)));
    let open = target.filter((p) => !liveKeys.has(key(p)));

    // 2. Gli altri si accoppiano con le posizioni libere più vicine.
    const pairs = [];
    for (const d of free) for (const p of open) pairs.push({ d, p, k: dist2(d, p) });
    pairs.sort((a, b) => a.k - b.k);
    const usedD = new Set();
    const usedP = new Set();
    const moves = [];
    for (const { d, p } of pairs) {
      if (usedD.has(d) || usedP.has(p)) continue;
      usedD.add(d); usedP.add(p);
      moves.push({ d, p });
    }
    free = free.filter((d) => !usedD.has(d));
    open = open.filter((p) => !usedP.has(p));

    const next = [...stay];
    moves.forEach(({ d, p }) => {
      d.el.style.transitionDelay = `${Math.round(Math.random() * 90)}ms`;
      place(d.el, p);
      d.x = p.x; d.y = p.y;
      next.push(d);
    });

    // 3. Pallini in più: si spengono dove sono.
    free.forEach((d) => {
      d.el.style.transitionDelay = `${Math.round(Math.random() * 60)}ms`;
      d.el.classList.add('out');
      setTimeout(() => d.el.remove(), MOVE_MS + 120);
    });

    // 4. Pallini che mancano: nascono sul pallino più vicino e scivolano al loro posto.
    const sources = live.length ? live : [{ x: 0, y: 0 }];
    open.forEach((p) => {
      let src = sources[0];
      for (const s of sources) if (dist2(s, p) < dist2(src, p)) src = s;
      const el = spawn(src);
      el.classList.add('out');
      void el.offsetWidth;
      el.style.transitionDelay = `${60 + Math.round(Math.random() * 90)}ms`;
      el.classList.remove('out');
      place(el, p);
      next.push({ el, x: p.x, y: p.y });
    });

    live = next;
  }

  return { set };
}
