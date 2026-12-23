// one picture sheet of all districts: node test/sheet.mjs <html> <name> [seedbase] [seconds] [district,...|all] [restored 0..1]
import { launch, url, shot } from './browser.mjs';
const [f, name, seed = '20', sec = '5', ds, done = '0'] = process.argv.slice(2), b = await launch(), p = await b.newPage({ viewport: { width: 1600, height: 900 } }), logs = new Set(), pics = [];
p.on('console', m => logs.add(m.text())); p.on('pageerror', e => logs.add('PE ' + e.stack));
for (const d of ds && ds !== 'all' ? ds.split(',').map(Number) : [0, 1, 2, 3, 4, 5, 6]) {
  await p.goto(url(f) + '?seed=' + (+seed + d)); await p.evaluate(([d, k]) => { __game.sim.god = true; __game.act('setDistrict', d); if (k) __game.act('restore', k); }, [d, +done]); await p.waitForTimeout(sec * 1000); pics.push(await p.screenshot({ path: shot(`${name}_${d}.png`) }));
  console.log(d, await p.evaluate(() => { const q = __game.perf(), s = __game.state(); return [q.fps | 0, q.cpu.toFixed(1) + ' ms', q.calls, q.tris, JSON.stringify(q.loadMs), __game.sim.level.axis, s.man.state, s.goal].join(' | '); }));
}
const W = 1000, H = Math.round(W * 9 / 16), n = pics.length, q = await b.newPage({ viewport: { width: W * (n > 1 ? 2 : 1), height: H * Math.ceil(n / 2) } });
await q.setContent('<body style="margin:0;font-size:0">' + pics.map(x => `<img width=${W} height=${H} src="data:image/png;base64,${x.toString('base64')}">`).join('')); await q.waitForTimeout(300); await q.screenshot({ path: shot(name + '.png') });
console.log([...logs].slice(0, 5).join('\n') || 'console clean'); await b.close();
