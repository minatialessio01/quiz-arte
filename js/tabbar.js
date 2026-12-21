// La barra delle sezioni in basso: un'unica pod staccata dai bordi, con dentro la pod ambra della
// sezione in cui ti trovi. La pod ambra è «fatta di Giallo»: al cambio di sezione lui ci cade
// dentro come una goccia e la colora a partire dal punto in cui tocca (js/pallino.js, nav), mentre
// la pod vecchia scivola via come acqua su un vetro.

const H = 48;          // altezza della pod ambra
const INSET = 3;       // distanza della pod dai lati della sua scheda
const FULL = `inset(0px 0px 0px 0px round ${H / 2}px)`;

export function createTabbar(root, { reducedMotion, onSelect }) {
  const pod = root.querySelector('.tab-pod');
  const tabs = Object.fromEntries([...root.querySelectorAll('.tab')].map((t) => [t.dataset.route, t]));
  const reduced = () => Boolean(reducedMotion && reducedMotion.matches);
  let colored = null;           // la scheda la cui pod è colorata adesso (null durante il cambio)
  let extra = [];               // copie della pod che scolano, gocce
  let timers = [];

  for (const [route, t] of Object.entries(tabs)) t.addEventListener('click', () => onSelect(route));

  const routeOf = (tab) => tab.dataset.route;
  function setOn(route) {
    for (const [r, t] of Object.entries(tabs)) {
      t.classList.toggle('on', r === route);
      if (r === route) t.setAttribute('aria-current', 'page'); else t.removeAttribute('aria-current');
    }
  }
  // misure esatte (offsetLeft arrotonda al pixel e sposterebbe la pod di mezzo pixel da un lato)
  const box = (route) => {
    const t = tabs[route].getBoundingClientRect();
    const r = root.getBoundingClientRect();
    const border = parseFloat(getComputedStyle(root).borderLeftWidth) || 0;
    return { l: t.left - r.left - border + INSET, w: t.width - 2 * INSET };
  };
  function place(route) {
    const b = box(route);
    pod.style.left = `${b.l}px`;
    pod.style.width = `${b.w}px`;
  }
  function clear() {
    timers.forEach(clearTimeout); timers = [];
    extra.forEach((e) => e.remove()); extra = [];
    pod.getAnimations().forEach((a) => a.cancel());
    pod.style.clipPath = '';
  }

  /** Il riquadro della pod di una scheda, in coordinate dello schermo. */
  function podRect(tab) {
    const t = tab.getBoundingClientRect();
    const p = pod.getBoundingClientRect();
    return { left: t.left + INSET, right: t.right - INSET, top: p.top, height: H, cx: t.left + t.width / 2 };
  }

  /** La pod vecchia scivola giù come acqua su un vetro: bordo ondulato, scie sottili, gocce. */
  function drainLike(route, dur = 560) {
    const b = box(route);
    const W = b.w, N = 96, ph = Math.random() * 6;
    const glass = document.createElement('span');
    glass.className = 'tab-water';
    glass.style.left = `${b.l}px`;
    glass.style.width = `${W}px`;
    glass.appendChild(document.createElement('i'));
    root.insertBefore(glass, pod);
    extra.push(glass);
    // bordo appena ondulato e due o tre scie larghe ~3 px che restano attaccate al vetro più a lungo
    const streaks = [0.22 + Math.random() * 0.12, 0.5 + Math.random() * 0.1, 0.7 + Math.random() * 0.12].map((f) => f * W);
    const lag = Array.from({ length: N + 1 }, (_, i) => {
      const x = (W * i) / N;
      let l = 0.08 * (0.5 + 0.5 * Math.sin(ph + x * 0.09));
      streaks.forEach((sx, j) => {
        const d = Math.abs(x - sx);
        const s = d < 1.4 ? 1 : Math.max(0, 1 - (d - 1.4) / 1.2);
        l += (j === 1 ? 0.16 : 0.22) * s * s * (3 - 2 * s);
      });
      return l;
    });
    const maxLag = Math.max(...lag);
    const frames = [];
    for (let s = 0; s <= 16; s++) {
      const t = s / 16;
      const pts = [];
      for (let i = 0; i <= N; i++) {
        const u = Math.min(1, Math.max(0, (t - lag[i]) / (1 - maxLag)));
        pts.push(`${((W * i) / N).toFixed(1)}px ${(H * u * u).toFixed(1)}px`);   // accelera, come per gravità
      }
      frames.push({ clipPath: `polygon(${pts.join(',')},${W}px ${H + 1}px,0px ${H + 1}px)` });
    }
    const a = glass.firstChild.animate(frames, { duration: dur, easing: 'linear', fill: 'forwards' });
    a.finished.then(() => glass.remove(), () => {});
    // dalle scie, le ultime a lasciare il vetro, colano alcune gocce
    streaks.forEach((sx, j) => timers.push(setTimeout(() => {
      if (!glass.isConnected) return;
      const d = document.createElement('span');
      d.className = 'tab-drip';
      const e = Math.min(sx, W - sx);
      const bottom = e >= H / 2 ? H : H / 2 + Math.sqrt(Math.max(0, (H / 2) ** 2 - (H / 2 - e) ** 2));   // bordo arrotondato
      d.style.left = `${b.l + sx - 2}px`;
      d.style.top = `${pod.offsetTop + bottom - 6}px`;
      root.appendChild(d);
      extra.push(d);
      d.animate([
        { transform: 'translateY(0) scaleY(1)', opacity: 1 },
        { transform: 'translateY(6px) scaleY(1.8)', opacity: 1, offset: 0.5 },
        { transform: 'translateY(18px) scaleY(2.4)', opacity: 0 },
      ], { duration: 380 + j * 60, easing: 'cubic-bezier(.5,0,.9,.6)', fill: 'forwards' }).finished.then(() => d.remove(), () => {});
    }, dur * [0.62, 0.78, 0.7][j])));
  }

  const api = {
    el: root,
    tab: (route) => tabs[route],

    /** Mette subito la pod sulla sezione (avvio, «riduci movimento», fine di un cambio interrotto). */
    set(route) {
      clear();
      place(route);
      pod.style.opacity = '';
      colored = route;
      setOn(route);
    },

    /** Dove la goccia tocca la pod e dove Giallo si siede sopra, in coordinate dello schermo. */
    impact(tab) { const r = podRect(tab); return { x: r.cx, y: r.top + H / 2 - 6 }; },
    center(tab) { const r = podRect(tab); return { x: r.cx, y: r.top + H / 2 }; },
    seat(tab, size) { const r = podRect(tab); return { x: r.cx, y: r.top - size / 2 - 0.5 }; },

    /** Inizia il cambio: la pod colorata (se c'è) scivola via; l'icona resta scura finché l'acqua non scende. */
    drain() {
      clear();
      const was = colored;
      colored = null;
      pod.style.opacity = '0';
      if (!was) return;
      if (reduced()) { setOn(null); return; }
      drainLike(was);
      timers.push(setTimeout(() => { if (!colored) tabs[was].classList.remove('on'); }, 260));
    },

    /** La goccia ha toccato la pod nel punto `at`: la pod si colora partendo da lì. */
    color(tab, at) {
      const route = routeOf(tab);
      pod.getAnimations().forEach((a) => a.cancel());
      place(route);
      pod.style.opacity = '';
      colored = route;
      setOn(route);
      const b = box(route);
      const r = podRect(tab);
      const cx = Math.max(6, Math.min(b.w - 6, at.x - r.left));
      const cy = Math.max(6, Math.min(H - 6, at.y - r.top));
      const R = 5.5;
      const from = `inset(${cy - R}px ${b.w - cx - R}px ${H - cy - R}px ${cx - R}px round ${R}px)`;
      return pod.animate([
        { clipPath: from },
        { clipPath: `inset(0px -2px 0px -2px round ${H / 2}px)`, offset: 0.7 },
        { clipPath: FULL },
      ], { duration: 340, easing: 'cubic-bezier(.3,1.25,.5,1)' }).finished.catch(() => {});
    },

    /** La pod si schiaccia un po' (Giallo che ne esce o ci atterra sopra). */
    press() {
      pod.animate([{ transform: 'none' }, { transform: 'scale(1.05, .88)' }, { transform: 'none' }], { duration: 240, easing: 'ease-out' });
    },

    /** Fine di un cambio interrotto: la pod va subito, intera, sulla sezione. */
    finish(tab) { api.set(routeOf(tab)); },
  };
  return api;
}
