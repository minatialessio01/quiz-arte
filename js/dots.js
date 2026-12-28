// Le cifre a pallini tondi dell'app (griglia 5×7): un solo disegno per lo streak (js/dotnum.js),
// la barra in alto, Modalità e Progressi.
//
// A pallini vanno i numeri che misurano come stai andando: streak, record, quadri indovinati,
// percentuali. I numeri che stanno dentro una frase («45 artisti», l'anno di un quadro, la
// versione) restano nel carattere del testo.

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
  '/': ['....#', '....#', '...#.', '..#..', '.#...', '#....', '#....'],
  '%': ['##..#', '##..#', '...#.', '..#..', '.#...', '#..##', '#..##'],
  '-': ['.....', '.....', '.....', '#####', '.....', '.....', '.....'],
};
export const COLS = 5;
export const ROWS = 7;

const NS = 'http://www.w3.org/2000/svg';
const DOT = 0.8;             // diametro di un pallino rispetto alla distanza tra i centri, come nello streak

/**
 * Il testo (cifre, / % -) come disegno a pallini, del colore del testo intorno.
 * dot: diametro (più grande nei numeri piccoli, per leggerli meglio).
 * pitch: distanza in px tra i centri dei pallini; con fixed non segue la dimensione del testo.
 */
export function dotText(text, { pitch = 1.5, fixed = false, dot = DOT } = {}) {
  const chars = String(text).split('').filter((ch) => GLYPHS[ch]);
  let d = '';
  chars.forEach((ch, i) => GLYPHS[ch].forEach((row, r) => {
    for (let c = 0; c < COLS; c++) if (row[c] === '#') d += `M${i * (COLS + 1) + c} ${r}h.01`;
  }));
  const w = chars.length * (COLS + 1) - 2 + dot;
  const h = ROWS - 1 + dot;
  const svg = document.createElementNS(NS, 'svg');
  svg.setAttribute('class', 'dots');
  svg.setAttribute('viewBox', `${-dot / 2} ${-dot / 2} ${w} ${h}`);
  svg.setAttribute('aria-hidden', 'true');
  const size = (n) => (fixed ? `${n * pitch}px` : `calc(${n * pitch}px * var(--fs))`);
  svg.style.width = size(w);
  svg.style.height = size(h);
  const path = document.createElementNS(NS, 'path');
  path.setAttribute('d', d);
  path.setAttribute('stroke-width', String(dot));
  svg.appendChild(path);
  return svg;
}
