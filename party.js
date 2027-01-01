// Saltline: rooms of up to four. Who is here, the shared start, the standings, and the screens for them.
(function (root) {
  'use strict';
  const { SEATS, pack, replay, join } = root.Net, S = root.Sim, $ = (id) => document.getElementById(id), now = () => performance.now() / 1000, fmt = (n) => Math.round(n).toLocaleString('en-US');
  const CODE = /^[a-z0-9]{4,8}$/, SPAN = 110; // SPAN: seconds after which a ride is over for sure, as in server/room.js
  const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text !== undefined) e.textContent = text; return e; };
  const put = (id, text) => { if ($(id).textContent !== text) $(id).textContent = text; }; // a screen reader starts over at every write
  const and = (names) => (names.length > 1 ? `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}` : names[0]);
  let game, line = null, code = '', room = null, heard = 0, lost = false, note = '', race = 0, result = null, plays = new Map(), past = new Map(), name = '', poll = 0, wait = 0, shown = 0; // past: results of riders who have left since. room: the last word from the room, heard: when. race: the one I ride

  const me = () => room.riders.find((r) => r.id === room.you), host = () => room.riders.find((r) => r.id === room.host);
  const riding = (r) => r.race > 0 && !r.result && room.now / 1000 + now() - heard < r.race / 1000 + SPAN;
  const play = (r) => { let p = plays.get(r.id); if (!p || p.race !== r.race) plays.set(r.id, p = { race: r.race, ...replay() }); return p; };
  const scoreOf = (r) => (r.result ? r.result.score : r.id === room.you ? (r.race === race ? game.run().score : 0) : play(r).at(now())?.score || 0);
  const newest = () => Math.max(...room.riders.map((r) => r.race));
  const standings = () => [...room.riders, ...[...past.values()].filter((o) => !room.riders.some((r) => r.id === o.id))].filter((r) => r.race && r.race === newest()).map((r) => ({ r, score: scoreOf(r) })).sort((a, b) => b.score - a.score || (b.r.result?.left || 0) - (a.r.result?.left || 0));
  const dot = (slot) => { const i = el('i', 'dot'); i.style.background = SEATS[slot].css; return i; };

  // ---- The room's screen ----------------------------------------------------------------------------------
  const draw = () => {
    if (!code) return;
    const list = room ? standings() : [], busy = room ? room.riders.filter(riding) : [], over = list.length > 0 && !busy.length, boss = room && room.host === room.you, mine = room && me();
    put('roomTitle', over ? (list[0].r.id === room.you ? 'You win!' : `${list[0].r.name} wins`) : mine?.result ? S.rank(mine.result.score).name : !room || boss ? 'Your room' : `${host().name}'s room`);
    put('roomKind', !room ? '' : room.pub ? 'Public: listed for anyone to join.' : 'Private: only people with the link can join.');
    const order = list.map((s) => s.r).concat(room ? room.riders.filter((r) => !list.some((s) => s.r === r)) : []);
    const rows = el('ol'); rows.append(...Array.from({ length: Math.max(4, order.length) }, (_, i) => {
      const r = order[i], li = el('li', r ? '' : 'free'); if (!r) { li.append(el('i', 'dot'), el('span', '', 'Free seat')); return li; }
      const s = list[i];
      li.append(dot(r.slot), el('span', '', r.name + (r.id === room.you ? ' (you)' : '')), el('small', '', r.result ? (r.result.left ? `${r.result.left.toFixed(1)} s left` : 'Out of time') : riding(r) ? 'Riding' : r.id === room.host ? 'Host' : ''), el('b', '', s ? fmt(s.score) : '')); return li;
    })); if (rows.innerHTML !== $('seats').innerHTML) $('seats').replaceChildren(...rows.children);
    put('roomNote', note || (lost ? 'The connection dropped. Trying again…' : !room ? 'Opening the room…' : busy.length ? `${and(busy.map((r) => r.name))} ${busy.length > 1 ? 'are' : 'is'} still riding.${mine.race ? '' : ' You join the next ride.'}`
      : !boss ? `Waiting for ${host().name} to start.` : room.riders.length < 2 ? 'Send the link to up to three friends.' : 'Start when everyone is here.'));
    $('go').hidden = !boss || lost; $('go').disabled = busy.length > 0; $('go').textContent = over ? 'Ride again' : 'Start'; $('invite').hidden = !!note;
  };
  const board = () => { // during the ride: points so far, and a dot for everyone on the course
    const list = race && room ? standings() : [];
    $('board').replaceChildren(...(list.length > 1 ? list.map(({ r, score }) => { const li = el('li', r.id === room.you ? 'you' : ''); li.append(dot(r.slot), el('span', '', r.name), el('b', '', fmt(score))); return li; }) : []));
  };

  // ---- Coming and going -----------------------------------------------------------------------------------
  const on = (m) => {
    if (m.t === 's') { const r = room?.riders.find((k) => k.id === m.id); if (r && Array.isArray(m.s) && m.s[1] === r.race) play(r).add(m.s, now()); return; }
    if (m.t === 'full' || m.t === 'elsewhere') { const why = m.t === 'full' ? 'That room is full: four riders is the limit.' : 'This room is open in another tab.'; drop(); note = why; rooms(); return; }
    if (m.t === 'lost') { lost = true; draw(); return; }
    if (m.t !== 'r' || !Array.isArray(m.riders)) return;
    room = m; heard = now(); lost = false; const mine = me(); for (const id of plays.keys()) if (!m.riders.some((r) => r.id === id)) plays.delete(id);
    for (const [id, r] of past) if (r.race !== newest()) past.delete(id);
    for (const r of m.riders) if (r.result) past.set(r.id, r);
    root.Draw.dress(mine.slot); $('dot').style.background = SEATS[mine.slot].css;
    if (mine.race && mine.race !== race && !mine.result) { race = mine.race; result = null; game.start(heard + (race - m.now) / 1000); }
    else if (result && mine.race === race && !mine.result) line.say({ t: 'f', race, ...result }); // said while the line was down
    draw();
  };
  const drop = () => { clearTimeout(wait); line?.leave(); line = room = result = null; race = 0; code = note = ''; lost = false; plays.clear(); past.clear(); $('board').replaceChildren(); history.replaceState(null, '', location.pathname + location.search); root.Draw.dress(0); $('dot').style.background = ''; game.rest(); };
  const open = (c, pub) => { if (root.Draw.ready === false) wait = setTimeout(() => open(c, pub), 100); else line = join(c, pub, () => name, on); }; // not before the view is built, or the race could start without them
  const enter = (c, pub) => { if (code) drop(); clearInterval(poll); note = ''; code = c; history.replaceState(null, '', '#' + c); open(c, pub); game.show('room'); draw(); };
  const leave = () => { drop(); game.show('title'); };
  const rooms = () => { // the list of public rooms
    clearInterval(poll); game.show('rooms'); $('roomsNote').textContent = note; note = '';
    const look = () => fetch('/rooms').then((r) => r.json()).then((list) => {
      $('list').replaceChildren(...list.filter((r) => r && CODE.test(r.code)).map((r) => { const li = el('li'), b = el('button', '', `${r.name}'s room`), full = r.players >= SEATS.length; b.type = 'button'; b.disabled = full; b.onclick = () => enter(r.code, true); b.append(el('small', '', full ? 'Full' : `${r.players} of 4${r.racing ? ', riding' : ''}`)); li.append(b); return li; }));
      if (!list.length) $('list').replaceChildren(el('li', 'free', 'No public rooms right now.'));
    }).catch(() => $('list').replaceChildren(el('li', 'free', 'The rooms cannot be reached right now.')));
    look(); poll = setInterval(() => ($('rooms').hidden ? clearInterval(poll) : document.hidden || document.activeElement?.closest('#list') || look()), 3000); // never swap a button from under someone's finger or focus
  };
  const fresh = () => [...crypto.getRandomValues(new Uint8Array(8))].map((v) => (v % 36).toString(36)).join('');

  // ---- What the game asks for, every frame ------------------------------------------------------------------
  const parked = [0, 1, 2].map((i) => ({ ...S.newRun(), x: 1.4 - 1.6 * i })), tags = SEATS.map((s) => { const t = el('div', 'tag'); t.style.borderColor = s.css; return t; }), dots = SEATS.map((s) => { const i = el('i'); i.style.background = s.css; return i; });
  const rivals = () => {
    if (!room) return []; const starting = room.now / 1000 + now() - heard < race / 1000 + 2; // no news yet is normal then; later it is someone whose line dropped
    return room.riders.filter((r) => r.id !== room.you).map((r, i) => ({ slot: r.slot, name: r.name, run: race && r.race === race ? play(r).at(now()) || (starting ? S.newRun() : null) : riding(r) ? null : race ? null : parked[i] })).filter((q) => q.run);
  };
  const label = (list) => { // once the view has said where everyone is on the screen
    for (const [i, t] of tags.entries()) {
      const k = list.findIndex((q) => q.slot === i), q = list[k], w = q?.tag && q.tag.x > 0 && q.tag.x < innerWidth; t.hidden = !w; dots[i].hidden = !q || !race; if (!q) continue;
      dots[i].style.left = `${Math.min(100, (q.run.x / S.FINISH) * 100)}%`; if (w) { if (t.textContent !== q.name) t.textContent = q.name; t.style.transform = `translate(${q.tag.x.toFixed(1)}px,${(q.tag.y - 20 * k).toFixed(1)}px) translate(-50%,-100%)`; }
    }
    if (now() - shown > 0.25) { shown = now(); if (race) board(); if (!$('room').hidden) draw(); }
  };
  const done = (r) => { if (!race || result) return; result = { score: r.score, left: r.state === 'done' ? r.clock : 0 }; line.say({ t: 'f', race, ...result }); };

  const init = (g) => {
    game = g; try { name = localStorage.getItem('saltline.name') || ''; } catch { /* private mode */ }
    $('tags').append(...tags); $('dots').append(...dots); for (const t of [...tags, ...dots]) t.hidden = true;
    $('name').value = name; $('name').onchange = () => { name = $('name').value.trim(); try { localStorage.setItem('saltline.name', name); } catch { /* private mode */ } line?.say({ t: 'n', n: name }); };
    $('together').onclick = rooms; $('openPrivate').onclick = () => enter(fresh(), false); $('openPublic').onclick = () => enter(fresh(), true); $('roomsBack').onclick = () => { clearInterval(poll); game.show('title'); };
    $('go').onclick = () => line?.say({ t: 'go' }); $('leave').onclick = $('quit').onclick = $('menu').onclick = leave;
    $('invite').onclick = () => navigator.clipboard.writeText(location.href).then(() => { $('invite').textContent = 'Link copied'; setTimeout(() => { $('invite').textContent = 'Copy invite link'; }, 2000); }, () => prompt('Send this link to your friends', location.href));
    setInterval(() => { if (!race) return; game.advance(); const n = game.steps(); if (n > 0 && game.onTrack()) line?.say(pack(game.run(), n, race)); }, 80); // on a timer, so a tab in the background keeps its place in the race
    const follow = () => { const c = location.hash.slice(1); if (c === code) return; if (CODE.test(c)) enter(c); else if (code) leave(); };
    addEventListener('hashchange', follow); follow();
  };
  root.Party = { init, rivals, label, done, get racing() { return race > 0; } };
})(globalThis);
