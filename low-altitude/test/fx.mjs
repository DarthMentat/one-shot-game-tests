// usage: node test/fx.mjs --scene boom,water --theme 0,1 [--row 2] [--tile 330] | --stress 1 | --full boom:3:0.3 . Writes shots/fx/<scene>_<theme>.png. Scenes: test/entries/fx.js
import { launch, url } from './browser.mjs'; import esbuild from 'esbuild'; import { writeFileSync, unlinkSync, mkdirSync } from 'fs'; import { resolve } from 'path';
const a = process.argv.slice(2), O = {}; for (let i = 0; i < a.length; i += 2) O[a[i].slice(2)] = a[i + 1]; mkdirSync('shots/fx', { recursive: true });
const r = await esbuild.build({ entryPoints: [new URL('./entries/fx.js', import.meta.url).pathname], bundle: true, write: false, format: 'esm', logLevel: 'error', loader: { '.bin': 'binary' } }), b = await launch(['--enable-precise-memory-info']), save = (n, d) => { writeFileSync(`shots/fx/${n}.png`, Buffer.from(d.split(',')[1], 'base64')); console.log(`shots/fx/${n}.png`); };
for (const th of (O.theme || '0').split(',')) {
  const html = resolve(`shots/fx/_${process.pid}_${th}.html`); writeFileSync(html, `<!doctype html><meta charset=utf8><style>html,body{margin:0;height:100%;background:#000;overflow:hidden}canvas{display:block;width:100vw;height:100vh}</style><canvas id=c></canvas><script>window.OPT=${JSON.stringify({ ...O, theme: th })}</script><script type=module>${r.outputFiles[0].text.replace(/<\/script/g, '<\\/script')}</script>`);
  const p = await b.newPage({ viewport: { width: +(O.w || 1920), height: +(O.h || 1080) } }), logs = []; p.on('console', m => logs.push(`[${m.type()}] ${m.text()}`)); p.on('pageerror', e => logs.push('[pageerror] ' + e.message + '\n' + (e.stack || '').split('\n').slice(0, 5).join('\n')));
  try { await p.goto(url(html)); await p.waitForFunction('window.READY', null, { timeout: 60000 });
    if (O.stress) { const s = await p.evaluate(n => window.stress(n), +O.stress > 1 ? +O.stress : 10); save('stress_' + th, s.img); delete s.img; console.log(JSON.stringify(s, null, 1)); }
    else if (O.full) { const [n, row, t] = O.full.split(':'); save(`full_${n}_${th}`, await p.evaluate(([n, r, t]) => window.full(n, r, t), [n, +row, +t])); }
    else for (const s of (O.scene || 'boom').split(',')) save(`${s}_${th}`, await p.evaluate(n => window.sheet(n), s));
  } catch (e) { console.log('ERROR', e.message.slice(0, 1500)); }
  console.log(logs.slice(0, 10).join('\n').slice(0, 3500) || 'no console output'); await p.close(); unlinkSync(html);
}
await b.close();
