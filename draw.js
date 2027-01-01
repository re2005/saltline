// Saltline: the illustrated view, used when a browser cannot run the 3D one. Reads the run from sim.js, never changes it.
(function (root) {
  'use strict';
  const S = root.Sim, TAU = Math.PI * 2;
  const lerp = (a, b, t) => a + (b - a) * t;
  const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v));
  const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
  const hash = (n) => { const s = Math.sin(n * 127.1 + 311.7) * 43758.5453; return s - Math.floor(s); };

  // ---- Colour: three times of day, blended by how far along the course you are ----------------------------
  const [CANNERY, PIER] = [S.zones[1].x, S.zones[2].x];
  const PALS = [
    { top: '#16779f', mid: '#79cdc9', low: '#ffedb8', sun: '#fffbe6', seaA: '#8fd6c6', seaB: '#14607c', far: '#86bdb4', hill: '#5f9a7c', near: '#3d7a55', lit: '#c9dc86', wall: '#f7edd6', shade: '#8fa9a6', roof: '#48677c', dark: '#16323c', soil: '#9a6240', deep: '#4a2b2b', path: '#e0b077', grass: '#77a845', wood: '#b98350', woodD: '#6b4130', win: '#5f8794', cloud: '#fffaf0', cloudD: '#a9d6d4' },
    { top: '#2c5b8c', mid: '#ef8d74', low: '#ffd791', sun: '#fff0c0', seaA: '#f2ab84', seaB: '#1f5570', far: '#a97f8f', hill: '#7d5b7a', near: '#5a3f5c', lit: '#ffb577', wall: '#d9785a', shade: '#87445a', roof: '#3f3a5a', dark: '#241a33', soil: '#83554c', deep: '#35202f', path: '#d8a183', grass: '#8b8a4a', wood: '#b06f4c', woodD: '#5d3336', win: '#ffd98a', cloud: '#ffd2b0', cloudD: '#b76a7e' },
    { top: '#0e1440', mid: '#5b3b86', low: '#ff8a70', sun: '#ffd2a0', seaA: '#c0637f', seaB: '#101f4a', far: '#57407f', hill: '#37306a', near: '#231f50', lit: '#ff9b86', wall: '#4b4a86', shade: '#2b2a5e', roof: '#1c1b46', dark: '#0b0c28', soil: '#3c305e', deep: '#15123a', path: '#8f7bb0', grass: '#3f5a6a', wood: '#8a5c6b', woodD: '#3a2748', win: '#ffdf94', cloud: '#a8638f', cloudD: '#3b2f70' },
  ].map((p) => Object.fromEntries(Object.entries(p).map(([k, v]) => [k, [1, 3, 5].map((i) => parseInt(v.slice(i, i + 2), 16))])));
  const dayAt = (x) => smooth(CANNERY - 90, CANNERY + 50, x) + smooth(PIER - 110, PIER + 50, x);
  const css = (c, a = 1) => `rgba(${c[0] | 0},${c[1] | 0},${c[2] | 0},${a})`;
  const mix = (a, b, t) => a.map((v, i) => lerp(v, b[i], t));
  const pal = {}; // css strings for this frame
  const raw = {}; // the same as numbers
  let palKey = null;
  const setPalette = (x) => {
    const d = dayAt(x), key = Math.round(d * 400);
    if (key === palKey) return;
    palKey = key;
    const i = Math.min(1, d | 0), t = d - i;
    for (const k in PALS[0]) { raw[k] = mix(PALS[i][k], PALS[i + 1][k], t); pal[k] = css(raw[k]); }
    pal.night = clamp(d - 1);
    pal.day = d;
  };

  // ---- Canvas and camera --------------------------------------------------------------------------------
  let canvas, c, W = 1, H = 1, ppm = 80, time = 0, calm = false, glow;
  const cam = { x: 3, y: 37.4, off: 0, last: 3, level: 37.4, fx: 0.62, zoom: 1.2, shake: 0 };
  const X = (x) => (x - cam.x) * ppm + W * cam.fx;
  const track = () => H * (H > W ? 0.6 : 0.73); // upright phones: clear of the touch buttons
  const Y = (y) => track() - (y - cam.y) * ppm;

  const offscreen = (w, h, draw) => { const o = document.createElement('canvas'); o.width = w; o.height = h; draw(o.getContext('2d')); return o; };
  const init = (el, film) => {
    canvas = el; c = el.getContext('2d', { alpha: false });
    // Grain and vignette sit in a CSS layer above the canvas: repainting them every frame cost more than the whole scene.
    const grain = offscreen(160, 160, (g) => {
      const d = g.createImageData(160, 160);
      for (let i = 0; i < d.data.length; i += 4) { const v = Math.random() * 255; d.data[i] = d.data[i + 1] = d.data[i + 2] = v; d.data[i + 3] = 13; }
      g.putImageData(d, 0, 0);
    });
    film.style.backgroundImage = `url(${grain.toDataURL()}), radial-gradient(ellipse at 50% 50%, rgba(20,14,40,0) 52%, rgba(20,14,40,.45) 100%)`;
    glow = offscreen(128, 128, (g) => {
      const r = g.createRadialGradient(64, 64, 0, 64, 64, 64);
      r.addColorStop(0, 'rgba(255,226,160,1)'); r.addColorStop(0.15, 'rgba(255,200,120,.55)'); r.addColorStop(1, 'rgba(255,150,90,0)');
      g.fillStyle = r; g.fillRect(0, 0, 128, 128);
    });
    resize();
  };
  const resize = () => {
    const b = canvas.getBoundingClientRect();
    // shortcut: capped at 2560 px wide, raise it if 4K screens with fast GPUs matter
    const k = Math.min(root.devicePixelRatio || 1, 2560 / Math.max(1, b.width));
    W = canvas.width = Math.max(1, Math.round(b.width * k)); H = canvas.height = Math.max(1, Math.round(b.height * k));
  };
  const addGlow = (x, y, r, a) => { c.globalAlpha = a; c.drawImage(glow, x - r, y - r, r * 2, r * 2); c.globalAlpha = 1; };
  const grad = (y0, y1, ...stops) => { const g = c.createLinearGradient(0, y0, 0, y1); stops.forEach((s, i) => g.addColorStop(i / (stops.length - 1), s)); return g; };
  const poly = (pts, fill) => { c.beginPath(); pts.forEach(([x, y], i) => (i ? c.lineTo(x, y) : c.moveTo(x, y))); c.closePath(); if (fill) { c.fillStyle = fill; c.fill(); } };
  const rect = (x, y, w, h, fill) => { c.fillStyle = fill; c.fillRect(x, y, w, h); };
  const disc = (x, y, r, fill) => { c.beginPath(); c.arc(x, y, r, 0, TAU); c.fillStyle = fill; c.fill(); };

  // ---- Course shapes the drawing needs ------------------------------------------------------------------
  const baseDecks = S.decks.filter((d) => d.kind === 'ramp' || d.kind === 'dock').map((d) => ({ ...d, y: Math.min(S.height(d.a), S.height(d.b)) }));
  const base = (x) => { const d = baseDecks.find((k) => x >= k.a && x <= k.b); return d ? d.y : S.height(x); };
  const levelAround = (x) => { let s = 0; for (let i = -4; i <= 4; i++) s += Math.max(S.height(x + i * 4), base(x + i * 4)); return s / 9; };
  const inWater = (x) => S.waters.find((w) => x > w.a && x < w.b);

  // ---- Sky and sea --------------------------------------------------------------------------------------
  const horizon = () => track() - H * (H > W ? 0.16 : 0.23);
  const sunAt = () => [W * (0.8 - 0.05 * pal.day), lerp(H * 0.16, horizon() - H * 0.03, clamp(pal.day / 1.7))];
  const sky = () => {
    const hy = horizon();
    rect(0, 0, W, hy + 2, grad(0, hy, pal.top, pal.mid, pal.low));
    if (pal.night > 0.05) {
      c.fillStyle = '#fff';
      for (let i = 0; i < 90; i++) {
        c.globalAlpha = pal.night * (0.35 + 0.5 * hash(i + 9) + 0.15 * Math.sin(time * 2 + i));
        const s = H * (0.0012 + 0.0016 * hash(i * 3)), y = hash(i * 7.7) ** 1.6 * hy * 0.75;
        c.fillRect(hash(i * 1.3) * W, y, s, s);
      }
      c.globalAlpha = 1;
    }
    const [sx, sy] = sunAt(), r = H * lerp(0.05, 0.085, clamp(pal.day / 2));
    const g = c.createRadialGradient(sx, sy, r * 0.5, sx, sy, H * 0.75);
    g.addColorStop(0, css(raw.sun, 0.85)); g.addColorStop(0.2, css(raw.low, 0.4)); g.addColorStop(1, css(raw.low, 0));
    rect(0, 0, W, hy, g);
    disc(sx, sy, r, pal.sun);
    for (let i = 0; i < 9; i++) {
      const span = W * 1.5, u = H * (0.05 + 0.05 * hash(i + 40));
      const x = ((((hash(i * 5.1) * span - cam.x * H * 0.0017 - time * H * 0.004) % span) + span) % span) - W * 0.25;
      cloud(x, hy * (0.16 + 0.62 * hash(i * 2.9)), u, i);
    }
  };
  const cloud = (x, y, u, seed) => {
    c.beginPath();
    for (let k = 0; k < 6; k++) {
      const px = x + (k - 2.5) * u * 1.05, s = u * (0.5 + 0.75 * hash(seed * 9 + k)) * (1 - Math.abs(k - 2.5) * 0.22);
      c.moveTo(px + s * 1.5, y); c.ellipse(px, y, s * 1.5, s, 0, Math.PI, TAU);
    }
    c.fillStyle = grad(y - u * 1.1, y, css(raw.cloud, 0.9), css(raw.cloudD, 0.35)); c.fill();
  };
  const sea = () => {
    const hy = horizon(), [sx] = sunAt();
    rect(0, hy, W, H - hy, grad(hy, H, pal.seaA, pal.seaB, pal.seaB));
    c.fillStyle = css(raw.sun, 1);
    for (let i = 0; i < 80; i++) {
      const q = hash(i * 3.3) ** 1.5, y = hy + 2 + q * H * 0.3, spread = W * (0.03 + 0.25 * q);
      c.globalAlpha = 0.65 * Math.max(0, Math.sin(time * (0.8 + hash(i)) + i * 2.1)) * (1 - q * 0.6);
      const w = H * (0.008 + 0.05 * q) * (0.5 + hash(i + 5));
      c.fillRect(sx + (hash(i * 1.9) - 0.5) * 2 * spread - w / 2, y, w, Math.max(1, H * 0.0018 * (1 + q * 2)));
    }
    c.globalAlpha = 1;
    for (let i = 0; i < 5; i++) {
      const p = 0.05, bx = W / 2 + (i * 260 + 60 - cam.x) * ppm * p, u = ppm * 0.16;
      if (bx > -u * 6 && bx < W + u * 6) sail(bx, hy + H * 0.022 + Math.sin(time + i) * u * 0.05, u);
    }
  };
  const sail = (x, y, u) => {
    poly([[x - u * 1.6, y - u * 0.5], [x + u * 1.8, y - u * 0.5], [x + u * 1.1, y], [x - u * 1.2, y]], pal.dark);
    poly([[x, y - u * 4.6], [x, y - u * 0.8], [x - u * 1.5, y - u * 0.8]], pal.wall);
    poly([[x + u * 0.15, y - u * 4], [x + u * 0.15, y - u * 0.8], [x + u * 1.6, y - u * 0.8]], pal.shade);
  };

  // ---- Parallax land ------------------------------------------------------------------------------------
  const land = (p, baseY, unit, rise, fill, edge, bottom = H) => {
    const u = ppm * unit, at = (sx) => cam.x + (sx - W * 0.5) / (ppm * p), n = 90;
    const bob = (cam.y - cam.level) * ppm * p * 0.6;
    const top = (x) => baseY + bob - rise(x) * u;
    c.beginPath(); c.moveTo(-4, bottom);
    for (let i = 0; i <= n; i++) { const sx = (i / n) * (W + 8) - 4; c.lineTo(sx, Math.min(bottom, top(at(sx)))); }
    c.lineTo(W + 4, bottom); c.closePath(); c.fillStyle = fill; c.fill();
    if (edge) { c.lineWidth = Math.max(1, H * 0.003); c.strokeStyle = edge; c.stroke(); }
    return { sx: (x) => W * 0.5 + (x - cam.x) * ppm * p, top, u };
  };
  const onLand = (layer, list, span) => { for (const o of list) { const sx = layer.sx(o.x); if (sx > -span * layer.u && sx < W + span * layer.u) SCENERY[o.kind](sx, layer.top(o.x), layer.u * o.s, o); } };

  const SCENERY = {
    lighthouse(x, y, u) {
      const t = u * 1.5, h = u * 13;
      c.fillStyle = pal.shade; c.beginPath(); c.ellipse(x, y + u * 0.2, u * 5, u * 0.9, 0, 0, TAU); c.fill();
      SCENERY.cottage(x - u * 3.6, y + u * 0.1, u * 0.9, { seed: 3 });
      const body = [[x - t, y], [x - t * 0.62, y - h], [x + t * 0.62, y - h], [x + t, y]];
      const g = c.createLinearGradient(x - t, 0, x + t, 0); g.addColorStop(0, pal.shade); g.addColorStop(0.55, pal.wall); g.addColorStop(1, '#fffdf2');
      poly(body, g);
      c.save(); poly(body); c.clip();
      for (const k of [0.2, 0.56]) { rect(x - t, y - h * (k + 0.2), t * 2, h * 0.2, '#178a93'); rect(x - t, y - h * (k + 0.2), t * 0.8, h * 0.2, 'rgba(10,50,70,.35)'); }
      c.restore();
      for (const k of [0.1, 0.47, 0.84]) rect(x - u * 0.15, y - h * k - u * 0.8, u * 0.34, u * 0.7, pal.dark);
      rect(x - t, y - h - u * 0.3, t * 2, u * 0.35, pal.dark);
      rect(x - t * 0.5, y - h - u * 1.8, t, u * 1.5, '#ffe9a3');
      c.strokeStyle = pal.dark; c.lineWidth = u * 0.09; c.beginPath();
      for (let k = -2; k <= 2; k++) { c.moveTo(x + k * t * 0.25, y - h - u * 0.3); c.lineTo(x + k * t * 0.25, y - h - u * 1.8); c.moveTo(x + k * t * 0.48, y - h - u * 0.3); c.lineTo(x + k * t * 0.48, y - h - u * 1); }
      c.moveTo(x - t, y - h - u); c.lineTo(x + t, y - h - u); c.stroke();
      c.beginPath(); c.ellipse(x, y - h - u * 1.8, t * 0.62, u * 1.1, 0, Math.PI, TAU); c.fillStyle = '#e4573d'; c.fill();
      rect(x - u * 0.06, y - h - u * 3.5, u * 0.12, u * 0.8, pal.dark);
      addGlow(x, y - h - u, u * 3.2, 0.5);
    },
    cottage(x, y, u, o) {
      const w = u * 2.3, h = u * 1.7;
      rect(x - w, y - h, w * 2, h + u, pal.wall); rect(x - w, y - h, w * 0.5, h + u, pal.shade);
      poly([[x - w * 1.14, y - h], [x - w * 0.8, y - h - u * 1.5], [x + w * 0.8, y - h - u * 1.5], [x + w * 1.14, y - h]], pal.roof);
      rect(x + w * 0.35, y - h - u * 2.3, u * 0.55, u * 1.1, pal.shade);
      for (const k of [-0.15, 0.55]) rect(x + w * k, y - h * 0.78, u * 0.62, u * 0.66, hash(o.seed) > 0.4 ? pal.win : pal.dark);
      rect(x + w * 0.2, y - h * 0.68, u * 0.6, h * 0.68, '#d9573f');
    },
    pine(x, y, u, o) {
      const lean = 0.9 + hash(o.seed) * 0.8, sway = Math.sin(time * 1.1 + o.seed) * 0.06;
      c.strokeStyle = pal.dark; c.lineWidth = u * 0.34; c.lineCap = 'round';
      c.beginPath(); c.moveTo(x, y + u); c.quadraticCurveTo(x - u * 0.1, y - u * 2.4, x + u * lean, y - u * 4.6); c.stroke();
      for (let k = 0; k < 5; k++) {
        const px = x + u * (lean * (0.55 + k * 0.24) + sway * k), py = y - u * (3.1 + k * 0.75), w = u * (2.3 - k * 0.32);
        c.beginPath(); c.ellipse(px + u * 0.4, py, w, u * 0.55, -0.12, 0, TAU); c.fillStyle = pal.near; c.fill();
        c.beginPath(); c.ellipse(px + u * 0.7, py - u * 0.17, w * 0.72, u * 0.24, -0.12, 0, TAU); c.fillStyle = css(raw.lit, 0.55); c.fill();
      }
    },
    gorse(x, y, u, o) {
      for (let k = 0; k < 5; k++) { const a = hash(o.seed + k); disc(x + (k - 2) * u * 0.7, y - u * 0.2 * a, u * (0.5 + 0.4 * a), pal.near); }
      for (let k = 0; k < 16; k++) disc(x + (hash(o.seed * 3 + k) - 0.5) * u * 3.6, y - hash(o.seed + k * 2) * u * 0.9, u * 0.09, k % 3 ? '#f3c63c' : pal.lit);
    },
    shed(x, y, u, o) {
      const bays = 3 + ((hash(o.seed) * 3) | 0), bw = u * 3.4, h = u * 4.4, x0 = x - (bays * bw) / 2;
      rect(x0, y - h, bays * bw, h + u * 0.9, grad(y - h, y, pal.wall, pal.shade));
      for (let k = 0; k < bays; k++) {
        const bx = x0 + k * bw;
        poly([[bx, y - h], [bx, y - h - u * 1.9], [bx + bw, y - h]], pal.roof);
        poly([[bx + u * 0.18, y - h - u * 0.1], [bx + u * 0.18, y - h - u * 1.45], [bx + u * 0.5, y - h - u * 1.3], [bx + u * 0.5, y - h - u * 0.1]], pal.win);
        for (let r = 0; r < 2; r++) for (let q = 0; q < 2; q++) rect(bx + u * (0.55 + q * 1.35), y - h + u * (0.6 + r * 1.6), u * 0.95, u * 1.05, hash(o.seed + k * 7 + r * 3 + q) > 0.45 ? pal.win : pal.dark);
      }
      if (o.sign) {
        rect(x - u * 5, y - h + u * 0.25, u * 10, u * 1.5, pal.dark);
        c.fillStyle = pal.low; c.font = `700 ${u * 1.05}px "Barlow Condensed", sans-serif`; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(o.sign, x, y - h + u * 1.05);
      }
    },
    stack(x, y, u, o) {
      const h = u * 11;
      const g = c.createLinearGradient(x - u, 0, x + u, 0); g.addColorStop(0, pal.shade); g.addColorStop(1, pal.wall);
      poly([[x - u * 0.95, y + u * 2], [x - u * 0.6, y - h], [x + u * 0.6, y - h], [x + u * 0.95, y + u * 2]], g);
      rect(x - u * 0.8, y - h - u * 0.2, u * 1.6, u * 0.5, pal.roof); rect(x - u * 0.72, y - h * 0.82, u * 1.44, u * 0.5, '#f2e3c4');
      for (let k = 0; k < 7; k++) { const t = (time * 0.13 + k / 7 + o.seed) % 1; disc(x - t * u * 7, y - h - u * (0.6 + t * 5), u * (0.5 + t * 1.9), css(raw.cloud, 0.32 * (1 - t))); }
    },
    crane(x, y, u) {
      c.strokeStyle = pal.dark; c.lineWidth = u * 0.24; c.lineCap = 'round'; c.beginPath();
      for (const [a, b, d, e] of [[-1.8, 2, -0.7, -9], [1.8, 2, 0.7, -9], [-1.5, -1, 1.1, -5], [1.5, -1, -1.1, -5], [-1.1, -5, 0.7, -9], [-0.7, -9, 8, -12.5], [-0.7, -9, -4, -7.6], [0, -12, 8, -12.5], [0, -12, -4, -7.6], [0, -12, 0, -9]]) { c.moveTo(x + a * u, y + b * u); c.lineTo(x + d * u, y + e * u); }
      c.stroke();
      c.lineWidth = u * 0.08; const s = Math.sin(time * 0.6) * u * 0.3; c.beginPath(); c.moveTo(x + u * 7.6, y - u * 12.3); c.lineTo(x + u * 7.6 + s, y - u * 6); c.stroke();
      rect(x - u * 1.1, y - u * 10.2, u * 2.1, u * 1.7, '#e4573d'); rect(x + u * 6.6 + s, y - u * 6, u * 2, u * 1.3, '#178a93'); rect(x - u * 4.8, y - u * 8.2, u * 1.5, u * 1.4, pal.shade);
    },
    tank(x, y, u) {
      c.strokeStyle = pal.dark; c.lineWidth = u * 0.22; c.beginPath();
      for (const k of [-1.5, -0.5, 0.5, 1.5]) { c.moveTo(x + k * u * 1.15, y + u * 2); c.lineTo(x + k * u, y - u * 5); }
      c.moveTo(x - u * 1.6, y); c.lineTo(x + u * 1.5, y - u * 4.5); c.moveTo(x + u * 1.6, y); c.lineTo(x - u * 1.5, y - u * 4.5); c.stroke();
      const g = c.createLinearGradient(x - u * 2, 0, x + u * 2, 0); g.addColorStop(0, pal.shade); g.addColorStop(1, pal.wall);
      rect(x - u * 2, y - u * 8, u * 4, u * 3.1, g); poly([[x - u * 2.2, y - u * 8], [x, y - u * 9.6], [x + u * 2.2, y - u * 8]], pal.roof);
    },
    boat(x, y, u, o) {
      const b = Math.sin(time * 1.2 + o.seed) * u * 0.14, hull = ['#e4573d', '#178a93', '#f0b93a', '#eee2cb'][(hash(o.seed) * 4) | 0];
      c.save(); c.translate(x, y + b); c.rotate(Math.sin(time * 0.9 + o.seed) * 0.02);
      c.beginPath(); c.moveTo(-u * 4.2, -u * 1.5); c.quadraticCurveTo(0, -u * 0.8, u * 4.8, -u * 2.1); c.quadraticCurveTo(u * 4, u * 0.4, u * 3, u * 0.6); c.lineTo(-u * 3.6, u * 0.6); c.closePath();
      c.fillStyle = hull; c.fill(); c.fillStyle = css(raw.deep, 0.45); c.fill();
      c.strokeStyle = pal.lit; c.lineWidth = u * 0.14; c.beginPath(); c.moveTo(-u * 4.2, -u * 1.5); c.quadraticCurveTo(0, -u * 0.8, u * 4.8, -u * 2.1); c.stroke();
      rect(-u * 2.4, -u * 3.3, u * 2.6, u * 2.1, pal.shade); rect(-u * 2.7, -u * 3.6, u * 3.2, u * 0.35, pal.wall);
      for (const k of [-2, -0.9]) rect(u * k, -u * 2.9, u * 0.8, u * 0.75, pal.win);
      c.strokeStyle = pal.dark; c.lineWidth = u * 0.14; c.beginPath(); c.moveTo(u * 1.4, -u * 1.2); c.lineTo(u * 1.4, -u * 7.6); c.moveTo(u * 1.4, -u * 7.2); c.lineTo(u * 4.6, -u * 2.1); c.moveTo(u * 1.4, -u * 7.2); c.lineTo(-u * 4, -u * 1.5); c.stroke();
      addGlow(u * 1.4, -u * 7.6, u * 1.5, 0.3 + 0.6 * pal.night); addGlow(-u * 1.3, -u * 2.5, u * 2, 0.5 * pal.night);
      c.restore();
    },
    hut(x, y, u, o) {
      const col = ['#e4573d', '#178a93', '#f0b93a', '#d8799a'][(hash(o.seed * 3) * 4) | 0], w = u * 1.7, h = u * 3.1;
      rect(x - w * 0.9, y - u * 0.4, u * 0.25, u * 6, pal.dark); rect(x + w * 0.75, y - u * 0.4, u * 0.25, u * 6, pal.dark);
      for (let k = 0; k < 6; k++) rect(x - w + (k * w) / 3, y - h, w / 3 + 1, h, k % 2 ? '#efe3cf' : col);
      rect(x - w, y - h, w * 2, h, css(raw.deep, 0.2 + 0.38 * pal.night)); rect(x - w * 0.36, y - h * 0.68, w * 0.72, h * 0.68, pal.dark);
      poly([[x - w * 1.2, y - h + u * 0.1], [x, y - h - u * 1.5], [x + w * 1.2, y - h + u * 0.1]], pal.roof);
      addGlow(x, y - h * 0.75, u * 1.6, 0.25 + 0.5 * pal.night);
    },
  };
  const scatter = (from, to, gapM, kinds) => {
    const out = [];
    for (let x = from, i = 0; x < to; i++) { const seed = from * 0.37 + i * 1.7; out.push({ x, kind: kinds[i % kinds.length], s: 0.8 + 0.4 * hash(seed), seed }); x += gapM * (0.7 + 0.6 * hash(seed + 50)); }
    return out;
  };
  const nearby = [
    { x: 17, kind: 'lighthouse', s: 0.84, seed: 1 },
    ...scatter(48, CANNERY - 45, 11, ['pine', 'gorse', 'cottage', 'pine', 'gorse', 'pine']),
    ...scatter(CANNERY - 30, PIER - 50, 21, ['shed', 'stack', 'crane', 'shed', 'tank']),
  ];
  nearby.filter((o) => o.kind === 'shed').forEach((o, i) => { o.sign = ['SALTLINE PACKING', 'ICE & TWINE', 'NET LOFT 4', 'TIDE TABLES'][i % 4]; });
  const moored = [...scatter(PIER - 5, S.END + 60, 24, ['boat', 'hut', 'hut', 'boat', 'hut'])];

  const backdrop = () => {
    const hy = horizon();
    land(0.05, hy + H * 0.004, 0.2, (x) => Math.max(-1, 9 * Math.sin(x * 0.011 + 1) + 4 * Math.sin(x * 0.037) + 1.2 * Math.sin(x * 0.13) - 2), pal.far, null, hy + H * 0.008);
    const midRise = (x) => 7 + 5 * Math.sin(x * 0.02 + 4) + 2.4 * Math.sin(x * 0.061) + 0.6 * Math.sin(x * 0.19) - 40 * smooth(PIER - 110, PIER + 60, x);
    const m = land(0.16, hy + H * 0.09, 0.24, midRise, grad(hy - H * 0.06, hy + H * 0.16, pal.hill, css(mix(raw.hill, raw.seaA, 0.45))), css(raw.lit, 0.35));
    if (pal.day > 0.3) { // town lights on the far shore
      for (let i = 0; i < 90; i++) { const x = CANNERY - 60 + i * 5, sx = m.sx(x); if (sx > 0 && sx < W) { c.globalAlpha = clamp(pal.day - 0.3); rect(sx, m.top(x) + m.u * (1.6 + 2.6 * hash(i) ** 2), H * 0.004, H * 0.004, '#ffdf94'); } }
      c.globalAlpha = 1;
    }
    const nearRise = (x) => 1.5 + 1.1 * Math.sin(x * 0.07 + 2) + 0.5 * Math.sin(x * 0.19) - 1.2 * smooth(CANNERY - 60, CANNERY, x) - 16 * smooth(PIER - 45, PIER + 5, x);
    const n = land(0.45, track() - H * 0.06, 0.42, nearRise, grad(H * 0.55, H, css(mix(raw.near, raw.lit, 0.2)), pal.near, pal.dark), css(raw.lit, 0.5));
    onLand(n, nearby, 14);
    if (cam.x > PIER - 90) {
      const level = { sx: n.sx, top: () => Math.min(Y(0) - H * 0.05, track()), u: ppm * 0.42 };
      onLand(level, moored, 9);
    }
  };

  // ---- The course ---------------------------------------------------------------------------------------
  const trace = (a, b, f, first = true) => { for (let x = a; x < b; x += 0.1) { if (first) { c.moveTo(X(x), Y(f(x))); first = false; } else c.lineTo(X(x), Y(f(x))); } c.lineTo(X(b), Y(f(b))); };
  const visible = (a, b, v) => b > v[0] && a < v[1];
  const water = (a, b, level, v) => {
    const x0 = Math.max(a, v[0]), x1 = Math.min(b, v[1]);
    c.beginPath(); c.moveTo(X(x0), H);
    for (let x = x0; x <= x1 + 0.2; x += 0.25) c.lineTo(X(Math.min(x, x1)), Y(level + 0.07 * Math.sin(x * 2 + time * 2.4) + 0.05 * Math.sin(x * 3.7 - time * 1.7)));
    c.lineTo(X(x1), H); c.closePath();
    c.fillStyle = grad(Y(level), Y(level - 5), css(mix(raw.seaA, raw.seaB, 0.35), 0.93), css(mix(raw.seaB, raw.deep, 0.35), 0.97)); c.fill();
    c.strokeStyle = css(raw.sun, 0.7); c.lineWidth = ppm * 0.045; c.stroke();
    c.fillStyle = css(raw.low, 0.28);
    for (let x = Math.floor(x0); x < x1; x++) { const d = 0.3 + 2.6 * hash(x * 1.7), w = 0.4 + hash(x) * 0.9; if (x + w < x1 && x > x0) c.fillRect(X(x + 0.3 * Math.sin(time + x)), Y(level - d), ppm * w, ppm * 0.04); }
  };
  const earth = (v) => {
    const a = Math.max(-30, v[0]), b = Math.min(PIER, v[1]);
    if (b <= a) return;
    const f = (x) => (x < 0 ? S.height(0) : base(x));
    c.beginPath(); c.moveTo(X(a), H); trace(a, b, f, false); c.lineTo(X(b), H); c.closePath();
    const y = Y(cam.level);
    c.fillStyle = grad(y - ppm, y + ppm * 6, pal.soil, css(mix(raw.soil, raw.deep, 0.6)), pal.deep); c.fill();
    c.save(); c.clip();
    c.lineWidth = ppm * 0.12; c.strokeStyle = css(raw.deep, 0.35); c.beginPath();
    for (const d of [1.1, 2.2, 3.7, 5.4]) trace(a, b, (x) => f(x) - d + 0.22 * Math.sin(x * 0.9 + d * 3) + 0.1 * Math.sin(x * 2.7));
    c.stroke();
    for (let x = Math.floor(a); x < b; x++) for (let k = 0; k < 3; k++) { // stones, each with a lit top
      const q = hash(x * 5 + k), px = X(x + hash(x + k * 9)), py = Y(f(x) - 0.55 - q * 4), s = ppm * (0.07 + 0.16 * hash(x * 2 + k));
      c.beginPath(); c.ellipse(px, py, s * 1.5, s, 0, 0, TAU); c.fillStyle = css(mix(raw.soil, raw.deep, 0.75), 0.8); c.fill();
      c.beginPath(); c.ellipse(px + s * 0.1, py - s * 0.25, s * 1.1, s * 0.5, 0, 0, TAU); c.fillStyle = css(raw.path, 0.3); c.fill();
    }
    c.restore();
    // Packed track on top, broken where there is water.
    const top = (from, to) => {
      if (to <= from) return;
      c.lineJoin = 'round'; c.lineCap = 'butt';
      c.beginPath(); trace(from, to, (x) => f(x) - 0.13); c.strokeStyle = css(mix(raw.path, raw.deep, 0.4)); c.lineWidth = ppm * 0.34; c.stroke();
      c.beginPath(); trace(from, to, (x) => f(x) - 0.06); c.strokeStyle = pal.path; c.lineWidth = ppm * 0.14; c.stroke();
    };
    let from = a;
    for (const w of S.waters) if (w.a < b && w.b > a) { top(from, w.a - 0.05); from = w.b + 0.05; }
    top(Math.max(a, from), b);
  };
  const grassFront = (v) => {
    const a = Math.floor(v[0] * 3), b = Math.min(v[1], PIER - 2) * 3;
    c.lineCap = 'round'; c.lineWidth = ppm * 0.035;
    for (const [col, off] of [[pal.grass, 0], [css(mix(raw.grass, raw.lit, 0.55)), 0.5]]) {
      c.strokeStyle = col; c.beginPath();
      for (let i = a; i < b; i++) {
        const x = (i + off) / 3 + hash(i) * 0.3, thick = x < CANNERY - 10 ? 1 : hash(Math.floor(x / 4)) > 0.55 ? 0.7 : 0;
        if (!thick || inWater(x) || baseDecks.some((d) => x > d.a - 0.2 && x < d.b + 0.2)) continue;
        const y = S.height(Math.max(0, x)) - 0.16, h = (0.16 + 0.26 * hash(i * 3)) * thick, s = Math.sin(time * 2 + x) * 0.05;
        for (const k of [-0.07, 0, 0.08]) { c.moveTo(X(x + k), Y(y)); c.quadraticCurveTo(X(x + k), Y(y + h * 0.6), X(x + k * 2.4 + s + 0.05), Y(y + h)); }
      }
      c.stroke();
    }
  };
  const pilings = (v) => {
    for (let x = Math.max(Math.ceil(PIER / 5) * 5, Math.ceil(v[0] / 5) * 5 - 5); x < Math.min(v[1] + 3, S.waters[3].a); x += 5) {
      if (inWater(x)) continue;
      const y = base(x), w = ppm * 0.36;
      const g = c.createLinearGradient(X(x) - w / 2, 0, X(x) + w / 2, 0); g.addColorStop(0, pal.dark); g.addColorStop(1, pal.woodD);
      rect(X(x) - w / 2, Y(y), w, Y(-6) - Y(y), g);
      c.strokeStyle = pal.dark; c.lineWidth = ppm * 0.12; c.beginPath(); c.moveTo(X(x), Y(y - 0.5)); c.lineTo(X(x + 5), Y(0.4)); c.stroke();
    }
  };
  const planks = (v) => {
    for (const d of S.decks) {
      if (d.kind !== 'pier' || !visible(d.a, d.b, v)) continue;
      const a = Math.max(d.a, v[0]), b = Math.min(d.b, v[1]);
      c.lineCap = 'butt';
      c.beginPath(); trace(a, b, (x) => base(x) - 0.42); c.strokeStyle = pal.dark; c.lineWidth = ppm * 0.3; c.stroke();
      c.beginPath(); trace(a, b, (x) => base(x) - 0.14); c.strokeStyle = pal.wood; c.lineWidth = ppm * 0.28; c.stroke();
      c.beginPath(); trace(a, b, (x) => base(x) - 0.03); c.strokeStyle = css(mix(raw.wood, raw.lit, 0.5)); c.lineWidth = ppm * 0.06; c.stroke();
      c.beginPath(); for (let x = Math.ceil(a * 2) / 2; x < b; x += 0.5) { c.moveTo(X(x), Y(base(x))); c.lineTo(X(x), Y(base(x) - 0.28)); }
      c.strokeStyle = pal.woodD; c.lineWidth = Math.max(1, ppm * 0.022); c.stroke();
    }
    const g = S.decks.find((d) => d.kind === 'barge'), a = S.waters[3].b, e = S.END;
    if (visible(a, e, v)) {
      const y = S.height(g.b);
      poly([[X(a), Y(y)], [X(e), Y(y)], [X(e - 2.5), Y(-1.6)], [X(a + 2), Y(-1.6)]], grad(Y(y), Y(-1), '#178a93', pal.seaB));
      rect(X(a), Y(y - 0.05), (e - a) * ppm, ppm * 0.3, '#efe3cf'); rect(X(a + 0.9), Y(0.55), (e - a - 2.4) * ppm, ppm * 0.22, '#e4573d');
      for (let x = a + 3; x < e - 2; x += 4) disc(X(x), Y(1.25), ppm * 0.36, pal.dark), disc(X(x), Y(1.25), ppm * 0.18, pal.seaB);
      c.fillStyle = css(mix(raw.wood, raw.lit, 0.3)); c.fillRect(X(a), Y(y), (e - a) * ppm, ppm * 0.14);
    }
  };
  const ramps = (v) => {
    for (const d of baseDecks) {
      if (!visible(d.a, d.b, v)) continue;
      const shape = () => { c.beginPath(); c.moveTo(X(d.a), Y(d.y)); trace(d.a, d.b - 0.06, S.height, false); c.lineTo(X(d.b), Y(d.y)); c.closePath(); };
      shape(); c.fillStyle = grad(Y(d.y + 3), Y(d.y), pal.wood, pal.woodD); c.fill();
      c.save(); shape(); c.clip();
      const tall = Math.max(...[0.25, 0.5, 0.75, 0.98].map((t) => S.height(lerp(d.a, d.b, t)))) - d.y;
      if (d.kind === 'ramp') { // painted side with the event stripes
        rect(X(d.a), Y(d.y + tall), (d.b - d.a) * ppm, tall * ppm, css(mix([228, 87, 61], raw.deep, 0.1 + 0.28 * pal.night)));
        for (const [k, col] of [[0.52, '#f4e6c8'], [0.36, '#178a93']]) rect(X(d.a), Y(d.y + tall * k), (d.b - d.a) * ppm, tall * 0.16 * ppm, css(mix(col === '#178a93' ? [23, 138, 147] : [244, 230, 200], raw.deep, 0.1 + 0.3 * pal.night)));
      } else {
        c.strokeStyle = pal.woodD; c.lineWidth = ppm * 0.14; c.beginPath();
        for (let x = d.a; x < d.b; x += 2.4) { c.moveTo(X(x), Y(d.y)); c.lineTo(X(x + 2.4), Y(d.y + tall)); c.moveTo(X(x + 2.4), Y(d.y)); c.lineTo(X(x), Y(d.y + tall)); c.moveTo(X(x), Y(d.y)); c.lineTo(X(x), Y(d.y + tall)); }
        c.stroke();
      }
      c.strokeStyle = css(raw.deep, 0.28); c.lineWidth = ppm * 0.05; c.beginPath();
      for (let x = Math.ceil(d.a); x < d.b; x += 1) { c.moveTo(X(x), Y(d.y)); c.lineTo(X(x), Y(d.y + tall)); }
      c.stroke();
      const s = c.createLinearGradient(0, Y(d.y + 1), 0, Y(d.y)); s.addColorStop(0, css(raw.deep, 0)); s.addColorStop(1, css(raw.deep, 0.5)); c.fillStyle = s; c.fillRect(X(d.a), Y(d.y + 1), (d.b - d.a) * ppm, ppm);
      c.restore();
      c.lineJoin = 'round'; c.beginPath(); trace(d.a, d.b - 0.06, (x) => S.height(x) - 0.08); c.strokeStyle = pal.woodD; c.lineWidth = ppm * 0.2; c.stroke();
      c.beginPath(); trace(d.a, d.b - 0.06, (x) => S.height(x) - 0.04); c.strokeStyle = css(mix(raw.wood, raw.lit, 0.55)); c.lineWidth = ppm * 0.1; c.stroke();
    }
  };

  const obstacles = (v) => {
    for (const o of S.obstacles) {
      if (!visible(o.x - 3, o.x + 3, v)) continue;
      const x = X(o.x), y = Y(S.height(o.x)), u = ppm;
      if (o.kind === 'mud') {
        c.beginPath(); c.ellipse(x, y + u * 0.02, (o.w / 2) * u, u * 0.13, 0, 0, TAU); c.fillStyle = css(mix(raw.deep, raw.soil, 0.3)); c.fill();
        c.beginPath(); c.ellipse(x + u * 0.3, y, (o.w / 3) * u, u * 0.05, 0, 0, TAU); c.fillStyle = css(raw.low, 0.5); c.fill();
        continue;
      }
      c.beginPath(); c.ellipse(x - u * 0.15, y + u * 0.04, o.w * u * 0.8, u * 0.1, 0, 0, TAU); c.fillStyle = css(raw.deep, 0.45); c.fill();
      if (o.kind === 'crate') {
        const w = u * 0.86, h = u * 0.66;
        rect(x - w / 2, y - h, w, h, '#f0b93a'); rect(x - w / 2, y - h, w * 0.3, h, 'rgba(120,50,20,.28)');
        c.strokeStyle = '#7a4320'; c.lineWidth = u * 0.06; c.strokeRect(x - w / 2, y - h, w, h);
        c.beginPath(); c.moveTo(x - w / 2, y - h * 0.34); c.lineTo(x + w / 2, y - h * 0.34); c.moveTo(x - w / 2, y - h * 0.67); c.lineTo(x + w / 2, y - h * 0.67); c.stroke();
        rect(x - w * 0.56, y - h - u * 0.05, w * 1.12, u * 0.1, '#ffdf86');
      } else if (o.kind === 'log') {
        const r = u * 0.19; c.lineCap = 'round'; c.strokeStyle = '#6e5548'; c.lineWidth = r * 2; c.beginPath(); c.moveTo(x - u * 0.1, y - r); c.lineTo(x + u * 0.16, y - r * 1.06); c.stroke();
        disc(x + u * 0.16, y - r * 1.06, r, '#e6cfae'); c.strokeStyle = '#a98261'; c.lineWidth = u * 0.025; for (const k of [0.3, 0.6]) { c.beginPath(); c.arc(x + u * 0.16, y - r * 1.06, r * k, 0, TAU); c.stroke(); }
      } else { // stacked lobster pots
        for (const [px, py] of [[-0.42, 0], [0.42, 0], [0, 0.38]]) {
          const ox = x + px * u, oy = y - py * u;
          c.beginPath(); c.moveTo(ox - u * 0.4, oy); c.lineTo(ox - u * 0.4, oy - u * 0.16); c.quadraticCurveTo(ox, oy - u * 0.56, ox + u * 0.4, oy - u * 0.16); c.lineTo(ox + u * 0.4, oy); c.closePath();
          c.fillStyle = 'rgba(40,24,30,.7)'; c.fill(); c.strokeStyle = '#8fd0c4'; c.lineWidth = u * 0.045; c.stroke();
          c.lineWidth = u * 0.018; c.beginPath(); for (let k = -0.3; k <= 0.31; k += 0.12) { c.moveTo(ox + k * u, oy); c.lineTo(ox + (k + 0.1) * u, oy - u * 0.3); c.moveTo(ox + (k + 0.1) * u, oy); c.lineTo(ox + k * u, oy - u * 0.3); } c.stroke();
        }
        disc(x + u * 0.5, y - u * 0.5, u * 0.13, '#e4573d');
      }
    }
  };

  // ---- Trackside: people, flags, lights, the two arches --------------------------------------------------
  const SHIRTS = ['#e4573d', '#f0b93a', '#178a93', '#f4e6c8', '#d8799a', '#6fa5c9', '#8c5fa8'];
  const SKIN = ['#f0c29a', '#c98d62', '#8d5a3b', '#5f3b2a', '#e3ab80'];
  const crowd = [[7, 24], [126, 132], [226, 238], [258, 276], [362, 378], [404, 414], [540, 551], [576, 590], [700, 708], [742, 756], [852, 866], [945, 958], [1046, 1062], [1068, 1090], [1126, 1180]]
    .flatMap(([a, b]) => { const out = []; for (let x = a; x < b; x += 0.62 + 0.5 * hash(x * 9)) out.push({ x, s: 0.86 + 0.24 * hash(x * 4), k: x }); return out; })
    .filter((o) => !baseDecks.some((d) => d.kind === 'ramp' && o.x > d.a - 0.5 && o.x < d.b + 0.5));
  let cheer = 0;
  const person = (o) => {
    const u = ppm * o.s, hop = Math.abs(Math.sin(time * 7 + o.k * 5)) * cheer * 0.16, x = X(o.x), y = Y(Math.max(S.height(o.x), base(o.x)) + 0.12 + hop);
    const shirt = SHIRTS[(hash(o.k) * 7) | 0], skin = SKIN[(hash(o.k * 2) * 5) | 0], up = hash(o.k * 6) < 0.25 + cheer * 0.75, wave = Math.sin(time * 6 + o.k * 9) * 0.12 * (0.3 + cheer);
    c.lineCap = 'round';
    c.strokeStyle = pal.dark; c.lineWidth = u * 0.17; c.beginPath(); c.moveTo(x - u * 0.09, y); c.lineTo(x - u * 0.06, y - u * 0.75); c.moveTo(x + u * 0.1, y); c.lineTo(x + u * 0.06, y - u * 0.75); c.stroke();
    c.strokeStyle = shirt; c.lineWidth = u * 0.34; c.beginPath(); c.moveTo(x, y - u * 0.88); c.lineTo(x, y - u * 1.2); c.stroke();
    c.lineWidth = u * 0.11; c.beginPath();
    for (const s of [-1, 1]) { c.moveTo(x + s * u * 0.15, y - u * 1.26); up ? c.lineTo(x + s * u * (0.3 + wave), y - u * 1.78) : c.lineTo(x + s * u * 0.25, y - u * 0.85); }
    c.stroke();
    disc(x, y - u * 1.56, u * 0.15, skin);
    c.beginPath(); c.arc(x, y - u * 1.6, u * 0.16, Math.PI * 0.95, TAU * 1.02); c.fillStyle = hash(o.k * 8) > 0.5 ? SHIRTS[(hash(o.k * 3) * 7) | 0] : '#2b1c22'; c.fill();
  };
  const arch = (x, text) => {
    const u = ppm, y = Y(S.height(x)), w = u * 5.6, h = u * 5;
    for (const s of [-1, 1]) { rect(X(x) + s * w / 2 - u * 0.16, y - h, u * 0.32, h, pal.dark); rect(X(x) + s * w / 2 + u * 0.02, y - h, u * 0.1, h, pal.lit); }
    rect(X(x) - w / 2 - u * 0.3, y - h - u * 0.5, w + u * 0.6, u * 1.35, '#e4573d'); rect(X(x) - w / 2 - u * 0.3, y - h + u * 0.72, w + u * 0.6, u * 0.13, '#f4e6c8');
    c.fillStyle = '#fff6e0'; c.font = `${u * 0.95}px Shrikhand, Georgia, serif`; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(text, X(x), y - h + u * 0.14);
  };
  const trackside = (v) => {
    if (visible(12, 24, v)) arch(18, 'Start');
    if (visible(S.FINISH - 6, S.FINISH + 6, v)) arch(S.FINISH, 'Finish');
    for (const o of crowd) if (o.x > v[0] - 1 && o.x < v[1] + 1) person(o);
    // Rope rail in front of the crowd, pennants on land, bulbs on the pier.
    for (let x = Math.ceil(v[0] / 6) * 6 - 6; x < v[1] + 6; x += 6) {
      const pole = (q) => q >= 0 && q < S.END - 3 && !inWater(q);
      if (!pole(x)) continue;
      const lights = x >= PIER, h = lights ? 5.2 : 3.4, y0 = Math.max(S.height(Math.max(0, x)), base(Math.max(0, x))), y1 = Math.max(S.height(x + 6), base(x + 6));
      rect(X(x) - ppm * 0.045, Y(y0 + h), ppm * 0.09, ppm * h, css(mix(raw.dark, raw.near, 0.45)));
      if (!pole(x + 6) || inWater(x + 3)) continue;
      const sag = (t) => [X(x + 6 * t), Y(lerp(y0, y1, t) + h - 2.6 * t * (1 - t))];
      c.strokeStyle = pal.dark; c.lineWidth = Math.max(1, ppm * 0.03); c.beginPath(); for (let t = 0; t <= 1.001; t += 0.1) c.lineTo(...sag(t)); c.stroke();
      for (let k = 1; k < 9; k++) {
        const [px, py] = sag(k / 9);
        if (lights) { addGlow(px, py + ppm * 0.08, ppm * 0.55, 0.8); disc(px, py + ppm * 0.08, ppm * 0.07, '#fff3cf'); }
        else { const f = Math.sin(time * 5 + x + k) * ppm * 0.05; poly([[px - ppm * 0.15, py], [px + ppm * 0.15, py], [px + f, py + ppm * 0.38]], SHIRTS[(k + x) % 5 | 0]); }
      }
    }
  };
  const foreground = () => {
    if (calm) return;
    const p = 1.7;
    for (let i = Math.floor((cam.x - 20) / 7); i < (cam.x + 26) / 7; i++) {
      const wx = i * 7 + 4 * hash(i), sx = W * 0.5 + (wx - cam.x) * ppm * p;
      if (sx < -W * 0.2 || sx > W * 1.2) continue;
      c.fillStyle = c.strokeStyle = pal.dark;
      if (wx < CANNERY - 10) {
        c.lineCap = 'round'; c.lineWidth = ppm * 0.07; c.beginPath();
        for (let k = 0; k < 11; k++) { const q = hash(i * 11 + k); c.moveTo(sx + (k - 5) * ppm * 0.14, H + 4); c.quadraticCurveTo(sx + (k - 5) * ppm * 0.16, H - ppm * q, sx + (k - 5) * ppm * 0.3 + ppm * 0.2, H - ppm * (0.5 + q * 1.1)); }
        c.stroke();
      } else if (hash(i * 3) > 0.45) {
        const h = ppm * (1 + 0.6 * hash(i)); c.fillRect(sx - ppm * 0.28, H - h, ppm * 0.56, h); c.beginPath(); c.ellipse(sx, H - h, ppm * 0.36, ppm * 0.14, 0, 0, TAU); c.fill();
      }
    }
  };

  // ---- Bike and rider. Local metres, x forward, y down, origin on the ground between the wheels ----------
  const P = (x, y) => ({ x, y });
  const pt = (a, b, t) => P(lerp(a.x, b.x, t), lerp(a.y, b.y, t));
  const line = (w, col, ...pts) => { c.strokeStyle = col; c.lineWidth = w; c.beginPath(); pts.forEach((p, i) => (i ? c.lineTo(p.x, p.y) : c.moveTo(p.x, p.y))); c.stroke(); };
  const tube = (w, col, a, b) => { line(w + 0.022, '#1a1420', a, b); line(w, col, a, b); line(w * 0.3, 'rgba(255,255,255,.55)', P(a.x + 0.006, a.y - w * 0.22), P(b.x + 0.006, b.y - w * 0.22)); };
  const REAR = P(-0.52, -0.3), FRONT = P(0.55, -0.3), BB = P(-0.08, -0.34), HEAD = P(0.35, -0.78), GRIP = P(0.27, -1.13);
  const wheel = (p, spin, yaw = 1) => {
    c.save(); c.translate(p.x, p.y); c.scale(Math.abs(yaw) < 0.12 ? 0.12 : yaw, 1);
    c.lineWidth = 0.075; c.strokeStyle = '#17131c'; c.beginPath(); c.arc(0, 0, 0.262, 0, TAU); c.stroke();
    c.lineWidth = 0.022; c.strokeStyle = '#f0b93a'; c.beginPath(); c.arc(0, 0, 0.213, 0, TAU); c.stroke();
    c.lineWidth = 0.007; c.strokeStyle = 'rgba(255,255,255,.75)'; c.beginPath();
    for (let k = 0; k < 14; k++) { const a = spin + (k / 14) * TAU; c.moveTo(Math.cos(a) * 0.03, Math.sin(a) * 0.03); c.lineTo(Math.cos(a + 0.25) * 0.205, Math.sin(a + 0.25) * 0.205); }
    c.stroke(); disc(0, 0, 0.038, '#cfd6dc');
    c.lineWidth = 0.012; c.strokeStyle = 'rgba(255,255,255,.4)'; c.beginPath(); c.arc(0, 0, 0.282, -1.3, 0.1); c.stroke();
    c.restore();
  };
  const pedal = (crank, side) => P(BB.x + Math.cos(crank + side * Math.PI) * 0.165, BB.y + Math.sin(crank + side * Math.PI) * 0.165);
  const bike = (k) => {
    const paint = '#12a3a3';
    c.lineCap = c.lineJoin = 'round';
    c.save(); c.translate(HEAD.x, 0); c.scale(Math.abs(k.whip) < 0.08 ? 0.08 : k.whip, 1); c.translate(-HEAD.x, 0);
    wheel(REAR, k.roll);
    const far = pedal(k.crank, 1); line(0.035, '#77808c', BB, far); line(0.05, '#1a1420', P(far.x - 0.06, far.y), P(far.x + 0.06, far.y));
    tube(0.032, paint, REAR, P(-0.235, -0.62)); tube(0.034, paint, REAR, BB);
    tube(0.05, paint, BB, P(0.36, -0.7)); tube(0.045, paint, P(-0.24, -0.65), HEAD); tube(0.045, paint, BB, P(-0.265, -0.72));
    line(0.07, '#1a1420', P(-0.38, -0.78), P(-0.16, -0.755));
    disc(BB.x, BB.y, 0.095, '#1a1420'); c.lineWidth = 0.02; c.strokeStyle = '#cfd6dc'; c.beginPath(); c.arc(BB.x, BB.y, 0.08, 0, TAU); c.stroke();
    const near = pedal(k.crank, 0); line(0.042, '#dfe5ea', BB, near); line(0.055, '#1a1420', P(near.x - 0.065, near.y), P(near.x + 0.065, near.y));
    c.restore();
    c.save(); c.translate(HEAD.x, 0); c.scale(Math.abs(k.bars) < 0.1 ? 0.1 : k.bars, 1); c.translate(-HEAD.x, 0);
    wheel(FRONT, k.roll);
    tube(0.042, '#e8edf0', P(0.385, -0.66), FRONT);
    tube(0.055, paint, P(0.345, -0.83), P(0.385, -0.66));
    tube(0.032, '#e8edf0', P(0.345, -0.84), P(0.38, -0.96)); tube(0.032, '#e8edf0', P(0.38, -0.96), GRIP); line(0.055, '#e4573d', GRIP, P(0.2, -1.135));
    c.fillStyle = '#fff6e0'; c.strokeStyle = '#1a1420'; c.lineWidth = 0.014; c.beginPath(); c.moveTo(0.41, -1.06); c.lineTo(0.5, -1.03); c.lineTo(0.5, -0.86); c.lineTo(0.43, -0.82); c.closePath(); c.fill(); c.stroke();
    c.restore();
  };
  const joint = (a, b, l1, l2, bend) => {
    const dx = b.x - a.x, dy = b.y - a.y, d = Math.max(0.01, Math.hypot(dx, dy)), m = clamp((d * d + l1 * l1 - l2 * l2) / (2 * d), -l1, l1), h = Math.sqrt(Math.max(0, l1 * l1 - m * m)) * bend;
    return P(a.x + (dx * m) / d - (dy * h) / d, a.y + (dy * m) / d + (dx * h) / d);
  };
  const limb = (w, col, hi, ...pts) => { line(w + 0.035, '#1a1420', ...pts); line(w, col, ...pts); if (hi) line(w * 0.28, hi, ...pts.map((p) => P(p.x + w * 0.22, p.y - w * 0.16))); };
  const shoe = (ankle, knee, col) => {
    const a = Math.atan2(ankle.y - knee.y, ankle.x - knee.x) - Math.PI / 2;
    c.save(); c.translate(ankle.x, ankle.y); c.rotate(clamp(a, -1.4, 1.4) * 0.5);
    c.beginPath(); c.moveTo(-0.08, -0.05); c.lineTo(0.05, -0.06); c.quadraticCurveTo(0.19, -0.02, 0.19, 0.045); c.lineTo(-0.085, 0.045); c.closePath(); c.fillStyle = col; c.fill(); c.strokeStyle = '#1a1420'; c.lineWidth = 0.018; c.stroke();
    line(0.022, '#e4573d', P(-0.08, 0.04), P(0.185, 0.04)); c.restore();
  };
  let coat = '#f2b632';
  const rider = (J, flap) => {
    c.lineCap = c.lineJoin = 'round';
    const teal = '#234a6b', jacket = coat;
    limb(0.085, '#c58d1c', null, J.sh, J.elB, J.haB); disc(J.haB.x, J.haB.y, 0.055, '#b5412c');
    limb(0.14, '#183450', null, J.hip, J.knB, J.ftB); shoe(J.ftB, J.knB, '#c9bda6');
    limb(0.155, teal, 'rgba(150,205,225,.55)', J.hip, J.knA, J.ftA); shoe(J.ftA, J.knA, '#fff6e0');
    // Jacket: a curved back with a coral stripe and a loose hem.
    const bx = J.sh.x - J.hip.x, by = J.sh.y - J.hip.y, L = Math.hypot(bx, by) || 1, nx = by / L, ny = -bx / L, mid = P((J.hip.x + J.sh.x) / 2 + nx * 0.07, (J.hip.y + J.sh.y) / 2 + ny * 0.07);
    const back = (w, col, off = 0) => { c.strokeStyle = col; c.lineWidth = w; c.beginPath(); c.moveTo(J.hip.x + nx * off, J.hip.y + ny * off); c.quadraticCurveTo(mid.x + nx * off, mid.y + ny * off, J.sh.x + nx * off, J.sh.y + ny * off); c.stroke(); };
    c.beginPath(); c.moveTo(J.hip.x + nx * 0.06, J.hip.y + ny * 0.06); c.quadraticCurveTo(J.hip.x + nx * 0.2, J.hip.y + 0.02, J.hip.x + nx * 0.27 - 0.05, J.hip.y + 0.03 + flap); c.lineTo(J.hip.x + 0.02, J.hip.y + 0.1); c.closePath(); c.fillStyle = '#d9971f'; c.fill(); c.strokeStyle = '#1a1420'; c.lineWidth = 0.018; c.stroke();
    back(0.3, '#1a1420'); back(0.265, jacket); back(0.06, '#e4573d', -0.02); back(0.05, 'rgba(255,255,255,.4)', -0.1); back(0.05, 'rgba(120,60,0,.28)', 0.1);
    limb(0.095, '#ffc94a', 'rgba(255,255,255,.5)', J.sh, J.elA, J.haA); disc(J.haA.x, J.haA.y, 0.06, '#1a1420'); disc(J.haA.x, J.haA.y, 0.048, '#e4573d');
    // Full-face helmet with a fin.
    c.save(); c.translate(J.head.x, J.head.y); c.rotate(Math.atan2(J.head.y - J.sh.y, J.head.x - J.sh.x) + Math.PI / 2 - 0.42);
    c.fillStyle = '#178a93'; c.strokeStyle = '#1a1420'; c.lineWidth = 0.022;
    c.beginPath(); c.moveTo(-0.02, -0.15); c.quadraticCurveTo(-0.15, -0.29, -0.26, -0.18); c.quadraticCurveTo(-0.2, -0.09, -0.13, -0.05); c.closePath(); c.fill(); c.stroke();
    c.fillStyle = '#e4573d'; c.beginPath(); c.moveTo(0.02, 0.15); c.quadraticCurveTo(-0.18, 0.15, -0.17, -0.03); c.quadraticCurveTo(-0.15, -0.19, 0.03, -0.18); c.quadraticCurveTo(0.15, -0.17, 0.17, -0.05); c.lineTo(0.2, 0.05); c.quadraticCurveTo(0.21, 0.15, 0.1, 0.16); c.closePath(); c.fill(); c.stroke();
    c.fillStyle = '#14202e'; c.beginPath(); c.moveTo(0.04, -0.07); c.lineTo(0.175, -0.06); c.lineTo(0.185, 0.035); c.lineTo(0.06, 0.035); c.quadraticCurveTo(0.01, -0.01, 0.04, -0.07); c.closePath(); c.fill();
    c.fillStyle = 'rgba(160,235,235,.85)'; c.beginPath(); c.moveTo(0.1, -0.055); c.lineTo(0.155, -0.05); c.lineTo(0.125, 0.02); c.lineTo(0.08, 0.02); c.closePath(); c.fill();
    c.fillStyle = '#fff6e0'; c.beginPath(); c.moveTo(-0.02, -0.15); c.lineTo(0.15, -0.15); c.lineTo(0.28, -0.115); c.lineTo(0.15, -0.09); c.lineTo(0, -0.1); c.closePath(); c.fill(); c.lineWidth = 0.016; c.stroke();
    c.restore();
  };

  const TRUNK = 0.55; // hip to shoulder, metres
  const STICKS = [['hip', 'sh', TRUNK], ['sh', 'head', 0.3], ['hip', 'head', 0.81], ['sh', 'elA', 0.31], ['elA', 'haA', 0.3], ['sh', 'elB', 0.31], ['elB', 'haB', 0.3], ['hip', 'knA', 0.46], ['knA', 'ftA', 0.47], ['hip', 'knB', 0.46], ['knB', 'ftB', 0.47]];
  const FOLDS = [['hip', 'ftA', 0.35], ['hip', 'ftB', 0.35], ['sh', 'haA', 0.25], ['sh', 'haB', 0.25], ['sh', 'knA', 0.4], ['sh', 'knB', 0.4]]; // never closer than this: how far a body folds
  const LINKS = [...STICKS, ...FOLDS.map((f) => [...f, true])];
  const BENDS = [['sh', 'hip', 'knA', -1], ['sh', 'hip', 'knB', -1], ['hip', 'knA', 'ftA', 1], ['hip', 'knB', 'ftB', 1], ['sh', 'elA', 'haA', -1], ['sh', 'elB', 'haB', -1]]; // the side each hip, knee and elbow bends to
  // ---- One rider's pose and tumble. Everyone on the track has their own -----------------------------------
  const makeRig = () => {
  const pose = { k: 0, lean: 0, pull: 0, tuck: 0, open: 0, look: 0, roll: 0, squash: 0 };
  // Eases the body toward what the ride asks of it. A flip has three parts: pull back (or throw forward), tuck while
  // upside down, then open up with the eyes on the landing. Otherwise the head stays level while the bike tilts under it.
  const settle = (r, ang, dt, brake) => {
    const to = (k, v, rate) => { pose[k] += (v - pose[k]) * (1 - Math.exp(-rate * dt)); };
    const turned = r.air ? Math.abs(r.rot) % TAU : 0, back = r.rot > 0, up = (a, b) => { const t = clamp((turned - a) / (b - a)); return t * t * (3 - 2 * t); };
    const pull = up(0.08, 0.35) * (1 - up(0.9, 1.9)), tuck = up(0.8, 1.9) * (1 - up(3.9, 5.1)), open = up(4, 5.2) * (1 - up(5.9, TAU)), flip = Math.max(pull, tuck, open);
    pose.squash = Math.max(0, pose.squash - dt * 3.2);
    to('k', r.air ? 0.6 : brake ? 0.5 : 0, 12); to('lean', clamp(r.wheelie * 1.4), 12);
    to('pull', back ? pull : -pull, 14); to('tuck', tuck, 12); to('open', open, 10);
    const level = -0.6 * clamp(Math.atan2(Math.sin(ang), Math.cos(ang)), -0.8, 1.1), eyes = back ? 0.5 * pull + 0.65 * tuck - 0.35 * open : -0.45 * pull - 0.5 * tuck + 0.3 * open;
    to('look', level * (1 - flip) + eyes, 9);
  };
  const arc = (t) => Math.sin(Math.PI * clamp(t)) ** 0.6;
  const trickAt = (r) => (r.trick ? clamp(r.trick.t / S.TRICKS[r.trick.id].dur / S.HOME) : 0); // 0 to 1, done by the time the trick can be landed
  const trickTurn = (r) => { const t = trickAt(r); return t * t * (3 - 2 * t) * TAU; };
  const bikeLook = (r) => {
    const turn = trickTurn(r);
    return { roll: pose.roll, crank: r.crank, whip: r.trick?.id === 'whip' ? Math.cos(turn) : 1, bars: r.trick?.id === 'bars' ? Math.cos(turn) : 1 };
  };
  const body = (r, far = 0.05) => { // far: the flat view draws the far hand a little ahead, so that it shows
    const t = arc(trickAt(r)), is = (id) => (r.trick?.id === id ? t : 0);
    const k = clamp(pose.k + pose.squash), bob = r.air ? 0 : Math.sin(r.crank * 2) * 0.025 * (1 - k), sup = is('super'), bars = is('bars'), whip = is('whip');
    let hip = pt(P(-0.3, -1.07 + bob), P(-0.46, -0.9), k), sh = pt(P(0.05, -1.5 + bob * 0.6), P(0, -1.3), k), head = pt(P(0.2, -1.77 + bob * 0.5), P(0.18, -1.53), k);
    const bx = -0.48 + 0.28 * clamp(r.wheelie); // the hips start back, then come forward with the bike to stay over its wheel
    hip = pt(hip, P(bx, -1.03), pose.lean); sh = pt(sh, P(bx + 0.235, -1.46), pose.lean); head = pt(head, P(bx + 0.335, -1.73), pose.lean);
    const fwd = Math.max(0, -pose.pull), aft = Math.max(0, pose.pull);
    hip = pt(hip, P(-0.56, -0.98), aft); sh = pt(sh, P(-0.27, -1.4), aft); head = pt(head, P(-0.2, -1.69), aft);
    hip = pt(hip, P(-0.24, -1.14), fwd); sh = pt(sh, P(0.14, -1.46), fwd); head = pt(head, P(0.36, -1.66), fwd);
    hip = pt(hip, P(-0.42, -0.94), pose.tuck); sh = pt(sh, P(-0.01, -1.25), pose.tuck); head = pt(head, P(0.13, -1.51), pose.tuck);
    hip = pt(hip, P(-0.39, -1.07), pose.open); sh = pt(sh, P(-0.07, -1.45), pose.open); head = pt(head, P(0.08, -1.71), pose.open);
    { const a = -0.45 * pose.look * (1 - sup), dx = head.x - sh.x, dy = head.y - sh.y; head = P(sh.x + dx * Math.cos(a) - dy * Math.sin(a), sh.y + dx * Math.sin(a) + dy * Math.cos(a)); } // the neck bends with the look
    hip = pt(hip, P(-0.8, -1.33), sup); sh = pt(sh, P(-0.28, -1.42), sup); head = pt(head, P(-0.07, -1.58), sup);
    { const d = TRUNK / Math.hypot(sh.x - hip.x, sh.y - hip.y) - 1, x = (sh.x - hip.x) * d, y = (sh.y - hip.y) * d; sh = P(sh.x + x, sh.y + y); head = P(head.x + x, head.y + y); } // his back is one length in every pose
    const fa = pedal(r.crank, 0), fb = pedal(r.crank, 1);
    const ftA = pt(pt(P(fa.x - 0.02, fa.y - 0.06), P(-0.02, -0.76), whip), P(-1.66, -1.5), sup), ftB = pt(pt(P(fb.x - 0.02, fb.y - 0.06), P(0.08, -0.7), whip), P(-1.6, -1.34), sup);
    const haA = pt(GRIP, P(0.1, -1.24), bars), haB = pt(P(GRIP.x + far, GRIP.y - far * 0.2), P(0.1 + far * 4, -1.24 - far * 2), bars);
    return { hip, sh, head, ftA, ftB, haA, haB, knA: joint(hip, ftA, 0.46, 0.47, -1), knB: joint(hip, ftB, 0.46, 0.47, -1), elA: joint(sh, haA, 0.31, 0.3, 1), elB: joint(sh, haB, 0.31, 0.3, 1) };
  };

  // ---- Wipeouts: loose points joined by sticks, and a bike that tumbles on its own ------------------------
  let doll = null;
  const floorAt = (x) => { const w = inWater(x); return w ? w.level - 0.35 : S.height(clamp(x, 0, S.END)); };
  const startDoll = (run, e) => {
    const r = { ...run, trick: e.trick, ...S.stance({ ...run, wheelie: e.wheelie }) };
    const J = body(r), a = -r.ang, cs = Math.cos(a), sn = Math.sin(a), pts = {};
    for (const n in J) {
      const x = r.x + J[n].x * cs - J[n].y * sn, y = r.y - (J[n].x * sn + J[n].y * cs), kick = (hash(time + J[n].x) - 0.5) * 3;
      pts[n] = { x, y, px: x - (e.vx * 0.85 + kick - J[n].y * 1.5) * S.STEP, py: y - (Math.max(0, e.vy * 0.3) + 3.2 + kick) * S.STEP };
    }
    doll = { pts, acc: 0, bike: { x: r.x - 0.3 * Math.sin(r.ang), y: r.y + 0.3 * Math.cos(r.ang) - 0.3, vx: e.vx * 0.45, vy: 3.5, a: r.ang, w: e.why === 'loop' ? 5 : -4 - e.vx * 0.3 }, look: bikeLook(r) };
  };
  const stepDoll = (dt) => {
    doll.acc += dt;
    for (; doll.acc >= S.STEP; doll.acc -= S.STEP) {
      for (const n in doll.pts) {
        const p = doll.pts[n], wet = inWater(p.x) && p.y < inWater(p.x).level, drag = wet ? 0.95 : 0.999, vx = (p.x - p.px) * drag, vy = (p.y - p.py) * drag;
        p.px = p.x; p.py = p.y; p.x += vx; p.y += vy - (wet ? -6 : S.G) * S.STEP ** 2;
        const wall = inWater(p.px) && !inWater(p.x) && p.y < S.height(p.x) - 0.4;
        if (wall) { p.x = p.px; p.px = p.x + vx * 0.3; }
      }
      for (let i = 0; i < 4; i++) {
        for (const [a, b, len, least] of LINKS) {
          const p = doll.pts[a], q = doll.pts[b], dx = q.x - p.x, dy = q.y - p.y, d = Math.hypot(dx, dy) || 0.01, m = least && d > len ? 0 : ((d - len) / d) * 0.5;
          p.x += dx * m; p.y += dy * m; q.x -= dx * m; q.y -= dy * m;
        }
        for (const [a, j, b, way] of BENDS) { // a joint on the wrong side goes half way back and its ends give way; px, py move along, so this adds no speed
          const p = doll.pts[a], q = doll.pts[j], e = doll.pts[b], dx = e.x - p.x, dy = e.y - p.y, c = (dx * (q.y - p.y) - dy * (q.x - p.x)) / (dx * dx + dy * dy || 1e-6);
          if (c * way < 0) for (const [o, k] of [[q, 0.5], [p, -0.25], [e, -0.25]]) { o.x += dy * c * k; o.px += dy * c * k; o.y -= dx * c * k; o.py -= dx * c * k; }
        }
      }
      for (const n in doll.pts) {
        const p = doll.pts[n], f = S.height(clamp(p.x, 0, S.END)) + (n === 'head' ? 0.17 : 0.08);
        const bank = p.y < f - 0.4 && !inWater(p.x) && S.waters.find((w) => p.x > w.a - 1 && p.x < w.b + 1);
        if (bank) { p.x = p.px = p.x < (bank.a + bank.b) / 2 ? bank.a + 0.01 : bank.b - 0.01; continue; } // pulled into the face of a bank: back out to it, not up onto the deck
        if (!inWater(p.x) && p.y < f) { const vx = p.x - p.px, vy = p.y - p.py; p.y = f; p.py = f + vy * 0.35; p.px = p.x - vx * 0.94; }
      }
      const b = doll.bike, f = floorAt(b.x);
      b.vy -= S.G * S.STEP; b.y += b.vy * S.STEP;
      const nx = b.x + b.vx * S.STEP; if (floorAt(nx) > b.y + 0.6) b.vx *= -0.3; else b.x = nx;
      b.a += b.w * S.STEP;
      if (b.y < f) { b.y = f; b.vy = Math.abs(b.vy) * 0.42; b.vx *= 0.75; b.w *= 0.6; }
    }
  };
  const drop = () => { doll = null; };
  let air = false;
  // A rival comes in as states, not events: falls and landings are read from how they change.
  const follow = (r) => {
    if (r.state === 'down' && r.fall) { if (!doll) startDoll(r, r.fall); } else if (r.state !== 'timeup') drop();
    if (air && !r.air) pose.squash = 0.35;
    air = r.air;
  };
  return { pose, settle, body, bikeLook, trickTurn, startDoll, stepDoll, drop, follow, get doll() { return doll; } };
  };
  const mine = makeRig(), { pose } = mine;

  // ---- Particles ----------------------------------------------------------------------------------------
  let bits = [];
  const puff = (x, y, n, o) => { for (let i = 0; i < n && bits.length < 420; i++) { const a = o.dir + (Math.random() - 0.5) * o.fan, s = o.speed * (0.3 + Math.random()); bits.push({ x: x + (Math.random() - 0.5) * (o.wide || 0.3), y, vx: Math.cos(a) * s + (o.vx || 0), vy: Math.sin(a) * s, t: 0, life: o.life * (0.6 + Math.random() * 0.6), r: o.r * (0.5 + Math.random()), g: o.g, col: o.cols[(Math.random() * o.cols.length) | 0], grow: o.grow || 0, flat: o.flat, a: Math.random() * 6 }); } };
  const dust = () => (cam.x > PIER ? ['#b79bc0', '#7d6a92'] : [pal.path, css(mix(raw.path, raw.soil, 0.5))]);
  const event = (e, r) => {
    if (e.type === 'land') { pose.squash = clamp(0.35 + e.hard * 0.05); puff(e.x, e.y, 6 + e.hard * 1.6, { dir: Math.PI / 2, fan: 2.6, speed: 1.5 + e.hard * 0.14, life: 0.6, r: 0.16, g: 1, cols: dust(), grow: 0.5, wide: 1.2 }); if (!calm) cam.shake = e.hard * 0.008; }
    if (e.type === 'hop') pose.squash = 0;
    if (e.type === 'bail') { mine.startDoll(r, e); if (!calm) cam.shake = 0.28; cheer = 0; if (e.why !== 'water') puff(e.x, e.y + 0.3, 30, { dir: 1.2, fan: 2.8, speed: 4, life: 0.9, r: 0.2, g: 5, cols: e.why === 'crate' ? ['#f0b93a', '#7a4320', '#ffdf86'] : dust(), flat: e.why === 'crate' }); }
    if (e.type === 'bail' && inWater(e.x)) puff(e.x, inWater(e.x).level, 70, { dir: Math.PI / 2, fan: 1.1, speed: 8, life: 1.1, r: 0.11, g: 16, cols: ['#e9fbff', '#9fe0ea', '#ffffff'], wide: 1.4 });
    if (e.type === 'respawn') { mine.drop(); puff(e.x, e.y + 0.5, 22, { dir: 1.5, fan: 6.2, speed: 2.5, life: 0.5, r: 0.14, g: 0, cols: ['#fff6e0', '#8fe0d8'], grow: 0.4 }); }
    if (e.type === 'score' && e.pts >= 300) cheer = Math.min(1, cheer + e.pts / 2500);
    if (e.type === 'score' && e.pts >= 1800) puff(e.x, e.y + 1.2, 40, { dir: Math.PI / 2, fan: 3.4, speed: 6.5, life: 1.5, r: 0.09, g: 6, cols: SHIRTS, flat: true, vx: 6 });
    if (e.type === 'finish') { cheer = 1; for (const k of [-2.6, 2.6]) puff(e.x + k, e.y + 4.5, 110, { dir: Math.PI / 2, fan: 2.6, speed: 9, life: 3, r: 0.1, g: 5, cols: SHIRTS, flat: true, vx: 4 }); }
  };
  const particles = (dt) => {
    bits = bits.filter((b) => (b.t += dt) < b.life);
    for (const b of bits) {
      b.vy -= b.g * dt; b.vx *= 1 - 1.2 * dt; b.x += b.vx * dt; b.y += b.vy * dt;
      const k = 1 - b.t / b.life, s = (b.r + b.grow * (1 - k)) * ppm;
      c.globalAlpha = b.grow ? k * 0.5 : Math.min(1, k * 2);
      if (b.flat) { c.save(); c.translate(X(b.x), Y(b.y)); c.rotate(b.a + b.t * 7); rect(-s, -s * 0.5, s * 2, s * Math.abs(Math.cos(b.t * 9 + b.a)) + 1, b.col); c.restore(); } else disc(X(b.x), Y(b.y), s, b.col);
    }
    c.globalAlpha = 1;
  };

  // ---- Riders on the track ------------------------------------------------------------------------------
  const speedOf = (r) => (r.state === 'timeup' ? 0 : r.air ? Math.hypot(r.vx, r.vy) : r.v);
  const seat = (g, r, at, dt, brake, on) => { // one rider and bike, on the track or thrown off it
    const { doll } = g, speed = speedOf(r); g.pose.roll += (speed * dt) / 0.3; g.settle(r, at.ang, dt, brake);
    if (doll) {
      const b = doll.bike, J = {}; for (const n in doll.pts) J[n] = P(doll.pts[n].x - cam.x, -(doll.pts[n].y - cam.y));
      c.save(); c.translate(X(b.x), Y(b.y)); c.scale(ppm, ppm); c.translate(0, -0.3); c.rotate(-b.a); c.translate(0, 0.3); doll.look.roll += dt * 9; bike(doll.look); c.restore();
      c.save(); c.translate(X(cam.x), Y(cam.y)); c.scale(ppm, ppm); rider(J, 0.05); c.restore();
    } else {
      const p = on || S.stance(r, at); c.save(); c.translate(X(p.x), Y(p.y)); c.scale(ppm, ppm); c.rotate(-p.ang);
      const J = g.body(r); bike(g.bikeLook(r)); rider(J, Math.sin(time * 22) * 0.035 * clamp(speed / 10)); c.restore();
    }
  };
  // The others: each drawn whole on a sheet of its own, tinted, and laid down half see-through.
  const ghosts = []; let sheet;
  const rivals = (list, dt) => {
    for (const q of list) {
      const g = ghosts[q.slot] ||= makeRig(), r = q.run; g.follow(r); if (g.doll) g.stepDoll(dt);
      const x = X(g.doll ? g.doll.pts.hip.x : r.x), y = Y(g.doll ? g.doll.pts.hip.y + 0.9 : r.y + 2.1); q.tag = { x: x * (canvas.clientWidth / W), y: y * (canvas.clientHeight / H) };
      if (x < -3 * ppm || x > W + 3 * ppm) continue;
      sheet ||= document.createElement('canvas').getContext('2d'); if (sheet.canvas.width !== W || sheet.canvas.height !== H) { sheet.canvas.width = W; sheet.canvas.height = H; }
      const page = c; c = sheet; c.setTransform(1, 0, 0, 1, 0, 0); c.globalCompositeOperation = 'source-over'; c.clearRect(0, 0, W, H); seat(g, r, r, dt, false);
      c.globalCompositeOperation = 'source-atop'; c.globalAlpha = 0.5; c.fillStyle = root.Net.SEATS[q.slot].css; c.fillRect(0, 0, W, H); c.globalAlpha = 1;
      c = page; c.globalAlpha = 0.45; c.drawImage(sheet.canvas, 0, 0); c.globalAlpha = 1;
    }
  };

  // ---- One frame ----------------------------------------------------------------------------------------
  // `at` is the run's position blended between its last two steps, so motion is even at any refresh rate.
  const frame = (r, at, dt, o) => {
    time += dt; calm = o.calm;
    const ease = (v, to, rate) => v + (to - v) * (1 - Math.exp(-rate * dt)), down = (r.state === 'down' || r.state === 'timeup') && mine.doll, speed = speedOf(r);
    if (down) mine.stepDoll(dt); else mine.drop();
    cheer = Math.max(r.state === 'done' ? 0.8 : 0, cheer - dt * 0.35);

    const tx = down ? mine.doll.pts.hip.x : at.x;
    if (Math.abs(tx - cam.last) > 1.5 + speed * dt) cam.off = cam.x - tx;
    cam.last = tx; cam.off *= Math.exp(-5 * dt); cam.x = tx + cam.off;
    const portrait = H > W, high = at.y - Math.max(S.height(at.x), base(at.x));
    cam.fx = ease(cam.fx, o.title ? (portrait ? 0.42 : 0.66) : 0.3, 2.4);
    cam.zoom = ease(cam.zoom, o.title ? 1.25 : 1.04 - clamp(speed / 20) * 0.14 - clamp(high / 7) * 0.24, 3);
    const mid = levelAround(cam.x + 3), around = levelAround(cam.x);
    cam.level = Math.abs(cam.level - around) > 14 ? around : ease(cam.level, around, 3);
    cam.y = Math.abs(cam.y - at.y) > 14 ? at.y : ease(cam.y, lerp(mid, Math.max(mid - 2, at.y), down ? 0.2 : 0.3), 5);
    cam.shake = Math.max(0, cam.shake - dt * 0.8);
    ppm = Math.min(H / 11.5, W / 13) * cam.zoom;
    setPalette(cam.x);

    c.setTransform(1, 0, 0, 1, 0, 0);
    sky(); sea();
    if (cam.shake) c.translate(Math.sin(time * 71) * cam.shake * ppm, Math.cos(time * 93) * cam.shake * ppm);
    backdrop();
    const v = [cam.x - (W * cam.fx) / ppm - 1, cam.x + (W * (1 - cam.fx)) / ppm + 1];
    trackside(v);
    if (v[1] > PIER) { pilings(v); water(PIER, S.END + 60, 0, v); }
    for (const w of S.waters) if (w.a < PIER && visible(w.a, w.b, v)) water(w.a, w.b, w.level, v);
    earth(v); planks(v); ramps(v); obstacles(v);

    // A shadow under the bike shows where it will come down.
    const gx = X(at.x), gy = Y(S.height(at.x));
    if (!inWater(at.x) && !down) { const k = clamp(1 - high / 9, 0.25); c.beginPath(); c.ellipse(gx, gy + ppm * 0.03, ppm * 0.75 * (0.6 + 0.4 * k), ppm * 0.1, -Math.atan(S.slope(at.x)), 0, TAU); c.fillStyle = css(raw.deep, 0.5 * k); c.fill(); }

    rivals(o.rivals || [], dt);
    seat(mine, r, at, dt, o.brake, o.on);
    if (!down && !r.air && speed > 7 && Math.random() < dt * speed * 1.4) puff(at.x - 0.55, at.y + 0.05, 1, { dir: 2.4, fan: 1, speed: 1.2, life: 0.5, r: 0.07, g: 0.5, cols: dust(), grow: 0.3 });
    particles(dt); grassFront(v); foreground();
  };
  const reset = () => { mine.drop(); bits = []; cam.shake = 0; cam.off = 0; cam.last = 3; cheer = 0; pose.squash = 0; };

  // The 3D view poses the same rider and tumbles the same doll.
  const rig = Object.assign(mine, { REAR, FRONT, BB, HEAD, GRIP, pedal });
  root.Draw = { init, resize, frame, event, reset, rig, makeRig, dress: (slot) => { coat = root.Net.SEATS[slot].css; } };
})(globalThis);
