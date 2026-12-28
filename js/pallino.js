// Giallo, il pallino ambra: il personaggio dell'app. Niente faccia: quello che prova si capisce da
// come si muove e da qualche parola che gli esce. È sempre UN solo elemento: quando va in giro, il
// suo posto accanto allo streak resta vuoto. Quando non si tocca lo schermo è lui che «manda avanti»
// l'app: svela il quadro nuovo, lo raddrizza, lucida la cornice, conta le risposte.
//
// Il pallino sta in un livello fisso sopra l'app. «Casa» è il segnaposto invisibile .streak-home
// nella barra in alto; altrove può posarsi (ALLENATI, STATISTICHE) o fare una visita (una risposta).
// Ogni movimento è un «atto»: uno alla volta; settle() chiude subito quello in corso.
//
// Giallo non si teletrasporta mai: se un atto viene interrotto a metà strada resta dove lo si vede
// (modo «stray») e il movimento successivo parte da lì; se non ne parte nessuno, torna da solo al
// suo posto.

const SIZE = 11;              // Giallo è ben più grande dei pallini del numero (anche in CSS: .pallino, .streak-home)
const CANCEL = Symbol('annullato');
const HOME = { kind: 'home' };
const MARK_SCALE = 14 / 16;     // il segno è disegnato in 16×16 e mostrato a 14 px
const IDLE_AFTER = 15000;      // la prima scena a riposo dopo 15 s senza tocchi
const IDLE_EVERY = 30000;      // poi al massimo una ogni 30 s (non sempre, ma senza lunghe pause)
const NAV = 5;              // cambiare schermata vince su qualsiasi altro movimento

// Le tappe della «penna» che disegna il segno, in coordinate 16×16 (centro 8,8).
const STROKES = {
  ok: [[[3, 8.6], [6.2, 11.7], [13, 4.6]]],
  ko: [[[4, 4], [12, 12]], [[12, 4], [4, 12]]],
};

export function createPallino({ home, number, reducedMotion }) {
  const layer = document.createElement('div');
  layer.className = 'pallino-layer';
  layer.setAttribute('aria-hidden', 'true');
  const el = document.createElement('div');
  el.className = 'pallino';
  el.innerHTML = `<span class="p-body"></span><svg class="p-mark" viewBox="0 0 16 16" fill="none">
    <path class="p-ok" pathLength="1" d="M3 8.6L6.2 11.7L13 4.6"/>
    <path class="p-ko" pathLength="1" d="M4 4L12 12"/><path class="p-ko" pathLength="1" d="M12 4L4 12"/></svg>`;
  layer.appendChild(el);
  document.body.appendChild(layer);
  const bodyEl = el.querySelector(".p-body");
  let restScale = 1;
  const strokes = { ok: [el.querySelector('.p-ok')], ko: [...el.querySelectorAll('.p-ko')] };

  const reduced = () => Boolean(reducedMotion && reducedMotion.matches);
  let mode = HOME;              // HOME | { kind: 'perch' | 'visit', el, pt, clip } | { kind: 'stray', x, y, dest }
  let base = { x: -99, y: -99 };
  let act = null;
  const settleHooks = [];
  // Cambio di sezione in corso (api.nav): il posto finale arriva dopo, con perch() o goHome().
  const trip = { active: false, dest: null, dissolvedIn: null, bar: null, replacing: false };

  // ------------------------------------------------------------ posizione

  function targetPoint() {
    if (mode.kind === 'home') {
      const r = home.getBoundingClientRect();
      return { x: r.left + r.width / 2, y: r.top + r.height / 2, vis: r.width > 0 };
    }
    if (mode.kind === 'stray') return { x: mode.x, y: mode.y, vis: true };
    const r = mode.el.getBoundingClientRect();
    if (!r.width && !r.height) return { x: base.x, y: base.y, vis: false };
    const p = mode.pt(mode.el, r);
    let vis = true;
    if (mode.clip) {
      const c = mode.clip.getBoundingClientRect();
      vis = p.y >= c.top - 1 && p.y <= c.bottom + 1;
    }
    return { x: p.x, y: p.y, vis };
  }

  function sync() {
    const p = targetPoint();
    if (p.x !== base.x || p.y !== base.y) {
      base = { x: p.x, y: p.y };
      el.style.left = `${p.x - SIZE / 2}px`;
      el.style.top = `${p.y - SIZE / 2}px`;
    }
    el.style.visibility = p.vis ? '' : 'hidden';
  }

  // Mentre un atto è in corso il pallino segue il suo bersaglio a ogni fotogramma (la pagina può
  // muoversi sotto di lui: tastiera, scheda che entra). Da fermo bastano gli eventi.
  let looping = false;
  function loop() {
    if (!act || document.hidden) { looping = false; return; }
    sync();
    requestAnimationFrame(loop);
  }
  function kick() {
    if (looping) return;
    looping = true;
    requestAnimationFrame(loop);
  }
  const ro = new ResizeObserver(() => sync());
  ro.observe(home.parentElement);
  ro.observe(document.documentElement);
  window.addEventListener('resize', sync);
  document.addEventListener('scroll', sync, true);

  /** Il centro del pallino così come si vede adesso (anche a metà di un'animazione). */
  function visualPos() {
    const r = el.getBoundingClientRect();
    if (!r.width || el.style.visibility === 'hidden') return { ...base };
    return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
  }

  /** Dove si trova Giallo adesso, anche quando è sciolto nella pod della barra. */
  const here = () => (trip.dissolvedIn ? trip.bar.center(trip.dissolvedIn) : visualPos());

  function setRestScale(rs) {
    restScale = rs;
    el.style.setProperty('--rs', String(rs));
  }

  // ------------------------------------------------------------ atti

  function guard(tok, promise) {
    return new Promise((resolve, reject) => {
      if (tok.cancelled) { reject(CANCEL); return; }
      const abort = () => reject(CANCEL);
      tok.aborts.add(abort);
      promise.then(
        (v) => { tok.aborts.delete(abort); if (tok.cancelled) reject(CANCEL); else resolve(v); },
        (e) => { tok.aborts.delete(abort); reject(tok.cancelled ? CANCEL : e); },
      );
    });
  }
  const sleep = (tok, ms) => guard(tok, new Promise((r) => setTimeout(r, ms)));
  const done = (tok, a) => guard(tok, a.finished.catch(() => {}));

  /**
   * Avvia un atto. Un atto con priorità più bassa di quello in corso non parte;
   * altrimenti (o con force) quello in corso viene chiuso subito.
   */
  function run(fn, priority = 1, { force = false, sticky = false } = {}) {
    if (act) {
      if (!force && priority < act.priority) return Promise.resolve(false);
      settle();
    }
    const tok = { cancelled: false, aborts: new Set(), finals: [], priority, sticky };
    act = tok;
    sync();
    kick();
    return (async () => {
      try {
        await fn(tok);
        return true;
      } catch (e) {
        if (e !== CANCEL) console.error(e);
        return false;
      } finally {
        if (act === tok) act = null;
        tok.finals.splice(0).forEach((f) => f(false));
        sync();
      }
    })();
  }

  /**
   * Chiude subito l'atto in corso. Giallo resta dove lo si vede in quel momento: di lì parte l'atto
   * che ha chiesto la chiusura oppure, se non ce n'è uno, la strada verso il suo posto.
   * Con snap ci va senza movimento (pagina nascosta, «riduci movimento»).
   */
  function settle({ snap = reduced() } = {}) {
    const at = here();
    const seen = el.style.visibility !== 'hidden';
    const tok = act;
    act = null;
    if (tok) tok.cancelled = true;
    settleHooks.forEach((f) => f());
    el.getAnimations({ subtree: true }).forEach((a) => a.cancel());
    layer.querySelectorAll('.say').forEach((w) => w.remove());
    if (mode.kind === 'visit') { mode = HOME; setRestScale(1); }
    if (tok) {
      tok.aborts.forEach((f) => f());
      tok.aborts.clear();
      tok.finals.splice(0).forEach((f) => f(true));
    }
    if (mode.kind === 'stray') { if (snap) mode = mode.dest; sync(); return; }
    sync();
    if (snap || !seen || Math.hypot(at.x - base.x, at.y - base.y) < 2) return;
    mode = { kind: 'stray', x: at.x, y: at.y, dest: mode };
    sync();
    queueMicrotask(() => { if (!act && mode.kind === 'stray') run((t) => comeBack(t), 0); });
  }

  /** Se è rimasto a metà strada, raggiunge prima il suo posto. */
  function comeBack(tok) {
    if (mode.kind !== 'stray') return Promise.resolve();
    return travel(tok, mode.dest, { hops: 1, dur: 380, h: 24, rs: restScale });
  }

  // ------------------------------------------------------------ mattoni del movimento

  const tf = ({ x = 0, y = 0, rot = 0, sx = 1, sy = sx }) =>
    `translate(${x}px, ${y}px) rotate(${rot}deg) scale(${sx}, ${sy})`;

  /** Coreografia per tappe { t, x, y, rot, sx, sy, easing } (x e y rispetto al punto di riposo). */
  function body(steps, D, { endRot = 0 } = {}) {
    const frames = steps.map((s) => {
      const f = { offset: Math.min(1, s.t / D), transform: tf(s) };
      if (s.easing) f.easing = s.easing;
      return f;
    });
    if (frames[0].offset > 0) frames.unshift({ offset: 0, transform: tf({}) });
    if (frames[frames.length - 1].offset < 1) frames.push({ offset: 1, transform: tf({ rot: endRot }) });
    return el.animate(frames, { duration: D });
  }

  /**
   * Va dal punto in cui si trova a un nuovo posto con `hops` balzi alti `h`.
   * Il posto cambia subito; l'animazione parte dal vecchio punto (tecnica FLIP).
   */
  function travel(tok, newMode, { hops = 1, dur = 380, h = 22, land = 0.72, rs = 1 } = {}) {
    const from = visualPos();
    el.getAnimations().forEach((a) => a.cancel());
    mode = newMode;
    setRestScale(rs);
    sync();
    const dx = from.x - base.x;
    const dy = from.y - base.y;
    if (Math.abs(dx) < 0.5 && Math.abs(dy) < 0.5) return Promise.resolve();
    const N = 12;
    const frames = [];
    for (let k = 0; k < hops; k++) {
      for (let i = k === 0 ? 0 : 1; i <= N; i++) {
        const u = i / N;
        const g = (k + u) / hops;                         // avanzamento complessivo
        const e = g < 0.5 ? 2 * g * g : 1 - ((-2 * g + 2) ** 2) / 2;   // ease-in-out
        const lift = h * 4 * u * (1 - u);
        let sx = 1, sy = 1;
        if (i === 0 && k === 0) { sx = 1.25; sy = 0.78; }
        else if (u < 1) { sx = 0.86; sy = 1.18; }
        else { sx = 1 / land; sy = land; }
        frames.push({ offset: g, transform: tf({ x: dx * (1 - e), y: dy * (1 - e) - lift, sx, sy }) });
      }
    }
    frames[frames.length - 1].transform = tf({ sx: 1 / land, sy: land });
    const a = el.animate(frames, { duration: dur * hops, easing: 'linear' });
    return done(tok, a).then(() => done(tok, body([
      { t: 0, sx: 1 / land, sy: land }, { t: 90, sx: 0.94, sy: 1.06, easing: 'ease-out' }, { t: 160 },
    ], 160)));
  }

  // ------------------------------------------------------------ la goccia (cambio di sezione)

  /**
   * Giallo diventa una goccia e va nel nuovo posto: si stacca con un saltello, la punta si forma
   * dalla parte opposta al moto e la goccia si allunga con la velocità. Dall'alto cade accelerando
   * (gravità); dentro la barra fa un arco basso. Il posto cambia subito (FLIP).
   */
  function dropTo(tok, newMode, from) {
    el.getAnimations().forEach((a) => a.cancel());
    mode = newMode;
    setRestScale(1);
    sync();
    const to = { ...base };
    const fall = from.y < to.y - 80;
    const dist = Math.hypot(to.x - from.x, to.y - from.y);
    const dur = fall ? Math.max(420, Math.min(640, 300 + dist * 0.45)) : 420;
    const N = 28;
    const pts = [];
    for (let i = 0; i <= N; i++) {
      const t = i / N;
      if (fall) pts.push([from.x + (to.x - from.x) * (1 - (1 - t) ** 2), from.y + (to.y - from.y) * t * t - 80 * t * (1 - t) ** 3]);
      else pts.push([from.x + (to.x - from.x) * t, from.y + (to.y - from.y) * t - 120 * t * (1 - t)]);
    }
    const shape = [];
    const skin = [];
    pts.forEach(([x, y], i) => {
      const t = i / N;
      const a = pts[Math.max(0, i - 1)];
      const b = pts[Math.min(N, i + 1)];
      const vx = b[0] - a[0];
      const vy = b[1] - a[1];
      const m = Math.min(1, Math.max(0, (t - 0.1) / 0.2));                 // quanto è già goccia
      const phi = (Math.atan2(vx, vy) * 180) / Math.PI;                    // 0 = cade dritto
      const sy = 1 + m * Math.min(0.7, Math.hypot(vx, vy) / (fall ? 70 : 30));
      const sx = 1 - (sy - 1) * 0.3;
      shape.push({ transform: `translate(${(x - to.x).toFixed(1)}px, ${(y - to.y).toFixed(1)}px) rotate(${(-phi * m).toFixed(1)}deg) scale(${sx.toFixed(3)}, ${sy.toFixed(3)}) rotate(45deg)` });
      skin.push({ borderRadius: `${(50 * (1 - m)).toFixed(1)}% 50% 50% 50%` });
    });
    const a1 = el.animate(shape, { duration: dur, easing: 'linear' });
    const a2 = bodyEl.animate(skin, { duration: dur, easing: 'linear' });
    return Promise.all([done(tok, a1), done(tok, a2)]);
  }

  /** Due goccioline che schizzano dove la goccia tocca la barra. */
  function splash(at) {
    [-1, 1].forEach((s) => {
      const d = document.createElement('span');
      d.className = 'p-splash';
      layer.appendChild(d);
      const tx = (x, y) => `translate(${at.x - 2 + x}px, ${at.y - 2 + y}px)`;
      const a = d.animate([
        { transform: tx(0, 0), opacity: 1 },
        { transform: tx(s * 9, -9), opacity: 1, offset: 0.5 },
        { transform: tx(s * 15, -2), opacity: 0 },
      ], { duration: 300, easing: 'ease-out', fill: 'forwards' });
      a.onfinish = () => d.remove();
      a.oncancel = () => d.remove();
    });
  }

  /** Una parola che esce dal pallino, sale e svanisce. Sta sempre dentro lo schermo. */
  function say(text, { delay = 0, dur = 900, tilt = 0, at = null } = {}) {
    const w = document.createElement('span');
    w.className = 'say';
    w.textContent = text;
    layer.appendChild(w);
    const ww = w.offsetWidth;
    const wh = w.offsetHeight;
    const pos = at || visualPos();
    // Di solito la parola esce sopra il pallino; se sopra non c'è spazio (in casa, in cima allo
    // schermo) esce alla sua sinistra, o sotto se a sinistra c'è già la scritta dello stile.
    const above = pos.y - 12 - wh >= 16;
    const label = document.querySelector('.mode-block');
    const edge = label ? label.getBoundingClientRect().right : 0;
    const beside = !above && pos.x - 12 - ww > edge + 8;
    const left = beside ? pos.x - 12 - ww : Math.min(window.innerWidth - ww - 12, Math.max(above ? 8 : edge + 6, pos.x - ww / 2));
    const top = above ? pos.y - 12 - wh : beside ? pos.y - wh / 2 + 2 : pos.y + 16;
    w.style.left = `${left}px`;
    w.style.top = `${top}px`;
    const rise = above ? 6 : 4;
    const frames = reduced()
      ? [{ opacity: 0 }, { offset: 0.15, opacity: 1 }, { offset: 0.8, opacity: 1 }, { opacity: 0 }]
      : [
        { transform: `rotate(${tilt}deg) scale(.4)`, opacity: 0 },
        { offset: 0.18, transform: `translateY(${-rise * 0.3}px) rotate(${tilt}deg) scale(1.15)`, opacity: 1 },
        { offset: 0.7, transform: `translateY(${-rise * 0.7}px) rotate(${tilt}deg) scale(1)`, opacity: 1 },
        { transform: `translateY(${-rise}px) rotate(${tilt}deg) scale(.9)`, opacity: 0 },
      ];
    const a = w.animate(frames, { duration: dur, delay, easing: 'ease-out', fill: 'both' });
    a.onfinish = () => w.remove();
    a.oncancel = () => w.remove();
    return a;
  }

  // ------------------------------------------------------------ il segno ✓ / ✗

  const px = ([x, y]) => [(x - 8) * MARK_SCALE, (y - 8) * MARK_SCALE];

  /** Il pallino si fa penna: corre lungo il tratto mentre il tratto si disegna, poi sparisce nel segno. */
  async function drawMark(tok, kind) {
    const paths = strokes[kind];
    const segs = STROKES[kind];
    const per = kind === 'ok' ? 240 : 150;
    for (let s = 0; s < segs.length; s++) {
      const pts = segs[s].map(px);
      const frames = pts.map(([x, y], i) => ({
        offset: i / (pts.length - 1),
        transform: `translate(${x}px, ${y}px) scale(${i === 0 ? 0.6 : 0.42})`,
        opacity: 1,
      }));
      if (s === segs.length - 1) frames.push({ offset: 1, transform: frames[frames.length - 1].transform.replace(/scale\([^)]*\)/, 'scale(0)'), opacity: 0 });
      // Il corpo fa da penna; resta nascosto (fill: forwards) finché il segno non si riavvolge.
      const pen = bodyEl.animate(frames, { duration: per, fill: 'forwards' });
      paths[s].animate([{ strokeDashoffset: 1 }, { strokeDashoffset: 0 }], { duration: per, easing: 'ease-out', fill: 'forwards' });
      await done(tok, pen);
    }
    if (kind === 'ok') {
      // il segno fa un piccolo sobbalzo di contentezza
      el.querySelector('.p-mark').animate([{ transform: 'scale(1)' }, { transform: 'scale(1.18)' }, { transform: 'scale(1)' }], { duration: 220, easing: 'ease-out' });
    }
  }

  /** Il segno si riavvolge e il pallino torna tondo. */
  async function undrawMark(tok, kind) {
    const paths = strokes[kind];
    paths.forEach((p) => p.animate([{ strokeDashoffset: 0 }, { strokeDashoffset: 1 }], { duration: 140, easing: 'ease-in', fill: 'forwards' }));
    bodyEl.getAnimations().forEach((a) => a.cancel());
    await done(tok, bodyEl.animate([
      { transform: 'scale(0)', opacity: 0 }, { offset: 0.6, transform: `scale(${restScale * 1.3})`, opacity: 1 }, { transform: `scale(${restScale})`, opacity: 1 },
    ], { duration: 200, easing: 'ease-out' }));
    paths.forEach((p) => p.getAnimations().forEach((a) => a.cancel()));
  }

  // ------------------------------------------------------------ gesti

  function hopInPlace(n = 2, h = 5, each = 180) {
    const steps = [{ t: 0 }];
    for (let i = 0; i < n; i++) {
      const t0 = i * each;
      steps.push(
        { t: t0 + each * 0.18, sx: 1.2, sy: 0.8, easing: 'ease-out' },
        { t: t0 + each * 0.55, y: -h, sx: 0.88, sy: 1.15, easing: 'ease-in' },
        { t: t0 + each * 0.9, sx: 1.15, sy: 0.85 },
        { t: t0 + each, easing: 'ease-out' },
      );
    }
    return body(steps, n * each);
  }

  function celebrateSteps() {
    return body([
      { t: 0 },
      { t: 120, y: 1, sx: 1.35, sy: 0.68, easing: 'ease-out' },
      { t: 380, y: -16, rot: 180, sx: 0.8, sy: 1.3, easing: 'ease-in' },
      { t: 560, rot: 360, sx: 1.32, sy: 0.72, easing: 'ease-out' },
      { t: 660, rot: 360, sx: 0.92, sy: 1.08 },
      { t: 740, rot: 360 },
    ], 740, { endRot: 360 });
  }

  // Gesti a riposo: piccoli, senza parole.
  const IDLE = [
    // si sporge verso il dipinto
    () => {
      const stage = document.getElementById('stage');
      const r = stage ? stage.getBoundingClientRect() : null;
      const ang = r && r.width ? (Math.atan2(r.top + r.height / 2 - base.y, r.left + r.width / 2 - base.x) * 180) / Math.PI : 135;
      const dx = Math.cos((ang * Math.PI) / 180) * 3;
      const dy = Math.sin((ang * Math.PI) / 180) * 3;
      return body([
        { t: 0 },
        { t: 260, x: dx, y: dy, rot: ang, sx: 1.5, sy: 0.72, easing: 'ease-in-out' },
        { t: 1100, x: dx, y: dy, rot: ang, sx: 1.5, sy: 0.72, easing: 'ease-in-out' },
        { t: 1300, rot: ang, sx: 0.9, sy: 1.1, easing: 'ease-out' },
        { t: 1420, rot: ang },
      ], 1420, { endRot: ang });
    },
    // si stiracchia
    () => body([
      { t: 0 },
      { t: 380, y: -3, sx: 0.7, sy: 1.6, easing: 'ease-in-out' },
      { t: 820, y: -3.5, sx: 0.68, sy: 1.66, easing: 'ease-in-out' },
      { t: 980, y: 0.5, sx: 1.25, sy: 0.78, easing: 'ease-out' },
      { t: 1100, sx: 0.95, sy: 1.05 },
      { t: 1180 },
    ], 1180),
    // saltello sul posto
    () => hopInPlace(2, 6, 200),
    // guarda a sinistra e a destra
    () => body([
      { t: 0 },
      { t: 180, x: -2.5, rot: -22, sx: 0.86, sy: 1.16, easing: 'ease-in-out' },
      { t: 600, x: -2.5, rot: -22, sx: 0.86, sy: 1.16, easing: 'ease-in-out' },
      { t: 820, x: 2.5, rot: 22, sx: 0.86, sy: 1.16, easing: 'ease-in-out' },
      { t: 1240, x: 2.5, rot: 22, sx: 0.86, sy: 1.16, easing: 'ease-in-out' },
      { t: 1420 },
    ], 1420),
  ];

  // ------------------------------------------------------------ reazioni

  const reactions = {
    /** Salto con giravolta e una parola (traguardi dello streak). */
    async word(tok, text) {
      say(text, { delay: 330, dur: 1000, tilt: -6 });
      await done(tok, celebrateSteps());
    },
    /** Nuovo record: gira tutto intorno al numero, poi salta e lo dice. */
    async record(tok) {
      const r = number.getBoundingClientRect();
      const cx = r.left + r.width / 2 - base.x;
      const cy = r.top + r.height / 2 - base.y;
      const rx = cx;
      const ry = r.height / 2 + 7;
      const N = 28;
      const frames = [];
      for (let i = 0; i <= N; i++) {
        const u = i / N;
        const th = Math.PI + 2 * Math.PI * u;
        const tx = -Math.sin(th) * rx;
        const ty = Math.cos(th) * ry;
        const rot = (Math.atan2(ty, tx) * 180) / Math.PI;
        const stretch = i === 0 || i === N ? 1 : 1.3;
        frames.push({ offset: u, transform: `translate(${cx + rx * Math.cos(th)}px, ${cy + ry * Math.sin(th)}px) rotate(${i === 0 || i === N ? 0 : rot}deg) scale(${stretch}, ${1 / stretch})` });
      }
      await done(tok, el.animate(frames, { duration: 950, easing: 'cubic-bezier(.45,0,.55,1)' }));
      await reactions.word(tok, 'RECORD!');
    },
    /** Un altro errore con lo streak già a zero: scuote piano la testa, sospira e fa un cenno. */
    async sorry(tok, text) {
      say(text, { delay: 120, dur: 1300 });
      await done(tok, body([
        { t: 0 },
        { t: 180, x: -2.2, rot: -14, sx: 0.92, sy: 1.1, easing: 'ease-in-out' },
        { t: 380, x: 2.2, rot: 14, sx: 0.92, sy: 1.1, easing: 'ease-in-out' },
        { t: 560, x: -1.3, rot: -9, sx: 0.94, sy: 1.08, easing: 'ease-in-out' },
        { t: 720, sx: 1, easing: 'ease-in-out' },
        { t: 1080, y: 2, sx: 1.26, sy: 0.7, easing: 'ease-in-out' },
        { t: 1420, y: -1, sx: 0.95, sy: 1.07, easing: 'ease-in-out' },
        { t: 1600 },
      ], 1600));
    },
    /** Tre giuste di fila dopo un errore: saltello di sollievo e un sospiro. */
    async relief(tok) {
      await done(tok, body([
        { t: 0 },
        { t: 110, sx: 1.25, sy: 0.78, easing: 'ease-out' },
        { t: 280, y: -7, sx: 0.9, sy: 1.14, easing: 'ease-in' },
        { t: 420, sx: 1.2, sy: 0.82, easing: 'ease-out' },
        { t: 520, sx: 0.96, sy: 1.04 },
        { t: 640, y: 0.6, sx: 1.18, sy: 0.84, easing: 'ease-in-out' },   // sospiro
        { t: 1100, easing: 'ease-in-out' },
      ], 1100));
    },
  };

  // ------------------------------------------------------------ scene: Giallo manda avanti l'app

  /** Il dipinto in primo piano (durante il cambio ce ne sono due: conta il nuovo). */
  function currentFrame() {
    const all = document.querySelectorAll('#stage .frame.shown');
    return all.length ? all[all.length - 1] : null;
  }

  /** Riquadro della cornice senza le trasformazioni (inclinazione) che le dà Giallo. */
  function frameBox(f) {
    const p = f.offsetParent ? f.offsetParent.getBoundingClientRect() : { left: 0, top: 0 };
    const w = f.offsetWidth;
    return { left: p.left + f.offsetLeft - w / 2, top: p.top + f.offsetTop, width: w, height: f.offsetHeight };
  }

  /** Inclinazione attuale della cornice in radianti (anche a metà di un'animazione). */
  function frameAngle(f) {
    const m = getComputedStyle(f).transform;
    const v = m && m.startsWith('matrix(') ? m.slice(7, -1).split(',').map(Number) : null;
    return v ? Math.atan2(v[1], v[0]) : 0;
  }

  const FRAME_BASE = 'translateX(-50%)';
  const tilt = (f, degs, dur, easing = 'ease-out') => f.animate(
    degs.map((d) => ({ transform: `${FRAME_BASE} rotate(${d}deg)` })),
    { duration: dur, easing, fill: 'forwards' },
  );

  /**
   * Seduto sul bordo alto della cornice, alla frazione u della larghezza (0 sinistra, 1 destra).
   * Il quadro ruota attorno all'angolo in alto a sinistra, quindi Giallo segue l'inclinazione.
   */
  const onTop = (f, u) => ({
    kind: 'visit', el: f,
    pt: () => {
      const b = frameBox(f);
      const th = frameAngle(f);
      // distanza (con segno) dal chiodo, al centro del lato superiore
      const d = (u - 0.5) * (b.width - 2 * (SIZE + 2));
      const r = SIZE / 2 + 0.5;
      const cx = b.left + b.width / 2;
      return { x: cx + d * Math.cos(th) + r * Math.sin(th), y: b.top + d * Math.sin(th) - r * Math.cos(th) };
    },
  });

  /** Il punto al centro di un elemento. */
  const centerOf = (_, r) => ({ x: r.left + r.width / 2, y: r.top + r.height / 2 });
  const onFrame = (f, u, v, dy = 0) => ({
    kind: 'visit', el: f,
    pt: () => { const b = frameBox(f); return { x: b.left + u * b.width, y: b.top + v * b.height + dy }; },
  });

  /** L'immagine tarda: batte il piede davanti al posto del quadro, ma non oltre un secondo e mezzo. */
  async function untilLoaded(tok, f) {
    const img = f.querySelector('img');
    for (let i = 0; img && !img.complete && i < 5; i++) await done(tok, hopInPlace(2, 3, 140));
  }

  // I tre modi in cui Giallo presenta un quadro nuovo, a rotazione.
  let revealTurn = 0;
  const CLOSED = { sipario: 'inset(0 100% 0 0)', iride: 'circle(0px at 50% 50%)', tendina: 'inset(0 0 100% 0)' };
  const uncover = (f, to, from, dur, easing) => f.animate([{ clipPath: from }, { clipPath: to }], { duration: dur, easing, fill: 'forwards' });
  const reveals = {
    /** Corre lungo il bordo alto e il quadro si apre dietro di lui, come un sipario. */
    async sipario(tok, f) {
      await travel(tok, onFrame(f, 0, 0, 1 - SIZE / 2), { hops: 1, dur: 340, h: 24 });
      await untilLoaded(tok, f);
      const W = frameBox(f).width;
      const D = Math.round(Math.max(380, Math.min(520, W * 1.4)));
      // il posto passa subito all'angolo destro e la corsa parte dal sinistro (FLIP)
      mode = onFrame(f, 1, 0, 1 - SIZE / 2);
      sync();
      const steps = 6;
      const frames = [];
      for (let i = 0; i <= steps; i++) {
        const u = i / steps;
        const up = i % 2 === 1;
        frames.push({ offset: u, transform: tf({ x: -W * (1 - u), y: up ? -3 : 0, sx: up ? 0.9 : 1.15, sy: up ? 1.12 : 0.86 }) });
      }
      frames[steps].transform = tf({});
      const r = uncover(f, 'inset(0 0% 0 0)', CLOSED.sipario, D, 'linear');
      await done(tok, el.animate(frames, { duration: D, easing: 'linear' }));
      await done(tok, r);
    },
    /** Atterra al centro, si carica e il quadro si apre in cerchio attorno a lui. */
    async iride(tok, f) {
      await travel(tok, onFrame(f, 0.5, 0.5), { hops: 1, dur: 420, h: 34, rs: restScale });
      await untilLoaded(tok, f);
      const b = frameBox(f);
      await done(tok, body([{ t: 0 }, { t: 170, sx: 0.62, sy: 0.62, easing: 'ease-in' }, { t: 180, sx: 0.62, sy: 0.62 }], 180));
      setRestScale(1);
      const r = uncover(f, `circle(${Math.ceil(Math.hypot(b.width, b.height) / 2)}px at 50% 50%)`, CLOSED.iride, 520, 'cubic-bezier(.3,.1,.3,1)');
      body([{ t: 0, sx: 0.62, sy: 0.62, easing: 'ease-out' }, { t: 150, sx: 1.7, sy: 1.7, easing: 'ease-in-out' }, { t: 330, sx: 0.92, sy: 0.92 }, { t: 430 }], 430);
      await done(tok, r);
    },
    /** Si appoggia sul bordo alto e scende tirando giù il quadro come una tendina. */
    async tendina(tok, f) {
      await travel(tok, onFrame(f, 0.5, 0, -SIZE / 2), { hops: 1, dur: 380, h: 26 });
      await untilLoaded(tok, f);
      const H = frameBox(f).height;
      const D = Math.round(Math.max(420, Math.min(600, H * 1.5)));
      const ease = 'cubic-bezier(.45,0,.35,1)';
      mode = onFrame(f, 0.5, 1, 0);
      sync();
      const r = uncover(f, 'inset(0 0 0% 0)', CLOSED.tendina, D, ease);
      await done(tok, el.animate([
        { transform: tf({ y: -H, sx: 1.3, sy: 0.7 }) }, { transform: tf({ sx: 1.3, sy: 0.7 }) },
      ], { duration: D, easing: ease }));
      await done(tok, r);
      await done(tok, body([{ t: 0, sx: 1.3, sy: 0.7 }, { t: 110, sx: 0.9, sy: 1.12, easing: 'ease-out' }, { t: 180 }], 180));
    },
  };

  let lastScene = null;
  /** Se la scena ha senso adesso: serve un dipinto, e per contare servono risposte ancora da dare. */
  function sceneFits(name) {
    if (!currentFrame()) return false;
    if (name === 'conta') return document.querySelectorAll('.screen-quiz:not(.is-card) .answers button.answer:not(:disabled)').length >= 2;
    return true;
  }
  const scenes = {
    /**
     * Raddrizza il quadro: atterra sull'angolo destro e il suo peso lo fa scendere; poi cammina
     * verso sinistra e il quadro si raddrizza man mano, come una leva. Il quadro ruota attorno
     * all'angolo in alto a sinistra e solo in un verso: non sale mai oltre il bordo e non esce di lato.
     */
    async raddrizza(tok) {
      const f = currentFrame();
      if (!f) return;
      const b = frameBox(f);
      const screen = f.closest('.screen-quiz');
      const scrolling = Boolean(screen && screen.classList.contains('is-card'));   // con la scheda la schermata scorre
      // Inclinazione massima, perché niente venga tagliato: l'angolo che sale si alza di
      // metà larghezza × seno, gli angoli in basso si spostano di lato di altezza × seno.
      const sTop = screen ? screen.getBoundingClientRect().top : 0;
      const roomUp = scrolling ? b.top - sTop - 1 : b.top - 48;    // fuori dalla scheda può salire fin sotto la scritta in alto
      const roomSide = b.left - 6;
      const deg = (s) => (Math.asin(Math.max(0, Math.min(1, s))) * 180) / Math.PI;
      const max = Math.min(2.6, deg(roomUp / (b.width / 2)), deg(roomSide / Math.max(1, b.height)));
      if (max < 0.6) return;
      const k = max / 2.6;
      f.style.transformOrigin = '50% 0';   // il quadro è appeso a un chiodo al centro del lato superiore
      if (screen && !scrolling) screen.classList.add('tilting');
      tok.finals.push(() => {
        f.getAnimations().filter((a) => a.effect && a.effect.getKeyframes().some((x) => String(x.transform || '').includes('rotate'))).forEach((a) => a.cancel());
        f.style.transformOrigin = '';
        if (screen) screen.classList.remove('tilting');
      });
      await travel(tok, onTop(f, 1), { hops: 1, dur: 380, h: 26 });
      await done(tok, tilt(f, [0, 2.6, 1.4, 2.2, 1.9].map((d) => d * k), 650));     // il suo peso fa ruotare il quadro sul chiodo
      await sleep(tok, 200);
      await done(tok, body([                                          // guarda verso il chiodo
        { t: 0 }, { t: 160, x: -1.5, rot: -24, sx: 0.86, sy: 1.16, easing: 'ease-in-out' },
        { t: 560, x: -1.5, rot: -24, sx: 0.86, sy: 1.16, easing: 'ease-in-out' }, { t: 700 },
      ], 700));
      // due passetti fino al chiodo: più gli si avvicina, meno pesa da un lato e il quadro si raddrizza
      const walk = travel(tok, onTop(f, 0.5), { hops: 2, dur: 260, h: 9 });
      tilt(f, [1.9 * k, 0], 520, 'cubic-bezier(.45,0,.55,1)');
      await walk;
      await done(tok, tilt(f, [0, -0.6 * k, 0.3 * k, -0.12 * k, 0], 700, 'ease-out'));   // oscilla sul chiodo e si ferma
      await done(tok, hopInPlace(1, 6, 220));                        // soddisfatto, proprio sopra il chiodo
      await travel(tok, HOME, { hops: 2, dur: 320, h: 24 });
    },

    /** Lucida la cornice: fa il giro del passe-partout e sul dipinto passa un riflesso. */
    async lucida(tok) {
      const f = currentFrame();
      if (!f) return;
      const tl = { kind: 'visit', el: f, pt: () => { const b = frameBox(f); return { x: b.left, y: b.top }; } };
      await travel(tok, tl, { hops: 1, dur: 360, h: 22 });
      const b = frameBox(f);
      const W = b.width;
      const H = b.height;
      const per = 2 * (W + H);
      const D = Math.max(1100, Math.min(1700, per * 1.1));
      const pts = [[0, 0, 0], [W, 0, 0], [W, H, 90], [0, H, 180], [0, 0, 270]];
      let acc = 0;
      const frames = pts.map(([x, y, rot], i) => {
        if (i > 0) acc += Math.hypot(x - pts[i - 1][0], y - pts[i - 1][1]);
        return { offset: acc / per, transform: `translate(${x}px, ${y}px) rotate(${rot}deg) scale(1.35, 0.75)` };
      });
      frames[0].transform = tf({});
      frames[frames.length - 1].transform = 'translate(0px, 0px) rotate(360deg) scale(1.35, 0.75)';
      const shine = document.createElement('span');
      shine.className = 'frame-shine';
      shine.appendChild(document.createElement('i'));
      f.appendChild(shine);
      tok.finals.push(() => shine.remove());
      const run1 = el.animate(frames, { duration: D, easing: 'cubic-bezier(.4,0,.6,1)' });
      shine.firstChild.animate([{ transform: 'translateX(-120%) skewX(-18deg)' }, { transform: 'translateX(320%) skewX(-18deg)' }],
        { duration: 700, delay: D * 0.55, easing: 'ease-in-out', fill: 'both' });
      await done(tok, run1);
      await done(tok, hopInPlace(1, 5, 200));
      await sleep(tok, 250);
      shine.remove();
      await travel(tok, HOME, { hops: 2, dur: 320, h: 24 });
    },

    /** Conta le risposte: un saltello su ognuna, che si illumina appena. */
    async conta(tok) {
      const boxes = [...document.querySelectorAll('.screen-quiz:not(.is-card) .answers button.answer:not(:disabled)')];
      if (boxes.length < 2) return;
      const spot = (b) => ({ kind: 'visit', el: b, pt: (_, r) => ({ x: r.right - 16 - 7, y: r.top + r.height / 2 }) });
      tok.finals.push(() => boxes.forEach((b) => b.getAnimations().forEach((a) => a.cancel())));
      for (let i = 0; i < boxes.length; i++) {
        await travel(tok, spot(boxes[i]), i === 0 ? { hops: 1, dur: 420, h: 30 } : { hops: 1, dur: 240, h: 12 });
        boxes[i].animate([{ borderColor: 'var(--rule)' }, { borderColor: 'var(--fill)', offset: 0.25 }, { borderColor: 'var(--rule)' }], { duration: 520, easing: 'ease-out' });
      }
      await sleep(tok, 180);
      await done(tok, hopInPlace(1, 5, 200));                         // conto tornato
      await travel(tok, HOME, { hops: 2, dur: 340, h: 30 });
    },
  };

  // ------------------------------------------------------------ API

  const api = {
    el,
    layer,
    where: visualPos,
    lively: () => !reduced(),
    settle,
    onSettle(fn) { settleHooks.push(fn); },

    /** L'elemento su cui è posato (ALLENATI, STATISTICHE), o null. */
    perchedOn: () => (mode.kind === 'perch' ? mode.el : null),

    say,
    sync,

    /** Nasconde Giallo (finché nella schermata iniziale c'è il pallino disegnato nel logo). */
    hide(on) { layer.style.visibility = on ? 'hidden' : ''; },

    /** Sta fermo su un elemento, largo `size` px (il pallino del logo nella schermata iniziale). */
    sit(target, size) {
      mode = { kind: 'perch', el: target, pt: centerOf };
      setRestScale(size / SIZE);
      sync();
    },
    /** Resta attaccato all'elemento su cui è posato mentre questo si muove, finché la promessa non si risolve. */
    follow(promise) { return run((tok) => guard(tok, promise.catch(() => {})), 2); },

    /** Porta Giallo davanti anche ai riquadri modali (che stanno sopra a tutta la pagina), e poi lo rimette a posto. */
    raise(on) {
      if (!layer.showPopover) return;
      if (on) { layer.popover = 'manual'; layer.showPopover(); } else layer.removeAttribute('popover');
      sync();
    },

    /**
     * Uno spettacolo diretto da fuori (js/party.js): script riceve i movimenti di Giallo.
     * Gli spot sono { el, pt }. Si risolve con false se viene interrotto o con «riduci movimento».
     */
    perform(script) {
      if (reduced()) return Promise.resolve(false);
      return run((tok) => script({
        to: ({ el: target, pt }, { stay = false, ...how }) => travel(tok, { kind: stay ? 'perch' : 'visit', el: target, pt }, how),
        /** Segue at(u) per `dur` ms; onStep(u) aggiorna la scena insieme a lui. */
        glide(dur, at, onStep) {
          let u = 0;
          mode = { kind: 'visit', el: document.documentElement, pt: () => at(u) };
          const t0 = performance.now();
          return guard(tok, new Promise((resolve) => {
            const step = (now) => {
              if (tok.cancelled) return;
              u = Math.min(1, Math.max(0, (now - t0) / dur));
              onStep(u);
              sync();
              if (u < 1) requestAnimationFrame(step); else resolve();
            };
            requestAnimationFrame(step);
          }));
        },
        body: (steps, D) => done(tok, body(steps, D)),
        hops: (n, h, each) => done(tok, hopInPlace(n, h, each)),
        sleep: (ms) => sleep(tok, ms),
      }), NAV, { force: true });
    },

    /**
     * Risposta data: il pallino vola sul riquadro e diventa ✓ o ✗, poi torna a casa e lì
     * aggiorna lo streak (onHome) e, se serve, festeggia (after).
     * onDone: ha finito tutto, reazione compresa (o è stato interrotto).
     * La promessa restituita si risolve quando atterra: vale true se il segno lo fa lui.
     */
    answer(box, ok, { quasi = false, onHome, onLeave = null, onMarked = null, onDone = () => {}, after = null }) {
      let calledHome = false;
      let calledLeave = false;
      const leaving = (dur) => {
        if (calledLeave) return;
        calledLeave = true;
        if (onLeave) onLeave(dur);
      };
      const goneHome = (animate) => {
        if (calledHome) return Promise.resolve();
        calledHome = true;
        return Promise.resolve(onHome && onHome(animate));
      };
      if (reduced()) {
        goneHome(true);
        if (after && after.kind === 'word') say(after.text);
        if (after && after.kind === 'record') say('RECORD!');
        onDone();
        return Promise.resolve(false);
      }
      let landed;
      const landedP = new Promise((r) => { landed = r; });
      let marked = false;
      const markDone = () => { if (!marked) { marked = true; if (onMarked) onMarked(); } };
      // Rispondere vince anche sul viaggio di Giallo dopo un cambio di sezione (priorità NAV), e
      // un nuovo cambio di sezione vince sulla risposta. In ogni caso il quiz non resta mai ad
      // aspettare: se l'atto non parte o si chiude, si sblocca tutto (niente segno di Giallo).
      const finish = () => { landed(false); markDone(); leaving(null); goneHome(false); };
      run(async (tok) => {
        tok.finals.push(finish);
        const kind = ok ? 'ok' : 'ko';
        await travel(tok, {
          kind: 'visit', el: box,
          pt: (_, r) => ({ x: r.right - 16 - 7, y: r.top + r.height / 2 }),
        }, { hops: 1, dur: 400, h: 34 });
        landed(true);
        await drawMark(tok, kind);
        markDone();   // solo adesso, a segno finito, si può mostrare la risposta giusta
        if (quasi) {
          say('QUASI', { dur: 800 });
          await done(tok, el.querySelector('.p-mark').animate([
            { transform: 'rotate(0)' }, { transform: 'rotate(-9deg)' }, { transform: 'rotate(8deg)' },
            { transform: 'rotate(-5deg)' }, { transform: 'rotate(0)' },
          ], { duration: 420 }));
        }
        await sleep(tok, ok ? (quasi ? 120 : 330) : 520);
        await undrawMark(tok, kind);
        // Quando riparte verso casa, la scheda sale insieme a lui (stessa durata, stessa andatura).
        const back = ok ? { hops: 2, dur: 330, h: 26 } : { hops: 1, dur: 520, h: 14, land: 0.55 };   // contento / passo pesante
        leaving(back.hops * back.dur);
        await travel(tok, HOME, back);
        await guard(tok, goneHome(true));
        if (after && reactions[after.kind]) await reactions[after.kind](tok, after.text);
      }, act && act.priority === NAV ? NAV : 3).then(finish).then(onDone);
      return landedP;
    },

    /** Appena è libero, saluta con due saltelli e dice «CIAO!». */
    async hello() {
      if (reduced()) { say('CIAO!'); return; }
      for (let i = 0; act && i < 30; i++) await new Promise((r) => setTimeout(r, 200));
      if (act || mode.kind !== 'home') return;
      await run(async (tok) => {
        say('CIAO!', { delay: 60, dur: 1100 });
        await done(tok, hopInPlace(2, 7, 200));
      }, 1);
    },

    /** Finché `promise` non si risolve batte il piede (dopo 1,5 s di attesa). */
    waitFor(promise) {
      if (reduced()) return;
      let over = false;
      promise.then(() => { over = true; }, () => { over = true; });
      setTimeout(() => {
        if (over || act) return;
        run(async (tok) => {
          while (!over) {
            await done(tok, hopInPlace(2, 3, 130));
            if (over) break;
            await sleep(tok, 320);
          }
        }, 0);
      }, 1500);
    },

    /**
     * Si posa accanto a un elemento di un'altra schermata e lo segue mentre la pagina scorre.
     * pt(el, rect) → punto in cui stare; clip: contenitore che scorre; rs: grandezza a riposo.
     */
    perch(target, { pt, clip = null, rs = 1, word = null } = {}) {
      const m = { kind: 'perch', el: target, pt, clip };
      if (trip.active) { trip.dest = { mode: m, rs, word }; return Promise.resolve(); }   // ci va dopo essere passato dalla barra
      if (reduced()) {
        settle();
        mode = m; setRestScale(rs); sync();
        if (word) say(word);
        return Promise.resolve();
      }
      const near = mode.kind === 'perch';
      return run(async (tok) => {
        await travel(tok, m, near ? { hops: 1, dur: 300, h: 14, rs } : { hops: 2, dur: 300, h: 26, rs });
        if (word) await reactions.word(tok, word);
      }, NAV);
    },

    /**
     * Cambio di sezione. Giallo diventa una goccia, cade sulla scheda `tab` della barra e la colora
     * (bar.color) mentre la pod vecchia scola (bar.drain); poi ne esce e va al posto che la nuova
     * schermata gli indica con perch() o goHome() (chiamati subito dopo). Senza un posto (Opzioni)
     * resta seduto sulla pod. Se si cambia di nuovo sezione mentre è ancora in basso, riparte come
     * goccia da dove si trova, o dalla pod in cui si è appena sciolto.
     */
    nav(tab, bar) {
      if (reduced()) { settle(); bar.set(tab.dataset.route); return; }
      const start = here();
      trip.bar = bar;
      trip.replacing = true;            // l'atto che sta per chiudersi non deve sistemare la barra
      const seat = { kind: 'perch', el: tab, pt: () => bar.seat(tab, SIZE) };
      run(async (tok) => {
        trip.replacing = false;
        trip.active = true;
        trip.dest = null;
        tok.finals.push((cancelled) => {
          el.style.opacity = '';
          trip.dissolvedIn = null;
          trip.active = false;
          layer.querySelectorAll('.p-splash').forEach((s) => s.remove());
          if (!cancelled) return;
          if (trip.dest && trip.dest.cancel) trip.dest.cancel();
          if (!trip.replacing) {        // interrotto da altro: tutto subito al suo posto
            bar.finish(tab);
            const d = trip.dest;
            mode = d ? d.mode : seat;
            setRestScale(d ? d.rs : 1);
            sync();
          }
        });
        bar.drain();
        const land = bar.impact(tab);
        await dropTo(tok, { kind: 'visit', el: tab, pt: () => bar.impact(tab) }, start);
        // tocca la barra: si scioglie e la pod si colora partendo da lì
        el.style.opacity = '0';
        trip.dissolvedIn = tab;
        splash(land);
        await guard(tok, bar.color(tab, land));
        await sleep(tok, trip.dest ? 160 : 60);
        // ne esce dall'alto, di nuovo tondo
        mode = { kind: 'visit', el: tab, pt: () => bar.center(tab) };
        sync();
        el.style.opacity = '';
        trip.dissolvedIn = null;
        bar.press();
        if (trip.dest && trip.dest.play) {      // c'è un quadro nuovo da presentare: ci va direttamente dalla pod
          trip.active = false;
          await trip.dest.play(tok);
          return;
        }
        await travel(tok, seat, { hops: 1, dur: 220, h: 10 });
        trip.active = false;
        const d = trip.dest;
        if (!d) return;               // nessun posto nella schermata: resta sulla barra
        await sleep(tok, 100);
        if (d.play) { await d.play(tok); return; }
        await travel(tok, d.mode, { hops: 1, dur: 460, h: 44, rs: d.rs });
        if (d.word) await reactions.word(tok, d.word);
      }, NAV);
    },

    /** Torna a casa (con un balzo) da dove si trova. */
    goHome() {
      if (trip.active) { trip.dest = { mode: HOME, rs: 1, word: null }; return Promise.resolve(); }
      if (mode.kind === 'home') return Promise.resolve();
      if (reduced()) { settle(); mode = HOME; setRestScale(1); sync(); return Promise.resolve(); }
      return run((tok) => travel(tok, HOME, { hops: 2, dur: 320, h: 28 }), NAV);
    },

    /**
     * Quadro nuovo: Giallo lo presenta, sempre, da dovunque si trovi (vedi reveals). Se sta passando
     * dalla barra ci va da lì. Vale false con «riduci movimento»: allora il quadro compare da solo.
     */
    unveil(f, { kind = null, onEnd = null } = {}) {
      if (reduced()) { if (onEnd) onEnd(); return false; }
      const how = kind || Object.keys(reveals)[revealTurn++ % Object.keys(reveals).length];
      let over = false;
      f.classList.add('unveil');
      f.style.clipPath = CLOSED[how];
      const clear = () => {
        if (over) return;
        over = true;
        f.getAnimations().filter((a) => a.effect && a.effect.getKeyframes().some((k) => k.clipPath)).forEach((a) => a.cancel());
        f.style.clipPath = '';
        f.classList.remove('unveil');
        if (onEnd) onEnd();
      };
      const play = async (tok) => {
        tok.finals.push(clear);
        await reveals[how](tok, f);
        clear();
        await travel(tok, HOME, { hops: 2, dur: 300, h: 22 });
      };
      if (trip.active) trip.dest = { mode: HOME, rs: 1, word: null, play, cancel: clear };
      else run(play, 1, { force: true });
      return true;
    },

    /**
     * Vista a tutto schermo: Giallo scende sulla cornice e ci si spalma tutto intorno (`gold` sono i
     * due tratti, dal centro in alto a quello in basso). Alla chiusura si raccoglie e torna a casa.
     * Restituisce la funzione da chiamare alla chiusura: dà una promessa, risolta quando la cornice
     * gialla si è raccolta.
     */
    spread(frame, gold) {
      const show = (v) => gold.forEach((p) => { p.style.visibility = v ? 'visible' : ''; p.style.strokeDashoffset = v ? '0' : ''; });
      if (reduced()) { show(true); return () => { show(false); return Promise.resolve(); }; }
      let close;
      const closing = new Promise((r) => { close = r; });
      let gathered;
      const gatheredP = new Promise((r) => { gathered = r; });
      let closed = false;
      let spreading = false;
      let last = { ...base };
      const top = {
        kind: 'visit', el: document.documentElement,
        pt: () => {
          const r = frame.getBoundingClientRect();
          if (r.width) last = { x: r.left + r.width / 2, y: Math.max(-SIZE, r.top - 1.5) };
          return last;
        },
      };
      const draw = (from, to, dur, easing) => Promise.all(gold.map((p) => p.animate(
        [{ strokeDashoffset: from }, { strokeDashoffset: to }], { duration: dur, easing, fill: 'forwards' },
      ).finished.catch(() => {})));
      run(async (tok) => {
        layer.classList.add('above');
        tok.finals.push(() => {
          layer.classList.remove('above');
          el.style.opacity = '';
          gold.forEach((p) => p.getAnimations().forEach((a) => a.cancel()));
          show(false);
          gathered();
        });
        await travel(tok, top, { hops: 1, dur: 460, h: 18, land: 0.5 });
        if (!closed) {
          // si schiaccia sul bordo e scorre ai due lati finché le due metà si incontrano in basso
          gold.forEach((p) => { p.style.visibility = 'visible'; });
          el.animate([{ transform: 'none', opacity: 1 }, { transform: 'scale(2.6, .3)', opacity: 1, offset: 0.7 }, { transform: 'scale(3.4, .27)', opacity: 0 }],
            { duration: 200, easing: 'ease-out', fill: 'forwards' });
          spreading = true;
          await guard(tok, Promise.race([draw(1, 0, 620, 'cubic-bezier(.35,0,.25,1)'), closing]));
          await guard(tok, closing);
          // Il filo risale dai due lati e lui si gonfia man mano che gli torna addosso.
          const from = parseFloat(getComputedStyle(gold[0]).strokeDashoffset) || 0;
          const G = Math.round(160 + 360 * (1 - from));
          draw(from, 1, G, 'cubic-bezier(.45,0,.8,.55)').then(() => { show(false); gathered(); });
          el.getAnimations().forEach((a) => a.cancel());
          await done(tok, el.animate([
            { transform: 'scale(3.2, .28)', opacity: 0 },
            { transform: 'scale(3, .32)', opacity: 1, offset: 0.12 },
            { transform: 'scale(2.3, .62)', offset: 0.6, easing: 'ease-in' },
            { transform: 'scale(1.5, 1.3)', opacity: 1 },
          ], { duration: G, easing: 'linear' }));
          await done(tok, body([                  // tutto intero: traballa come gelatina
            { t: 0, sx: 1.5, sy: 1.3, easing: 'ease-out' },
            { t: 110, y: -3, sx: 0.82, sy: 1.42, easing: 'ease-in-out' },
            { t: 230, sx: 1.28, sy: 0.8, easing: 'ease-in-out' },
            { t: 330, sx: 0.94, sy: 1.07, easing: 'ease-in-out' },
            { t: 410 },
          ], 410));
        }
        gathered();
        // si carica e vola a casa come una goccia, con un atterraggio morbido
        await done(tok, body([{ t: 0 }, { t: 130, y: 2, sx: 1.4, sy: 0.62, easing: 'ease-out' }, { t: 170, y: 2, sx: 1.4, sy: 0.62 }], 170));
        await dropTo(tok, HOME, here());
        await done(tok, body([
          { t: 0, sx: 1.3, sy: 0.74, easing: 'ease-out' }, { t: 100, y: -3, sx: 0.88, sy: 1.14, easing: 'ease-in' },
          { t: 200, sx: 1.14, sy: 0.87, easing: 'ease-out' }, { t: 290 },
        ], 290));
      }, NAV, { sticky: true });
      return () => { closed = true; close(); if (!spreading) gathered(); return gatheredP; };
    },

    /** Un gesto a riposo, se non sta facendo altro: a volte uno piccolo, a volte una scena. */
    idle(name = null) {
      if (reduced() || act || mode.kind !== 'home') return Promise.resolve(false);
      if (name && scenes[name]) return run((tok) => scenes[name](tok), 0);
      if (Math.random() < 0.7) {   // di solito una scena, a volte un gesto piccolo
        // mai la stessa scena due volte di fila
        const choices = Object.keys(scenes).filter((s) => s !== lastScene && sceneFits(s));
        if (choices.length > 0) {
          const pick = choices[Math.floor(Math.random() * choices.length)];
          lastScene = pick;
          return run((tok) => scenes[pick](tok), 0);
        }
      }
      const g = IDLE[Math.floor(Math.random() * IDLE.length)];
      return run((tok) => done(tok, g()), 0);
    },
    scenes: Object.keys(scenes),

    /**
     * Gesti a riposo dopo un po' che non si tocca nulla; canIdle() dice se è il momento.
     */
    startIdle(canIdle) {
      let lastInput = Date.now();
      let lastIdle = 0;
      const touch = () => { lastInput = Date.now(); };
      document.addEventListener('pointerdown', touch, true);
      document.addEventListener('keydown', touch, true);
      setInterval(() => {
        const now = Date.now();
        if (now - lastInput < IDLE_AFTER || now - lastIdle < IDLE_EVERY) return;
        if (document.hidden || !canIdle()) return;
        if (document.activeElement && /^(INPUT|TEXTAREA)$/.test(document.activeElement.tagName)) return;
        lastIdle = now;
        api.idle();
      }, 2000);
    },

    reactions: Object.keys(reactions),
    /** Solo per la pagina di prova: fa partire una reazione. */
    react(kind, text) { return run(async (tok) => { await comeBack(tok); await reactions[kind](tok, text); }, 1); },
  };

  document.addEventListener('visibilitychange', () => { if (document.hidden && !(act && act.sticky)) settle({ snap: true }); });
  sync();
  return api;
}
