// Gran Carrera Navideña de Motos — pantalla del televisor (vista lateral, un carril por participante)
import { XmasAudio } from './audio.js';

const TEST = new URLSearchParams(location.search).has('test');
const audio = new XmasAudio();
const socket = io({ transports: ['websocket', 'polling'] });
const cv = document.getElementById('c'), ctx = cv.getContext('2d');
const RED = '#c8102e', GOLD = '#ffd34d', GREEN = '#0e7a3a';
const FONT = "'Lilita One', 'Baloo 2', sans-serif";
const WORLD = 110000;            // largo de la pista en px virtuales
const PAL = [
  ['#e3262f', '#ffd34d'], ['#ffd400', '#111'], ['#1f8f4e', '#ffffff'], ['#2a7fe0', '#ffd34d'], ['#8e3be0', '#ffffff'],
  ['#ff7a1a', '#111'], ['#16b9b0', '#ffffff'], ['#ff4fa3', '#ffffff'], ['#f2f2f2', '#c8102e'], ['#7a4a22', '#ffd34d'],
  ['#c8102e', '#ffffff'], ['#3dbb2a', '#c8102e'], ['#1b2a6b', '#ffd34d'], ['#d9a520', '#c8102e'], ['#222', '#ff3b3b']
];
const BIKE_NAMES = ['Trineo Rojo', 'Búho Dorado', 'Duende Veloz', 'Copo Azul', 'Estrella Violeta', 'Reno Naranja', 'Menta Turbo', 'Bastón Rosa', 'Nieve Blanca', 'Galleta Express', 'Santa Racer', 'Grinch Turbo', 'Noche de Paz', 'Campana Dorada', 'Luces de Navidad'];
const OBST_TEXT = { snowball: '¡BOLA GIGANTE!', bomb: '¡BOOM!', crack: '¡GRIETA!', ice: '¡HIELO!', avalanche: '¡AVALANCHA!', gift: '¡REGALAZO!', log: '¡TRONCO!', icicle: '¡CARÁMBANO!', snowman: '¡MUÑECO!', wind: '¡VIENTO!' };

// ───────── tamaño virtual ─────────
let S = 1, VW = 1920, VH = 1080, DPR = 1;
function resize() {
  DPR = Math.min(window.devicePixelRatio || 1, 2);
  cv.width = Math.round(innerWidth * DPR); cv.height = Math.round(innerHeight * DPR);
  S = cv.height / 1080; VH = 1080; VW = cv.width / S;
  layout(); buildTiles();
}
addEventListener('resize', resize);

// ───────── estado ─────────
let participants = [], phase = 'lobby', duration = 360, clockOffset = 0, introEnd = 0, countdownEnd = 0, raceStart = 0;
const faces = new Map(); // id -> Image
const states = [];       // [{t, recv, p: Map}]
const obst = [];         // {id, type, eff, at, dur}
let results = null, resultsAt = 0;
const nowS = () => Date.now() + clockOffset;

function setParticipants(list) {
  participants = list.map((p, i) => ({ ...p, idx: i, pal: PAL[i % PAL.length], bike: BIKE_NAMES[i % BIKE_NAMES.length] }));
  for (const p of participants) {
    const cur = faces.get(p.id);
    if (p.face && (!cur || cur._src !== p.face)) { const im = new Image(); im._src = p.face; im.src = p.face; faces.set(p.id, im); }
    if (!p.face) faces.delete(p.id);
  }
  layout(); buildTiles();
}

// ───────── geometría de carriles ─────────
let laneH = 150, laneTop = 400, sceneH = 400;
function layout() {
  const n = Math.max(1, participants.length);
  laneH = Math.min(175, (VH * 0.76) / n);
  laneTop = VH - 8 - n * laneH; sceneH = laneTop;
}

// ───────── utilidades de dibujo ─────────
function rng(a) { return () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
function rr(g, x, y, w, h, r) { g.beginPath(); g.roundRect(x, y, w, h, r); }
function star(g, x, y, r, n = 5) { g.beginPath(); for (let i = 0; i < n * 2; i++) { const q = i % 2 ? r * .45 : r, a = -Math.PI / 2 + i * Math.PI / n; g.lineTo(x + Math.cos(a) * q, y + Math.sin(a) * q); } g.closePath(); }
function gift(g, x, y, w, h, c, rib) {
  g.fillStyle = c; rr(g, x - w / 2, y - h, w, h, w * .06); g.fill();
  g.fillStyle = 'rgba(0,0,0,.15)'; g.fillRect(x + w * .2, y - h, w * .3, h);
  g.fillStyle = rib; g.fillRect(x - w * .08, y - h, w * .16, h); g.fillRect(x - w / 2, y - h * .62, w, h * .14);
  g.beginPath(); g.ellipse(x - w * .16, y - h - w * .08, w * .17, w * .1, -.5, 0, 7); g.ellipse(x + w * .16, y - h - w * .08, w * .17, w * .1, .5, 0, 7); g.fill();
}
function tree(g, x, y, h, lightsOut) {
  g.fillStyle = '#4a2b14'; g.fillRect(x - h * .05, y - h * .12, h * .1, h * .12);
  const lv = [[.5, .12, .52, '#0c5a2c'], [.4, .38, .42, '#0f6b34'], [.3, .6, .32, '#13803e']];
  for (const [w, b, t, c] of lv) { g.fillStyle = c; g.beginPath(); g.moveTo(x, y - h * (b + t)); g.quadraticCurveTo(x - h * w * .3, y - h * (b + t * .4), x - h * w, y - h * b); g.lineTo(x + h * w, y - h * b); g.quadraticCurveTo(x + h * w * .3, y - h * (b + t * .4), x, y - h * (b + t)); g.fill(); g.fillStyle = 'rgba(255,255,255,.85)'; g.beginPath(); g.ellipse(x - h * w * .35, y - h * b - h * .01, h * w * .5, h * .025, 0, 0, 7); g.fill(); }
  g.fillStyle = GOLD; star(g, x, y - h * 1.0, h * .07); g.fill();
  const cols = ['#ff3b3b', '#ffd34d', '#45ff7a', '#4fc3ff', '#ff6be6'];
  for (let i = 0; i < 9; i++) { const u = .2 + (i / 9) * .7, side = (i % 2 ? 1 : -1) * (1 - u) * h * .38; lightsOut && lightsOut.push([x + side, y - h * u, h * .025, cols[i % 5]]); }
}
function snowman(g, x, y, h) {
  g.fillStyle = '#fff'; g.strokeStyle = '#b8c9dd'; g.lineWidth = h * .015;
  for (const [r, cy] of [[.22, .22], [.16, .56], [.12, .8]]) { g.beginPath(); g.arc(x, y - h * cy, h * r, 0, 7); g.fill(); g.stroke(); }
  g.fillStyle = '#111'; g.fillRect(x - h * .11, y - h * 1.06, h * .22, h * .16); g.fillRect(x - h * .16, y - h * .92, h * .32, h * .03);
  g.fillStyle = RED; g.fillRect(x - h * .16, y - h * .69, h * .32, h * .05);
  g.fillStyle = '#ff7a1a'; g.beginPath(); g.moveTo(x + h * .04, y - h * .8); g.lineTo(x + h * .2, y - h * .78); g.lineTo(x + h * .04, y - h * .76); g.fill();
  g.fillStyle = '#111'; for (const dx of [-.04, .05]) { g.beginPath(); g.arc(x + h * dx, y - h * .84, h * .015, 0, 7); g.fill(); }
}
function cane(g, x, y, h) {
  g.lineCap = 'round'; g.lineWidth = h * .09;
  const path = () => { g.beginPath(); g.moveTo(x, y); g.lineTo(x, y - h * .75); g.arc(x + h * .13, y - h * .75, h * .13, Math.PI, 0); };
  g.strokeStyle = '#fff'; path(); g.stroke();
  g.strokeStyle = RED; g.setLineDash([h * .07, h * .07]); path(); g.stroke(); g.setLineDash([]);
}
function reindeerSleigh(g, x, y, s, t) {
  g.save(); g.translate(x, y); g.scale(s, s);
  for (let i = 0; i < 4; i++) {
    const rx = 60 + i * 55, bob = Math.sin(t * 8 + i) * 4;
    g.fillStyle = '#7a4a22'; rr(g, rx, -12 + bob, 40, 18, 8); g.fill();
    g.beginPath(); g.arc(rx + 44, -18 + bob, 9, 0, 7); g.fill();
    g.strokeStyle = '#7a4a22'; g.lineWidth = 4; for (const lx of [rx + 6, rx + 32]) { g.beginPath(); g.moveTo(lx, 4 + bob); g.lineTo(lx + Math.sin(t * 10 + i) * 6, 20 + bob); g.stroke(); }
    g.strokeStyle = '#e8d3a8'; g.lineWidth = 3; g.beginPath(); g.moveTo(rx + 42, -26 + bob); g.lineTo(rx + 38, -38 + bob); g.lineTo(rx + 32, -42 + bob); g.moveTo(rx + 39, -34 + bob); g.lineTo(rx + 46, -40 + bob); g.stroke();
    if (i === 3) { g.fillStyle = '#ff2a2a'; g.shadowColor = '#ff2a2a'; g.shadowBlur = 12; g.beginPath(); g.arc(rx + 54, -17 + bob, 4, 0, 7); g.fill(); g.shadowBlur = 0; }
  }
  g.strokeStyle = 'rgba(255,211,77,.8)'; g.lineWidth = 2; g.beginPath(); g.moveTo(40, 0); g.lineTo(240, -6); g.stroke();
  g.fillStyle = RED; rr(g, -30, -30, 72, 34, 12); g.fill(); g.fillStyle = GOLD; g.fillRect(-34, 2, 80, 5);
  g.fillStyle = RED; g.beginPath(); g.arc(4, -38, 13, 0, 7); g.fill(); g.fillStyle = '#ffd2b0'; g.beginPath(); g.arc(4, -54, 8, 0, 7); g.fill();
  g.fillStyle = '#fff'; g.beginPath(); g.arc(8, -48, 6, 0, 7); g.fill(); g.fillStyle = RED; g.beginPath(); g.moveTo(-4, -58); g.lineTo(12, -58); g.lineTo(-10, -72); g.fill();
  g.fillStyle = '#7a4a22'; g.beginPath(); g.arc(-18, -38, 12, 0, 7); g.fill();
  g.restore();
}

// ───────── capas de fondo pre-dibujadas ─────────
let tiles = null;
function makeTile(w, h, draw) { const c = document.createElement('canvas'); c.width = Math.ceil(w * S); c.height = Math.ceil(h * S); const g = c.getContext('2d'); g.scale(S, S); draw(g); return { c, w, h }; }
function buildTiles() {
  const H = sceneH, r = rng(11);
  const far = makeTile(2400, H, g => {
    for (let k = 0; k < 2; k++) {
      const base = H * (k ? .98 : .9), col = k ? '#c9d9ee' : '#9fb7d8';
      g.fillStyle = col; g.beginPath(); g.moveTo(0, H);
      let x = 0; const pts = [];
      while (x < 2400) { const w = 180 + r() * 260, hh = H * (.35 + r() * .45) * (k ? .7 : 1); pts.push([x, x + w / 2, x + w, hh]); x += w * .8; }
      pts.forEach(([a, m, b, hh]) => { g.lineTo(a, base); g.lineTo(m, base - hh); g.lineTo(Math.min(b, 2400), base); });
      g.lineTo(2400, H); g.closePath(); g.fill();
      g.fillStyle = '#fff'; pts.forEach(([a, m, b, hh]) => { const cap = .32; g.beginPath(); g.moveTo(m, base - hh); g.lineTo(m - (m - a) * cap, base - hh * (1 - cap)); g.lineTo(m - (m - a) * cap * .4, base - hh * (1 - cap * .75)); g.lineTo(m, base - hh * (1 - cap * 1.05)); g.lineTo(m + (b - m) * cap * .5, base - hh * (1 - cap * .8)); g.lineTo(m + (b - m) * cap, base - hh * (1 - cap)); g.closePath(); g.fill(); });
    }
  });
  const lights = [];
  const near = makeTile(2600, H, g => {
    const gr = g.createLinearGradient(0, H * .78, 0, H); gr.addColorStop(0, '#e9f2ff'); gr.addColorStop(1, '#ffffff');
    g.fillStyle = gr; g.beginPath(); g.moveTo(0, H); for (let x = 0; x <= 2600; x += 40) g.lineTo(x, H * .86 + Math.sin(x / 210) * H * .03); g.lineTo(2600, H); g.fill();
    const th = Math.min(220, H * .55);
    let x = 40;
    while (x < 2560) {
      const kind = r();
      const y = H * .9;
      if (kind < .62) tree(g, x, y, th * (.7 + r() * .4), lights);
      else if (kind < .74) snowman(g, x, y, th * .45);
      else if (kind < .84) cane(g, x, y, th * .4);
      else if (kind < .93) { gift(g, x - 14, y, th * .2, th * .16, ['#c8102e', '#1f8f4e', '#2a7fe0', GOLD][Math.floor(r() * 4)], r() < .5 ? GOLD : '#fff'); gift(g, x + 16, y, th * .14, th * .12, '#8e3be0', '#fff'); }
      else { // casita
        const w = th * .55; g.fillStyle = '#8b4a1f'; g.fillRect(x - w / 2, y - w * .6, w, w * .6); g.fillStyle = '#fff'; g.beginPath(); g.moveTo(x - w * .62, y - w * .58); g.lineTo(x, y - w * 1.05); g.lineTo(x + w * .62, y - w * .58); g.fill();
        g.fillStyle = '#ffd77a'; g.fillRect(x - w * .32, y - w * .45, w * .2, w * .18); g.fillRect(x + w * .12, y - w * .45, w * .2, w * .18); g.fillStyle = RED; g.fillRect(x - w * .07, y - w * .3, w * .14, w * .3);
        for (let i = 0; i < 7; i++) lights.push([x - w * .55 + i * w * .18, y - w * .6, w * .03, ['#ff3b3b', '#ffd34d', '#45ff7a', '#4fc3ff'][i % 4]]);
      }
      x += th * (.35 + r() * .45);
    }
  });
  near.lights = lights;
  const stars = Array.from({ length: 140 }, () => [r() * VW, r() * Math.max(60, sceneH * .7), .6 + r() * 1.8, r() * 6]);
  tiles = { far, near, stars };
}

// ───────── moto con piloto (vista lateral) ─────────
function drawRider(g, x, y, h, p, st, t) {
  // st: { rot, dy, wheel, lean, fall }
  const [c1, c2] = p.pal, u = h / 100;
  g.save(); g.translate(x, y + (st.dy || 0) * u);
  g.fillStyle = 'rgba(0,0,0,.25)'; g.beginPath(); g.ellipse(0, 0, 58 * u, 7 * u, 0, 0, 7); g.fill();
  g.rotate(st.rot || 0);
  // ruedas
  for (const wx of [-36, 38]) {
    g.save(); g.translate(wx * u, -18 * u);
    g.fillStyle = '#151515'; g.beginPath(); g.arc(0, 0, 18 * u, 0, 7); g.fill();
    g.fillStyle = '#9aa4ae'; g.beginPath(); g.arc(0, 0, 10 * u, 0, 7); g.fill();
    g.rotate(st.wheel || 0); g.strokeStyle = '#33393f'; g.lineWidth = 2 * u;
    for (let i = 0; i < 5; i++) { g.beginPath(); g.moveTo(0, 0); g.lineTo(Math.cos(i * 1.256) * 10 * u, Math.sin(i * 1.256) * 10 * u); g.stroke(); }
    g.restore();
  }
  // escape y chasis
  g.fillStyle = '#c9d3dc'; rr(g, -44 * u, -30 * u, 34 * u, 7 * u, 3 * u); g.fill();
  g.strokeStyle = '#555'; g.lineWidth = 5 * u; g.beginPath(); g.moveTo(-36 * u, -18 * u); g.lineTo(-8 * u, -30 * u); g.lineTo(38 * u, -18 * u); g.stroke();
  g.lineWidth = 4 * u; g.beginPath(); g.moveTo(38 * u, -18 * u); g.lineTo(26 * u, -58 * u); g.stroke();
  // carenado
  g.fillStyle = c1; g.beginPath();
  g.moveTo(-40 * u, -38 * u); g.quadraticCurveTo(-30 * u, -50 * u, -8 * u, -48 * u); g.lineTo(14 * u, -54 * u); g.quadraticCurveTo(34 * u, -62 * u, 40 * u, -46 * u); g.lineTo(30 * u, -30 * u); g.lineTo(-6 * u, -28 * u); g.closePath(); g.fill();
  g.fillStyle = 'rgba(255,255,255,.35)'; g.beginPath(); g.ellipse(14 * u, -52 * u, 12 * u, 3 * u, -.25, 0, 7); g.fill();
  g.fillStyle = c2; g.fillRect(-20 * u, -40 * u, 40 * u, 4 * u);
  g.fillStyle = '#1a1a1a'; rr(g, -34 * u, -47 * u, 24 * u, 6 * u, 3 * u); g.fill();
  // luz delantera y regalo atrás
  g.fillStyle = '#fff6b0'; g.shadowColor = '#fff6b0'; g.shadowBlur = 14 * u; g.beginPath(); g.arc(41 * u, -44 * u, 4 * u, 0, 7); g.fill(); g.shadowBlur = 0;
  gift(g, -44 * u, -46 * u, 15 * u, 13 * u, c2 === '#111' ? RED : c2 === '#ffffff' ? GREEN : RED, GOLD);
  // luces navideñas sobre el carenado
  const lc = ['#ff3b3b', '#ffd34d', '#45ff7a', '#4fc3ff'];
  for (let i = 0; i < 6; i++) { g.fillStyle = lc[(i + Math.floor(t * 3)) % 4]; g.beginPath(); g.arc((-26 + i * 10) * u, (-33 + Math.sin(i) * 1.5) * u, 2 * u, 0, 7); g.fill(); }
  // manubrio
  g.strokeStyle = '#222'; g.lineWidth = 4 * u; g.beginPath(); g.moveTo(26 * u, -58 * u); g.lineTo(18 * u, -64 * u); g.stroke();
  // piloto (traje de Santa)
  const lean = st.lean || 0;
  g.save(); g.translate(-4 * u, -50 * u); g.rotate(lean);
  g.fillStyle = '#1b1b1b'; g.beginPath(); g.moveTo(-6 * u, 0); g.lineTo(10 * u, 0); g.lineTo(22 * u, 16 * u); g.lineTo(14 * u, 18 * u); g.closePath(); g.fill(); // pierna
  g.fillStyle = RED; rr(g, -12 * u, -34 * u, 24 * u, 36 * u, 10 * u); g.fill();
  g.fillStyle = '#fff'; g.fillRect(-12 * u, -6 * u, 24 * u, 5 * u);
  g.strokeStyle = RED; g.lineCap = 'round'; g.lineWidth = 8 * u; g.beginPath(); g.moveTo(4 * u, -26 * u); g.lineTo(24 * u, -12 * u); g.stroke();
  g.fillStyle = '#fff'; g.beginPath(); g.arc(25 * u, -11 * u, 4 * u, 0, 7); g.fill();
  // cabeza = foto
  const R = 23 * u, hx = 4 * u, hy = -56 * u;
  g.fillStyle = c1; g.beginPath(); g.arc(hx, hy, R + 5 * u, 0, 7); g.fill();
  g.strokeStyle = '#fff'; g.lineWidth = 2.5 * u; g.stroke();
  const im = faces.get(p.id);
  g.save(); g.beginPath(); g.arc(hx, hy, R, 0, 7); g.clip();
  if (im && im.complete && im.naturalWidth) g.drawImage(im, hx - R, hy - R, 2 * R, 2 * R);
  else { g.fillStyle = '#ffe0c0'; g.fillRect(hx - R, hy - R, 2 * R, 2 * R); g.fillStyle = '#333'; g.font = `${R * 1.1}px ${FONT}`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText((p.name || '?')[0].toUpperCase(), hx, hy + R * .06); }
  g.restore();
  // gorro de Santa
  g.fillStyle = RED; g.beginPath(); g.moveTo(hx - R * .95, hy - R * .62); g.quadraticCurveTo(hx - R * .1, hy - R * 2.1, hx - R * 1.25, hy - R * 1.45); g.quadraticCurveTo(hx + R * .2, hy - R * 1.6, hx + R * .95, hy - R * .62); g.closePath(); g.fill();
  g.fillStyle = '#fff'; rr(g, hx - R * 1.02, hy - R * .86, R * 2.04, R * .38, R * .19); g.fill();
  g.beginPath(); g.arc(hx - R * 1.28, hy - R * 1.42, R * .26, 0, 7); g.fill();
  g.restore();
  g.restore();
}

// ───────── posiciones interpoladas ─────────
function stateAt(t) {
  if (!states.length) return null;
  if (t <= states[0].t) return states[0].p;
  for (let i = states.length - 1; i > 0; i--) {
    const a = states[i - 1], b = states[i];
    if (t >= a.t && t <= b.t) { const k = (t - a.t) / (b.t - a.t || 1), m = new Map(); for (const [id, pa] of a.p) m.set(id, pa + ((b.p.get(id) ?? pa) - pa) * k); return m; }
  }
  return states[states.length - 1].p;
}
function raceTime() {
  if (phase !== 'race' && phase !== 'results') return 0;
  const last = states[states.length - 1];
  if (!last) return Math.max(0, (nowS() - raceStart) / 1000);
  return Math.min(last.t + (performance.now() - last.recv) / 1000, last.t + 0.5) - 0.2;
}

// ───────── partículas ─────────
const flakes = Array.from({ length: 260 }, () => ({ x: Math.random(), y: Math.random(), r: .8 + Math.random() * 2.6, v: .03 + Math.random() * .06, w: Math.random() * 6 }));
const parts = [];
function puff(x, y, n, col, spd = 300) { for (let i = 0; i < n; i++) parts.push({ x, y, vx: (Math.random() - .5) * spd, vy: -Math.random() * spd * .8, t: 0, life: .6 + Math.random() * .5, c: col, r: 3 + Math.random() * 6 }); }
const fired = new Set(); // obstáculos que ya dispararon efectos de impacto
const fw = []; // fuegos artificiales

// ───────── escena ─────────
let camLead = 0, zoom = 1, el = 0, sleighT = 8, banners = [], milestone = {};
function addBanner(text, color = GOLD, dur = 2.6) { banners.push({ text, color, t: 0, dur }); }

function riderEffect(o, t) {
  const k = t - o.at;
  if (k < 0 || k > o.dur) return null;
  const u = k / o.dur;
  if (o.eff === 'fall') { const up = u < .55 ? Math.sin(Math.min(1, u / .3) * Math.PI / 2) : 1 - (u - .55) / .45; return { rot: -1.15 * up * (u < .55 ? 1 : 1), dy: -18 * Math.sin(Math.min(1, u * 3) * Math.PI) }; }
  if (o.eff === 'slip') return { rot: Math.sin(k * 16) * .32 * (1 - u) };
  if (o.eff === 'stumble') return { dy: -26 * Math.sin(Math.min(1, u * 2) * Math.PI), rot: -.25 * Math.sin(u * Math.PI) };
  if (o.eff === 'slow') return { lean: -.35 * Math.sin(u * Math.PI) };
  return null;
}

function drawObstacle(g, o, x, laneY, h, t) {
  const k = t - o.at, u = h / 100;
  if (k > (o.eff === 'fall' ? 1.2 : o.dur * .8) || k < -1.3) return;
  const ground = laneY;
  g.save();
  switch (o.type) {
    case 'snowball': { const bx = x + Math.max(0, -k) * 520 * u, R = 34 * u; if (k < .05) { g.fillStyle = '#fff'; g.strokeStyle = '#b8c9dd'; g.lineWidth = 3 * u; g.beginPath(); g.arc(bx, ground - R, R, 0, 7); g.fill(); g.stroke(); g.strokeStyle = '#d6e3f2'; g.beginPath(); g.arc(bx, ground - R, R * .6, -t * 9, -t * 9 + 2); g.stroke(); } break; }
    case 'bomb': { if (k < 0) { const by = ground - 70 * u - (-k) * 520 * u; g.fillStyle = '#c8102e'; g.beginPath(); g.arc(x + 20 * u, by, 16 * u, 0, 7); g.fill(); g.fillStyle = GOLD; g.fillRect(x + 14 * u, by - 22 * u, 12 * u, 7 * u); g.fillStyle = '#ffec7a'; g.beginPath(); g.arc(x + 20 * u + Math.random() * 3, by - 27 * u, 4 * u, 0, 7); g.fill(); } else if (k < .5) { const R = (30 + k * 140) * u; const gr = g.createRadialGradient(x, ground - 40 * u, 0, x, ground - 40 * u, R); gr.addColorStop(0, 'rgba(255,255,200,.95)'); gr.addColorStop(.5, 'rgba(255,160,0,.8)'); gr.addColorStop(1, 'rgba(255,60,0,0)'); g.fillStyle = gr; g.beginPath(); g.arc(x, ground - 40 * u, R, 0, 7); g.fill(); } break; }
    case 'crack': { const a = Math.min(1, (k + 1.3) / 1.3); g.fillStyle = '#1a1206'; g.beginPath(); g.moveTo(x - 50 * u * a, ground - 4 * u); for (let i = 0; i <= 8; i++) g.lineTo(x - 50 * u * a + i * 12.5 * u * a, ground - 4 * u + (i % 2 ? 9 : 2) * u); for (let i = 8; i >= 0; i--) g.lineTo(x - 50 * u * a + i * 12.5 * u * a, ground - 4 * u - (i % 2 ? 1 : 4) * u); g.fill(); break; }
    case 'ice': { const a = Math.min(1, (k + 1.3) / .6); g.globalAlpha = .75 * a; g.fillStyle = '#aee6ff'; g.beginPath(); g.ellipse(x, ground - 3 * u, 75 * u, 9 * u, 0, 0, 7); g.fill(); g.fillStyle = '#fff'; for (let i = 0; i < 4; i++) { star(g, x - 50 * u + i * 33 * u, ground - 6 * u, (3 + Math.sin(t * 8 + i) * 2) * u, 4); g.fill(); } break; }
    case 'avalanche': { const wx = x + 30 * u + Math.max(0, -k) * 320 * u; g.fillStyle = 'rgba(248,252,255,.96)'; g.strokeStyle = '#c9d9ec'; g.lineWidth = 2 * u;
      for (let i = 0; i < 9; i++) { const bx = wx - 150 * u + i * 22 * u, br = (22 + (i % 3) * 9) * u, by = ground - br * .7 - Math.abs(Math.sin(t * 7 + i)) * 10 * u; g.beginPath(); g.arc(bx, by, br, 0, 7); g.fill(); g.stroke(); }
      for (let i = 0; i < 6; i++) { g.beginPath(); g.arc(wx + 20 * u + i * 9 * u, ground - 60 * u - ((t * 200 + i * 37) % 60) * u, 4 * u, 0, 7); g.fill(); } break; }
    case 'gift': { if (k < .2) { const gy = k < 0 ? ground - (-k) * 600 * u : ground; gift(g, x + 58 * u, gy, 52 * u, 46 * u, '#1f8f4e', GOLD); } break; }
    case 'log': { const lx = x + 40 * u + Math.max(0, -k) * 380 * u; g.fillStyle = '#6b3d1f'; rr(g, lx - 8 * u, ground - 22 * u, 16 * u, 22 * u, 4 * u); g.fill(); g.fillStyle = '#c08a55'; g.beginPath(); g.ellipse(lx, ground - 11 * u, 11 * u, 11 * u, 0, 0, 7); g.fill(); g.strokeStyle = '#6b3d1f'; g.lineWidth = 2 * u; g.beginPath(); g.arc(lx, ground - 11 * u, 6 * u, 0, 7); g.stroke(); break; }
    case 'icicle': { if (k < .1) { const iy = ground - 110 * u - Math.max(0, -k) * 450 * u + (k > 0 ? 40 * u : 0); g.fillStyle = '#d7f3ff'; g.strokeStyle = '#7fc8ef'; g.lineWidth = 2 * u; g.beginPath(); g.moveTo(x - 9 * u, iy - 40 * u); g.lineTo(x + 9 * u, iy - 40 * u); g.lineTo(x, iy + 10 * u); g.closePath(); g.fill(); g.stroke(); } break; }
    case 'snowman': { if (k < .05) { const sc = Math.min(1, (k + 1.3) / .4); snowman(g, x + 62 * u, ground, 78 * u * sc); } break; }
    case 'wind': { g.strokeStyle = 'rgba(255,255,255,.8)'; g.lineWidth = 3 * u; g.lineCap = 'round'; for (let i = 0; i < 5; i++) { const wx = x + 160 * u - ((t * 600 + i * 70) % 320) * u, wy = ground - (20 + i * 16) * u; g.beginPath(); g.moveTo(wx, wy); g.quadraticCurveTo(wx - 30 * u, wy - 10 * u, wx - 60 * u, wy); g.stroke(); } break; }
  }
  g.restore();
}

function frame(dt) {
  el += dt;
  const g = ctx; g.setTransform(S, 0, 0, S, 0, 0); g.lineJoin = 'round';
  g.fillStyle = '#c4d3e6'; g.fillRect(0, 0, VW, VH);
  const n = participants.length;
  const t = raceTime();
  const pos = (phase === 'race' || phase === 'results') ? stateAt(t) : null;
  // cámara
  let lead = 0, last = 0;
  if (pos && pos.size) { const v = [...pos.values()]; lead = Math.max(...v); last = Math.min(...v); }
  const leadC = Math.min(lead, 1);
  camLead += (leadC - camLead) * Math.min(1, dt * 6); if (Math.abs(leadC - camLead) > .05) camLead = leadC;
  const anchor = VW * .76, minX = VW * .13;
  const spreadPx = Math.max(1, (Math.min(lead, 1) - last) * WORLD);
  const zT = Math.min(1, (anchor - minX) / spreadPx); zoom += (zT - zoom) * Math.min(1, dt * 2);
  const cam = camLead * WORLD - (pos ? anchor : VW * .2);
  // cielo
  const sky = g.createLinearGradient(0, 0, 0, sceneH); sky.addColorStop(0, '#040d2b'); sky.addColorStop(.6, '#0f2a62'); sky.addColorStop(1, '#2d5596');
  g.fillStyle = sky; g.fillRect(0, 0, VW, sceneH + 2);
  if (tiles) for (const [sx, sy, r, ph] of tiles.stars) { g.globalAlpha = .45 + .55 * Math.abs(Math.sin(el * 1.5 + ph)); g.fillStyle = '#fff'; star(g, sx, sy, r * 1.6, 4); g.fill(); }
  g.globalAlpha = 1;
  g.fillStyle = '#fff8dc'; g.shadowColor = '#fff8dc'; g.shadowBlur = 30; g.beginPath(); g.arc(VW * .62, sceneH * .25, Math.min(40, sceneH * .12), 0, 7); g.fill(); g.shadowBlur = 0;
  // trineo de Santa
  sleighT -= dt; if (sleighT < -14) sleighT = 18 + Math.random() * 10;
  if (sleighT < 0) { const k = -sleighT / 14; reindeerSleigh(g, VW * 1.1 - k * VW * 1.5, sceneH * (.18 + Math.sin(k * 6) * .05), Math.max(.35, sceneH / 900), el); }
  // capas con paralaje
  if (tiles) {
    for (const [tile, f] of [[tiles.far, .03], [tiles.near, .22]]) {
      const off = ((cam * f) % tile.w + tile.w) % tile.w;
      for (let x = -off; x < VW; x += tile.w) g.drawImage(tile.c, x, 0, tile.w, tile.h);
      if (tile === tiles.near) for (let x = -off; x < VW; x += tile.w) for (const [lx, ly, lr, lc] of tile.lights) { if (x + lx < -10 || x + lx > VW + 10) continue; const on = Math.sin(el * 3 + lx) > -.3; g.fillStyle = on ? lc : 'rgba(80,80,80,.6)'; if (on) { g.shadowColor = lc; g.shadowBlur = 8; } g.beginPath(); g.arc(x + lx, ly, Math.max(1.5, lr), 0, 7); g.fill(); g.shadowBlur = 0; }
    }
  }
  // carriles
  const finX = (1 - camLead) * WORLD + (pos ? anchor : VW * .2);
  const startX = -cam;
  for (let i = 0; i < n; i++) {
    const y0 = laneTop + i * laneH;
    const gr = g.createLinearGradient(0, y0, 0, y0 + laneH); gr.addColorStop(0, i % 2 ? '#d8e4f2' : '#e6eef8'); gr.addColorStop(1, i % 2 ? '#c4d3e6' : '#d3dfee');
    g.fillStyle = gr; g.fillRect(0, y0, VW, laneH);
    g.fillStyle = 'rgba(120,140,170,.35)'; const dash = 160, doff = ((cam % dash) + dash) % dash;
    for (let x = -doff; x < VW; x += dash) g.fillRect(x, y0 + laneH * .78, 70, Math.max(2, laneH * .03));
    // separador de bastón de caramelo
    g.fillStyle = '#fff'; g.fillRect(0, y0, VW, Math.max(3, laneH * .05));
    g.fillStyle = RED; const st = 26, soff = ((cam % st) + st) % st;
    for (let x = -soff; x < VW; x += st) { g.beginPath(); g.moveTo(x, y0); g.lineTo(x + 12, y0); g.lineTo(x + 6, y0 + Math.max(3, laneH * .05)); g.lineTo(x - 6, y0 + Math.max(3, laneH * .05)); g.fill(); }
  }
  // línea de salida y meta
  const lanesH = n * laneH;
  if (startX > -40 && startX < VW + 40) { g.fillStyle = '#fff'; g.fillRect(startX - 4, laneTop, 8, lanesH); g.fillStyle = GREEN; g.font = `${Math.min(40, laneTop * .14)}px ${FONT}`; g.textAlign = 'center'; g.fillText('SALIDA', startX, laneTop - 8); }
  if (finX > -60 && finX < VW + 200) {
    const sq = Math.max(8, Math.min(18, laneH / 5));
    for (let y = laneTop, j = 0; y < laneTop + lanesH; y += sq, j++) for (let c = 0; c < 2; c++) { g.fillStyle = (j + c) % 2 ? '#111' : '#fff'; g.fillRect(finX - sq + c * sq, y, sq, sq); }
    // arco de meta
    const ah = Math.min(laneTop * .85, 260), top = laneTop - ah;
    for (const px of [finX - 30, finX + 30]) { g.save(); g.lineWidth = 16; g.strokeStyle = '#fff'; g.beginPath(); g.moveTo(px, laneTop + lanesH); g.lineTo(px, top + 20); g.stroke(); g.strokeStyle = RED; g.setLineDash([14, 14]); g.stroke(); g.restore(); }
    g.fillStyle = RED; rr(g, finX - 130, top, 260, Math.min(70, ah * .35), 16); g.fill(); g.strokeStyle = GOLD; g.lineWidth = 5; g.stroke();
    g.fillStyle = '#fff'; g.font = `${Math.min(52, ah * .26)}px ${FONT}`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('🏁 META 🏁', finX, top + Math.min(70, ah * .35) / 2 + 2);
    g.textBaseline = 'alphabetic';
  }
  // obstáculos y motos (de arriba hacia abajo para que se superpongan bien)
  const h = laneH * 1.55;
  for (let i = 0; i < n; i++) {
    const p = participants[i], y = laneTop + (i + 1) * laneH - laneH * .1;
    const prog = pos ? (pos.get(p.id) ?? 0) : 0;
    let x;
    if (!pos) x = startX - 70 * (h / 100);
    else if (prog > 1) x = finX + ((prog - 1) / 0.03) * VW * .17; // ya cruzó la meta
    else x = anchor + (prog - camLead) * WORLD * zoom;
    x = Math.max(70, Math.min(VW - 40, x));
    let st = { wheel: (pos ? prog * WORLD : el * 0) / 18, dy: pos ? 0 : Math.sin(el * 6 + i) * 1.2 };
    if (pos) for (const o of obst) { if (o.id !== p.id) continue; const e = riderEffect(o, t); if (e) st = { ...st, ...e };
      if (t >= o.at && !fired.has(o)) { fired.add(o); const u = h / 100; puff(x, y - 30 * u, 18, o.type === 'bomb' ? '#ffb02e' : '#fff', 340 * u); banners.push({ text: OBST_TEXT[o.type], color: '#fff', t: 0, dur: 1.4, x, y: y - h * .9, small: true }); if (o.type === 'bomb' || o.type === 'snowball' || o.type === 'gift' || o.type === 'snowman') audio.sfx('hit'); }
    }
    if (pos) for (const o of obst) if (o.id === p.id) drawObstacle(g, o, x, y, h, t);
    drawRider(g, x, y, h, p, st, el);
    // nombre
    const fs = Math.max(14, Math.min(34, laneH * .32));
    g.font = `${fs}px ${FONT}`; const tw = g.measureText(p.name).width + fs * .9;
    const nx = Math.max(8, x - h * .72 - tw), ny = y - laneH * .5 - fs * .55;
    g.fillStyle = 'rgba(10,15,35,.85)'; rr(g, nx, ny, tw, fs * 1.25, fs * .62); g.fill(); g.strokeStyle = p.pal[0]; g.lineWidth = 3; g.stroke();
    g.fillStyle = '#fff'; g.textAlign = 'left'; g.textBaseline = 'middle'; g.fillText(p.name, nx + fs * .45, ny + fs * .65); g.textBaseline = 'alphabetic';
  }
  // partículas
  for (let i = parts.length - 1; i >= 0; i--) { const q = parts[i]; q.t += dt; if (q.t > q.life) { parts.splice(i, 1); continue; } q.vy += 700 * dt; q.x += q.vx * dt; q.y += q.vy * dt; g.globalAlpha = 1 - q.t / q.life; g.fillStyle = q.c; g.beginPath(); g.arc(q.x, q.y, q.r, 0, 7); g.fill(); }
  g.globalAlpha = 1;
  // nieve
  g.fillStyle = 'rgba(255,255,255,.9)';
  for (const f of flakes) { f.y += f.v * dt; f.x += Math.sin(el * .8 + f.w) * .006 * dt - (pos ? .02 * dt : 0); if (f.y > 1) { f.y = 0; f.x = Math.random(); } if (f.x < 0) f.x += 1; g.beginPath(); g.arc(f.x * VW, f.y * VH, f.r, 0, 7); g.fill(); }
  drawHUD(g, t, pos, lead);
  for (let i = banners.length - 1; i >= 0; i--) {
    const b = banners[i]; b.t += dt; if (b.t > b.dur) { banners.splice(i, 1); continue; }
    const a = Math.min(1, b.t * 5, (b.dur - b.t) * 3), sc = .6 + .4 * Math.min(1, b.t * 6);
    g.save(); g.globalAlpha = a;
    if (b.small) { g.translate(b.x, b.y - b.t * 30); g.scale(sc, sc); g.font = `${Math.max(16, laneH * .26)}px ${FONT}`; g.textAlign = 'center'; g.lineWidth = 6; g.strokeStyle = RED; g.strokeText(b.text, 0, 0); g.fillStyle = '#fff'; g.fillText(b.text, 0, 0); }
    else { g.translate(VW / 2, Math.max(150, laneTop * .55)); g.scale(sc, sc); g.font = `84px ${FONT}`; g.textAlign = 'center'; g.lineWidth = 14; g.strokeStyle = RED; g.strokeText(b.text, 0, 0); g.fillStyle = b.color; g.fillText(b.text, 0, 0); }
    g.restore();
  }
  overlays(g);
}

function drawHUD(g, t, pos, lead) {
  // título y logo
  if (logo.complete && logo.naturalWidth) { const lh = 86, lw = lh * logo.naturalWidth / logo.naturalHeight; g.fillStyle = '#fff'; rr(g, 16, 14, lw + 16, lh + 12, 14); g.fill(); g.drawImage(logo, 24, 20, lw, lh); }
  g.textAlign = 'center'; g.font = `44px ${FONT}`; g.lineWidth = 10; g.strokeStyle = RED; g.strokeText('GRAN CARRERA NAVIDEÑA DE MOTOS', VW / 2, 58); g.fillStyle = '#fff'; g.fillText('GRAN CARRERA NAVIDEÑA DE MOTOS', VW / 2, 58);
  if (phase === 'race' && pos) {
    const left = Math.max(0, duration - t);
    const txt = left > 0 ? `${Math.floor(left / 60)}:${String(Math.floor(left % 60)).padStart(2, '0')}` : '¡LLEGADA!';
    g.fillStyle = GOLD; rr(g, VW - 200, 16, 180, 64, 18); g.fill(); g.fillStyle = '#111'; g.font = `46px ${FONT}`; g.fillText(txt, VW - 110, 64);
    // barra de progreso con caras
    const bx = VW * .2, bw = VW * .6, by = 92;
    g.fillStyle = 'rgba(0,0,0,.45)'; rr(g, bx - 10, by - 4, bw + 20, 26, 13); g.fill();
    g.fillStyle = '#fff'; rr(g, bx, by + 6, bw, 6, 3); g.fill();
    g.font = '22px sans-serif'; g.fillText('🏁', bx + bw + 26, by + 18);
    for (const p of participants) { const pr = Math.min(1, pos.get(p.id) ?? 0), x = bx + pr * bw; g.fillStyle = p.pal[0]; g.beginPath(); g.arc(x, by + 9, 8, 0, 7); g.fill(); g.strokeStyle = '#fff'; g.lineWidth = 2; g.stroke(); }
    // hitos
    const m = (key, cond, text) => { if (cond && !milestone[key]) { milestone[key] = 1; addBanner(text); audio.sfx(key === 'final' ? 'fanfare' : 'pickup'); } };
    m('half', lead > .5, '¡MITAD DE CARRERA!'); m('final', lead > .9, '¡ÚLTIMA RECTA!'); m('photo', lead > .985, '¡FOTO FINISH!');
  }
}

// ───────── pantallas superpuestas ─────────
const logo = new Image(); logo.src = '/logo.png';
let lastCount = '';
function overlays(g) {
  const now = nowS();
  if (phase === 'lobby') {
    g.fillStyle = 'rgba(4,10,35,.55)'; g.fillRect(0, 0, VW, VH);
    panel(g, VW / 2, VH * .42, Math.min(1200, VW * .8), 330);
    g.textAlign = 'center'; g.font = `96px ${FONT}`; g.lineWidth = 16; g.strokeStyle = RED; g.strokeText('GRAN CARRERA', VW / 2, VH * .36); g.fillStyle = GOLD; g.fillText('GRAN CARRERA', VW / 2, VH * .36);
    g.font = `64px ${FONT}`; g.strokeText('NAVIDEÑA DE MOTOS', VW / 2, VH * .36 + 80); g.fillStyle = '#fff'; g.fillText('NAVIDEÑA DE MOTOS', VW / 2, VH * .36 + 80);
    g.globalAlpha = .6 + .4 * Math.sin(el * 3); g.font = `38px ${FONT}`; g.fillStyle = '#fff';
    g.fillText(participants.length ? `🏍️ ${participants.length} pilotos en la parrilla · ¡Pronto comienza la carrera! 🎄` : '🎄 Esperando a los pilotos… 🎄', VW / 2, VH * .36 + 150); g.globalAlpha = 1;
  }
  if (phase === 'intro') {
    const n = participants.length, total = 3 + n * 1.4, start = introEnd - total * 1000, k = (now - start) / 1000;
    g.fillStyle = 'rgba(4,10,35,.7)'; g.fillRect(0, 0, VW, VH);
    g.textAlign = 'center';
    if (k < 1.5) { title(g, '¡CONOZCAN A LOS PILOTOS!', VH / 2, 100, Math.min(1, k * 3)); }
    else if (k < 1.5 + n * 1.4) {
      const i = Math.floor((k - 1.5) / 1.4), f = ((k - 1.5) % 1.4) / 1.4, p = participants[i];
      if (p) {
        const slide = f < .18 ? (1 - f / .18) * VW : f > .85 ? -((f - .85) / .15) * VW : 0;
        g.save(); g.translate(slide, 0);
        panel(g, VW / 2, VH / 2, 900, 520);
        const R = 170; g.fillStyle = p.pal[0]; g.beginPath(); g.arc(VW / 2, VH / 2 - 60, R + 14, 0, 7); g.fill();
        const im = faces.get(p.id); g.save(); g.beginPath(); g.arc(VW / 2, VH / 2 - 60, R, 0, 7); g.clip();
        if (im && im.naturalWidth) g.drawImage(im, VW / 2 - R, VH / 2 - 60 - R, 2 * R, 2 * R); else { g.fillStyle = '#ffe0c0'; g.fill(); g.fillStyle = '#333'; g.font = `180px ${FONT}`; g.fillText(p.name[0].toUpperCase(), VW / 2, VH / 2); }
        g.restore();
        g.font = `30px ${FONT}`; g.fillStyle = GOLD; g.fillText(`PILOTO ${i + 1} DE ${n}`, VW / 2, VH / 2 - 255);
        g.font = `86px ${FONT}`; g.lineWidth = 12; g.strokeStyle = RED; g.strokeText(p.name, VW / 2, VH / 2 + 190); g.fillStyle = '#fff'; g.fillText(p.name, VW / 2, VH / 2 + 190);
        g.font = `34px ${FONT}`; g.fillStyle = p.pal[0] === '#222' ? '#ff3b3b' : p.pal[0]; g.fillText('🏍️ ' + p.bike, VW / 2, VH / 2 + 240);
        g.restore();
        if (!milestone['in' + i]) { milestone['in' + i] = 1; audio.sfx('join'); }
      }
    } else title(g, '¡A SUS PUESTOS!', VH / 2, 110, 1);
  }
  if (phase === 'countdown' || (phase === 'race' && (now - raceStart) < 1200)) {
    const left = (countdownEnd - now) / 1000;
    const v = left > 3 ? '' : left > 2 ? '3' : left > 1 ? '2' : left > 0 ? '1' : '¡YA!';
    if (v !== lastCount) { lastCount = v; if (v) audio.sfx(v === '¡YA!' ? 'go' : 'beep'); if (v === '¡YA!') audio.play('jingle', { rate: 1.12 }); }
    if (v) {
      const fr = left > 0 ? left % 1 : 1 + left / 1.2, sc = 1 + Math.max(0, fr - .6) * 2;
      // semáforo
      const cx = VW / 2, cy = laneTop * .55 + 40;
      g.save(); g.translate(cx, Math.max(260, cy)); g.scale(sc, sc);
      g.font = `260px ${FONT}`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.lineWidth = 26; g.strokeStyle = v === '¡YA!' ? GREEN : RED; g.strokeText(v, 0, 0); g.fillStyle = v === '¡YA!' ? GOLD : '#fff'; g.fillText(v, 0, 0);
      g.restore(); g.textBaseline = 'alphabetic';
    }
  }
  if (phase === 'results' && results) drawResults(g, (performance.now() - resultsAt) / 1000);
}
function panel(g, cx, cy, w, h) { g.fillStyle = 'rgba(10,20,55,.9)'; rr(g, cx - w / 2, cy - h / 2, w, h, 36); g.fill(); g.strokeStyle = GOLD; g.lineWidth = 8; g.stroke(); g.strokeStyle = RED; g.lineWidth = 3; rr(g, cx - w / 2 + 14, cy - h / 2 + 14, w - 28, h - 28, 26); g.stroke(); }
function title(g, text, y, size, a) { g.save(); g.globalAlpha = a; g.textAlign = 'center'; g.font = `${size}px ${FONT}`; g.lineWidth = size * .16; g.strokeStyle = RED; g.strokeText(text, VW / 2, y); g.fillStyle = GOLD; g.fillText(text, VW / 2, y); g.restore(); }

const conf = Array.from({ length: 260 }, (_, i) => ({ x: Math.random(), y: -Math.random(), v: .08 + Math.random() * .18, r: Math.random() * 6, vr: (Math.random() - .5) * 8, s: 8 + Math.random() * 12, c: [GOLD, RED, '#fff', '#1f8f4e', '#4fc3ff'][i % 5], gift: i % 11 === 0 }));
function drawResults(g, k) {
  g.fillStyle = `rgba(4,10,35,${Math.min(.88, k * 1.5)})`; g.fillRect(0, 0, VW, VH);
  // fuegos artificiales
  if (Math.random() < .06 || fw.length < 2) { const x = VW * (.1 + Math.random() * .8), y = VH * (.1 + Math.random() * .35), c = [GOLD, RED, '#4fc3ff', '#45ff7a', '#ff6be6'][Math.floor(Math.random() * 5)]; for (let i = 0; i < 60; i++) { const a = i / 60 * 6.28, sp = 120 + Math.random() * 220; fw.push({ x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, t: 0, c }); } }
  for (let i = fw.length - 1; i >= 0; i--) { const f = fw[i]; f.t += 1 / 60; f.vy += 90 / 60; f.x += f.vx / 60; f.y += f.vy / 60; if (f.t > 1.4) { fw.splice(i, 1); continue; } g.globalAlpha = 1 - f.t / 1.4; g.fillStyle = f.c; g.beginPath(); g.arc(f.x, f.y, 3.5, 0, 7); g.fill(); }
  g.globalAlpha = 1;
  const w = results.winner, cx = VW / 2;
  // ¡TENEMOS GANADOR!
  const ts = Math.min(1, k / .6), bounce = 1 + Math.sin(Math.min(1, k / .6) * Math.PI) * .25;
  g.save(); g.translate(cx, 150); g.scale(ts * bounce, ts * bounce); g.textAlign = 'center'; g.font = `120px ${FONT}`; g.lineWidth = 22; g.strokeStyle = RED; g.strokeText('¡TENEMOS GANADOR!', 0, 0); g.fillStyle = GOLD; g.fillText('¡TENEMOS GANADOR!', 0, 0); g.restore();
  if (k > 1.2) {
    const a = Math.min(1, (k - 1.2) * 1.5), R = 230 * (0.6 + 0.4 * a), cy = VH * .5 + 10;
    g.save(); g.globalAlpha = a;
    // rayos
    g.save(); g.translate(cx, cy); g.rotate(el * .3); for (let i = 0; i < 16; i++) { g.rotate(Math.PI / 8); g.fillStyle = i % 2 ? 'rgba(255,211,77,.18)' : 'rgba(255,255,255,.08)'; g.beginPath(); g.moveTo(0, 0); g.lineTo(-60, -900); g.lineTo(60, -900); g.fill(); } g.restore();
    g.fillStyle = GOLD; g.shadowColor = GOLD; g.shadowBlur = 60; g.beginPath(); g.arc(cx, cy, R + 20, 0, 7); g.fill(); g.shadowBlur = 0;
    g.fillStyle = RED; g.beginPath(); g.arc(cx, cy, R + 8, 0, 7); g.fill();
    const im = faces.get(w.id); g.save(); g.beginPath(); g.arc(cx, cy, R, 0, 7); g.clip();
    if (im && im.naturalWidth) g.drawImage(im, cx - R, cy - R, 2 * R, 2 * R); else { g.fillStyle = '#ffe0c0'; g.fill(); g.fillStyle = '#333'; g.textAlign = 'center'; g.font = `220px ${FONT}`; g.fillText(w.name[0].toUpperCase(), cx, cy + 80); }
    g.restore();
    // trofeo
    trophy(g, cx + R + 150, cy + 40, 1.3 + Math.sin(el * 3) * .04);
    trophy(g, cx - R - 150, cy + 40, 1.3 + Math.sin(el * 3 + 1) * .04);
    g.textAlign = 'center'; g.font = `150px ${FONT}`; g.lineWidth = 22; g.strokeStyle = RED; g.strokeText(w.name, cx, VH - 110); g.fillStyle = '#fff'; g.fillText(w.name, cx, VH - 110);
    g.font = `40px ${FONT}`; g.fillStyle = GOLD; g.fillText('🏆 CAMPEÓN DE LA GRAN CARRERA NAVIDEÑA 🏆', cx, VH - 40);
    g.restore();
  }
  // confeti y regalos
  for (const c of conf) {
    c.y += c.v / 60; c.r += c.vr / 60; if (c.y > 1.05) { c.y = -.05; c.x = Math.random(); }
    const x = c.x * VW + Math.sin(el + c.r) * 20, y = c.y * VH;
    g.save(); g.translate(x, y); g.rotate(c.r);
    if (c.gift) gift(g, 0, c.s, c.s * 2.2, c.s * 2, RED, GOLD); else { g.fillStyle = c.c; g.fillRect(-c.s / 2, -c.s / 4, c.s, c.s / 2); }
    g.restore();
  }
  if (logo.complete && logo.naturalWidth) { const lh = 110, lw = lh * logo.naturalWidth / logo.naturalHeight; g.fillStyle = '#fff'; rr(g, 20, VH - lh - 34, lw + 20, lh + 16, 16); g.fill(); g.drawImage(logo, 30, VH - lh - 26, lw, lh); }
}
function trophy(g, x, y, s) {
  g.save(); g.translate(x, y); g.scale(s, s);
  const gr = g.createLinearGradient(-60, 0, 60, 0); gr.addColorStop(0, '#b8860b'); gr.addColorStop(.5, '#ffe680'); gr.addColorStop(1, '#b8860b');
  g.fillStyle = gr; g.strokeStyle = '#8a6200'; g.lineWidth = 4;
  g.beginPath(); g.moveTo(-55, -120); g.lineTo(55, -120); g.quadraticCurveTo(55, -30, 0, -20); g.quadraticCurveTo(-55, -30, -55, -120); g.fill(); g.stroke();
  g.lineWidth = 10; g.strokeStyle = '#d4a017'; g.beginPath(); g.arc(-58, -90, 22, Math.PI * .5, Math.PI * 1.5); g.stroke(); g.beginPath(); g.arc(58, -90, 22, -Math.PI * .5, Math.PI * .5); g.stroke();
  g.fillStyle = gr; g.fillRect(-10, -22, 20, 34); rr(g, -40, 10, 80, 22, 6); g.fill();
  g.fillStyle = RED; star(g, 0, -78, 22); g.fill();
  g.restore();
}

// ───────── red ─────────
function setPhase(d) {
  const prev = phase; phase = d.phase; duration = d.duration || duration;
  if (d.now) clockOffset = d.now - Date.now();
  introEnd = d.introEnd || introEnd; countdownEnd = d.countdownEnd || countdownEnd; raceStart = d.raceStart || raceStart;
  if (phase === 'lobby') { results = null; states.length = 0; obst.length = 0; fired.clear(); milestone = {}; camLead = 0; if (audio.song !== 'lobby') { audio.play('jingle', { rate: .8 }); audio.song = 'lobby'; } }
  if (phase === 'intro' && prev !== 'intro') { states.length = 0; obst.length = 0; fired.clear(); milestone = {}; camLead = 0; results = null; audio.stop(); audio.sfx('drum'); }
  if (phase === 'countdown') lastCount = '';
}
socket.on('connect', () => { document.getElementById('off').style.display = 'none'; socket.emit('tv:hello'); });
socket.on('disconnect', () => { document.getElementById('off').style.display = 'block'; });
socket.on('tv:init', (d) => { setParticipants(d.participants); setPhase(d); if (d.phase === 'results' && d.results) { results = d.results; resultsAt = performance.now() - 5000; } });
socket.on('tv:participants', setParticipants);
socket.on('tv:phase', setPhase);
socket.on('tv:state', (s) => { states.push({ t: s.t, recv: performance.now(), p: new Map(s.p) }); if (states.length > 40) states.shift(); });
socket.on('tv:obst', (o) => { obst.push(o); if (obst.length > 300) obst.shift(); });
socket.on('tv:results', (r) => {
  results = r; resultsAt = performance.now();
  audio.stop(); audio.sfx('fanfare'); setTimeout(() => phase === 'results' && audio.play('wewish'), 1500);
});

// ───────── bucle ─────────
let lastT = performance.now();
function loop(now) { const dt = Math.min(.05, (now - lastT) / 1000); lastT = now; frame(dt); requestAnimationFrame(loop); }
resize();
if (!TEST) requestAnimationFrame(loop);
window.__tv = { frame };
document.fonts && document.fonts.ready.then(() => buildTiles());
document.getElementById('sound').addEventListener('click', () => {
  audio.init(); document.getElementById('sound').style.display = 'none';
  document.documentElement.requestFullscreen && document.documentElement.requestFullscreen().catch(() => {});
  if (phase === 'lobby') { audio.play('jingle', { rate: .8 }); audio.song = 'lobby'; }
  else if (phase === 'race') audio.play('jingle', { rate: 1.12 });
  else if (phase === 'results') audio.play('wewish');
});
