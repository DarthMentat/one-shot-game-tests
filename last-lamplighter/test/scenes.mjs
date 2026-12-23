// what must hold in every district, in the browser: node test/scenes.mjs [html]
import { launch, url } from './browser.mjs';
const b = await launch(), p = await b.newPage({ viewport: { width: 1280, height: 720 } }), logs = new Set(); let bad = 0;
p.on('console', m => logs.add(m.text())); p.on('pageerror', e => logs.add('PE ' + e.stack));
const ok = (v, what, more = '') => { if (!v) bad++; console.log(v ? 'ok  ' : 'FAIL', what, more); };
const S = () => p.evaluate(() => __game.state()), until = (f, a, s = 30) => p.waitForFunction(f, a, { timeout: s * 1000 }).then(() => true, () => false);
await p.goto(url(process.argv[2] || 'index.html') + '?seed=5'); await p.waitForFunction(() => window.__game?.perf().calls > 0);

for (let d = 0; d < 6; d++) {
  await p.evaluate(d => { __game.sim.god = true; __game.act('setDistrict', d); }, d); await p.waitForTimeout(300); const one = await p.evaluate(() => { const s = __game.sim, L = s.level, t = L.things.find(t => t.kind === 'lamp' && !t.done && !t.auto), a = s.progress; s.begin(t); s.man.st = s.man.dur; s.stepWork(1 / 60, false); return [Math.round((s.progress - a) * L.total), L.things.filter(t => s.counts(t) && t.done).length === L.doneN]; });
  ok(one[0] === 1 && one[1], `district ${d + 1}: a lamp lit by hand counts once`, one[0]);
  await p.evaluate(() => { const L = __game.sim.level, k = L.byId.get(L.finale.key), s = __game.sim; for (const t of L.things) if (t !== k && !t.auto && !t.done && (s.counts(t) || t.kind === 'valve' || t.kind === 'part')) t.kind === 'lamp' ? s.spark(t) : s.finish(t); __game.act('place', { x: k.use.x, z: k.use.z }); if (k.kind === 'lamp') { s.begin(k); s.man.st = s.man.dur * .7; s.stepWork(1 / 60, false); s.set('stagger', .4); } else s.finish(k); });
  ok(await until(() => __game.sim.level.finale.state === 'done' && __game.state().exitOpen, null, 14), `district ${d + 1}: the great moment runs and opens the way on`);
}
const was = await p.evaluate(() => { __game.act('setDistrict', 2); const s = __game.sim, L = s.level; return [L.doneN, L.things.filter(t => t.done).length, s.progress]; }); await p.waitForTimeout(400);
ok(was[2] === 1 && await p.evaluate(() => __game.sim.level.bands.every(b => b.lit === 1 && b.life > .5)), 'going back to district 3: still restored and inhabited', JSON.stringify(was));

const run = (await S()).run; await p.evaluate(() => __game.act('lose')); ok(await until(() => __game.state().phase === 'lost', null, 5), 'exhausted: the journey ends'); await p.waitForTimeout(4200);
await p.screenshot({ path: 'shots/card_lost.png' }); ok(await until(r => __game.state().run > r && __game.state().district === 1 && __game.state().lampsLit === 0, run, 25), 'a fresh journey starts by itself after failure');

await p.evaluate(() => { const s = __game.sim; s.god = true; __game.act('setDistrict', 6); const L = s.level, k = L.byId.get(L.finale.key); for (const t of L.things) if (t !== k && !t.auto && !t.done && (s.counts(t) || t.kind === 'valve' || t.kind === 'part')) t.kind === 'lamp' ? s.spark(t) : s.finish(t); __game.act('place', { x: k.use.x, z: k.use.z }); k.kind === 'lamp' ? s.spark(k) : s.finish(k); });
ok(await until(() => __game.state().phase === 'dawn', null, 3), 'the heart of the city starts the sunrise'); ok(await until(() => __game.state().phase === 'won', null, 60), 'the sun is up'); await p.waitForTimeout(4000); await p.screenshot({ path: 'shots/card_won.png' });
const st = await S(); ok(st.dawn > .98 && st.watchers === 0, 'full daylight, no creature left', JSON.stringify([st.dawn, st.watchers])); const r2 = st.run;
ok(await until(r => __game.state().run > r && __game.state().district === 1 && __game.state().dawn === 0, r2, 30), 'a fresh journey starts by itself after the sunrise');
ok(!logs.size, 'console clean', [...logs].slice(0, 4).join('\n')); console.log(bad ? `${bad} FAILED` : 'ALL PASSED'); await b.close(); process.exit(bad ? 1 : 0);
