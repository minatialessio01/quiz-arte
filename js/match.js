// Confronto tollerante per la modalità scritta: basta il cognome, piccole sviste accettate.
//
// - Normalizzazione: minuscolo, senza accenti né punteggiatura, senza particelle (da, de, van…).
// - Si confronta il testo intero e la sua ultima parola con cognome, nome completo e varianti.
// - Distanza di Damerau-Levenshtein ammessa: 0 fino a 4 lettere, 1 da 5 a 6, 2 da 7 in su.
// - Se il testo è più vicino (o ugualmente vicino, con una svista) a un altro artista, è sbagliato.

const PARTICLES = new Set([
  'da', 'de', 'di', 'del', 'della', 'dei', 'degli', 'van', 'von', 'der', 'den', 'ter',
  'le', 'la', 'il', 'lo', 'el', 'y', 'du', 'des',
]);

// Cognomi celebri che non sono (ancora) nel catalogo: servono solo a non accettare per sbaglio
// un nome simile ma di un altro pittore («Manet» per Monet).
const GUARD = [
  'manet', 'monet', 'gauguin', 'goya', 'klee', 'klimt', 'dali', 'degas', 'david', 'ingres', 'mantegna',
  'masaccio', 'giotto', 'bellini', 'tintoretto', 'veronese', 'giorgione', 'correggio', 'perugino',
  'canaletto', 'tiepolo', 'vermeer', 'rembrandt', 'hals', 'bosch', 'bruegel', 'durer', 'holbein',
  'cranach', 'cezanne', 'seurat', 'signac', 'sisley', 'morisot', 'cassatt', 'matisse', 'picasso',
  'braque', 'modigliani', 'munch', 'schiele', 'kandinsky', 'mondrian', 'turner', 'constable',
  'friedrich', 'delacroix', 'gericault', 'courbet', 'millet', 'corot', 'fattori', 'boldini', 'hayez',
  'michelangelo', 'pontormo', 'bronzino', 'parmigianino', 'carracci', 'reni', 'guercino', 'zurbaran',
  'murillo', 'ribera', 'poussin', 'lorrain', 'watteau', 'boucher', 'fragonard', 'chardin', 'hogarth',
  'gainsborough', 'reynolds', 'whistler', 'sargent', 'redon', 'moreau', 'bocklin', 'lautrec',
  'van gogh', 'van eyck', 'caravaggio', 'raffaello', 'leonardo', 'botticelli', 'tiziano', 'rubens',
  'velazquez', 'gentileschi', 'renoir', 'pissarro', 'caillebotte', 'bazille', 'lippi', 'uccello',
];

export function tokens(text) {
  return String(text)
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/ß/g, 'ss')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
    .split(' ')
    .filter(Boolean);
}

/** Chiave di confronto: parole senza particelle, unite. */
export function keyOf(text) {
  const t = tokens(text);
  const core = t.filter((x) => !PARTICLES.has(x));
  return (core.length > 0 ? core : t).join('');
}

/** Distanza di Damerau-Levenshtein (variante "optimal string alignment"). */
export function distance(a, b) {
  const m = a.length;
  const n = b.length;
  if (m === 0) return n;
  if (n === 0) return m;
  const d = [];
  for (let i = 0; i <= m; i++) { d[i] = [i]; }
  for (let j = 0; j <= n; j++) { d[0][j] = j; }
  for (let i = 1; i <= m; i++) {
    for (let j = 1; j <= n; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + cost);
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) {
        d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1);
      }
    }
  }
  return d[m][n];
}

export function threshold(len) {
  if (len <= 4) return 0;
  if (len <= 6) return 1;
  return 2;
}

function artistForms(artist) {
  const forms = new Set([keyOf(artist.surname), keyOf(artist.name), ...(artist.aliases || []).map(keyOf)]);
  forms.delete('');
  return [...forms];
}

function typedForms(text) {
  const t = tokens(text);
  const core = t.filter((x) => !PARTICLES.has(x));
  const forms = new Set([keyOf(text)]);
  if (core.length > 0) forms.add(core[core.length - 1]);
  forms.delete('');
  return [...forms];
}

/** Distanza migliore entro la soglia ammessa; Infinity se nessuna forma è abbastanza vicina. */
function bestDistance(typed, forms) {
  let best = Infinity;
  for (const f of forms) {
    const limit = threshold(f.length);
    for (const t of typed) {
      if (Math.abs(t.length - f.length) > limit) continue;
      const dd = distance(t, f);
      if (dd <= limit && dd < best) best = dd;
    }
  }
  return best;
}

/**
 * Giudica la risposta scritta.
 * @returns {{ ok: boolean, matched: object|null }} matched = altro artista del catalogo riconosciuto nel testo
 */
export function judge(text, artist, catalog) {
  const typed = typedForms(text);
  if (typed.length === 0) return { ok: false, exact: false, matched: null };

  const rightForms = artistForms(artist);
  const dRight = bestDistance(typed, rightForms);

  let dOther = Infinity;
  let matched = null;
  for (const other of catalog.artists) {
    if (other.id === artist.id) continue;
    const d = bestDistance(typed, artistForms(other));
    if (d < dOther) { dOther = d; matched = other; }
  }

  let dGuard = Infinity;
  for (const g of GUARD) {
    const gk = keyOf(g);
    if (rightForms.includes(gk)) continue;
    const d = bestDistance(typed, [gk]);
    if (d < dGuard) dGuard = d;
  }

  const dMin = Math.min(dOther, dGuard);
  const beaten = dMin < dRight || (dMin === dRight && dRight > 0);
  const ok = dRight !== Infinity && !beaten;
  return { ok, exact: ok && dRight === 0, matched: !ok && dOther !== Infinity && dOther <= dGuard ? matched : null };
}
