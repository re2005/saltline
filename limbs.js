// Saltline: the rider's gloved hands and his shoes. Everything is computed here, no image files.
// RiderLimbs.glove(side) and shoe(side), side +1 right (+z), -1 left, each give a group in metres, x forward, y up.
// placeHand and placeFoot put them on the grips and pedals and say where sleeve and trouser leg have to end.
(function (root) {
  'use strict';
  const T = root.THREE, World = root.World;
  if (!T || !World) return;
  const TAU = Math.PI * 2, { sin, cos, sqrt, abs, min, max, hypot, exp } = Math;
  const lerp = (a, b, t) => a + (b - a) * t, clamp = (v, a = 0, b = 1) => max(a, min(b, v)), smooth = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); }, bell = (v, w) => exp(-((v / w) ** 2));

  // ---- Surfaces -------------------------------------------------------------------------------------------
  // ed: distances in metres to the edges of sewn panels, measured per vertex. They vary smoothly, so the shader can
  // draw a seam or a row of stitches from them sharper than the mesh is. lay: along, across, and baked shade.
  const stuff = (key, color, glsl) => {
    const m = new T.MeshStandardMaterial({ color, roughness: 0.9 });
    m.customProgramCacheKey = () => 'limb ' + key;
    m.onBeforeCompile = (s) => {
      s.uniforms.uNoise = World.U.uNoise;
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 ed; attribute vec3 lay; varying vec4 vE; varying vec3 vL, vP;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvE = ed; vL = lay; vP = position;');
      s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
          varying vec4 vE; varying vec3 vL, vP; uniform sampler2D uNoise;
          vec4 tx(vec2 p) { return texture2D(uNoise, p); }
          float sq(float x) { return x * x; } // pow() is undefined for negative numbers
          float seen(float w, float d) { return clamp(w / max(fwidth(d), 1e-6), 0., 1.); } // 1 near, 0 once a detail of size w is under a pixel
          float line(float d, float w) { float f = max(fwidth(d), 1e-6); return clamp((w - abs(d)) / f + .5, 0., 1.) * min(1., 2. * w / f); }
          float stitch(float d, float s) { return line(d, .00045) * mix(.7, smoothstep(.1, .25, abs(fract(s / .0032) - .5)), seen(.0012, s)); }
          float weave(vec2 p, float w) { vec2 q = p * 3.14159 / w; float f = seen(w * .3, p.x) * seen(w * .3, p.y); return sin(q.x) * sin(q.y) * f * f; } // gone before it can shimmer
          vec3 relief(vec3 N, vec3 p, float h) { vec3 dx = dFdx(p), dy = dFdy(p), r1 = cross(dy, N), r2 = cross(N, dx); float d = dot(dx, r1); return normalize(abs(d) * N - sign(d) * (dFdx(h) * r1 + dFdy(h) * r2)); }`)
        .replace('#include <color_fragment>', `#include <color_fragment>\nvec3 P = vP, c = diffuseColor.rgb; float ro = roughness, me = 0., h = 0.;\n{ ${glsl}\n}\ndiffuseColor.rgb = c;`)
        .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = ro;')
        .replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\nmetalnessFactor = me;')
        .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\nnormal = relief(normal, -vViewPosition, h);')
        .replace('#include <aomap_fragment>', 'reflectedLight.indirectDiffuse *= vL.z; reflectedLight.indirectSpecular *= vL.z * vL.z; reflectedLight.directDiffuse *= mix(1., vL.z, .45); reflectedLight.directSpecular *= vL.z;');
    };
    return m;
  };

  const bag = () => ({ p: [], n: [], e: [], l: [], i: [] });
  const shape = (b, side) => { // a bag of vertices as a geometry. The left one is the right one in a mirror
    const g = new T.BufferGeometry(), flip = (a) => a.map((v, k) => (k % 3 === 2 ? -v : v)), i = side > 0 ? b.i : b.i.map((_, k) => b.i[k % 3 === 1 ? k + 1 : k % 3 === 2 ? k - 1 : k]);
    for (const [name, a, n] of [['position', side > 0 ? b.p : flip(b.p), 3], ['normal', side > 0 ? b.n : flip(b.n), 3], ['ed', b.e, 4], ['lay', b.l, 3]]) g.setAttribute(name, new T.Float32BufferAttribute(a, n));
    if (b.open) { const [p, n] = b.open.map((a) => new T.Float32BufferAttribute(side > 0 ? a : flip(a), 3)); g.morphAttributes.position = [p]; g.morphAttributes.normal = [n]; }
    g.setIndex(i); return g;
  };
  const put = (into, b, side, m) => { const o = new T.Mesh(shape(b, side), m); o.castShadow = o.receiveShadow = true; into.add(o); return o; };
  // A sheet of (U + 1) x (V + 1) points. f(i, j, o) fills o: x y z, e (ed), l (lay), up (lift along the normal, after the normals are known).
  const sheet = (b, U, V, closed, f) => {
    const W = U + 1, at = b.p.length / 3, n = new Float32Array(W * (V + 1) * 3), up = [], o = { e: [0, 0, 0, 0], l: [0, 0, 1], up: 0 }, p = b.p;
    for (let j = 0; j <= V; j++) for (let i = 0; i <= U; i++) { o.up = 0; f(i, j, o); p.push(o.x, o.y, o.z); b.e.push(...o.e); b.l.push(...o.l); up.push(o.up); }
    const tri = (a, c, d) => {
      const A = (at + a) * 3, C = (at + c) * 3, D = (at + d) * 3, ux = p[C] - p[A], uy = p[C + 1] - p[A + 1], uz = p[C + 2] - p[A + 2], vx = p[D] - p[A], vy = p[D + 1] - p[A + 1], vz = p[D + 2] - p[A + 2];
      const x = uy * vz - uz * vy, y = uz * vx - ux * vz, z = ux * vy - uy * vx; if (x * x + y * y + z * z < 1e-20) return; b.i.push(at + a, at + c, at + d); for (const k of [a, c, d]) { n[k * 3] += x; n[k * 3 + 1] += y; n[k * 3 + 2] += z; }
    };
    for (let j = 0; j < V; j++) for (let i = 0; i < U; i++) { const a = j * W + i; tri(a, a + 1, a + W); tri(a + 1, a + W + 1, a + W); }
    if (closed) for (let j = 0; j <= V; j++) for (let k = 0; k < 3; k++) { const a = j * W * 3 + k, c = a + U * 3; n[a] = n[c] = n[a] + n[c]; }
    for (let k = 0; k < up.length; k++) { const l = hypot(n[k * 3], n[k * 3 + 1], n[k * 3 + 2]) || 1; for (let c = 0; c < 3; c++) { const v = n[k * 3 + c] / l; b.n.push(v); p[(at + k) * 3 + c] += v * up[k]; } }
  };

  // ---- Glove: one soft solid, a hand closed around the bar, turned into a mesh ------------------------------
  const BAR = 0.0178, FX = -0.8776, FY = 0.4794, SWEEP = 0.19; // F points from the grip to the elbow; the bars sweep back, so the wrist bends a little
  const pol = (deg, r, z) => [cos(deg / 57.3) * r, sin(deg / 57.3) * r, z];
  const seg = (a, ra, b, rb) => { const d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], q = d[0] ** 2 + d[1] ** 2 + d[2] ** 2; return [...a, ra, ...d, rb - ra, 1 / q, sqrt(q)]; };
  let hit = 0; // where along the last bone the nearest point was
  const bone = (s, x, y, z) => { const u = x - s[0], v = y - s[1], w = z - s[2]; let t = (u * s[4] + v * s[5] + w * s[6]) * s[8]; t = hit = t < 0 ? 0 : t > 1 ? 1 : t; const a = u - s[4] * t, b = v - s[5] * t, c = w - s[6] * t; return sqrt(a * a + b * b + c * c) - s[3] - s[7] * t; };
  const mix2 = (a, b, k) => { const h = k - abs(a - b); return (a < b ? a : b) - (h > 0 ? (h * h) / (4 * k) : 0); }; // union with a soft inner corner
  // knuckle, middle joint, end joint and tip of each finger: angle round the bar, distance from it, place along it; then the four thicknesses
  const FINGERS = [
    [[61, 0.040, -0.0335], [-9, 0.0375, -0.0350], [-55, 0.0325, -0.0332], [-86, 0.0287, -0.0305], 0.0128, 0.0112, 0.0103, 0.0094],
    [[62, 0.0425, -0.0112], [-15, 0.0385, -0.0115], [-66, 0.0328, -0.0106], [-103, 0.0292, -0.0098], 0.0131, 0.0116, 0.0106, 0.0096],
    [[66, 0.0405, 0.0112], [-6, 0.0375, 0.0117], [-54, 0.0322, 0.0112], [-90, 0.0290, 0.0106], 0.0124, 0.0110, 0.0101, 0.0092],
    [[71, 0.0370, 0.0325], [10, 0.0350, 0.0336], [-30, 0.0312, 0.0318], [-64, 0.0280, 0.0302], 0.0114, 0.0099, 0.0091, 0.0084],
  ].map(([a, b, c, d, ...r], i) => { const p = [a, b, c, d].map((q) => pol(...q)), w = [-0.066, 0.039 - 0.002 * i, 0.0125 + (i - 1.5) * 0.0115]; return { back: seg(w, 0.0172, p[0], r[0]), bones: [0, 1, 2].map((k) => seg(p[k], r[k], p[k + 1], r[k + 1])), top: [p[0][0] + 0.0012, p[0][1] + 0.0022, p[0][2], r[0] + 0.0004], mid: [p[1][0] * 1.03, p[1][1] * 1.03, p[1][2], r[1] - 0.0004] }; });
  const THUMB = [seg([-0.05, 0.022, -0.016], 0.0175, [-0.0345, -0.007, -0.0445], 0.0138), seg([-0.0345, -0.007, -0.0445], 0.0138, [-0.0155, -0.0405, -0.0495], 0.0119), seg([-0.0155, -0.0405, -0.0495], 0.0119, [0.0095, -0.0485, -0.0462], 0.0098)];
  const PALM = [seg([-0.056, 0.024, -0.008], 0.018, [-0.033, 0.006, -0.034], 0.0158), seg([-0.058, 0.024, 0.026], 0.0165, [-0.031, 0.017, 0.032], 0.0135), seg([-0.038, 0.02, -0.03], 0.0115, [-0.006, 0.0335, -0.034], 0.0105)];
  const cuffR = (s) => lerp(0.0265, 0.0325, smooth(0.064, 0.094, s)); // the soft joins with the palm add 3 mm, 0.036 in all
  const hand = (x, y, z) => {
    let d = 1, f = 1;
    for (let i = 0; i < 4; i++) {
      const g = FINGERS[i]; if (abs(z - g.top[2]) - 0.017 > min(d, f) + 0.012) continue; // too far aside to matter
      d = mix2(d, bone(g.back, x, y, z), 0.01); const t = g.top; d = mix2(d, hypot(x - t[0], y - t[1], z - t[2]) - t[3], 0.005);
      const m = g.mid; f = mix2(f, mix2(mix2(mix2(bone(g.bones[0], x, y, z), bone(g.bones[1], x, y, z), 0.003), bone(g.bones[2], x, y, z), 0.003), hypot(x - m[0], y - m[1], z - m[2]) - m[3], 0.009), 0.0014);
    }
    for (let i = 0; i < 3; i++) d = mix2(d, bone(PALM[i], x, y, z), 0.012);
    d = mix2(d, bone(THUMB[0], x, y, z), 0.01); f = mix2(f, mix2(bone(THUMB[1], x, y, z), bone(THUMB[2], x, y, z), 0.004), 0.0014); d = mix2(d, f, 0.006);
    const s = x * FX + y * FY, q = x * FY - y * FX, w = z - SWEEP * s; // wrist and cuff: an oval tube along the forearm
    if (0.05 - s < d + 0.012) d = mix2(d, max(-mix2(-(sqrt((q / 0.9) ** 2 + (w / lerp(1.12, 1.02, smooth(0.06, 0.09, s))) ** 2) - cuffR(s)) * 0.9, 0.104 - s, 0.008), 0.05 - s), 0.012);
    return max(d, 0.0166 - sqrt(x * x + y * y));
  };
  const nets = (f, lo, size, h) => { // the surface f = 0 as a net of small squares. Blocks that lie clear of it are skipped
    const [X, Y, Z] = size.map((s) => 4 * Math.ceil(s / h / 4)), D = new Float32Array(X * Y * Z), id = new Int32Array(X * Y * Z).fill(-1), step = [1, X, X * Y], p = [], quads = [];
    for (let k = 0; k < Z; k += 4) for (let j = 0; j < Y; j += 4) for (let i = 0; i < X; i += 4) {
      const c = f(lo[0] + (i + 1.5) * h, lo[1] + (j + 1.5) * h, lo[2] + (k + 1.5) * h), far = abs(c) > 3.4 * h;
      for (let c2 = k; c2 < k + 4; c2++) for (let b = j; b < j + 4; b++) for (let a = i; a < i + 4; a++) D[a + X * (b + Y * c2)] = far ? c : f(lo[0] + a * h, lo[1] + b * h, lo[2] + c2 * h);
    }
    for (let k = 0; k < Z - 1; k++) for (let j = 0; j < Y - 1; j++) for (let i = 0; i < X - 1; i++) {
      const o = i + X * (j + Y * k); let x = 0, y = 0, z = 0, n = 0;
      for (let e = 0; e < 12; e++) { const ax = e >> 2, u = e & 1, v = (e >> 1) & 1, a = ax === 0 ? [0, u, v] : ax === 1 ? [u, 0, v] : [u, v, 0], q = o + a[0] + X * (a[1] + Y * a[2]), A = D[q], B = D[q + step[ax]]; if (A < 0 !== B < 0) { const t = A / (A - B); x += a[0] + (ax === 0 ? t : 0); y += a[1] + (ax === 1 ? t : 0); z += a[2] + (ax === 2 ? t : 0); n++; } }
      if (n) { id[o] = p.length; p.push([lo[0] + (i + x / n) * h, lo[1] + (j + y / n) * h, lo[2] + (k + z / n) * h]); }
    }
    for (let k = 1; k < Z - 1; k++) for (let j = 1; j < Y - 1; j++) for (let i = 1; i < X - 1; i++) { const o = i + X * (j + Y * k); for (let a = 0; a < 3; a++) { const A = D[o] < 0; if (A !== D[o + step[a]] < 0) { const b = step[(a + 1) % 3], c = step[(a + 2) % 3], q = [id[o], id[o - b], id[o - b - c], id[o - c]]; quads.push(A ? q : q.reverse()); } } }
    return { p, quads };
  };
  // The same hand let go: every joint opens by these angles (knuckle, middle, end), which is stored as a morph target.
  const OPEN = [[0.5, 0.62, 0.4], [0.44, 0.66, 0.42], [0.36, 0.66, 0.42], [0.3, 0.6, 0.4]];
  const unbend = (i, k, x, y, n) => { // the point and the direction n after the joints 0 to k - 1 of finger i have opened
    let a = n[0], b = n[1]; for (let j = k - 1; j >= 0; j--) { const J = FINGERS[i].bones[j], c = cos(OPEN[i][j]), s = sin(OPEN[i][j]), u = x - J[0], v = y - J[1], t = a; x = J[0] + u * c - v * s; y = J[1] + u * s + v * c; a = a * c - b * s; b = t * s + b * c; }
    return [x, y, a, b];
  };
  const makeGlove = () => {
    const b = bag(), { p, quads } = nets(hand, [-0.118, -0.066, -0.068], [0.184, 0.168, 0.13], 0.0044), e = 0.0008, n = [0, 0, 0], part = []; b.open = [[], []];
    const slope = (x, y, z) => { // the way out of the solid, and how far off its surface we are
      const a = hand(x + e, y - e, z - e), c = hand(x - e, y - e, z + e), d = hand(x - e, y + e, z - e), f = hand(x + e, y + e, z + e), u = a - c - d + f, v = d + f - a - c, w = c + f - a - d, l = sqrt(u * u + v * v + w * w) || 1;
      n[0] = u / l; n[1] = v / l; n[2] = w / l; return (a + c + d + f) / 4;
    };
    for (let [x, y, z] of p) {
      const d = slope(x, y, z); x -= n[0] * d; y -= n[1] * d; z -= n[2] * d;
      let best = 1, who = -1, which = 0, far = 1, next = 0, along = 0, mid = 0, round = 0, joint = 0, isBack = true; // the nearest bone says how far along the hand we are
      for (let i = 0; i < 4; i++) for (let k = 0, sum = 0; k < 4; k++) {
        const g = FINGERS[i], q = k ? g.bones[k - 1] : g.back, v = bone(q, x, y, z), L = q[9], t = hit * L;
        if (v < best) { best = v; who = i; which = k; next = t < L - t ? -1 : 1; far = min(t, L - t); along = k ? sum + t : t - L; mid = z - q[2] - q[6] * hit; isBack = !k; joint = k === 1 ? bell(L - t, 0.008) : k === 2 ? max(bell(t, 0.008), bell(L - t, 0.005)) : k === 3 ? bell(t, 0.005) : 0; }
        if (k) sum += L;
      }
      for (let k = 1; k < 3; k++) { const q = THUMB[k], v = bone(q, x, y, z); if (v < best) { best = v; who = 9; along = k * 0.035 + hit * q[9]; mid = z - q[2] - q[6] * hit; isBack = false; joint = k === 2 ? bell(hit * q[9], 0.007) : 0; } }
      const s = x * FX + y * FY, rho = hypot(x, y), nd = isBack ? n[1] : (n[0] * x + n[1] * y) / rho; round = s > 0.056 ? Math.atan2(z - SWEEP * s, x * FY - y * FX) * 0.03 : mid;
      const px = abs(along + 0.005) - 0.0105, pz = abs(z + 0.0005) - 0.0365, panel = nd > 0 ? 0.0055 - hypot(max(px, 0), max(pz, 0)) - min(max(px, pz), 0) : -0.02;
      const strap = min(s - 0.062, 0.084 - s); let ao = 1; // shade: how much of the way out is blocked by the hand itself or the bar
      for (const [q, w] of [[0.005, 0.3], [0.012, 0.25], [0.026, 0.2]]) { const X = x + n[0] * q, Y = y + n[1] * q, Z = z + n[2] * q; ao -= w * clamp(1 - min(hand(X, Y, Z), hypot(X, Y) - BAR) / q); }
      const lift = 0.0013 * smooth(-0.001, 0.001, panel) + 0.0014 * smooth(-0.001, 0.001, strap); x += n[0] * lift; y += n[1] * lift; z += n[2] * lift;
      b.p.push(x, y, z); b.n.push(...n); b.e.push(panel, s, (0.1 - nd) * 0.012, joint * smooth(-0.1, 0.5, nd)); b.l.push(along, round, clamp(ao, 0.12, 1)); part.push(who === 9 ? 2 : which ? 1 : 0);
      if (who > 3) which = 0; // open pose: close to a joint the point goes half with the bone on the other side of it
      const A = unbend(who & 3, which, x, y, n), to = who > 3 ? 0 : clamp(which + next, 0, 3), B = unbend(who & 3, to, x, y, n), w = 0.5 * (1 - smooth(0, 0.009, far));
      b.open[0].push(lerp(A[0], B[0], w), lerp(A[1], B[1], w), z); b.open[1].push(lerp(A[2], B[2], w), lerp(A[3], B[3], w), n[2]);
    }
    for (const q of quads) if (!(q.some((i) => part[i] === 1) && q.some((i) => part[i] === 2))) b.i.push(q[0], q[1], q[2], q[0], q[2], q[3]); // finger tips only touch the thumb, they are not sewn to it
    return b;
  };
  const gloveStuff = stuff('glove', '#2b2d31', `
    vec4 a = tx(P.xz * 3.1 + P.y * 2.), b = tx(vec2(vL.x, vL.y) * 9.);
    float s = vE.y, arm = smoothstep(.0555, .0575, s), strap = min(s - .062, .084 - s), on = smoothstep(-.0004, .0004, strap), pan = smoothstep(-.0005, .0005, vE.x) * (1. - arm), palm = smoothstep(-.0006, .0006, vE.z) * (1. - arm);
    float knit = weave(vec2(vL.x, vL.y), .0011), pull = tx(vec2(vL.x * 11., vL.y * 3. + a.g * .3)).r; c *= .74 + .5 * a.r + .1 * knit; ro = .93; h = a.g * .0026 + pull * .0022 + knit * .00012;
    c = mix(c, vec3(.0125, .0122, .0125) * (.8 + .6 * b.r), palm); ro = mix(ro, .62, palm);                                     // smooth palm, a little greasy
    float rib = sin(vL.x * 6.2832 / .0052) * .5 + .5; c = mix(c, vec3(.05, .052, .056) * (.66 + .5 * rib) * (.85 + .3 * a.r), pan); ro = mix(ro, .7, pan); h += pan * (.0009 + .0007 * rib);
    float fold = vE.w * (.5 + .5 * sin(vL.x * 6.2832 / .0042 + a.g * 3.)); h -= fold * .0008; c *= 1. - .3 * fold;               // cloth gathers over a bent joint
    float seam = line(vE.z, .0005) * (1. - arm) + line(vE.x, .0006) * step(vE.z, 0.) + line(strap, .0006); c *= 1. - .6 * min(seam, 1.); h -= seam * .0006;
    c = mix(c, vec3(.13, .13, .13), .55 * (stitch(vE.z + .0022, vL.x) * (1. - arm) * (1. - pan) + stitch(vE.x - .0022, vL.y) * step(vE.z, 0.) + stitch(strap - .0024, vL.y) + stitch(s - .1, vL.y)));
    c = mix(c, vec3(.017, .0175, .019) * (.85 + .3 * weave(vec2(s, vL.y), .0016)), on * .8); ro = mix(ro, .8, on); h += on * .0013;
    float tab = vL.y - .012; on *= step(0., strap) * step(vE.z, 0.); c *= 1. - .6 * line(tab, .0006) * on; h += on * smoothstep(-.0005, .0005, tab) * .0009; c *= mix(1., 1.5, on * smoothstep(-.0005, .0005, tab));      // the end of the strap, folded back on itself
    float fw = (1. - arm) * (1. - on) * smoothstep(.046, .056, s) ; h += fw * sin(s * 1500. + a.g * 9.) * .0004;
    c = mix(c, vec3(.16, .135, .105), .16 * smoothstep(.5, .75, b.g * .6 + a.r * .4) * (1. - .5 * palm)); c *= .55 + .45 * vL.z;    // dust`);

  // ---- Shoe: a low canvas shoe with a gum sole ---------------------------------------------------------------
  // Around the foot from the heel, by the outside, the toe and the inside. Each row: the sole's edge (x, z), the edge of the opening above it
  // (x, y, z), how the cloth leaves the sole (out, up) and reaches the opening (out, up), and how thick that edge is padded.
  const LAST = [
    [-0.141, 0, -0.130, 0.024, 0, 0.005, 0.026, 0.001, -0.022, 0.006], [-0.133, 0.020, -0.121, 0.0205, 0.0185, 0.004, 0.024, 0.001, -0.02, 0.0065], [-0.108, 0.0315, -0.098, 0.0085, 0.0305, 0.003, 0.018, 0.002, -0.016, 0.0075], [-0.070, 0.0320, -0.072, 0.0035, 0.0335, 0.003, 0.016, 0.0015, -0.014, 0.0075],
    [-0.035, 0.0345, -0.050, 0.013, 0.0325, 0.005, 0.022, 0.005, -0.018, 0.006], [-0.008, 0.0390, -0.036, 0.0295, 0.0265, 0.006, 0.030, 0.011, -0.012, 0.0025], [0.014, 0.0440, -0.014, 0.0260, 0.0190, 0.005, 0.030, 0.015, -0.006, 0.0012], [0.034, 0.0465, 0.010, 0.0180, 0.0155, 0.004, 0.027, 0.017, -0.003, 0.0012],
    [0.056, 0.0460, 0.033, 0.0100, 0.0130, 0.003, 0.025, 0.019, -0.002, 0.0012], [0.084, 0.0430, 0.050, 0.0035, 0.0090, 0.003, 0.022, 0.020, -0.001, 0.0012], [0.112, 0.0335, 0.0565, 0.0015, 0.0048, 0.003, 0.021, 0.028, -0.001, 0.0012], [0.133, 0.0150, 0.0585, 0.0008, 0.0016, 0.003, 0.0215, 0.038, -0.0015, 0.0012],
    [0.141, -0.009, 0.059, 0.0007, -0.001, 0.003, 0.0225, 0.042, -0.0015, 0.0012], [0.134, -0.029, 0.0585, 0.0012, -0.0032, 0.003, 0.024, 0.036, -0.001, 0.0012], [0.112, -0.0415, 0.0565, 0.0022, -0.0062, 0.003, 0.0245, 0.026, -0.0005, 0.0012], [0.082, -0.0465, 0.050, 0.0045, -0.0098, 0.003, 0.026, 0.020, -0.0005, 0.0012],
    [0.054, -0.0450, 0.033, 0.0115, -0.0135, 0.003, 0.028, 0.018, -0.002, 0.0012], [0.028, -0.0385, 0.010, 0.0205, -0.0158, 0.004, 0.030, 0.015, -0.003, 0.0012], [0.004, -0.0325, -0.014, 0.0285, -0.0190, 0.004, 0.031, 0.013, -0.006, 0.0012], [-0.020, -0.0290, -0.036, 0.0315, -0.0262, 0.005, 0.030, 0.010, -0.012, 0.0025],
    [-0.044, -0.0275, -0.050, 0.015, -0.0320, 0.004, 0.022, 0.004, -0.018, 0.006], [-0.074, -0.0280, -0.072, 0.0055, -0.0330, 0.003, 0.016, 0.001, -0.014, 0.0075], [-0.108, -0.0300, -0.098, 0.0095, -0.0300, 0.003, 0.018, 0.002, -0.016, 0.0075], [-0.133, -0.0190, -0.121, 0.0205, -0.0180, 0.004, 0.024, 0.001, -0.02, 0.0065],
  ];
  const FLOOR = -0.058, SEAT = -0.036, N = LAST.length; // underside of the sole; where the cloth goes in behind the rubber
  const ring = (u) => { // one row between the rows of the table, on a closed smooth curve, with the outward directions below (n) and above (m)
    const i = Math.floor(u), t = u - i, q = [-1, 0, 1, 2].map((k) => LAST[(i + k + N) % N]), t2 = t * t, t3 = t2 * t, w = [-t3 + 2 * t2 - t, 3 * t3 - 5 * t2 + 2, -3 * t3 + 4 * t2 + t, t3 - t2].map((v) => v / 2), g = [-3 * t2 + 4 * t - 1, 9 * t2 - 10 * t, -9 * t2 + 8 * t + 1, 3 * t2 - 2 * t];
    const r = LAST[0].map((_, c) => q.reduce((s, k, j) => s + k[c] * w[j], 0)), dx = q.reduce((s, k, j) => s + k[0] * g[j], 0), dz = q.reduce((s, k, j) => s + k[1] * g[j], 0), l = hypot(dx, dz), nx = -dz / l, nz = dx / l;
    const ax = r[0] - r[2], az = r[1] - r[4], d = hypot(ax, az), k = smooth(0.012, 0.035, d); let mx = lerp(nx, ax / (d || 1), k), mz = lerp(nz, az / (d || 1), k); const ml = hypot(mx, mz);
    return { r, nx, nz, mx: mx / ml, mz: mz / ml };
  };
  const rise = (x) => 0.010 * clamp((x - 0.065) / 0.08) ** 2 + 0.004 * clamp((-0.108 - x) / 0.036) ** 2; // the toe and the heel curl up a little
  const cloth = ({ r, nx, nz, mx, mz }, t, o) => { // a point on the upper, t from the sole to the opening
    const a = (1 - t) ** 3, b = 3 * t * (1 - t) ** 2, c = 3 * t * t * (1 - t), d = t ** 3;
    o.x = a * r[0] + b * (r[0] + nx * r[5]) + c * (r[2] + mx * r[7]) + d * r[2]; o.z = a * r[1] + b * (r[1] + nz * r[5]) + c * (r[4] + mz * r[7]) + d * r[4];
    o.y = a * SEAT + b * (SEAT + r[6]) + c * (r[3] + r[8]) + d * r[3] + rise(o.x) * (1 - t * 0.6); return o;
  };
  // A flat band swept along a smooth line: laces. up is the direction its flat face looks.
  const band = (b, pts, w, h, up, segs, ao = 0.95) => {
    const c = new T.CatmullRomCurve3(pts.map((p) => new T.Vector3(...p)), false, 'centripetal'), p = new T.Vector3(), t = new T.Vector3(), s = new T.Vector3(), n = new T.Vector3(), len = c.getLength(); let was = -1;
    sheet(b, 6, segs, true, (i, j, o) => { if (j !== was) { was = j; c.getPoint(j / segs, p); c.getTangent(j / segs, t); s.crossVectors(up, t).normalize(); n.crossVectors(t, s); } const a = (i / 6 + 1 / 12) * TAU, x = cos(a) * w, y = sin(a) * h; o.x = p.x + s.x * x + n.x * y; o.y = p.y + s.y * x + n.y * y; o.z = p.z + s.z * x + n.z * y; o.e = [0, 0, 0, 0]; o.l = [(j / segs) * len, x, ao]; });
  };
  const ANKLE = { x: -0.083, y: 0.03 }; // the joint, in the shoe's own axes
  const makeShoe = () => {
    const U = 96, rings = []; for (let i = 0; i <= U; i++) rings.push(ring(((i % U) / U) * N));
    const top = bag(), sole = bag(), trim = bag(), sock = bag(), V = 20, o2 = {};
    let run = 0; const s = rings.map((q, i) => (i ? (run += hypot(q.r[0] - rings[i - 1].r[0], q.r[1] - rings[i - 1].r[1])) : 0));
    sheet(top, U, V + 5, true, (i, j, o) => {
      const q = rings[i], { r, mx, mz } = q, pad = r[9], t = min(1, j / V); cloth(q, t, o);
      const { x, y, z } = o, d = hypot(x - r[2], y - r[3], z - r[4]), collar = smooth(0.003, 0.006, pad);
      if (j > V) { const k = j - V, [a, c] = [[0.18, 0.4], [0.55, 0.62], [1, 0.3], [1.15, -0.9], [0.9, -3.6]][k - 1]; o.x -= mx * pad * a; o.z -= mz * pad * a; o.y += pad * c * (collar > 0.5 ? 1 : 0.6); } // over the padded edge and down inside
      else { const bend = bell(x + 0.2 * z - 0.055, 0.016) * smooth(-0.036, -0.02, y); o.up = collar * 0.0032 * bell(d - 0.012, 0.008) - 0.0012 * bend * sin((x + 0.2 * z) * 380); }
      const quarter = 0.014 + 0.046 * smooth(-0.034, 0.004, y) ** 1.3 - x, cap = x - (0.094 - 5.5 * z * z), heel = -0.088 - 0.3 * (y + 0.01) - x, eye = (pad < 0.004 ? 0.0155 : 0.0155 - (pad - 0.004) * 6) - d;
      o.e = j > V ? [0.02, -0.02, -0.02, -0.02] : [quarter, cap, heel, eye]; o.up += j > V ? 0 : 0.0011 * (smooth(-0.001, 0.001, max(quarter, cap)) + smooth(-0.001, 0.001, max(heel, eye)));
      o.l = [s[i], j > V ? -0.001 * (j - V) : d, (j > V + 2 ? 0.45 - 0.12 * (j - V - 3) : 1) * lerp(0.5, 1, smooth(-0.034, -0.024, y - rise(x)))];
    });
    // Sole: [how far outside the cloth, height] up the side wall, after three rings that close the underside
    const wall = [[-0.004, 0], [0.0012, 0.0008], [0.0034, 0.003], [0.0034, 0.0058], [0.0022, 0.0066], [0.0032, 0.0076], [0.0038, 0.0165], [0.0030, 0.0245], [0.0016, 0.0262], [-0.002, 0.0258]];
    sheet(sole, U, wall.length + 1, true, (i, j, o) => {
      const { r, nx, nz } = rings[i], k = j < 2 ? 0 : j - 2, toe = smooth(0.1, 0.128, r[0]) * (k > 4 && k < 8 ? 1 : 0), out = wall[k][0] + 0.0013 * toe; o.x = r[0] + nx * out; o.z = r[1] + nz * out;
      if (j < 2) { o.x = lerp(clamp(o.x, -0.11, 0.1), o.x, j * 0.55); o.z = lerp(-0.002, o.z, j * 0.55); } o.y = FLOOR + wall[k][1] + rise(o.x); o.e = [j < 2 ? 1 : k ? 0 : 1, toe, 0, 0]; o.l = [s[i], wall[k][1], k > 7 ? 0.7 : 1];
    });
    // Tongue: a padded strip under the laces that stands up against the shin
    const spine = new T.CatmullRomCurve3([[0.056, -0.0035], [0.034, 0.0075], [0.01, 0.018], [-0.014, 0.0275], [-0.034, 0.037], [-0.043, 0.051], [-0.047, 0.066]].map(([x, y]) => new T.Vector3(x, y, 0)), false, 'centripetal'), P = new T.Vector3(), Q = new T.Vector3();
    sheet(top, 18, 16, true, (i, j, o) => {
      const t = min(1, j / 15), a = (i / 18) * TAU, end = j > 14 ? (j - 14) * 0.5 : 0; spine.getPoint(t, P); spine.getTangent(t, Q); const w = lerp(0.012, 0.027, smooth(0, 0.75, t)) * (1 - 0.14 * end), h = lerp(0.0016, 0.0042, smooth(0.5, 0.9, t)) * (1 - end), z = cos(a) * w, lift = Math.sign(sin(a)) * abs(sin(a)) ** 0.6 * h - z * z * 10 + 0.0012;
      o.x = P.x + Q.y * lift; o.y = P.y - Q.x * lift; o.z = z; o.e = [-0.02, -0.02, -0.02, t < 0.7 ? -0.02 : w - abs(z) - 0.001]; o.l = [t * 0.13, 0.05, lerp(0.5, 1, smooth(0.45, 0.8, t))];
    });
    // Eyelets and laces
    const UP = new T.Vector3(0.34, 0.94, 0), eye = (i, k) => { const q = ring(k > 0 ? lerp(5.25, 9.05, i / 5) : lerp(18.75, 14.95, i / 5)), a = cloth(q, 0.84, {}); return [a.x, a.y + 0.0016, a.z]; }, E = [1, -1].map((k) => [0, 1, 2, 3, 4, 5].map((i) => eye(i, k)));
    for (const [side, row] of E.entries()) for (const p of row) { const tilt = new T.Vector3(0.2, 0.75, side ? -0.6 : 0.6).normalize(), A = new T.Vector3(1, 0, 0).addScaledVector(tilt, -tilt.x).normalize(), B = new T.Vector3().crossVectors(tilt, A); sheet(trim, 10, 4, true, (i, j, o) => { const a = (i / 10) * TAU, c = (j / 4) * TAU, r = 0.0031 + cos(c) * 0.0011, h = sin(c) * 0.0009; o.x = p[0] + (A.x * cos(a) + B.x * sin(a)) * r + tilt.x * h; o.y = p[1] + (A.y * cos(a) + B.y * sin(a)) * r + tilt.y * h; o.z = p[2] + (A.z * cos(a) + B.z * sin(a)) * r + tilt.z * h; o.e = [1, 0, 0, 0]; o.l = [0, 0, 1]; }); }
    const over = (a, b, h) => { const dz = b[2] - a[2]; return [[a[0], a[1] - 0.002, a[2]], [lerp(a[0], b[0], 0.12), lerp(a[1], b[1], 0.12) + 0.0022, a[2] + dz * 0.12], [lerp(a[0], b[0], 0.5) + 0.002, lerp(a[1], b[1], 0.5) + h, a[2] + dz * 0.5], [lerp(a[0], b[0], 0.88), lerp(a[1], b[1], 0.88) + 0.0022, a[2] + dz * 0.88], [b[0], b[1] - 0.002, b[2]]]; };
    band(trim, over(E[0][5], E[1][5], 0.0055), 0.0034, 0.0011, UP, 10); for (let i = 5; i > 0; i--) { band(trim, over(E[0][i], E[1][i - 1], 0.0068), 0.0034, 0.0011, UP, 10); band(trim, over(E[1][i], E[0][i - 1], 0.0049), 0.0034, 0.0011, UP, 10); }
    const K = [E[0][0][0] + 0.004, E[0][0][1] + 0.0095, 0], from = (x, y, z) => [K[0] + x, K[1] + y, K[2] + z]; band(trim, over(E[0][0], E[1][0], 0.0075), 0.0034, 0.0012, UP, 10);
    sheet(trim, 8, 6, true, (i, j, o) => { const a = (i / 8) * TAU, c = (j / 6) * Math.PI; o.x = K[0] + cos(a) * sin(c) * 0.0046; o.y = K[1] + sin(a) * sin(c) * 0.004; o.z = -cos(c) * 0.0068; o.e = [0, 0, 0, 0]; o.l = [o.z, a * 0.003, 0.9]; });
    for (const k of [1, -1]) { // the bow: a loop and a loose end to each side, hanging down over the eyelets
      band(trim, [from(0, 0.001, 0.003 * k), from(0.005, 0.0065, 0.016 * k), from(0.014, 0.001, 0.031 * k), from(0.021, -0.014, 0.040 * k), from(0.0245, -0.0195, 0.0385 * k), from(0.0235, -0.013, 0.032 * k), from(0.016, -0.0005, 0.02 * k), from(0.004, 0.001, 0.004 * k)], 0.0033, 0.001, UP, 18);
      band(trim, [from(0, 0, 0.002 * k), from(0.011, 0.0025, 0.01 * k), from(0.025, -0.006, 0.0195 * k), from(0.036, -0.017, 0.029 * k - 0.001), from(0.041, -0.027, 0.0355 * k)], 0.0032, 0.001, UP, 12);
    }
    // Sock and ankle, around the joint, so the rider can lean it with the shin
    sheet(sock, 20, 7, true, (i, j, o) => { const a = -(i / 20) * TAU, [y, r] = [[-0.03, 0.026], [-0.014, 0.034], [0.002, 0.0375], [0.018, 0.0365], [0.036, 0.0355], [0.055, 0.0365], [0.075, 0.0385], [0.092, 0.0405]][j], c = cos(a), d = sin(a), bump = 0.0035 * bell(y - (d > 0 ? 0.004 : 0.011), 0.012) * d ** 6; o.x = c * r * (c < 0 ? 1.08 : 1.02); o.z = d * (r * 0.95 + bump); o.y = y; o.e = [0, 0, 0, 0]; o.l = [a * r, y, smooth(-0.02, 0.03, y) * 0.6 + 0.4]; });
    return { top, sole, trim, sock };
  };
  const canvasStuff = stuff('canvas', '#c8bfaa', `
    vec4 a = tx(P.xz * 2.7 + P.y * 3.), b = tx(vec2(vL.x, vL.y) * 7.), n = tx(vec2(P.x + P.y * .6, P.y - P.z) * 1.3);
    vec2 thr = abs(P.z) > .03 || P.x < -.11 ? vec2(vL.x, P.y) : P.xz; float w = weave(thr, .0009), ht = P.y + .0345;
    float q = P.x + .2 * P.z + (a.g - .5) * .014, top = smoothstep(.002, .012, ht), cr = (exp(-sq((q - .044) / .003)) * .8 + exp(-sq((q - .058) / .0034)) + .75 * exp(-sq((q - .0715) / .0028))) * top * smoothstep(.0, .5, b.r + .35);
    float pads = step(-.0195, vE.x), lin = step(vL.y, -.0015);
    c *= (.76 + .3 * a.r + .1 * b.g) * (1. + .07 * w); h = (a.r * .6 + n.g) * .004 + b.r * .0007 + w * .00012 - cr * .0032;
    float e[4]; e[0] = vE.x; e[1] = vE.y; e[2] = vE.z; e[3] = vE.w; float s[4]; s[0] = P.y; s[1] = P.z; s[2] = P.y; s[3] = vL.x;
    for (int i = 0; i < 4; i++) { float on = smoothstep(-.0004, .0004, e[i]); h += on * .0011; c *= 1. - .5 * line(e[i] + .0004, .0006); c *= 1. + .035 * on; float t = stitch(e[i] - .0022, s[i]) + stitch(e[i] - .0046, s[i]) * step(float(i), 2.5); c = mix(c, vec3(.74, .69, .58), .6 * t); h += t * .00025; float by = smoothstep(.007, .0, abs(e[i] - .0024)); h += by * tx(vec2(s[i] * 15., float(i) * .3)).r * .0016; c *= 1. - .2 * smoothstep(-.005, .0, e[i]) * (1. - on); } // cloth puckers along a seam, and the lower piece lies in its shade
    float back = (.0085 - abs(P.z)) * step(P.x, -.118) - step(-.118, P.x); h += smoothstep(-.0004, .0004, back) * .0012; c *= 1. - .5 * line(back, .0005); c = mix(c, vec3(.74, .69, .58), .6 * stitch(back - .002, P.y)); // the strip up the heel
    c = mix(c, vec3(.74, .69, .58), .6 * stitch(vL.y - .0026, vL.x) * pads); c = mix(c, vec3(.2, .185, .16), lin * .55);                                               // the rolled edge and the lining
    float grime = smoothstep(.024, .0, ht - .016 * (b.r - .3)) * (.5 + .6 * a.g) + .6 * cr + .5 * smoothstep(.5, .72, tx(P.xz * vec2(7., 9.) + .11).g) * smoothstep(.02, .11, P.x) + .22 * smoothstep(.55, .8, a.g); c = mix(c, c * vec3(.5, .415, .31), clamp(grime, 0., .85));
    c = mix(c, vec3(.085, .08, .075), .5 * smoothstep(.66, .8, tx(P.xz * vec2(14., 8.) + .37).g) * smoothstep(.095, .125, P.x));                          // black scuffs where the toe drags
    ro = .95;`);
  const gumStuff = stuff('gum', '#99703f', `
    vec4 a = tx(P.xz * 2.1 + P.y), b = tx(vec2(vL.x, vL.y) * 8.); float y = vL.y, under = vE.x; c *= .8 + .32 * a.r + .1 * b.g; ro = .6 + .2 * a.g;
    float edge = smoothstep(.0056, .0046, y) * (1. - under), cut = edge * smoothstep(.2, .1, abs(fract(vL.x / .0074) - .5)) * seen(.003, vL.x); h -= cut * .0016; c *= 1. - .38 * cut; // notches of the tread, seen from the side
    c *= 1. - .6 * line(y - .0067, .0007) * (1. - under); float st = smoothstep(.0008, .0, abs(y - .0193) - .0009) * (1. - vE.y); c = mix(c, vec3(.075, .028, .018), st * .85); h -= st * .0003; // dark foxing stripe
    float rib = .5 + .5 * sin(y * 6.2832 / .0043), rk = vE.y * seen(.0025, y); h += rib * rk * .0009; c *= 1. - .22 * rk * (1. - rib);
    vec2 g = P.xz / .0105; g.x += .5 * mod(floor(g.y), 2.); vec2 k = abs(fract(g) - .5); float lug = smoothstep(.46, .36, max(k.x, k.y)); h += under * lug * .0018; c *= mix(1., mix(.55, .8, lug), under);
    c = mix(c, vec3(.1, .075, .05), clamp(.75 * smoothstep(.011, .0, y - .006 * b.r) * (.4 + .6 * a.g) + .35 * smoothstep(.56, .76, b.r * .5 + a.g * .5), 0., .8)); ro = mix(ro, .9, .5 * under);`);
  const trimStuff = stuff('lace', '#d9d1be', `
    if (vE.x > .5) { c = vec3(.34, .32, .29); me = .85; ro = .42; }
    else { float w = sin((vL.x + abs(vL.y) * .9) * 6.2832 / .0022) * seen(.0011, vL.x); c *= (.88 + .16 * tx(P.xz * 6.).r) * (1. + .12 * w); c = mix(c, c * vec3(.62, .54, .43), .5 * tx(P.zx * 3.).g); h = w * .0002; ro = .93; }`);
  const sockStuff = stuff('sock', '#34363b', `float r = .5 + .5 * sin(vL.x * 6.2832 / .0042), k = seen(.002, vL.x); vec4 a = tx(P.xy * 4. + P.z); c *= mix(.9, .68 + .5 * r, k) * (.8 + .4 * a.r); h = r * k * .0008 + sin(vL.y * 420. + a.g * 7.) * .0006; ro = .97;`);

  let gloveBag, shoeBag; // the work is done once; the left ones are mirrored copies
  const glove = (side) => { const g = new T.Group(); put(g, (gloveBag ||= makeGlove()), side, gloveStuff); g.userData.wrist = new T.Vector3(); g.rotation.order = 'YXZ'; return g; };
  const shoe = (side) => {
    const g = new T.Group(), s = (shoeBag ||= makeShoe()), leg = new T.Group(); put(g, s.top, side, canvasStuff); put(g, s.sole, side, gumStuff); put(g, s.trim, side, trimStuff); put(leg, s.sock, side, sockStuff);
    leg.position.set(ANKLE.x, ANKLE.y, 0); leg.rotation.z = -0.12; g.add(leg); g.userData.leg = leg; g.userData.ankle = new T.Vector3(); g.userData.side = side; g.rotation.order = 'ZYX'; return g;
  };

  // ---- Putting them on the bike -------------------------------------------------------------------------------
  const PEDAL = { x: -0.08, y: 0.34 }, turnTo = (a) => a - TAU * Math.round(a / TAU);
  const GRIP = { x: 0.27, y: 1.13 };
  const placeHand = (h, ha, el, side, loose) => { // userData.wrist: where the sleeve should end
    const x = ha.x - (loose ? 0 : 0.008), y = ha.y - (loose ? 0 : 0.003), a = Math.atan2(y - el.y, x - el.x);
    h.position.set(x, y, side * 0.285 * (loose ? 1.5 : 1)); h.rotation.set(-0.05 * side, -0.19 * side, a + 0.5); // in line with the swept bar
    h.children[0].morphTargetInfluences[0] = loose ? 0.8 : smooth(0.015, 0.09, hypot(x + 0.008 - GRIP.x, y + 0.003 - GRIP.y)); // fingers open once the hand has left the grip
    h.userData.wrist.set(x - cos(a) * 0.082, y - sin(a) * 0.082, h.position.z);
  };
  const placeFoot = (f, ft, kn, side, loose) => { // userData.ankle: where the trouser leg should end. Returns the angle of the sole, for the pedal
    const shin = turnTo(Math.atan2(ft.y - kn.y, ft.x - kn.x) + Math.PI / 2), off = loose ? 1 : smooth(0.24, 0.5, hypot(ft.x + 0.02 - PEDAL.x, ft.y - 0.06 - PEDAL.y));
    // On the pedal: level while pushing down in front, toes dropping as the foot comes up behind. Off it the foot hangs from the shin.
    const a = clamp(lerp(-0.13 + 0.13 * clamp((ft.x + 0.02 - PEDAL.x) / 0.165, -1, 1), shin - 0.5, off), shin - 0.8, shin + 0.6), c = cos(a), s = sin(a), on = 1 - off;
    f.position.set(ft.x + on * (0.02 - 0.02 * c - 0.067 * s), ft.y + on * (-0.06 - 0.02 * s + 0.067 * c), side * 0.151); f.rotation.set(0, -0.1 * side, a); // turned about the pedal's axle, so the sole stays on it; toes out a little
    f.userData.ankle.set(f.position.x + ANKLE.x * c - ANKLE.y * s, f.position.y + ANKLE.x * s + ANKLE.y * c, side * (0.151 - 0.008)); f.userData.leg.rotation.z = clamp(shin - a, -0.5, 0.5); return on * a;
  };

  root.RiderLimbs = { glove, shoe, placeHand, placeFoot };
})(globalThis);
