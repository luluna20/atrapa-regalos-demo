'use strict';
// Gran Carrera Navideña de Motos — servidor
// Guarda participantes, la exclusión secreta y hace el sorteo del ganador. El TV nunca recibe la exclusión.
const path = require('path');
const fs = require('fs');
const os = require('os');
const http = require('http');
const crypto = require('crypto');
const express = require('express');
const { Server } = require('socket.io');

const PORT = Number(process.env.PORT) || 3000;
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || 'navidad2026';
const DATA_DIR = process.env.DATA_DIR || path.join(__dirname, 'data');
const MAX = 15;

const app = express();
const server = http.createServer(app);
const io = new Server(server, { maxHttpBufferSize: 2e6 });
const pub = path.join(__dirname, 'public');
app.get('/', (req, res) => res.redirect('/tv'));
app.get('/tv', (req, res) => res.sendFile(path.join(pub, 'tv.html')));
app.get('/jefe', (req, res) => res.sendFile(path.join(pub, 'admin.html')));
app.get('/favicon.ico', (req, res) => res.status(204).end());
app.use(express.static(pub, { index: false }));

// ───────── datos ─────────
let participants = [];   // {id, name, face}
let excludedId = null;   // SECRETO: solo vive aquí y en data/secret.json
function load() {
  try { participants = JSON.parse(fs.readFileSync(path.join(DATA_DIR, 'participants.json'), 'utf8')); } catch (e) {}
  try { excludedId = JSON.parse(fs.readFileSync(path.join(DATA_DIR, 'secret.json'), 'utf8')).excludedId || null; } catch (e) {}
  if (excludedId && !participants.some(p => p.id === excludedId)) excludedId = null;
}
let saveT = null;
function save() {
  clearTimeout(saveT);
  saveT = setTimeout(() => {
    try {
      fs.mkdirSync(DATA_DIR, { recursive: true });
      fs.writeFileSync(path.join(DATA_DIR, 'participants.json'), JSON.stringify(participants));
      fs.writeFileSync(path.join(DATA_DIR, 'secret.json'), JSON.stringify({ excludedId }));
    } catch (e) { console.error('No se pudo guardar:', e.message); }
  }, 300);
}
const publicList = () => participants.map(p => ({ id: p.id, name: p.name, face: p.face || '' }));

// ───────── carrera ─────────
let phase = 'lobby';     // lobby | intro | countdown | race | results
let duration = 360;
let introEnd = 0, countdownEnd = 0, raceStart = 0;
let plan = null;         // { runners: [{id, T, p: Float32Array}], events: [...], endT, winnerId, order }
let results = null;

const DT = 0.1;
const OBST = ['snowball', 'bomb', 'crack', 'ice', 'avalanche', 'gift', 'log', 'icicle', 'snowman', 'wind'];
const EFFECT = { snowball: 'fall', bomb: 'fall', gift: 'fall', snowman: 'fall', crack: 'stumble', log: 'stumble', icicle: 'stumble', ice: 'slip', avalanche: 'slow', wind: 'slow' };
const PROFILE = {
  fall: { dur: 2.4, f: u => u < 0.55 ? 0.02 : 0.15 + 0.75 * (u - 0.55) / 0.45 },
  stumble: { dur: 1.5, f: u => 0.3 + 0.6 * u },
  slip: { dur: 2.2, f: u => 0.45 + 0.4 * u },
  slow: { dur: 2.8, f: u => 0.5 + 0.4 * u }
};
const rand = (a, b) => a + Math.random() * (b - a);
function secureShuffle(arr) { const a = [...arr]; for (let i = a.length - 1; i > 0; i--) { const j = crypto.randomInt(i + 1); [a[i], a[j]] = [a[j], a[i]]; } return a; }

function buildPlan(D) {
  // 1) Sorteo seguro del ganador entre todos menos el excluido
  const eligible = participants.filter(p => p.id !== excludedId);
  const winner = eligible[crypto.randomInt(eligible.length)];
  // 2) Orden de llegada: ganador primero, el resto al azar
  const order = [winner.id, ...secureShuffle(participants.filter(p => p.id !== winner.id).map(p => p.id))];
  const finish = {}; let t = D;
  order.forEach((id, i) => { if (i === 1) t += rand(0.25, 0.7); else if (i > 1) t += rand(0.3, 1.6); finish[id] = t; });
  // un "falso favorito" que lidera a mitad de carrera y se cae al final
  const others = order.slice(1);
  const decoy = others.length ? others[crypto.randomInt(others.length)] : null;

  const runners = [], events = [];
  for (const id of order) {
    const T = finish[id], n = Math.ceil(T / DT) + 1;
    const v = new Float64Array(n);
    const waves = [0, 1, 2].map(() => ({ a: rand(0.07, 0.15), w: (2 * Math.PI) / rand(22, 80), ph: rand(0, 6.3) }));
    for (let k = 0; k < n; k++) {
      const tt = k * DT, u = tt / D;
      let m = 1; for (const s of waves) m += s.a * Math.sin(s.w * tt + s.ph);
      if (id === winner.id) { if (u > 0.4 && u < 0.84) m *= 0.95; if (u >= 0.86) m *= 1.13; }
      if (id === decoy) { if (u > 0.3 && u < 0.8) m *= 1.07; if (u >= 0.85) m *= 0.93; }
      m *= Math.min(1, 0.25 + tt / 2.5); // arranque
      v[k] = Math.max(0.05, m);
    }
    // obstáculos: el excluido recibe más, mezclados con los generales
    const count = Math.round((T / 42) * (id === excludedId ? 1.7 : rand(0.8, 1.2)));
    const times = [];
    for (let tries = 0; times.length < count && tries < 300; tries++) {
      const te = rand(8, T - (id === winner.id ? 9 : 3));
      if (times.every(x => Math.abs(x - te) > 7)) times.push(te);
    }
    for (const te of times.sort((a, b) => a - b)) {
      const type = OBST[crypto.randomInt(OBST.length)], eff = EFFECT[type], pr = PROFILE[eff];
      const k0 = Math.round(te / DT), k1 = Math.min(n - 1, Math.round((te + pr.dur) / DT));
      for (let k = k0; k <= k1; k++) v[k] *= pr.f((k - k0) / Math.max(1, k1 - k0));
      events.push({ id, type, eff, at: te, dur: pr.dur, announce: te - 1.2 });
    }
    // 3) normalizar para que cada moto cruce la meta exactamente en su tiempo
    const p = new Float32Array(n); let acc = 0;
    for (let k = 0; k < n; k++) { acc += v[k]; p[k] = acc; }
    for (let k = 0; k < n; k++) p[k] /= acc;
    runners.push({ id, T, p });
  }
  events.sort((a, b) => a.announce - b.announce);
  return { runners, events, evIdx: 0, endT: Math.max(...Object.values(finish)), winnerId: winner.id, order };
}
function progressAt(r, t) {
  if (t >= r.T) return 1 + Math.min(0.03, (t - r.T) * 0.01); // rueda un poquito después de la meta
  const f = t / DT, k = Math.floor(f), a = r.p[k] || 0, b = r.p[k + 1] || 1;
  return a + (b - a) * (f - k);
}

function emitPhase() {
  const d = { phase, duration, introEnd, countdownEnd, raceStart, now: Date.now(), count: participants.length };
  io.to('tv').emit('tv:phase', d); io.to('admin').emit('a:phase', d);
}
function start(D) {
  if (phase !== 'lobby' && phase !== 'results') return 'La carrera ya está en marcha';
  if (participants.length < 2) return 'Se necesitan al menos 2 participantes';
  if (!participants.some(p => p.id !== excludedId)) return 'No hay nadie que pueda ganar';
  duration = Math.max(30, Math.min(600, Number(D) || 360));
  plan = buildPlan(duration); results = null;
  phase = 'intro'; introEnd = Date.now() + (3 + participants.length * 1.4) * 1000;
  io.to('tv').emit('tv:participants', publicList());
  emitPhase();
  return null;
}
function reset() { phase = 'lobby'; plan = null; results = null; emitPhase(); io.to('tv').emit('tv:participants', publicList()); }

setInterval(() => {
  const now = Date.now();
  if (phase === 'intro' && now >= introEnd) { phase = 'countdown'; countdownEnd = now + 4000; emitPhase(); }
  else if (phase === 'countdown' && now >= countdownEnd) { phase = 'race'; raceStart = now; emitPhase(); }
  else if (phase === 'race' && plan) {
    const t = (now - raceStart) / 1000;
    while (plan.evIdx < plan.events.length && plan.events[plan.evIdx].announce <= t) {
      const e = plan.events[plan.evIdx++];
      io.to('tv').emit('tv:obst', { id: e.id, type: e.type, eff: e.eff, at: e.at, dur: e.dur });
    }
    io.to('tv').emit('tv:state', { t, p: plan.runners.map(r => [r.id, Math.round(progressAt(r, t) * 1e5) / 1e5]) });
    if (t >= plan.endT + 2.5) {
      phase = 'results';
      const w = participants.find(p => p.id === plan.winnerId);
      results = { winner: { id: w.id, name: w.name, face: w.face || '' }, order: plan.order };
      emitPhase(); io.to('tv').emit('tv:results', results);
      io.to('admin').emit('a:results', { winner: w.name });
    }
  }
}, 100);

// ───────── sockets ─────────
function safeEq(a, b) {
  const h = (x) => crypto.createHash('sha256').update(String(x)).digest();
  return crypto.timingSafeEqual(h(a), h(b));
}
function adminList() { return { participants: publicList(), excludedId, phase, duration, max: MAX }; }
function validFace(f) { return !f || (/^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(f) && f.length < 600000); }
const cleanName = (n) => String(n || '').replace(/[<>]/g, '').trim().slice(0, 18);

io.on('connection', (sock) => {
  let admin = false;
  sock.on('tv:hello', () => {
    sock.join('tv');
    sock.emit('tv:init', { participants: publicList(), phase, duration, introEnd, countdownEnd, raceStart, now: Date.now(), results });
  });

  sock.on('a:login', (pw, ack) => {
    if (typeof ack !== 'function') return;
    if (!safeEq(pw || '', ADMIN_PASSWORD)) return setTimeout(() => ack({ ok: false }), 700);
    admin = true; sock.join('admin'); ack({ ok: true, ...adminList() });
  });
  const guard = (fn) => (d, ack) => {
    if (typeof ack !== 'function') ack = () => {};
    if (!admin) return ack({ ok: false, error: 'Sin acceso' });
    const err = fn(d || {});
    if (err) return ack({ ok: false, error: err });
    ack({ ok: true, ...adminList() }); io.to('admin').emit('a:list', adminList());
  };
  const editable = () => (phase === 'lobby' || phase === 'results') ? null : 'Espera a que termine la carrera';
  sock.on('a:add', guard(d => {
    const e = editable(); if (e) return e;
    if (participants.length >= MAX) return `Máximo ${MAX} participantes`;
    const name = cleanName(d.name); if (!name) return 'Escribe el nombre';
    if (!validFace(d.face)) return 'La foto no es válida';
    participants.push({ id: crypto.randomBytes(5).toString('hex'), name, face: d.face || '' });
    save(); io.to('tv').emit('tv:participants', publicList());
  }));
  sock.on('a:update', guard(d => {
    const e = editable(); if (e) return e;
    const p = participants.find(x => x.id === d.id); if (!p) return 'No existe';
    if (d.name !== undefined) { const n = cleanName(d.name); if (!n) return 'Escribe el nombre'; p.name = n; }
    if (d.face !== undefined) { if (!validFace(d.face)) return 'La foto no es válida'; p.face = d.face; }
    save(); io.to('tv').emit('tv:participants', publicList());
  }));
  sock.on('a:remove', guard(d => {
    const e = editable(); if (e) return e;
    participants = participants.filter(x => x.id !== d.id);
    if (excludedId === d.id) excludedId = null;
    save(); io.to('tv').emit('tv:participants', publicList());
  }));
  sock.on('a:exclude', guard(d => {
    if (phase !== 'lobby' && phase !== 'results') return 'Se elige antes de iniciar la carrera';
    if (d.id && !participants.some(p => p.id === d.id)) return 'No existe';
    excludedId = d.id || null; save();
  }));
  sock.on('a:start', guard(d => start(d.duration)));
  sock.on('a:reset', guard(() => { reset(); }));
});

module.exports._test = { buildPlan, progressAt, set: (ps, ex) => { participants = ps; excludedId = ex; } };
if (require.main !== module) return;
load();
server.listen(PORT, () => {
  const ips = Object.values(os.networkInterfaces()).flat().filter(n => n && n.family === 'IPv4' && !n.internal).map(n => n.address);
  console.log('\n🎄🏍️  Gran Carrera Navideña de Motos');
  console.log(`   Televisor:  http://localhost:${PORT}/tv`);
  for (const ip of ips) console.log(`   Panel jefe: http://${ip}:${PORT}/jefe   (desde el celular, misma WiFi)`);
  if (ADMIN_PASSWORD === 'navidad2026') console.log('   ⚠️  Contraseña por defecto: navidad2026 (cámbiala con ADMIN_PASSWORD)');
  console.log('');
});
