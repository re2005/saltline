// Run with: node --test
const test = require('node:test');
const assert = require('node:assert/strict');
const S = require('./sim.js');

const none = { go: false, brake: false, up: false, down: false, hop: false, trick: null };
const play = (run, secs, input = {}) => {
  const seen = [];
  for (let t = 0; t < secs; t += S.STEP) {
    S.step(run, { ...none, ...(typeof input === 'function' ? input(run, t) : input) });
    seen.push(...run.events);
  }
  return seen;
};
const inAir = (extra = {}) => Object.assign(S.newRun(), { x: 8, y: S.height(8) + 12, air: true, airT: 0.2, vx: 2, vy: 0, ang: 0, ...extra });
const ridingAt = (x, v) => Object.assign(S.newRun(), { x, y: S.height(x), v });
const types = (seen) => seen.map((e) => e.type);

// A plain player: pedals, hops what is in the way, hops off lips over water, and throws tricks it has time for.
const bot = (tricks) => (r) => {
  const ahead = 1.2 + r.v * 0.14;
  const ob = S.obstacles.some((o) => o.h && o.x > r.x && o.x - o.w / 2 - r.x < ahead);
  const lip = S.waters.some((w) => w.a > r.x && w.a - r.x < 0.1 + r.v * 0.03);
  const fall = r.air ? (r.vy + Math.sqrt(Math.max(0, r.vy ** 2 + 2 * S.G * (r.y - S.height(r.x + r.vx * 0.5))))) / S.G : 0;
  const trick = tricks && r.air && !r.trick ? ['super', 'whip', 'bars'].find((id) => !r.done.includes(S.TRICKS[id].name) && S.TRICKS[id].dur + 0.25 < fall) : null;
  return { go: true, hop: !r.air && (ob || lip), trick };
};

test('pedalling on the flat gets the bike up to speed', () => {
  const r = S.newRun();
  play(r, 2, { go: true });
  assert.ok(r.v > 8, `speed ${r.v}`);
});

test('braking brings the bike to a stop, never into reverse', () => {
  const r = ridingAt(8, 9);
  play(r, 1.5, { brake: true });
  assert.equal(r.v, 0);
});

test('a hop leaves the ground and comes back down clean', () => {
  const r = ridingAt(6, 6);
  const seen = play(r, 1, (run, t) => ({ hop: t === 0 }));
  assert.ok(types(seen).includes('hop'));
  const land = seen.find((e) => e.type === 'land');
  assert.equal(land?.clean, true);
  assert.equal(r.state, 'ride');
});

test('a hop pressed just before touchdown still fires on landing', () => {
  const r = inAir({ y: S.height(8) + 0.15, vy: -2 });
  const seen = play(r, 0.3, (run, t) => ({ hop: t === 0 }));
  assert.ok(types(seen).includes('hop'));
});

test('hitting a crate on the ground is a wipeout', () => {
  const crate = S.obstacles.find((o) => o.kind === 'crate');
  const r = ridingAt(crate.x - 3, 10);
  assert.equal(play(r, 0.6).find((e) => e.type === 'bail')?.why, 'crate');
});

test('hopping a crate clears it', () => {
  const crate = S.obstacles.find((o) => o.kind === 'crate');
  const r = ridingAt(crate.x - 2.5, 10);
  const seen = play(r, 0.5, (run, t) => ({ hop: t === 0 }));
  assert.ok(!types(seen).includes('bail'));
  assert.ok(r.x > crate.x);
});

test('a log can be rolled over in a wheelie but not flat', () => {
  const log = S.obstacles.find((o) => o.kind === 'log');
  const flat = play(ridingAt(log.x - 3, 10), 0.6);
  const up = play(Object.assign(ridingAt(log.x - 3, 10), { wheelie: 0.6 }), 0.4, { up: true });
  assert.ok(types(flat).includes('bail'));
  assert.ok(!types(up).includes('bail'));
});

test('a wheelie held too long loops out', () => {
  const r = ridingAt(3, 5);
  assert.equal(play(r, 2, { up: true }).find((e) => e.type === 'bail')?.why, 'loop');
});

test('a wheelie set down in time pays out', () => {
  const r = ridingAt(3, 5);
  play(r, 1.4, (run, t) => ({ up: t < 0.5 }));
  assert.equal(r.state, 'ride');
  assert.ok(r.score > 0);
});

test('a finished trick pays only once the bike is landed', () => {
  const r = inAir({ y: S.height(8) + 6 });
  play(r, S.TRICKS.bars.dur + 0.1, (run, t) => ({ trick: t === 0 ? 'bars' : null }));
  assert.ok(r.air);
  assert.equal(r.score, 0);
  play(r, 1);
  assert.equal(r.score, S.TRICKS.bars.pts);
});

test('landing in the middle of a trick is a wipeout and pays nothing', () => {
  const r = inAir({ y: S.height(8) + 1 });
  const seen = play(r, 0.8, (run, t) => ({ trick: t === 0 ? 'super' : null }));
  assert.equal(seen.find((e) => e.type === 'bail')?.why, 'trick');
  assert.equal(r.score, 0);
});

test('different tricks in one jump multiply each other', () => {
  const r = inAir({ y: S.height(8) + 14 });
  play(r, 3, (run) => ({ trick: run.trick || run.queued ? null : ['bars', 'whip'][run.done.length] }));
  assert.equal(r.score, (S.TRICKS.bars.pts + S.TRICKS.whip.pts) * 2);
});

test('repeating one trick in a jump does not raise the multiplier', () => {
  const r = inAir({ y: S.height(8) + 14 });
  play(r, 3, (run) => ({ trick: run.trick || run.queued ? null : ['bars', 'bars'][run.done.length] }));
  assert.equal(r.score, S.TRICKS.bars.pts * 1.5); // the second one pays half
});

test('leaning back through a full turn lands a backflip', () => {
  const r = inAir({ y: S.height(8) + 16 });
  const seen = play(r, 3, (run) => ({ up: run.rot < 5 }));
  assert.ok(seen.some((e) => e.type === 'score' && e.label.includes('Backflip')), JSON.stringify(seen));
});

test('landing upside down is a wipeout', () => {
  const r = inAir({ y: S.height(8) + 1, ang: Math.PI });
  assert.equal(play(r, 1).find((e) => e.type === 'bail')?.why, 'angle');
});

test('an upside-down rider crashes when the head touches', () => {
  const r = inAir({ y: S.height(8) + 1, ang: Math.PI });
  const seen = play(r, 1, () => ({}));
  const bail = seen.find((e) => e.type === 'bail'), p = S.stance({ ...S.newRun(), ...bail, air: true, ang: Math.PI });
  assert.equal(bail?.why, 'angle');
  assert.ok(Math.abs(p.y - 1.6 - S.height(p.x)) < 0.3, `head ${(p.y - 1.6 - S.height(p.x)).toFixed(2)} m from the ground`);
});

test('holding pedal in the air does not turn the bike over', () => {
  const r = inAir({ y: S.height(8) + 12 });
  play(r, 2.5, { go: true });
  assert.equal(r.state, 'ride');
  assert.equal(r.wipeouts, 0);
});

test('falling short of a gap is a splash, and the rider comes back past it', () => {
  const w = S.waters[0];
  const r = Object.assign(S.newRun(), { x: w.a + 1, y: S.height(w.a - 0.3), air: true, airT: 1, vx: 1, vy: 0 });
  const seen = play(r, 4);
  assert.equal(seen.find((e) => e.type === 'bail')?.why, 'water');
  assert.equal(r.state, 'ride');
  assert.ok(r.x >= w.b);
});

test('every respawn spot is dry, grounded and clear of obstacles', () => {
  for (let x = 0; x < S.FINISH; x += 0.03) {
    const s = S.respawnX(x);
    assert.ok(s >= x, `goes back from ${x} to ${s}`);
    assert.ok(!S.waters.some((w) => s > w.a - 1 && s < w.b), `wet at ${s}`);
    assert.ok(S.slope(s) > -1, `on a cliff face at ${s}`);
    assert.ok(!S.obstacles.some((o) => o.h && Math.abs(o.x - s) < o.w / 2 + 1), `blocked at ${s}`);
  }
});

test('the clock running out ends the run and keeps the score', () => {
  const r = Object.assign(S.newRun(), { clock: 0.05, score: 700 });
  const seen = play(r, 0.2);
  assert.equal(r.state, 'timeup');
  assert.equal(r.score, 700);
  assert.ok(types(seen).includes('timeup'));
});

test('a plain player can finish the course in time without a wipeout', () => {
  const r = S.newRun();
  const seen = play(r, S.LIMIT + 5, bot(false));
  assert.deepEqual(seen.filter((e) => e.type === 'bail').map((e) => `${e.why}@${Math.round(e.x)}`), []);
  assert.equal(r.state, 'done');
  assert.ok(r.clock > 8, `${r.clock}s left`);
});

test('a player who throws tricks scores far more than one who only rides', () => {
  const plain = S.newRun(), tricky = S.newRun();
  play(plain, S.LIMIT + 5, bot(false));
  play(tricky, S.LIMIT + 5, bot(true));
  assert.equal(tricky.state, 'done');
  assert.ok(tricky.score > plain.score * 1.5, `${tricky.score} vs ${plain.score}`);
});

test('someone who only holds pedal never gets stuck', () => {
  const r = S.newRun();
  play(r, 300, (run) => { run.clock = S.LIMIT; return { go: true }; });
  assert.equal(r.state, 'done', `stopped at ${r.x} with ${r.wipeouts} wipeouts`);
});

test('a clean run and the time left pay a bonus at the finish', () => {
  const r = Object.assign(ridingAt(S.FINISH - 0.5, 10), { clock: 20 });
  play(r, 0.2);
  assert.equal(r.state, 'done');
  assert.equal(r.bonus.clean, S.CLEAN_BONUS);
  assert.ok(r.bonus.time > 0);
  assert.equal(r.score, r.bonus.time + r.bonus.clean);
});

test('better scores never earn a worse rank', () => {
  const order = S.RANKS.map((r) => r.name);
  const got = [0, 5000, 10000, 20000, 40000, 1e6].map((s) => order.indexOf(S.rank(s).name));
  assert.deepEqual(got, [...got].sort((a, b) => a - b));
  assert.equal(S.rank(0).name, order[0]);
});

test('rolling off a ledge is never a crash by itself', () => {
  for (let x = 3; x < 5; x += 0.02) {
    const r = Object.assign(S.newRun(), { x, y: S.height(x) });
    const bails = play(r, S.LIMIT, bot(false)).filter((e) => e.type === 'bail').map((e) => `${e.why}@${e.x.toFixed(1)}`);
    assert.deepEqual(bails, [], `started at ${x.toFixed(2)}`);
  }
});

test('hopping on the spot with tricks scores less than riding the course', () => {
  const farm = S.newRun(), rider = S.newRun();
  play(farm, S.LIMIT, (r) => ({ hop: !r.air, trick: r.air && !r.trick && !r.done.length && r.airT < 0.05 ? 'whip' : null }));
  play(rider, S.LIMIT, bot(false));
  assert.ok(farm.wipeouts < 5 && farm.score > 0);
  assert.ok(farm.score < rider.score, `${farm.score} vs ${rider.score}`);
});

test('a full turn landed clean pays, even when take-off was already tilted back', () => {
  const r = inAir({ y: S.height(8) + 16, ang: 0.7 });
  const seen = play(r, 3, (run) => ({ up: run.air && run.ang < 5.4 }));
  assert.equal(r.wipeouts, 0);
  assert.ok(seen.some((e) => e.type === 'score' && e.label.includes('Backflip')));
});

test('a wheelie carried over a crest keeps its speed', () => {
  const r = Object.assign(ridingAt(72, 14), { wheelie: 0.7 });
  let slowest = 99;
  play(r, 0.4, (run) => { slowest = Math.min(slowest, run.v); return { go: true, up: run.wheelie < 0.7 }; });
  assert.ok(r.x > 76);
  assert.ok(slowest > 11.5, `dropped to ${slowest}`);
});

test('a slow wheelie pays less than a fast one of the same length', () => {
  const paid = (v) => { const r = ridingAt(3, v); play(r, 1.4, (run, t) => ({ up: t < 0.5 })); return r.score; };
  assert.ok(paid(12) > paid(3) * 2, `${paid(12)} vs ${paid(3)}`);
});

test('a trick pressed together with the hop still starts', () => {
  const r = ridingAt(6, 6);
  const seen = play(r, 0.8, (run, t) => ({ hop: t === 0, trick: t === 0 ? 'bars' : null }));
  assert.ok(types(seen).includes('trick'));
});

// ---- What the player sees: wheels on the ground, and a flip that turns about the rider -------------------
const hub = (p, x) => ({ x: p.x + x * Math.cos(p.ang) - 0.3 * Math.sin(p.ang), y: p.y + x * Math.sin(p.ang) + 0.3 * Math.cos(p.ang) });
// How far the tyre (radius 0.3) is above the ground at its closest point; below zero it has sunk in.
const clear = (h) => { let c = Infinity; for (let d = -0.3; d <= 0.3; d += 0.02) c = Math.min(c, h.y - Math.sqrt(0.09 - d * d) - S.height(h.x + d)); return c; };
const overEdge = (x) => { for (let d = -1.3; d <= 1.3; d += 0.05) if (Math.abs(S.slope(x + d)) > 1.2) return true; return false; };

test('the back wheel stays on the ground all through a wheelie, anywhere on the course', () => {
  let low = 9, high = -9, where;
  for (let x = 3; x < S.FINISH; x += 0.37) {
    if (overEdge(x) || S.waters.some((w) => x > w.a - 1 && x < w.b + 1)) continue;
    for (const wheelie of [0, 0.3, 0.7, 1.15]) {
      const c = clear(hub(S.stance({ ...S.newRun(), x, y: S.height(x), ang: Math.atan(S.slope(x)), wheelie }), -0.52));
      if (c < low) { low = c; where = [x, wheelie]; }
      high = Math.max(high, c);
    }
  }
  assert.ok(low > -0.02, `sinks ${(-low).toFixed(3)} m at x, wheelie = ${where}`);
  assert.ok(high < 0.03, `floats ${high.toFixed(3)} m`);
});

test('both wheels stay on the ground when rolling along', () => {
  let low = 9, where;
  for (let x = 3; x < S.FINISH; x += 0.37) {
    if (overEdge(x) || S.waters.some((w) => x > w.a - 1 && x < w.b + 1)) continue;
    const p = S.stance({ ...S.newRun(), x, y: S.height(x), ang: Math.atan(S.slope(x)) });
    for (const X of [-0.52, 0.55]) { const c = clear(hub(p, X)); if (c < low) { low = c; where = x; } }
  }
  assert.ok(low > -0.02, `sinks ${(-low).toFixed(3)} m at x = ${where}`);
});

test('a flip turns about the rider, not about the tyres', () => {
  const r = inAir({ y: S.height(8) + 16 }), mid = (p) => ({ x: p.x - 0.85 * Math.sin(p.ang), y: p.y + 0.85 * Math.cos(p.ang) });
  let worst = 0;
  play(r, 1.1, (run) => { const m = mid(S.stance(run)); worst = Math.max(worst, Math.hypot(m.x - run.x, m.y - run.y - 0.85)); return { up: true }; });
  assert.ok(worst < 0.3, `the rider's middle swings ${worst.toFixed(2)} m off its path`);
});

test('letting go past the first quarter of a backflip keeps it turning the same way', () => {
  const r = inAir({ y: S.height(8) + 60 });
  let back = 0;
  play(r, 2, (run) => { if (run.rot > 0.5 && run.rot < 5.5) back = Math.min(back, run.spin); return { up: run.rot < 2 && run.airT < 1 }; });
  assert.ok(back >= 0, `turns backwards at ${back.toFixed(1)} rad/s`);
  assert.ok(r.rot > 5.5, `stops at ${r.rot.toFixed(1)} rad`);
});

test('a flip let go eases into upright and does not run on into a second one', () => {
  const r = inAir({ y: S.height(8) + 60 });
  play(r, 2.2, (run) => ({ up: run.rot < 2 && run.airT < 1 }));
  assert.ok(r.air);
  assert.ok(Math.abs(r.rot - 2 * Math.PI) < 0.5, `ends at ${r.rot.toFixed(2)} rad`);
  assert.ok(Math.abs(r.spin) < 1, `still turning at ${r.spin.toFixed(1)}`);
});

test('a small lean in the air is taken back, not turned into a flip', () => {
  const r = inAir({ y: S.height(8) + 20 });
  play(r, 2, (run, t) => ({ up: t < 0.2 }));
  assert.ok(Math.abs(r.rot) < 0.6, `went to ${r.rot.toFixed(2)} rad`);
});

test('a backflip begun in a wheelie still stops after one turn', () => {
  const r = inAir({ y: S.height(8) + 60, ang: 1.2 });
  let far = 0;
  play(r, 2, (run) => { far = Math.max(far, run.ang); return { up: run.ang < 3.5 && run.airT < 1.5 }; });
  assert.ok(far > 5.5 && far < 2 * Math.PI + 0.3, `turns to ${far.toFixed(1)} rad`);
});

test('bringing the nose down after a wheelie take-off does not become a frontflip', () => {
  const r = inAir({ y: S.height(8) + 60, ang: 1.5 });
  let low = 9;
  play(r, 2, (run) => { low = Math.min(low, run.ang); return { down: run.ang > -0.3 && run.airT < 0.9 }; });
  assert.ok(low > -1.5, `turns on to ${low.toFixed(1)} rad`);
});

test('a wheelie held a quarter of a second past a hop is not a crash', () => {
  for (const v of [8, 12, 16]) {
    const r = Object.assign(ridingAt(20, v), { wheelie: 0.6 });
    let air = 0;
    const seen = play(r, 1.6, (run) => { if (run.air) air += S.STEP; return { go: true, hop: run.takeoffs === 0, up: run.takeoffs < 2 && air < 0.25 }; });
    assert.ok(!types(seen).includes('bail'), `crashes at ${v} m/s`);
  }
});

test('the bike is never drawn hanging in the air beside a bank', () => {
  for (let x = 485; x < 500; x += 0.02) {
    const p = S.stance({ ...S.newRun(), x, y: S.height(x), ang: Math.atan(S.slope(x)) });
    assert.ok(p.y - S.height(x) < 0.6, `hangs ${(p.y - S.height(x)).toFixed(1)} m up at x = ${x.toFixed(2)}`);
  }
});

test('an unfinished trick over the finish line does not stop the bike dead', () => {
  const r = ridingAt(S.FINISH - 9, 18);
  let was = 18, drop = 0;
  play(r, 2.5, (run) => { if (run.state === 'done') drop = Math.max(drop, was - run.v); was = run.v; return { go: true, hop: run.takeoffs === 0, trick: run.air && run.airT > 0.2 && !run.trick ? 'super' : null }; });
  assert.equal(r.state, 'done'); assert.ok(drop < 6, `loses ${drop.toFixed(1)} m/s in one step`);
});

test('his back is the same length in every pose', () => {
  globalThis.Sim = S; require('./draw.js');
  const { rig } = globalThis.Draw, air = { air: true, airT: 0.5, y: 60 };
  const poses = { ride: {}, wheelie: { wheelie: 0.7 }, tuck: { ...air, ang: 2.6, rot: 2.6, spin: 6 }, spot: { ...air, ang: 5.4, rot: 5.4, spin: 4 }, front: { ...air, ang: -2.6, rot: -2.6, spin: -6 } };
  for (const id of ['bars', 'whip', 'super']) for (const t of [0.1, 0.25, 0.4]) poses[id + t] = { ...air, trick: { id, t } };
  for (const [name, p] of Object.entries(poses)) {
    const r = { ...S.newRun(), x: 20, y: S.height(20), v: 9, ...p };
    for (let i = 0; i < 60; i++) {
      rig.settle(r, r.ang, 1 / 30, false);
      const J = rig.body(r, 0), L = Math.hypot(J.sh.x - J.hip.x, J.sh.y - J.hip.y);
      assert.ok(Math.abs(L - 0.55) < 0.002, `${name}: ${L.toFixed(3)} m`);
    }
  }
});

test('in a crash his hips never fold backward', () => {
  globalThis.Sim = S; const { rig } = (require('./draw.js'), globalThis.Draw);
  const falls = [{ why: 'loop', wheelie: 1.2, ang: 1.3 }, { why: 'flip', ang: 2.4, up: 3 }, { why: 'flip', ang: -2.2, up: 3 }, { why: 'trick', trick: { id: 'super', t: 0.45 }, up: 2 }, { why: 'trick', trick: { id: 'whip', t: 0.35 }, up: 2 }, { why: 'log' }];
  let worst = 0, where = '';
  for (const f of falls) for (const x of [20, 150, 300, 600]) for (const v of [8, 12, 16]) {
    const r = { ...S.newRun(), x, y: S.height(x) + (f.up || 0), v, ang: f.ang || Math.atan(S.slope(x)), air: !!f.up };
    for (let i = 0; i < 20; i++) rig.settle(r, r.ang, 1 / 30, false);
    rig.startDoll(r, { why: f.why, x, y: r.y, vx: v, vy: 0, wheelie: f.wheelie || 0, trick: f.trick || null });
    for (let i = 0; i < 114; i++) {
      rig.stepDoll(1 / 60); if (i < 15) continue; // he leaves the bike in the first quarter of a second
      const { hip, sh, knA, knB } = rig.doll.pts, up = Math.atan2(sh.y - hip.y, sh.x - hip.x);
      for (const k of [knA, knB]) { const a = ((up - Math.atan2(k.y - hip.y, k.x - hip.x)) * 180 / Math.PI + 720) % 360; if (a > worst && a < 345) { worst = a; where = `${f.why} at ${x} m, ${v} m/s, ${(i / 60).toFixed(2)} s`; } }
    }
  }
  rig.drop();
  assert.ok(worst < 215, `hip at ${worst.toFixed(0)} degrees (180 is straight): ${where}`);
});
