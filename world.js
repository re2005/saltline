// Saltline: the 3D coast. Land, sea, sky, light and everything standing on it. All surfaces are computed, no image files.
// Axes: x along the course, y up, z toward the camera. The bike rides at z = 0 and the sea lies behind it.
(function (root) {
  'use strict';
  const S = root.Sim, T = root.THREE;
  if (!T) return;
  const TAU = Math.PI * 2, [CANNERY, PIER] = [S.zones[1].x, S.zones[2].x];
  const lerp = (a, b, t) => a + (b - a) * t;
  const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v));
  const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
  const hash = (n) => { const s = Math.sin(n * 127.1 + 311.7) * 43758.5453; return s - Math.floor(s); };
  const V = (x, y, z) => new T.Vector3(x, y, z);

  // ---- Noise: once on the CPU to shape the land, once as a texture to give surfaces their detail ----------
  const cell = (i, j) => hash(i * 1.37 + j * 57.31);
  const vnoise = (x, z) => {
    const i = Math.floor(x), j = Math.floor(z), u = x - i, v = z - j, a = u * u * (3 - 2 * u), b = v * v * (3 - 2 * v);
    return lerp(lerp(cell(i, j), cell(i + 1, j), a), lerp(cell(i, j + 1), cell(i + 1, j + 1), a), b);
  };
  const fbm = (x, z, n = 4) => { let s = 0, k = 0.5, t = 0; for (; n--; k *= 0.5, x = x * 2 + 17.3, z = z * 2 + 9.1) { s += k * vnoise(x, z); t += k; } return s / t; };

  const makeNoise = () => { // R and G: soft fractal noise, B: pebbles, A: fine grain. All of it tiles.
    const N = 512, out = new Uint8Array(N * N * 4), slope = new Uint8Array(N * N * 4);
    const layer = (periods, seed) => {
      const a = new Float32Array(N * N);
      periods.forEach((p, o) => {
        const g = new Float32Array(p * p).map((_, i) => hash(i * 1.7 + seed + o * 91)), k = 0.55 ** o;
        for (let y = 0; y < N; y++) {
          const fy = (y / N) * p, j = fy | 0, v = fy - j, sv = v * v * (3 - 2 * v), j0 = j * p, j1 = ((j + 1) % p) * p;
          for (let x = 0; x < N; x++) { const fx = (x / N) * p, i = fx | 0, u = fx - i, su = u * u * (3 - 2 * u), i1 = (i + 1) % p; a[y * N + x] += k * lerp(lerp(g[j0 + i], g[j0 + i1], su), lerp(g[j1 + i], g[j1 + i1], su), sv); }
        }
      });
      let lo = 1e9, hi = -1e9; for (const v of a) { if (v < lo) lo = v; if (v > hi) hi = v; }
      return a.map((v) => (v - lo) / (hi - lo));
    };
    const r = layer([4, 8, 16, 32, 64, 128], 3), g = layer([5, 10, 20, 40, 80, 160], 57), a = layer([64, 128, 256], 11), M = 22;
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      const fx = (x / N) * M, fy = (y / N) * M, ci = fx | 0, cj = fy | 0; let d = 9;
      for (let j = -1; j < 2; j++) for (let i = -1; i < 2; i++) { const qi = (ci + i + M) % M, qj = (cj + j + M) % M, h = qi * 31 + qj * 7.7; d = Math.min(d, Math.hypot(ci + i + hash(h) - fx, cj + j + hash(h + 5) - fy) / (0.5 + 0.7 * hash(h + 9))); }
      const k = (y * N + x) * 4, at = (u, v) => g[((v + N) % N) * N + ((u + N) % N)];
      out[k] = r[y * N + x] * 255; out[k + 1] = g[y * N + x] * 255; out[k + 2] = clamp(1 - d) * 255; out[k + 3] = a[y * N + x] * 255;
      slope[k] = clamp(0.5 + (at(x + 1, y) - at(x - 1, y)) * 4) * 255; slope[k + 1] = clamp(0.5 + (at(x, y + 1) - at(x, y - 1)) * 4) * 255; slope[k + 3] = 255;
    }
    return [out, slope].map((d) => { const t = new T.DataTexture(d, N, N); t.wrapS = t.wrapT = T.RepeatWrapping; t.magFilter = T.LinearFilter; t.minFilter = T.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = 8; t.needsUpdate = true; return t; });
  };

  // ---- Light: afternoon, golden hour, dusk ----------------------------------------------------------------
  const PHASES = [
    { zen: '#2a68ad', hor: '#d3e2ea', horB: '#b4cfe2', sunCol: '#fff0d8', cloudA: '#ffffff', cloudB: '#93a6b8', fog: '#b9cedb', deep: '#0b3a4d', sun: [0.5, 0.62, 0.6], power: 4.2, glow: 0.5, cover: 0.5, env: 0.95, expo: 0.86 },
    { zen: '#41699a', hor: '#fbd3a2', horB: '#c3b7b4', sunCol: '#ffc384', cloudA: '#ffe9cb', cloudB: '#8d818e', fog: '#c9b5a4', deep: '#12333f', sun: [0.66, 0.36, 0.5], power: 4.6, glow: 0.7, cover: 0.47, env: 1, expo: 1 },
    { zen: '#22355e', hor: '#f7a673', horB: '#7f7c98', sunCol: '#ff9a5c', cloudA: '#f7b492', cloudB: '#47486a', fog: '#77708a', deep: '#0a2033', sun: [0.34, 0.075, -0.93], power: 1.7, glow: 0.8, cover: 0.45, env: 1.1, expo: 1.2 },
  ];
  for (const p of PHASES) { for (const k of ['zen', 'hor', 'horB', 'sunCol', 'cloudA', 'cloudB', 'fog', 'deep']) p[k] = new T.Color(p[k]); p.sun = V(...p.sun).normalize(); }
  const U = { uTime: { value: 0 }, uNoise: { value: null }, uWave: { value: null }, uEye: { value: V(0, 0, 0) }, uSun: { value: V(0, 1, 0) }, uNight: { value: 0 }, uGlow: { value: 1 }, uCover: { value: 0.5 }, uDisc: { value: 1 }, uPower: { value: 4 } };
  for (const k of ['zen', 'hor', 'horB', 'sunCol', 'cloudA', 'cloudB', 'deep']) U['u_' + k] = { value: new T.Color() };
  const now = { fog: new T.Color(), env: 1, expo: 1, day: 0 };
  const dayAt = (x) => smooth(CANNERY - 110, CANNERY + 70, x) + smooth(PIER - 150, PIER + 60, x);
  const setDay = (d) => {
    const i = Math.min(1, d | 0), t = d - i, a = PHASES[i], b = PHASES[i + 1];
    for (const k of ['zen', 'hor', 'horB', 'sunCol', 'cloudA', 'cloudB', 'deep']) U['u_' + k].value.lerpColors(a[k], b[k], t);
    now.fog.lerpColors(a.fog, b.fog, t); U.uSun.value.lerpVectors(a.sun, b.sun, t).normalize();
    for (const [u, k] of [['uPower', 'power'], ['uGlow', 'glow'], ['uCover', 'cover']]) U[u].value = lerp(a[k], b[k], t);
    now.env = lerp(a.env, b.env, t); now.expo = lerp(a.expo, b.expo, t); now.day = d; U.uNight.value = clamp(d - 1);
  };

  const SKY = `
    uniform sampler2D uNoise, uWave; uniform float uTime, uNight, uGlow, uCover, uDisc, uPower; uniform vec3 uSun, uEye, u_zen, u_hor, u_horB, u_sunCol, u_cloudA, u_cloudB, u_deep;
    vec3 skyCol(vec3 d, bool clouds) {
      float y = max(d.y, 0.), m = max(dot(d, uSun), 0.);
      float az = max(dot(normalize(d.xz + 1e-4), normalize(uSun.xz)), 0.);
      vec3 c = mix(mix(u_horB, u_hor, .2 + .8 * az * az), u_zen, 1. - exp(-y * 6.5));
      c += u_sunCol * uGlow * (pow(m, 5.) * .10 + pow(m, 40.) * .28 + pow(m, 600.) * 1.2);
      c += u_sunCol * smoothstep(.99982, .99991, m) * 14. * uDisc;
      if (clouds && d.y > 0.) {
        vec2 p = d.xz / (y + .11) * .05 + vec2(uTime * .0011, 0.) + uEye.xz * .00002, s = normalize(uSun.xz) * .012;
        #define DENS(q) (texture2D(uNoise, q).r * .56 + texture2D(uNoise, (q) * 2.6 + .31).g * .28 + texture2D(uNoise, (q) * 7.3).r * .16)
        float a = DENS(p), b = DENS(p + s), cov = smoothstep(uCover, uCover + .17, a) * smoothstep(.0, .09, y), thick = smoothstep(uCover, uCover + .4, a);
        vec3 k = mix(u_cloudB, u_cloudA, clamp(.62 + (a - b) * 7. - thick * .42, 0., 1.)) + u_sunCol * pow(m, 9.) * uGlow * .5 * (1. - thick);
        c = mix(c, k, cov * .9);
        if (uNight > .01) { vec2 g = d.xy / (abs(d.z) + .3) * 70.; vec2 id = floor(g); float h = fract(sin(dot(id, vec2(12.9, 78.2))) * 43758.5); c += uNight * step(.985, h) * smoothstep(.16, .0, length(fract(g) - .5)) * (1. - cov) * smoothstep(.15, .5, y) * .9; }
      }
      return c;
    }`;
  const END = '\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n';
  const makeSky = () => {
    const m = new T.Mesh(new T.SphereGeometry(5200, 48, 24), new T.ShaderMaterial({
      uniforms: U, side: T.BackSide, depthWrite: false, depthTest: false,
      vertexShader: 'varying vec3 vD; void main(){ vD = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
      fragmentShader: SKY + 'varying vec3 vD; void main(){ gl_FragColor = vec4(skyCol(normalize(vD), true), 1.);' + END + '}',
    }));
    m.renderOrder = -10; m.frustumCulled = false; return m;
  };
  const makeWater = (calm) => new T.ShaderMaterial({
    uniforms: { ...U, uCalm: { value: calm } },
    vertexShader: 'varying vec3 vW; void main(){ vec4 w = modelMatrix * vec4(position, 1.); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }',
    fragmentShader: SKY + `varying vec3 vW; uniform float uCalm;
      vec2 wv(vec2 p) { return texture2D(uWave, p).xy - .5; }
      void main() {
        vec3 E = uEye - vW; float dist = length(E); vec3 V = E / dist; vec2 p = vW.xz; float t = uTime;
        vec2 s = wv(p * .013 + t * vec2(.0035, .0022)) * 1.1 + wv(p * vec2(.041, .05) - t * vec2(.006, .003)) * .9 + wv(p * vec2(.13, .16) + t * vec2(.011, .016)) * .8 + wv(p * vec2(.47, .5) - t * vec2(.03, .022)) * .6;
        float far = clamp(dist / 900., 0., 1.);
        vec3 N = normalize(vec3(-s.x * uCalm * (1. - far * .5), 1., -s.y * uCalm * (1. - far * .5)));
        float F = .02 + .98 * pow(1. - max(dot(N, V), 0.), 5.); F = min(F, .86);
        vec3 R = reflect(-V, N); R.y = abs(R.y) + .02; R = normalize(R);
        vec3 body = u_deep * (.55 + .9 * max(uSun.y, .0)) + u_deep * vec3(.4, 1.5, 1.3) * max(s.x + s.y + .25, 0.) * .8;
        vec3 c = mix(body, skyCol(R, false), F);
        float g = max(dot(R, uSun), 0.);
        c += u_sunCol * uPower * (pow(g, 420.) * 2.4 + pow(g, 60.) * .10) * (1. - far * .3);
        float foam = smoothstep(.56, .8, texture2D(uNoise, p * vec2(.035, .09) + t * .003).r) * smoothstep(.5, .86, texture2D(uNoise, p * vec2(.3, .8) - t * .012).g) * smoothstep(.3, 1., uCalm) * (1. - smoothstep(50., 420., dist));
        c = mix(c, (u_hor * .5 + u_sunCol * .35) * (.5 + .5 * max(uSun.y * 2., .25)), foam * .55);
        c = mix(c, skyCol(normalize(vec3(-V.x, .012, -V.z)), false), 1. - exp(-pow(dist * .00062, 1.4)));
        gl_FragColor = vec4(c, 1.);` + END + '}',
  });

  // ---- Surfaces. One physically lit material whose colour, roughness and relief come from a short recipe ----
  // In a recipe: P is the position on the object in metres, W in the world, al/cr along and across the long side,
  // hz horizontal on a wall, sd a random number per piece. It sets c (colour), ro (roughness), me (metal), h (relief).
  const RECIPES = {
    plain: '',
    wood: `vec4 a = tx(vec2(al * .2 + sd * 7., cr * 2.3 + sd * 3.)), b = tx(vec2(al * .8 + sd, cr * 8. + sd * 5.));
      float g = a.r * .55 + b.g * .45, k = smoothstep(.33, .24, a.g * .55 + b.r * .45);
      c *= (.45 + 1.0 * g) * (.74 + .5 * sd); c = mix(c, vec3(dot(c, vec3(.36))) * vec3(1.06, 1.02, .96), .25 + .4 * a.b); c *= 1. - .7 * k; ro = .78 + .15 * g; h = (g * .5 - k) * .007;`,
    pile: `vec4 a = tx(vec2(al * .2 + sd * 7., hz * 2. + sd * 3.)), b = tx(vec2(al * .7, hz * 7. + sd));
      float g = a.r * .5 + b.g * .5, wet = smoothstep(1.3, .5, W.y + a.g * .6); c *= (.4 + .9 * g); c = mix(c, c * vec3(.28, .33, .26), wet); ro = mix(.85, .3, wet); h = g * .012 + tx(P.xy * 3.).b * .01 * wet;`,
    ply: `vec4 a = tx(abs(nO.x) > .9 ? vec2(W.z * .35, W.y * 1.7) : vec2(W.x * .35, (W.z + W.y) * 1.7)), b = tx(W.xz * vec2(.5, .6) + W.y * .4); vec2 uv = vec2(W.x / 2.44, (W.z + 1.83) / 1.22), q = .5 - abs(fract(uv) - .5), fw = fwidth(uv) * .9 + vec2(.0012, .0024), sl = (1. - smoothstep(fw * .5, fw * 1.5, q)) * min(vec2(1.), vec2(.003, .006) / fw);
      float seam = sl.x + (abs(nO.y) > .5 ? sl.y : 0.); float scuff = smoothstep(.48, .72, b.g) * smoothstep(1.3, .1, abs(W.z));
      c *= .62 + .6 * a.r; c = mix(c, c * .55, b.r * .55); c = mix(c, vec3(.05, .045, .04), scuff * .42); c *= 1. - .75 * min(seam, 1.); ro = .62 + .25 * b.r; h = -seam * .006 + a.r * .001;`,
    brick: `vec2 u = vec2(hz / .235, P.y / .078); u.x += .5 * mod(floor(u.y), 2.); vec2 id = floor(u), f = fract(u); float r = fract(sin(dot(id, vec2(12.98, 78.23))) * 43758.5);
      vec4 a = tx(vec2(hz, P.y) * .09), b = tx(vec2(hz, P.y) * 1.3); float m = smoothstep(.0, .05, f.x) * smoothstep(1., .95, f.x) * smoothstep(.0, .13, f.y) * smoothstep(1., .87, f.y); float fine = smoothstep(.75, .25, max(fwidth(u.x), fwidth(u.y))); m = mix(.8, m, fine); r = mix(.5, r, fine);
      vec3 br = c * (.55 + .7 * r) * (.7 + .5 * b.r); br = mix(br, br * .35, smoothstep(.55, .8, a.g)); c = mix(vec3(.24, .215, .19) * (.6 + .6 * b.g), br, m); c = mix(c, vec3(.42, .39, .35), smoothstep(.66, .86, a.r) * .4); c *= .5 + .5 * smoothstep(-.5, 2.2, P.y + uHalf + a.r * 2.); ro = .9; h = (m * .009 + b.r * .004) * fine;`,
    tin: `float w = sin(hz * 41.); vec4 a = tx(vec2(hz * .16, P.y * .05 + W.z * .05 + sd)), b = tx(vec2(hz, P.y + W.z) * .7); float ru = smoothstep(.56, .74, a.r * .62 + b.g * .38);
      c *= .75 + .35 * b.r; c = mix(c, mix(vec3(.105, .05, .03), vec3(.215, .115, .065), b.r), ru * .85); ro = mix(.45, .92, ru); me = mix(.45, .05, ru); h = w * .014;`,
    steel: `vec4 a = tx(vec2(P.x + P.z, P.y) * .23 + sd), b = tx(vec2(P.x + P.z, P.y) * 1.4); float ru = smoothstep(.56, .7, a.r * .6 + b.g * .4); c *= .8 + .3 * b.r; c = mix(c, mix(vec3(.09, .042, .025), vec3(.2, .105, .06), b.g), ru); ro = mix(.42, .9, ru); me = mix(.35, .05, ru); h = ru * b.g * .003;`,
    plaster: `vec4 a = tx(vec2(hz, P.y) * .11), b = tx(vec2(hz, P.y) * .9), st = tx(vec2(hz * 1.1, P.y * .045)); c *= .84 + .2 * b.r; c = mix(c, c * vec3(.5, .47, .42), smoothstep(.5, .85, st.r) * .55); float ch = smoothstep(.73, .78, a.r * .6 + b.g * .4); c = mix(c, vec3(.27, .25, .22), ch); ro = .88; h = b.r * .004 - ch * .006;`,
    boards: `float q = fract(P.y / .17), id = floor(P.y / .17); vec4 a = tx(vec2(hz * .3 + id * .37, P.y * 2.)), b = tx(vec2(hz * 1.4, P.y * 3.)); c *= (.7 + .4 * a.r) * mix(.32, 1., smoothstep(.0, .12, q)); c = mix(c, vec3(.24, .2, .16), smoothstep(.64, .74, a.g * .6 + b.r * .4)); ro = .8; h = q * .012;`,
    slate: `vec2 u = vec2(P.x / .3, (P.y + P.z) / .2); u.x += .5 * mod(floor(u.y), 2.); float r = fract(sin(dot(floor(u), vec2(12.98, 78.23))) * 43758.5); vec2 f = fract(u); c *= (.55 + .8 * r) * smoothstep(.0, .09, f.y) * (.6 + .4 * smoothstep(.0, .06, f.x)); ro = .55 + .2 * r; h = f.y * .012;`,
    concrete: `vec4 a = tx((P.xy + P.zz) * .12 + sd), b = tx((P.xz + P.yy) * .8); c *= .65 + .45 * a.r + .2 * (b.a - .5); c = mix(c, c * .5, smoothstep(.55, .8, a.g)); ro = .9; h = b.a * .003;`,
    rock: `vec4 a = tx(W.xz * .16 + W.y * .21), b = tx(W.xy * .7 + W.z * .3); float g = a.r * .6 + b.g * .4; c *= .4 + 1.1 * g; c = mix(c, vec3(.13, .15, .05), smoothstep(.6, .8, a.g) * step(.3, nW.y) * .6); ro = .9; h = g * .06;`,
    bark: `vec4 a = tx(vec2(hz * 1.6 + sd, al * .5)), b = tx(vec2(hz * 5., al * 1.6)); float g = a.r * .6 + b.g * .4; c *= .3 + 1.2 * g; ro = .95; h = g * .03;`,
    cloth: `vec4 a = tx(P.xy * vec2(1.9, 1.3) + P.z + sd), b = tx(P.xy * 22.); c *= .78 + .3 * a.r + .12 * (b.a - .5); ro = .88; h = a.r * .03 + b.a * .0008;`,
    rubber: `c *= .8 + .4 * tx(P.xy * 2.).r; ro = .82; h = step(.5, fract(atan(P.y, P.x) * 13.)) * step(.5, fract(P.z * 50.)) * .004;`,
    ground: `vec4 a = tx(W.xz * .047), b = tx(W.xz * .31), f = tx(W.xz * 1.37), e = tx(W.xz * .9 + .4), v = tx(vec2((W.x + W.z) * .11, W.y * .33));
      float tr = smoothstep(2.35, 1.35, abs(W.z + (b.r - .5) * 1.5)), ur = smoothstep(${(CANNERY - 14).toFixed(1)}, ${(CANNERY + 6).toFixed(1)}, W.x + (a.g - .5) * 20.), st = smoothstep(.84, .64, nW.y + (b.g - .5) * .22);
      vec3 dirt = mix(vec3(.115, .066, .036), vec3(.27, .175, .105), b.r * .6 + f.g * .4); float pb = smoothstep(.5, .66, f.b) * smoothstep(.56, .74, b.g) * tr; dirt = mix(dirt, vec3(.25, .2, .155) * (.6 + f.r * .7), pb * .8); float rut = smoothstep(.16, .05, abs(abs(W.z + (a.r - .5) * .5) - .22)); dirt *= 1. - .28 * rut;
      vec3 gr = mix(vec3(.045, .066, .014), vec3(.19, .165, .06), smoothstep(.3, .75, a.r * .6 + b.g * .4)) * (.45 + .6 * f.r) * (.55 + .9 * e.a);
      vec3 yard = mix(vec3(.13, .12, .11), vec3(.24, .22, .2), b.r) * (.7 + .5 * f.a); yard = mix(yard, yard * .5, smoothstep(.6, .78, a.g)); float gv = smoothstep(.45, .7, e.b) * smoothstep(.35, .6, b.g) * smoothstep(.6, .2, fwidth(W.x) * .9 * 22.); yard = mix(yard * (.65 + .6 * e.a), vec3(.25, .235, .215) * (.5 + .8 * f.r), gv * .5);
      vec3 rk = mix(vec3(.10, .085, .075), vec3(.33, .28, .235), v.r * .65 + f.g * .35) * (.55 + .7 * b.r);
      c = mix(gr, yard, ur * .94); c = mix(c, mix(dirt, dirt * .7 + yard * .3, ur), tr); c = mix(c, rk, st); float wet = smoothstep(1.6, .2, W.y + b.r * .6); c *= 1. - .55 * wet; ro = mix(.95, .45, wet);
      h = (f.r * .012 + pb * .008 + gv * ur * .009 + e.a * .004 + b.g * .05) * (1. - st) * (1. - .5 * tr) + st * (v.r * .30 + f.g * .05) - rut * .012 * tr;`,
    mud: `vec4 a = tx(W.xz * .21), b = tx(W.xz * .9); float d = length(P.xz / uSpan) + (a.r - .5) * .75 + (b.g - .5) * .16, wa = smoothstep(.62, .54, d); op = smoothstep(.98, .74, d);
      c = mix(vec3(.075, .045, .026) * (.6 + .8 * b.r), vec3(.05, .034, .021), wa); ro = mix(.55, .07, wa); h = (1. - wa) * b.r * .02;`,
    needle: `float q = length(vPo) / max(1e-3, iS); c *= mix(.3, 1.3, clamp(q, 0., 1.)) * (.7 + .6 * sd); ro = .8;`,
    far: `vec4 a = tx(W.xz * .0021 + W.y * .001), b = tx(W.xy * .011); c = mix(vec3(.035, .05, .024), vec3(.12, .11, .085), smoothstep(.35, .75, a.r * .5 + b.g * .5 + (1. - nW.y) * .5)); ro = 1.; h = b.g * 3.;`,
  };
  const made = new Map();
  const mat = (kind, color = '#ffffff', o = {}) => {
    const key = kind + color + JSON.stringify(o);
    if (made.has(key)) return made.get(key);
    const m = new (o.coat ? T.MeshPhysicalMaterial : T.MeshStandardMaterial)({ color, roughness: o.rough ?? 0.8, metalness: o.metal ?? 0 });
    if (o.coat) { m.clearcoat = o.coat; m.clearcoatRoughness = 0.12; }
    if (o.emit) { m.emissive = new T.Color(o.emit); m.emissiveIntensity = o.glow ?? 1; }
    if (o.side) m.side = o.side;
    if (o.span) { m.transparent = true; m.depthWrite = false; }
    if (RECIPES[kind]) {
      m.customProgramCacheKey = () => kind + !!o.coat + !!o.rest;
      m.onBeforeCompile = (s) => {
        s.uniforms.uNoise = U.uNoise; s.uniforms.uRound = { value: o.round ?? 0 }; s.uniforms.uSpan = { value: new T.Vector2(...(o.span ?? [1, 1])) }; s.uniforms.uHalf = { value: o.half ?? 0 };
        s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\n${o.rest ? 'attribute vec3 rest;' : ''}\nvarying vec3 vPo, vNo, vWo; varying float vSd, vLo, iS;`)
          .replace('#include <begin_vertex>', `#include <begin_vertex>
            mat4 iM = mat4(1.);
            #ifdef USE_INSTANCING
              iM = instanceMatrix;
            #endif
            vec3 sc = vec3(length(iM[0].xyz), length(iM[1].xyz), length(iM[2].xyz)); vPo = ${o.rest ? 'rest' : 'position * sc'}; vNo = normal; vWo = (modelMatrix * iM * vec4(position, 1.)).xyz;
            iS = sc.x; vSd = fract(sin(dot(iM[3].xyz, vec3(12.98, 78.23, 37.7))) * 4375.85); vLo = sc.x >= sc.y && sc.x >= sc.z ? 0. : sc.y >= sc.z ? 1. : 2.;`);
        s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
            varying vec3 vPo, vNo, vWo; varying float vSd, vLo, iS; uniform sampler2D uNoise; uniform float uHalf, uRound; uniform vec2 uSpan;
            vec4 tx(vec2 p) { return texture2D(uNoise, p); }
            vec3 relief(vec3 N, vec3 p, float h) { vec3 dx = dFdx(p), dy = dFdy(p), r1 = cross(dy, N), r2 = cross(N, dx); float d = dot(dx, r1); return normalize(abs(d) * N - sign(d) * (dFdx(h) * r1 + dFdy(h) * r2)); }`)
          .replace('#include <color_fragment>', `#include <color_fragment>
            vec3 P = vPo, W = vWo, nO = normalize(vNo), nA = abs(nO), c = diffuseColor.rgb, nW = inverseTransformDirection(normalize(vNormal), viewMatrix); float sd = vSd, ro = roughness, me = metalness, h = 0., op = 1.;
            if (!gl_FrontFacing) nW = -nW;
            float al = vLo < .5 ? P.x : vLo < 1.5 ? P.y : P.z, cr = vLo < .5 ? (nA.y > nA.z ? P.z : P.y) : vLo < 1.5 ? (nA.x > nA.z ? P.z : P.x) : (nA.y > nA.x ? P.x : P.y), hz = uRound > 0. ? atan(P.x, P.z) * uRound : nA.x > nA.z ? P.z : P.x;
            { ${RECIPES[kind]} }
            diffuseColor.rgb = c; diffuseColor.a *= op;`)
          .replace('#include <normal_fragment_begin>', kind === 'needle' ? '#include <normal_fragment_begin>\nnormal = normalize(vNormal);' : '#include <normal_fragment_begin>')
          .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = ro;')
          .replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\nmetalnessFactor = me;')
          .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>\nnormal = relief(normal, -vViewPosition, h * (1. - smoothstep(${kind === 'far' ? '9000., 9999.' : '25., 110.'}, length(vViewPosition))));`);
      };
    }
    made.set(key, m); return m;
  };

  // ---- The shape of the land -----------------------------------------------------------------------------
  const built = S.decks.filter((d) => d.kind === 'ramp' || d.kind === 'dock').map((d) => ({ ...d, y: Math.min(S.height(d.a), S.height(d.b)) }));
  const base = (x) => { x = clamp(x, 0, S.END); const d = built.find((k) => x >= k.a && x <= k.b); return d ? d.y : S.height(x); };
  const inWater = (x) => S.waters.find((w) => x > w.a && x < w.b);
  const ragged = (x, z) => { const k = smooth(2.2, 4.2, Math.abs(z)); return S.waters.find((w) => x > w.a - k * 3.4 * fbm(z * 0.33 + w.a, 2.5, 3) ** 1.4 && x < w.b + k * 3.4 * fbm(z * 0.33 + w.b, 8.5, 3) ** 1.4); };
  const byWater = (x, pad) => S.waters.find((w) => x > w.a - pad && x < w.b + pad);
  const dry = (x) => { const w = inWater(x); return w ? w.level + 2.4 : base(x); };
  const calmLine = []; // the track's height with the bumps averaged out, one value per metre
  for (let x = 0; x <= S.END + 1; x++) { let s = 0; for (let k = -12; k <= 12; k += 2) s += dry(x + k); calmLine.push(s / 13); }
  const level = (x) => { const q = clamp(x, 0, S.END - 0.01), i = q | 0; return lerp(calmLine[i], calmLine[i + 1], q - i); };
  const landY = (x, z) => {
    if (x > PIER) return -6;
    const d = Math.abs(z), w = smooth(2.1, 6.5, d), ur = smooth(CANNERY - 40, CANNERY + 10, x), n = fbm(x * 0.035 + 5, z * 0.035), m = lerp(fbm(x * 0.23, z * 0.23, 3), fbm(x * 0.07 + 3, z * 0.07, 2), smooth(7, 14, d));
    let y = lerp(dry(x), level(x), w) + (m - 0.5) * (1.3 - 0.9 * ur) * w;
    if (z > 0) y -= w * (z - 2.1) * lerp(0.36, 0.26, ur) + w * (1 - ur) * (n - 0.5) * 1.5;
    else {
      y += smooth(7, 26, d) * ((n - 0.42) * 15 * (1 - ur) - (d - 7) * lerp(0.17, 0.02, ur));
      const knoll = Math.hypot((x - 24) / 15, (z + 27) / 12); y = lerp(y, level(24) + 1.2, smooth(1, 0.55, knoll));
      const shore = 62 + 20 * Math.sin(x * 0.014 + 1) + 22 * (n - 0.5) - 20 * ur;
      y = lerp(y, -6, smooth(shore, shore + 17, d + m * 5));
    }
    const near = byWater(x, 5); if (near && z > 0 && z < 12) y = Math.max(y, near.level + 0.35 + m * 0.3);
    const g = ragged(x, z);
    if (g && z < 10) { const floor = g.level - 1.5 - m * 0.6, back = smooth(-15 - 3 * m, -19, z), front = smooth(8, 9.4, z); y = lerp(floor, y, Math.max(back, front * 0)); if (front) y = lerp(y, g.level + 0.25 + m * 0.4, front); }
    return y;
  };
  const makeLand = () => {
    const xs = [], zs = [-104, -92, -84, -77, -71, -65, -59, -53, -47, -41, -36, -31, -27, -23, -20, -18, -16, -14, -11.5, -9.5, -8, -6.5, -5.3, -4.3, -3.5, -2.8, -2.2, -1.6, -1, -0.4, 0.2, 0.8, 1.4, 2, 2.6, 3.3, 4.2, 5.3, 6.6, 8, 8.7, 9.4, 11, 13.5, 17, 22, 30, 42];
    for (let x = -70; x <= PIER + 0.2; x += 0.5) xs.push(x);
    for (const w of S.waters) if (w.a < PIER) xs.push(w.a, w.a + 0.1, w.b - 0.1, w.b);
    xs.push(PIER, PIER + 0.1); xs.sort((a, b) => a - b);
    const pos = new Float32Array(xs.length * zs.length * 3), idx = []; let k = 0;
    for (const x of xs) for (const z of zs) { pos[k++] = x; pos[k++] = landY(x, z); pos[k++] = z; }
    for (let i = 0; i < xs.length - 1; i++) for (let j = 0; j < zs.length - 1; j++) { const a = i * zs.length + j, b = a + zs.length; idx.push(a, a + 1, b, b, a + 1, b + 1); }
    const g = new T.BufferGeometry(); g.setAttribute('position', new T.BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals();
    const m = new T.Mesh(g, mat('ground')); m.receiveShadow = true; return m;
  };
  const makeFar = () => { // the coast across the bay, with a dip where the sun goes down
    const g = new T.PlaneGeometry(9000, 2200, 260, 36); g.rotateX(-Math.PI / 2);
    const p = g.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i), z = p.getZ(i), r = 1 - Math.abs(fbm(x * 0.0017 + 40, z * 0.0021, 5) * 2 - 1), edge = smooth(1100, 500, z) * smooth(-1100, -400, z), dip = 1 - 0.93 * Math.exp(-(((x + 700) / 620) ** 2));
      p.setY(i, -40 + edge * dip * (46 + r * 190 * (0.25 + 0.9 * fbm(x * 0.0006, 3, 2))));
    }
    g.computeVertexNormals(); const m = new T.Mesh(g, mat('far')); m.position.set(1900, 0, -3000); return m;
  };

  // ---- Building blocks: many boxes, tubes and balls drawn in few calls, grouped by stretch of course -------
  const CHUNK = 60, chunks = new Map();
  const unit = { box: new T.BoxGeometry(1, 1, 1), tube: new T.CylinderGeometry(1, 1, 1, 14), ball: new T.SphereGeometry(1, 16, 12), rock: null };
  const bins = new Map(), M4 = new T.Matrix4(), Q = new T.Quaternion(), EU = new T.Euler();
  const put = (shape, m, p, s, q, tint) => {
    const c = Math.floor(p.x / CHUNK), key = `${c}|${shape}|${m.uuid}`;
    if (!bins.has(key)) bins.set(key, { c, shape, m, list: [] });
    bins.get(key).list.push({ m: new T.Matrix4().compose(p, q || new T.Quaternion(), s), tint });
  };
  const box = (m, x, y, z, w, h, d, ry = 0, rz = 0, tint) => put('box', m, V(x, y, z), V(w, h, d), new T.Quaternion().setFromEuler(new T.Euler(0, ry, rz)), tint);
  const pole = (m, x, y, z, r, h) => put('tube', m, V(x, y + h / 2, z), V(r, h, r));
  const UP = V(0, 1, 0), RIGHT = V(1, 0, 0);
  const rod = (m, a, b, r) => { const d = b.clone().sub(a), l = d.length(); put('tube', m, a.clone().addScaledVector(d, 0.5), V(r, l, r), new T.Quaternion().setFromUnitVectors(UP, d.normalize())); };
  const beam = (m, a, b, h, w = h) => { const d = b.clone().sub(a), l = d.length(); put('box', m, a.clone().addScaledVector(d, 0.5), V(l, h, w), new T.Quaternion().setFromUnitVectors(RIGHT, d.normalize())); };
  const chunk = (c) => { if (!chunks.has(c)) chunks.set(c, new T.Group()); return chunks.get(c); };
  const flush = (scene) => {
    for (const { c, shape, m, list } of bins.values()) {
      const im = new T.InstancedMesh(unit[shape], m, list.length);
      list.forEach((o, i) => { im.setMatrixAt(i, o.m); if (o.tint) im.setColorAt(i, o.tint); });
      im.castShadow = im.receiveShadow = true; im.computeBoundingSphere(); chunk(c).add(im);
    }
    bins.clear(); for (const g of chunks.values()) scene.add(g);
  };
  const solid = (g, m, x, y, z, shadow = true) => { const o = new T.Mesh(g, m); o.position.set(x, y, z); o.castShadow = o.receiveShadow = shadow; chunk(Math.floor(x / CHUNK)).add(o); return o; };
  const lathe = (pts, n = 32) => new T.LatheGeometry(pts.map(([r, y]) => new T.Vector2(r, y)), n);
  const C = (s) => new T.Color(s);
  const lit = []; // window and lamp materials that come on as the light goes
  const sign = (text, w, h, o) => { // painted lettering; drawn again once the display font has arrived
    const cv = document.createElement('canvas'); cv.width = 1024; cv.height = Math.round((1024 * h) / w);
    const t = new T.CanvasTexture(cv); t.colorSpace = T.SRGBColorSpace; t.anisotropy = 8;
    const paint = () => {
      const g = cv.getContext('2d'); g.clearRect(0, 0, 1024, cv.height); if (o.bg) { g.fillStyle = o.bg; g.fillRect(0, 0, 1024, cv.height); }
      g.fillStyle = o.ink; g.textAlign = 'center'; g.textBaseline = 'middle'; let s = cv.height * 0.72; do g.font = `${o.weight || ''} ${s}px ${o.font}`; while (g.measureText(text).width > 940 && (s *= 0.95)); g.fillText(text, 512, cv.height * 0.53);
      if (o.worn) { g.globalCompositeOperation = 'destination-out'; for (let i = 0; i < 2600; i++) { g.globalAlpha = 0.25 + 0.5 * hash(i); g.fillRect(hash(i * 1.3) * 1024, hash(i * 2.1) * cv.height, 1 + 7 * hash(i * 3) ** 3, 1 + 9 * hash(i * 4) ** 3); } g.globalAlpha = 1; g.globalCompositeOperation = 'source-over'; }
      t.needsUpdate = true;
    };
    paint(); document.fonts?.load(`${o.weight || ''} 60px ${o.font}`).then(paint, () => {});
    const m = new T.MeshStandardMaterial({ emissive: '#ffffff', emissiveMap: t, emissiveIntensity: 0, map: t, transparent: !o.bg, roughness: 0.85, polygonOffset: true, polygonOffsetFactor: -2, side: T.DoubleSide }); m.userData.top = o.bg ? 0.4 : 0; lit.push(m);
    return new T.Mesh(new T.PlaneGeometry(w, h), m);
  };
  const hang = (m, x, y, z) => { m.position.set(x, y, z); m.receiveShadow = true; chunk(Math.floor(x / CHUNK)).add(m); };

  const lamp = (color, top) => { const m = new T.MeshStandardMaterial({ color: '#20262b', roughness: 0.08, metalness: 0.1, emissive: color, emissiveIntensity: 0 }); m.userData.top = top; lit.push(m); return m; };
  const room = (() => { // what shows through a lit window: a lamp high up, light falling off to the walls, dark shapes on the floor
    const cv = document.createElement('canvas'); cv.width = cv.height = 128; const g = cv.getContext('2d'), r = g.createRadialGradient(78, 30, 2, 70, 48, 92);
    for (const [t, c] of [[0, '#ffffff'], [0.1, '#e9d2ae'], [0.35, '#94775a'], [0.7, '#3d2e24'], [1, '#140f0d']]) r.addColorStop(t, c); g.fillStyle = r; g.fillRect(0, 0, 128, 128);
    g.fillStyle = 'rgba(14,10,9,.82)'; for (const [x, y, w] of [[0, 92, 30], [26, 104, 34], [66, 84, 20], [84, 98, 44]]) g.fillRect(x, y, w, 128 - y); g.fillRect(74, 0, 2, 24); g.fillRect(0, 60, 22, 3);
    const t = new T.CanvasTexture(cv); t.colorSpace = T.SRGBColorSpace; return t;
  })();
  const glass = lamp('#ffb765', 2.6), dark = new T.MeshStandardMaterial({ color: '#1b2226', roughness: 0.07, metalness: 0.2 }), lantern = lamp('#ffdf9a', 7), bulbM = lamp('#ffc46b', 9); glass.emissiveMap = room;

  // ---- Plants and stones ---------------------------------------------------------------------------------
  const tuft = (n, spread, wide) => { // thin blades fanning out around +y, lit as part of the crown they sit on
    const g = new T.BufferGeometry(), pos = [], nor = [], d = V(0, 0, 0), side = V(0, 0, 0);
    for (let i = 0; i < n; i++) {
      const a = i * 2.4, t = spread * Math.sqrt((i + 0.5) / n), l = 0.7 + 0.3 * hash(i * 3); d.set(Math.sin(t) * Math.cos(a), Math.cos(t), Math.sin(t) * Math.sin(a)); side.set(hash(i) - 0.5, hash(i * 2) - 0.5, hash(i * 5) - 0.5).cross(d).normalize().multiplyScalar(wide);
      pos.push(-side.x, -side.y, -side.z, side.x, side.y, side.z, d.x * l, d.y * l, d.z * l); for (let k = 0; k < 3; k++) nor.push(d.x * 0.5, d.y * 0.5 + 0.8, d.z * 0.5);
    }
    g.setAttribute('position', new T.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new T.Float32BufferAttribute(nor, 3)); return g;
  };
  const facing = (n) => new T.Quaternion().setFromUnitVectors(V(0, 1, 0), n.normalize());
  const trunk = (pts, r0, r1) => { // a tapering bent stem
    const curve = new T.CatmullRomCurve3(pts), g = new T.TubeGeometry(curve, 14, 1, 9), p = g.attributes.position, n = g.attributes.normal;
    for (let i = 0; i < p.count; i++) { const t = Math.floor(i / 10) / 14, c = curve.getPoint(t), r = lerp(r0, r1, t); p.setXYZ(i, c.x + n.getX(i) * r, c.y + n.getY(i) * r, c.z + n.getZ(i) * r); }
    return g;
  };
  const plants = (rich) => {
    unit.tuft = tuft(22, 1.5, 0.035); unit.sprig = tuft(14, 1.7, 0.09); unit.dot = new T.IcosahedronGeometry(1, 0);
    const barkM = mat('bark', '#8d7560'), leafy = mat('needle', '#ffffff', { side: T.DoubleSide }), bloom = mat('plain', '#d9a21b', { rough: 0.7 }), greens = ['#6f8440', '#5d7436', '#80904a', '#4f6632'].map(C), scrub = ['#5c6b33', '#4c5c2b', '#6d7a3c'].map(C);
    const pine = (x, z, s) => {
      const y = landY(x, z) - 0.3, q = x * 3.1, lean = 1.1 + hash(q) * 1.3, top = V(lean * s, 6.4 * s, (hash(q + 1) - 0.5) * s);
      solid(trunk([V(0, 0, 0), V(0.1 * s, 2 * s, 0), V(lean * 0.45 * s, 4.2 * s, 0), top], 0.24 * s, 0.07 * s), barkM, x, y, z);
      for (let b = 0; b < 10; b++) { // flat plates of needles, swept by the wind, as shore pines grow
        const t = 0.52 + b * 0.052, a = b * 2.4 + q, r = (2.5 - b * 0.15) * s * (0.7 + 0.5 * hash(q + b)), o = V(lean * t * t * s * 1.1, 6.6 * s * t, 0), c = V(o.x + Math.cos(a) * r * 0.75 + 0.4 * s, o.y + 0.55 * s + b * 0.05 * s, Math.sin(a) * r * 0.75);
        solid(trunk([o, o.clone().lerp(c, 0.5).add(V(0, -0.12 * s, 0)), c], 0.07 * s, 0.025 * s), barkM, x, y, z);
        const n = rich ? 150 : 70;
        for (let k = 0; k < n; k++) { const h = (i) => hash(q * 7 + b * 31 + k * 5.3 + i), u = h(1) * TAU, m = Math.sqrt(h(2)), px = Math.cos(u) * m, pz = Math.sin(u) * m, py = (h(3) - 0.35) * (1 - m * m * 0.8), k1 = (0.3 + 0.16 * h(4)) * s * (rich ? 1 : 1.35); put('tuft', leafy, V(x + c.x + px * r * 0.95, y + c.y + py * 0.75 * s, z + c.z + pz * r * 0.95), V(k1, k1, k1), facing(V(px * 1.1 + h(5) - 0.5, 0.75 + py, pz * 1.1 + h(6) - 0.5)), greens[(h(7) * 4) | 0]); }
      }
    };
    for (let x = 47, i = 0; x < CANNERY - 20; i++) { pine(x, -11 - 17 * hash(i * 3.3), 0.85 + 0.5 * hash(i * 1.9)); x += 9 + 17 * hash(i * 7.1); }
    for (const [x, z] of [[-14, -20], [-6, -34], [40, -38]]) pine(x, z, 1.1);
    const bush = (x, z, s, gorse) => {
      const y = landY(x, z) - 0.1;
      for (let k = 0; k < (rich ? 170 : 80); k++) { const h = (i) => hash(x * 5 + k * 9.1 + i), a = h(1) * TAU, m = Math.sqrt(h(2)), up = Math.sqrt(1 - m * m) * (0.35 + 0.65 * h(3)), lump = 0.75 + 0.35 * fbm(Math.cos(a) * m * 2 + x, Math.sin(a) * m * 2 + 7, 2), p = V(Math.cos(a) * m, up * 0.95, Math.sin(a) * m * 0.85), k1 = (0.2 + 0.12 * h(4)) * s; put('sprig', leafy, V(x, y, z).addScaledVector(p, s * lump), V(k1, k1, k1), facing(V(p.x + h(5) - 0.5, p.y + 0.35, p.z + h(6) - 0.5)), scrub[(h(7) * 3) | 0]); if (gorse && h(8) > 0.62) { const e = 0.022 + 0.014 * h(9); put('dot', bloom, V(x, y, z).addScaledVector(p, s * (lump + 0.14)), V(e, e, e)); } }
    };
    for (let x = -18, i = 0; x < CANNERY - 12; i++) { const z = hash(i * 5.3) > 0.28 ? -5.2 - 14 * hash(i * 2.2) : 4.5 + 4 * hash(i); if (!inWater(x)) bush(x, z, 0.7 + 0.9 * hash(i * 4.4), hash(i * 6.1) > 0.45); x += 3.5 + 7 * hash(i * 8.7); }

    unit.rock = new T.IcosahedronGeometry(1, 4);
    const p = unit.rock.attributes.position; for (let i = 0; i < p.count; i++) { const v = V(p.getX(i), p.getY(i), p.getZ(i)), f = 0.62 + 0.55 * fbm(v.x * 1.5 + 9, v.y * 1.5 + v.z * 1.9, 4); p.setXYZ(i, v.x * f, v.y * f * 0.8, v.z * f); } unit.rock.computeVertexNormals();
    const stone = mat('rock', '#9a8f84');
    const rock = (x, y, z, s) => put('rock', stone, V(x, y, z), V(s * (0.8 + 0.5 * hash(x * 3)), s, s * (0.8 + 0.5 * hash(x * 5))), new T.Quaternion().setFromEuler(new T.Euler(hash(x) * 6, hash(x * 2) * 6, hash(z) * 6)));
    for (let x = -20, i = 0; x < PIER - 4; i++, x += 0.9 + 2.6 * hash(i * 1.1) + (x > CANNERY ? 9 : 0)) { const front = hash(i * 9.1) > 0.5, z = front ? 3 + 7 * hash(i * 2.3) : -3.4 - 16 * hash(i * 2.9) ** 1.5; if (!inWater(x)) rock(x, landY(x, z) - 0.05, z, 0.1 + 0.55 * hash(i * 3.7) ** 3 + (front ? 0.1 : 0)); }
    for (const w of S.waters) if (w.a < PIER) for (let i = 0; i < 150; i++) { const left = i % 2, z = -17 + 27 * hash(i * 1.7 + w.a), s = 0.3 + 0.95 * hash(i * 2.7) ** 2; let q = left ? w.a + 0.3 : w.b - 0.3; while (ragged(q + (left ? -0.2 : 0.2), z)) q += left ? -0.2 : 0.2; q += (left ? 1 : -1) * (0.1 + 0.5 * hash(i)); rock(q + (left ? -0.3 : 0.3) * s, w.level - 0.3 + (1.9 - s) * hash(i * 3.1) * (Math.abs(z) < 2.4 ? 0.55 : 1), z, s); }
    for (const w of S.waters) if (w.a < PIER) for (let i = 0; i < 14; i++) rock(lerp(w.a, w.b, hash(i * 1.3 + 2)), w.level + 0.05, 8.7 + hash(i * 2) * 0.9, 0.3 + 0.4 * hash(i * 5));
  };
  const grass = (scene, rich) => {
    const g = new T.BufferGeometry(), pos = [], nor = [], tip = [];
    for (let b = 0; b < 9; b++) {
      const a = b * 2.4 + hash(b), ox = (hash(b * 3) - 0.5) * 0.24, oz = (hash(b * 5) - 0.5) * 0.24, h = 0.55 + 0.6 * hash(b * 7), bend = 0.15 + 0.4 * hash(b * 9), w = 0.011 + 0.008 * hash(b), dx = Math.cos(a), dz = Math.sin(a);
      const at = (t, s) => [ox + dx * bend * t * t - dz * w * s * (1 - t * 0.85), h * t, oz + dz * bend * t * t + dx * w * s * (1 - t * 0.85), t];
      for (const q of [[0, -1, 0, 1, 0.5, 1], [0, -1, 0.5, 1, 0.5, -1], [0.5, -1, 0.5, 1, 1, 0]]) for (let i = 0; i < 6; i += 2) { const p = at(q[i], q[i + 1]); pos.push(p[0], p[1], p[2]); nor.push(dx * 0.35, 0.9, dz * 0.35 + 0.15); tip.push(p[3]); }
    }
    g.setAttribute('position', new T.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new T.Float32BufferAttribute(nor, 3)); g.setAttribute('tip', new T.Float32BufferAttribute(tip, 1));
    const m = new T.MeshStandardMaterial({ roughness: 0.75, side: T.DoubleSide });
    m.onBeforeCompile = (s) => {
      Object.assign(s.uniforms, { uTime: U.uTime, uSun: U.uSun, u_sunCol: U.u_sunCol, uPower: U.uPower });
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute float tip; varying float vTip; uniform float uTime;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvTip = tip; vec3 iw = instanceMatrix[3].xyz; float gust = sin(uTime * 1.7 + iw.x * .35 + iw.z * .2) * .5 + sin(uTime * 4.1 + iw.x * 1.9) * .2 + .45; transformed.x += tip * tip * gust * .2;');
      s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vTip; uniform vec3 uSun, u_sunCol; uniform float uPower;')
        .replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.rgb *= mix(.28, 1.25, vTip);')
        .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += diffuseColor.rgb * u_sunCol * uPower * vTip * .09;')
        .replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\nnormal = normalize(vNormal);');
    };
    const tints = ['#5f6b2c', '#77803a', '#98904a', '#b3a25c', '#4f5f27'].map(C), e = new T.Euler();
    for (let c = -1; c * CHUNK < PIER; c++) {
      const list = [], n = Math.round(CHUNK * (rich ? 190 : 70));
      for (let i = 0; i < n; i++) {
        const q = c * 1e5 + i, x = (c + hash(q * 1.13)) * CHUNK, side = hash(q * 1.71), z = side > 0.42 ? -1.75 - 11 * hash(q * 2.3) ** 1.6 : 1.7 + 6.5 * hash(q * 2.9) ** 1.3;
        if (x > PIER - 3 || ragged(x, z) || ragged(x - 0.4, z) || ragged(x + 0.4, z) || (x > CANNERY - 8 && hash(Math.floor(x / 3) + Math.floor(z * 1.5) * 7) < 0.86) || (Math.abs(z) < 2.3 && built.some((d) => x > d.a - 0.3 && x < d.b + 0.3))) continue;
        if (fbm(x * 0.3, z * 0.3, 2) < 0.3) continue;
        list.push([x, z, q]);
      }
      if (!list.length) continue;
      const im = new T.InstancedMesh(g, m, list.length);
      list.forEach(([x, z, q], i) => { const s = (0.34 + 0.5 * hash(q * 3.7)) * (0.55 + 0.45 * smooth(1.6, 3.4, Math.abs(z))); e.set(0, hash(q) * 6.3, 0); im.setMatrixAt(i, M4.compose(V(x, landY(x, z) - 0.02, z), Q.setFromEuler(e), V(s, s * (0.8 + 0.5 * hash(q * 5.1)), s))); im.setColorAt(i, tints[(hash(q * 7.7) * 5) | 0]); });
      im.receiveShadow = true; im.computeBoundingSphere(); chunk(c).add(im);
    }
  };

  // ---- Headland: lighthouse, keeper's cottage, fence ------------------------------------------------------
  const white = '#e9e4d8';
  const house = (x, z, w, d, h, ry, wall) => {
    const y = landY(x, z), q = new T.Quaternion().setFromEuler(new T.Euler(0, ry, 0)), at = (a, b, c) => V(a, b, c).applyQuaternion(q).add(V(x, y, z)), slab = (m, a, b, c, sx, sy, sz, rx = 0) => put('box', m, at(a, b, c), V(sx, sy, sz), q.clone().multiply(new T.Quaternion().setFromEuler(new T.Euler(rx, 0, 0))));
    const roof = mat('slate', '#5d6670'), frame = mat('wood', '#e8e2d4'), pitch = 0.72, run = d / 2 / Math.cos(pitch) + 0.28;
    slab(wall, 0, h / 2 - 1, 0, w, h + 2, d);
    const gable = new T.BufferGeometry(), rise = (d / 2) * Math.tan(pitch), gp = [];
    for (const s of [-1, 1]) gp.push((s * w) / 2, h, -d / 2, (s * w) / 2, h, d / 2, (s * w) / 2, h + rise, 0);
    gable.setAttribute('position', new T.Float32BufferAttribute(gp, 3)); gable.computeVertexNormals();
    const gm = solid(gable, mat('plaster', white, { side: T.DoubleSide }), x, y, z); gm.quaternion.copy(q);
    for (const s of [-1, 1]) slab(roof, 0, h + rise / 2 + 0.06, (s * d) / 4 + s * 0.05, w + 0.5, 0.12, run, s * pitch);
    slab(mat('brick', '#9c6a55'), w * 0.36, h + rise + 0.2, 0, 0.7, 1.7, 0.7);
    for (const k of [-0.3, 0.05, 0.34]) { slab(frame, w * k, h * 0.56, d / 2 + 0.02, 1.02, 1.22, 0.1); slab(hash(k + x) > 0.4 ? glass : dark, w * k, h * 0.56, d / 2 + 0.05, 0.84, 1.04, 0.09); slab(frame, w * k, h * 0.56, d / 2 + 0.07, 0.05, 1.04, 0.1); slab(frame, w * k, h * 0.56, d / 2 + 0.07, 0.84, 0.05, 0.1); }
    slab(mat('wood', '#2f6b70'), -w * 0.12, 1, d / 2 + 0.03, 0.95, 2.05, 0.1);
  };
  const headland = () => {
    const x = 24, z = -27, y = landY(x, z) - 0.3, wall = mat('plaster', white, { round: 1.8 }), iron = mat('steel', '#2a3033'), H = 15;
    const r = (t) => 2.15 - 0.85 * t ** 0.8, ring = (a, b, m) => { const p = []; for (let i = 0; i <= 10; i++) { const t = lerp(a, b, i / 10); p.push([r(t) + (m === wall ? 0 : 0.012), t * H]); } solid(lathe(p, 48), m, x, y, z); };
    ring(0, 1, wall); ring(0.34, 0.56, mat('plaster', '#1f6a72', { round: 1.8 })); ring(0.8, 0.98, mat('plaster', '#1f6a72', { round: 1.8 }));
    solid(lathe([[2.5, -1], [2.5, 0.5], [2.2, 0.7]], 40), mat('concrete', '#a8a196'), x, y, z);
    solid(lathe([[1.25, H - 0.5], [1.95, H], [1.95, H + 0.16], [0, H + 0.16]], 40), iron, x, y, z);
    solid(lathe([[0.95, H + 0.1], [0.95, H + 0.75]], 32), wall, x, y, z); solid(lathe([[0.86, H + 0.7], [0.86, H + 2.1]], 20), lantern, x, y, z, false);
    solid(lathe([[1.15, H + 2.05], [1.12, H + 2.2], [0.75, H + 2.75], [0.16, H + 3.05], [0.16, H + 3.3], [0, H + 3.4]], 32), mat('steel', '#9c3324'), x, y, z); pole(iron, x, y + H + 3.3, z, 0.025, 1.3);
    for (let i = 0; i < 20; i++) { const a = (i / 20) * TAU, c = Math.cos(a), s = Math.sin(a), b = ((i + 1) / 20) * TAU; pole(iron, x + c * 1.86, y + H + 0.1, z + s * 1.86, 0.022, 1.05); for (const k of [0.55, 1.12]) rod(iron, V(x + c * 1.86, y + H + k, z + s * 1.86), V(x + Math.cos(b) * 1.86, y + H + k, z + Math.sin(b) * 1.86), 0.016); if (i % 2) pole(iron, x + c * 0.88, y + H + 0.7, z + s * 0.88, 0.03, 1.42); }
    for (const [t, a] of [[0.12, 1.35], [0.4, 1.5], [0.68, 1.25]]) { const q = r(t); box(dark, x + Math.cos(a) * q, y + t * H + 0.6, z + Math.sin(a) * q, 0.5, 0.95, 0.24, Math.PI / 2 - a); }
    const flatWall = mat('plaster', white); house(x - 8.5, z + 1.5, 8, 5, 2.7, 0.12, flatWall);
    house(98, -30, 9, 5.4, 2.8, -0.25, flatWall); house(194, -20, 7, 5, 2.6, 0.2, flatWall); house(296, -20, 9, 5.2, 2.8, -0.1, flatWall);
    const post = mat('wood', '#9b8d78');
    for (let q = -16; q < CANNERY - 6; q += 3) { // split-rail fence between the riders and the cliff path
      if (inWater(q) || inWater(q + 1.5) || inWater(q + 3)) continue;
      const a = landY(q, -2.9), b = landY(q + 3, -2.9), tilt = (hash(q) - 0.5) * 0.1;
      box(post, q, a + 0.35, -2.9, 0.13, 1.5, 0.13, hash(q * 2), tilt); for (const k of [0.45, 0.88]) beam(post, V(q, a + k + tilt * 0.5, -2.9), V(q + 3, b + k - tilt * 0.3, -2.9), 0.09, 0.05);
    }
  };

  // ---- Cannery: brick sheds, stacks, tank, crane, containers, yard clutter --------------------------------
  const smoke = [];
  const cannery = () => {
    const red = mat('brick', '#99624c', { half: 4 }), old = mat('brick', '#a98a72', { half: 4 }), tin = mat('tin', '#8b9492'), sill = mat('concrete', '#a39b8f'), iron = mat('steel', '#39434a'), timber = mat('wood', '#8f765a');
    const shed = (x, z, bays, text, brick) => {
      const bw = 7, w = bays * bw, d = 13, h = 7, f = z + d / 2, y = Math.min(landY(x - w / 2, f), landY(x + w / 2, f)) - 0.2;
      box(brick, x, y + h / 2 - 0.5, z, w, h + 1, d); box(sill, x, y + h + 0.06, z, w + 0.3, 0.24, d + 0.3);
      for (let b = 0; b < bays; b++) {
        const bx = x - w / 2 + (b + 0.5) * bw, saw = new T.BufferGeometry(), A = [bx - bw / 2, y + h + 0.1], B = [bx - bw / 2, y + h + 2.9], D = [bx + bw / 2, y + h + 0.1], quad = [];
        for (const zz of [f, z - d / 2]) quad.push(A[0], A[1], zz, D[0], D[1], zz, B[0], B[1], zz);
        saw.setAttribute('position', new T.Float32BufferAttribute(quad.map((v, i) => (i % 3 === 0 ? v - bx : v)), 3)); saw.computeVertexNormals(); solid(saw, mat('tin', '#7f8886', { side: T.DoubleSide }), bx, 0, 0);
        beam(tin, V(B[0] - 0.15, B[1] + 0.05, z), V(D[0] + 0.1, D[1], z), 0.1, d + 0.5); box(dark, B[0] - 0.04, y + h + 1.5, z, 0.08, 2, d - 1.4); for (let k = 0; k <= 10; k++) box(iron, B[0] - 0.09, y + h + 1.5, z - (d - 1.4) * (k / 10 - 0.5), 0.05, 2.05, 0.06); for (const k of [-1, 0, 1]) box(iron, B[0] - 0.09, y + h + 1.5 + k, z, 0.05, 0.06, d - 1.4);
        for (let r = 0; r < 2; r++) for (const s of [-1, 1]) {
          const wx = bx + s * 1.65, wy = y + 2 + r * 2.9; if (text && r && Math.abs(bx - x) < bw * 1.3) continue;
          box(sill, wx, wy - 0.95, f + 0.05, 2.1, 0.16, 0.26); box(hash(wx * 3 + r) > 0.5 ? glass : dark, wx, wy, f - 0.06, 1.8, 1.75, 0.16);
          for (const k of [-0.9, -0.3, 0.3, 0.9]) box(iron, wx + k, wy, f + 0.04, 0.055, 1.78, 0.06); for (const k of [-0.88, -0.3, 0.3, 0.88]) box(iron, wx, wy + k, f + 0.04, 1.84, 0.055, 0.06);
        }
        rod(iron, V(bx + bw / 2 - 0.14, y - 0.5, f + 0.12), V(bx + bw / 2 - 0.14, y + h, f + 0.12), 0.07);
      }
      if (text) hang(sign(text, Math.min(w * 0.72, 15), 1.9, { ink: '#e9dcc0', font: '"Barlow Condensed", sans-serif', weight: 700, worn: true }), x, y + 5.1, f + 0.03);
      box(mat('tin', '#3f6a68'), x - w / 2 + 2.1, y + 1.5, f + 0.06, 2.7, 3.2, 0.1); return y;
    };
    const stack = (x, z, h) => { const y = landY(x, z) - 1; solid(lathe([[1.5, 0], [1.02, h * 0.93], [1.22, h * 0.95], [1.22, h * 0.99], [0.8, h]], 30), mat('brick', '#8f5a45', { round: 1.3 }), x, y, z); for (const t of [0.3, 0.55, 0.8]) solid(lathe([[lerp(1.5, 1.02, t / 0.93) + 0.03, h * t], [lerp(1.5, 1.02, t / 0.93) + 0.03, h * t + 0.14]], 30), iron, x, y, z); smoke.push(V(x, y + h, z)); };
    shed(421, -21, 4, 'SALTLINE PACKING', red); stack(443, -25, 21); shed(474, -23, 5, 'NET LOFT 4', old); stack(551, -29, 24); shed(590, -22, 5, 'ICE & TWINE', red); shed(651, -24, 4, 'TIDE HOUSE', old); stack(676, -27, 19); shed(703, -25, 3, null, red); for (const k of [-10.5, -3.5, 3.5, 10.5]) { shed(529 + k, -24, 1, null, red); shed(764 + k, -24, 1, null, old); }
    for (const [x, z] of [[505, -19], [738, -20]]) { // water tank on legs
      const y = landY(x, z); for (const [a, b] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { rod(iron, V(x + a * 2.2, y - 0.5, z + b * 2.2), V(x + a * 1.5, y + 9, z + b * 1.5), 0.13); for (const k of [0, 4.4]) { const q = (t) => lerp(2.2, 1.5, t / 9); rod(iron, V(x + a * q(k), y + k, z + b * q(k)), V(x - b * q(k + 4.4) * 1, y + k + 4.4, z + a * q(k + 4.4)), 0.045); } }
      solid(lathe([[0, 8.9], [2.3, 9], [2.36, 13], [2.5, 13.05], [0.2, 14.3], [0, 14.3]], 30), mat('tin', '#7c6f63'), x, y, z); for (const k of [9.6, 10.9, 12.2]) solid(lathe([[2.39, k], [2.39, k + 0.09]], 30), iron, x, y, z);
    }
    for (const x of [566, 626]) { // dockside crane
      const z = -15, y = landY(x, z), yel = mat('steel', '#b8862b'); for (const a of [-1.6, 1.6]) for (const b of [-1.6, 1.6]) beam(yel, V(x + a, y - 0.5, z + b), V(x + a * 0.55, y + 9, z + b * 0.55), 0.26); for (const k of [3, 6]) for (const b of [-1.3, 1.3]) { beam(yel, V(x - 1.4, y + k, z + b), V(x + 1.4, y + k, z + b), 0.15); beam(yel, V(x - 1.5, y + k - 3, z + b), V(x + 1.3, y + k, z + b), 0.09); }
      box(mat('steel', '#a8402c'), x, y + 10.3, z, 3, 2.3, 2.6); box(glass, x + 1.3, y + 10.7, z + 0.3, 0.6, 1.1, 1.8); const tip = V(x + 13, y + 17, z), foot = V(x + 1.2, y + 11, z);
      for (const b of [-0.5, 0.5]) { beam(yel, foot.clone().add(V(0, 0, b)), tip, 0.14); beam(yel, foot.clone().add(V(-0.4, 1.2, b)), tip, 0.11); } for (let t = 0.05; t < 0.95; t += 0.08) for (const b of [-0.5, 0.5]) { const q = b * (1 - t); rod(yel, foot.clone().lerp(tip, t).add(V(0, 0, q)), foot.clone().lerp(tip, t + 0.06).add(V(-0.4 * (1 - t), 1.2 * (1 - t), q)), 0.035); }
      rod(iron, tip, V(tip.x, tip.y - 9, z), 0.022); box(iron, tip.x, tip.y - 9.2, z, 0.35, 0.6, 0.25); rod(iron, V(x - 1, y + 13.6, z), tip, 0.025); beam(yel, V(x - 0.5, y + 11, z), V(x - 1, y + 13.6, z), 0.16);
    }
    const colours = ['#8e3b2c', '#2f5f73', '#3f6b4f', '#a87b2f', '#6f7578'];
    for (const [x, z, n, ry] of [[395, -9.5, 1, 0.04], [455, -11, 2, 0], [508, -11, 3, -0.05], [547, -10, 1, 0.3], [606, -11.5, 2, 0.02], [637, -10, 3, 0], [689, -11, 2, -0.04], [749, -11, 3, 0.03], [803, -10, 2, 0]]) for (let i = 0; i < n; i++) { const y = landY(x, z) + 1.1 + i * 2.55, m = mat('tin', colours[(hash(x + i * 3) * 5) | 0]), sx = i * (hash(x) - 0.5) * 0.7; box(m, x + sx, y, z, 6.1, 2.5, 2.44, ry); for (const a of [-3.02, 3.02]) for (const b of [-1.2, 1.2]) box(m, x + sx + a * Math.cos(ry) + b * Math.sin(ry), y, z + b * Math.cos(ry) - a * Math.sin(ry), 0.16, 2.56, 0.16, ry); }
    const drum = ['#2d6473', '#9b3f2b', '#a8842f'].map((k) => mat('steel', k)), pallet = mat('wood', '#a98d66');
    for (let x = CANNERY + 6, i = 0; x < PIER - 8; i++, x += 7 + 10 * hash(i * 3.9)) {
      const z = -4.6 - 2.4 * hash(i * 2.2), y = landY(x, z); if (inWater(x) || inWater(x + 2) || inWater(x - 2)) continue;
      if (i % 3 === 0) for (let k = 0; k < 3 + (i % 2); k++) { const m = drum[(hash(i + k) * 3) | 0], a = x + k * 0.68, b = z + (k % 2) * 0.5; pole(m, a, landY(a, b), b, 0.29, 0.88); for (const q of [0.28, 0.58, 0.86]) pole(m, a, landY(a, b) + q, b, 0.305, 0.03); }
      else if (i % 3 === 1) for (let k = 0, y = Math.min(landY(x - 0.6, z + 0.55), landY(x + 0.6, z + 0.55)); k < 4 + (i % 4); k++) { for (let p = 0; p < 6; p++) box(pallet, x - 0.5 + p * 0.2 + hash(k + i) * 0.1, y + 0.13 + k * 0.145, z, 0.13, 0.025, 1.1); for (const p of [-0.48, 0, 0.48]) box(pallet, x + hash(k + i) * 0.1, y + 0.07 + k * 0.145, z + p, 1.15, 0.09, 0.09); }
      else { const s = mat('tin', '#8c9698'); pole(iron, x, y, z, 0.07, 5.6); beam(iron, V(x, y + 5.5, z), V(x + 1, y + 5.7, z + 0.5), 0.07); box(s, x + 1.1, y + 5.62, z + 0.55, 0.6, 0.12, 0.3); box(bulbM, x + 1.1, y + 5.54, z + 0.55, 0.45, 0.05, 0.22); }
    }
    for (const x of [CANNERY - 9, PIER - 1.2]) for (let z = -12; z < 9; z += 1.6) if (Math.abs(z) > 2.6 && x > CANNERY) pole(iron, x, landY(x, z) - 0.1, z, 0.17, 0.65);
    box(mat('concrete', '#9b958a'), PIER - 0.45, -1.3, -3, 1.2, 7.3, 92);
  };

  // ---- Anything the bike rides on: ramps, the raised dock, the pier, the barge ---------------------------
  const strip = (a, b, z0, z1, drop, m, side) => { // a slab that follows the course height, with its sides taken down to `drop`
    const n = Math.max(2, Math.round((b - a) / 0.2)), pos = [], sides = [], tri = (l, p, q, r) => l.push(...p, ...q, ...r);
    for (let i = 0; i < n; i++) { const x = lerp(a, b - 0.06, i / n) - a, X = lerp(a, b - 0.06, (i + 1) / n) - a, y = S.height(a + x), Y = S.height(a + X); tri(pos, [x, y, z1], [X, Y, z1], [x, y, z0]); tri(pos, [X, Y, z1], [X, Y, z0], [x, y, z0]); for (const [z, f] of [[z1, 1], [z0, 0]]) { const p = [x, drop, z], q = [X, drop, z], r = [X, Y, z], s = [x, y, z]; if (f) { tri(sides, p, q, r); tri(sides, p, r, s); } else { tri(sides, q, p, r); tri(sides, r, p, s); } } }
    for (const [x, f] of [[0, 0], [b - 0.06 - a, 1]]) { const y = S.height(a + x); if (y - drop < 0.15) continue; const p = [x, drop, z1], q = [x, drop, z0], r = [x, y, z0], s = [x, y, z1]; if (f) { tri(sides, p, q, r); tri(sides, p, r, s); } else { tri(sides, q, p, r); tri(sides, r, p, s); } }
    for (const [list, mm] of [[pos, m], [sides, side]]) { const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(list, 3)); g.computeVertexNormals(); solid(g, mm, a, 0, 0); }
  };
  const structures = () => {
    const ply = mat('ply', '#c79f68'), side = mat('ply', '#a98352'), stud = mat('wood', '#c2a276'), steel = mat('plain', '#9aa1a5', { rough: 0.42, metal: 0.8 }), deckM = mat('wood', '#a78d6d'), under = mat('wood', '#6f5b47'), pile = mat('pile', '#7d6a55'), iron = mat('steel', '#3a4146');
    for (const d of built.filter((k) => k.kind === 'ramp')) {
      strip(d.a, d.b, -1.75, 1.75, d.y - 0.3, ply, side);
      for (const z of [-1.8, 1.8]) for (let x = Math.ceil(d.a / 1.22) * 1.22; x < d.b; x += 1.22) { const h = S.height(x) - d.y; if (h > 0.3) box(stud, x, d.y + h / 2 - 0.05, z, 0.09, h, 0.06); }
      for (let x = d.a + 0.4; x < d.b - 0.7; x += 0.6) for (const z of [-1.78, 1.78]) beam(steel, V(x, S.height(x) + 0.015, z), V(x + 0.62, S.height(Math.min(x + 0.62, d.b - 0.07)) + 0.015, z), 0.05, 0.07);
      if (S.height(d.b - 0.07) - d.y > 1.5) rod(steel, V(d.b - 0.08, S.height(d.b - 0.08) + 0.01, -1.8), V(d.b - 0.08, S.height(d.b - 0.08) + 0.01, 1.8), 0.045);
    }
    const planked = (a, b, z0, z1, f) => { for (let x = a + 0.11; x < b - 0.06; x += 0.225) { const y = f(x), s = Math.atan((f(Math.min(x + 0.1, b - 0.001)) - f(Math.min(x - 0.1, b - 0.201))) / 0.2), j = hash(x * 31); box(deckM, x, y - 0.035 - 0.008 * j, (z0 + z1) / 2 + (j - 0.5) * 0.08, 0.208, 0.07, z1 - z0, (j - 0.5) * 0.006, s); } };
    const dock = built.find((k) => k.kind === 'dock');
    planked(dock.a, dock.b, -4.2, 1.9, S.height);
    for (let x = dock.b - 0.3; x > dock.a + 1; x -= 2.5) for (const z of [-4, -1.2, 1.7]) { const h = S.height(x) - dock.y; if (h > 0.5) { box(under, x, dock.y + h / 2 - 0.15, z, 0.24, h, 0.24); if (x + 2.5 < dock.b) { beam(under, V(x, dock.y + 0.2, z), V(x + 2.5, dock.y + h - 0.3, z), 0.13, 0.07); beam(under, V(x, dock.y + h - 0.2, z), V(x + 2.5, S.height(x + 2.5) - 0.2, z), 0.22, 0.14); } } }
    for (let x = dock.a + 7; x < dock.b; x += 4) pole(iron, x, S.height(x), -4.05, 0.035, 1.1), rod(iron, V(x, S.height(x) + 1.05, -4.05), V(Math.min(x + 4, dock.b), S.height(x) + 1.05, -4.05), 0.028);

    const wet = (x) => x > S.waters[3].a || inWater(x);
    for (const [a, b] of [[PIER, S.waters[2].a], [S.waters[2].b, S.waters[3].a]]) planked(a, b, -4.4, 2.1, base);
    for (let x = PIER + 3; x < S.waters[3].a; x += 5) {
      if (wet(x)) continue; const y = base(x);
      for (const z of [-4, -1.1, 1.75]) { pole(pile, x, -5, z, 0.19, 5 + y - 0.1); if (!wet(x + 5) && !wet(x + 2.5)) { for (let s = 0; s < 5; s++) beam(under, V(x + s, base(x + s) - 0.25, z), V(x + s + 1, base(x + s + 1) - 0.25, z), 0.3, 0.16); if (z !== -1.1) beam(under, V(x, 0.4, z), V(x + 5, base(x + 5) - 0.5, z), 0.16, 0.07); } }
      beam(under, V(x, y - 0.5, -4.4), V(x, y - 0.5, 2.1), 0.26, 0.2); beam(under, V(x + 0.14, 0.2, -4), V(x + 0.14, y - 0.6, 1.75), 0.15, 0.06);
      for (const q of [x, x + 2.5]) { if (wet(q) || wet(q + 2.5)) continue; const u = base(q), v = base(q + 2.5); box(deckM, q, u + 0.5, -4.3, 0.11, 1.05, 0.11); for (const k of [0.55, 1.02]) beam(deckM, V(q, u + k, -4.3), V(q + 2.5, v + k, -4.3), 0.1, 0.05); }
    }
    // Barge: a riveted steel hull with a timber deck, tyres for fenders.
    const a = S.waters[3].b, e = S.END, y = S.height(e - 1), hull = mat('steel', '#1f5a63'), rust = mat('steel', '#7c3a28');
    const plate = new T.BufferGeometry(), z0 = -7, z1 = 2.6, hp = [], top = y - 0.02, sec = [[a, a + 1.6], [e, e - 2.2]], face = (p, q, r, s) => hp.push(...p, ...q, ...r, ...p, ...r, ...s);
    face([sec[0][1] - a, -1.5, z1], [sec[1][1] - a, -1.5, z1], [e - a, top, z1], [0, top, z1]); face([0, top, z0], [e - a, top, z0], [sec[1][1] - a, -1.5, z0], [sec[0][1] - a, -1.5, z0]); face([sec[0][1] - a, -1.5, z0], [sec[0][1] - a, -1.5, z1], [0, top, z1], [0, top, z0]); face([sec[1][1] - a, -1.5, z1], [sec[1][1] - a, -1.5, z0], [e - a, top, z0], [e - a, top, z1]);
    plate.setAttribute('position', new T.Float32BufferAttribute(hp, 3)); plate.computeVertexNormals(); solid(plate, hull, a, 0, 0);
    planked(a, e, z0 + 0.1, z1 - 0.05, () => y); beam(rust, V(a, y - 0.08, z1), V(e, y - 0.08, z1), 0.2, 0.14); beam(rust, V(a + 0.7, 0.55, z1 + 0.01), V(e - 0.9, 0.55, z1 + 0.01), 0.16, 0.08);
    const tyre = new T.TorusGeometry(0.4, 0.15, 12, 26), rub = mat('rubber', '#191a1b'); for (let x = a + 3; x < e - 2; x += 3.6) { solid(tyre, rub, x, 1.35, z1 + 0.13); rod(iron, V(x, 1.7, z1 + 0.12), V(x, y, z1 + 0.05), 0.02); }
    for (let x = a + 13; x < e; x += 3) { pole(iron, x, y, z0 + 0.2, 0.03, 1.1); if (x + 3 < e) for (const k of [0.6, 1.08]) rod(iron, V(x, y + k, z0 + 0.2), V(x + 3, y + k, z0 + 0.2), 0.022); }
    box(mat('boards', '#d9d2c2'), e - 5, y + 1.5, -5, 4.6, 3, 2.8); box(mat('tin', '#55605f'), e - 5, y + 3.08, -5, 5.1, 0.14, 3.3); for (const k of [-1.4, 0, 1.4]) box(glass, e - 5 + k, y + 1.8, -3.58, 0.9, 0.9, 0.06);

    // Start and finish: a board beside the track and a painted line across it.
    for (const [x, text] of [[18, 'Start'], [S.FINISH, 'Finish']]) {
      const g = base(x), zb = -2.6;
      const b = sign(text, 6.4, 1.7, { bg: '#b3402b', ink: '#fbf1dc', font: 'Shrikhand, Georgia, serif' }); hang(b, x, g + 3.5, zb - 0.35); for (const k of [-3.1, 3.1]) pole(iron, x + k, g - 0.3, zb - 0.42, 0.05, 4.8);
      for (let i = 0; i < 2; i++) for (let j = 0; j < 9; j++) box(mat('plain', (i + j) % 2 ? '#e8e4da' : '#1c1d1f', { rough: 0.9 }), x + i * 0.34, g + 0.004, -1.5 + j * 0.34, 0.34, 0.012, 0.34);
    }
  };
  const obstacles = () => {
    const crate = mat('wood', '#b48b55'), slat = mat('wood', '#caa26a'), bark = mat('bark', '#8a7159'), cut = mat('plain', '#b08d61'), net = mat('plain', '#1f3b36', { rough: 0.7 }), hoop = mat('plain', '#2f7a68', { rough: 0.5 }), rope = mat('cloth', '#b9a37c'), float = mat('plain', '#c8452d', { rough: 0.45 });
    const shade = new T.MeshBasicMaterial({ color: '#000000', map: softDot(0.85, 0.5), transparent: true, opacity: 0.7, depthWrite: false }); // the low dusk sun gives no contact shadow of its own
    for (const o of S.obstacles) {
      const x = o.x, y = S.height(x);
      if (o.h) solid(new T.PlaneGeometry(o.w + 1.4, 4.2).rotateX(-Math.PI / 2), shade, x, y + 0.02, 0, false);
      if (o.kind === 'mud') solid(new T.PlaneGeometry(o.w + 1.6, 3.9).rotateX(-Math.PI / 2), mat('mud', '#ffffff', { span: [o.w / 2 + 0.7, 1.9] }), x, y + 0.015, 0).castShadow = false;
      else if (o.kind === 'crate') for (const z of [-0.62, 0.62]) {
        box(crate, x, y + 0.3, z, 0.8, 0.56, 1.1); for (const s of [-1, 1]) for (const k of [0.07, 0.3, 0.53]) { box(slat, x, y + k, z + s * 0.57, 0.88, 0.15, 0.035); box(slat, x + s * 0.42, y + k, z, 0.035, 0.15, 1.16); } for (const a of [-0.41, 0.41]) for (const b of [-0.56, 0.56]) box(crate, x + a, y + 0.3, z + b, 0.09, 0.62, 0.09); for (const k of [-0.3, 0, 0.3]) box(slat, x + k, y + 0.6, z, 0.27, 0.03, 1.14);
      } else if (o.kind === 'log') { rod(bark, V(x, y + 0.17, -1.6), V(x + 0.05, y + 0.18, 1.55), 0.19); rod(cut, V(x + 0.05, y + 0.18, 1.545), V(x + 0.05, y + 0.18, 1.565), 0.175); rod(bark, V(x, y + 0.25, -0.4), V(x + 0.16, y + 0.5, -0.5), 0.045); }
      else for (const [px, py, pz] of [[-0.4, 0, 0.5], [0.4, 0, 0.5], [0, 0.4, 0.5], [-0.4, 0, -0.5], [0.4, 0, -0.5], [0, 0.4, -0.45]]) { // lobster pots
        const X = x + px, Y = y + py; for (const k of [-0.42, 0, 0.42]) { let last = null; for (let i = 0; i <= 8; i++) { const a = (i / 8) * Math.PI, q = V(X + Math.cos(a) * 0.36, Y + 0.05 + Math.sin(a) * 0.36, pz + k); if (last) rod(hoop, last, q, 0.024); last = q; } }
        for (let i = 0; i <= 8; i++) { const a = (i / 8) * Math.PI; rod(i % 2 ? net : hoop, V(X + Math.cos(a) * 0.36, Y + 0.05 + Math.sin(a) * 0.36, pz - 0.44), V(X + Math.cos(a) * 0.36, Y + 0.05 + Math.sin(a) * 0.36, pz + 0.44), i % 2 ? 0.011 : 0.022); } for (let i = 0; i < 9; i++) rod(net, V(X - 0.34, Y + 0.05, pz - 0.4 + i * 0.1), V(X + 0.02, Y + 0.4, pz - 0.4 + i * 0.1), 0.01), rod(net, V(X + 0.34, Y + 0.05, pz - 0.4 + i * 0.1), V(X - 0.02, Y + 0.4, pz - 0.4 + i * 0.1), 0.01); box(slat, X, Y + 0.04, pz, 0.78, 0.06, 0.94);
      }
      if (o.kind === 'pots') { put('ball', float, V(x + 0.72, y + 0.15, 0.75), V(0.15, 0.15, 0.15)); for (let i = 0; i < 3; i++) { const t = solid(new T.TorusGeometry(0.2 - i * 0.02, 0.022, 8, 24), rope, x - 0.75, y + 0.03 + i * 0.04, 0.9); t.rotation.x = Math.PI / 2; } }
    }
  };

  // ---- Harbour: boats, huts on stilts, strings of lights --------------------------------------------------
  const boats = [], lights = []; // lights: one real lamp position per span of the string
  const harbour = (scene) => {
    const boat = (x, z, s, color, ry) => {
      const G = new T.Group(), L = 5.2, n = 22, rings = 8, pos = [], idx = [], add = (g, m, X, Y, Z) => { const o = new T.Mesh(g, m); o.position.set(X, Y, Z); o.castShadow = o.receiveShadow = true; G.add(o); return o; };
      for (let i = 0; i <= n; i++) { const u = (i / n) * 2 - 1, b = 1.65 * (u > -0.2 ? 1 - (((u + 0.2) / 1.2) ** 2.4) : 1 - 0.16 * ((u + 0.2) / 0.8) ** 2), sh = 1.15 + 0.75 * Math.max(0, u) ** 2 + 0.18 * u * u; for (let j = 0; j <= rings; j++) { const t = (j / rings) * 2 - 1, w = Math.abs(t); pos.push(u * L + 0.5 * Math.max(0, u) * w ** 2, lerp(-0.75, sh, w ** 1.9), Math.sign(t) * b * w ** 0.55); } }
      for (let i = 0; i < n; i++) for (let j = 0; j < rings; j++) { const a = i * (rings + 1) + j, b = a + rings + 1; idx.push(a, b, a + 1, b, b + 1, a + 1); }
      const h = new T.BufferGeometry(); h.setAttribute('position', new T.Float32BufferAttribute(pos, 3)); h.setIndex(idx); h.computeVertexNormals(); add(h, mat('steel', color, { side: T.DoubleSide }), 0, 0, 0);
      add(new T.BoxGeometry(8.6, 0.08, 2.5), mat('wood', '#8b7355'), -0.6, 0.85, 0); const w = mat('plaster', '#d8d3c6'); add(new T.BoxGeometry(2.7, 1.9, 1.9), w, -1.3, 1.8, 0); add(new T.BoxGeometry(3.1, 0.12, 2.2), mat('steel', color), -1.3, 2.8, 0);
      for (const k of [-2, -1.25, -0.5]) for (const q of [-0.96, 0.96]) add(new T.BoxGeometry(0.55, 0.6, 0.04), glass, k, 2.15, q); add(new T.BoxGeometry(0.04, 0.6, 1.4), glass, 0.07, 2.15, 0);
      const iron = mat('steel', '#4b4f50'), tube = (a, b, r) => { const d = b.clone().sub(a), o = add(new T.CylinderGeometry(r, r, d.length(), 8), iron, 0, 0, 0); o.position.copy(a).addScaledVector(d, 0.5); o.quaternion.setFromUnitVectors(UP, d.normalize()); };
      tube(V(0.9, 0.8, 0), V(0.9, 7, 0), 0.07); tube(V(0.9, 2.1, 0), V(3.9, 4.6, 0), 0.045); tube(V(0.9, 6.9, 0), V(5.4, 2.1, 0), 0.012); tube(V(0.9, 6.9, 0), V(-5, 1.3, 0), 0.012); for (const q of [-1.4, 1.4]) tube(V(0.9, 6.4, 0), V(0.4, 1.2, q), 0.012); add(new T.SphereGeometry(0.11, 12, 8), lantern, 0.9, 7.1, 0);
      G.scale.setScalar(s); G.position.set(x, 0, z); G.rotation.y = ry; G.userData = { s: x }; scene.add(G); boats.push(G);
    };
    [[838, -15, 1, '#27606b', 0.15], [869, -25, 1.25, '#8f3a2a', -0.2], [905, -14, 0.9, '#c9a23a', 0.05], [955, -21, 1.15, '#2d4f74', 0.25], [996, -15, 1, '#8f3a2a', -0.1], [1034, -24, 1.3, '#dcd6c8', 0.1], [1082, -17, 1, '#27606b', 0.2], [1132, -19, 1.1, '#a5432e', -0.15], [1186, -14, 1, '#2d4f74', 0.3]].forEach((b) => boat(...b));
    const roof = mat('slate', '#4c5358'), leg = mat('pile', '#6f5d4b');
    [[852, -10, '#b9c4bd'], [888, -12, '#a6503b'], [978, -10.5, '#5f8a8c'], [1015, -11, '#cdb27b'], [1058, -10, '#a6503b']].forEach(([x, z, c]) => {
      const y = 2.5, q = mat('boards', c); for (const a of [-1.5, 1.5]) for (const b of [-1.4, 1.4]) pole(leg, x + a, -5, z + b, 0.15, 5 + y); box(mat('wood', '#8b7457'), x, y, z, 4.4, 0.16, 4.2); box(q, x, y + 1.35, z, 3.3, 2.6, 2.9);
      for (const s of [-1, 1]) put('box', roof, V(x, y + 3.25, z + s * 0.85), V(3.9, 0.1, 2.15), new T.Quaternion().setFromEuler(new T.Euler(s * 0.62, 0, 0))); const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute([-1.65, 0, -1.45, -1.65, 0, 1.45, -1.65, 1.15, 0, 1.65, 0, -1.45, 1.65, 0, 1.45, 1.65, 1.15, 0], 3)); g.computeVertexNormals(); solid(g, mat('boards', c, { side: T.DoubleSide }), x, y + 2.64, z);
      box(glass, x - 0.85, y + 1.55, z + 1.46, 0.85, 0.85, 0.06); box(mat('wood', '#3d4a4b'), x + 0.7, y + 1.05, z + 1.46, 0.85, 1.95, 0.06); box(mat('wood', '#e2dbcb'), x - 0.85, y + 1.08, z + 1.5, 1, 0.07, 0.12); beam(mat('wood', '#8b7457'), V(x, y + 0.02, z + 2), V(x, 2.38, -4.3), 0.08, 1.1);
    });
    const wire = [], post = mat('wood', '#6b5a48'), bulb = new T.SphereGeometry(0.055, 10, 8), spots = [];
    for (let x = PIER + 1; x < S.END - 4; x += 6) {
      const ok = (q) => q < S.END - 2 && !inWater(q), y = base(x), y1 = base(x + 6); if (!ok(x)) continue;
      pole(post, x, y - 0.3, -4.15, 0.07, 5.5); if (!ok(x + 6) || !ok(x + 3) || x + 6 > S.END - 4) continue;
      let last = null; for (let i = 0; i <= 18; i++) { const t = i / 18, p = V(x + 6 * t, lerp(y, y1, t) + 5.1 - 3 * t * (1 - t), -4.15); if (last) wire.push(last, p); last = p; if (i % 2) spots.push(V(p.x, p.y - 0.09, p.z)); } lights.push(V(x + 3, (y + y1) / 2 + 4, -3.2));
    }
    scene.add(new T.LineSegments(new T.BufferGeometry().setFromPoints(wire), new T.LineBasicMaterial({ color: '#15130f' })));
    const im = new T.InstancedMesh(bulb, bulbM, spots.length); spots.forEach((p, i) => im.setMatrixAt(i, M4.makeTranslation(p.x, p.y, p.z))); im.computeBoundingSphere(); scene.add(im);
    return spots;
  };

  // ---- Put it together ------------------------------------------------------------------------------------
  let fill, sky, far, sea, envs = [], lamps = [], halo, puffs;
  const softDot = (mid = 0.4, at = 0.3) => { const cv = document.createElement('canvas'); cv.width = cv.height = 64; const g = cv.getContext('2d'), r = g.createRadialGradient(32, 32, 0, 32, 32, 32); r.addColorStop(0, 'rgba(255,255,255,1)'); r.addColorStop(at, `rgba(255,255,255,${mid})`); r.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = r; g.fillRect(0, 0, 64, 64); return new T.CanvasTexture(cv); };
  const build = (scene, renderer, rich) => {
    [U.uNoise.value, U.uWave.value] = makeNoise();
    sky = makeSky(); scene.add(sky);
    const box0 = new T.Scene(); box0.add(makeSky()); // the sky, seen from every side, lights everything
    const under = new T.Mesh(new T.CircleGeometry(4000, 24), new T.MeshBasicMaterial()); under.rotation.x = -Math.PI / 2; under.position.y = -60; box0.add(under);
    const bake = () => {
      const pm = new T.PMREMGenerator(renderer); U.uDisc.value = 0;
      for (let i = 0; i <= 8; i++) { setDay(i / 4); under.material.color.copy(now.fog).multiplyScalar(0.28); envs[i] = pm.fromScene(box0, 0.015, 1, 6000).texture; }
      U.uDisc.value = 1;
    };
    bake(); renderer.domElement.addEventListener('webglcontextrestored', bake); // a lost context empties these, and three.js cannot refill them
    fill = new T.DirectionalLight('#ffffff', 0.5); scene.add(fill, fill.target);
    scene.fog = new T.FogExp2('#ffffff', 0.00052);
    scene.add(makeLand()); far = makeFar(); scene.add(far);
    sea = new T.Mesh(new T.PlaneGeometry(14000, 9000).rotateX(-Math.PI / 2), makeWater(1)); sea.position.set(600, 0, -4300); scene.add(sea);
    const pond = makeWater(0.55); for (const w of S.waters) if (w.a < PIER) { const m = new T.Mesh(new T.PlaneGeometry(w.b - w.a + 8, 28).rotateX(-Math.PI / 2), pond); m.position.set((w.a + w.b) / 2, w.level, -5); scene.add(m); }
    plants(rich); headland(); cannery(); structures(); obstacles(); const spots = harbour(scene); grass(scene, rich); flush(scene);
    halo = new T.Points(new T.BufferGeometry().setFromPoints(spots), new T.PointsMaterial({ map: softDot(), color: '#ffb35a', size: 1, transparent: true, depthWrite: false, blending: T.AdditiveBlending })); scene.add(halo);
    for (let i = 0; i < 4; i++) { const l = new T.PointLight('#ffb15c', 0, 15, 1.7); lamps.push(l); scene.add(l); }
    puffs = smoke.flatMap((p) => Array.from({ length: 11 }, (_, i) => { const s = new T.Sprite(new T.SpriteMaterial({ map: softDot(), transparent: true, depthWrite: false, opacity: 0 })); s.userData = { p, i }; scene.add(s); return s; }));
  };
  const update = (scene, renderer, sun, camera, x, dt) => {
    U.uTime.value += dt; setDay(dayAt(x)); const d = now.day, t = U.uTime.value;
    U.uEye.value.copy(camera.position); sky.position.copy(camera.position);
    scene.environment = envs[Math.round(d * 4)]; scene.fog.color.copy(now.fog); renderer.toneMappingExposure = now.expo * now.env;
    sun.color.copy(U.u_sunCol.value); sun.intensity = U.uPower.value;
    fill.target.position.set(x, camera.position.y - 4, 0); fill.position.set(x - 7, camera.position.y + 3, 16); fill.color.lerpColors(U.u_horB.value, U.u_zen.value, 0.25); fill.intensity = 0.5 + 1.5 * clamp(d - 1);
    const dusk = smooth(0.75, 1.7, d); for (const m of lit) m.emissiveIntensity = m.userData.top * (m === lantern ? 0.25 + 0.75 * dusk : dusk);
    halo.material.opacity = 0.55 * dusk;
    const k = Math.round((x - PIER - 4) / 6); lamps.forEach((l, i) => { const at = PIER + 4 + (k + i - 1) * 6, p = lights.find((q) => Math.abs(q.x - at) < 1); if (p) l.position.copy(p); l.intensity = p ? 26 * dusk * smooth(11, 6, Math.abs(at - x - 2)) : 0; });
    for (const [c, g] of chunks) g.visible = (c + 1) * CHUNK > camera.position.x - 75 && c * CHUNK < camera.position.x + 115;
    for (const b of boats) { b.visible = Math.abs(b.position.x - x) < 120; b.position.y = -0.05 + 0.12 * Math.sin(t * 0.9 + b.userData.s); b.rotation.x = 0.03 * Math.sin(t * 0.8 + b.userData.s * 2); b.rotation.z = 0.015 * Math.sin(t * 0.7 + b.userData.s); }
    for (const s of puffs) { const { p, i } = s.userData; s.visible = Math.abs(p.x - x) < 130; const q = (t * 0.07 + i / 11) % 1; s.position.set(p.x + q * q * 15, p.y + 0.4 + q * 9, p.z); s.scale.setScalar(1.6 + q * 7); s.material.opacity = 0.3 * (1 - q) * smooth(0, 0.1, q); s.material.color.copy(now.fog).lerp(U.u_cloudA.value, 0.5); }
  };

  root.World = { build, update, mat, landY, base, inWater, level, U, now, softDot, built, PIER, CANNERY, unit };
})(globalThis);
