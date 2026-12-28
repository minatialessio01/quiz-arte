// Le cifre a pallini tondi dell'app (griglia 5×7): un solo disegno per lo streak (js/dotnum.js),
// la barra in alto, Modalità e Collezione.
//
// A pallini vanno i numeri che misurano come stai andando: streak, record, quadri indovinati,
// percentuali. I numeri che stanno dentro una frase («45 artisti», l'anno di un quadro, la
// versione) restano nel carattere del testo.
// I segni / e % non sono a pallini: tratti sottili e lisci, alti come le cifre (Alessio, 28/12).

export const GLYPHS = {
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
  '-': ['.....', '.....', '.....', '#####', '.....', '.....', '.....'],
};
export const COLS = 5;
export const ROWS = 7;

const NS = 'http://www.w3.org/2000/svg';
// I segni lisci: larghezza e tracciato, sulla stessa griglia delle cifre (altezza 0–6).
const SIGNS = {
  '/': { w: 3, d: 'M0 6.4L3 -.4' },
  '%': { w: 5, d: 'M.6 6.4L4.4 -.4M0 1.1a1.1 1.1 0 1 0 2.2 0a1.1 1.1 0 1 0 -2.2 0M2.8 4.9a1.1 1.1 0 1 0 2.2 0a1.1 1.1 0 1 0 -2.2 0' },
};
const SIGN_STROKE = 0.5;
const DOT = 0.8;             // diametro di un pallino rispetto alla distanza tra i centri, come nello streak

/**
 * Il testo (cifre a pallini, / e % lisci) come disegno, del colore del testo intorno.
 * dot: diametro (più grande nei numeri piccoli, per leggerli meglio).
 * pitch: distanza in px tra i centri dei pallini; con fixed non segue la dimensione del testo.
 */
export function dotText(text, { pitch = 1.5, fixed = false, dot = DOT } = {}) {
  let x = 0;
  let d = '';
  let signs = '';
  for (const ch of String(text)) {
    if (SIGNS[ch]) {
      const [gx, sign] = [x, SIGNS[ch]];
      // i tracciati partono dall'origine: si spostano solo le coordinate assolute (M e L)
      signs += sign.d.replace(/([ML])(-?[\d.]+)/g, (_, c, n) => `${c}${gx + Number(n)}`);
      x += sign.w + 1.6;
    } else if (GLYPHS[ch]) {
      const gx = x;
      GLYPHS[ch].forEach((row, r) => {
        for (let c = 0; c < COLS; c++) if (row[c] === '#') d += `M${gx + c} ${r}h.01`;
      });
      x += COLS + 1;
    }
  }
  const last = String(text).slice(-1);
  const w = x - (SIGNS[last] ? 1.6 : 2) + dot;
  const h = ROWS - 1 + dot;
  const svg = document.createElementNS(NS, 'svg');
  svg.setAttribute('class', 'dots');
  svg.setAttribute('viewBox', `${-dot / 2} ${-dot / 2} ${w} ${h}`);
  svg.setAttribute('aria-hidden', 'true');
  const size = (n) => (fixed ? `${n * pitch}px` : `calc(${n * pitch}px * var(--fs))`);
  svg.style.width = size(w);
  svg.style.height = size(h);
  const add = (path, width) => {
    if (!path) return;
    const p = document.createElementNS(NS, 'path');
    p.setAttribute('d', path);
    p.setAttribute('stroke-width', String(width));
    svg.appendChild(p);
  };
  add(d, dot);
  add(signs, SIGN_STROKE);
  return svg;
}
