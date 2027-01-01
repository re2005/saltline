// The parts of the rooms that take too long to wait for in check.mjs.
import test from 'node:test';
import assert from 'node:assert/strict';
import { Room, Lobby } from './room.js';

const sock = (p) => ({ p, got: [], deserializeAttachment() { return this.p; }, serializeAttachment(v) { this.p = v; }, send(m) { this.got.push(JSON.parse(m)); }, close(code) { this.closed = code; } });
const store = () => { const m = new Map(); return { get: async (k) => m.get(k), put: async (k, v) => { m.set(k, structuredClone(v)); } }; };
const lobbyIn = async (storage) => { let ready; const l = new Lobby({ storage, blockConcurrencyWhile: (f) => (ready = f()) }); await ready; return l; };
const rider = (id, j, at) => sock({ id, j, at, key: id, slot: j, name: id, race: 0, result: null, pub: true, code: 'abcd' });

test('a host who falls silent is let go, and the next rider can start', () => {
  const now = Date.now(), a = rider('ana', 0, now - 95000), b = rider('ben', 1, now - 60000), socks = [a, b], told = [];
  const room = new Room({ getWebSockets: () => socks, waitUntil() {} }, { LOBBY: { idFromName() {}, get: () => ({ fetch: async (_, o) => { told.push(JSON.parse(o.body)); } }) } });
  room.webSocketMessage(b, '{"t":"k"}');
  assert.equal(a.closed, 4002); assert.equal(b.closed, undefined, 'a tab in the background speaks once a minute, and stays'); assert.equal(b.got.at(-1).host, 'ben'); assert.equal(told.at(-1).players, 1);
  room.webSocketMessage(b, '{"t":"go"}'); assert.ok(b.p.race > now);
});

test('any rider keeps a public room on the list', () => {
  const now = Date.now(), a = rider('ana', 0, now), b = rider('ben', 1, now), told = [];
  const room = new Room({ getWebSockets: () => [a, b], waitUntil() {} }, { LOBBY: { idFromName() {}, get: () => ({ fetch: async (_, o) => { told.push(JSON.parse(o.body)); } }) } });
  room.webSocketMessage(b, '{"t":"k"}'); assert.equal(told.length, 1); room.webSocketMessage(a, '{"t":"k"}'); assert.equal(told.length, 1, 'but once in a while is enough');
});

test('the list of public rooms survives a rest', async () => {
  const storage = store(), post = (l, o) => l.fetch(new Request('https://lobby/', { method: 'POST', body: JSON.stringify(o) })), read = async (l) => (await l.fetch(new Request('https://lobby/'))).json();
  const one = await lobbyIn(storage); await post(one, { code: 'abcd', name: 'Ana', players: 2, racing: false });
  const two = await lobbyIn(storage); assert.equal((await read(two)).length, 1); await post(two, { code: 'abcd', players: 0 }); assert.equal((await read(await lobbyIn(storage))).length, 0);
});
