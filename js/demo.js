// «Prova»: tre quadri finti per vedere subito cosa succede a fine giro, premi compresi.
// Si risponde sempre «Sì» (le altre tre dicono «No»). Non tocca nulla: né streak, né record, né collezione.

import { shuffle } from './distractors.js';
import { STYLES } from './emblems.js';

const person = (id, name, recognize = '') => ({ id, name, surname: name, recognize });
export const DEMO_YES = person('prova-si', 'Sì', 'È sempre la risposta giusta. Sbagliane una per vedere il giro completo, indovinale tutte per il giro perfetto.');
const DEMO_NO = [1, 2, 3].map((n) => person(`prova-no-${n}`, 'No'));
export const demoOptions = () => shuffle([DEMO_YES, ...DEMO_NO]);

export const DEMO_SIZE = 3;

/**
 * Una sessione di prova con tre dipinti presi a caso da quelli che si possono mostrare.
 * prev: la sessione appena finita. Il suo quadro va avanti (disegno, poi colori); una volta completo
 * si ricomincia da una cornice vuota, con il disegno di un altro stile.
 */
export function demoSession(works, mode, prev = null) {
  const own = works.filter((w) => !/^http/.test(w.image.src));
  if (own.length < DEMO_SIZE) return null;
  const keep = prev && !prev.won.first;
  return {
    kind: 'demo',
    mode,
    style: keep ? prev.style : STYLES[(prev ? STYLES.indexOf(prev.style) + 1 : Math.floor(Math.random() * STYLES.length)) % STYLES.length],
    won: keep ? prev.won : {},
    works: shuffle(own.slice()).slice(0, DEMO_SIZE).map((w, i) => ({
      id: `prova-${i + 1}`, demo: true, artist: DEMO_YES.id, title: `Quadro di prova ${i + 1} di ${DEMO_SIZE}`, image: w.image,
    })),
  };
}
