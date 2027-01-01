// Saltline: the rider's clothed body. Jacket, jeans, neck and wrists are sculpted once as distance fields around a
// riding pose, turned into meshes, and bent by bones. RiderBody.build() returns { group, pose(J, loose), dress(color) }.
// Folds are painted into maps laid around the torso, arms and legs: the sculpting pushes the surface out by them and the
// shader lights them per pixel, so the cloth stays crisp between the vertices. Everything lives in the riding pose, so nothing swims.
(function (root) {
  'use strict';
  const T = root.THREE, World = root.World;
  if (!T || !World) return;
  const PI = Math.PI, TAU = PI * 2, { atan2, hypot, sqrt, abs, min, max, cos, sin, floor, ceil, exp } = Math;
  const lerp = (a, b, t) => a + (b - a) * t;
  const clamp = (v, a = 0, b = 1) => max(a, min(b, v));
  const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
  const wrap = (a, mid = 0) => a - TAU * Math.round((a - mid) / TAU);
  const dice = (a) => () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };

  // ---- The pose he is sculpted in: close to riding, but arms and knees a little apart so nothing fuses -----
  const HIP = [-0.3, 1.047], SHO = [0.05, 1.486], HEAD = [0.2, 1.758];
  const ARM = [[0.05, 1.486, 0.172], [0.005, 1.21, 0.35], [0.285, 1.09, 0.3]], LEG = [[-0.3, 1.047, 0.09], [0.09, 0.795, 0.18], [-0.04, 0.355, 0.15]];
  const CUFF = 0.05, HEM = -0.01; // how far the sleeve stops short of the grip, and the jeans run past the ankle

  // A bone's frame: t along it, n in the riding plane (front of a leg, inside of an elbow, back of the torso), b sideways.
  const frameOf = (a, b) => {
    const dx = b[0] - a[0], dy = b[1] - a[1], dz = b[2] - a[2], flat = hypot(dx, dy), al = atan2(dy, dx), ta = atan2(dz, flat), ca = cos(al), sa = sin(al), ct = cos(ta), st = sin(ta);
    return { o: a, al, ta, L: hypot(flat, dz), t: [ca * ct, sa * ct, st], n: [-sa, ca, 0], b: [-ca * st, -sa * st, ct] };
  };

  // ---- Fold maps. Three strips, each with the angle around the limb across and the distance along it down ---
  const NU = 256, NV = 256, strips = (spans) => {
    const H = new Float32Array(NU * NV * 3), C = new Float32Array(NU * NV * 3), wx = new Float32Array(NU * NV), wy = new Float32Array(NU * NV);
    { // the same slow wobble under every stroke, so no fold is drawn with a ruler
      const r = dice(5), q = [...Array(7)].map(() => [1 + floor(r() * 4), 1 + r() * 5, r() * TAU, r() * TAU]);
      for (let j = 0, k = 0; j < NV; j++) for (let i = 0; i < NU; i++, k++) for (const [a, b, c, d] of q) { const p = (i / NU) * TAU * a + (j / NV) * TAU * b; wx[k] += sin(p + c) * 0.0024; wy[k] += sin(p + d) * 0.0024; }
    }
    // One fold: a ridge from (s0, a0) to (s1, a1), bowed by `bow` metres along the limb, with a pinched valley on one side.
    const fold = (R, s0, a0, s1, a1, w, h, bow = 0, pinch = 0.55) => {
      const { lo, hi, r } = spans[R], sy = (hi - lo) / NV, sx = (TAU * r) / NU, N = 9, px = [], py = [];
      for (let i = 0; i < N; i++) { const t = i / (N - 1); px.push(lerp(a0, a1, t) * r); py.push(lerp(s0, s1, t) + bow * 4 * t * (1 - t)); }
      const pad = w * 3.2 + 0.012, i0 = floor((min(...px) - pad) / sx), i1 = ceil((max(...px) + pad) / sx), j0 = max(0, floor((min(...py) - pad - lo) / sy)), j1 = min(NV - 1, ceil((max(...py) + pad - lo) / sy));
      for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
        const c = (((i + NU / 2) % NU) + NU) % NU, k = j * NU + c, x = i * sx + wx[k], y = lo + j * sy + wy[k]; let best = 1e9, at = 0, sd = 0;
        for (let n = 0; n < N - 1; n++) {
          const ex = px[n + 1] - px[n], ey = py[n + 1] - py[n], qx = x - px[n], qy = y - py[n], t = clamp((qx * ex + qy * ey) / (ex * ex + ey * ey)), dx = qx - ex * t, dy = qy - ey * t, d = dx * dx + dy * dy;
          if (d < best) { best = d; at = (n + t) / (N - 1); sd = ex * qy - ey * qx; }
        }
        const e = sin(PI * clamp(at * 0.94 + 0.03)) ** 0.7, q = sqrt(best) / (w * (0.55 + 0.45 * e)), s = sd > 0 ? q : -q; if (q > 3.2) continue;
        H[R * NU * NV + k] += h * e * (exp(-q * q * 1.15) - pinch * exp(-((s - 1.55) ** 2) * 1.5) - pinch * 0.3 * exp(-((s + 1.6) ** 2) * 1.5));
      }
    };
    const crumple = (R, n, h, seed) => { const g = dice(seed), { lo, hi, r } = spans[R]; for (let i = 0; i < n; i++) { const s = lerp(lo, hi, g()), a = g() * TAU, d = g() * PI, l = 0.02 + g() * 0.035; fold(R, s - sin(d) * l, a - (cos(d) * l) / r, s + sin(d) * l, a + (cos(d) * l) / r, 0.005 + g() * 0.005, h * (0.4 + g()), (g() - 0.5) * 0.02); } };
    const finish = () => { // C: how far each point stands above its surroundings; creases are dark and dirty, ridges rubbed pale
      const A = new Float32Array(NU), B = new Float32Array(NU * NV), m = 4;
      for (let R = 0; R < 3; R++) {
        const o = R * NU * NV; let lim = 0;
        for (let k = o; k < o + NU * NV; k++) H[k] = 0.018 * Math.tanh(H[k] / 0.018); // crossing folds do not pile up
        for (let j = 0; j < NV; j++) { let s = 0; const q = o + j * NU; for (let i = -m; i <= m; i++) s += H[q + ((i + NU) % NU)]; for (let i = 0; i < NU; i++) { B[j * NU + i] = s / (2 * m + 1); s += H[q + ((i + m + 1) % NU)] - H[q + ((i - m + NU) % NU)]; } }
        for (let i = 0; i < NU; i++) { let s = 0; const at = (j) => B[clamp(j, 0, NV - 1) * NU + i]; for (let j = -m; j <= m; j++) s += at(j); for (let j = 0; j < NV; j++) { C[o + j * NU + i] = H[o + j * NU + i] - s / (2 * m + 1); s += at(j + m + 1) - at(j - m); } }
      }
      const d = new Uint16Array(NU * NV * 6), hf = T.DataUtils.toHalfFloat; for (let k = 0; k < H.length; k++) { d[k * 2] = hf(H[k] * 100); d[k * 2 + 1] = hf(C[k] * 100); } // centimetres: half floats keep more of them
      const t = new T.DataTexture(d, NU, NV * 3, T.RGFormat, T.HalfFloatType); t.wrapS = T.RepeatWrapping; t.magFilter = T.LinearFilter; t.minFilter = T.LinearMipmapLinearFilter; t.generateMipmaps = true; t.needsUpdate = true; return t;
    };
    const read = (R, s, a) => {
      const { lo, hi } = spans[R], v = clamp(((s - lo) / (hi - lo)) * NV, 0, NV - 1.001), u = (a / TAU + 0.5) * NU, j = v | 0, i = floor(u), fv = v - j, fu = u - i, a0 = i & (NU - 1), a1 = (i + 1) & (NU - 1), o = (R * NV + j) * NU;
      return lerp(lerp(H[o + a0], H[o + a1], fu), lerp(H[o + NU + a0], H[o + NU + a1], fu), fv);
    };
    return { fold, crumple, finish, read };
  };

  // ---- Shapes ---------------------------------------------------------------------------------------------
  // A smooth table through [s, a, b, c...] rows.
  const table = (rows) => {
    const lo = rows[0][0], hi = rows[rows.length - 1][0], n = 128, k = rows[0].length - 1, d = new Float32Array((n + 1) * k);
    for (let i = 0, j = 0; i <= n; i++) {
      const s = lerp(lo, hi, i / n); while (j < rows.length - 2 && s > rows[j + 1][0]) j++;
      const p = rows[max(0, j - 1)], a = rows[j], b = rows[j + 1], q = rows[min(rows.length - 1, j + 2)], w = b[0] - a[0], t = (s - a[0]) / w;
      for (let c = 1; c <= k; c++) { const ma = ((b[c] - p[c]) / (b[0] - p[0])) * w, mb = ((q[c] - a[c]) / (q[0] - a[0])) * w; d[i * k + c - 1] = (2 * t ** 3 - 3 * t * t + 1) * a[c] + (t ** 3 - 2 * t * t + t) * ma + (3 * t * t - 2 * t ** 3) * b[c] + (t ** 3 - t * t) * mb; }
    }
    const f = (s) => { const q = clamp(((s - lo) / (hi - lo)) * n, 0, n - 0.001), i = q | 0, u = q - i, o = i * k; f.a = d[o] + (d[o + k] - d[o]) * u; f.b = d[o + 1] + (d[o + k + 1] - d[o + 1]) * u; f.c = d[o + 2] + (d[o + k + 2] - d[o + 2]) * u; };
    return f;
  };
  const smin = (a, b, k) => { const h = k - abs(a - b); return h > 0 ? min(a, b) - (h * h) / (4 * k) : min(a, b); };
  const smax = (a, b, k) => -smin(-a, -b, k);

  // The spine: a curve through hips, rounded back, shoulders and neck. TS is the distance along it from the hips, TO how far behind it.
  let TS = 0, TO = 0;
  const spine = (() => {
    const dx = SHO[0] - HIP[0], dy = SHO[1] - HIP[1], L = hypot(dx, dy), d = [dx / L, dy / L], hx = HEAD[0] - SHO[0], hy = HEAD[1] - SHO[1], hl = hypot(hx, hy), n = [-d[1], d[0]];
    const pts = [[HIP[0] - d[0] * 0.2 + n[0] * -0.01, HIP[1] - d[1] * 0.2 + n[1] * -0.01], HIP, [HIP[0] + dx * 0.5 + n[0] * 0.05, HIP[1] + dy * 0.5 + n[1] * 0.05], SHO, [SHO[0] + (hx / hl) * 0.12, SHO[1] + (hy / hl) * 0.12], [SHO[0] + (hx / hl) * 0.26, SHO[1] + (hy / hl) * 0.26]].map((p) => new T.Vector3(p[0], p[1], 0));
    const c = new T.CatmullRomCurve3(pts).getPoints(60), s = [0]; let zero = 0;
    for (let i = 1; i < c.length; i++) s.push(s[i - 1] + c[i].distanceTo(c[i - 1])); for (let i = 0, b = 9; i < c.length; i++) { const e = hypot(c[i].x - HIP[0], c[i].y - HIP[1]); if (e < b) { b = e; zero = s[i]; } }
    const X0 = -0.75, Y0 = 0.7, st = 0.01, W = 130, H = 125, S = new Float32Array(W * H), O = new Float32Array(W * H);
    for (let j = 0, k = 0; j < H; j++) for (let i = 0; i < W; i++, k++) {
      const x = X0 + i * st, y = Y0 + j * st; let best = 1e9;
      for (let m = 0; m < c.length - 1; m++) {
        const ex = c[m + 1].x - c[m].x, ey = c[m + 1].y - c[m].y, l = s[m + 1] - s[m]; let t = ((x - c[m].x) * ex + (y - c[m].y) * ey) / (l * l); t = max(m ? 0 : -99, min(m < c.length - 2 ? 1 : 99, t));
        const qx = x - c[m].x - ex * t, qy = y - c[m].y - ey * t, e = qx * qx + qy * qy; if (e < best) { best = e; S[k] = s[m] + t * l - zero; O[k] = sqrt(e) * (ex * qy - ey * qx > 0 ? 1 : -1); }
      }
    }
    return (x, y) => { const u = clamp((x - X0) / st, 0, W - 1.001), v = clamp((y - Y0) / st, 0, H - 1.001), i = u | 0, j = v | 0, a = u - i, b = v - j, k = j * W + i; TS = lerp(lerp(S[k], S[k + 1], a), lerp(S[k + W], S[k + W + 1], a), b); TO = lerp(lerp(O[k], O[k + 1], a), lerp(O[k + W], O[k + W + 1], a), b); };
  })();
  const oval = (o, z, a, b) => { const r = sqrt(o * o + z * z); if (r < 1e-5) return -min(a, b); const p = (o * o) / (a * a), q = (z * z) / (b * b); return r - r / (0.6 * sqrt(p + q) + 0.4 * sqrt(sqrt(p * p + q * q))); }; // a little boxier than an ellipse, as ribs are
  const ball = (x, y, z, cx, cy, cz, a, b, c) => { const p = (x - cx) / a, q = (y - cy) / b, r = (z - cz) / c, k = sqrt(p * p + q * q + r * r), m = sqrt((p / a) ** 2 + (q / b) ** 2 + (r / c) ** 2); return m < 1e-6 ? -min(a, b, c) : (k * (k - 1)) / m; };

  // A limb of two bones. Each call leaves the distance in LD, and where the point sits on it in LS (along), LC (toward n), LN (outward).
  let LD = 0, LS = 0, LC = 0, LN = 0, LE = 0;
  const limb = ([A, B, C], rows, crease) => {
    const p = frameOf(A, B), q = frameOf(B, C), f = table(rows), m = { p, q, L: p.L + q.L, bend: Math.acos(p.t[0] * q.t[0] + p.t[1] * q.t[1] + p.t[2] * q.t[2]) };
    const mid = [0, 1, 2].map((i) => p.t[i] + q.t[i]); mid.push(hypot(...mid));
    const one = (g, x, y, z, from, lo, hi) => {
      const qx = x - g.o[0], qy = y - g.o[1], qz = z - g.o[2], a = qx * g.t[0] + qy * g.t[1] + qz * g.t[2], k = a < lo ? lo : a > hi ? hi : a, e = a - k; f(from + k);
      const c = qx * g.n[0] + qy * g.n[1] - f.c, n = qx * g.b[0] + qy * g.b[1] + qz * g.b[2], r = sqrt(c * c + n * n + e * e), u = c / f.a, v = n / f.b, w = e / ((f.a + f.b) * 0.5);
      LC = c; LN = n; LS = from + a; return r < 1e-5 ? -f.a : r - r / sqrt(u * u + v * v + w * w);
    };
    m.at = (x, y, z) => { const a = one(p, x, y, z, 0, 0, p.L), c = LC, n = LN, s = LS, b = one(q, x, y, z, p.L, 0, 9); LE = LS - m.L; if (a < b) { LC = c; LN = n; LS = min(s, p.L); } else LS = max(LS, p.L); LD = smin(a, b, crease);
      const r = ((x - B[0]) * mid[0] + (y - B[1]) * mid[1] + (z - B[2]) * mid[2]) / mid[3], k = smooth(0.12, 0.03, abs(r)); LS += (p.L + r / (mid[3] / 2) - LS) * k; }; // measured across the crease near the joint, where the two bones disagree
    return m;
  };
  const arm = limb(ARM, [[0, 0.072, 0.07, 0], [0.06, 0.071, 0.068, -0.002], [0.16, 0.066, 0.063, -0.002], [0.27, 0.06, 0.059, -0.003], [0.335, 0.058, 0.058, -0.004], [0.4, 0.059, 0.058, -0.002], [0.47, 0.055, 0.053, -0.004], [0.55, 0.049, 0.048, -0.005], [0.585, 0.044, 0.045, -0.002], [0.6, 0.042, 0.043, 0], [0.66, 0.041, 0.042, 0]], 0.036);
  const leg = limb(LEG, [[0, 0.1, 0.098, 0], [0.1, 0.101, 0.096, -0.004], [0.22, 0.095, 0.09, -0.005], [0.36, 0.083, 0.08, -0.002], [0.45, 0.076, 0.077, 0.003], [0.52, 0.075, 0.076, 0], [0.6, 0.077, 0.074, -0.012], [0.7, 0.074, 0.071, -0.013], [0.8, 0.07, 0.069, -0.008], [0.88, 0.071, 0.07, -0.003], [0.95, 0.074, 0.071, 0]], 0.045);
  const wrist = limb(ARM, [[0, 0.03, 0.03, 0], [0.5, 0.03, 0.03, 0], [0.56, 0.025, 0.029, 0], [0.66, 0.026, 0.031, 0]], 0.01);
  const ARM_END = arm.L - CUFF, LEG_END = leg.L - HEM;

  const coat = table([[-0.11, 0.122, 0.118, 0.178], [-0.055, 0.124, 0.124, 0.18], [-0.025, 0.133, 0.138, 0.19], [0.03, 0.136, 0.148, 0.192], [0.13, 0.13, 0.145, 0.184], [0.24, 0.131, 0.138, 0.182], [0.35, 0.138, 0.134, 0.188], [0.45, 0.13, 0.128, 0.18], [0.53, 0.105, 0.11, 0.15], [0.59, 0.083, 0.09, 0.104], [0.625, 0.077, 0.084, 0.085], [0.66, 0.077, 0.085, 0.081], [0.74, 0.081, 0.092, 0.084]]);
  const seat = table([[-0.2, 0.08, 0.085, 0.13], [-0.1, 0.1, 0.1, 0.16], [-0.04, 0.108, 0.106, 0.165], [0.02, 0.106, 0.106, 0.16], [0.08, 0.104, 0.106, 0.156]]);
  const neck = table([[0.5, 0.064, 0.064, 0.074], [0.6, 0.06, 0.063, 0.063], [0.7, 0.059, 0.061, 0.058], [0.82, 0.058, 0.054, 0.057]]);
  let DT = 0; // distance to the trunk alone: what decides where trunk ends and limb begins
  const nape = [SHO[0] + 0.012, SHO[1] + 0.03]; // the muscle from neck to shoulder runs from here to the shoulder joint
  const slope = (x, y, z) => { const qx = x - nape[0], qy = y - nape[1], qz = z - 0.03, ex = ARM[0][0] - nape[0], ey = ARM[0][1] - nape[1], ez = 0.13, t = clamp((qx * ex + qy * ey + qz * ez) / (ex * ex + ey * ey + ez * ez)); return hypot(qx - ex * t, qy - ey * t, qz - ez * t) - lerp(0.07, 0.066, t); };
  const near = 0.05;
  const glute = [HIP[0] - 0.018, HIP[1] - 0.072];
  const hemAt = (o, q) => -0.085 + 0.125 * smooth(0.1, -0.15, o) - 0.045 * smooth(0.09, 0.03, q) * smooth(0, -0.1, o); // the hem rides up where the thighs lift it
  const jacket = (M) => (x, y, z, folds) => {
    const q = abs(z); spine(x, y); const s = TS, o = TO; coat(s);
    let d = smin(oval(o, z, o > 0 ? coat.a : coat.b, coat.c), slope(x, y, q), 0.05);
    if (folds && d < near && d > -near) d -= M.read(0, s, atan2(z, o)) * smooth(0.62, 0.56, s);
    if (s < 0.16) { leg.at(x, y, q); d = smin(d, smax(smin(LD, ball(x, y, q, glute[0], glute[1], 0.082, 0.096, 0.102, 0.09), 0.05) - 0.013, -0.165 - o, 0.03), 0.045); d = smax(d, hemAt(o, q) - s, 0.008); } // hangs over hips and thighs
    d = smax(d, s - 0.632, 0.01); DT = d;
    arm.at(x, y, q); let a = LD;
    if (folds && a < near && a > -near) a -= M.read(z > 0 ? 1 : 2, LS, atan2(LN, LC)) * smooth(-0.03, 0.05, LS);
    LD = a = smax(a, LE + CUFF, 0.006); return smin(d, a, 0.035);
  };
  const collar = (x, y, z) => { // stands around the neck, a little open at the throat
    spine(x, y); coat(TS); const s = TS, o = TO, f = max(0, s - 0.63) * 0.16; LD = 1; LS = 0; LC = 0.01; LN = 0;
    let d = abs(oval(o, z, (o > 0 ? coat.a : coat.b) + f, coat.c + f)) - 0.0058; d = smax(smax(d, s - 0.704 - 0.06 * o - 0.01 * cos(atan2(z, o) * 2), 0.005), 0.605 - s, 0.005);
    return DT = o < 0 ? smax(d, 0.004 + max(0, s - 0.63) * 0.42 - abs(z), 0.006) : d;
  };
  const jeans = (M) => (x, y, z, folds) => {
    const q = abs(z); spine(x, y); const s = TS, o = TO; seat(s);
    let d = smax(oval(o, z, o > 0 ? seat.a : seat.b, seat.c), -0.14 - s, 0.06);
    d = smin(d, ball(x, y, q, glute[0], glute[1], 0.082, 0.089, 0.1, 0.09), 0.06); d = smax(d, s - 0.05, 0.006);
    if (folds && d < near && d > -near) d -= M.read(0, s, atan2(z, o));
    DT = d; leg.at(x, y, q); let a = LD;
    if (folds && a < near && a > -near) a -= M.read(z > 0 ? 1 : 2, LS, atan2(LN, LC)) * smooth(-0.03, 0.06, LS);
    LD = a = smax(a, LE + HEM, 0.007); return smin(d, a, 0.045);
  };
  const skin = (x, y, z) => { // neck and wrists, the only skin that shows
    const q = abs(z); spine(x, y); neck(TS); let d = smax(smax(oval(TO, z, TO > 0 ? neck.a : neck.b, neck.c), 0.56 - TS, 0.01), TS - 0.8, 0.01);
    d = smin(d, hypot(TO + 0.05, (TS - 0.695) * 0.7, z) - 0.013, 0.02); // the Adam's apple
    DT = d; wrist.at(x, y, q); LD = smax(smax(LD, LE + 0.012, 0.01), arm.L - 0.1 - LS, 0.01); return min(d, LD);
  };

  // ---- From field to mesh: surface nets, looking only where the surface can be -----------------------------
  const nets = (F, [x0, y0, z0, x1, y1, z1], h, slack) => {
    const B = 4, bx = ceil((x1 - x0) / h / B), by = ceil((y1 - y0) / h / B), bz = ceil((z1 - z0) / h / B), X = bx * B + 1, Y = by * B + 1, Z = bz * B + 1, XY = X * Y;
    const val = new Float32Array(XY * Z).fill(NaN), cell = new Int32Array(XY * Z).fill(-1), pos = [], own = [], idx = [], reach = B * h * 0.87 * 1.3 + slack;
    const step = [1, X, XY], c8 = [0, 1, X, X + 1, XY, XY + 1, XY + X, XY + X + 1], E = [[0, 1], [2, 3], [4, 5], [6, 7], [0, 2], [1, 3], [4, 6], [5, 7], [0, 4], [1, 5], [2, 6], [3, 7]];
    for (let k = 0; k < bz; k++) for (let j = 0; j < by; j++) for (let i = 0; i < bx; i++) {
      if (abs(F(x0 + (i + 0.5) * B * h, y0 + (j + 0.5) * B * h, z0 + (k + 0.5) * B * h, false)) > reach) continue;
      for (let c = k * B; c <= k * B + B; c++) for (let b = j * B; b <= j * B + B; b++) for (let a = i * B; a <= i * B + B; a++) { const n = a + b * X + c * XY; if (val[n] !== val[n]) val[n] = F(x0 + a * h, y0 + b * h, z0 + c * h, true); }
      for (let c = k * B; c < k * B + B; c++) for (let b = j * B; b < j * B + B; b++) for (let a = i * B; a < i * B + B; a++) {
        const n = a + b * X + c * XY; let m = 0; for (let e = 0; e < 8; e++) if (val[n + c8[e]] < 0) m |= 1 << e; if (m === 0 || m === 255) continue;
        let px = 0, py = 0, pz = 0, w = 0;
        for (const [u, v] of E) { const p = val[n + c8[u]], q = val[n + c8[v]]; if (p < 0 === q < 0) continue; const t = p / (p - q), g = v - u; px += (u & 1) + (g === 1 ? t : 0); py += ((u >> 1) & 1) + (g === 2 ? t : 0); pz += (u >> 2) + (g === 4 ? t : 0); w++; }
        cell[n] = own.length; own.push(n); pos.push(x0 + (a + px / w) * h, y0 + (b + py / w) * h, z0 + (c + pz / w) * h);
      }
    }
    for (const n of own) for (let a = 0; a < 3; a++) {
      const p = val[n] < 0, q = val[n + step[a]]; if (p === q < 0) continue;
      const b = step[(a + 1) % 3], c = step[(a + 2) % 3], v = [cell[n], cell[n - b], cell[n - b - c], cell[n - c]]; if (v[1] < 0 || v[2] < 0 || v[3] < 0) continue;
      if (!p) v.reverse(); const D = (i, j) => hypot(pos[v[i] * 3] - pos[v[j] * 3], pos[v[i] * 3 + 1] - pos[v[j] * 3 + 1], pos[v[i] * 3 + 2] - pos[v[j] * 3 + 2]);
      if (D(0, 2) < D(1, 3)) idx.push(v[0], v[1], v[2], v[0], v[2], v[3]); else idx.push(v[0], v[1], v[3], v[1], v[2], v[3]);
    }
    return { pos, idx };
  };

  // ---- Bones ------------------------------------------------------------------------------------------------
  // 0 pelvis, 1 spine, 2 chest, 3 neck, then for each side: half shoulder, upper arm, half elbow, forearm, half hip, thigh, half knee, shin.
  // The half bones turn half as far as the joint, which keeps elbows, knees and the seat from collapsing when they bend.
  const KN = [0.03, 0.24, 0.42, 0.68];
  const weigh = (s, v, base, out) => { // torso bones by height, then along the limb as v runs from 0 (trunk) to 4 (last bone)
    out.fill(0); const i = s < KN[1] ? 0 : s < KN[2] ? 1 : 2, t = smooth(KN[i], KN[i + 1], s), u = clamp(v, 0, 3.9999), j = u | 0, f = u - j;
    out[0] = i; out[1] = i + 1; out[2] = base + max(0, j - 1); out[3] = base + j;
    if (!j) { out[4] = (1 - t) * (1 - f); out[5] = t * (1 - f); out[7] = f; } else { out[6] = 1 - f; out[7] = f; }
  };
  const body = (F, M, box, h, lim, base, root, hide, hem) => {
    const { pos, idx } = nets(F, box, h, M ? 0.02 : 0.012), n = pos.length / 3, P = new Float32Array(pos), N = new Float32Array(n * 3), SI = new Uint16Array(n * 4), SW = new Float32Array(n * 4), aT = new Float32Array(n * 3), aL = new Float32Array(n * 4), aO = new Float32Array(n), aF = new Float32Array(n * 2), w = new Float32Array(8), e = M ? 0.005 : 0.0022; // thin walls need a closer look
    const mid = [0, 1, 2].map((i) => lim.p.t[i] + lim.q.t[i]), ml = hypot(...mid), J = lim.q.o, A = lim.p.o;
    for (let i = 0; i < n; i++) {
      const k = i * 3; let x = P[k], y = P[k + 1], z = P[k + 2];
      const a = F(x + e, y - e, z - e), b = F(x - e, y - e, z + e), c = F(x - e, y + e, z - e), d = F(x + e, y + e, z + e); let nx = a - b - c + d, ny = -a - b + c + d, nz = -a + b - c + d; const l = hypot(nx, ny, nz) || 1; nx /= l; ny /= l; nz /= l;
      const off = clamp(F(x, y, z, true), -h * 0.7, h * 0.7); x -= nx * off; y -= ny * off; z -= nz * off; // from near the surface onto it
      if (M) aF[i * 2] = clamp(F(x, y, z), -0.018, 0.018); // how far this fold stands out: a straight arm smooths it away
      F(x, y, z, true);
      const g = smooth(-0.012, 0.03, DT - LD), q = abs(z), m = (x - A[0]) * lim.p.t[0] + (y - A[1]) * lim.p.t[1] + (q - A[2]) * lim.p.t[2], r = ((x - J[0]) * mid[0] + (y - J[1]) * mid[1] + (q - J[2]) * mid[2]) / ml;
      const v = m > 0.12 && g > 0.9 ? 2 + smooth(-root[2], root[2] * 0.2, r) + smooth(-root[2] * 0.2, root[2], r) : min(g * 2.05, 2 * smooth(root[0], root[1], m));
      weigh(TS, v, base + (z > 0 ? 0 : 8), w); for (let j = 0; j < 4; j++) { SI[i * 4 + j] = w[j]; SW[i * 4 + j] = w[j + 4]; }
      if (hem) { const u = 0.55 * smooth(0.12, -0.02, TS) * smooth(0.02, 0.09, q) * smooth(0.09, -0.06, TO); if (v < 0.01 && u > 0) { SI[i * 4 + 2] = z > 0 ? 8 : 16; SW[i * 4 + 2] = u; SW[i * 4] *= 1 - u; SW[i * 4 + 1] *= 1 - u; } aF[i * 2 + 1] = smooth(0.5, 0.3, TS) * smooth(0.07, -0.03, TO) * (1 - smooth(0, 0.3, v)); } // the hem gives way to a raised thigh
      aT.set([TS, TO, z], k); aL.set([LS, LC, LN, g], i * 4); P[k] = x; P[k + 1] = y; P[k + 2] = z; N[k] = nx; N[k + 1] = ny; N[k + 2] = nz;
      let oc = 0; for (const [r1, f] of [[0.022, 0.3], [0.055, 0.36], [0.12, 0.34]]) oc += f * clamp(1 - hide(x + nx * r1, y + ny * r1, z + nz * r1) / r1, 0, 1.3); aO[i] = clamp(1 - oc, 0.06);
    }
    const g = new T.BufferGeometry(); for (const [name, d, s] of [['position', P, 3], ['normal', N, 3], ['skinIndex', SI, 4], ['skinWeight', SW, 4], ['aT', aT, 3], ['aL', aL, 4], ['aO', aO, 1], ['aF', aF, 2]]) g.setAttribute(name, new T.BufferAttribute(d, s)); g.setIndex(idx); return g;
  };

  // ---- Cloth and skin ----------------------------------------------------------------------------------------
  // In a recipe: P is the point in the sculpting pose, t = (along the spine, angle round it), l = the same on the limb, w how much it
  // belongs to the limb, f = (fold height, height above its surroundings) in cm. It sets c (colour), ro (roughness), h (relief, metres).
  const GLSL = `
    varying vec3 vT, vB; varying vec4 vL; varying float vO, vA; uniform sampler2D uNoise, uFold; float px;
    vec4 tx(vec2 p) { return texture2D(uNoise, p); }
    float sq(float x) { return x * x; }
    float wrap(float a) { return a - 6.28318 * floor(a / 6.28318 + .5); }
    float fine(float w) { return 1. - smoothstep(w * .35, w * 1.1, px); } // fades a detail w metres wide before it is smaller than a pixel
    float line(float x, float w) { float q = max(w, px * .8); return exp(-x * x / (q * q)) * w / q; } // a line that thins out instead of flickering
    vec2 fold(float row, float s, float a) {
      vec2 q = vec2(a / 6.28318 + .5, (row + clamp(s, .006, .994)) / 3.), sz = vec2(${NU}., ${NV * 3}.); float l = clamp(log2(px / .0026) * 1.25 + .1, 0., 5.); vec2 far = textureLod(uFold, q, l).rg; if (l > .9) return far;
      vec2 u = q * sz - .5, g = fract(u), i = u - g, g2 = g * g, g3 = g2 * g, w0 = (1. - 3. * g + 3. * g2 - g3) / 6., w1 = (4. - 6. * g2 + 3. * g3) / 6., w3 = g3 / 6., w2 = 1. - w0 - w1 - w3, a0 = w0 + w1, a1 = w2 + w3, p0 = (i - .5 + w1 / a0) / sz, p1 = (i + 1.5 + w3 / a1) / sz; // smooth when magnified
      vec2 b = a0.y * (a0.x * textureLod(uFold, p0, 0.).rg + a1.x * textureLod(uFold, vec2(p1.x, p0.y), 0.).rg) + a1.y * (a0.x * textureLod(uFold, vec2(p0.x, p1.y), 0.).rg + a1.x * textureLod(uFold, p1, 0.).rg); return mix(b, far, smoothstep(.2, .9, l));
    }
    vec3 relief(vec3 N, vec3 p, float h) { vec3 dx = dFdx(p), dy = dFdy(p), r1 = cross(dy, N), r2 = cross(N, dx); float d = dot(dx, r1); return normalize(abs(d) * N - sign(d) * (dFdx(h) * r1 + dFdy(h) * r2)); }
    // A lapped, twice-stitched seam: x metres across it (the lap on the positive side), y along it, on 0..1, th the thread.
    void seam(float x, float y, float on, vec3 th, inout vec3 c, inout float h) {
      if (abs(x) > .05 || on < .01) return; float n = tx(vec2(y * 4.1, .37)).r - .5, lap = smoothstep(-.0012, .0012, x) * smoothstep(.02, .012, x);
      h += on * (.0011 * lap * fine(.004) + n * .005 * exp(-x * x / 3.2e-4) * fine(.012)); c *= 1. - on * .6 * line(x + .0006, .0014); c *= 1. + on * (.22 + n * .5) * exp(-sq((x - .006) / .006));
      float st = (line(x - .003, .0007) + line(x - .0095, .0007)) * mix(.6, smoothstep(.12, .3, fract(y * 250.)) * smoothstep(1., .82, fract(y * 250.)), fine(.003)); c = mix(c, th, min(1., st) * on * .8); h += st * .0003 * on * fine(.002);
    }`;
  const RECIPES = {
    jacket: `vec2 t = vec2(vT.x, atan(vT.z, vT.y)), l = vec2(vL.x, atan(vL.z, vL.y)); float w = smoothstep(.1, .8, vL.w), at = abs(t.y); vec2 f = ok * vA * mix(fold(0., (t.x + .12) / .84, t.y), fold(side > 0. ? 1. : 2., (l.x + .04) / .7, l.y), w);
      vec4 a = tx(P.xy * 1.7 + P.z * vec2(.9, 1.3)), b = tx(P.xy * vec2(6.1, 5.3) + P.z * vec2(4.3, -3.7)), g = tx(P.xy * 23. + P.z * vec2(17., 9.)); vec3 th = vec3(.62, .42, .13);
      c *= mix(1., mix(.84, 1.1, smoothstep(.0, .5, t.x + .12 * cos(t.y))), 1. - w) * mix(1., mix(1.06, .86, smoothstep(.25, .62, l.x)), w); // bleached across the shoulders, grubbier toward hem and cuffs
      float worn = smoothstep(.02, .42, f.y) * (.5 + b.g), deep = smoothstep(-.02, -.4, f.y);
      c *= .84 + .26 * a.r + .1 * (b.r - .5) + .1 * (g.a - .5); c = mix(c, vec3(dot(c, vec3(.4, .5, .1))) * vec3(1.18, .98, .66), .08 + .17 * a.g); // sun and washing have taken some of the yellow
      c = mix(c, c * 1.25 + .01, worn * .45); c *= 1. - .34 * deep; h = f.x * .01 + ((b.g - .5) * .0016 + g.a * .0004) * fine(.008); ro = .9;
      float on = 1. - smoothstep(.2, .6, vL.w), ol = 1. - on, s = vL.x; // seams on the trunk, then on the sleeve
      float hm = -.085 + .125 * smoothstep(.1, -.15, vT.y) - .045 * smoothstep(.09, .03, abs(vT.z)) * smoothstep(0., -.1, vT.y); seam(hm + .034 - t.x, at * .17, on, th, c, h); seam(t.x - .612, at * .08, on, th, c, h); seam(.455 - .015 * cos(at * 2.) - t.x, t.y * .13, on * step(at, 1.5), th, c, h); seam((at - 1.66) * .165, t.x, on * step(t.x, .42), th, c, h);
      float fz = (3.14159 - at) * .135; seam(.024 - fz, t.x, on * step(t.x, .62), th, c, h); c = mix(c, vec3(.05, .045, .04), on * line(fz, .0035) * .8 * step(t.x, .63)); h += on * smoothstep(.026, .02, fz) * .0012 * step(t.x, .62); // placket over the zip
      vec2 k = vec2(at - 2.15 + (t.x - .12) * 1.6, t.x - .12); seam(k.x * .14, t.x, on * step(abs(k.y), .065), th, c, h); c *= 1. - on * .5 * line(k.x * .14, .003) * step(abs(k.y), .06); // slanted hand pocket
      seam(s - .018, l.y * .07, ol * smoothstep(.3, .9, vL.w), th, c, h); seam(wrap(l.y - 2.5) * .06, s, ol * step(s, ${(ARM_END - 0.052).toFixed(3)}), th, c, h); seam(s - ${(ARM_END - 0.052).toFixed(3)}, l.y * .045, ol, th, c, h);
      float rub = ol * (smoothstep(.09, .0, abs(s - .345)) * smoothstep(1.7, 2.8, abs(l.y)) + smoothstep(.02, .0, ${ARM_END.toFixed(3)} - s)) + on * smoothstep(.012, .0, t.x - hm) * .8; c = mix(c, c * 1.22 + .012, rub * (.3 + .6 * b.r)); // elbows and edges
      float dirt = smoothstep(.55, .8, a.r * .5 + b.g * .5) * .3 + ol * smoothstep(.5, .62, s) * .18 + on * smoothstep(.16, .0, t.x - hm) * .16; c = mix(c, c * vec3(.5, .46, .44), dirt);
      vec2 q = mix(vec2(t.x, t.y * .17), vec2(l.x, l.y * .06), step(.5, vL.w)) * 3900.; float wv = sin(q.x) * sin(q.y) * fine(.0007); c *= 1. + .14 * wv; h += wv * .00008;`,
    jeans: `vec2 t = vec2(vT.x, atan(vT.z, vT.y)), l = vec2(vL.x, atan(vL.z, vL.y)); float w = smoothstep(.1, .8, vL.w); vec2 f = ok * vA * mix(fold(0., (t.x + .22) / .3, t.y), fold(side > 0. ? 1. : 2., (l.x + .04) / 1., l.y), w);
      vec4 a = tx(P.xy * 1.9 + P.z * vec2(1.1, .8)), b = tx(P.xy * vec2(7.3, 5.9) + P.z * vec2(5.1, -4.3)), g = tx(P.xy * 31. + P.z * vec2(13., 21.)); vec3 th = vec3(.5, .3, .1), pale = vec3(.082, .124, .185);
      float s = vL.x, fr = smoothstep(1.7, .3, abs(l.y - .15)), worn = smoothstep(.0, .4, f.y), deep = smoothstep(.0, -.4, f.y), kn = ${leg.p.L.toFixed(3)};
      float fade = w * fr * (.5 * smoothstep(.02, .14, s) * smoothstep(.42, .24, s) + .62 * smoothstep(.13, .03, abs(s - kn)) + .2 * smoothstep(.5, .6, s)) + (1. - w) * .35 * smoothstep(1.3, .5, abs(t.y)) * smoothstep(.0, -.06, t.x) + .1;
      c *= .78 + .3 * a.r + .2 * (b.r - .5) + .16 * (g.a - .5); c = mix(c, pale * (.75 + .5 * b.g), clamp(fade * (.55 + .55 * a.g) + worn * .25 - deep * .2, 0., .75)); c *= 1. - .36 * deep; h = f.x * .01 + ((b.g - .5) * .0012 + g.a * .0003) * fine(.008); ro = .84;
      float ol = smoothstep(.4, .8, vL.w), on = 1. - ol, x = (abs(l.y) - 1.5708) * .078;
      seam(x, s, ol * step(s, .96), mix(th, c, .55), c, h); c = mix(c, pale * 1.1, ol * (b.r * .6) * exp(-x * x / 6e-5)); // the outside seam wears in a pale rope
      float hem = ${(LEG_END - 0.022).toFixed(3)}; seam(s - hem, l.y * .066, ol, th, c, h); c = mix(c, pale * 1.25, ol * .5 * b.g * smoothstep(.006, .0, ${LEG_END.toFixed(3)} - s)); c = mix(c, vec3(.1, .075, .05), ol * smoothstep(.62, .93, s) * .28 * a.r);
      seam(t.x - .012, t.y * .15, on, th, c, h); seam(t.x + .045 - .025 * cos(t.y * 2.), t.y * .15, step(.0, vT.y) * step(abs(t.y), 1.3) * (1. - w), th, c, h);
      vec2 k = vec2(abs(vT.z) - .085, t.x + .125), e = abs(k) - vec2(.06, .062 - .012 * (1. - abs(k.x) / .06) * step(k.y, 0.)); float pk = max(e.x, e.y), back = step(.02, vT.y) * (1. - smoothstep(.5, .9, vL.w)); seam(-pk, e.x > e.y ? k.y : k.x, back, th, c, h); h += back * smoothstep(.002, -.002, pk) * .0012; // back pockets
      vec2 q = vec2(mix(t.x, l.x, step(.5, vL.w)), mix(t.y * .15, l.y * .075, step(.5, vL.w))); float tw = sin((q.x + q.y * 1.7) * 1700.) * fine(.0008); c *= 1. + .2 * tw; h += tw * .00008;`,
    skin: `vec4 a = tx(P.xy * 3. + P.z), b = tx(P.xy * 19. + P.z * 7.); c *= .86 + .2 * a.r + .1 * (b.a - .5); c = mix(c, c * vec3(1.06, .86, .8), a.g * .6); ro = .56; h = b.a * .0001;`,
  };
  // What the pose tells the cloth. bend: elbows or knees, right then left, and shoulders or hips the same way, 0 straight, 1 as
  // sculpted. trunk: folds on the belly and on the back. thigh: hip and knee on each side. belly: which way the belly faces.
  const VERT = `
    attribute vec3 aT; attribute vec4 aL; attribute float aO; attribute vec2 aF; varying vec3 vT, vB; varying vec4 vL; varying float vO, vA;
    uniform vec4 uBend; uniform vec2 uTrunk; uniform float uJoint; uniform vec3 uThigh[4];
    float creased() {
      bool r = position.z > 0.; float d = (aL.x - uJoint) / .15, k = mix(.7, mix(.1, 1., r ? uBend.x : uBend.y), exp(-d * d)), top = mix(.35, 1., r ? uBend.z : uBend.w);
      return mix(mix(uTrunk.y, uTrunk.x, smoothstep(.05, -.05, aT.y)), mix(k, top, smoothstep(.2, .04, aL.x)), smoothstep(.1, .8, aL.w));
    }
    // The jacket lies on the front of both thighs: whatever a thigh would poke through is lifted straight off it, all in one direction.
    void drape(inout vec3 p, inout vec3 n) {
      for (int i = 0; i < 4; i += 2) {
        vec3 A = uThigh[i], e = uThigh[i + 1] - A, D = normalize(vec3(-e.y, e.x, 0.)), v = p - A - e * clamp(dot(p - A, e) / dot(e, e), 0., 1.), u = v - D * dot(v, D);
        float l = length(u), h = sqrt(max(0., .0137 - l * l)), s = max(0., h - dot(v, D)) * smoothstep(.117, .085, l) * aF.y;
        p += D * s; n = normalize(mix(n, normalize(u + D * max(h, .01)), .8 * smoothstep(0., .03, s)));
      }
    }`;
  const cloth = (kind, color, map, say, joint) => {
    const m = new T.MeshStandardMaterial({ color, roughness: 0.9, metalness: 0 });
    m.customProgramCacheKey = () => 'body-' + kind;
    m.onBeforeCompile = (s) => {
      s.uniforms.uNoise = World.U.uNoise; s.uniforms.uFold = { value: map }; s.uniforms.uJoint = { value: joint }; for (const k in say) s.uniforms[k] = { value: say[k] };
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\n' + VERT).replace('#include <beginnormal_vertex>', 'vA = creased(); vec3 objectNormal = normal;')
        .replace('#include <begin_vertex>', 'vec3 transformed = position - normal * aF.x * (1. - vA);\nvT = aT; vL = aL; vO = aO; vB = position;').replace('#include <skinning_vertex>', '#include <skinning_vertex>\nif (aF.y > 0.) { vec3 n = normalize(objectNormal); drape(transformed, n); vNormal = normalize(normalMatrix * n); }');
      s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\n' + GLSL)
        .replace('#include <color_fragment>', `#include <color_fragment>
          vec3 P = vB, c = diffuseColor.rgb; float ro = roughness, h = 0., side = vB.z; px = .7 * (length(dFdx(vViewPosition)) + length(dFdy(vViewPosition))) * .7;
          float ok = smoothstep(4.5, 2.2, fwidth(vL.x) / px); // 0 in the crease of a bent joint, where the map jumps
          { ${RECIPES[kind]} }
          diffuseColor.rgb = c;`)
        .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = ro;')
        .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\nnormal = normalize(mix(normal, relief(normal, -vViewPosition, h), smoothstep(4.5, 2.2, fwidth(vL.x) / px) * smoothstep(.06, .36, abs(dot(normal, normalize(vViewPosition))))));' /* not in a joint's crease, nor edge-on */)
        .replace('#include <aomap_fragment>', 'reflectedLight.indirectDiffuse *= vO; reflectedLight.indirectSpecular *= vO * vO; float lit = mix(.45, 1., smoothstep(.0, .5, vO));\n#if NUM_DIR_LIGHTS > 0\nlit *= smoothstep(-.02, .22, dot(nonPerturbedNormal, directionalLights[0].direction)); /* where the sun only grazes, its shadow map is all grain */\n#endif\nreflectedLight.directDiffuse *= lit; reflectedLight.directSpecular *= lit;');
    };
    return m;
  };

  // ---- Where the cloth folds ----------------------------------------------------------------------------------
  const paintJacket = () => {
    const M = strips([{ lo: -0.12, hi: 0.72, r: 0.165 }, { lo: -0.04, hi: 0.66, r: 0.06 }, { lo: -0.04, hi: 0.66, r: 0.06 }]), { fold } = M, el = arm.p.L;
    const g = dice(11), j = (v, k = 0.25) => v * (1 + (g() - 0.5) * 2 * k), d = (k) => (g() - 0.5) * 2 * k;
    for (let a = 0; a < 19; a++) { const q = a * (TAU / 19) + d(0.12), s = hemAt(cos(q) * 0.13, abs(sin(q)) * 0.19) + 0.034; fold(0, s - 0.012, q, s + 0.05 + g() * 0.09, q + d(0.16), j(0.0075), j(0.0055, 0.45), 0, 0.5); }; // gathers above the hem band
    for (const k of [1, -1]) {
      for (const [s0, a0, s1, a1, w, h, bow] of [[0.44, 1.2, 0.05, 0.3, 0.023, 0.014, 0.03], [0.4, 1.5, 0.02, 0.9, 0.02, 0.014, 0.01], [0.37, 1.85, 0.07, 1.7, 0.018, 0.011, 0], [0.42, 2.05, 0.15, 2.65, 0.019, 0.012, 0], [0.47, 0.9, 0.3, 0.2, 0.026, 0.007, 0.03], [0.5, 2.0, 0.34, 2.8, 0.015, 0.007, 0], [0.14, 1.2, 0.09, 2.2, 0.016, 0.01, -0.02]]) fold(0, s0 + d(0.012), k * a0 + d(0.08), s1 + d(0.015), k * a1 + d(0.1), j(w, 0.15), j(h, 0.2), bow);
      fold(0, 0.47, k * 0.5, 0.33, k * 0.75, 0.05, 0.009, 0, 0); // shoulder blade
    }
    for (const [s0, a0, s1, a1, w, h] of [[0.09, 2.1, 0.14, 3.8, 0.021, 0.011], [0.15, 2.9, 0.1, 4.3, 0.019, 0.01], [0.23, 2.2, 0.18, 3.6, 0.022, 0.008], [0.2, 3.1, 0.3, 4.2, 0.02, 0.008]]) fold(0, s0, a0, s1, a1, w, h, 0.015 + d(0.01)); // the front buckles because he sits folded
    fold(0, 0.3, 0, 0.5, 0, 0.018, -0.004, 0, 0); fold(0, 0.54, -0.9, 0.54, 0.9, 0.012, 0.005, -0.03); M.crumple(0, 60, 0.002, 3);
    for (const R of [1, 2]) {
      for (let i = 0; i < 3; i++) for (const k of [1, -1]) fold(R, el + k * (0.012 + i * 0.017) + d(0.006), -2.1 + d(0.5), el + k * (0.012 + i * 0.017) + d(0.006), 2.1 + d(0.5), j(0.012), j(0.0075 - i * 0.0012), k * (0.02 + i * 0.03), 0.45); // inside of the elbow
      for (const [s0, a0, s1, a1, w, h, bow] of [[0.01, 0.7, 0.28, 2.0, 0.016, 0.012, 0], [0.02, 1.9, 0.27, 3.1, 0.015, 0.01, 0], [0.02, -0.9, 0.25, 0.5, 0.014, 0.01, 0], [0.04, -2.1, 0.24, -1.2, 0.014, 0.009, 0], [el + 0.02, 2.5, el + 0.21, 1.2, 0.013, 0.01, 0], [el + 0.03, -2.2, el + 0.2, -0.9, 0.013, 0.009, 0], [el + 0.06, 3.5, el + 0.22, 2.9, 0.012, 0.008, 0]]) fold(R, s0 + d(0.012), a0 + d(0.25), s1 + d(0.015), a1 + d(0.25), j(w, 0.2), j(h, 0.2), bow);
      for (let i = 0; i < 3; i++) for (let a = 0; a < 3; a++) { const c = (a + (i & 1) / 2) * (TAU / 3) + d(0.5), s = ARM_END - 0.066 - i * 0.021; fold(R, s + d(0.01), c - 0.9 + d(0.3), s + d(0.01), c + 0.9 + d(0.3), j(0.008), j(0.0066 - i * 0.0012), (i & 1 ? 1 : -1) * 0.008); } // stacked above the cuff
      M.crumple(R, 34, 0.0018, 20 + R);
    }
    return M;
  };
  const paintJeans = () => {
    const M = strips([{ lo: -0.22, hi: 0.08, r: 0.15 }, { lo: -0.04, hi: 0.96, r: 0.078 }, { lo: -0.04, hi: 0.96, r: 0.078 }]), { fold } = M, kn = leg.p.L;
    const g = dice(29), j = (v, k = 0.25) => v * (1 + (g() - 0.5) * 2 * k), d = (k) => (g() - 0.5) * 2 * k;
    for (const k of [1, -1]) for (const [s0, a0, s1, a1, w, h] of [[-0.03, 1.5, -0.13, 0.7, 0.013, 0.006], [0.0, 1.2, -0.1, 0.25, 0.013, 0.005], [-0.05, 1.9, -0.09, 2.7, 0.012, 0.007]]) fold(0, s0 + d(0.01), k * a0 + d(0.1), s1 + d(0.01), k * a1 + d(0.1), j(w), j(h)); M.crumple(0, 16, 0.0014, 9);
    for (const R of [1, 2]) {
      for (const [s0, a0, s1, a1, w, h, bow] of [[0.01, PI - 1.5, 0.04, PI + 1.3, 0.014, 0.01, 0.015], [0.06, PI - 1.2, 0.08, PI + 1.0, 0.013, 0.007, 0.015], [0.1, 1.9, 0.27, 0.5, 0.019, 0.01, 0], [0.24, 2.0, 0.44, 0.9, 0.017, 0.009, 0], [0.03, 1.6, 0.1, -1.0, 0.016, 0.012, -0.01], [0.08, 1.2, 0.17, -1.2, 0.015, 0.009, -0.01], [0.06, -1.5, 0.34, -0.1, 0.021, 0.014, 0], [0.05, -2.1, 0.38, -1.0, 0.021, 0.014, 0], [0.08, -3.0, 0.36, -2.3, 0.018, 0.009, 0], [0.09, 2.3, 0.42, 1.4, 0.02, 0.015, 0], [0.16, 2.9, 0.43, 2.3, 0.018, 0.01, 0],
        [kn + 0.03, 1.0, kn + 0.3, 1.9, 0.018, 0.01, 0], [kn + 0.02, -1.0, kn + 0.27, -1.8, 0.018, 0.01, 0], [kn + 0.12, 2.7, kn + 0.34, 1.5, 0.016, 0.01, 0], [kn + 0.13, -2.7, kn + 0.33, -1.3, 0.016, 0.009, 0]]) fold(R, s0 + d(0.012), a0 + d(0.2), s1 + d(0.02), a1 + d(0.2), j(w, 0.2), j(h, 0.2), bow);
      for (let i = 0; i < 3; i++) for (const k of [1, -1]) { const s = kn + k * (0.015 + i * 0.021) + d(0.006); fold(R, s, PI - 1.9 + d(0.4), s + d(0.008), PI + 1.9 + d(0.4), j(0.013), j(0.0155 - i * 0.003), k * (0.024 + i * 0.034), 0.6); } // behind the knee
      for (let i = 0; i < 4; i++) for (let a = 0; a < 3; a++) { const c = (a + (i & 1) / 2) * (TAU / 3) + d(0.5), s = LEG_END - 0.042 - i * 0.034; fold(R, s + d(0.014), c - 0.95 + d(0.3), s + d(0.014), c + 0.95 + d(0.3), j(0.012), j(0.012 - i * 0.002), (i & 1 ? 1 : -1) * 0.014, 0.6); } // stacked on the shoe
      M.crumple(R, 30, 0.0016, 40 + R);
    }
    return M;
  };

  let parts; // sculpted and painted once, worn by every rider
  const sculpt = () => {
    const MJ = paintJacket(), MD = paintJeans(), J1 = jacket(MJ), D1 = jeans(MD), folds = [MJ.finish(), MD.finish()];
    const under = (x, y, z) => min(D1(x, y, z), y > 0.85 && x < 0.25 ? J1(x, y, z) : 1), over = (x, y, z) => min(J1(x, y, z), y < 1.25 ? D1(x, y, z) : 1), all = (x, y, z) => min(J1(x, y, z), skin(x, y, z), collar(x, y, z));
    return { folds, shapes: [body(J1, MJ, [-0.55, 0.86, -0.45, 0.4, 1.62, 0.45], 0.0125, arm, 4, [-0.06, 0.1, 0.062], over, true), body(collar, null, [-0.07, 1.45, -0.12, 0.28, 1.7, 0.12], 0.0072, arm, 4, [-0.06, 0.1, 0.062], all),
      body(D1, MD, [-0.56, 0.26, -0.31, 0.22, 1.18, 0.31], 0.0124, leg, 8, [-0.1, 0.12, 0.08], under), body(skin, null, [-0.1, 1.0, -0.4, 0.38, 1.8, 0.4], 0.016, arm, 4, [-0.06, 0.1, 0.05], all)] };
  };
  const build = () => {
    const group = new T.Group(), { folds, shapes } = parts ||= sculpt();
    const thighs = [0, 1, 2, 3].map(() => new T.Vector3()), says = () => ({ uBend: new T.Vector4(1, 1, 1, 1), uTrunk: new T.Vector2(1, 1), uThigh: thighs }), onJacket = says(), onJeans = says();
    const canvas = cloth('jacket', '#c48a1c', folds[0], onJacket, arm.p.L), stuff = [canvas, canvas, cloth('jeans', '#314461', folds[1], onJeans, leg.p.L), cloth('skin', '#9a6c52', null, says(), 9)];
    // Each bone's matrix carries the cloth straight from the sculpting pose to the new one, so its own inverse is the identity.
    const bones = [...Array(20)].map(() => { const b = new T.Bone(); b.matrixAutoUpdate = false; group.add(b); return b; }), sk = new T.Skeleton(bones, bones.map(() => new T.Matrix4()));
    const shade = new T.MeshDepthMaterial({ depthPacking: T.RGBADepthPacking }); // the jacket's shadow is draped as the jacket is
    shade.onBeforeCompile = (p) => { p.uniforms.uJoint = { value: arm.p.L }; for (const k in onJacket) p.uniforms[k] = { value: onJacket[k] }; p.vertexShader = p.vertexShader.replace('#include <common>', '#include <common>\n' + VERT).replace('#include <skinning_vertex>', '#include <skinning_vertex>\nif (aF.y > 0.) { vec3 n = vec3(0., 0., 1.); drape(transformed, n); }'); };
    for (const [i, m] of stuff.entries()) { const o = new T.SkinnedMesh(shapes[i], m); o.castShadow = o.receiveShadow = true; if (m === canvas) o.customDepthMaterial = shade; o.frustumCulled = false; o.bind(sk, new T.Matrix4()); group.add(o); }

    // Carry bone i from its frame at rest (turned al in the riding plane, tilted ta out of it, at o) to a new one.
    const put = (i, al0, ta0, o, sz, x, y, z, al, ta, st) => {
      const c0 = cos(al0), s0 = sin(al0), p0 = cos(ta0), q0 = sin(ta0), c = cos(al), s = sin(al), p = cos(ta), q = sin(ta), e = bones[i].matrix.elements;
      const tx = c * p * st, ty = s * p * st, tz = q * st, ax = c0 * p0, ay = s0 * p0, bx = -c * q, by = -s * q, dx = -c0 * q0, dy = -s0 * q0;
      e[0] = tx * ax + s * s0 + bx * dx; e[1] = ty * ax - c * s0 + by * dx; e[2] = tz * ax + p * dx; e[4] = tx * ay - s * c0 + bx * dy; e[5] = ty * ay + c * c0 + by * dy; e[6] = tz * ay + p * dy; e[8] = tx * q0 + bx * p0; e[9] = ty * q0 + by * p0; e[10] = tz * q0 + p * p0;
      const u = o[0], v = o[1], w = o[2] * sz; e[12] = x - e[0] * u - e[4] * v - e[8] * w; e[13] = y - e[1] * u - e[5] * v - e[9] * w; e[14] = z - e[2] * u - e[6] * v - e[10] * w; bones[i].matrixWorldNeedsUpdate = true;
    };
    const back = atan2(SHO[1] - HIP[1], SHO[0] - HIP[0]), backL = hypot(SHO[1] - HIP[1], SHO[0] - HIP[0]), nod = atan2(HEAD[1] - SHO[1], HEAD[0] - SHO[0]), H0 = [...HIP, 0], S0 = [...SHO, 0], M0 = [(HIP[0] + SHO[0]) / 2, (HIP[1] + SHO[1]) / 2, 0];
    const chain = (b, k, m, mid, turn, x0, y0, z0, j, zj, x2, y2, z2) => { // shoulder to hand or hip to foot: half joint, bone, half joint, bone
      const { p, q } = m, dx = j.x - x0, dy = j.y - y0, dz = zj - z0, f1 = hypot(dx, dy), a1 = atan2(dy, dx), t1 = atan2(dz, f1), ex = x2 - j.x, ey = y2 - j.y, ez = z2 - zj, f2 = hypot(ex, ey), a2 = atan2(ey, ex), t2 = atan2(ez, f2), zs = k * z0, zk = k * zj;
      const d1 = turn + wrap(a1 - p.al - turn, mid), d2 = d1 + wrap(a2 - q.al - d1);
      put(b, p.al, k * p.ta, p.o, k, x0, y0, zs, p.al + (turn + d1) / 2, (k * (p.ta + t1)) / 2, 1); put(b + 1, p.al, k * p.ta, p.o, k, x0, y0, zs, a1, k * t1, hypot(f1, dz) / p.L);
      put(b + 2, q.al, k * q.ta, q.o, k, j.x, j.y, zk, q.al + (d1 + d2) / 2, (k * (q.ta + t2)) / 2, 1); put(b + 3, q.al, k * q.ta, q.o, k, j.x, j.y, zk, a2, k * t2, hypot(f2, ez) / q.L);
      return Math.acos(clamp((dx * ex + dy * ey + dz * ez) / (hypot(f1, dz) * hypot(f2, ez) || 1), -1, 1)) / m.bend; // 1: as far as in the sculpting pose
    };
    const thigh = (h, n) => wrap(atan2(n.y - h.y, n.x - h.x) - leg.p.al, -0.6);
    const splay = (a, h, n, w) => 0.15 * w + 0.05 * smooth(1.0, 0.25, abs(wrap(a - atan2(n.y - h.y, n.x - h.x)))); // knees pulled to the chest go round it, not through it
    const clear = (n, e, h) => { const dx = h.x - e.x, dy = h.y - e.y, t = clamp(((n.x - e.x) * dx + (n.y - e.y) * dy) / (dx * dx + dy * dy || 1)); return 0.14 * smooth(0.22, 0.1, hypot(n.x - e.x - dx * t, n.y - e.y - dy * t)); }; // elbows go outside a raised knee
    const pose = (J, loose) => { // J: joints with y up; loose: thrown, so arms and legs splay
      const dx = J.sh.x - J.hip.x, dy = J.sh.y - J.hip.y, L = hypot(dx, dy) || 1, a = atan2(dy, dx), turn = wrap(a - back), st = L / backL, w = loose ? 1.5 : 1;
      const upA = wrap(thigh(J.hip, J.knA) - turn, -0.6), upB = wrap(thigh(J.hip, J.knB) - turn, -0.6), hd = wrap(atan2(J.head.y - J.sh.y, J.head.x - J.sh.x) - nod - turn);
      // Thighs drawn up round the back and roll the pelvis under; thighs stretched out behind, or a head held high, straighten it.
      const round = clamp(0.42 * (upA + upB) / 2 - 0.22 * clamp(hd, -0.6, 1), -0.95, 0.75), tip = round / 2, mx = J.hip.x + dx / 2 - (dy * round) / 8, my = J.hip.y + dy / 2 + (dx * round) / 8;
      put(0, back, 0, H0, 1, J.hip.x, J.hip.y, 0, a + tip, 0, st); put(1, back, 0, M0, 1, mx, my, 0, a, 0, st); put(2, back, 0, S0, 1, J.sh.x, J.sh.y, 0, a - tip + hd * 0.12, 0, st); put(3, nod, 0, S0, 1, J.sh.x, J.sh.y, 0, nod + turn + hd, 0, 1);
      const zA = splay(a, J.hip, J.knA, w), zB = splay(a, J.hip, J.knB, w), fold = (v) => clamp(v, 0, 1.3);
      const eA = chain(4, 1, arm, 1.2, turn - tip, J.sh.x, J.sh.y, 0.172, J.elA, 0.29 * w + clear(J.knA, J.elA, J.haA), J.haA.x, J.haA.y, 0.285 * w), eB = chain(12, -1, arm, 1.2, turn - tip, J.sh.x, J.sh.y, 0.172, J.elB, 0.29 * w + clear(J.knB, J.elB, J.haB), J.haB.x, J.haB.y, 0.285 * w);
      const kA = chain(8, 1, leg, -0.6, turn + tip, J.hip.x, J.hip.y, 0.09, J.knA, zA, J.ftA.x - 0.02, J.ftA.y + 0.03, 0.135), kB = chain(16, -1, leg, -0.6, turn + tip, J.hip.x, J.hip.y, 0.09, J.knB, zB, J.ftB.x - 0.02, J.ftB.y + 0.03, 0.135);
      onJacket.uBend.set(fold(eA), fold(eB), 1, 1); onJacket.uTrunk.set(clamp(0.75 + round * 1.1, 0.1, 1.3), clamp(0.8 - round * 0.5, 0.45, 1.1));
      onJeans.uBend.set(min(kA, 0.7), min(kB, 0.7), fold(1 + upA * 0.6), fold(1 + upB * 0.6)); onJeans.uTrunk.set(fold(1 + (upA + upB) * 0.3), 1);
      thighs[0].set(J.hip.x, J.hip.y, 0.09); thighs[1].set(J.knA.x, J.knA.y, zA); thighs[2].set(J.hip.x, J.hip.y, -0.09); thighs[3].set(J.knB.x, J.knB.y, -zB);
    };
    return { group, pose, dress: (color) => canvas.color.set(color) };
  };
  root.RiderBody = { build };
})(globalThis);
