// Saltline: the loop, the controls and the menus.
{
  const S = Sim, $ = (id) => document.getElementById(id), fmt = (n) => Math.round(n).toLocaleString('en-US');
  const store = { get: (k) => { try { return localStorage.getItem(k); } catch { return null; } }, set: (k, v) => { try { localStorage.setItem(k, v); } catch { /* private mode: nothing is remembered */ } } };
  const calmQuery = matchMedia('(prefers-reduced-motion: reduce)'), touch = matchMedia('(pointer: coarse)').matches;
  const KEYS = { ArrowRight: 'go', KeyD: 'go', ArrowLeft: 'brake', KeyA: 'brake', ArrowUp: 'up', KeyW: 'up', ArrowDown: 'down', KeyS: 'down', Space: 'hop', KeyZ: 'bars', KeyJ: 'bars', KeyX: 'whip', KeyK: 'whip', KeyC: 'super', KeyL: 'super' };
  const CRASH = { crate: 'Crated', log: 'Logged off', pots: 'Potted', water: 'In the drink', wall: 'Short of the bank', loop: 'Looped out', trick: 'Not finished', angle: 'Wrong way up' };

  let mode = 'title', run = S.newRun(), prev = { x: run.x, y: run.y, ang: 0 }, acc = 0, last = 0, endT = 0, callT = 0, second = 0, muted = store.get('saltline.muted') === '1', best = Number(store.get('saltline.bmx.best')) || 0;
  const held = { go: false, brake: false, up: false, down: false }, keys = new Set(); // keys: what is physically down, kept through a pause
  let press = { hop: false, trick: null };

  const call = (big, small = '', secs = 1.5) => {
    const el = $('call'), a = document.createElement('strong'), b = document.createElement('span');
    a.textContent = big; b.textContent = small; el.replaceChildren(a, b); callT = secs;
    el.classList.remove('pop'); void el.offsetWidth; el.classList.add('pop');
  };
  const show = (m) => {
    mode = m;
    $('title').hidden = m !== 'title'; $('paused').hidden = m !== 'paused'; $('done').hidden = m !== 'done';
    $('hud').hidden = m === 'title' || m === 'done'; $('pads').hidden = m !== 'ride'; $('pause').hidden = m !== 'ride';
    document.body.classList.toggle('touch', m === 'ride');
    const focus = { title: 'start', paused: 'resume', done: 'again' }[m];
    if (focus) { if (document.hasFocus()) $(focus).focus({ preventScroll: true }); } else document.activeElement?.blur();
  };
  const letGo = () => { for (const k in held) held[k] = keys.has(k); press = { hop: false, trick: null }; document.querySelectorAll('.pads .on').forEach((b) => b.classList.remove('on')); };
  const begin = () => {
    run = S.newRun(); prev = { x: run.x, y: run.y, ang: 0 }; acc = 0; second = 0; letGo();
    Draw.reset(); Sound.restart(); Sound.start(); show('ride'); call('Ride!', touch ? '' : 'Hold → to pedal', 2);
  };
  const pause = () => { if (mode !== 'ride') return; letGo(); Sound.pause(); show('paused'); };
  const resume = () => { Sound.start(); show('ride'); };
  const finish = () => {
    const done = run.state === 'done', b = run.bonus || { time: 0, clean: 0 };
    $('rank').textContent = S.rank(run.score).name;
    $('verdict').textContent = (done ? `Finished with ${run.clock.toFixed(1)} seconds left.` : `Out of time, ${fmt(S.FINISH - run.x)} m from the finish.`) + (run.score > best ? ' That is your best score.' : ` Your best is ${fmt(best)}.`);
    $('rTricks').textContent = fmt(run.score - b.time - b.clean); $('rTime').textContent = fmt(b.time); $('rClean').textContent = fmt(b.clean);
    $('rBest').textContent = run.best ? fmt(run.best.pts) : '0'; $('rTotal').textContent = fmt(run.score);
    if (run.score > best) store.set('saltline.bmx.best', String(best = run.score));
    Sound.pause(); show('done');
  };

  const handle = (e) => {
    Draw.event(e, run); Sound.event(e);
    if (e.type === 'score') call(e.label, e.mult > 1 ? `${fmt(e.pts / e.mult)} × ${e.mult} = ${fmt(e.pts)}` : `+${fmt(e.pts)}`);
    if (e.type === 'bail') call(CRASH[e.why], '', 1.7);
    if (e.type === 'finish') call('Finished!', `${run.clock.toFixed(1)} seconds left`, 3);
    if (e.type === 'timeup') call('Out of time', '', 3);
  };
  const tick = (now) => {
    requestAnimationFrame(tick);
    const dt = mode === 'paused' || Draw.ready === false ? 0 : Math.min(0.1, (now - last) / 1000 || 0); last = now;
    if (mode === 'ride') {
      for (acc += dt; acc >= S.STEP; acc -= S.STEP) {
        prev = { x: run.x, y: run.y, ang: run.ang };
        S.step(run, { ...held, go: held.go || (touch && !held.brake), ...press });
        press = { hop: false, trick: null };
        run.events.forEach(handle);
      }
      endT = run.state === 'done' || run.state === 'timeup' ? endT + dt : 0;
      const s = Math.ceil(run.clock), low = s <= 10 && run.state !== 'done';
      if (low && s !== second && s > 0) Sound.event({ type: 'tick' });
      second = s;
      $('clock').textContent = run.clock.toFixed(1); $('clock').classList.toggle('low', low);
      $('score').textContent = fmt(run.score); $('dot').style.left = `${Math.min(100, (run.x / S.FINISH) * 100)}%`;
      if (callT > 0 && (callT -= dt) <= 0) $('call').replaceChildren();
      Sound.ride(run.v, !run.air && run.state === 'ride');
      if (endT > 2.6) finish();
    }
    const k = Math.abs(run.x - prev.x) > 1 ? 1 : acc / S.STEP, mixIn = (a, b) => a + (b - a) * k;
    Draw.frame(run, { x: mixIn(prev.x, run.x), y: mixIn(prev.y, run.y), ang: Math.abs(run.ang - prev.ang) > 1 ? run.ang : mixIn(prev.ang, run.ang) }, dt, { title: mode === 'title', calm: calmQuery.matches, brake: held.brake });
  };

  const setMuted = (m) => { muted = m; store.set('saltline.muted', m ? '1' : '0'); Sound.setMuted(m); $('mute').textContent = m ? 'Sound off' : 'Sound on'; $('mute').setAttribute('aria-pressed', String(m)); };
  const act = (a, on) => { if (a in held) held[a] = on; else if (on) { if (a === 'hop') press.hop = true; else press.trick = a; } };

  addEventListener('keydown', (e) => {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.code === 'KeyM' && !e.repeat) return setMuted(!muted);
    if ((e.code === 'Escape' || e.code === 'KeyP') && !e.repeat) return mode === 'paused' ? resume() : pause();
    if (KEYS[e.code] in held) keys.add(KEYS[e.code]);
    if (mode !== 'ride' || !KEYS[e.code]) return;
    e.preventDefault();
    if (!e.repeat) act(KEYS[e.code], true);
  });
  addEventListener('keyup', (e) => { if (KEYS[e.code]) { keys.delete(KEYS[e.code]); act(KEYS[e.code], false); } });
  for (const b of document.querySelectorAll('.pads button')) {
    const a = b.dataset.hold || b.dataset.trick || 'hop', off = () => { b.classList.remove('on'); act(a, false); };
    b.addEventListener('pointerdown', (e) => { e.preventDefault(); b.setPointerCapture(e.pointerId); b.classList.add('on'); act(a, true); });
    b.addEventListener('pointerup', off); b.addEventListener('pointercancel', off); b.addEventListener('contextmenu', (e) => e.preventDefault());
  }
  $('start').onclick = $('again').onclick = $('restart').onclick = begin;
  $('resume').onclick = resume; $('pause').onclick = pause; $('mute').onclick = () => setMuted(!muted);
  const away = () => { keys.clear(); pause(); };
  addEventListener('blur', away); addEventListener('webglcontextlost', away, true); document.addEventListener('visibilitychange', () => { if (document.hidden) away(); });
  // Paused by clicking elsewhere: take focus only once the player is back, never from the page around the game.
  addEventListener('focus', () => { if (mode === 'paused') $('resume').focus({ preventScroll: true }); });
  addEventListener('resize', Draw.resize);

  Draw.init($('view'), $('film')); setMuted(muted); show('title'); requestAnimationFrame(tick);
}
