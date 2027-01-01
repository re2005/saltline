// Saltline: the rider's head. A full-face helmet, goggles and the face behind them, all in one mesh and one material.
// RiderHead.build() returns a group with the centre of the head at its origin, facing +x, y up, in metres.
// The moulded parts (shell, pads, face) are distance fields turned into triangles once; straps, trim, lens and peak are
// swept or gridded on top of them. Every vertex carries what it is made of, and the shader paints it from that.
(function (root) {
  'use strict';
  const T = root.THREE, World = root.World;
  if (!T || !World) return;
  const TAU = Math.PI * 2, { sqrt, abs, min, max, hypot, cos, sin, exp } = Math;
  const lerp = (a, b, t) => a + (b - a) * t, clamp = (v, a = 0, b = 1) => max(a, min(b, v));
  const step = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
  const PAINT = 0, RUBBER = 1, LENS = 2, SKIN = 3, PEAK = 4, WEB = 5, FOAM = 6, METAL = 7, FRAME = 8;

  // ---- Distance fields. Negative inside; z comes in as |z|, since a head is the same on both sides ----------
  const smin = (a, b, k) => { const h = max(k - abs(a - b), 0) / k; return min(a, b) - h * h * k * 0.25; };
  const smax = (a, b, k) => -smin(-a, -b, k);
  const ball = (x, y, z, rx, ry, rz) => { const a = hypot(x / rx, y / ry, z / rz); return a < 1e-4 ? -min(rx, ry, rz) : a * (a - 1) / hypot(x / rx / rx, y / ry / ry, z / rz / rz); };
  const stick = (x, y, z, ax, ay, az, bx, by, bz, r, r2) => { const dx = bx - ax, dy = by - ay, dz = bz - az, t = clamp(((x - ax) * dx + (y - ay) * dy + (z - az) * dz) / (dx * dx + dy * dy + dz * dz)); return hypot(x - ax - dx * t, y - ay - dy * t, z - az - dz * t) - lerp(r, r2, t); };
  const line = (x) => 0.046 - 0.17 * (x - 0.04); // the moulded edge that runs from the temple up to the back
  const hem = (x) => -0.137 + 1.15 * (x - 0.05) ** 2; // lower rim of the shell
  // The outside of the shell before anything is cut into it.
  const skinOf = (x, y, z) => {
    const dome = ball(x + 0.006, y - 0.018, z, 0.136, 0.119, 0.12 - 0.05 * max(x, 0));
    const ya = y + 0.088, k = min(sqrt(ya * ya + 0.0001), 0.09), xb = 0.16 - (ya > 0 ? 0.36 : 0.62) * k, ra = 0.109 - 0.16 * max(0, -0.05 - y), rb = 0.041, h = xb + 0.012, s = (ra - rb) / h, c = sqrt(1 - s * s), u = x + 0.012, q = c * u - s * z; // jaw: a big and a small circle and the hull around them
    const jaw = q < 0 ? hypot(u, z) - ra : q > c * h ? hypot(u - h, z) - rb : c * z + s * u - ra;
    let d = smin(dome, smax(jaw, y + 0.02, 0.06), 0.045);
    const back = step(-0.02, -0.13, x);
    d -= step(-0.007, 0.007, y - line(x)) * (0.002 + 0.0035 * back * exp(-(((y - line(x)) / 0.03) ** 2))) * step(0.055, 0.02, x); // upper shell stands proud, and ends in a small lip at the back
    d -= 0.003 * step(0.026, 0.02, z) * step(0.09, 0.03, x) * step(0.05, 0.07, y); // centre rib
    return d - 0.006 * back * exp(-(((y + 0.098) / 0.018) ** 2)); // flared nape
  };
  const portOf = (x, y) => smax(smax((y - 0.037 - 0.27 * (x - 0.04)) * 0.965, -0.051 - 0.06 * (x - 0.04) - y, 0.03), 0.031 - x, 0.05);
  const rimOf = (x, y, z) => smax(skinOf(x, y, z), hem(x) - y, 0.012);
  const hit = (f, x, y, z, dx, dy, dz, far = 0.3) => { let a = 0, b = far; for (let i = 0; i < 18; i++) { const m = (a + b) / 2; if (f(x + dx * m, y + dy * m, abs(z + dz * m)) < 0) a = m; else b = m; } return a; }; // how far from an inside point to the surface
  const top = (x, z) => hit(skinOf, x, 0, z, 0, 1, 0), side = (x, y) => hit(skinOf, x, y, 0, 0, 0, 1);
  const slots = [[0.045, top(0.045, 0.052), 0.052, -0.035, top(-0.035, 0.05), 0.05, 0.0085, 0.011], [-0.072, top(-0.072, 0.048), 0.048, -0.103, top(-0.103, 0.054), 0.054, 0.0105, 0.008], [0.148, -0.094, side(0.148, -0.094), 0.104, -0.088, side(0.104, -0.088), 0.0095, 0.0055], [-0.136, -0.05, 0.014, -0.118, -0.047, 0.056, 0.0068, 0.0055]];
  const ventOf = (x, y, z) => {
    let d = hypot(max(abs(x - 0.2) - 0.008, 0), max(abs(y + 0.09) - 0.008, 0), max(z - 0.021, 0)) - 0.006;
    for (const s of slots) d = min(d, stick(x, y, z, s[0], s[1], s[2], s[3], s[4], s[5], s[6], s[7]));
    return d;
  };
  const hollowOf = (x, y, z) => smax(smax(smax(skinOf(x, y, z) + 0.021, z - 0.053, 0.02), -0.09 - x, 0.02), y - 0.04, 0.01); // room for the face and neck; the head fills the rest
  const shellOf = (x, y, z) => {
    const o = skinOf(x, y, z);
    let d = smax(smax(o, hem(x) - y, 0.003), -hollowOf(x, y, z), 0.012);
    d = smax(d, -portOf(x, y), 0.002); return o > -0.02 ? smax(d, -ventOf(x, y, z), 0.002) : d;
  };
  const faceOf = (x, y, z) => {
    let d = smin(ball(x + 0.012, y - 0.015, z, 0.097, 0.098, 0.074), ball(x - 0.026, y + 0.045, z, 0.058, 0.074, 0.056), 0.03);
    d = smin(d, ball(x - 0.055, y + 0.026, z - 0.038, 0.027, 0.02, 0.024), 0.022); // cheekbone
    d = smin(d, ball(x - 0.07, y + 0.098, z, 0.021, 0.02, 0.026), 0.03); // chin
    d = smin(d, ball(x - 0.072, y + 0.066, z, 0.02, 0.022, 0.026), 0.02); // mouth
    d = smin(d, stick(x, y, z, 0.08, 0.004, 0, 0.104, -0.036, 0, 0.0075, 0.0095), 0.012); d = smin(d, ball(x - 0.094, y + 0.04, z - 0.0105, 0.011, 0.0085, 0.0075), 0.006); // nose
    d = smin(d, stick(x, y, z, 0.0905, -0.0625, 0, 0.083, -0.065, 0.02, 0.0045, 0.002), 0.004); d = smin(d, stick(x, y, z, 0.089, -0.0725, 0, 0.082, -0.07, 0.019, 0.0055, 0.002), 0.005); // lips
    return smin(d, stick(x, y, z, -0.01, -0.05, 0, -0.034, -0.17, 0, 0.05, 0.054), 0.025); // neck
  };
  const RG = 0.108, XG = 0.012; // goggles are bent around an upright cylinder
  const gogglesOf = (x, y, z) => max(abs(hypot(x - XG, z) - RG + 0.014) - 0.016, abs(y - 0.002) - 0.042, XG + 0.06 - x);
  const peakAt = (x) => 0.1335 + 0.2 * (x - 0.07) - 0.55 * (x - 0.07) ** 2;
  const peakOf = (x, y, z) => hypot(max(abs(x - 0.155) - 0.08, 0), max(abs(y - peakAt(x) + 0.03 * (z / 0.09) ** 2) - 0.002, 0), max(z - 0.085, 0));
  const onShell = (x, y, z) => min(shellOf(x, y, z), faceOf(x, y, z), gogglesOf(x, y, z), peakOf(x, y, z));
  const bare = (x, y, z) => min(shellOf(x, y, z), faceOf(x, y, z));

  // ---- Modelling kit: everything ends up in these four lists -------------------------------------------------
  let pos, nor, kind, idx;
  const n3 = [0, 0, 0];
  const slope = (f, x, y, z, e) => { // gradient into n3, value returned
    const a = f(x + e, y - e, abs(z - e)), b = f(x - e, y - e, abs(z + e)), c = f(x - e, y + e, abs(z - e)), d = f(x + e, y + e, abs(z + e));
    const X = a - b - c + d, Y = -a - b + c + d, Z = -a + b - c + d, l = hypot(X, Y, Z) || 1; n3[0] = X / l; n3[1] = Y / l; n3[2] = Z / l; return (a + b + c + d) / 4;
  };
  const sky = (f, x, y, z, a, b, c) => { let o = 0; for (const [h, w] of [[0.005, 0.3], [0.012, 0.3], [0.026, 0.22], [0.05, 0.18]]) o += w * clamp(1 - f(x + a * h, y + b * h, abs(z + c * h)) / h); return clamp(1 - o, 0.03); }; // how open to the sky a point is
  const put = (x, y, z, a, b, c, k, open, deep = 0, more = 0) => { pos.push(x, y, z); nor.push(a, b, c); kind.push(k, open, deep, more); return pos.length / 3 - 1; };

  // Naive surface nets on a grid whose lines may be unevenly spaced. Only z >= 0 is worked out; the rest is its mirror.
  const grid = (...runs) => { const g = [runs[0][0]]; for (const [, b, h] of runs) { const a = g[g.length - 1], n = Math.round((b - a) / h); for (let i = 1; i <= n; i++) g.push(a + ((b - a) * i) / n); } return g; };
  const mould = (f, xs, ys, half, vertex, keep) => {
    const zs = [...half.slice(1).reverse().map((v) => -v), ...half], nx = xs.length, ny = ys.length, nz = zs.length, mid = half.length - 1, F = new Float32Array(nx * ny * nz), at = new Int32Array(nx * ny * nz).fill(-1), id = (i, j, k) => (k * ny + j) * nx + i;
    for (let k = mid; k < nz; k++) for (let j = 0; j < ny; j++) for (let i = 0; i < nx;) {
      const d = f(xs[i], ys[j], zs[k]), x0 = xs[i]; do { F[id(i, j, k)] = F[id(i, j, nz - 1 - k)] = d; i++; } while (i < nx && xs[i] - x0 < abs(d) * 0.55); // far from the surface, skip ahead
    }
    for (let k = nz - 2; k >= 0; k--) for (let j = 0; j < ny - 1; j++) for (let i = 0; i < nx - 1; i++) {
      let n = 0, X = 0, Y = 0, Z = 0, m = 0; const o = id(i, j, k);
      for (let c = 0; c < 8; c++) if (F[id(i + (c & 1), j + ((c >> 1) & 1), k + (c >> 2))] < 0) m |= 1 << c;
      if (!m || m === 255) continue;
      if (k < mid) { const q = at[id(i, j, 2 * mid - 1 - k)] * 3, r = (q / 3) * 4; at[o] = put(pos[q], pos[q + 1], -pos[q + 2], nor[q], nor[q + 1], -nor[q + 2], kind[r], kind[r + 1], kind[r + 2], kind[r + 3]); continue; }
      for (let c = 0; c < 8; c++) for (const b of [1, 2, 4]) if (!(c & b) && !(m >> c & 1) !== !(m >> (c | b) & 1)) {
        const p = F[id(i + (c & 1), j + ((c >> 1) & 1), k + (c >> 2))], e = c | b, r = F[id(i + (e & 1), j + ((e >> 1) & 1), k + (e >> 2))], t = p / (p - r);
        X += lerp(xs[i + (c & 1)], xs[i + (e & 1)], t); Y += lerp(ys[j + ((c >> 1) & 1)], ys[j + ((e >> 1) & 1)], t); Z += lerp(zs[k + (c >> 2)], zs[k + (e >> 2)], t); n++;
      }
      X /= n; Y /= n; Z /= n; for (let s = 0; s < 2; s++) { const d = clamp(slope(f, X, Y, Z, 0.0012), -0.004, 0.004); X -= n3[0] * d; Y -= n3[1] * d; Z = max(0.0002, Z - n3[2] * d); }
      at[o] = vertex(X, Y, Z, n3[0], n3[1], n3[2]);
    }
    const quad = (a, b, c, d, flip) => {
      if (a < 0 || b < 0 || c < 0 || d < 0 || !(keep(a) || keep(b) || keep(c) || keep(d))) return;
      const far = (p, q) => hypot(pos[p * 3] - pos[q * 3], pos[p * 3 + 1] - pos[q * 3 + 1], pos[p * 3 + 2] - pos[q * 3 + 2]); if (flip) [b, d] = [d, b];
      if (far(a, c) < far(b, d)) idx.push(a, b, c, a, c, d); else idx.push(b, c, d, b, d, a);
    };
    for (let k = 1; k < nz - 1; k++) for (let j = 1; j < ny - 1; j++) for (let i = 1; i < nx - 1; i++) {
      const s = F[id(i, j, k)] < 0;
      if (s !== F[id(i + 1, j, k)] < 0) quad(at[id(i, j - 1, k - 1)], at[id(i, j, k - 1)], at[id(i, j, k)], at[id(i, j - 1, k)], !s);
      if (s !== F[id(i, j + 1, k)] < 0) quad(at[id(i - 1, j, k - 1)], at[id(i - 1, j, k)], at[id(i, j, k)], at[id(i, j, k - 1)], !s);
      if (s !== F[id(i, j, k + 1)] < 0) quad(at[id(i - 1, j - 1, k)], at[id(i, j - 1, k)], at[id(i, j, k)], at[id(i - 1, j, k)], !s);
    }
  };

  // A loose patch of triangles: turned to face outward, given smooth normals and its share of sky.
  const patch = (p, tri, k, f, more) => {
    let vol = 0; const n = new Float32Array(p.length), base = pos.length / 3;
    for (let t = 0; t < tri.length; t += 3) {
      const [a, b, c] = [tri[t] * 3, tri[t + 1] * 3, tri[t + 2] * 3], ux = p[b] - p[a], uy = p[b + 1] - p[a + 1], uz = p[b + 2] - p[a + 2], vx = p[c] - p[a], vy = p[c + 1] - p[a + 1], vz = p[c + 2] - p[a + 2], X = uy * vz - uz * vy, Y = uz * vx - ux * vz, Z = ux * vy - uy * vx;
      vol += p[a] * X + p[a + 1] * Y + p[a + 2] * Z; for (const q of [a, b, c]) { n[q] += X; n[q + 1] += Y; n[q + 2] += Z; }
    }
    const s = vol < 0 ? -1 : 1;
    for (let i = 0; i < p.length; i += 3) { const l = (hypot(n[i], n[i + 1], n[i + 2]) || 1) * s, a = n[i] / l, b = n[i + 1] / l, c = n[i + 2] / l; put(p[i], p[i + 1], p[i + 2], a, b, c, k, f ? sky(f, p[i], p[i + 1], p[i + 2], a, b, c) : 1, 0, more ? more[i / 3] : 0); }
    for (let t = 0; t < tri.length; t += 3) idx.push(base + tri[t], base + tri[s < 0 ? t + 2 : t + 1], base + tri[s < 0 ? t + 1 : t + 2]);
  };
  const weave = (nu, nv, wrapU, wrapV, at, k, f) => { // a grid of points at(i, j) -> [x, y, z, more?]
    const p = [], tri = [], more = [];
    for (let i = 0; i < nu; i++) for (let j = 0; j < nv; j++) { const q = at(i, j); p.push(q[0], q[1], q[2]); more.push(q[3] ?? 0); if ((wrapU || i < nu - 1) && (wrapV || j < nv - 1)) { const a = i * nv + j, b = ((i + 1) % nu) * nv + j, c = ((i + 1) % nu) * nv + ((j + 1) % nv), d = i * nv + ((j + 1) % nv); tri.push(a, b, c, a, c, d); } }
    patch(p, tri, k, f, more);
  };
  const solid = (g, k, m) => { const a = g.attributes.position, n = g.attributes.normal, base = pos.length / 3, v = new T.Vector3(), w = new T.Vector3(), N = new T.Matrix3().getNormalMatrix(m); for (let i = 0; i < a.count; i++) { v.fromBufferAttribute(a, i).applyMatrix4(m); w.fromBufferAttribute(n, i).applyMatrix3(N).normalize(); put(v.x, v.y, v.z, w.x, w.y, w.z, k, 1); } for (const i of g.index.array) idx.push(base + i); };
  const ribbon = (pts, across, w, t) => { // a flat strap along a smooth line; `across` is its width direction
    const c = new T.CatmullRomCurve3(pts.map((p) => new T.Vector3(...p))), n = pts.length * 5, A = new T.Vector3(), B = new T.Vector3(...across), N = new T.Vector3(), S = new T.Vector3(), ring = [[-1, 0.6], [0, 1], [1, 0.6], [1, -0.6], [0, -1], [-1, -0.6]];
    weave(n, 6, false, true, (i, j) => { const u = i / (n - 1); c.getPoint(u, A); c.getTangent(u, N).cross(B).normalize(); S.copy(B); A.addScaledVector(S, ring[j][0] * w).addScaledVector(N, ring[j][1] * t); return [A.x, A.y, A.z, ring[j][0]]; }, WEB, bare);
  };

  // ---- The parts ---------------------------------------------------------------------------------------------
  const edges = [[skinOf, portOf], [skinOf, ventOf], [hollowOf, portOf], [skinOf, (x, y) => hem(x) - y]];
  const shell = () => mould(shellOf, grid([-0.17, -0.02, 0.0092], [0, 0.03, 0.0075], [0, 0.205, 0.0056]), grid([-0.152, -0.03, 0.006], [0, 0.07, 0.007], [0, 0.155, 0.008]), grid([0, 0.045, 0.006], [0, 0.138, 0.0075]),
    (x, y, z, a, b, c) => {
      for (const [wall, cut] of edges) if (abs(wall(x, y, z)) < 0.006 && abs(cut(x, y, z)) < 0.0045) for (let n = 0; n < 3; n++) for (const f of [cut, wall]) { const d = slope(f, x, y, z, 0.0012); x -= n3[0] * d; y -= n3[1] * d; z = max(0.0002, z - n3[2] * d); } // slide onto the very edge, so cut-outs are crisp
      const deep = -skinOf(x, y, z), i = put(x, y, z, a, b, c, PAINT, 1, deep, clamp(ventOf(x, y, z), -0.01, 0.03)), j = i * 3; if (deep < 0.008) { slope(skinOf, x, y, z, 0.003); [nor[j], nor[j + 1], nor[j + 2]] = n3; } // and the paint beside them stays smooth
      kind[i * 4 + 1] = sky(onShell, x, y, z, nor[j], nor[j + 1], nor[j + 2]); return i;
    },
    (i) => { const q = i * 3; return kind[i * 4 + 2] < 0.018 || pos[q] > -0.035 || pos[q + 1] < -0.07; }); // the inside that the head covers is left out
  const face = () => mould(faceOf, grid([-0.095, 0.03, 0.011], [0, 0.125, 0.0048]), grid([-0.155, -0.085, 0.008], [0, 0.03, 0.0046], [0, 0.082, 0.009]), grid([0, 0.03, 0.0044], [0, 0.066, 0.006]),
    (x, y, z, a, b, c) => put(x, y, z, a, b, c, SKIN, sky(onShell, x, y, z, a, b, c)), (i) => { const q = i * 3; return pos[q] > -0.03 || pos[q + 1] < -0.095; }); // nor the back of the head

  const trim = () => { // rolled rubber around the eye port: walk the outline in side view, then find the shell's side there
    const half = [], edge = (a) => { const d = hit((x, y) => portOf(x, y), 0.09, 0, 0, cos(a), sin(a), 0, 0.2), x = 0.09 + cos(a) * d, y = sin(a) * d; return [x, y]; };
    const end = (a, b) => { for (let i = 0; i < 20; i++) { const m = (a + b) / 2, [x, y] = edge(m); if (skinOf(x, y, 0) < 0) a = m; else b = m; } return a; }, a0 = end(2, 0.1), a1 = end(4.2, TAU - 0.1);
    for (let i = 0; i <= 40; i++) { const [x, y] = edge(lerp(a0, a1, i / 40)); half.push(new T.Vector3(x, y, i % 40 ? side(x, y) : 0)); }
    const c = new T.CatmullRomCurve3([...half, ...half.slice(1, -1).reverse().map((p) => p.clone().setZ(-p.z))], true), P = c.getSpacedPoints(104), n = 104, t = new T.Vector3(), N = new T.Vector3(), B = new T.Vector3();
    weave(n, 8, true, true, (i, j) => { const p = P[i], w = (j / 8) * TAU; if (!j) { t.subVectors(P[(i + 1) % n], P[(i + n - 1) % n]).normalize(); slope(skinOf, p.x, p.y, p.z, 0.004); N.fromArray(n3); B.crossVectors(t, N).normalize(); } const u = cos(w) * 0.0036 - 0.001, v = sin(w) * 0.005; return [p.x + N.x * u + B.x * v, p.y + N.y * u + B.y * v, p.z + N.z * u + B.z * v]; }, RUBBER, bare);
  };

  const goggles = () => {
    const half = [[0, 0.0445], [0.035, 0.0455], [0.066, 0.041], [0.083, 0.024], [0.087, 0], [0.08, -0.025], [0.058, -0.0385], [0.033, -0.0395], [0.017, -0.032], [0.008, -0.0215], [0, -0.0185]];
    const c = new T.CatmullRomCurve3([...half, ...half.slice(1, -1).reverse().map(([a, b]) => [-a, b])].map(([a, b]) => new T.Vector3(a, b, 0)), true), n = 76, P = c.getSpacedPoints(n);
    const bend = (s, y, d, more) => { const r = RG + d, a = s / RG; return [XG + r * cos(a), y, r * sin(a), more]; };
    const hoop = (ring, k) => weave(n, ring.length, true, true, (i, j) => { const p = P[i], a = P[(i + 1) % n], b = P[(i + n - 1) % n], l = hypot(a.x - b.x, a.y - b.y), nx = (a.y - b.y) / l, ny = -(a.x - b.x) / l, [o, d] = ring[j]; return bend(p.x - nx * o, p.y - ny * o, d + 0.003 * (1 - (p.y / 0.05) ** 2), j / ring.length); }, k, bare);
    hoop([[-0.003, -0.002], [-0.0028, 0.0016], [0.0005, 0.0028], [0.0045, 0.0018], [0.0062, -0.002], [0.0062, -0.0085], [0.004, -0.0115], [0.004, -0.018], [-0.005, -0.018]], FRAME);
    hoop([[-0.004, -0.017], [0.004, -0.017], [0.005, -0.03], [0.002, -0.045], [-0.006, -0.045]], FOAM);
    const m = 6; weave(m, n, false, true, (i, j) => { const q = (i / (m - 1)) ** 0.8, s = P[j].x * q * 0.98, y = lerp(0.008, P[j].y, q * 0.98); return bend(s, y, 0.0006 + 0.009 * (1 - q * q)); }, LENS, null);
  };

  const strap = () => { // leaves the goggles, crosses the rubber edge and hugs the shell all the way round
    const n = 80, half = n / 2, x0 = 0.03, z0 = side(x0, 0), a0 = Math.atan2(z0, x0), ring = [[-1, 0.0022], [-0.92, 0.0036], [-0.3, 0.0038], [0.3, 0.0038], [0.92, 0.0036], [1, 0.0022], [1, 0], [-1, 0]], gy = (a) => 0.001 + 0.016 * step(1.3, 3, a), R = [];
    for (let i = 0; i <= half; i++) for (let j = 0; j < 6; j++) { const a = lerp(a0, Math.PI, clamp((i - 6) / (half - 6))), y = gy(a) + ring[j][0] * 0.0185; R.push(hit(rimOf, 0, y, 0, cos(a), 0, sin(a))); }
    weave(n + 1, 8, false, true, (i0, j) => {
      const m = i0 > half, i = m ? n - i0 : i0, [v, t] = ring[j], jj = j > 5 ? (j === 6 ? 5 : 0) : j, a = lerp(a0, Math.PI, clamp((i - 6) / (half - 6))), r = R[i * 6 + jj] + t - 0.0004 + 0.0046 * step(13, 6, i), y = gy(a) + v * 0.0185; let x = cos(a) * r, z = sin(a) * r;
      if (i < 6) { const u = i / 6, g = 0.79, rg = RG - 0.005 + t; x = lerp(XG + rg * cos(g), x, u); z = lerp(rg * sin(g), z, u) + 0.006 * sin(u * Math.PI); }
      return [x, lerp(y * 0.9, y, clamp(i / 6)), m ? -z : z, v];
    }, WEB, shellOf);
    // Slider on the strap, a frame of four bars.
    const a = 2.15, y = gy(a), r = hit(rimOf, 0, y, 0, cos(a), 0, sin(a)) + 0.0045, M = new T.Matrix4(), bar = (u, v, w, h) => solid(new T.CapsuleGeometry(0.0024, w, 3, 6), METAL, M.clone().multiply(new T.Matrix4().makeTranslation(u, v, 0)).multiply(h ? new T.Matrix4() : new T.Matrix4().makeRotationZ(Math.PI / 2)).multiply(new T.Matrix4().makeScale(1.5, 1, 0.8)));
    slope(rimOf, cos(a) * r, y, sin(a) * r, 0.006); const N = new T.Vector3(...n3), U = new T.Vector3(-N.z, 0, N.x).normalize(), W = new T.Vector3().crossVectors(N, U);
    M.makeBasis(U, W, N).setPosition(cos(a) * r, y, sin(a) * r); bar(-0.011, 0, 0.041, 1); bar(0.011, 0, 0.041, 1); bar(0, 0, 0.041, 1); bar(0, 0.0205, 0.022, 0); bar(0, -0.0205, 0.022, 0);
  };

  const peak = () => { // a grid over the plan of the peak; cells left out become slots, and every open edge gets a wall
    const nu = 30, nv = 27, t = 0.0032, P = [[], []], tri = [], add = (a, b, c, d) => tri.push(a, b, c, a, c, d);
    const spot = (i, j) => {
      const j1 = (j / (nv - 1)) * 2 - 1, v = lerp(j1, sin(j1 * Math.PI / 2), 0.7), q = abs(v), x = lerp(lerp(0.064, 0.01, step(0.6, 0.94, q)) + 0.018 * max(0, (q - 0.78) / 0.22) ** 2.5, 0.23 - 0.03 * q ** 3.5, i / (nu - 1)), w = lerp(0.127, 0.092, step(0, 0.2, x)), bend = step(0.42, 1, q);
      const z = v * w * (1 - 0.06 * bend), y = peakAt(x) - lerp(0.07, 0.029, step(0.01, 0.19, x) ** 0.7) * (bend * 0.9 + 0.1 * q * q) + 0.003 * step(0.06, 0.1, x) * step(0.56, 0.4, q); return [x, y, z];
    };
    for (let i = 0; i < nu; i++) for (let j = 0; j < nv; j++) {
      const p = spot(i, j); for (let s = 0; s < 4; s++) { const d = rimOf(p[0], p[1], abs(p[2])); if (d > 0.006) break; slope(rimOf, ...p, 0.003); for (const k of [0, 1, 2]) p[k] += n3[k] * (0.0062 - d); } P[0].push(p);
    }
    const sub = new T.Vector3(), A = new T.Vector3(), B = new T.Vector3(), get = (i, j) => P[0][clamp(i, 0, nu - 1) * nv + clamp(j, 0, nv - 1)];
    for (let i = 0; i < nu; i++) for (let j = 0; j < nv; j++) { A.fromArray(get(i + 1, j)).sub(sub.fromArray(get(i - 1, j))); B.fromArray(get(i, j + 1)).sub(sub.fromArray(get(i, j - 1))); B.cross(A).normalize(); const p = get(i, j); P[1].push([p[0] - B.x * t, p[1] - B.y * t, p[2] - B.z * t]); }
    const cell = (i, j) => { const q = abs(j + 0.5 - (nv - 1) / 2); return i >= 0 && j >= 0 && i < nu - 1 && j < nv - 1 && !(i > 9 && i < 19 && q > 3 && q < 5); }, flat = P[0].concat(P[1]).flat(), N = nu * nv, twin = new Map(), edge = (k) => { if (!twin.has(k)) { twin.set(k, flat.length / 3); flat.push(flat[k * 3], flat[k * 3 + 1], flat[k * 3 + 2]); } return twin.get(k); }, wall = (a, b) => add(edge(a), edge(b), edge(b + N), edge(a + N));
    for (let i = 0; i < nu - 1; i++) for (let j = 0; j < nv - 1; j++) if (cell(i, j)) {
      const a = i * nv + j, b = a + nv, c = b + 1, d = a + 1; add(a, d, c, b); add(a + N, b + N, c + N, d + N);
      if (!cell(i - 1, j)) wall(d, a); if (!cell(i + 1, j)) wall(b, c); if (!cell(i, j - 1)) wall(a, b); if (!cell(i, j + 1)) wall(c, d);
    }
    patch(flat, tri, PEAK, bare);
    for (const s of [1, -1]) { // the two screws it turns on
      const p = P[0][3 * nv + (s > 0 ? nv - 5 : 4)]; slope(rimOf, ...p, 0.005); const q = new T.Quaternion().setFromUnitVectors(new T.Vector3(0, 1, 0), new T.Vector3(...n3)), m = (h) => new T.Matrix4().compose(new T.Vector3(p[0] + n3[0] * h, p[1] + n3[1] * h, p[2] + n3[2] * h), q, new T.Vector3(1, 1, 1));
      solid(new T.CylinderGeometry(0.0098, 0.0112, 0.004, 20), RUBBER, m(0.0012)); solid(new T.CylinderGeometry(0.0058, 0.0066, 0.0024, 14), METAL, m(0.0038)); solid(new T.BoxGeometry(0.0095, 0.0006, 0.0016), RUBBER, m(0.0051));
    }
  };

  const chinStrap = () => {
    for (const s of [1, -1]) ribbon([[0.004, -0.07, 0.069 * s], [0.014, -0.108, 0.062 * s], [0.026, -0.131, 0.036 * s], [0.03, -0.1365, 0]], [0.97, 0.24, 0], 0.0085, 0.0011);
    ribbon([[0.02, -0.122, 0.052], [0.021, -0.142, 0.06], [0.018, -0.166, 0.061]], [0.99, 0.1, 0], 0.0085, 0.0011);
  };

  // ---- One material. vK: what it is, how open to the sky, depth under the shell's outside, distance to a vent (on a strap: place across it)
  const LOOK = `
    vec3 P = vP, N0 = normalize(vN), A = abs(N0), c = vec3(.02); float ro = .6, me = 0., cc = 0., cr = .08, h = 0., ao = vK.y, sss = 0., cam = length(vViewPosition), az = abs(P.z), fine = 1. - smoothstep(1.5, 5., cam);
    vec3 gx = dFdx(P), gy = dFdy(P); vec2 uv = A.z > .6 ? P.xy : A.y > .6 ? P.xz + .4 : P.zy + .7, ux = A.z > .6 ? gx.xy : A.y > .6 ? gx.xz : gx.zy, uy = A.z > .6 ? gy.xy : A.y > .6 ? gy.xz : gy.zy;
    #define TX(m, o) textureGrad(uNoise, (m) * uv + o, (m) * ux, (m) * uy)
    vec4 a = TX(2.3, 0.), b = TX(9., 0.); // gradients by hand, or the change of plane would draw a line
    #define K(n) (abs(vK.x - n) < .5)
    #define EDGE(d) smoothstep(-max(fwidth(d), 1e-5) * .7, max(fwidth(d), 1e-5) * .7, d)
    if (K(0.)) {
      float split = P.y + .114 - .16 * (.19 - P.x) + .02 * smoothstep(.09, .15, P.x), low = EDGE(-split), pin = EDGE(.0026 - abs(split - .0056)), rib = EDGE(.0195 - az) * EDGE(P.y - .07);
      c = mix(vec3(.33, .012, .009), vec3(.017, .016, .019), low); c = mix(c, vec3(.74, .67, .53), pin); c = mix(c, vec3(.017, .016, .019), rib);
      ro = .42; cc = 1.; cr = .05;
      float scr = (smoothstep(.75, .84, TX(mat2(.28, -2.4, .10, 6.6), 0.).a) * smoothstep(.5, .72, TX(3.1, .2).r) + smoothstep(.76, .85, TX(mat2(.28, 3.6, -.21, 4.8), .3).a) * smoothstep(.55, .75, TX(2.7, .6).g)) * fine;
      c = mix(c, c * 1.5 + .05, scr * .55); cr += scr * .3;
      float dust = smoothstep(-.03, -.15, P.y + (a.r - .5) * .05) * (.25 + .9 * b.g * TX(27., 0.).a) + .1 * smoothstep(.55, .8, b.g); c = mix(c, vec3(.25, .17, .105), dust * .3); cr += dust * .35; cc *= 1. - dust * .5; ro += dust * .3;
      float px = max(.0006, .7 * length(fwidth(P))), ln = P.y - (.046 - .17 * (P.x - .04)), seam = smoothstep(px * 1.3, px * .3, abs(ln + .005)) * smoothstep(.055, .045, P.x); vec2 mv = abs(vec2(P.z, P.y + .09)) - vec2(.030, .0165); float fr = length(max(mv, 0.)) + min(max(mv.x, mv.y), 0.) - .006; seam = max(seam, smoothstep(px * 1.3, px * .3, abs(fr)) * step(.13, P.x));
      c *= 1. - .85 * seam; cc *= 1. - .8 * seam; h += (tx(P.xy * 2.3 + P.z * 1.7).g - .5) * .0004;
      float hem = P.y - (-.137 + 1.15 * (P.x - .05) * (P.x - .05)), bead = EDGE(.0075 - hem);
      float in2 = EDGE(vK.z - .0125), rim = vK.w - .0012, open = portOf(P.xy) - .0025, cut = max(bead, max(max(EDGE(-rim), EDGE(-open)), EDGE(vK.z - .009))); c = mix(c, vec3(.014) * (.8 + .5 * b.r), cut); ro = mix(ro, .62, cut); cc *= 1. - cut;
      if (vK.w < .003) { vec2 g = (P.y > .05 ? P.xz : P.x > .17 || P.x < 0. ? P.zy : P.xy) * mat2(.707, .707, -.707, .707) / .0036, f = abs(fract(g) - .5); float w = smoothstep(.30, .38, max(f.x, f.y)), on = EDGE(.0004 - vK.w); w = mix(w, .5, smoothstep(.25, .7, fwidth(g.x))) * smoothstep(.4, .75, P.y > .05 ? A.y : P.x > .17 || P.x < 0. ? A.x : A.z); c = mix(c, mix(vec3(.002), vec3(.07, .07, .075), w), on); ro = mix(ro, .45, on); h += w * .0006 * on; ao *= mix(1., .45, on); }
      else if (in2 > 0.) { vec4 k = tx(P.xy * 14. + P.z * 9.); c = mix(c, vec3(.030, .030, .034) * (.5 + k.a), in2); ro = mix(ro, .95, in2); h += in2 * k.a * .0012; } // padding
    } else if (K(1.)) { c = vec3(.016) * (.7 + .6 * b.r); ro = .58; }
    else if (K(2.)) { // mirrored smoke lens, warmer toward the top
      float f = pow(max(0., 1. - abs(dot(normalize(vNormal), normalize(vViewPosition)))), 2.); c = mix(mix(vec3(.30, .16, .09), vec3(.62, .33, .13), smoothstep(-.03, .04, P.y)), vec3(.30, .36, .52), f); ro = .07 + .12 * smoothstep(.6, .8, a.r) * fine; me = .92; cc = 1.; cr = .05; ao = mix(.75, 1., smoothstep(.05, .0, P.y)); }
    else if (K(3.)) {
      float red = exp(-dot(P - vec3(.105, -.036, 0.), P - vec3(.105, -.036, 0.)) / .0004) + .7 * exp(-dot(vec3(P.xy, az) - vec3(.07, -.035, .038), vec3(P.xy, az) - vec3(.07, -.035, .038)) / .0006);
      float lip = smoothstep(.0105, .007, abs(P.y + .0675)) * smoothstep(.023, .017, az) * step(.07, P.x), beard = smoothstep(-.046, -.06, P.y) * step(-.0, P.x) * (1. - lip);
      c = mix(vec3(.47, .27, .18), vec3(.49, .225, .155), clamp(red * .4 + (a.r - .5) * .35, 0., 1.)); c *= .9 + .2 * a.g; c = mix(c, vec3(.42, .15, .115), lip * .8); c = mix(c, c * vec3(.58, .58, .62), beard * (.35 + .5 * tx(P.zy * 30.).a * fine + .25 * (1. - fine)));
      ro = mix(.56, .42, red) + .1 * b.a; h = (tx(P.xy * 9. + P.z * 7.).a + tx(P.xy * 24. + P.z * 19.).a) * .00004; sss = 1.; }
    else if (K(4.)) { c = vec3(.70, .635, .50) * (.94 + .1 * a.r); float s = smoothstep(.70, .82, tx(vec2(P.z * .3, P.x * 6.)).a) * smoothstep(.45, .7, a.g) * fine; float ed = EDGE(.0017 - abs(az - .0125)) * step(.078, P.x); c = mix(c, vec3(.33, .012, .009), ed); c = mix(c, vec3(.25, .21, .16), s * .5 + .25 * smoothstep(.55, .85, b.g * .6 + a.r * .4)); ro = .42 + s * .2; cc = .55; cr = .16 + s * .3; if (N0.y < -.3) { c *= .5; cc = 0.; ro = .7; } }
    else if (K(5.)) { float s = vK.w, t = A.y > .9 ? P.x : atan(P.z, P.x) * .12, w = sin(t * 2600.) * sin(s * 42.), q = 1. - smoothstep(.6, 2., fwidth(t) * 2600. * .6); c = mix(vec3(.018), vec3(.62, .56, .44), EDGE(.1 - abs(abs(s) - .48)) * step(-.06, P.y)) * (1. + .3 * w * q); ro = .85; h = w * .00025 * q; }
    else if (K(6.)) { vec4 k = tx(vec2(P.y + P.x, P.z) * 20.); c = vec3(.045, .043, .042) * (.55 + .9 * k.a); ro = 1.; h = k.a * .0012; }
    else if (K(7.)) { c = vec3(.32, .32, .33); me = 1.; ro = .33 + .2 * b.r; }
    else { c = vec3(.020, .020, .022); ro = .38 + .15 * b.g; }
    diffuseColor.rgb = c;`;
  const paint = () => {
    const m = new T.MeshPhysicalMaterial({ clearcoat: 1, clearcoatRoughness: 0.05 });
    m.customProgramCacheKey = () => 'riderhead';
    m.onBeforeCompile = (s) => {
      s.uniforms.uNoise = World.U.uNoise; s.uniforms.uSun = World.U.uSun; s.uniforms.uPower = World.U.uPower; s.uniforms.uSunCol = World.U.u_sunCol;
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 aK; varying vec4 vK; varying vec3 vP, vN, vUp;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvK = aK; vP = position; vN = normal; vUp = normalMatrix * vec3(0., 1., 0.);');
      s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
          varying vec4 vK; varying vec3 vP, vN, vUp; uniform sampler2D uNoise; uniform vec3 uSun, uSunCol; uniform float uPower;
          vec4 tx(vec2 p) { return texture2D(uNoise, p); }
          float smax(float a, float b, float k) { float h = max(k - abs(a - b), 0.) / k; return max(a, b) + h * h * k * .25; }
          float portOf(vec2 p) { return smax(smax((p.y - .037 - .27 * (p.x - .04)) * .965, -.051 - .06 * (p.x - .04) - p.y, .03), .031 - p.x, .05); } // as above
          vec3 relief(vec3 N, vec3 p, float h) { vec3 dx = dFdx(p), dy = dFdy(p), r1 = cross(dy, N), r2 = cross(N, dx); float d = dot(dx, r1); return normalize(abs(d) * N - sign(d) * (dFdx(h) * r1 + dFdy(h) * r2)); }`)
        .replace('#include <color_fragment>', LOOK)
        .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = ro;').replace('#include <metalnessmap_fragment>', 'float metalnessFactor = me;')
        .replace('#include <normal_fragment_maps>', 'vec3 smoothN = normal; normal = relief(normal, -vViewPosition, h * smoothstep(12., 3., cam)); if (K(2.)) normal = normalize(normal + vUp * (P.y + .008) * 11.);')
        .replace('#include <clearcoat_normal_fragment_begin>', 'vec3 clearcoatNormal = normal;')
        .replace('#include <lights_physical_fragment>', '#include <lights_physical_fragment>\nmaterial.clearcoat = cc; material.clearcoatRoughness = min(1., max(cr, .0525) + geometryRoughness);')
        .replace('#include <aomap_fragment>', `
          float so = clamp(pow(max(dot(smoothN, normalize(vViewPosition)), 0.) + ao, exp2(-16. * ro - 1.)) - 1. + ao, 0., 1.), lit = mix(.4 * sss, 1., smoothstep(0., .5, ao));
          reflectedLight.indirectDiffuse *= ao; reflectedLight.indirectSpecular *= so; clearcoatSpecularIndirect *= so; reflectedLight.directDiffuse *= lit; reflectedLight.directSpecular *= lit; clearcoatSpecularDirect *= lit;
          if (sss > .5) { float nl = dot(smoothN, (viewMatrix * vec4(uSun, 0.)).xyz); reflectedLight.directDiffuse += c * vec3(.40, .10, .04) * uSunCol * uPower * .3183 * max(0., smoothstep(-.45, .5, nl) - max(nl, 0.)) * lit * .5; } // light bleeding through skin past the edge of the shadow`);
    };
    return m;
  };

  const build = () => {
    const t0 = performance.now(); pos = []; nor = []; kind = []; idx = []; const G = new T.Group(), part = {};
    for (const [name, f] of Object.entries({ shell, face, trim, goggles, strap, peak, chinStrap })) { const a = performance.now(), n = idx.length; f(); part[name] = [(idx.length - n) / 3, Math.round(performance.now() - a)]; }
    const g = new T.BufferGeometry(); for (const [n, d, s] of [['position', pos, 3], ['normal', nor, 3], ['aK', kind, 4]]) g.setAttribute(n, new T.BufferAttribute(new Float32Array(d), s)); g.setIndex(idx);
    const o = new T.Mesh(g, paint()); o.castShadow = o.receiveShadow = true; G.add(o);
    G.userData = { ms: performance.now() - t0, triangles: idx.length / 3, part }; pos = nor = kind = idx = null; return G;
  };
  root.RiderHead = { build };
})(globalThis);
