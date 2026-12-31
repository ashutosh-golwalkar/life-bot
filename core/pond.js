// The koi pond: an animated scene for the top of Home and Quest Today (Pond look).
// mountPond(el, { pads, onPad }) draws into el and keeps animating while el is on screen.
//   pads: [{ id, label, done }]: one lily pad each; done pads carry a lotus flower.
//   onPad(id): called when a pad is tapped.
// Returns { update(pads), destroy() }. With reduced motion it draws one still frame.

const TAU = Math.PI * 2;
const rnd = seed => () => { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; };

// Water colours by time of day: [deep, mid, light, glow]
function palette(h = new Date().getHours()) {
  if (h < 5 || h >= 21) return { deep: '#0b1a2e', mid: '#15304d', light: '#2a4f72', glow: 'rgba(255,196,110,.30)', night: true };
  if (h < 8) return { deep: '#2b2d4f', mid: '#5a5878', light: '#c9a7b4', glow: 'rgba(255,190,160,.35)' };
  if (h < 17) return { deep: '#16465a', mid: '#2c7189', light: '#7fc1cf', glow: 'rgba(255,255,230,.28)' };
  return { deep: '#1d2847', mid: '#3d4d77', light: '#c58f86', glow: 'rgba(255,170,120,.32)' };
}

const KOI = [
  { body: '#f28a2e', spots: '#fff4e6' }, { body: '#fff4ea', spots: '#e8532b' }, { body: '#f6c445', spots: '#f28a2e' },
  { body: '#fbfbf8', spots: '#1e1e22' }, { body: '#e8532b', spots: '#fff4ea' }, { body: '#f2a25c', spots: '#fbfbf8' },
];

export function mountPond(el, opts = {}) {
  const cv = document.createElement('canvas');
  cv.className = 'pond-cv';
  cv.setAttribute('aria-hidden', 'true');
  el.prepend(cv);
  const g = cv.getContext('2d');
  const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
  let W = 0, H = 0, dpr = 1, raf = 0, alive = true, pads = [], layout = [], last = 0, t0 = performance.now();
  const ripples = [], pal = palette();
  const R = rnd(7);
  const fish = KOI.map((c, i) => ({ ...c, x: R(), y: R(), a: R() * TAU, v: 0.018 + R() * 0.012, turn: 0, len: 0.9 + R() * 0.35, ph: R() * TAU, spot: R() }));
  const motes = Array.from({ length: 26 }, () => ({ x: R(), y: R(), r: 0.6 + R() * 1.6, ph: R() * TAU }));
  const bushes = [[0, 0.9, 1.1], [0.07, 1.05, 0.8], [1, 0.95, 1.2], [0.94, 0.05, 0.75], [0.02, 0.02, 0.6], [0.55, 1.08, 0.7]];

  function place() {
    // lily pads spread across the pond without overlapping (seeded, so they don't jump around)
    const r = rnd(pads.length * 31 + 3), out = [];
    const size = Math.max(18, Math.min(34, Math.min(W, H * 1.8) / (5 + pads.length * 0.35)));
    for (let i = 0; i < pads.length; i++) {
      let best = null;
      for (let k = 0; k < 40; k++) {
        const p = { x: 0.12 + r() * 0.76, y: 0.4 + r() * 0.42 };
        const d = Math.min(1e9, ...out.map(q => Math.hypot((q.x - p.x) * W, (q.y - p.y) * H)));
        if (!best || d > best.d) best = { ...p, d };
        if (d > size * 2.6) break;
      }
      out.push({ x: best.x, y: best.y, r: size * (0.85 + r() * 0.3), rot: r() * TAU, ph: r() * TAU });
    }
    layout = out;
  }
  function resize() {
    const b = el.getBoundingClientRect();
    dpr = Math.min(2, devicePixelRatio || 1);
    W = b.width; H = b.height;
    cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr);
    cv.style.width = W + 'px'; cv.style.height = H + 'px';
    place(); if (still) draw(0);
  }

  function water(t) {
    const gr = g.createLinearGradient(0, 0, W * 0.3, H);
    gr.addColorStop(0, pal.light); gr.addColorStop(0.45, pal.mid); gr.addColorStop(1, pal.deep);
    g.fillStyle = gr; g.fillRect(0, 0, W, H);
    // soft light from the top-left
    const lg = g.createRadialGradient(W * 0.18, -H * 0.1, 0, W * 0.18, -H * 0.1, W * 0.8);
    lg.addColorStop(0, pal.glow); lg.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = lg; g.fillRect(0, 0, W, H);
    // caustic shimmer
    g.save(); g.globalAlpha = 0.07; g.strokeStyle = '#fff'; g.lineWidth = 1.2;
    for (let i = 0; i < 9; i++) {
      g.beginPath();
      const y0 = (i / 9) * H + Math.sin(t * 0.0004 + i) * 8;
      for (let x = 0; x <= W; x += 12) g.lineTo(x, y0 + Math.sin(x * 0.03 + t * 0.0012 + i * 1.7) * 5 + Math.sin(x * 0.011 - t * 0.0007) * 7);
      g.stroke();
    }
    g.restore();
  }
  function koi(f, t, dt) {
    if (!still) {
      // wander, and turn back from the edges
      f.turn += (Math.random() - 0.5) * 0.02 * dt;
      f.turn *= 0.96;
      const ex = f.x < 0.08 ? 1 : f.x > 0.92 ? -1 : 0, ey = f.y < 0.1 ? 1 : f.y > 0.9 ? -1 : 0;
      if (ex || ey) { const want = Math.atan2(ey, ex); let d = want - f.a; d = Math.atan2(Math.sin(d), Math.cos(d)); f.turn += d * 0.004 * dt; }
      f.a += f.turn * 0.05 * dt;
      f.x += Math.cos(f.a) * f.v * dt * 0.016 * (H / W);
      f.y += Math.sin(f.a) * f.v * dt * 0.016;
    }
    const s = Math.max(9, Math.min(16, W / 34)) * f.len, wag = Math.sin(t * 0.008 + f.ph) * 0.35;
    g.save(); g.translate(f.x * W, f.y * H); g.rotate(f.a);
    // shadow
    g.fillStyle = 'rgba(0,0,0,.18)'; g.beginPath(); g.ellipse(3, 5, s * 1.3, s * 0.45, 0, 0, TAU); g.fill();
    // tail
    g.save(); g.translate(-s * 1.05, 0); g.rotate(wag);
    g.fillStyle = f.body; g.globalAlpha = 0.85;
    g.beginPath(); g.moveTo(0, 0); g.quadraticCurveTo(-s * 0.6, -s * 0.55, -s * 0.95, -s * 0.5); g.quadraticCurveTo(-s * 0.6, 0, -s * 0.95, s * 0.5); g.quadraticCurveTo(-s * 0.6, s * 0.55, 0, 0); g.fill();
    g.restore(); g.globalAlpha = 1;
    // fins
    g.fillStyle = f.body; g.globalAlpha = 0.7;
    for (const side of [-1, 1]) { g.beginPath(); g.ellipse(s * 0.25, side * s * 0.38, s * 0.32, s * 0.12, side * (0.7 + wag * 0.4), 0, TAU); g.fill(); }
    g.globalAlpha = 1;
    // body
    g.beginPath(); g.moveTo(s * 1.2, 0);
    g.bezierCurveTo(s * 1.1, -s * 0.42, -s * 0.4, -s * 0.38, -s * 1.1, 0);
    g.bezierCurveTo(-s * 0.4, s * 0.38, s * 1.1, s * 0.42, s * 1.2, 0);
    g.fillStyle = f.body; g.fill();
    // spots
    g.save(); g.clip(); g.fillStyle = f.spots;
    g.beginPath(); g.ellipse(s * (0.1 + f.spot * 0.4), -s * 0.12, s * 0.32, s * 0.2, 0.4, 0, TAU); g.fill();
    g.beginPath(); g.ellipse(-s * 0.45, s * 0.1, s * 0.22, s * 0.14, -0.3, 0, TAU); g.fill();
    g.restore();
    g.restore();
  }
  function pad(p, d, t) {
    const bob = still ? 0 : Math.sin(t * 0.0011 + p.ph) * 1.5;
    const x = p.x * W, y = p.y * H + bob, r = p.r;
    g.save(); g.translate(x, y);
    g.fillStyle = 'rgba(0,0,0,.2)'; g.beginPath(); g.ellipse(3, 5, r, r * 0.92, 0, 0, TAU); g.fill();
    g.rotate(p.rot + (still ? 0 : Math.sin(t * 0.0005 + p.ph) * 0.05));
    // leaf with a notch
    const lg = g.createRadialGradient(-r * 0.3, -r * 0.3, r * 0.1, 0, 0, r);
    lg.addColorStop(0, d.done ? '#7fc98c' : '#6aa97a'); lg.addColorStop(1, d.done ? '#3f8a5a' : '#2f6b4a');
    g.fillStyle = lg; g.beginPath(); g.moveTo(0, 0); g.arc(0, 0, r, 0.28, TAU - 0.28); g.closePath(); g.fill();
    g.strokeStyle = 'rgba(20,60,40,.45)'; g.lineWidth = 1;
    for (let i = 1; i < 8; i++) { const a = 0.28 + i * (TAU - 0.56) / 8; g.beginPath(); g.moveTo(0, 0); g.lineTo(Math.cos(a) * r * 0.85, Math.sin(a) * r * 0.85); g.stroke(); }
    g.restore();
    if (d.done) lotus(x, y, r * 0.62, t, p.ph);
    else { g.fillStyle = 'rgba(255,255,255,.55)'; g.beginPath(); g.arc(x, y, Math.max(2.5, r * 0.12), 0, TAU); g.fill(); }
  }
  function lotus(x, y, r, t, ph) {
    const open = still ? 1 : 0.92 + Math.sin(t * 0.002 + ph) * 0.08;
    g.save(); g.translate(x, y);
    const ring = (n, len, wid, off, c1, c2) => {
      for (let i = 0; i < n; i++) {
        const a = off + i * TAU / n; g.save(); g.rotate(a);
        const pg = g.createLinearGradient(0, 0, len * r * open, 0); pg.addColorStop(0, c1); pg.addColorStop(1, c2);
        g.fillStyle = pg; g.beginPath(); g.ellipse(len * r * open * 0.5, 0, len * r * open * 0.5, wid * r, 0, 0, TAU); g.fill(); g.restore();
      }
    };
    ring(8, 1.0, 0.28, 0, '#f6c9d6', '#fde9ef');
    ring(8, 0.75, 0.24, TAU / 16, '#f2a7bd', '#fbd5e0');
    ring(6, 0.48, 0.2, 0.2, '#ee93ad', '#f8c3d2');
    g.fillStyle = '#f6c445'; g.beginPath(); g.arc(0, 0, r * 0.2, 0, TAU); g.fill();
    g.restore();
  }
  function edges() {
    for (const [bx, by, s] of bushes) {
      const x = bx * W, y = by * H, rr = Math.min(W, H) * 0.16 * s;
      g.fillStyle = 'rgba(25,70,45,.9)';
      for (let i = 0; i < 7; i++) { const a = i * 0.9; g.beginPath(); g.ellipse(x + Math.cos(a) * rr * 0.6, y + Math.sin(a) * rr * 0.5, rr * 0.55, rr * 0.35, a, 0, TAU); g.fill(); }
      g.fillStyle = 'rgba(70,130,80,.9)';
      for (let i = 0; i < 5; i++) { const a = i * 1.3 + 0.4; g.beginPath(); g.ellipse(x + Math.cos(a) * rr * 0.45, y + Math.sin(a) * rr * 0.35, rr * 0.35, rr * 0.18, a, 0, TAU); g.fill(); }
      const fl = ['#b9a2e8', '#f4b6c8', '#9cc3f0'];
      for (let i = 0; i < 6; i++) { const a = i * 1.1 + bx * 3; g.fillStyle = fl[i % 3]; g.beginPath(); g.arc(x + Math.cos(a) * rr * 0.5, y + Math.sin(a) * rr * 0.38, rr * 0.08, 0, TAU); g.fill(); }
    }
  }
  function draw(t) {
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    const dt = Math.min(48, t - last || 16); last = t;
    water(t);
    for (const f of fish) koi(f, t, dt);
    layout.forEach((p, i) => pads[i] && pad(p, pads[i], t));
    // ripples from taps
    for (let i = ripples.length - 1; i >= 0; i--) {
      const rp = ripples[i], k = (t - rp.t) / 900; if (k > 1) { ripples.splice(i, 1); continue; }
      g.strokeStyle = `rgba(255,255,255,${0.5 * (1 - k)})`; g.lineWidth = 2;
      g.beginPath(); g.arc(rp.x, rp.y, 6 + k * 40, 0, TAU); g.stroke();
    }
    if (pal.night) for (const m of motes) { g.fillStyle = `rgba(255,220,140,${0.35 + 0.35 * Math.sin(t * 0.002 + m.ph)})`; g.beginPath(); g.arc(m.x * W, m.y * H * 0.7, m.r, 0, TAU); g.fill(); }
    edges();
    // fade to the page at the bottom so text on top stays readable
    const fade = g.createLinearGradient(0, 0, 0, H * 0.45);
    fade.addColorStop(0, 'rgba(6,14,22,.45)'); fade.addColorStop(1, 'rgba(6,14,22,0)');
    g.fillStyle = fade; g.fillRect(0, 0, W, H * 0.45);
  }
  function loop(t) {
    if (!alive) return;
    if (!el.isConnected) { if ((el.__gone = (el.__gone || 0) + 1) > 30) { destroy(); return; } } else el.__gone = 0;
    if (!document.hidden) draw(t - t0);
    raf = requestAnimationFrame(loop);
  }
  cv.addEventListener('click', e => {
    const b = cv.getBoundingClientRect(), x = e.clientX - b.left, y = e.clientY - b.top;
    ripples.push({ x, y, t: performance.now() - t0 });
    if (still) draw(performance.now() - t0);
    const i = layout.findIndex(p => Math.hypot(p.x * W - x, p.y * H - y) < p.r * 1.15);
    if (i >= 0 && pads[i] && opts.onPad) setTimeout(() => opts.onPad(pads[i].id), 120);
  });
  const ro = new ResizeObserver(resize); ro.observe(el);
  function update(list) { const n = pads.length; pads = (list || []).slice(0, 12); if (pads.length !== n) place(); if (still) draw(0); }
  function destroy() { alive = false; cancelAnimationFrame(raf); ro.disconnect(); }
  update(opts.pads);
  resize();
  if (!still) raf = requestAnimationFrame(loop);
  return { update, destroy, alive: () => alive };
}

// Keep one pond alive across re-renders, so the fish don't jump back to the start on every tap.
// slot: an element to replace; key: which pond ('home', 'quest'); cls: classes for the pond box;
// html: text drawn over the water; pads/onPad as in mountPond.
const kept = {};
export function pondInto(slot, key, { cls = 'pond-hero', html = '', pads = [], onPad } = {}) {
  let k = kept[key];
  if (!k || !k.api.alive()) {
    if (k) k.api.destroy();
    const box = document.createElement('div');
    box.className = cls;
    box.innerHTML = '<div class="pond-ov"></div>';
    const opts = { pads, onPad: id => k.onPad?.(id) };
    k = kept[key] = { box, onPad, fresh: true };
    slot.replaceWith(box);
    k.api = mountPond(box, opts);
  } else {
    slot.replaceWith(k.box);
    k.box.className = cls;
    k.api.update(pads);
  }
  k.onPad = onPad; k.fresh = false;
  k.box.querySelector('.pond-ov').innerHTML = html;
  return k.box;
}
