'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const S = require('./sim.js');
const Net = require('./net.js');

const RACE = 1798821075594;
// One rider's whole ride: a snapshot every 10 steps, and where the bike really was at every step.
const ridden = (secs, input) => {
  const r = S.newRun(), snaps = [], real = [];
  for (let n = 0; n < secs / S.STEP; n++) {
    if (n % 10 === 0) snaps.push(JSON.parse(JSON.stringify(Net.pack(r, n, RACE))));
    real.push({ x: r.x, y: r.y, state: r.state, air: r.air });
    S.step(r, { go: true, ...(input ? input(r) : {}) }); for (const e of r.events) if (e.type === 'bail') r.fall = e;
  }
  return { snaps, real };
};
const jumper = (r) => ({ hop: !r.air && S.obstacles.some((o) => o.h && o.x - r.x > 0 && o.x - r.x < 3), trick: r.air && r.airT > 0.1 && !r.trick ? 'bars' : null });

test('a rival is replayed close to where he really rode, over a connection that stutters', () => {
  const { snaps, real } = ridden(30, jumper), play = Net.replay(), jitter = (i) => 0.06 + 0.05 * Math.abs(Math.sin(i * 7.3));
  const mail = snaps.map((s, i) => ({ s, at: (i * 10) * S.STEP + jitter(i) })); let worst = 0, still = 0, last = null;
  for (let now = 0.5; now < 29; now += 1 / 60) {
    while (mail.length && mail[0].at <= now) { const m = mail.shift(); play.add(m.s, m.at); }
    const r = play.at(now), n = Math.round((now - 0.06 - Net.LATE) / S.STEP), q = real[n];
    if (r.state === 'ride' && q.state === 'ride') worst = Math.max(worst, Math.hypot(r.x - q.x, r.y - q.y));
    if (last && r.state === 'ride' && r.v > 3 && r.x === last) still++; last = r.x;
  }
  assert.ok(worst < 0.45, `off by ${worst.toFixed(2)} m`); assert.equal(still, 0, `stands still in ${still} frames`);
});

test('a flip, a trick and a fall come across', () => {
  const r = { ...S.newRun(), x: 50, y: 40, air: true, ang: 2.5, rot: 2.5, vx: 12, vy: 3, v: 12, trick: { id: 'whip', t: 0.2 }, score: 1234, takeoffs: 3 };
  const play = Net.replay(); play.add(Net.pack(r, 100, RACE), 1);
  const a = play.at(1); assert.deepEqual([a.air, a.trick.id, a.score, a.takeoffs, a.state], [true, 'whip', 1234, 3, 'ride']); assert.ok(Math.abs(a.ang - 2.5) < 0.001);
  const f = { ...r, state: 'down', trick: null, fall: { why: 'trick', vx: 12, vy: 3, wheelie: 0, trick: { id: 'super', t: 0.4 } } };
  play.add(Net.pack(f, 110, RACE), 1 + 10 * S.STEP); const b = play.at(3);
  assert.equal(b.state, 'down'); assert.deepEqual(b.fall, f.fall);
});

test('a double flip is seen all the way round', () => {
  const play = Net.replay(), r = { ...S.newRun(), x: 50, y: 40, air: true, takeoffs: 3 };
  for (let i = 0; i <= 10; i++) play.add(Net.pack({ ...r, ang: -1.3 * i, rot: -1.3 * i }, i * 10, RACE), 1 + i * 10 * S.STEP);
  assert.ok(Math.abs(play.at(3).ang + 13) < 0.001, `stops at ${play.at(3).ang}`);
});

test('a comeback after a fall is a jump, not a slide along the track', () => {
  const play = Net.replay(), at = (x) => ({ ...S.newRun(), x, y: S.height(x) });
  play.add(Net.pack(at(100), 0, RACE), 1); play.add(Net.pack(at(112), 10, RACE), 1 + 10 * S.STEP);
  for (let now = 1; now < 2; now += 0.01) { const x = play.at(now).x; assert.ok(x === 100 || x === 112, `seen at ${x}`); }
});

test('nonsense from the network is dropped or clamped', () => {
  const play = Net.replay(), good = Net.pack(S.newRun(), 5, RACE);
  for (const bad of [null, {}, [], [1, 2], good.slice(1), good.map(() => 'x'), good.map(() => null), good.map(() => NaN)]) play.add(bad, 1);
  assert.equal(play.at(1), null);
  play.add(good.map((v, i) => (i < 2 ? v : 1e300)), 1); const r = play.at(2);
  assert.ok(r.x <= S.END && Math.abs(r.y) < 200 && Math.abs(r.ang) <= 20 && ['ride', 'down', 'done', 'timeup'].includes(r.state));
});
