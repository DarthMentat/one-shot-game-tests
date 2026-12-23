// headless: node test/soak.mjs [runs] [seconds] [district] ; prints pace, coverage, rule violations
import { Sim } from '../src/sim.js';
import { CAT } from '../src/data.js';
const runs = +process.argv[2] || 6, secs = +process.argv[3] || 900, only = process.argv[4], dt = 1 / 60; let wd = 0, simT = 0, T0 = performance.now(), idle = 0, play = 0, seen = 0, homes = 0, slow = 0; const lev = {}, lost = {}, bad = {}, stats = {}, firsts = [];
const B = (k, m) => { bad[k] = (bad[k] || 0) + 1; if (bad[k] < 3) console.log('  BAD', k, m); };
for (let r = 0; r < runs; r++) {
  const s = new Sim(1234 + r * 777); if (only) { s.startLevel = +only; s.newRun(); } s.ai.log = m => { wd++; if (wd < 14) console.log('  run', r, 't', s.runTime.toFixed(0), m); }; let lx = s.cat.x, lz = s.cat.z, ly = s.cat.y, still = 0, lvl = s.level, first = null, prev = { ...s.stats }, lastS = '';
  for (let k = 0; k < secs * 60; k++) {
    const d = s.district, t = s.levelTime, ph = s.phase, a = performance.now(); s.step(dt); const ms = performance.now() - a; if (ms > 25 && s.level === lvl) slow++; simT += dt; const c = s.cat; if (s.first && s.runTime > 1) first = { ...s.first };
    for (const e of s.events) { if (e.type === 'advance' || e.type === 'home') (lev[d] ||= []).push([t, c.energy / c.maxEnergy, c.composure / c.maxComposure, s.discoveries, s.treats]); if (e.type === 'lost') lost[d] = (lost[d] || 0) + 1; if (e.type === 'home') { homes++; if (homes < 4) console.log('  home: run', r, 'time', s.runTime.toFixed(0), 'discoveries', s.discoveries, 'treats', s.treats, 'obstacles', s.obstacles, c.abil); } } s.events.length = 0;
    if (s.level !== lvl) { for (const q in prev) stats[q] = stats[q] || 0; lvl = s.level; lx = c.x; lz = c.z; ly = c.y; continue; }
    if (s.phase !== 'play') continue; play += dt; const mv = Math.hypot(c.x - lx, c.z - lz, c.y - ly); if (mv > 14 * dt + .32) B('teleport', `${mv.toFixed(2)} ${c.state} from ${lastS}`); if (mv < .002) { still += dt; if (still > 6) idle += dt; } else still = 0; lx = c.x; lz = c.z; ly = c.y; lastS = c.state;
    if (s.people.some(p => Math.hypot(p.x - c.x, p.z - c.z) < 9) || s.vehicles.some(p => Math.hypot(p.x - c.x, p.z - c.z) < 10) || s.dogs.some(p => Math.hypot(p.x - c.x, p.z - c.z) < 8)) seen += dt;
    if (!Number.isFinite(c.x + c.y + c.z + c.energy + c.composure)) throw new Error('NaN');
    const R = c.state === "air" || c.balance ? .1 : .2, H = c.low || c.crouch > .4 ? CAT.low : .8; for (const o of s.nav.near(c.x, c.z)) if (o.on && o.y1 > c.y + (c.state === 'climb' ? 99 : CAT.step + .03) && o.y0 < c.y + (c.state === 'air' ? .4 : H) && c.x > o.x0 - R + .06 && c.x < o.x1 + R - .06 && c.z > o.z0 - R + .06 && c.z < o.z1 + R - .06) B('cat in ' + (o.prop ? o.prop.kind : 'wall'), `${c.state} ${c.jump && c.jump.kind} y${c.y.toFixed(2)} box ${o.y0}-${o.y1} run ${r} t ${s.runTime.toFixed(1)}`);
    if (c.state !== 'air' && c.state !== 'climb') for (const v of s.vehicles) if (c.x > v.x0 && c.x < v.x1 && c.z > v.z0 && c.z < v.z1 && c.gy < 1) B('cat in vehicle', v.kind);
    if (c.state !== 'air' && c.state !== 'climb') for (const p of s.people) if (Math.hypot(p.x - c.x, p.z - c.z) < .3) B('cat in person', p.role + ' ' + c.state);
    if (k % 20 === 0) for (const l of [s.people, s.dogs]) for (const p of l) if (p.v > 0 && !s.nav.open2(p.x, p.z)) B(p.role ? 'person in solid' : 'dog in solid', (p.role || p.state) + ' ' + p.x.toFixed(1) + ',' + p.z.toFixed(1));
  }
  for (const q in s.stats) stats[q] = (stats[q] || 0) + s.stats[q]; firsts.push(first);
}
console.log('speed x' + (simT / ((performance.now() - T0) / 1000)).toFixed(0), 'watchdog/h', (wd / simT * 3600).toFixed(1), 'still>6s', (idle / play).toFixed(3), 'life near', (seen / play).toFixed(2), 'slow steps', slow, 'violations', bad);
for (const l in { ...lev, ...lost }) { const a = lev[l] || [], m = i => (a.reduce((s, x) => s + x[i], 0) / a.length).toFixed(2), T = a.map(x => x[0]).sort((a, b) => a - b); console.log(`D${+l + 1} done ${a.length} lost ${lost[l] || 0} time med ${T[T.length >> 1]?.toFixed(0)} min ${T[0]?.toFixed(0)} max ${T.at(-1)?.toFixed(0)} energy ${m(1)} composure ${m(2)} disc ${m(3)} treats ${m(4)}`); } console.log('homes', homes, 'lost', lost); console.log(stats); console.log('first (s) run0', firsts[0]);
