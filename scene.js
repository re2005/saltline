// Saltline: the realistic view. Rider, bike, camera, dust and spray, drawn into the coast from world.js.
// It takes the place of the illustrated view in draw.js, and hands back to it when WebGL is not there.
(function (root) {
  'use strict';
  const S = root.Sim, T = root.THREE, World = root.World, flat = root.Draw;
  if (!T || !World) return;
  const TAU = Math.PI * 2, { rig } = flat, { mat } = World;
  const { lerp, clamp, V, UP, merge, at, pipe, bent, mesh } = root.Rider.kit;
  const L = (p, z = 0) => V(p.x, -p.y, z); // the rig's points are y down

  // ---- Bike ---------------------------------------------------------------------------------------------
  const makeBike = () => {
    const G = new T.Group(), frame = new T.Group(), front = new T.Group(), crank = new T.Group(); G.add(frame, front); frame.add(crank);
    const paint = mat('plain', '#0c6f74', { rough: 0.35, metal: 0.25, coat: 1 }), chrome = new T.MeshStandardMaterial({ color: '#c9ced2', metalness: 1, roughness: 0.22 }), alloy = new T.MeshStandardMaterial({ color: '#8b9195', metalness: 0.9, roughness: 0.38 }), black = mat('plain', '#141516', { rough: 0.55 }), rubber = mat('rubber', '#1d1e1f'), gum = mat('cloth', '#8e3423');
    const R = L(rig.REAR), F = L(rig.FRONT), B = L(rig.BB), seat = V(-0.245, 0.655), headT = V(0.338, 0.86), headB = V(0.378, 0.69);
    mesh([pipe(B, V(0.366, 0.735), 0.021), pipe(V(-0.235, 0.635), V(0.348, 0.82), 0.018), pipe(B, V(-0.25, 0.68), 0.017), pipe(headB, headT, 0.025),
      ...[-1, 1].flatMap((s) => [[...bent(0.011, V(-0.15, 0.345, 0.035 * s), V(-0.3, 0.325, 0.058 * s), R.clone().setZ(0.066 * s))], [...bent(0.0095, V(-0.232, 0.62, 0.02 * s), V(-0.3, 0.54, 0.05 * s), R.clone().setZ(0.066 * s))], [new T.BoxGeometry(0.05, 0.05, 0.008), at(R.x + 0.005, R.y, 0.068 * s)]]),
      [new T.CylinderGeometry(0.03, 0.03, 0.082, 20), at(B.x, B.y, 0, Math.PI / 2)]], paint, frame);
    mesh([pipe(V(-0.248, 0.67), V(-0.264, 0.735), 0.013), [new T.CylinderGeometry(0.023, 0.023, 0.025, 16), at(seat.x - 0.004, 0.672, 0, 0, 0, 0.2)]], alloy, frame);
    const s = new T.SphereGeometry(1, 28, 16), sp = s.attributes.position; // saddle: wide at the back, a narrow nose
    for (let i = 0; i < sp.count; i++) { const x = sp.getX(i), y = sp.getY(i), z = sp.getZ(i), w = lerp(0.072, 0.02, clamp(x * 0.5 + 0.55) ** 0.8); sp.setXYZ(i, x * 0.13, Math.max(y, -0.45) * 0.026 + 0.012 * x * x, z * w); } s.computeVertexNormals();
    mesh([[s, at(-0.27, 0.757, 0, 0, 0, 0.13)]], black, frame);
    // Drivetrain on the rider's right, which faces the camera.
    const Z = 0.055, cog = [[new T.TorusGeometry(0.078, 0.006, 6, 44), at(0, 0, Z)], [new T.CylinderGeometry(0.03, 0.03, 0.01, 20), at(0, 0, Z, Math.PI / 2)]];
    for (let i = 0; i < 5; i++) { const a = (i / 5) * TAU; cog.push(pipe(V(0, 0, Z), V(Math.cos(a) * 0.076, Math.sin(a) * 0.076, Z), 0.0065)); } for (let i = 0; i < 36; i++) { const a = (i / 36) * TAU; cog.push([new T.BoxGeometry(0.008, 0.006, 0.004), at(Math.cos(a) * 0.086, Math.sin(a) * 0.086, Z, 0, 0, a)]); }
    mesh([...cog, pipe(V(0, 0, 0.075), V(0.165, 0, 0.088), 0.014, 0.01), pipe(V(0, 0, -0.075), V(-0.165, 0, -0.088), 0.014, 0.01), [new T.CylinderGeometry(0.011, 0.011, 0.17, 12), at(0, 0, 0, Math.PI / 2)]], alloy, crank); crank.position.copy(B);
    const pedals = [1, -1].map((k) => { const p = new T.Group(), q = []; for (const [w, d, x, z] of [[0.1, 0.012, 0, 0.045], [0.1, 0.012, 0, -0.045], [0.012, 0.1, 0.045, 0], [0.012, 0.1, -0.045, 0], [0.1, 0.014, 0, 0]]) q.push([new T.BoxGeometry(w, 0.018, d), at(x, 0, z)]); mesh(q, black, p); p.position.set(k * 0.165, 0, k * 0.145); crank.add(p); return p; });
    const a = Math.atan2(B.y - R.y, B.x - R.x), nx = -Math.sin(a), ny = Math.cos(a), run = [];
    for (const k of [1, -1]) { const u = V(R.x + nx * 0.03 * k, R.y + ny * 0.03 * k, Z), v = V(B.x + nx * 0.084 * k, B.y + ny * 0.084 * k, Z), n = 17; for (let i = 0; i < n; i++) run.push([new T.BoxGeometry(0.019, 0.008, i % 2 ? 0.009 : 0.006), at(lerp(u.x, v.x, (i + 0.5) / n), lerp(u.y, v.y, (i + 0.5) / n), Z, 0, 0, Math.atan2(v.y - u.y, v.x - u.x))]); }
    mesh([...run, [new T.CylinderGeometry(0.032, 0.032, 0.006, 20), at(R.x, R.y, Z, Math.PI / 2)]], alloy, frame);
    // Fork, stem, bars.
    const crown = V(0.392, 0.63), side = [-1, 1];
    mesh([pipe(headB, crown, 0.02), ...side.flatMap((k) => [pipe(V(0.392, 0.63, 0.02 * k), V(0.4, 0.61, 0.058 * k), 0.017), pipe(V(0.4, 0.615, 0.058 * k), F.clone().setZ(0.062 * k), 0.0165, 0.011)])], paint, front);
    const grip = L(rig.GRIP), low = V(0.372, 0.935), bars = [pipe(headT, V(0.33, 0.895), 0.022), [new T.BoxGeometry(0.085, 0.045, 0.05), at(0.352, 0.918, 0, 0, 0, 0.25)], [new T.CylinderGeometry(0.0115, 0.0115, 0.1, 12), at(low.x, low.y, 0, Math.PI / 2)]];
    for (const k of side) bars.push([...bent(0.0115, low.clone().setZ(0.03 * k), V(low.x - 0.004, low.y + 0.015, 0.085 * k), V(0.325, 1.06, 0.16 * k), V(grip.x + 0.01, grip.y - 0.012, 0.2 * k), V(grip.x - 0.02, grip.y, 0.33 * k))]);
    bars.push(pipe(V(0.325, 1.05, -0.155), V(0.325, 1.05, 0.155), 0.009)); mesh(bars, chrome, front);
    mesh(side.flatMap((k) => [pipe(V(grip.x + 0.004, grip.y - 0.006, 0.225 * k), V(grip.x - 0.02, grip.y, 0.345 * k), 0.0175), [new T.CylinderGeometry(0.027, 0.027, 0.006, 18), at(grip.x + 0.003, grip.y - 0.006, 0.222 * k, Math.PI / 2)]]), gum, front);
    const plate = new T.Shape([new T.Vector2(-0.085, 0.1), new T.Vector2(0.085, 0.1), new T.Vector2(0.1, 0.02), new T.Vector2(0.055, -0.1), new T.Vector2(-0.055, -0.1), new T.Vector2(-0.1, 0.02)]);
    mesh([[new T.ExtrudeGeometry(plate, { depth: 0.005, bevelSize: 0.004, bevelThickness: 0.002, bevelSegments: 2 }), at(0.4, 1.0, 0, 0, Math.PI / 2, 0)]], mat('plain', '#e9e3d2', { rough: 0.45 }), front);
    const wheel = (into, p) => {
      const W = new T.Group(); W.position.copy(p); into.add(W);
      const tread = []; for (let i = 0; i < 60; i++) { const q = (i / 60) * TAU; for (const k of [-1, 0, 1]) tread.push([new T.BoxGeometry(0.012, 0.016, 0.014), at(Math.cos(q + (k ? 0.05 : 0)) * (k ? 0.289 : 0.296), Math.sin(q + (k ? 0.05 : 0)) * (k ? 0.289 : 0.296), k * 0.017, k * 0.5, 0, q)]); }
      mesh([[new T.TorusGeometry(0.266, 0.027, 14, 64)], ...tread], rubber, W);
      const rim = new T.LatheGeometry([[0.222, -0.013], [0.243, -0.016], [0.25, -0.012], [0.25, 0.012], [0.243, 0.016], [0.222, 0.013], [0.222, -0.013]].map(([r, y]) => new T.Vector2(r, y)), 64);
      const spokes = []; for (let i = 0; i < 36; i++) { const q = (i / 36) * TAU, k = i % 2 ? 1 : -1, o = q + (i % 4 < 2 ? 0.75 : -0.75); spokes.push(pipe(V(Math.cos(o) * 0.022, Math.sin(o) * 0.022, 0.028 * k), V(Math.cos(q) * 0.225, Math.sin(q) * 0.225, 0.003 * k), 0.0011)); }
      mesh([[rim, at(0, 0, 0, Math.PI / 2)], [new T.CylinderGeometry(0.019, 0.019, 0.066, 16), at(0, 0, 0, Math.PI / 2)], ...[-1, 1].map((k) => [new T.CylinderGeometry(0.027, 0.027, 0.004, 20), at(0, 0, 0.03 * k, Math.PI / 2)])], alloy, W);
      mesh(spokes, chrome, W); mesh([-1, 1].map((k) => [new T.CylinderGeometry(0.009, 0.009, 0.028, 8), at(p.x, p.y, 0.078 * k, Math.PI / 2)]), chrome, into); return W;
    };
    const wheels = [wheel(frame, R), wheel(front, F)], head = L(rig.HEAD), axis = headT.clone().sub(headB).normalize(), spin = (g, a) => { g.quaternion.setFromAxisAngle(axis, a); g.position.copy(head).sub(head.clone().applyQuaternion(g.quaternion)); };
    G.pose = (roll, turn, whip, barsTurn, tilt) => { for (const w of wheels) w.rotation.z = -roll; crank.rotation.z = -turn; for (let i = 0; i < 2; i++) pedals[i].rotation.z = turn + tilt[i]; spin(frame, whip); spin(front, barsTurn); };
    return G;
  };

  // ---- Dust, spray and paper: soft points with a colour and a life ----------------------------------------
  const MAX = 700, bits = []; let cloud;
  const makeCloud = () => {
    const g = new T.BufferGeometry(); for (const [n, s] of [['position', 3], ['tint', 4], ['size', 1]]) g.setAttribute(n, new T.BufferAttribute(new Float32Array(MAX * s), s).setUsage(T.DynamicDrawUsage));
    cloud = new T.Points(g, new T.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: { uScale: { value: 1 } },
      vertexShader: 'attribute vec4 tint; attribute float size; varying vec4 vT; uniform float uScale; void main(){ vT = tint; vec4 p = modelViewMatrix * vec4(position, 1.); gl_Position = projectionMatrix * p; gl_PointSize = abs(size) * uScale / -p.z; vT.a *= size < 0. ? -1. : 1.; }',
      fragmentShader: 'varying vec4 vT; void main(){ float d = length(gl_PointCoord - .5) * 2.; float a = vT.a < 0. ? -vT.a : vT.a * exp(-d * d * 3.2) * (1. - d * d); if (a < .004) discard; gl_FragColor = vec4(vT.rgb, a);\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n}' }));
    cloud.frustumCulled = false; cloud.renderOrder = 5; return cloud;
  };
  const puff = (x, y, n, o) => { for (let i = 0; i < n && bits.length < MAX; i++) { const a = o.dir + (Math.random() - 0.5) * o.fan, s = o.speed * (0.3 + Math.random()); bits.push({ x: x + (Math.random() - 0.5) * (o.wide || 0.3), y, z: (Math.random() - 0.5) * (o.deep || 0.4), vx: Math.cos(a) * s + (o.vx || 0), vy: Math.sin(a) * s, vz: (Math.random() - 0.5) * s * 0.7, t: 0, life: o.life * (0.6 + Math.random() * 0.6), r: o.r * (0.5 + Math.random()), g: o.g, col: new T.Color(o.cols[(Math.random() * o.cols.length) | 0]), grow: o.grow || 0, a: o.a || 0.5, hard: o.hard, lit: o.lit ?? 1 }); } };
  const light = new T.Color();
  const stepBits = (dt) => {
    light.copy(World.U.u_sunCol.value).multiplyScalar(0.22 * World.U.uPower.value).add(World.now.fog);
    let n = 0; const { position, tint, size } = cloud.geometry.attributes;
    for (let i = bits.length; i--;) {
      const b = bits[i]; if ((b.t += dt) >= b.life) { bits[i] = bits[bits.length - 1]; bits.pop(); continue; }
      b.vy -= b.g * dt; const k = 1 - (b.grow ? 2.2 : 0.6) * dt; b.vx *= k; b.vz *= k; if (b.grow) b.vy *= k; b.x += b.vx * dt; b.y += b.vy * dt; b.z += b.vz * dt;
    }
    for (const b of bits) { const k = 1 - b.t / b.life; position.setXYZ(n, b.x, b.y, b.z); tint.setXYZW(n, b.col.r * light.r * b.lit, b.col.g * light.g * b.lit, b.col.b * light.b * b.lit, b.a * (b.grow ? k * k : Math.min(1, k * 3))); size.setX(n++, (b.r + b.grow * (1 - k)) * 2 * (b.hard ? -1 : 1)); }
    cloud.geometry.setDrawRange(0, n); for (const a of [position, tint, size]) a.needsUpdate = true;
  };
  const dust = () => (cam.x > World.PIER ? ['#8d7f70', '#a39686'] : cam.x > World.CANNERY ? ['#8f8378', '#a2968a'] : ['#a07a55', '#b8946c']);

  // ---- Camera, sun and one frame --------------------------------------------------------------------------
  let canvas, renderer, scene, camera, sun, me, worn = null, W = 1, H = 1, ready = false, use3d = false, time = 0, calm = false, quality = 1, slow = 0, seen = 0, warmed = 0, before = 0, stuck = false, shade;
  const cam = { x: 3, y: 37.4, off: 0, last: 3, fx: 0.68, fy: 0.73, zoom: 1.5, shake: 0 }, touch = root.matchMedia('(pointer: coarse)').matches;
  const resize = () => {
    if (!use3d) return flat.resize();
    const b = canvas.getBoundingClientRect(); W = Math.max(1, b.width); H = Math.max(1, b.height);
    // shortcut: at most 2560 px wide, raise it if 4K screens with fast GPUs matter
    renderer.setPixelRatio(Math.min(root.devicePixelRatio || 1, 2560 / W, touch ? 1.5 : 2) * quality); renderer.setSize(W, H, false);
  };
  const giveUp = (film) => { // a canvas that has tried 3D cannot draw flat, so swap in a fresh one
    const fresh = canvas.cloneNode(); canvas.replaceWith(fresh); use3d = false; flat.init(fresh, film);
  };
  const init = (el, film) => {
    canvas = el;
    try { renderer = new T.WebGLRenderer({ canvas: el, antialias: true, powerPreference: 'high-performance' }); } catch { return giveUp(film); }
    if (!renderer.capabilities.isWebGL2) return giveUp(film);
    use3d = true; renderer.toneMapping = T.ACESFilmicToneMapping; renderer.shadowMap.enabled = true; renderer.shadowMap.type = T.PCFSoftShadowMap;
    film.style.backgroundImage = 'radial-gradient(ellipse at 50% 46%, rgba(6,10,18,0) 55%, rgba(6,10,18,.42) 100%)';
    scene = new T.Scene(); camera = new T.PerspectiveCamera(38, 1, 0.5, 9000); resize();
    setTimeout(() => build().catch((e) => { console.error(e); giveUp(film); }), 30); // let the title show before the heavy part
  };
  const build = async () => {
    World.build(scene, renderer, !touch);
    sun = new T.DirectionalLight('#ffffff', 3); sun.castShadow = true; sun.shadow.mapSize.setScalar(touch ? 1024 : 2048); sun.shadow.bias = -0.0006; sun.shadow.normalBias = 0.035; Object.assign(sun.shadow.camera, { near: 1, far: 170 }); scene.add(sun, sun.target);
    const bike = makeBike(), rider = root.Rider.build(); me = { rig, bike, rider, shown, z: 0 }; if (worn !== null) dress(worn); scene.add(bike, rider, makeCloud());
    shade = new T.Mesh(new T.PlaneGeometry(2.4, 0.9).rotateX(-Math.PI / 2), new T.MeshBasicMaterial({ map: World.softDot(), color: '#000000', transparent: true, depthWrite: false })); scene.add(shade);
    // Draw everything once now, so no shader is compiled in the middle of a ride.
    World.update(scene, renderer, sun, camera, cam.x, 0); const was = []; scene.traverse((o) => { was.push([o, o.visible, o.frustumCulled]); o.visible = true; o.frustumCulled = false; });
    await renderer.compileAsync(scene, camera); // lets the title keep responding meanwhile
    renderer.render(scene, camera); for (const [o, v, f] of was) { o.visible = v; o.frustumCulled = f; } renderer.clear(); ready = true;
  };
  const right = V(0, 0), upL = V(0, 0), goal = V(0, 0);
  const aimSun = (x, y, reach) => {
    const d = World.U.uSun.value, c = sun.shadow.camera; right.crossVectors(UP, d).normalize(); upL.crossVectors(d, right);
    if (c.right !== reach) { c.left = -reach; c.right = reach; c.top = 15; c.bottom = -15; c.updateProjectionMatrix(); }
    const tx = (2 * reach) / sun.shadow.mapSize.x, ty = 30 / sun.shadow.mapSize.y; goal.set(x, y + 1, -2); // move in whole shadow pixels, so edges do not crawl
    const a = goal.dot(right), b = goal.dot(upL); goal.addScaledVector(right, Math.round(a / tx) * tx - a).addScaledVector(upL, Math.round(b / ty) * ty - b);
    sun.target.position.copy(goal); sun.position.copy(goal).addScaledVector(d, 80);
  };
  // Where the bike is drawn. Take-off and landing change its place or angle in one step of the physics; here the
  // difference is carried over and eased out, so the back wheel touches first and the front comes down after it.
  const standing = () => ({ x: 0, y: 0, ang: 0, atX: 1e9, atY: 0, air: false, takeoffs: 0, dx: 0, dy: 0, tip: 0 }), shown = standing();
  const place = (shown, r, p, dt) => {
    const at = { x: p.x, y: p.y, ang: p.ang }, put = () => (r.air ? S.stance(r, { ...at, ang: p.ang + shown.tip }) : S.stance(r, at, shown.tip));
    if (Math.abs(p.x - shown.atX) > 1.5) shown.dx = shown.dy = shown.tip = 0;
    else if (r.air !== shown.air || r.takeoffs !== shown.takeoffs) { // the count also catches a landing and a new take-off inside one frame
      shown.tip = 0; const a = shown.ang - put().ang; shown.tip = a - TAU * Math.round(a / TAU);
      const q = put(); shown.dx = clamp(shown.x + p.x - shown.atX - q.x, -0.5, 0.5); shown.dy = clamp(shown.y + p.y - shown.atY - q.y, r.air ? -0.5 : 0, 0.5);
    }
    const k = Math.exp(-9 * dt); shown.tip *= k; shown.dx *= k; shown.dy *= k;
    const q = put(); q.x += shown.dx; q.y += shown.dy; q.y += S.sunk(q);
    return Object.assign(shown, { x: q.x, y: q.y, ang: q.ang, atX: p.x, atY: p.y, air: r.air, takeoffs: r.takeoffs });
  };
  const M = new T.Matrix4(), M2 = new T.Matrix4();

  // Puts one rider and bike where their ride says: on the track, or tumbling off it. z: their lane, nearer the camera when higher.
  const seat = ({ rig, bike, rider, shown, z }, r, at0, dt, brake) => {
    const { doll } = rig, on = doll ? null : place(shown, r, at0, dt), J = {}, turn = (id) => (r.trick?.id === id ? rig.trickTurn(r) : 0); rig.pose.roll += (speedOf(r) * dt) / 0.3; rig.settle(r, on ? on.ang : 0, dt, brake);
    if (doll) {
      const { bike: b, pts, look } = doll, tx = pts.hip.x; look.roll += dt * 9; bike.pose(look.roll, look.crank, 0, 0.5 * Math.sin(b.a * 2), rider.tilt);
      M.makeTranslation(b.x, b.y + 0.3, z).multiply(M2.makeRotationZ(b.a)).multiply(M2.makeRotationX(0.35 * Math.sin(b.a * 1.3))).multiply(M2.makeTranslation(0, -0.3, 0)); M.decompose(bike.position, bike.quaternion, bike.scale);
      for (const n in pts) J[n] = { x: pts[n].x - tx, y: pts[n].y - at0.y }; rider.position.set(tx, at0.y, z + 0.25); rider.quaternion.identity(); rider.pose(J, true);
    } else {
      M.makeTranslation(on.x, on.y, z).multiply(M2.makeRotationZ(on.ang));
      for (const g of [bike, rider]) M.decompose(g.position, g.quaternion, g.scale);
      const b = rig.body(r, 0); for (const n in b) J[n] = { x: b[n].x, y: -b[n].y }; J.look = rig.pose.look; rider.pose(J, false); bike.pose(rig.pose.roll, r.crank, turn('whip'), turn('bars'), rider.tilt);
    }
  };
  const speedOf = (r) => (r.state === 'timeup' ? 0 : r.air ? Math.hypot(r.vx, r.vy) : r.v);

  // ---- The others: the same rider and bike in one plain colour, half see-through, in lanes behind yours ---
  const ghosts = [], LANES = [-0.7, -1.2, -1.7], FADE = 0.55;
  const hide = new T.MeshBasicMaterial({ colorWrite: false, transparent: true }); // drawn first, so that only the front of a ghost shows and not its insides
  const makeGhost = (slot) => {
    const g = { bike: makeBike(), rider: root.Rider.build(), rig: flat.makeRig(), shown: standing(), all: new T.Group(), shade: shade.clone() }, [body, head] = g.rider.children, coat = body.children.find((m) => m.isMesh).material;
    const see = (color) => new T.MeshStandardMaterial({ color, roughness: 0.7, transparent: true, opacity: FADE, depthWrite: false }), tint = see(root.Net.SEATS[slot].coat), dark = see('#56616a'), parts = [];
    for (const o of [g.bike, g.rider]) o.traverse((m) => m.isMesh && parts.push(m));
    for (const m of parts) {
      m.material = m.material === coat || m.parent === head ? tint : dark; m.castShadow = m.receiveShadow = false; m.renderOrder = 3;
      const first = m.clone(); first.material = hide; first.renderOrder = 2; first.morphTargetInfluences = m.morphTargetInfluences; m.parent.add(first);
    }
    g.shade.material = shade.material.clone(); g.all.add(g.bike, g.rider, g.shade); scene.add(g.all); return g;
  };
  const rivals = (list, dt) => {
    for (const g of ghosts) if (g) g.all.visible = false;
    list.forEach((q, i) => {
      const g = ghosts[q.slot] ||= makeGhost(q.slot), r = q.run; g.z = LANES[i]; g.all.visible = true; g.rig.follow(r); if (g.rig.doll) { g.rig.stepDoll(dt); g.shown.atX = 1e9; } seat(g, r, r, dt, false); ground(g.shade, r, g.rig.doll, g.z, 0.35);
      const hip = g.rig.doll?.pts.hip; goal.set(hip ? hip.x : r.x, hip ? hip.y + 0.9 : r.y + 2.1, g.z).project(camera); q.tag = { x: ((goal.x + 1) / 2) * W, y: ((1 - goal.y) / 2) * H };
    });
  };
  const ground = (shade, p, down, z, k) => { const gy = S.height(p.x); shade.visible = !down && !World.inWater(p.x); shade.position.set(p.x, gy + 0.03, z); shade.rotation.z = Math.atan(S.slope(p.x)); shade.material.opacity = k / (1 + 0.5 * Math.max(0, p.y - gy)); };

  const frame = (r, at0, dt, o) => {
    if (!use3d) return flat.frame(r, at0, dt, { ...o, on: place(shown, r, at0, dt) });
    if (!ready) return;
    time += dt; calm = o.calm; const ease = (v, to, rate) => v + (to - v) * (1 - Math.exp(-rate * dt));
    const down = (r.state === 'down' || r.state === 'timeup') && rig.doll, speed = speedOf(r);
    if (down) rig.stepDoll(dt); else rig.drop();

    // Camera: beside the track, a little above it, turned slightly the way the bike is going.
    const tx = down ? rig.doll.pts.hip.x : at0.x, portrait = H > W, high = at0.y - Math.max(S.height(at0.x), World.base(at0.x));
    if (Math.abs(tx - cam.last) > 1.5 + speed * dt) cam.off = cam.x - tx; cam.last = tx; cam.off *= Math.exp(-5 * dt); cam.x = tx + cam.off;
    cam.fx = ease(cam.fx, o.title ? (portrait ? 0.5 : clamp((1.05 * W + 440) / (2 * W), 0.6, 0.84)) : 0.3, 2.4); cam.fy = ease(cam.fy, portrait ? (o.title ? 0.84 : 0.6) : 0.73, 2.4); // on the title, clear of its card
    cam.zoom = ease(cam.zoom, o.title ? 1.75 : 1.16 - clamp(speed / 20) * 0.16 - clamp(high / 7) * 0.26, 3);
    const mid = World.level(cam.x + 3); cam.y = Math.abs(cam.y - at0.y) > 14 ? at0.y : ease(cam.y, lerp(mid, Math.max(mid - 2, at0.y), down ? 0.2 : 0.3), 5); cam.shake = Math.max(0, cam.shake - dt * 0.8);
    const fov = portrait ? 50 : 38, tan = Math.tan((fov * Math.PI) / 360), half = Math.max(5.75, (6.5 * H) / W) / cam.zoom, D = half / tan, wide = (half * W) / H, yaw = 0.1, pitch = 0.1;
    const cx = cam.x + (0.5 - cam.fx) * 2 * wide, cy = cam.y + (cam.fy - 0.5) * 2 * half, sx = Math.sin(time * 71) * cam.shake, sy = Math.cos(time * 93) * cam.shake;
    camera.fov = fov; camera.aspect = W / H; camera.updateProjectionMatrix(); camera.position.set(cx - Math.sin(yaw) * D + sx, cy + Math.sin(pitch) * D + sy, Math.cos(yaw) * D); camera.lookAt(cx + sx, cy + sy, 0);
    World.update(scene, renderer, sun, camera, cam.x, dt); aimSun(cx, cam.y, Math.ceil((wide + 7) / 4) * 4);

    camera.updateMatrixWorld(); rivals(o.rivals || [], dt); seat(me, r, at0, dt, o.brake); ground(shade, at0, down, 0, 0.65);
    if (!down && !r.air && speed > 6 && Math.random() < dt * speed * 2.2) puff(at0.x - 0.55, at0.y + 0.04, 1, { dir: 2.5, fan: 1, speed: 1.1, life: 0.9, r: 0.07, g: -0.3, cols: dust(), grow: 0.42, a: 0.16 });
    stepBits(dt); cloud.material.uniforms.uScale.value = (renderer.getPixelRatio() * H) / (2 * tan);
    // Hold the frame rate: when it stays under about 45 a second, draw fewer pixels. If that gains nothing, the screen itself is slow: go back.
    if (dt > 0 && !stuck && document.hasFocus() && ++warmed > 90) {
      slow += dt;
      if (++seen === 50) {
        const avg = slow / seen; slow = seen = 0;
        if (avg > 1 / 45 && quality > 0.5) { before ||= avg; quality *= 0.84; resize(); }
        else if (avg > 1 / 45) { stuck = true; if (avg > before * 0.9) { quality = 1; resize(); } }
      }
    }
    renderer.render(scene, camera);

  };

  const PAPER = ['#b3402b', '#c48a1c', '#0c6f74', '#e9e3d2', '#5d7f99'];
  const event = (e, r) => {
    if (e.type === 'respawn') shown.atX = 1e9; // a fresh start, not a landing to ease out of
    if (!use3d) return flat.event(e, r);
    if (!ready) return; const wet = World.inWater(e.x) || (e.x > S.waters[3].a && e.x < S.waters[3].b);
    if (e.type === 'land') { rig.pose.squash = clamp(0.35 + e.hard * 0.05); puff(e.x, e.y + 0.05, 8 + e.hard * 1.8, { dir: Math.PI / 2, fan: 2.9, speed: 1.3 + e.hard * 0.13, life: 1.1, r: 0.14, g: -0.2, cols: dust(), grow: 0.75, wide: 1.2, a: 0.24 }); if (!calm) cam.shake = e.hard * 0.008; }
    if (e.type === 'hop') rig.pose.squash = 0;
    if (e.type === 'bail') {
      rig.startDoll(r, e); if (!calm) cam.shake = 0.28;
      const wall = e.why === 'wall'; // short of the far bank: that is earth, not water yet
      if (wet && !wall) { puff(e.x, wet.level ?? 0, 130, { dir: Math.PI / 2, fan: 1, speed: 7.5, life: 1.2, r: 0.045, g: 15, cols: ['#dfeaf0', '#ffffff'], wide: 1.4, deep: 1.4, a: 0.8, lit: 1.1 }); puff(e.x, (wet.level ?? 0) + 0.2, 34, { dir: Math.PI / 2, fan: 1.5, speed: 4, life: 1.1, r: 0.3, g: 3, cols: ['#dfeaf0'], grow: 0.9, wide: 1.6, a: 0.3 }); }
      else { puff(e.x - (wall ? 0.5 : 0), e.y + 0.3, 36, { dir: wall ? 2.4 : 1.2, fan: 2.8, speed: 3, life: 1.3, r: 0.18, g: 0.4, cols: dust(), grow: 0.9, a: 0.32 }); if (e.why === 'crate') puff(e.x, e.y + 0.4, 40, { dir: 1.1, fan: 2.2, speed: 6, life: 1, r: 0.035, g: 14, cols: ['#a47c48', '#c79f68'], a: 1, hard: true }); }
    }
    if (e.type === 'respawn') { rig.drop(); puff(e.x, e.y + 0.3, 14, { dir: 1.5, fan: 6.2, speed: 1.4, life: 0.8, r: 0.16, g: 0, cols: dust(), grow: 0.6, a: 0.2 }); }
    if (e.type === 'finish') for (const k of [-2, 2]) puff(e.x + k, e.y + 4.6, 130, { dir: Math.PI / 2, fan: 2.6, speed: 7, life: 3.4, r: 0.035, g: 3.2, cols: PAPER, vx: 4, deep: 3, a: 1, hard: true });
  };
  const dress = (slot) => { worn = slot; flat.dress(slot); me?.rider.dress(root.Net.SEATS[slot].coat); }; // your own jacket, in the colour the others see you in
  const reset = () => { flat.reset(); bits.length = 0; cam.shake = cam.off = 0; cam.last = 3; if (use3d && cam.x > 60) { cam.x = 3; cam.y = S.height(3); } };

  root.Draw = { init, resize, frame, event, reset, dress, rig, get ready() { return ready || !use3d; } };
})(globalThis);
