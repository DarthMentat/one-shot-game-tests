// node test/play.mjs <html> <outPrefix> --w --h --at 1,3 --q "seed=1" --eval js --pre js
import { launch, url } from './browser.mjs'; const a = process.argv.slice(2), opt = (n, d) => { const i = a.indexOf('--' + n); return i < 0 ? d : a[i + 1]; };
const [f, out] = a, at = opt('at', '2').split(',').map(Number), ev = opt('eval', '0'), pre = opt('pre', '');
const b = await launch();
const p = await b.newPage({ viewport: { width: +opt('w', 1920), height: +opt('h', 1080) } }); const logs = [];
p.on('console', m => logs.push(`[${m.type()}] ${m.text()}`)); p.on('pageerror', e => logs.push('[pageerror] ' + e.message + '\n' + (e.stack || '').split('\n').slice(0, 5).join('\n')));
await p.goto(url(f) + '?' + opt('q', 'seed=7')); if (pre) await p.evaluate(pre); let t = 0; for (const s of at) { await p.waitForTimeout(Math.max(0, (s - t) * 1000)); t = s; if (ev !== '0') console.log(s, JSON.stringify(await p.evaluate(ev))); await p.screenshot({ path: `${out}_${s}.png` }); }
console.log([...new Set(logs)].slice(0, 6).join('\n') || 'console clean'); await b.close();
