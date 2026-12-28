// Schermata iniziale: il logo e il nome dell'app. Il pallino al centro del logo è Giallo in persona.
//
// Android, prima di aprire la pagina, mostra per conto suo l'icona al centro dello schermo su fondo
// scuro (maskable-512.png: la cornice è alta 138 px). Il nostro primo fotogramma è identico, poi il
// logo cresce da lì (css/style.css, intro-grow): così sembra una sola apertura e non due.
// Quando il primo dipinto è pronto il nome svanisce, la cornice del logo diventa la cornice del
// dipinto (stesso posto, stessa misura) e Giallo, che sta al centro, lo apre da lì.

import { sizeFrame } from './frame.js';

const STAY_MS = 750;         // quanto resta il logo dopo essere cresciuto
const MAX_IMAGE_MS = 2500;   // quanto si aspetta il primo dipinto prima di partire comunque

const wait = (ms) => new Promise((r) => setTimeout(r, ms));

export function createIntro(pallino, reducedMotion, onLeave) {
  const root = document.getElementById('intro');
  const frame = root.querySelector('.intro-frame');
  const dot = root.querySelector('.intro-dot');
  let over = false;
  let finished;
  const done = new Promise((r) => { finished = r; });
  const tapped = new Promise((r) => root.addEventListener('pointerdown', r, { once: true }));

  // Finché il logo cresce il pallino è quello disegnato nella pagina; poi è Giallo, nello stesso
  // punto e della stessa grandezza.
  pallino.sit(dot, dot.offsetWidth);
  pallino.hide(true);
  const grown = Promise.race([Promise.all(frame.getAnimations().map((a) => a.finished.catch(() => {}))), wait(1600)]).then(() => {
    pallino.sync();
    pallino.hide(false);
    dot.style.visibility = 'hidden';
  });
  const leave = () => { root.classList.add('leaving'); onLeave(); };

  function end() {
    if (over) return;
    over = true;
    root.remove();
    finished();
  }

  return {
    done,
    isOver: () => over,
    /** Il logo finisce di crescere e resta un momento (un tocco salta l'attesa). */
    hold: () => grown.then(() => Promise.race([wait(STAY_MS), tapped])),

    /** Si apre su una schermata che non è il quiz: il logo svanisce e basta. */
    async fade() {
      if (over) return;
      await grown;
      leave();
      frame.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 300, fill: 'forwards' });
      await wait(480);
      end();
    },

    /** Il logo diventa la cornice del primo dipinto. `target` è già al suo posto, ancora invisibile. */
    async handoff(target) {
      const img = target.querySelector('img');
      if (img && !img.complete) {
        await Promise.race([new Promise((r) => { img.addEventListener('load', r, { once: true }); img.addEventListener('error', r, { once: true }); }), wait(MAX_IMAGE_MS)]);
      }
      if (over) return;
      if (reducedMotion.matches) {
        target.classList.add('shown');
        pallino.goHome();
        await this.fade();
        return;
      }
      const a = frame.getBoundingClientRect();
      const b = target.getBoundingClientRect();
      leave();
      const box = (r, pad, backgroundColor) => ({ backgroundColor, left: `${r.left}px`, top: `${r.top}px`, width: `${r.width}px`, height: `${r.height}px`, padding: pad });
      const pad = getComputedStyle(target).paddingLeft;
      frame.querySelector('.frame-line').animate([{ opacity: 1 }, { opacity: 0, offset: 0.4 }, { opacity: 0 }], { duration: 620, fill: 'forwards' });
      const move = frame.animate([box(a, getComputedStyle(frame).paddingLeft, getComputedStyle(frame).backgroundColor), box(b, pad, getComputedStyle(target).backgroundColor)], { duration: 620, easing: 'cubic-bezier(.5,0,.2,1)', fill: 'forwards' });
      pallino.follow(move.finished);
      await move.finished.catch(() => {});
      // la cornice vuota passa dietro al dipinto, nella pagina vera
      const ghost = document.createElement('div');
      ghost.className = 'frame shown intro-ghost';
      ghost.innerHTML = '<div class="frame-line"></div><div class="frame-window"></div>';
      sizeFrame(ghost, { width: target.offsetWidth, height: target.offsetHeight }, target.offsetTop);
      target.before(ghost);
      pallino.unveil(target, { kind: 'iride', onEnd: () => ghost.remove() });
      target.classList.add('shown');
      end();
    },
  };
}
