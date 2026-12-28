// La festa per un quadro conquistato. Il riquadro si apre da solo a fine giro; Giallo arriva sulla cornice e:
//  - il disegno lo dipinge lui, a pennellate, passando su tutta la tela;
//  - i colori esplodono da dove si tuffa;
//  - se si vincono insieme, una cosa dopo l'altra.
// I coriandoli partono da lui e hanno i colori di quello che si è vinto. Un tocco salta alla fine.

import { ask } from './dialog.js';
import { partyPicture } from './emblems.js';
import { confetti } from './confetti.js';

const RS = 1.7;            // Giallo in scena è più grande che accanto al numero
const easeInOut = (u) => (u < 0.5 ? 2 * u * u : 1 - ((-2 * u + 2) ** 2) / 2);
const easeOut = (u) => 1 - (1 - u) ** 3;

/**
 * from → to: a che punto era il quadro e a che punto arriva (0 cornice, 1 disegno, 2 colori).
 * Si risolve come ask(): true, false o null. seen: già festeggiato, si mostra soltanto.
 */
export async function party({ id, mode, from, to, eyebrow, title, text, yes, no, pallino, seen = false }) {
  const pic = partyPicture(id, mode, from, to);
  const art = document.createElement('div');
  art.className = 'party-art';
  const top = document.createElement('p');
  top.className = 'label party-eyebrow';
  top.textContent = eyebrow;
  art.append(top, pic.svg);

  // I punti del quadro sullo schermo. A riquadro chiuso resta l'ultimo: da lì Giallo riparte.
  let last = { x: window.innerWidth / 2, y: 0 };
  const at = (u, v, dy = 0) => {
    const r = pic.svg.getBoundingClientRect();
    if (r.width) { const k = r.width / 90; last = { x: r.left + (u + 15) * k, y: r.top + (v + 16) * k + dy }; }
    return last;
  };
  const spot = (u, v, dy) => ({ el: document.documentElement, pt: () => at(u, v, dy) });
  const perch = spot(30, mode === 'written' ? -14 : -9, -4.5 * RS);     // seduto in cima alla cornice (in quella d'oro, sulla foglia)
  const thump = () => pic.svg.animate(
    [{ transform: 'none' }, { transform: 'translateY(4px)' }, { transform: 'translateY(-2px)' }, { transform: 'none' }],
    { duration: 320, easing: 'ease-out' },
  );
  const throwBits = (colors, count, power) => confetti(pallino.layer, { ...pallino.where(), colors, count, power });

  const show = (dialog) => {
    let over = false;
    const end = () => {
      if (over) return;
      over = true;
      pic.finish();
      dialog.classList.add('is-done');
    };
    if (seen || !pallino.lively()) {
      end();
      if (!seen) return;
      pallino.raise(true);
      pallino.perch(perch.el, { pt: perch.pt, rs: RS });
      return;
    }
    // finché la festa non è finita un tocco non preme nulla: la salta
    dialog.addEventListener('click', (e) => {
      if (over) return;
      e.stopImmediatePropagation();
      e.preventDefault();
      end();
      pallino.perch(perch.el, { pt: perch.pt, rs: RS });
    }, true);
    pallino.raise(true);
    pallino.perform(async (g) => {
      await g.to(perch, { rs: RS, hops: 2, dur: 360, h: 46 });
      thump();
      await g.sleep(140);
      if (from < 1) {
        const start = pic.brush(0);
        await g.to(spot(start.x, start.y), { rs: RS, hops: 1, dur: 280, h: 18 });
        await g.glide(2100, (u) => { const p = pic.brush(easeInOut(u)); return at(p.x, p.y); }, (u) => pic.paint(easeInOut(u)));
        await g.to(perch, { rs: RS, hops: 1, dur: 460, h: 60 });
        thump();
        throwBits(pic.colors.drawing, to > 1 ? 26 : 90, to > 1 ? 0.55 : 0.95);
        if (to < 2) pallino.say('TADÀ!', { dur: 1300 });
        await g.hops(2, 9, 210);
        if (to > 1) await g.sleep(260);
      }
      if (to > 1) {
        await g.body([                                     // prende la rincorsa…
          { t: 0 }, { t: 220, sx: 1.4, sy: 0.6, easing: 'ease-out' }, { t: 300, sx: 1.4, sy: 0.6 },
        ], 300);
        await g.to(spot(30, 36), { rs: RS, hops: 1, dur: 560, h: 96, land: 0.45 });   // …e si tuffa nel quadro
        throwBits(pic.colors.full, 80, 0.8);
        await g.glide(620, () => at(30, 36), (u) => pic.splash(easeOut(u)));
        await g.to(perch, { rs: RS, hops: 1, dur: 480, h: 70 });
        thump();
        throwBits(pic.colors.full, 110, 1.1);
        pallino.say('EVVIVA!', { dur: 1400 });
        await g.hops(3, 12, 220);
      }
      await g.to(perch, { rs: RS, stay: true });
    }).then((ok) => {
      end();
      // interrotto (telefono bloccato, altra app): Giallo torna comunque a sedersi sul quadro
      if (!ok && dialog.open && !pallino.perchedOn()) pallino.perch(perch.el, { pt: perch.pt, rs: RS });
    });
  };

  const answer = await ask({ title, text, yes, no, art, cls: 'party', onOpen: show });
  pallino.raise(false);
  if (answer === null) pallino.goHome();     // altrimenti lo richiama il quadro nuovo, o il cambio di sezione
  return answer;
}
