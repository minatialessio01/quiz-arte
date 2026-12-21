// Vista a tutto schermo del dipinto: zoom a due dita, doppio tocco, trascinamento.
// Un tocco singolo, la X o il gesto «indietro» chiudono.

const MAX_SCALE = 5;
const DOUBLE_TAP_SCALE = 2.5;
const TAP_SLOP = 10;        // px di movimento ammessi per un tocco
const DOUBLE_TAP_MS = 280;

const ICON_CLOSE = '<svg viewBox="0 0 16 16" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.2" stroke-linecap="square"><path d="M3.5 3.5l9 9M12.5 3.5l-9 9"/></svg>';

export function createViewer() {
  const root = document.createElement('div');
  root.className = 'viewer';
  root.hidden = true;
  root.setAttribute('role', 'dialog');
  root.setAttribute('aria-label', 'Dipinto a tutto schermo');
  root.innerHTML = `<img class="viewer-img" alt="" draggable="false"><button class="viewer-close" type="button" aria-label="Chiudi">${ICON_CLOSE}</button>`;
  document.body.appendChild(root);

  const img = root.querySelector('.viewer-img');
  const closeBtn = root.querySelector('.viewer-close');

  let open = false;
  let pushed = false;
  let base = { x: 0, y: 0, w: 0, h: 0 };  // rettangolo dell'immagine intera (scala 1)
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
    let w = vw - 2 * margin;
    let h = w / ratio;
    if (h > vh - 2 * margin) { h = vh - 2 * margin; w = h * ratio; }
    base = { x: (vw - w) / 2, y: (vh - h) / 2, w, h };
    img.style.left = `${base.x}px`;
    img.style.top = `${base.y}px`;
    img.style.width = `${w}px`;
    img.style.height = `${h}px`;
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
    img.classList.toggle('is-animating', Boolean(animate));
    img.style.transform = `translate(${tx}px, ${ty}px) scale(${s})`;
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

  function show(src) {
    if (open) return;
    open = true;
    pointers.clear();
    gesture = null;
    s = 1; tx = 0; ty = 0;
    img.style.transform = '';
    img.src = src;
    root.hidden = false;
    const ready = () => { fitBase(); apply(false); };
    if (img.complete && img.naturalWidth) ready(); else img.addEventListener('load', ready, { once: true });
    requestAnimationFrame(() => root.classList.add('is-open'));
    // Una voce nella cronologia: il gesto «indietro» chiude la vista invece di uscire.
    history.pushState({ viewer: true }, '');
    pushed = true;
  }

  function close() {
    if (!open) return;
    open = false;
    clearTimeout(tapTimer);
    root.classList.remove('is-open');
    setTimeout(() => { if (!open) root.hidden = true; }, 250);
    if (pushed) { pushed = false; history.back(); }
  }

  return { show, close, isOpen: () => open };
}
