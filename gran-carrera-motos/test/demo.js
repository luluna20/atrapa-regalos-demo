// Carga participantes de prueba y arranca una carrera. Uso: N=15 D=60 PW=clave node test/demo.js
const { io } = require('socket.io-client');
const URL = process.env.URL || 'http://localhost:3000', N = Number(process.env.N || 8);
let FACES = []; try { FACES = require('/tmp/faces.json'); } catch (e) {}
const NAMES = ['Carlos', 'Ana María', 'Pedro', 'Luisa', 'Jhon', 'Mafe', 'Andrés', 'Sofi', 'Diego', 'Valentina', 'Toño', 'Juli', 'Santi', 'Laura', 'Cami'];
const s = io(URL, { transports: ['websocket'] });
const call = (ev, d) => new Promise(r => s.emit(ev, d, r));
s.on('connect', async () => {
  const l = await call('a:login', process.env.PW || 'navidad2026'); if (!l.ok) { console.log('login falló'); process.exit(1); }
  for (const p of l.participants) await call('a:remove', { id: p.id });
  let last;
  for (let i = 0; i < N; i++) last = await call('a:add', { name: NAMES[i], face: FACES[i % (FACES.length || 1)] || '' });
  await call('a:exclude', { id: last.participants[2].id });
  console.log('excluido:', last.participants[2].name);
  if (process.env.D) { const r = await call('a:start', { duration: Number(process.env.D) }); console.log('start', r.ok, r.error || ''); }
  s.on('a:results', r => { console.log('GANADOR:', r.winner); process.exit(0); });
  if (!process.env.D) process.exit(0);
});
