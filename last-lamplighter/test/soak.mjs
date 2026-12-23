// headless journeys: node test/soak.mjs [runs] [seed] [firstDistrict]
import { Sim } from '../src/sim.js'; import { LEVELS } from '../src/data.js';
const runs = +process.argv[2] || 6, seed0 = +process.argv[3] || 1, one = process.argv[4], T = LEVELS.map(() => []), dt = 1 / 60; let won = 0, lost = 0, stuck = 0, bad = 0; const why = {}, HP = [], sum = {};
for (let r = 0; r < runs; r++) {
  const s = new Sim(seed0 + r * 17); if (one) { s.startLevel = +one; s.newRun(); s.run = 1; } const run = s.run; let t0 = 0, d = s.district, idle = 0, maxIdle = 0, lx = 0, lz = 0, hp = 1, last = null; s.ai.log = m => { console.log('   ', r, s.runTime.toFixed(0) + 's', m); stuck++; }; const w0 = Date.now(); let t = 0;
  for (; t < 60 * 60 * 25; t++) {
    s.step(dt); const m = s.man; for (const e of s.events) if (e.type === 'hurt') { why[e.kind] = (why[e.kind] || 0) + 1; last = e.kind; } s.events.length = 0; hp = Math.min(hp, m.health / m.maxHealth);
    if (![m.x, m.z, m.y, m.fuel, m.health].every(Number.isFinite)) { console.log('NaN', r, s.district); bad++; break; } if (s.phase === 'play') { const y = s.level.hAt(m.x, m.z); if (y < -90) { bad++; if (bad < 6) console.log('OFF GROUND', r, s.district, m.x, m.z, m.state); } for (const b of s.level.near(m.x, m.z)) if ((!b.dyn || b.on) && b.y0 < m.y + 2 && b.y1 > m.y + .3 && m.x > b.x0 + .02 && m.x < b.x1 - .02 && m.z > b.z0 + .02 && m.z < b.z1 - .02) { bad++; if (bad < 6) console.log('IN WALL', r, s.district, b.prop?.kind, m.state); } }
    if (Math.hypot(m.x - lx, m.z - lz) > .5) { lx = m.x; lz = m.z; idle = 0; } else if (s.phase === 'play') { idle += dt; if (idle > maxIdle) maxIdle = idle; }
    if (s.district !== d) { T[d].push(s.runTime - t0); t0 = s.runTime; d = s.district; if (one) break; } if (s.phase === 'won' || s.phase === 'lost') break;
  }
  if (s.phase === 'won') { won++; T[6].push(s.runTime - t0); } else if (s.phase === 'lost') lost++; for (const k in s.stats) sum[k] = (sum[k] || 0) + s.stats[k];
  console.log(`run ${r} ${s.phase} d${s.district} ${(s.runTime / 60).toFixed(1)}min lamps ${s.lampsLit} mach ${s.machines} res ${s.residents} minhp ${(hp * 100) | 0}% idle ${maxIdle.toFixed(1)}s up ${Object.values(s.man.up).join('')} brass ${s.man.brass} prog ${(s.progress * 100) | 0}% ${last || ''} cpu ${((Date.now() - w0) / t).toFixed(3)}ms/f${s.phase === 'play' && !one ? ' TIMEOUT ' + s.ai.label : ''}`);
}
console.log('won', won, 'lost', lost, 'watchdogs', stuck, 'bad', bad, why); T.forEach((a, i) => a.length && console.log(i, 'mean', (a.reduce((x, y) => x + y) / a.length).toFixed(0), 'max', Math.max(...a).toFixed(0), 'n', a.length)); console.log(JSON.stringify(sum));
