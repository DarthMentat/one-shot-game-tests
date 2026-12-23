// real moments of the self-playing run: node test/scenes.mjs [html] [name,name]   (images land in shots/sc_*.png)
// The rules are run ahead until a moment comes up by itself, then the picture is drawn. Nothing is staged, except "lost" (the cat's nerve is taken away).
import { launch, url, shot } from './browser.mjs';
const only = process.argv[3]?.split(','), b = await launch(), logs = new Set();
const p = await b.newPage({ viewport: { width: 1600, height: 900 } }); p.on('console', m => logs.add(`[${m.type()}] ${m.text()}`)); p.on('pageerror', e => logs.add('PE ' + e.stack));
await p.goto(url(process.argv[2] || 'index.html') + '?seed=5'); await p.waitForTimeout(1200);
// name: [district 0-5 or -1 for any, test (S = sim, c = cat), seconds to run on before the picture]
const M = {
  walk: [0, "S.levelTime > 4 && c.state === 'move' && c.speed > 1", 0], run: [-1, "c.state === 'move' && c.speed > 5", .1], crouch: [-1, "c.crouch > .9 && c.speed > .3", .1], under: [-1, "c.low && c.crouch > .8 && c.speed > .4 && S.level.props.some(q => ['wagon', 'dray', 'cart'].includes(q.kind) && Math.hypot(q.x - c.x, q.z - c.z) < 1.6)", .1],
  jumpup: [-1, "c.state === 'air' && c.jump && c.jump.kind === 'up' && c.jt > .4", 0], jumpdown: [-1, "c.state === 'air' && c.jump && c.jump.kind === 'down' && c.jt > .4", 0], climb: [-1, "c.state === 'climb' && c.part === 1", .05], balance: [-1, "c.balance && c.speed > .4 && c.gy > .8", .2],
  groom: [-1, "c.state === 'act' && c.act === 'groom'", .5], sit: [-1, "c.state === 'act' && (c.act === 'watch' || c.act === 'sit')", .5], sniff: [-1, "c.state === 'sniff'", .3], eat: [-1, "c.state === 'eat'", .3], sleep: [-1, "c.state === 'sleep'", 1.2],
  chase: [-1, "S.dogs.some(d => d.state === 'chase' && Math.hypot(d.x - c.x, d.z - c.z) < 5)", .3], baffled: [-1, "S.dogs.some(d => d.state === 'baffled' && Math.hypot(d.x - c.x, d.z - c.z) < 7)", .5], rival: [-1, "S.cats.some(d => d.state === 'warn' && Math.hypot(d.x - c.x, d.z - c.z) < 5)", .4],
  startle: [-1, "c.state === 'startle'", .08], dash: [-1, "c.state === 'dash'", .06], crossing: [2, "S.vehicles.some(v => Math.hypot(v.x - c.x, v.z - c.z) < 6) && c.state === 'act'", .2], drop: [-1, "S.level.hazards.some(h => h.kind === 'drop' && h.phase === 'fall' && Math.hypot(h.x - c.x, h.z - c.z) < 8)", .1],
  topple: [-1, "S.level.hazards.some(h => h.kind === 'topple' && h.phase === 'fall' && Math.hypot(h.x - c.x, h.z - c.z) < 8)", .15], friend: [-1, "S.people.some(q => q.role && ['greet', 'open'].includes(q.state) && Math.hypot(q.x - c.x, q.z - c.z) < 7)", .5],
  advance: [-1, "S.phase === 'advance'", .4], estate: [5, "S.dogs.some(d => d.kind === 'watchdog' && Math.hypot(d.x - c.x, d.z - c.z) < 8)", .2],
  door: [5, "S.homeState === 'open' || S.homeState === 'seen'", .8], eating: [5, "S.homeState === 'eating'", .6], asleep: [5, "S.homeState === 'asleep'", 1.5], home: [5, "S.phase === 'home' && S.phaseT > 1.5", .5],
};
let fails = 0;
for (const [name, [d, test, more]] of Object.entries(M)) {
  if (only && !only.includes(name)) continue;
  const r = await p.evaluate(([d, test, more]) => {
    const G = __game, S = G.sim, f = new Function('S', 'c', 'return !!(' + test + ')'), idle = { mx: 0, mz: 0 }; G.act('pause'); if (S.phase !== 'play') G.act('newRun'); G.act('attract'); if (d >= 0) G.act('setDistrict', d); const t0 = performance.now();
    let t = 0; for (; t < 1500; t += 1 / 60) { S.step(1 / 60, idle); S.events.length = 0; if (f(S, S.cat)) break; if (performance.now() - t0 > 60000) break; }
    if (!f(S, S.cat)) return null; G.act('settle'); for (let k = 0; k < Math.max(2, more * 60); k++) G.act('step', 1 / 60); const s = G.state(); return [Math.round(t) + ' s ahead', s.district, S.level.axis, s.cat.state, s.goal, s.phase, s.home];
  }, [d, test, more]);
  if (!r) { fails++; console.log(name, 'NEVER CAME UP'); continue; } await p.waitForTimeout(80); await p.screenshot({ path: shot('sc_' + name + '.png') }); console.log(name, r.join(' | '));
}
if (!only || only.includes('lost')) { await p.evaluate(() => { __game.act('pause', false); __game.act('newRun'); __game.act('setDistrict', 3); }); await p.waitForTimeout(2500); await p.evaluate(() => __game.act('lose')); await p.waitForTimeout(1500); await p.screenshot({ path: shot('sc_lost1.png') }); await p.waitForTimeout(3500); await p.screenshot({ path: shot('sc_lost2.png') }); await p.waitForTimeout(6000); const s = await p.evaluate(() => [__game.state().district, __game.state().phase]); console.log('after lost', s.join()); if (s.join() !== '1,play') fails++; }
console.log([...logs].slice(0, 5).join('\n') || 'console clean', fails ? fails + ' FAILED' : ''); await b.close(); process.exit(fails || logs.size ? 1 : 0);
