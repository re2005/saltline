'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const S = require('./sim.js');
const Net = require('./net.js');

// Just enough of a page for party.js: elements that hold text and children, and a room we speak for.
const node = () => {
  let text = ''; const e = { style: {}, hidden: false, children: [], writes: 0, setAttribute() {}, closest: () => null };
  return Object.defineProperties(Object.assign(e, { append(...k) { e.children.push(...k); }, replaceChildren(...k) { e.writes++; text = ''; e.children = k; } }), {
    textContent: { get: () => text + e.children.map((c) => c.textContent).join(' '), set: (t) => { e.writes++; text = String(t); e.children = []; } },
    innerHTML: { get: () => e.children.map((c) => `<${c.className || ''} ${JSON.stringify(c.style)}>${c.textContent}${c.innerHTML}`).join('') },
  });
};
const ids = {}, $ = (id) => (ids[id] ||= node()), every = [], lines = []; let run = S.newRun();
Object.assign(globalThis, {
  Sim: S, Draw: { ready: true, dress() {} }, document: { hidden: false, getElementById: $, createElement: node }, innerWidth: 1000, location: { hash: '', pathname: '/', search: '' }, history: { replaceState() {} }, addEventListener() {},
  setInterval: (f) => every.push(f), Net: { ...Net, join: (code, pub, name, on) => { const line = { code, pub, on, said: [], say: (m) => line.said.push(m), leave() {} }; lines.push(line); return line; } },
});
require('./party.js');
Party.init({ show: (m) => { for (const k of ['rooms', 'room']) $(k).hidden = m !== k; }, start() {}, rest() {}, advance() {}, run: () => run, steps: () => 0, onTrack: () => true });
const RACE = 1798821075594, rider = (id, slot, o) => ({ id, slot, name: id, race: 0, result: null, ...o }), room = (now, ...riders) => ({ t: 'r', you: 'Ben', host: 'Ben', pub: false, now, riders });
const enter = () => { $('openPrivate').onclick(); return lines.at(-1); };

test('the winner stays the winner after leaving the room', () => {
  const { on } = enter(), ben = rider('Ben', 1, { race: RACE, result: { score: 100, left: 5 } }), ana = rider('Ana', 0, { race: RACE, result: { score: 900, left: 3 } });
  on(room(RACE + 90000, ben, ana)); assert.equal($('roomTitle').textContent, 'Ana wins');
  on(room(RACE + 95000, ben)); assert.equal($('roomTitle').textContent, 'Ana wins'); assert.match($('seats').textContent, /Ana.*900/);
  on(room(RACE + 96000, ben, rider('C', 0), rider('D', 2), rider('E', 3))); for (const n of ['Ana', 'Ben', 'C', 'D', 'E']) assert.match($('seats').textContent, new RegExp(n), 'nobody present is cut off');
  on(room(RACE + 99000, { ...ben, race: RACE + 102000, result: null })); assert.doesNotMatch($('seats').textContent, /Ana/, 'the next ride starts with a clean list');
});

test('a rival nobody has heard from waits at the start only while the race is starting', () => {
  const { on } = enter(), both = [rider('Ben', 1, { race: RACE }), rider('Ana', 0, { race: RACE })];
  on(room(RACE - 2000, ...both)); assert.equal(Party.rivals()[0].run.x, S.newRun().x);
  on(room(RACE + 30000, ...both)); assert.deepEqual(Party.rivals(), [], 'back after a dropped line, in the middle of the ride');
});

test('a result is sent once', () => {
  const line = enter(); line.on(room(RACE, rider('Ben', 1, { race: RACE }))); const r = { ...S.newRun(), state: 'done', score: 700, clock: 9 };
  Party.done(r); Party.done({ ...r, score: 800 }); assert.deepEqual(line.said, [{ t: 'f', race: RACE, score: 700, left: 9 }]);
});

test('a screen where nothing changes is left alone, so a screen reader can read it', () => {
  enter().on(room(RACE, rider('Ben', 1), rider('Ana', 0))); const sum = () => ['seats', 'roomTitle', 'roomKind', 'roomNote'].map((k) => $(k).writes).join();
  const before = sum(); lines.at(-1).on(room(RACE + 300, rider('Ben', 1), rider('Ana', 0))); assert.equal(sum(), before);
});

test('a public room that empties just before you join stays public, and a hidden page does not ask for the list', async () => {
  let asked = 0; globalThis.fetch = async () => { asked++; return { json: async () => [{ code: 'abcd', name: 'Ana', players: 1 }] }; };
  $('together').onclick(); await new Promise((r) => setTimeout(r, 5)); const look = every.at(-1);
  document.hidden = true; look(); assert.equal(asked, 1); document.hidden = false; look(); assert.equal(asked, 2);
  $('list').children[0].children[0].onclick(); assert.deepEqual([lines.at(-1).code, lines.at(-1).pub], ['abcd', true]);
});

test('a rider joins only once their view is built, and not at all after leaving', async () => {
  const n = lines.length, wait = () => new Promise((r) => setTimeout(r, 250)); Draw.ready = false;
  $('openPrivate').onclick(); $('leave').onclick(); $('openPrivate').onclick(); assert.equal(lines.length, n); Draw.ready = true; await wait(); assert.equal(lines.length, n + 1);
});
