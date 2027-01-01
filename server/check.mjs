// Self-check for the rooms: node server/check.mjs [http://localhost:4173], while `npx wrangler dev --port 4173` runs.
import assert from 'node:assert/strict';
const base = process.argv[2] || 'http://localhost:4173', tag = Math.random().toString(36).slice(2, 6), wait = (ms) => new Promise((r) => setTimeout(r, ms));
const open = (code, o = {}) => new Promise((ok, no) => {
  const ws = new WebSocket(`${base.replace(/^http/, 'ws')}/ws?r=${code}&k=${o.key || Math.random().toString(36).slice(2)}${o.pub ? '&pub=1' : ''}`), c = { ws, got: [], rides: [], say: (m) => ws.send(JSON.stringify(m)) };
  ws.onmessage = (e) => { const m = JSON.parse(e.data); if (m.t === 'r') c.got.push(m); else c.rides.push(m); ok(c); };
  ws.onclose = (e) => { c.closed = e.code; ok(c); }; ws.onerror = no;
});
const now = (c) => c.got.at(-1), self = (c) => now(c).riders.find((r) => r.id === now(c).you), rooms = async () => (await fetch(base + '/rooms')).json(), listed = async (code) => (await rooms()).find((r) => r.code === code);

const seats = async () => {
  const code = 'a' + tag, c = []; for (let i = 0; i < 4; i++) c.push(await open(code)); await wait(200);
  assert.deepEqual(now(c[0]).riders.map((r) => r.slot).sort(), [0, 1, 2, 3], 'four riders, four colours');
  assert.ok(c.every((k) => now(k).host === now(c[0]).you), 'everyone agrees that the first in is the host');
  assert.equal((await open(code)).closed, 4000, 'a fifth rider is told the room is full');
  c[0].say({ t: 'n', n: '  <b>Ana\u202e</b> with a long name ' }); await wait(200);
  assert.equal(now(c[2]).riders.find((r) => r.id === now(c[0]).you).name, '<b>Ana</b> w', 'names are trimmed, cut to 12 and cleared of hidden characters');
  c[3].say({ t: 'n', n: { toString: 1 } }); await wait(200); assert.equal(self(c[3]).name, 'Rider');
  c[1].ws.close(); await wait(300); assert.equal(now(c[0]).riders.length, 3, 'leaving frees the seat');
  const again = await open(code); await wait(200); assert.equal(self(again).slot, 1, 'the next rider gets the free colour');
  c[0].ws.close(); await wait(300); assert.equal(now(c[2]).host, now(c[2]).you, 'the host leaves: whoever has been here longest takes over');
  for (const k of [...c, again]) k.ws.close();
};
const race = async () => {
  const code = 'b' + tag, a = await open(code, { key: 'keya' }), b = await open(code, { key: 'keyb' }); await wait(200);
  b.say({ t: 'go' }); await wait(200); assert.equal(self(b).race, 0, 'a guest cannot start');
  a.say({ t: 'go' }); await wait(200); const n = self(a).race; assert.ok(n > now(a).now + 2500 && n === self(b).race, 'one start for everyone, a few seconds ahead');
  const late = await open(code); await wait(200); assert.equal(self(late).race, 0, 'someone who comes in during a ride waits for the next one');
  a.say([12, n, 3.5]); b.say([1, n - 5, 1]); a.say([1, n, 'x']); a.say([1, n, null]); a.say(Array(60).fill(n)); await wait(200);
  assert.deepEqual(b.rides.map((m) => [m.t, m.id, m.s]), [['s', now(a).you, [12, n, 3.5]]], 'only numbers of this ride are passed on, and say who sent them');
  assert.equal(a.rides.length, 0, 'never back to the sender');
  a.say({ t: 'f', race: n, score: 4200.7, left: 12.34 }); a.say({ t: 'go' }); await wait(200);
  assert.deepEqual(self(a).result, { score: 4201, left: 12.3 }); assert.equal(self(a).race, n, 'no new start while someone still rides');
  const b2 = await open(code, { key: 'keyb' }); await wait(300);
  assert.equal(b.closed, 4001, 'the same rider on a new connection replaces the old one');
  assert.equal(now(a).riders.length, 3); assert.deepEqual([self(b2).slot, self(b2).race], [1, n], 'and keeps colour and ride');
  b2.say({ t: 'f', race: n, score: 'lots', left: -5 }); await wait(200); assert.deepEqual(self(b2).result, { score: 0, left: 0 });
  a.say({ t: 'go' }); await wait(200); assert.ok(self(late).race > n && self(a).race === self(late).race && !self(a).result, 'then all three go');
  for (const k of [a, b2, late]) k.ws.close();
};
const back = async () => { // a line that drops, a page that reloads, and leaving on purpose
  const code = 'f' + tag, a = await open(code, { key: 'keya', pub: true }), b = await open(code, { key: 'keyb' }); a.say({ t: 'n', n: 'Ana' }); a.say({ t: 'go' }); await wait(200);
  const n = self(a).race, id = now(a).you; a.ws.close(3000); await wait(400); assert.ok(a.closed, 'the room answers a closing line, so the browser knows at once'); assert.equal(now(b).riders.length, 1);
  const c = await open(code); await wait(200); assert.equal(self(c).slot, 0, 'the seat is free meanwhile');
  const a2 = await open(code, { key: 'keya' }); await wait(200); assert.deepEqual([now(a2).you, self(a2).race, self(a2).name, now(a2).host, self(a2).slot], [id, n, 'Ana', id, 2], 'back in the ride, as host, in a colour that is free');
  a2.ws.close(); await wait(300); const a3 = await open(code, { key: 'keya' }); await wait(200); assert.deepEqual([self(a3).race, now(a3).host], [0, now(b).you], 'whoever pressed Leave comes back as a new rider');
  for (const k of [a3, b, c]) k.ws.close(3000); await wait(300); const b2 = await open(code, { key: 'keyb' }); await wait(200); assert.equal(now(b2).pub, true, 'a reload by the last rider keeps a public room public'); b2.ws.close();
};
const list = async () => {
  const pub = 'c' + tag, priv = 'd' + tag, p = await open(pub, { pub: true }), q = await open(priv), g = await open(priv, { pub: true });
  p.say({ t: 'n', n: 'Ana' }); await wait(400);
  assert.deepEqual(await listed(pub), { code: pub, name: 'Ana', players: 1, racing: false }); assert.equal(now(g).pub, false); assert.equal(await listed(priv), undefined, 'a guest cannot put a private room on the list');
  assert.ok((await fetch(base + '/rooms', { method: 'POST', body: JSON.stringify({ code: 'e' + tag, name: 'x', players: 1 }) })).ok); assert.equal(await listed('e' + tag), undefined, 'outsiders cannot add rooms');
  p.ws.close(); await wait(400); assert.equal(await listed(pub), undefined, 'an empty room leaves the list'); q.ws.close(); g.ws.close();
};
const files = async () => { for (const [f, s] of [['/', 200], ['/net.js', 200], ['/server/room.js', 404], ['/server/check.mjs', 404], ['/sim.test.js', 404], ['/wrangler.toml', 404]]) assert.equal((await fetch(base + f)).status, s, f); };
await Promise.all([seats(), race(), back(), list(), files()]); console.log('rooms check passed');
