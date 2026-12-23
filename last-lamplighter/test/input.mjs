import { launch, url, shot } from './browser.mjs';
const file = url(process.argv[2]);
const b = await launch();
const p = await b.newPage({ viewport: { width: 1600, height: 900 } }); const logs = new Set(); p.on('console', m => logs.add(`[${m.type()}] ${m.text()}`)); p.on('pageerror', e => logs.add('[pageerror] ' + e.message));
await p.goto(`${file}?seed=3`); await p.waitForTimeout(3000);
const st = () => p.evaluate(() => { const s = __game.state(), q = __game.sim.man; return { mode: s.mode, run: s.run, level: s.district, x: +q.x.toFixed(2), z: +q.z.toFixed(2), pst: q.state, e: +q.fuel.toFixed(1) }; });
await p.evaluate(() => { __game.sim.god = true; }); // open ground at the start of the docks, so the direction check is not stopped by a wall
await p.evaluate(() => { const L = __game.sim.level, b = L.bands[0]; __game.act('place', { x: L.start.x, z: L.start.z }); });
console.log('hud keys', await p.evaluate(() => Object.keys(__game.state()).join()));
await p.mouse.click(1520, 868); await p.waitForTimeout(200); console.log('after sound hint', (await st()).mode);
await p.waitForTimeout(1500);
const a = await st(); await p.keyboard.press('Space'); await p.waitForTimeout(60); const c = await st(); console.log('first key', a, c);
await p.evaluate(() => { __game.sim.man.fuel = 30; __game.sim.man.cans = 5; }); await p.waitForTimeout(1500); await p.keyboard.press('Space'); await p.waitForTimeout(60); console.log('second space', (await st()).pst);
await p.waitForTimeout(1800); await p.keyboard.press('Shift'); await p.waitForTimeout(60); console.log('shift', (await st()).pst); await p.waitForTimeout(700);
for (const k of ['w', 'a', 's', 'd', 'ArrowUp', 'ArrowLeft']) { const s0 = await st(); await p.keyboard.down(k); await p.waitForTimeout(450); const s1 = await st(); await p.keyboard.up(k); const dx = s1.x - s0.x, dz = s1.z - s0.z; console.log(k, 'right', ((dx - dz) / Math.SQRT2).toFixed(2), 'up', (-(dx + dz) / Math.SQRT2).toFixed(2)); }
const t = Date.now(); let m; do { await p.waitForTimeout(200); m = await st(); } while (m.mode !== 'attract' && Date.now() - t < 30000); console.log('back to', m.mode, ((Date.now() - t) / 1000).toFixed(1) + 's', 'run', m.run);
for (const [w, h] of [[1920, 1080], [900, 1200], [390, 844], [2560, 1080], [1280, 720]]) { await p.setViewportSize({ width: w, height: h }); await p.waitForTimeout(1200); const r = await p.evaluate(() => { const c = document.querySelector('canvas').getBoundingClientRect(); return [c.width, c.height, document.documentElement.scrollWidth, document.documentElement.scrollHeight, __game.perf().fps]; }); console.log(w, h, r.join(' ')); await p.screenshot({ path: shot(`s_${w}.png`) }); }
const mem = []; for (let i = 0; i < 28; i++) { await p.evaluate(i => __game.act('setDistrict', i % 7), i); await p.waitForTimeout(350); if (i % 7 == 3) mem.push(await p.evaluate(() => { const f = __game.perf(); return [f.geometries, f.textures, f.programs]; })); } console.log('mem at same level', JSON.stringify(mem));
console.log([...logs]); await b.close();
