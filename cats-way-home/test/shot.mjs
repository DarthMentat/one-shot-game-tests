// usage: node test/shot.mjs <entry.js> <outPrefix> [--w 1280 --h 720 --at 1.0,3.0 --eval "js" ]
// Bundles the entry (which may import from ../src), runs it full-window in headless Chrome on the GPU and saves screenshots at the given times (seconds). Prints console errors/warnings.
import { launch, url } from './browser.mjs'; import esbuild from 'esbuild'; import { writeFileSync, unlinkSync, mkdirSync } from 'fs'; import { resolve, dirname } from 'path';
const a = process.argv.slice(2), opt = (n, d) => { const i = a.indexOf('--' + n); return i < 0 ? d : a[i + 1]; };
const [entry, out] = a; const W = +opt('w', 1280), H = +opt('h', 720), at = opt('at', '1.5').split(',').map(Number), ev = opt('eval', '');
const r = await esbuild.build({ entryPoints: [entry], bundle: true, write: false, format: 'iife', logLevel: 'error' });
const html = resolve(`${out}.tmp.html`); mkdirSync(dirname(html), { recursive: true }); writeFileSync(html, `<!doctype html><meta charset=utf8><style>html,body{margin:0;height:100%;background:#000;overflow:hidden}canvas{display:block;width:100vw;height:100vh}</style><canvas id=c></canvas><script>${r.outputFiles[0].text.replace(/<\/script/g, '<\\/script')}</script>`);
const b = await launch();
const p = await b.newPage({ viewport: { width: W, height: H } }); const logs = [];
p.on('console', m => { if (m.type() !== 'log' || a.includes('--logs')) logs.push(`[${m.type()}] ${m.text()}`); }); p.on('pageerror', e => logs.push('[pageerror] ' + e.message + '\n' + (e.stack || '').split('\n').slice(0, 4).join('\n')));
await p.goto(url(html)); let t = 0; for (const s of at) { await p.waitForTimeout(Math.max(0, (s - t) * 1000)); t = s; if (ev) console.log('eval:', JSON.stringify(await p.evaluate(ev))); await p.screenshot({ path: `${out}_${s}.png` }); console.log(`${out}_${s}.png`); }
console.log(logs.slice(0, 20).join('\n') || 'no console errors/warnings'); await b.close(); unlinkSync(html);
