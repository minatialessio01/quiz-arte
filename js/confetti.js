// Coriandoli: pezzetti di carta che partono da un punto (Giallo), salgono, rallentano e cadono ondeggiando.
// Sono solo rettangoli e strisce: il tondo è riservato a Giallo.

const GRAVITY = 640;   // px/s²
const DRAG = 2.1;      // 1/s: la carta si ferma presto e poi scende piano
const LIFE = 3.2;      // s

/** layer: elemento a tutto schermo in cui disegnarli, sotto Giallo. */
export function confetti(layer, { x, y, colors, count = 80, power = 1 }) {
  const canvas = document.createElement('canvas');
  const W = window.innerWidth;
  const H = window.innerHeight;
  const k = Math.min(2, window.devicePixelRatio || 1);
  canvas.width = W * k;
  canvas.height = H * k;
  canvas.className = 'confetti';
  layer.prepend(canvas);
  const c = canvas.getContext('2d');
  const rnd = (a, b) => a + Math.random() * (b - a);
  const bits = Array.from({ length: count }, (_, i) => {
    const a = rnd(-Math.PI * 0.96, -Math.PI * 0.04);     // a ventaglio verso l'alto
    const v = rnd(260, 1250) * power;
    const strip = i % 4 === 0;
    return {
      x, y, vx: Math.cos(a) * v * 0.72, vy: Math.sin(a) * v,
      w: strip ? 2.6 : rnd(5, 8), h: strip ? rnd(11, 16) : rnd(6, 10),
      r: rnd(0, 6.3), vr: rnd(-7, 7), flip: rnd(0, 6.3), vf: rnd(6, 13), sway: rnd(14, 46), ph: rnd(0, 6.3),
      color: colors[i % colors.length], life: rnd(LIFE * 0.7, LIFE),
    };
  });
  const t0 = performance.now();
  let last = t0;
  function step(now) {
    const t = Math.max(0, now - t0) / 1000;
    const dt = Math.min(0.04, Math.max(0, now - last) / 1000);
    last = now;
    c.setTransform(k, 0, 0, k, 0, 0);
    c.clearRect(0, 0, W, H);
    let alive = false;
    for (const b of bits) {
      if (t > b.life || b.y > H + 20) continue;
      alive = true;
      b.vx -= b.vx * DRAG * dt;
      b.vy += (GRAVITY - b.vy * DRAG) * dt;
      b.x += (b.vx + Math.sin(b.ph + t * 4) * b.sway) * dt;
      b.y += b.vy * dt;
      b.r += b.vr * dt;
      c.save();
      c.globalAlpha = Math.min(1, (b.life - t) / 0.5);
      c.translate(b.x, b.y);
      c.rotate(b.r);
      c.scale(1, Math.cos(b.flip + t * b.vf));           // si gira su sé stesso, come un foglietto
      c.fillStyle = b.color;
      c.fillRect(-b.w / 2, -b.h / 2, b.w, b.h);
      c.restore();
    }
    if (alive && canvas.isConnected) requestAnimationFrame(step); else canvas.remove();
  }
  requestAnimationFrame(step);
}
