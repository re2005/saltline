// Saltline: music and sound, all synthesised. Nothing plays until start() is called from a click or key press.
(function (root) {
  'use strict';
  let ctx, master, music, noise, roll, rollGain, timer, next = 0, beat = 0, muted = false;
  const hz = (n) => 440 * 2 ** ((n - 69) / 12);

  const tone = (to, type, f0, f1, at, len, vol, attack = 0.005) => {
    const o = ctx.createOscillator(), g = ctx.createGain();
    o.type = type; o.frequency.setValueAtTime(f0, at); if (f1 !== f0) o.frequency.exponentialRampToValueAtTime(f1, at + len);
    g.gain.setValueAtTime(0.0001, at); g.gain.exponentialRampToValueAtTime(vol, at + attack); g.gain.exponentialRampToValueAtTime(0.0001, at + len);
    o.connect(g).connect(to); o.start(at); o.stop(at + len + 0.02);
  };
  const hiss = (to, type, f0, f1, at, len, vol, q = 0.8) => {
    const s = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain();
    s.buffer = noise; s.loop = true; f.type = type; f.Q.value = q; f.frequency.setValueAtTime(f0, at); f.frequency.exponentialRampToValueAtTime(f1, at + len);
    g.gain.setValueAtTime(vol, at); g.gain.exponentialRampToValueAtTime(0.0001, at + len);
    s.connect(f).connect(g).connect(to); s.start(at, Math.random()); s.stop(at + len + 0.02);
  };

  // An original sixteen-bar tune in E dorian. Chords are [root, ...chord tones]; the lead is steps into the scale.
  const SCALE = [0, 2, 3, 5, 7, 9, 10];
  const CHORDS = [[40, 64, 67, 71], [45, 64, 69, 73], [43, 62, 67, 71], [45, 61, 64, 69], [40, 64, 67, 74], [38, 62, 66, 69], [43, 62, 67, 71], [47, 63, 66, 69]];
  const LEAD = [
    [4, , , 5, , 4, , 2], [, 3, , 5, , , 7, ], [6, , 4, , 2, , 1, 2], [3, , , , , 2, 1, ], [4, , 7, , 8, , 7, 5], [, 6, , 5, , 3, , ], [4, 5, , 4, , 2, , 1], [1, , , , 3, , , ],
  ];
  const note = (k) => 64 + SCALE[((k % 7) + 7) % 7] + 12 * Math.floor(k / 7);
  const STEP = 60 / 148 / 2;
  const playStep = (n, at) => {
    const bar = (n >> 3) % 16, s = n & 7, ch = CHORDS[bar & 7], full = bar >= 4;
    tone(music, 'triangle', hz(ch[0] + [0, 0, 12, 0, 7, 0, 12, 7][s]), hz(ch[0] + [0, 0, 12, 0, 7, 0, 12, 7][s]), at, STEP * 0.95, 0.34);
    if (s % 2) for (const m of ch.slice(1)) tone(music, 'sawtooth', hz(m), hz(m), at, 0.09, 0.035);
    if (s === 0 || s === 5) tone(music, 'sine', 140, 42, at, 0.16, 0.6);
    if (s === 2 || s === 6) { hiss(music, 'bandpass', 1900, 1300, at, 0.13, 0.26); tone(music, 'triangle', 210, 150, at, 0.08, 0.16); }
    hiss(music, 'highpass', 8000, 9500, at, s % 2 ? 0.03 : 0.06, 0.07);
    const k = LEAD[bar & 7][s];
    if (full && k !== undefined) { const f = hz(note(k) + (bar >= 12 ? 12 : 0)); tone(music, 'square', f, f, at, STEP * 1.7, 0.055, 0.012); tone(music, 'sine', f * 2, f * 2, at, STEP * 2.4, 0.06, 0.004); }
    if (bar >= 8 && s % 2 === 0) { const f = hz(ch[1 + ((s / 2 + bar) % 3)] + 12); tone(music, 'sine', f, f, at, 0.28, 0.06); }
  };

  const start = () => {
    if (!ctx) {
      const AC = root.AudioContext || root.webkitAudioContext;
      if (!AC) return;
      ctx = new AC();
      master = ctx.createGain(); master.gain.value = muted ? 0 : 0.7;
      const squash = ctx.createDynamicsCompressor(); master.connect(squash).connect(ctx.destination);
      music = ctx.createGain(); music.gain.value = 0.42; music.connect(master);
      noise = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
      const d = noise.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
      roll = ctx.createBiquadFilter(); roll.type = 'bandpass'; roll.Q.value = 0.7; rollGain = ctx.createGain(); rollGain.gain.value = 0;
      const s = ctx.createBufferSource(); s.buffer = noise; s.loop = true; s.connect(roll).connect(rollGain).connect(master); s.start();
    }
    ctx.resume();
    clearInterval(timer);
    next = ctx.currentTime + 0.05;
    timer = setInterval(() => {
      if (next < ctx.currentTime - 0.5) next = ctx.currentTime;
      while (next < ctx.currentTime + 0.14) { playStep(beat++, next); next += STEP; }
    }, 40);
  };
  const pause = () => { clearInterval(timer); if (ctx) ctx.suspend(); };
  const restart = () => { beat = 0; };
  const wake = () => ctx?.resume();
  const setMuted = (m) => { muted = m; if (ctx) master.gain.setTargetAtTime(m ? 0 : 0.7, ctx.currentTime, 0.02); };
  const ride = (speed, rolling) => {
    if (!ctx) return;
    rollGain.gain.setTargetAtTime(rolling ? Math.min(0.13, speed * 0.008) : 0, ctx.currentTime, 0.04);
    roll.frequency.setTargetAtTime(180 + speed * 45, ctx.currentTime, 0.05);
  };
  const event = (e) => {
    if (!ctx) return;
    const t = ctx.currentTime + 0.001;
    if (e.type === 'hop') { tone(master, 'triangle', 210, 520, t, 0.14, 0.25); hiss(master, 'highpass', 1200, 3000, t, 0.07, 0.12); }
    if (e.type === 'land') { tone(master, 'sine', 130, 48, t, 0.16, Math.min(0.7, 0.2 + e.hard * 0.035)); hiss(master, 'lowpass', 1400, 300, t, 0.16, 0.3); }
    if (e.type === 'whoosh') hiss(master, 'bandpass', 500, 2600, t, 0.24, 0.35, 2);
    if (e.type === 'trick') tone(master, 'square', 880, 1320, t, 0.09, 0.07);
    if (e.type === 'score') [0, 4, 7, 12].slice(0, e.pts > 1500 ? 4 : e.pts > 500 ? 3 : 2).forEach((k, i) => tone(master, 'triangle', hz(76 + k), hz(76 + k), t + i * 0.07, 0.2, 0.2));
    if (e.type === 'score' && e.pts >= 1500 || e.type === 'finish') hiss(master, 'bandpass', 900, 1500, t, e.type === 'finish' ? 2.6 : 1.3, 0.3, 0.6);
    if (e.type === 'bail') { hiss(master, 'lowpass', 2400, 200, t, 0.4, 0.7); tone(master, 'sawtooth', 190, 52, t, 0.34, 0.22); for (const k of [0.16, 0.34, 0.5]) tone(master, 'square', 320 - k * 200, 150, t + k, 0.05, 0.1); }
    if (e.type === 'bail' && e.why === 'water') hiss(master, 'bandpass', 1800, 350, t + 0.05, 1.1, 0.8, 0.5);
    if (e.type === 'finish') [0, 4, 7, 12, 7, 12, 16].forEach((k, i) => tone(master, 'triangle', hz(71 + k), hz(71 + k), t + i * 0.12, 0.34, 0.24));
    if (e.type === 'timeup') [7, 3, 0].forEach((k, i) => tone(master, 'triangle', hz(60 + k), hz(60 + k), t + i * 0.2, 0.36, 0.26));
    if (e.type === 'tick') tone(master, 'square', 980, 980, t, 0.05, 0.08);
  };
  root.Sound = { start, wake, pause, restart, setMuted, ride, event };
})(globalThis);
