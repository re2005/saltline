// Saltline, event 1: course, physics and scoring. No drawing in here. Units are metres, seconds, radians; y points up.
(function (root) {
  'use strict';
  const STEP = 1 / 120, DX = 0.1, G = 16, TAU = Math.PI * 2, HEAD = 1.6;
  const LIMIT = 100, CLEAN_BONUS = 2500, TIME_BONUS = 100;

  const TRICKS = {
    bars: { name: 'Barspin', dur: 0.45, pts: 300 },
    whip: { name: 'Tailwhip', dur: 0.7, pts: 600 },
    super: { name: 'Superman', dur: 0.95, pts: 1000 },
  };
  const FLIP = { back: { name: 'Backflip', pts: 1200 }, front: { name: 'Frontflip', pts: 1500 } };
  const RANKS = [
    { name: 'Driftwood', at: 0 }, { name: 'Deckhand', at: 5000 }, { name: 'First mate', at: 8000 },
    { name: 'Harbour master', at: 11000 }, { name: 'Legend of the coast', at: 18000 },
  ];

  // ---- Course -------------------------------------------------------------------------------------------
  const ground = [37.4], waters = [], obstacles = [], zones = [], decks = [];
  const here = () => (ground.length - 1) * DX;
  const put = (len, f) => {
    const y0 = ground[ground.length - 1], n = Math.round(len / DX);
    for (let i = 1; i <= n; i++) ground.push(y0 + f(i / n));
  };
  const flat = (len) => put(len, () => 0);
  const ease = (len, dy) => put(len, (t) => (dy * (1 - Math.cos(Math.PI * t))) / 2);
  const rollers = (n, len, h) => put(len, (t) => (h * (1 - Math.cos(TAU * n * t))) / 2);
  const kick = (len, h) => put(len, (t) => h * t ** 1.7);
  const drop = (dy) => put(DX, () => -dy);
  const ob = (kind, back = 0) => obstacles.push({ kind, x: here() - back, ...{ crate: { w: 0.9, h: 0.6 }, log: { w: 0.5, h: 0.35 }, pots: { w: 1.5, h: 0.7 }, mud: { w: 4, h: 0 } }[kind] });
  const zone = (id) => zones.push({ id, x: here() });
  const deck = (kind, build) => { const a = here(); build(); decks.push({ kind, a, b: here() }); };
  const tabletop = (len, h, top, down) => deck('ramp', () => { kick(len, h); flat(top); ease(down, -h); });
  // A lip, water 2.4 m below the near bank, then a far bank `rise` higher that eases back down.
  const gap = (len, h, wide, rise, down) => {
    deck('ramp', () => kick(len, h));
    const near = ground[ground.length - 1] - h, a = here();
    drop(h + 4); flat(wide - 2 * DX); drop(-(4 + rise));
    waters.push({ a, b: here(), level: near - 2.4 });
    deck('ramp', () => ease(down, -rise));
  };

  zone('headland');
  flat(26); ease(34, -5); flat(10); rollers(3, 36, 1.3); flat(14); ob('log'); flat(16);
  tabletop(6, 2.1, 5, 9); flat(16); ob('log'); flat(12); ob('mud'); flat(12);
  ease(36, -9); flat(8); tabletop(7, 2.8, 7, 11); flat(20); ob('crate'); flat(18);
  rollers(2, 22, 1.6); flat(8); gap(7, 2.6, 9, 1.2, 12); flat(22);
  zone('cannery');
  ob('crate'); flat(16); ob('pots'); flat(18); tabletop(6, 2.6, 6, 8); flat(8);
  deck('dock', () => { ease(5, 2.4); flat(16); ob('crate'); flat(12); ob('crate'); flat(14); });
  drop(2.4); flat(22); ease(30, -9); flat(10); tabletop(7, 3.2, 9, 12); flat(16); ob('mud'); flat(14); ob('pots'); flat(18);
  rollers(4, 40, 1.5); flat(10); ob('log'); flat(10); ob('crate'); flat(20);
  gap(7, 3, 11, 1.2, 12); flat(18); ease(40, -12); flat(14);
  zone('pier');
  deck('pier', () => { flat(16); ob('pots'); flat(20); });
  deck('pier', () => { tabletop(6, 2.6, 8, 10); flat(16); ob('crate'); flat(12); ob('log'); flat(18); });
  gap(6, 2.4, 10, 0.8, 9);
  deck('pier', () => { flat(20); ob('crate'); flat(14); ob('pots'); flat(18); rollers(3, 30, 1.4); flat(14); tabletop(7, 3.2, 9, 12); flat(26); });
  gap(8, 3.9, 15, 0.9, 12);
  deck('barge', () => { flat(20); });
  const FINISH = here();
  deck('barge', () => { flat(34); });
  const END = here();

  const height = (x) => {
    const i = Math.max(0, Math.min(ground.length - 1.001, x / DX)), k = i | 0;
    return ground[k] + (ground[k + 1] - ground[k]) * (i - k);
  };
  const slope = (x) => (height(x + DX / 2) - height(x - DX / 2)) / DX;
  const wrap = (a) => a - TAU * Math.round(a / TAU);

  // ---- Where the bike really is ---------------------------------------------------------------------------
  // A run's x, y is one point on the track. This gives the place and angle of the whole bike: on the ground both tyres
  // rest on the track and a wheelie turns about the back hub; in the air everything turns about the rider's middle.
  // `tip` is an extra angle on the ground (front wheel up, or back wheel up when negative).
  const REAR = -0.52, FRONT = 0.55, WHEEL = 0.3, MID = 0.85, RAISE = 0.8, HOME = 0.85; // HOME: how much of a trick must be done to land it, and so when limbs and bike are back in place.
  // RAISE: how far the front comes up for the balance it costs, so a near loop-out is steep but still rideable
  const hubOver = (x) => { let h = -Infinity; for (let d = -6; d <= 6; d++) h = Math.max(h, height(x + d * 0.05) + Math.sqrt(WHEEL * WHEEL - d * d * 0.0025)); return h; };
  const sunk = (p) => { // how deep the lower wheel of a bike placed at p is in the ground; more than 0.6 is a bank beside the wheel, not ground under it
    let deep = 0;
    for (const X of [REAR, FRONT]) { const d = hubOver(p.x + X * Math.cos(p.ang) - WHEEL * Math.sin(p.ang)) - (p.y + X * Math.sin(p.ang) + WHEEL * Math.cos(p.ang)); if (d < 0.6) deep = Math.max(deep, d); }
    return deep;
  };
  const stance = (r, at = r, tip = 0) => {
    const a = at.ang, c = Math.cos(a), s = Math.sin(a);
    if (r.air) {
      const p = { x: at.x + MID * (s - Math.sin(r.tilt)), y: at.y + MID * (Math.cos(r.tilt) - c), ang: a };
      p.y += sunk(p); return p;
    }
    const hub = (X) => { const x = at.x + X * c - WHEEL * s, line = at.y + X * s + WHEEL * c, h = hubOver(x); return { X, x, y: h < line - 0.25 || h > line + 0.6 ? line : h }; }; // past a lip, or beside a bank, the wheel carries straight on
    const back = hub(REAR), front = hub(FRONT), ang = Math.atan2(front.y - back.y, front.x - back.x) + r.wheelie * RAISE + tip, on = r.wheelie * RAISE + tip < 0 ? front : back;
    return { x: on.x - on.X * Math.cos(ang) + WHEEL * Math.sin(ang), y: on.y - on.X * Math.sin(ang) - WHEEL * Math.cos(ang), ang };
  };

  // First safe spot at or after x: past any water close ahead, and past any obstacle too near to react to.
  const respawnX = (x) => {
    for (let moved = true; moved;) {
      moved = false;
      if (slope(x) < -1) { x += DX; moved = true; }
      for (const w of waters) if (x > w.a - 14 && x < w.b + 3) { x = w.b + 3; moved = true; }
      for (const o of obstacles) if (o.h && x > o.x - 7 && x < o.x + o.w / 2 + 1.5) { x = o.x + o.w / 2 + 1.5; moved = true; }
    }
    return x;
  };

  // ---- Run ----------------------------------------------------------------------------------------------
  const newRun = () => ({
    state: 'ride', x: 3, y: height(3), v: 0, vx: 0, vy: 0, ang: 0, spin: 0, air: false, airT: 0, rot: 0, tilt: 0, takeoffs: 0, hopped: false,
    wheelie: 0, wheeliePts: 0, trick: null, done: [], used: {}, pts: 0, queued: null, queuedT: 0, hopT: 0, crank: 0,
    clock: LIMIT, score: 0, wipeouts: 0, best: null, bonus: null, downT: 0, events: [],
  });

  const emit = (r, type, more) => r.events.push({ type, x: r.x, y: r.y, ...more });
  const pay = (r, label, pts, mult = 1) => {
    const total = Math.round(pts * mult);
    r.score += total;
    if (!r.best || total > r.best.pts) r.best = { label, pts: total };
    emit(r, 'score', { label, pts: total, mult });
  };
  const clearAir = (r) => { r.trick = null; r.done = []; r.pts = 0; r.rot = 0; r.airT = 0; r.hopped = false; r.queued = null; };

  const bail = (r, why) => {
    r.state = 'down'; r.downT = 0; r.wipeouts++;
    if (!r.air) { const a = Math.atan(slope(r.x)); r.vx = r.v * Math.cos(a); r.vy = r.v * Math.sin(a); }
    emit(r, 'bail', { why, vx: r.vx, vy: r.vy, wheelie: r.wheelie, trick: r.trick });
    r.wheelie = 0; r.wheeliePts = 0;
    clearAir(r);
  };

  const launch = (r, vx, vy) => {
    r.air = true; r.takeoffs++; r.vx = vx; r.vy = vy; r.spin = 0; r.rot = 0; r.airT = 0;
    r.tilt = r.ang; r.ang += r.wheelie * RAISE; r.wheelie = 0;
    if (r.wheeliePts) { pay(r, 'Wheelie', r.wheeliePts); r.wheeliePts = 0; }
  };

  const land = (r) => {
    const a = Math.atan(slope(r.x)), off = r.airT < 0.12 ? 0 : Math.abs(wrap(r.ang - a)); // too short a hop to see is not judged
    if (r.trick && r.trick.t < TRICKS[r.trick.id].dur * HOME) return bail(r, 'trick');
    if (off > 1) return bail(r, 'angle');
    if (r.trick) finishTrick(r);
    const clean = off < 0.5, hard = Math.max(0, r.vx * Math.sin(a) - r.vy * Math.cos(a));
    const flips = Math.abs(Math.round(r.ang / TAU));
    const names = [...r.done];
    if (flips) {
      const f = r.rot > 0 ? FLIP.back : FLIP.front;
      names.push(f.name); r.pts += f.pts * flips;
    }
    r.air = false; r.y = height(r.x); r.ang = a;
    r.v = Math.max(0, r.vx * Math.cos(a) + r.vy * Math.sin(a)) * (clean ? 1 : 0.65);
    if (r.airT > 0.12) emit(r, 'land', { clean, hard });
    if (r.pts) {
      const kinds = [...new Set(names)];
      pay(r, kinds.join(' + ') + (clean ? '' : ' (sketchy)'), r.pts, kinds.length * (clean ? 1 : 0.5));
    }
    clearAir(r);
  };

  const finishTrick = (r) => {
    const t = TRICKS[r.trick.id];
    r.used[t.name] = (r.used[t.name] || 0) + 1;
    r.done.push(t.name); r.pts += t.pts / r.used[t.name]; r.trick = null; // the nth of a kind pays 1/n
    emit(r, 'trick', { label: t.name });
  };

  const fly = (r, i, dt) => {
    r.airT += dt;
    r.vy -= G * dt;
    const x = r.x + r.vx * dt, y = r.y + r.vy * dt;
    const lean = (i.up ? 1 : 0) - (i.down ? 1 : 0);
    if (lean) r.spin += (lean * 7.2 - r.spin) * Math.min(1, 4 * dt); // a pull that builds up, then steady
    else {
      // Hands off, the bike settles toward its line of flight, so a plain jump lands itself.
      let off = wrap(Math.max(-0.35, Math.min(0.35, Math.atan2(r.vy, Math.max(4, r.vx)))) - r.ang), top = 3;
      // Past the first quarter a flip has its own momentum: it carries on round and slows as the landing comes into view.
      const way = Math.sign(r.rot), turned = Math.max(0, r.ang * way) % TAU; // how far round from level, since a wheelie take-off starts part of the way
      if (turned > 1.95 && turned < TAU - 0.4 && r.spin * way > 0) { if (off * way < 0) off += way * TAU; top = 6.5; }
      r.spin += (Math.max(-top, Math.min(top, off * 3.6)) - r.spin) * Math.min(1, 7 * dt);
    }
    r.ang += r.spin * dt; r.rot += r.spin * dt;
    if (r.trick) { r.trick.t += dt; if (r.trick.t >= TRICKS[r.trick.id].dur) finishTrick(r); }
    if (!r.trick && r.queued && r.airT > 0.04) { r.trick = { id: r.queued, t: 0 }; r.queued = null; emit(r, 'whoosh'); }

    const under = height(x), below = slope(x);
    if (Math.abs(below) < 1.2) r.tilt += (Math.atan(below) - r.tilt) * Math.min(1, 4 * dt);
    if (waters.some((w) => x > w.a && x < w.b && y < w.level)) { r.x = x; r.y = y; return bail(r, 'water'); }
    // A cliff face is not somewhere to land: keep falling past it.
    if (y > under || slope(x + DX / 2) < -1) {
      r.x = x; r.y = y;
      const p = stance(r), hx = p.x - Math.sin(r.ang) * HEAD;
      if (Math.cos(r.ang) < 0 && p.y + Math.cos(r.ang) * HEAD < height(hx)) bail(r, 'angle');
      return;
    }
    if (under - y > 0.7) { r.vx *= -0.25; return bail(r, 'wall'); }
    r.x = x; r.y = under;
    land(r);
  };

  const ride = (r, i, dt) => {
    const a = Math.atan(slope(r.x));
    if (i.go) r.v += 11 * Math.max(0, 1 - r.v / 20) * dt;
    if (i.brake) r.v -= 15 * dt;
    r.v -= (0.25 + 0.008 * r.v * r.v + 9 * Math.sin(a)) * dt;
    if (obstacles.some((o) => o.kind === 'mud' && Math.abs(o.x - r.x) < o.w / 2)) r.v -= Math.max(0, r.v - 5) * 5 * dt;
    r.v = Math.max(0, Math.min(22, r.v));
    r.crank += i.go ? r.v * dt * 1.1 : 0;
    r.ang += wrap(a - r.ang) * Math.min(1, 22 * dt);

    if (i.up && r.v > 1) r.wheelie += 1.5 * dt; else r.wheelie = Math.max(0, r.wheelie - 2.2 * dt);
    if (r.wheelie > 0.25) r.wheeliePts += 18 * r.v * dt;
    else if (r.wheeliePts && !i.up) { if (r.wheeliePts > 30) pay(r, 'Wheelie', r.wheeliePts); r.wheeliePts = 0; }
    if (r.wheelie > 1.2) return bail(r, 'loop');

    const vx = r.v * Math.cos(a), vy = r.v * Math.sin(a);
    if (r.hopT > 0) {
      r.hopT = 0; launch(r, vx, vy + 6); r.hopped = true; emit(r, 'hop');
      return;
    }
    const x = r.x + vx * dt;
    // The ground turns away faster than gravity can follow (with a little grip): the bike leaves it.
    if (r.v > 0 && vy - G * 1.5 * dt > slope(x) * vx) { launch(r, vx, vy); emit(r, 'launch'); return; }
    r.x = x; r.y = height(x);
  };

  // Advances the run by one STEP. `hop` and `trick` are presses, not holds. Read run.events after each call.
  const step = (r, i) => {
    const dt = STEP;
    r.events = [];
    if (r.state === 'timeup') return;
    if (r.state === 'done') {
      // Coast to a stop past the line.
      if (r.air) fly(r, {}, dt); else if (r.x < END - 2) ride(r, { brake: true }, dt);
      if (r.state === 'down') { r.state = 'done'; r.air = false; r.v = Math.max(0, r.vx); r.y = height(r.x); r.wipeouts--; r.ang = 0; r.events = []; }
      return;
    }
    r.clock = Math.max(0, r.clock - dt);
    if (!r.clock) { r.state = 'timeup'; emit(r, 'timeup'); return; }
    if (r.state === 'down') {
      r.downT += dt;
      if (r.downT > 1.9) {
        r.x = respawnX(r.x); r.y = height(r.x); r.v = 6; r.air = false; r.ang = Math.atan(slope(r.x)); r.spin = 0; r.state = 'ride';
        emit(r, 'respawn');
      }
      return;
    }

    if (i.hop) r.hopT = 0.14; else r.hopT = Math.max(0, r.hopT - dt);
    if (i.trick) { r.queued = i.trick; r.queuedT = 0.25; }
    else if (r.queued && (r.queuedT -= dt) <= 0) r.queued = null;
    // A hop pressed a moment after rolling off a lip still counts.
    if (r.air && r.hopT > 0 && !r.hopped && r.airT < 0.1) { r.hopT = 0; r.vy += 6; r.hopped = true; emit(r, 'hop'); }

    if (r.air) fly(r, i, dt); else ride(r, i, dt);
    if (r.state !== 'ride') return;

    for (const o of obstacles) {
      if (!o.h || Math.abs(o.x - r.x) > o.w / 2 + 0.2 || r.y - height(r.x) >= o.h) continue;
      if (o.kind === 'log' && !r.air && r.wheelie > 0.2) { if (r.log !== o) { r.log = o; pay(r, 'Log roll', 250); } continue; }
      return bail(r, o.kind);
    }

    if (r.x >= FINISH) {
      if (r.wheeliePts) pay(r, 'Wheelie', r.wheeliePts);
      r.wheelie = r.wheeliePts = 0;
      r.bonus = { time: Math.ceil(r.clock) * TIME_BONUS, clean: r.wipeouts ? 0 : CLEAN_BONUS };
      r.score += r.bonus.time + r.bonus.clean;
      r.state = 'done';
      emit(r, 'finish');
    }
  };

  const rank = (score) => RANKS.filter((k) => score >= k.at).pop();

  const api = { STEP, G, LIMIT, CLEAN_BONUS, TRICKS, RANKS, FINISH, END, waters, obstacles, zones, decks, height, slope, HOME, stance, sunk, respawnX, newRun, step, rank };
  if (typeof module === 'object') module.exports = api; else root.Sim = api;
})(globalThis);
