// the sunrise as one picture sheet: node test/dawn.mjs <html> <name> [seed]
import { launch, url, shot } from './browser.mjs';
const [f, name, seed = '26'] = process.argv.slice(2), b = await launch(), p = await b.newPage({ viewport: { width: 1600, height: 900 } }), logs = new Set(), pics = [];
p.on('console', m => logs.add(m.text())); p.on('pageerror', e => logs.add('PE ' + e.stack));
await p.goto(url(f) + '?seed=' + seed); await p.evaluate(() => { __game.sim.god = true; __game.act('setDistrict', 6); const L = __game.sim.level, t = L.byId.get(L.finale.key); __game.act('place', { x: t.use.x, z: t.use.z }); __game.act('restore', 1); });
for (let i = 0; i < 8; i++) { await p.waitForTimeout(3000); pics.push(await p.screenshot({ path: shot(`${name}_${i}.png`) })); console.log(await p.evaluate(() => { const s = __game.state(), q = __game.perf(); return [s.phase, s.dawn.toFixed(2), s.x.toFixed(1), s.z.toFixed(1), q.fps | 0, q.calls, __game.sim.level.axis].join(' '); })); }
const q = await b.newPage({ viewport: { width: 2000, height: 2250 } }); await q.setContent('<body style="margin:0;font-size:0">' + pics.map(x => `<img width=1000 height=562 src="data:image/png;base64,${x.toString('base64')}">`).join('')); await q.waitForTimeout(300); await q.screenshot({ path: shot(name + '.png') });
console.log([...logs].slice(0, 5).join('\n') || 'console clean'); await b.close();
