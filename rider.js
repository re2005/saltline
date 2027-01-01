// Saltline: the rider, and the small modelling kit the rider and the bike are built with.
// Rider.build() returns a group whose pose(J, loose) puts the body on a set of joints, in metres, y up, x forward.
(function (root) {
  'use strict';
  const T = root.THREE, World = root.World;
  if (!T || !World) return;
    const lerp = (a, b, t) => a + (b - a) * t;
  const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v));
  const V = (x, y, z = 0) => new T.Vector3(x, y, z), UP = V(0, 1, 0);

  // ---- Small modelling kit ------------------------------------------------------------------------------
  const merge = (parts) => { // [geometry, matrix?] pairs into one geometry, so a whole frame is one draw call
    const pos = [], nor = [], n3 = new T.Matrix3(), v = V(0, 0);
    for (const [g0, m] of parts) {
      const g = g0.index ? g0.toNonIndexed() : g0, p = g.attributes.position, n = g.attributes.normal;
      if (m) n3.getNormalMatrix(m);
      for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i); if (m) v.applyMatrix4(m); pos.push(v.x, v.y, v.z); v.fromBufferAttribute(n, i); if (m) v.applyMatrix3(n3).normalize(); nor.push(v.x, v.y, v.z); }
    }
    const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new T.Float32BufferAttribute(nor, 3)); return g;
  };
  const at = (x, y, z, rx = 0, ry = 0, rz = 0, sx = 1, sy = sx, sz = sx) => new T.Matrix4().compose(V(x, y, z), new T.Quaternion().setFromEuler(new T.Euler(rx, ry, rz)), V(sx, sy, sz));
  const pipe = (a, b, r, r2 = r) => { const d = b.clone().sub(a), l = d.length(); return [new T.CylinderGeometry(r2, r, l, 14), new T.Matrix4().compose(a.clone().addScaledVector(d, 0.5), new T.Quaternion().setFromUnitVectors(UP, d.normalize()), V(1, 1, 1))]; };
  const bent = (r, ...pts) => [new T.TubeGeometry(new T.CatmullRomCurve3(pts, false, 'catmullrom', 0.2), 30, r, 10)];
  const mesh = (parts, m, into) => { const o = new T.Mesh(merge(parts), m); o.castShadow = o.receiveShadow = true; into.add(o); return o; };

  // ---- Rider: clothed body (body.js), helmet (head.js), gloves and shoes (limbs.js) put on one set of joints -----
  const makeRider = () => {
    const { glove, shoe, placeHand, placeFoot } = root.RiderLimbs, G = new T.Group(), body = root.RiderBody.build(), head = root.RiderHead.build(), K = {};
    const hands = [1, -1].map(glove), feet = [1, -1].map(shoe); G.add(body.group, head, ...hands, ...feet); G.dress = body.dress; G.tilt = [0, 0]; // tilt: how far each foot tips its pedal
    G.pose = (J, loose) => { // J: joints with y up; loose: thrown, so arms and legs splay
      Object.assign(K, J);
      for (const [i, k, a] of [[0, 1, 'A'], [1, -1, 'B']]) {
        placeHand(hands[i], J['ha' + a], J['el' + a], k, loose); G.tilt[i] = placeFoot(feet[i], J['ft' + a], J['kn' + a], k, loose);
        const ank = feet[i].userData.ankle; K['ha' + a] = hands[i].position; K['ft' + a] = { x: ank.x + 0.02, y: ank.y - 0.03 }; // sleeves and trouser legs end where the glove and the shoe are
      }
      body.pose(K, loose);
      const hx = J.head.x - J.sh.x, hy = J.head.y - J.sh.y, near = 1 - 0.055 / Math.hypot(hx, hy); // the helmet sits low, just clear of the collar
      head.position.set(J.sh.x + hx * near, J.sh.y + hy * near, 0); head.rotation.z = Math.atan2(J.head.y - J.sh.y, J.head.x - J.sh.x) - Math.PI / 2 + 0.42 + (J.look || 0) * 0.55;
    };
    return G;
  };

  root.Rider = { build: makeRider, kit: { lerp, clamp, V, UP, merge, at, pipe, bent, mesh } };
})(globalThis);
