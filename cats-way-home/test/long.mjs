// unattended run: node test/long.mjs <html>   progress, frame hitches, then memory over 60 district loads
import { launch, url } from './browser.mjs';
const b = await launch();
const p = await b.newPage({ viewport: { width: 1920, height: 1080 } }); const logs = new Set(); p.on('console', m => logs.add(`[${m.type()}] ${m.text()}`)); p.on('pageerror', e => logs.add('[pageerror] ' + e.message));
await p.goto(url(process.argv[2] || "index.html") + '?seed=11');
await p.evaluate(() => { window.__h = []; let l = performance.now(); const f = t => { const n = performance.now(); if (n - l > 34) __h.push([+(n / 1000).toFixed(1), Math.round(n - l), __game.state().district]); l = n; requestAnimationFrame(f); }; requestAnimationFrame(f); });
let last = ''; for (let i = 0; i < 40; i++) { await p.waitForTimeout(5000); const s = await p.evaluate(() => { const s = __game.state(); return [s.district, s.phase, s.energy.toFixed(1), s.composure.toFixed(1), s.treats, s.discoveries, s.goal, __game.perf().fps | 0, __game.perf().textures].join(' | '); }); if (i % 4 == 3) console.log((i + 1) * 5 + 's', s); }
console.log('hitches >34ms', JSON.stringify(await p.evaluate(() => __h)));
const mem = []; for (let i = 0; i < 60; i++) { await p.evaluate(i => __game.act('setDistrict', i % 6), i); await p.waitForTimeout(250); if (i % 6 == 5) mem.push(await p.evaluate(() => { const f = __game.perf(); return [f.geometries, f.textures, f.programs]; })); } console.log('mem', JSON.stringify(mem)); console.log([...logs]); await b.close();
