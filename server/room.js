// Saltline's rooms, on Cloudflare: up to four riders each. A room seats them, starts everyone together and passes each ride on to
// the others. What it knows is kept on the connections themselves, so it is gone when the last rider leaves.
// shortcut: scores and names are whatever a browser sends; add checks here if strangers start to cheat or misbehave
const SEATS = 4, COUNT = 3500, RIDE = 100000, GRACE = 10000, NUMBERS = 32;
const SILENT = 90000, AWAY = 120000; // ms: a tab in the background speaks once a minute, so anyone silent for longer is gone; whoever drops out has AWAY to come back
const lobby = (env) => env.LOBBY.get(env.LOBBY.idFromName('lobby')), finite = (v, hi) => (Number.isFinite(v) ? Math.max(0, Math.min(hi, v)) : 0);
const clean = (n) => [...(typeof n === 'string' ? n : '').replace(/[\p{C}\u2028\u2029]/gu, '').trim()].slice(0, 12).join('') || 'Rider';

export class Room {
  constructor(state, env) { this.state = state; this.env = env; this.left = new Map(); this.told = 0; } // left: riders whose line dropped, by key
  // shortcut: `left` is in memory, so a room that rested or was redeployed meanwhile forgets them; move it to storage if that ever hurts
  // Everyone here, longest first. p: what the room knows about them.
  people() { return this.state.getWebSockets().map((ws) => ({ ws, p: ws.deserializeAttachment() })).filter((o) => o.p && !o.p.gone).sort((a, b) => a.p.j - b.p.j || (a.p.id < b.p.id ? -1 : 1)); }
  keep(ws, p) { ws.serializeAttachment(p); }
  send(ws, m) { try { ws.send(JSON.stringify(m)); } catch { /* just closed: its own close event tidies up */ } }
  racing(all) { const now = Date.now(); return all.some(({ p }) => p.race && !p.result && now < p.race + RIDE + GRACE); }
  async fetch(req) {
    if (req.headers.get('Upgrade') !== 'websocket') return new Response('expected websocket', { status: 426 });
    const q = new URL(req.url).searchParams, key = (q.get('k') || '').slice(0, 20), all = this.people(), now = Date.now(), old = key && all.find((o) => o.p.key === key), rest = all.filter((o) => o !== old);
    const [client, server] = Object.values(new WebSocketPair());
    if (rest.length >= SEATS) { server.accept(); server.close(4000, 'full'); return new Response(null, { status: 101, webSocket: client }); }
    this.state.acceptWebSocket(server);
    // Whoever opens an empty room decides if it is public; everyone after that goes along, so a guest cannot put a private room on the list.
    for (const [k, p] of this.left) if (now - p.at > AWAY) this.left.delete(k);
    const was = old ? old.p : this.left.get(key), free = [0, 1, 2, 3].filter((i) => !rest.some((o) => o.p.slot === i)); this.left.delete(key);
    const fresh = { id: crypto.randomUUID().slice(0, 8), j: now, name: 'Rider', race: 0, result: null, pub: q.get('pub') === '1', code: roomCode(req.url), key };
    this.keep(server, { ...fresh, ...was, at: now, slot: free.includes(was?.slot) ? was.slot : free[0], ...(all.length && { pub: all[0].p.pub }) });
    if (old) { this.keep(old.ws, { gone: true }); old.ws.close(4001, 'elsewhere'); }
    this.roster(); return new Response(null, { status: 101, webSocket: client });
  }
  // Tells everyone who is here, who starts the race, and how each did. `now` is this server's clock, which race times are in.
  roster() {
    const all = this.people(), now = Date.now(); if (!all.length) return;
    const riders = all.map(({ p }) => ({ id: p.id, slot: p.slot, name: p.name, race: p.race, result: p.result }));
    for (const { ws, p } of all) this.send(ws, { t: 'r', you: p.id, host: all[0].p.id, pub: p.pub, now, riders });
    this.tell(all);
  }
  tell(all, players = all.length) {
    const { pub, code, name } = all[0].p; if (!pub) return; this.told = Date.now();
    this.state.waitUntil(lobby(this.env).fetch('https://lobby/', { method: 'POST', body: JSON.stringify({ code, name, players, racing: this.racing(all) }) }).catch(() => {}));
  }
  webSocketMessage(ws, data) {
    const p = ws.deserializeAttachment(); if (!p || p.gone || typeof data !== 'string' || data.length > 1024) return;
    let m; try { m = JSON.parse(data); } catch { return; }
    if (Array.isArray(m)) { // a moment of someone's ride
      if (!p.race || m[1] !== p.race || m.length > NUMBERS || !m.every(Number.isFinite)) return;
      for (const o of this.people()) if (o.ws !== ws) this.send(o.ws, { t: 's', id: p.id, s: m });
      return;
    }
    if (m?.t === 'n') this.keep(ws, { ...p, name: clean(m.n) });
    else if (m?.t === 'f' && p.race && m.race === p.race && !p.result) this.keep(ws, { ...p, result: { score: Math.round(finite(m.score, 1e6)), left: Math.round(finite(m.left, 100) * 10) / 10 } });
    else if (m?.t === 'go') {
      const all = this.people(); if (all[0].ws !== ws || this.racing(all)) return;
      const race = Date.now() + COUNT; for (const o of all) this.keep(o.ws, { ...o.p, race, result: null });
    } else if (m?.t === 'k') {
      const now = Date.now(); this.keep(ws, { ...p, at: now }); const all = this.people(), quiet = all.filter((o) => now - o.p.at > SILENT);
      if (!quiet.length) { if (now - this.told > 25000) this.tell(all); return; }
      for (const o of quiet) { this.drop(o.ws, o.p); o.ws.close(4002, 'silent'); }
    } else return;
    this.roster();
  }
  drop(ws, p) { if (p.key) this.left.set(p.key, { ...p, at: Date.now() }); this.keep(ws, { gone: true }); }
  webSocketClose(ws, code) {
    try { ws.close(); } catch { /* already shut */ } // the answer the browser waits for before it says the line is gone
    const p = ws.deserializeAttachment(); if (!p || p.gone) return;
    if (code === 1005) this.keep(ws, { gone: true }); else this.drop(ws, p); // 1005: closed without a reason, which is what Leave does; a reload or a dropped line has one
    if (this.people().length) this.roster(); else this.tell([{ p }], 0);
  }
  webSocketError(ws) { this.webSocketClose(ws); }
}

// The list of public rooms. Each room reports itself (POST), anyone may read it (GET), and one that falls silent drops off.
export class Lobby {
  constructor(state) { this.state = state; state.blockConcurrencyWhile(async () => { this.rooms = (await state.storage.get('rooms')) || new Map(); }); }
  async fetch(req) {
    const now = Date.now(); for (const [k, r] of this.rooms) if (now - r.at > SILENT) this.rooms.delete(k);
    if (req.method === 'POST') { // only a Room gets here: the Worker below passes on nothing but a GET
      const r = await req.json(); if (!r.players) this.rooms.delete(r.code); else if (this.rooms.has(r.code) || this.rooms.size < 50) this.rooms.set(r.code, { ...r, at: now });
      await this.state.storage.put('rooms', this.rooms); return new Response(null, { status: 204 });
    }
    return Response.json([...this.rooms.values()].map(({ at, ...r }) => r), { headers: { 'cache-control': 'no-store' } });
  }
}

const roomCode = (url) => (new URL(url).searchParams.get('r') || '').replace(/[^a-z0-9]/g, '').slice(0, 8);
export default {
  fetch(req, env) {
    const { pathname } = new URL(req.url), code = roomCode(req.url);
    if (pathname === '/ws') return code ? env.ROOM.get(env.ROOM.idFromName(code)).fetch(req) : new Response('no room', { status: 400 });
    if (pathname === '/rooms') return lobby(env).fetch('https://lobby/');
    return env.ASSETS.fetch(req);
  },
};
