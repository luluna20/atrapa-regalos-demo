// Verifica el sorteo: el excluido nunca gana y el ganador cruza primero
process.env.PORT = 0;
const { _test } = require('../server.js');
const ps = Array.from({ length: 15 }, (_, i) => ({ id: 'p' + i, name: 'P' + i }));
_test.set(ps, 'p3');
const wins = {}; let leadChanges = 0, maxSpread = 0, ok = true;
for (let r = 0; r < 300; r++) {
  const plan = _test.buildPlan(360);
  wins[plan.winnerId] = (wins[plan.winnerId] || 0) + 1;
  if (plan.winnerId === 'p3') ok = false;
  // el ganador es el primero en llegar a 1
  const byT = [...plan.runners].sort((a, b) => a.T - b.T);
  if (byT[0].id !== plan.winnerId) ok = false;
  if (r < 20) {
    let lead = null;
    for (let t = 0; t < 360; t += 1) {
      const pos = plan.runners.map(x => [x.id, _test.progressAt(x, t)]).sort((a, b) => b[1] - a[1]);
      if (pos[0][0] !== lead) { leadChanges++; lead = pos[0][0]; }
      maxSpread = Math.max(maxSpread, pos[0][1] - pos[pos.length - 1][1]);
    }
  }
}
console.log('ok', ok, 'excluido gana:', wins.p3 || 0, 'ganadores distintos:', Object.keys(wins).length, 'cambios de líder/carrera:', (leadChanges / 20).toFixed(1), 'separación máx:', maxSpread.toFixed(3));
const ev = _test.buildPlan(360).events; const c = {}; ev.forEach(e => c[e.id] = (c[e.id] || 0) + 1);
console.log('obstáculos excluido:', c.p3, 'promedio otros:', (ev.length - c.p3) / 14);
process.exit(0);
