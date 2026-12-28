// Vista a tutto schermo del dipinto: zoom a due dita, doppio tocco, trascinamento.
// Il quadro cresce dal suo posto nel quiz e alla chiusura ci rientra.
// Un tocco singolo, la X o il gesto «indietro» chiudono.
// Giallo scende dal suo posto e si spalma attorno alla cornice, come un filo giallo (pallino.spread).

import { setSource } from './frame.js';

const MAX_SCALE = 5;
const DOUBLE_TAP_SCALE = 2.5;
const TAP_SLOP = 10;        // px di movimento ammessi per un tocco
const DOUBLE_TAP_MS = 280;
const SHIELD_MS = 450;        // dopo la chiusura lo schermo ignora ancora i tocchi, per non rispondere per sbaglio
const FRAME_PAD = 12;      // passe-partout della cornice (px)

const ICON_CLOSE = '<svg viewBox="0 0 16 16" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.2" stroke-linecap="square"><path d="M3.5 3.5l9 9M12.5 3.5l-9 9"/></svg>';

export function createViewer({ pallino } = {}) {
  const root = document.createElement('div');
  root.className = 'viewer';
  root.hidden = true;
  root.setAttribute('role', 'dialog');
  root.setAttribute('aria-label', 'Dipinto a tutto schermo');
  root.innerHTML = `<div class="viewer-frame"><div class="frame-line"></div><img class="viewer-img" alt="" draggable="false"><svg class="viewer-gold" aria-hidden="true"><path pathLength="1"/><path pathLength="1"/></svg></div><button class="viewer-close" type="button" aria-label="Chiudi">${ICON_CLOSE}</button>`;
  document.body.appendChild(root);

  const img = root.querySelector('.viewer-img');
  const frame = root.querySelector('.viewer-frame');
  const gold = [...root.querySelectorAll('.viewer-gold path')];
  const closeBtn = root.querySelector('.viewer-close');

  let gather = null;         // richiama Giallo dalla cornice
  let open = false;
  let pushed = false;
  let base = { x: 0, y: 0, w: 0, h: 0 };  // rettangolo della cornice intera (scala 1)
  let s = 1, tx = 0, ty = 0;               // trasformazione corrente
  const pointers = new Map();
  let gesture = null;
  let tapTimer = 0;
  let lastTap = 0;

  // ------------------------------------------------------------ geometria

  function fitBase() {
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const ratio = (img.naturalWidth || 1) / (img.naturalHeight || 1);
    const margin = 16;
    // Il dipinto resta nella sua cornice: passe-partout avorio e filo, come nel quiz.
    let iw = vw - 2 * (margin + FRAME_PAD);
    let ih = iw / ratio;
    const maxIh = vh - 2 * (margin + FRAME_PAD);
    if (ih > maxIh) { ih = maxIh; iw = ih * ratio; }
    const w = iw + 2 * FRAME_PAD;
    const h = ih + 2 * FRAME_PAD;
    base = { x: (vw - w) / 2, y: (vh - h) / 2, w, h };
    frame.style.left = `${base.x}px`;
    frame.style.top = `${base.y}px`;
    frame.style.width = `${w}px`;
    frame.style.height = `${h}px`;
    // le due metà del filo giallo, appena fuori dalla cornice: dal centro in alto a quello in basso
    const o = 1.5;
    gold[0].setAttribute('d', `M${w / 2} ${-o}H${w + o}V${h + o}H${w / 2 - o}`);
    gold[1].setAttribute('d', `M${w / 2} ${-o}H${-o}V${h + o}H${w / 2 + o}`);
  }

  /** Tiene l'immagine dentro lo schermo: centrata se più piccola, senza bordi vuoti se più grande. */
  function clamp() {
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const w = base.w * s;
    const h = base.h * s;
    if (w <= vw) tx = (vw - w) / 2 - base.x;
    else tx = Math.min(-base.x, Math.max(vw - base.x - w, tx));
    if (h <= vh) ty = (vh - h) / 2 - base.y;
    else ty = Math.min(-base.y, Math.max(vh - base.y - h, ty));
  }

  function apply(animate) {
    frame.classList.toggle('is-animating', Boolean(animate));
    frame.style.transform = `translate(${tx}px, ${ty}px) scale(${s})`;
  }

  function zoomAt(newScale, cx, cy, animate) {
    newScale = Math.min(MAX_SCALE, Math.max(1, newScale));
    // Il punto sotto le dita resta fermo.
    const px = (cx - base.x - tx) / s;
    const py = (cy - base.y - ty) / s;
    s = newScale;
    tx = cx - base.x - px * s;
    ty = cy - base.y - py * s;
    clamp();
    apply(animate);
  }

  function reset(animate) {
    s = 1; tx = 0; ty = 0;
    apply(animate);
  }

  // ------------------------------------------------------------ gesti

  const center = () => {
    const ps = [...pointers.values()];
    return { x: (ps[0].x + ps[1].x) / 2, y: (ps[0].y + ps[1].y) / 2 };
  };
  const spread = () => {
    const ps = [...pointers.values()];
    return Math.hypot(ps[0].x - ps[1].x, ps[0].y - ps[1].y);
  };

  function onDown(e) {
    if (!open) return;         // si sta chiudendo: il tocco si ferma qui
    if (e.target === closeBtn || closeBtn.contains(e.target)) return;
    try { root.setPointerCapture(e.pointerId); } catch (err) { /* puntatore non catturabile: si continua */ }
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pointers.size === 1) {
      gesture = { type: 'pan', startX: e.clientX, startY: e.clientY, tx0: tx, ty0: ty, moved: false, t0: performance.now() };
    } else if (pointers.size === 2) {
      const c = center();
      gesture = { type: 'pinch', d0: spread(), s0: s, c0: c, tx0: tx, ty0: ty, moved: true };
    }
  }

  function onMove(e) {
    if (!pointers.has(e.pointerId) || !gesture) return;
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (gesture.type === 'pinch' && pointers.size >= 2) {
      const c = center();
      const newScale = Math.min(MAX_SCALE, Math.max(0.8, gesture.s0 * (spread() / gesture.d0)));
      const px = (gesture.c0.x - base.x - gesture.tx0) / gesture.s0;
      const py = (gesture.c0.y - base.y - gesture.ty0) / gesture.s0;
      s = newScale;
      tx = c.x - base.x - px * s;
      ty = c.y - base.y - py * s;
      apply(false);
    } else if (gesture.type === 'pan') {
      const dx = e.clientX - gesture.startX;
      const dy = e.clientY - gesture.startY;
      if (Math.hypot(dx, dy) > TAP_SLOP) gesture.moved = true;
      if (s > 1) {
        tx = gesture.tx0 + dx;
        ty = gesture.ty0 + dy;
        clamp();
        apply(false);
      }
    }
  }

  function onUp(e) {
    if (!pointers.has(e.pointerId)) return;
    pointers.delete(e.pointerId);
    if (!gesture) return;

    if (gesture.type === 'pinch') {
      if (pointers.size === 1) {
        // Si continua a trascinare con il dito rimasto.
        const [p] = pointers.values();
        gesture = { type: 'pan', startX: p.x, startY: p.y, tx0: tx, ty0: ty, moved: true, t0: 0 };
      } else {
        gesture = null;
      }
      if (s < 1) { reset(true); } else { clamp(); apply(true); }
      return;
    }

    const wasTap = !gesture.moved && performance.now() - gesture.t0 < 350;
    gesture = null;
    if (!wasTap) return;

    const now = performance.now();
    if (now - lastTap < DOUBLE_TAP_MS) {
      clearTimeout(tapTimer);
      lastTap = 0;
      if (s > 1) reset(true);
      else zoomAt(DOUBLE_TAP_SCALE, e.clientX, e.clientY, true);
    } else {
      lastTap = now;
      tapTimer = setTimeout(() => close(), DOUBLE_TAP_MS);
    }
  }

  function onWheel(e) {
    e.preventDefault();
    if (!open) return;
    zoomAt(s * (e.deltaY < 0 ? 1.15 : 1 / 1.15), e.clientX, e.clientY, false);
  }

  root.addEventListener('pointerdown', onDown);
  root.addEventListener('pointermove', onMove);
  root.addEventListener('pointerup', onUp);
  root.addEventListener('pointercancel', onUp);
  root.addEventListener('wheel', onWheel, { passive: false });
  closeBtn.addEventListener('click', () => close());
  window.addEventListener('resize', () => { if (open) { fitBase(); reset(false); } });
  window.addEventListener('keydown', (e) => { if (open && e.key === 'Escape') close(); });
  window.addEventListener('popstate', () => { if (open) { pushed = false; close(); } });

  // ------------------------------------------------------------ apertura e chiusura

  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)');
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  let source = null;         // la cornice del quiz da cui il quadro è partito
  let turn = 0;              // distingue una chiusura da un'apertura successiva

  /** La trasformazione che porta la cornice grande esattamente sopra quella del quiz (null se non si può). */
  function onSource() {
    const r = !reduced.matches && source && source.isConnected ? source.getBoundingClientRect() : null;
    if (!r || !r.width || !base.w) return null;
    return `translate(${r.left - base.x}px, ${r.top - base.y}px) scale(${r.width / base.w}, ${r.height / base.h})`;
  }
  const fly = (from, to, dur) => frame.animate([{ transform: from }, { transform: to }], { duration: dur, easing: 'cubic-bezier(.4,0,.15,1)', fill: 'forwards' });
  const giveBack = () => { if (source) source.style.visibility = ''; source = null; };

  /** from: la cornice nel quiz su cui si è toccato. */
  function show(src, from = null) {
    if (open || !root.hidden) return;
    open = true;
    turn += 1;
    source = from;
    pointers.clear();
    gesture = null;
    s = 1; tx = 0; ty = 0;
    frame.getAnimations().forEach((a) => a.cancel());
    frame.style.transform = '';
    frame.style.visibility = 'hidden';
    setSource(img, src);
    root.hidden = false;
    const mine = turn;
    const ready = () => {
      if (!open || mine !== turn) return;
      fitBase();
      apply(false);
      const start = onSource();
      if (start) {
        fly(start, 'translate(0px, 0px) scale(1, 1)', 380).finished.then((a) => a.cancel(), () => {});
        source.style.visibility = 'hidden';
      }
      frame.style.visibility = '';
      if (pallino) gather = pallino.spread(frame, gold);
    };
    if (img.complete && img.naturalWidth) ready(); else img.addEventListener('load', ready, { once: true });
    requestAnimationFrame(() => root.classList.add('is-open'));
    // Una voce nella cronologia: il gesto «indietro» chiude la vista invece di uscire.
    history.pushState({ viewer: true }, '');
    pushed = true;
  }

  async function close() {
    if (!open) return;
    open = false;
    const mine = turn;
    clearTimeout(tapTimer);
    pointers.clear();
    gesture = null;
    const gathered = gather ? gather() : Promise.resolve();   // Giallo si raccoglie dalla cornice
    gather = null;
    if (pushed) { pushed = false; history.back(); }
    root.classList.remove('is-open');                         // la parete svanisce
    const now = getComputedStyle(frame).transform;
    const end = onSource();
    const back = end
      ? fly(now === 'none' ? 'translate(0px, 0px) scale(1, 1)' : now, end, 380)
      : frame.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 250, fill: 'forwards' });
    await Promise.race([Promise.all([back.finished.catch(() => {}), gathered]), wait(1100)]);
    giveBack();
    frame.style.visibility = 'hidden';
    // Trasparente ma ancora sopra tutto: i tocchi non arrivano alle risposte finché non si toglie.
    await wait(SHIELD_MS);
    if (!open && mine === turn) root.hidden = true;
  }

  return { show, close, isOpen: () => open };
}
