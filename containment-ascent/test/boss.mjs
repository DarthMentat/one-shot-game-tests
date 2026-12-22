import { launch, url, shot } from './browser.mjs';
const b = await launch();
const p = await b.newPage({ viewport: { width: 1600, height: 900 } }); const logs = new Set(); p.on('console', m => logs.add(`[${m.type()}] ${m.text()}`)); p.on('pageerror', e => logs.add('[pageerror] ' + e.message + (e.stack || '').split('\n')[1]));
await p.goto(url(process.argv[2]) + '?seed=5'); await p.waitForTimeout(500);
for (const l of [2, 5, 8]) { await p.evaluate(l => { const g = __game, s = g.sim; g.act('setLevel', l); s.god = true; const r = s.level.rooms[s.level.exitRoom]; for (let i = 0; i < 4; i++) { g.act('upgrade', 'flare'); } const q = s.nav.nearestOpen(r.cx + 2, r.cz + 3); g.act('teleport', { x: s.nav.cx(q), z: s.nav.cz(q) }); if (s.boss) s.boss.aware = true; }, l);
  let n = 0; const seen = new Set(); for (let i = 0; i < 120 && n < 5; i++) { await p.waitForTimeout(80); const st = await p.evaluate(() => __game.sim.boss ? __game.sim.boss.state : 'none'); if (!seen.has(st) && /slamWind|charge$|spit$|stunned|dying|chase|summon$/.test(st)) { seen.add(st); await p.waitForTimeout(st == 'slamWind' ? 450 : 60); await p.screenshot({ path: shot(`r_b${l}_${st}.png`) }); n++; } }
  await p.evaluate(() => __game.sim.boss && __game.sim.hurtEnemy(__game.sim.boss, 9999, 0, 1, 1, false, true)); await p.waitForTimeout(1900); await p.screenshot({ path: shot(`r_b${l}_dead.png`) }); console.log(l, [...seen]); }
await p.evaluate(() => { __game.sim.god = false; __game.act('kill'); }); await p.waitForTimeout(3000); await p.screenshot({ path: shot('r_card.png') });
await p.waitForTimeout(5000); console.log(await p.evaluate(() => { const s = __game.state(); return [s.level, s.phase, s.run, s.mode]; }));
await p.evaluate(() => { __game.act('setLevel', 9); __game.act('escape'); }); await p.waitForTimeout(2500); await p.screenshot({ path: shot('r_esc.png') }); await p.waitForTimeout(6500); console.log(await p.evaluate(() => { const s = __game.state(); return [s.level, s.phase, s.run, s.mode]; }));
console.log([...logs].slice(0, 6)); await b.close();
