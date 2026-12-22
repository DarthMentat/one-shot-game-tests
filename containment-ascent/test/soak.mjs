import { Sim } from '../src/sim.js';
const runs = +process.argv[2] || 6, secs = +process.argv[3] || 900, only = process.argv[4]; const dt = 1 / 60; let wd = 0, T0 = performance.now(), simT = 0; const lev = {}; let deaths = {}, esc = 0, bad = {}; let fightT = 0, playT = 0, idleT = 0, stats = {}, first = [];
for (let r = 0; r < runs; r++) {
  const s = new Sim(1234 + r * 777); if (only) { s.startLevel = +only; s.newRun(); } s.ai.log = m => { wd++; if (wd < 12) console.log('  run', r, 't', s.runTime.toFixed(0), m); }; let lt = 0, li = 0, lx = s.player.x, lz = s.player.z, still = 0, run = s.run, lastLv = s.floor, maxStill = 0;
  for (let k = 0; k < secs * 60; k++) {
    const ph = s.phase, fl = s.floor, tl = s.levelTime; s.step(dt); simT += dt; const p = s.player; for (const e of s.events) { if (e.type === 'ascend') { (lev[fl] ||= []).push([tl, p.hp / p.maxHp, p.upg.blade + p.upg.health + p.upg.flare]); } if (e.type === 'death') deaths[fl] = (deaths[fl] || 0) + 1; if (e.type === 'escape') { esc++; console.log('  escape run', r, 'time', s.runTime.toFixed(0), 'slain', s.slain); } } s.events.length = 0;
    if (s.phase === 'play') { playT += dt; if (s.enemies.some(e => e.aware && Math.hypot(e.x - p.x, e.z - p.z) < 8)) fightT += dt; if (Math.hypot(p.x - lx, p.z - lz) < .02 && p.state === 'move') { still += dt; if (still > .8) idleT += dt; maxStill = Math.max(maxStill, still); } else still = 0; lx = p.x; lz = p.z;
      // invariants
      const z = s.level.zoneAt(p.x, p.z); if (!z && !s.level.doors.some(d => Math.hypot(d.x - p.x, d.z - p.z) < 2)) bad.outside = (bad.outside || 0) + 1;
      for (const o of s.nav.solids) { if (o.c) { if (Math.hypot(p.x - o.x, p.z - o.z) < o.r + p.r - .06) bad.inprop = (bad.inprop || 0) + 1; } else if (p.x > o.x0 - p.r + .06 && p.x < o.x1 + p.r - .06 && p.z > o.z0 && p.z < o.z1) bad.inwall = (bad.inwall || 0) + 1; }
      for (const e of s.enemies) { if (e.hop < .9 && Math.hypot(e.x - p.x, e.z - p.z) < e.r + p.r - .12) bad.overlap = (bad.overlap || 0) + 1; for (const o of s.nav.solids) if (!o.c && e.x > o.x0 && e.x < o.x1 && e.z > o.z0 && e.z < o.z1) bad.einwall = (bad.einwall || 0) + 1; } if (!Number.isFinite(p.x + p.z + p.hp)) throw new Error('NaN'); if (s.tokens < 0 || s.tokens > 6) bad.tokens = (bad.tokens || 0) + 1; }
  }
  for (const k in s.stats) stats[k] = (stats[k] || 0) + s.stats[k]; first.push(s.first);
}
console.log('sim speed x', (simT / ((performance.now() - T0) / 1000)).toFixed(0), 'watchdogs', wd, 'per hour', (wd / simT * 3600).toFixed(1)); console.log('invariant violations', bad, 'enemy-near fraction', (fightT / playT).toFixed(2), 'idle fraction', (idleT / playT).toFixed(3));
for (const l in lev) { const a = lev[l], m = i => a.reduce((s, x) => s + x[i], 0) / a.length; console.log(`L${l} clears ${a.length} time avg ${m(0).toFixed(0)} min ${Math.min(...a.map(x => x[0])).toFixed(0)} max ${Math.max(...a.map(x => x[0])).toFixed(0)} hp ${m(1).toFixed(2)} upg ${m(2).toFixed(1)} deaths ${deaths[l] || 0}`); } console.log('deaths', deaths, 'escapes', esc); console.log(stats); console.log('first-times run0', first[0]);
