// Schermata iniziale: il logo e il nome dell'app. Il pallino al centro del logo è Giallo in persona.
// Quando il primo dipinto è pronto il nome svanisce, la cornice del logo diventa la cornice del
// dipinto (stesso posto, stessa misura) e Giallo, che sta al centro, lo apre da lì.

import { sizeFrame } from './frame.js';

const MIN_MS = 1500;         // quanto resta almeno il logo
const MAX_IMAGE_MS = 2500;   // quanto si aspetta il primo dipinto prima di partire comunque

const wait = (ms) => new Promise((r) => setTimeout(r, ms));

export function createIntro(pallino, reducedMotion) {
  const root = document.getElementById('intro');
  const frame = root.querySelector('.intro-frame');
  const dot = root.querySelector('.intro-dot');
  let over = false;
  let finished;
  const done = new Promise((r) => { finished = r; });
  const tapped = new Promise((r) => root.addEventListener('pointerdown', r, { once: true }));

  // da qui il pallino disegnato nella pagina è Giallo, nello stesso punto e della stessa grandezza
  pallino.sit(dot, dot.offsetWidth);
  dot.style.visibility = 'hidden';

  function end() {
    if (over) return;
    over = true;
    root.remove();
    finished();
  }

  return {
    done,
    isOver: () => over,
    /** Il logo resta almeno un momento (un tocco lo salta). */
    hold: () => Promise.race([wait(Math.max(0, MIN_MS - performance.now())), tapped]),

    /** Si apre su una schermata che non è il quiz: il logo svanisce e basta. */
    async fade() {
      if (over) return;
      root.classList.add('leaving');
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
      root.classList.add('leaving');
      const box = (r, pad) => ({ left: `${r.left}px`, top: `${r.top}px`, width: `${r.width}px`, height: `${r.height}px`, padding: pad });
      const pad = getComputedStyle(target).paddingLeft;
      frame.querySelector('.frame-line').animate([{ opacity: 1 }, { opacity: 0, offset: 0.4 }, { opacity: 0 }], { duration: 620, fill: 'forwards' });
      const move = frame.animate([box(a, getComputedStyle(frame).paddingLeft), box(b, pad)], { duration: 620, easing: 'cubic-bezier(.5,0,.2,1)', fill: 'forwards' });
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
