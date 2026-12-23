// pictures of a real run at given seconds: node test/tour.mjs <html> <name> <seed> <district> <step seconds> <count> [speed]
import { launch, url, shot } from './browser.mjs';
const [f, name, seed = '3', d = '0', step = '4', n = '8', speed = '1'] = process.argv.slice(2), b = await launch(), p = await b.newPage({ viewport: { width: 1600, height: 900 } }), logs = new Set(), pics = [];
p.on('console', m => logs.add(m.text())); p.on('pageerror', e => logs.add('PE ' + e.stack));
await p.goto(url(f) + '?seed=' + seed); await p.evaluate(([d, s]) => { if (d) __game.act('setDistrict', d); __game.act('speed', s); }, [+d, +speed]);
for (let i = 0; i < +n; i++) { await p.waitForTimeout(step * 1000); pics.push(await p.screenshot({ path: shot(`${name}_${i}.png`) })); console.log(i, await p.evaluate(() => { const s = __game.state(), q = __game.perf(); return [s.phase, s.district, s.goal, s.man.state, s.man.act, (s.progress * 100 | 0) + '%', 'fuel', s.fuel | 0, 'hp', s.resilience | 0, 'w', s.watchers, 'p', s.people, 'v', s.vehicles, q.fps | 0].join(' '); })); }
const q = await b.newPage({ viewport: { width: 2000, height: Math.ceil(pics.length / 2) * 562 } }); await q.setContent('<body style="margin:0;font-size:0">' + pics.map(x => `<img width=1000 height=562 src="data:image/png;base64,${x.toString('base64')}">`).join('')); await q.waitForTimeout(300); await q.screenshot({ path: shot(name + '.png') });
console.log([...logs].slice(0, 5).join('\n') || 'console clean'); await b.close();
