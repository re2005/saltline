// Saltline: riding together. What each rider sends, how a rival is replayed from it, and the line to the room. No drawing in here.
(function (root) {
  'use strict';
  const S = typeof module === 'object' ? require('./sim.js') : root.Sim;
  const SEATS = [{ css: '#f0b93a', coat: '#c48a1c' }, { css: '#62b0f0', coat: '#2b68a8' }, { css: '#f27bb0', coat: '#b03c76' }, { css: '#f4ecd8', coat: '#cbc2ab' }]; // a colour per seat: css on screen, coat on the jacket
  const TRICKS = ['bars', 'whip', 'super'], STATES = ['ride', 'down', 'done', 'timeup'], WHY = ['crate', 'log', 'pots', 'water', 'wall', 'loop', 'trick', 'angle'], TAU = Math.PI * 2;
  const LATE = 0.2; // seconds a rival is shown behind the newest news of them, so an uneven connection does not make them stutter

  // A ride as plain numbers: n is the step it is at, race says which race it belongs to. unpack() reads them back in the same order.
  const pack = (r, n, race) => {
    const f = (r.state === 'down' && r.fall) || {}, trick = (t) => (t ? [TRICKS.indexOf(t.id) + 1, t.t] : [0, 0]);
    return [n, race, r.x, r.y, r.ang, r.v, r.vx, r.vy, +r.air, r.wheelie, r.tilt, r.rot, r.crank, r.takeoffs, STATES.indexOf(r.state), r.score, ...trick(r.trick), WHY.indexOf(f.why) + 1, f.vx || 0, f.vy || 0, f.wheelie || 0, ...trick(f.trick)].map((v) => Math.round(v * 1000) / 1000);
  };
  const SIZE = pack(S.newRun(), 0, 0).length;
  const unpack = (s) => { // it comes from someone else's browser: all of it is checked or clamped
    if (!Array.isArray(s) || s.length !== SIZE || !s.every(Number.isFinite)) return null;
    let i = 0; const num = (lo, hi) => Math.max(lo, Math.min(hi, s[i++])), pick = (list) => list[num(0, list.length) - 1], trick = () => { const id = pick(TRICKS), t = num(0, 1); return id ? { id, t } : null; };
    const r = { n: num(0, 1e6), race: s[i++], x: num(0, S.END), y: num(-20, 100), ang: num(-20, 20), v: num(0, 30), vx: num(-40, 40), vy: num(-60, 40), air: num(0, 1) === 1, wheelie: num(0, 1.3), tilt: num(-2, 2), rot: num(-60, 60), crank: num(0, 1e5), takeoffs: num(0, 1e5), state: STATES[num(0, 3) | 0], score: num(0, 1e7), trick: trick() };
    const why = pick(WHY), vx = num(-40, 40), vy = num(-60, 40), wheelie = num(0, 1.3), held = trick(); r.fall = r.state === 'down' && why ? { why, vx, vy, wheelie, trick: held } : null;
    return r;
  };

  // Plays one rival back from the snapshots as they come in. Times are in seconds, on this computer's clock.
  const replay = () => {
    let snaps = [], zero = null; // zero: when their step 0 was, going by the quickest delivery so far
    const add = (s, now) => {
      const r = unpack(s); if (!r || (snaps.length && r.n <= snaps[snaps.length - 1].n)) return;
      const z = now - r.n * S.STEP; zero = zero === null ? z : Math.min(z, zero + 0.0002); // creeps up, in case the connection gets slower for good
      snaps.push(r); if (snaps.length > 40) snaps.shift();
    };
    const at = (now) => {
      if (!snaps.length) return null;
      const n = (now - zero - LATE) / S.STEP; while (snaps.length > 1 && snaps[1].n <= n) snaps.shift();
      const [a, b] = snaps, r = { ...a }; if (!b || n <= a.n) return r;
      const k = (n - a.n) / (b.n - a.n), mix = (p, q) => p + (q - p) * k;
      if (Math.abs(b.x - a.x) > 5) return r; // back on the track after a fall
      for (const f of ['x', 'y', 'v', 'vx', 'vy', 'wheelie', 'tilt', 'crank']) r[f] = mix(a[f], b[f]);
      r.ang = mix(a.ang, b.ang - TAU * Math.round((b.ang - a.ang) / TAU)); if (a.air && b.air && b.takeoffs === a.takeoffs) r.rot = mix(a.rot, b.rot);
      if (a.trick) r.trick = { id: a.trick.id, t: Math.min(S.TRICKS[a.trick.id].dur, a.trick.t + (n - a.n) * S.STEP) };
      return r;
    };
    return { add, at };
  };

  // The line to a room. It comes back by itself when it drops; `key` lets the room know it is the same rider.
  const join = (code, pub, name, on) => {
    let ws, left = false, key = null; try { key = sessionStorage.getItem('saltline.key'); } catch { /* private mode */ }
    if (!key) { key = Math.random().toString(36).slice(2, 12); try { sessionStorage.setItem('saltline.key', key); } catch { /* a reload is then a new rider */ } }
    const say = (m) => { if (ws.readyState === 1) ws.send(JSON.stringify(m)); };
    const open = () => {
      ws = new WebSocket(`${location.origin.replace(/^http/, 'ws')}/ws?r=${code}&k=${key}${pub ? '&pub=1' : ''}`);
      ws.onopen = () => say({ t: 'n', n: name() });
      ws.onmessage = (e) => { let m; try { m = JSON.parse(e.data); } catch { return; } if (!left && m) on(m); };
      ws.onclose = (e) => { if (left) return; const over = { 4000: 'full', 4001: 'elsewhere' }[e.code]; on({ t: over || 'lost' }); if (!over) setTimeout(() => left || open(), 1500); };
    };
    open(); const beat = setInterval(() => say({ t: 'k' }), 10000); // keeps the line open and a public room on the list
    return { say, leave: () => { left = true; clearInterval(beat); ws.close(); } };
  };

  const api = { SEATS, LATE, pack, replay, join };
  if (typeof module === 'object') module.exports = api; else root.Net = api;
})(globalThis);
