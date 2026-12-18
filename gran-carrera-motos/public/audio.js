// Música navideña sintetizada (villancicos de dominio público) y efectos de sonido con Web Audio
const NOTE = (n) => {
  const m = /^([A-G])(#|b)?(\d)$/.exec(n);
  const base = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 }[m[1]] + (m[2] === '#' ? 1 : m[2] === 'b' ? -1 : 0);
  const midi = (Number(m[3]) + 1) * 12 + base;
  return 440 * Math.pow(2, (midi - 69) / 12);
};

// Jingle Bells (James Lord Pierpont, 1857) — estribillo
const JINGLE = {
  bpm: 168, beatsPerBar: 4,
  melody: [
    ['E5', 1], ['E5', 1], ['E5', 2], ['E5', 1], ['E5', 1], ['E5', 2], ['E5', 1], ['G5', 1], ['C5', 1.5], ['D5', .5], ['E5', 4],
    ['F5', 1], ['F5', 1], ['F5', 1.5], ['F5', .5], ['F5', 1], ['E5', 1], ['E5', 1], ['E5', .5], ['E5', .5], ['E5', 1], ['D5', 1], ['D5', 1], ['E5', 1], ['D5', 2], ['G5', 2],
    ['E5', 1], ['E5', 1], ['E5', 2], ['E5', 1], ['E5', 1], ['E5', 2], ['E5', 1], ['G5', 1], ['C5', 1.5], ['D5', .5], ['E5', 4],
    ['F5', 1], ['F5', 1], ['F5', 1], ['F5', 1], ['F5', 1], ['E5', 1], ['E5', 1], ['E5', .5], ['E5', .5], ['G5', 1], ['G5', 1], ['F5', 1], ['D5', 1], ['C5', 4]
  ],
  bass: ['C3', 'C3', 'C3', 'C3', 'F3', 'C3', 'G3', 'G3', 'C3', 'C3', 'C3', 'C3', 'F3', 'C3', 'G3', 'C3']
};

// We Wish You a Merry Christmas (tradicional inglés)
const WEWISH = {
  bpm: 132, beatsPerBar: 3,
  melody: [
    ['C5', 1], ['C5', .5], ['D5', .5], ['C5', .5], ['B4', .5], ['A4', 1], ['A4', 1], ['A4', 1],
    ['D5', 1], ['D5', .5], ['E5', .5], ['D5', .5], ['C5', .5], ['B4', 1], ['G4', 1], ['G4', 1],
    ['E5', 1], ['E5', .5], ['F5', .5], ['E5', .5], ['D5', .5], ['C5', 1], ['A4', 1], ['G4', .5], ['G4', .5],
    ['A4', 1], ['D5', 1], ['B4', 1], ['C5', 2], ['G4', 1]
  ],
  pickup: 0,
  bass: ['C3', 'F3', 'D3', 'G3', 'C3', 'F3', 'G3', 'C3', 'C3']
};

export const SONGS = { jingle: JINGLE, wewish: WEWISH };

export class XmasAudio {
  constructor() { this.ctx = null; this.song = null; this.timer = null; this.lastHit = 0; this.enabled = false; }

  init() {
    if (this.ctx) { this.ctx.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    this.ctx = new AC();
    this.master = this.ctx.createGain(); this.master.gain.value = 0.8; this.master.connect(this.ctx.destination);
    this.music = this.ctx.createGain(); this.music.gain.value = 0.45; this.music.connect(this.master);
    this.sfxBus = this.ctx.createGain(); this.sfxBus.gain.value = 0.7; this.sfxBus.connect(this.master);
    // eco suave para sonido de campanas
    const delay = this.ctx.createDelay(); delay.delayTime.value = 0.22;
    const fb = this.ctx.createGain(); fb.gain.value = 0.25;
    delay.connect(fb); fb.connect(delay); delay.connect(this.music);
    this.echo = delay;
    const len = this.ctx.sampleRate; const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const ch = buf.getChannelData(0); for (let i = 0; i < len; i++) ch[i] = Math.random() * 2 - 1;
    this.noise = buf;
    this.enabled = true;
  }

  bell(f, t, dur, vol = 0.22, dest) {
    const c = this.ctx; dest = dest || this.music;
    const g = c.createGain(); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol, t + 0.005); g.gain.exponentialRampToValueAtTime(0.0008, t + Math.max(0.35, dur * 1.6));
    g.connect(dest); g.connect(this.echo);
    [[1, 1], [2.01, 0.35], [3.98, 0.12]].forEach(([m, a]) => {
      const o = c.createOscillator(); o.type = 'sine'; o.frequency.value = f * m;
      const og = c.createGain(); og.gain.value = a; o.connect(og); og.connect(g);
      o.start(t); o.stop(t + Math.max(0.4, dur * 1.7));
    });
  }
  bassNote(f, t, dur) {
    const c = this.ctx, o = c.createOscillator(), g = c.createGain();
    o.type = 'triangle'; o.frequency.value = f;
    g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(0.32, t + 0.01); g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    o.connect(g); g.connect(this.music); o.start(t); o.stop(t + dur + 0.05);
  }
  jingle(t, vol = 0.08) { // cascabeles
    const c = this.ctx, s = c.createBufferSource(); s.buffer = this.noise;
    const hp = c.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 7000;
    const g = c.createGain(); g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.09);
    s.connect(hp); hp.connect(g); g.connect(this.music); s.start(t, Math.random() * 0.5); s.stop(t + 0.1);
  }

  play(name, { loop = true, rate = 1 } = {}) {
    if (!this.ctx) return;
    this.stop();
    const song = SONGS[name]; const spb = 60 / (song.bpm * rate);
    this.song = name;
    let events = [], t = 0;
    for (const [n, b] of song.melody) { events.push({ t, kind: 'm', f: NOTE(n), d: b * spb }); t += b; }
    const total = t; const bars = Math.ceil(total / song.beatsPerBar);
    for (let i = 0; i < bars; i++) {
      const root = song.bass[i % song.bass.length];
      for (let k = 0; k < song.beatsPerBar; k++) events.push({ t: i * song.beatsPerBar + k, kind: k % 2 === 0 ? 'b' : 'c', f: NOTE(root) * (k % 2 === 0 ? 1 : 1.5), d: spb * 0.9 });
    }
    for (let x = 0; x < total; x += 0.5) events.push({ t: x, kind: 'j', v: x % 1 === 0 ? 0.09 : 0.05 });
    events.sort((a, b) => a.t - b.t);
    const lenSec = total * spb;
    let loopStart = this.ctx.currentTime + 0.1, idx = 0;
    const sched = () => {
      const now = this.ctx.currentTime;
      while (true) {
        if (idx >= events.length) { if (!loop) { this.timer && clearInterval(this.timer); this.timer = null; return; } idx = 0; loopStart += lenSec; }
        const e = events[idx]; const at = loopStart + e.t * spb;
        if (at > now + 0.25) break;
        if (at >= now - 0.05) {
          if (e.kind === 'm') this.bell(e.f, at, e.d);
          else if (e.kind === 'b' || e.kind === 'c') this.bassNote(e.f, at, e.d);
          else this.jingle(at, e.v);
        }
        idx++;
      }
    };
    this.timer = setInterval(sched, 60); sched();
  }
  stop() { if (this.timer) clearInterval(this.timer); this.timer = null; this.song = null; }

  sfx(type) {
    if (!this.ctx) return;
    const c = this.ctx, t = c.currentTime;
    const tone = (f, at, d, type = 'sine', vol = 0.3, f2) => {
      const o = c.createOscillator(), g = c.createGain(); o.type = type; o.frequency.setValueAtTime(f, at);
      if (f2) o.frequency.exponentialRampToValueAtTime(f2, at + d);
      g.gain.setValueAtTime(vol, at); g.gain.exponentialRampToValueAtTime(0.001, at + d);
      o.connect(g); g.connect(this.sfxBus); o.start(at); o.stop(at + d + 0.02);
    };
    const noise = (at, d, freq, vol = 0.4, type = 'lowpass') => {
      const s = c.createBufferSource(); s.buffer = this.noise; const f = c.createBiquadFilter(); f.type = type; f.frequency.value = freq;
      const g = c.createGain(); g.gain.setValueAtTime(vol, at); g.gain.exponentialRampToValueAtTime(0.001, at + d);
      s.connect(f); f.connect(g); g.connect(this.sfxBus); s.start(at); s.stop(at + d);
    };
    switch (type) {
      case 'beep': tone(660, t, 0.25, 'square', 0.15); break;
      case 'go': [523, 659, 784, 1047].forEach((f, i) => tone(f, t + i * 0.02, 0.8, 'square', 0.1)); break;
      case 'hit': if (t - this.lastHit < 0.12) return; this.lastHit = t; noise(t, 0.35, 900, 0.5); tone(160, t, 0.25, 'sine', 0.4, 60); break;
      case 'boost': tone(200, t, 0.6, 'sawtooth', 0.08, 900); noise(t, 0.6, 2500, 0.15, 'bandpass'); break;
      case 'pickup': [1047, 1319, 1568].forEach((f, i) => this.bell(f, t + i * 0.06, 0.3, 0.15, this.sfxBus)); break;
      case 'join': [784, 1047, 1319, 1568].forEach((f, i) => this.bell(f, t + i * 0.08, 0.3, 0.18, this.sfxBus)); break;
      case 'storm': noise(t, 2.5, 500, 0.25, 'bandpass'); break;
      case 'fanfare': [523, 659, 784, 1047, 784, 1047].forEach((f, i) => tone(f, t + i * 0.14, 0.35, 'square', 0.09)); break;
      case 'drum': for (let i = 0; i < 24; i++) noise(t + i * 0.08, 0.07, 300, 0.3 * (0.5 + i / 48)); break;
    }
  }
}
