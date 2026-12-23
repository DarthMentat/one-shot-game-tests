import { launch, url, shot } from './browser.mjs';
const file = url(process.argv[2]); let fails = 0; const ok = (n, v, x = '') => { if (!v) fails++; console.log(v ? 'ok  ' : 'FAIL', n, x); };
const b = await launch();
const logs = new Set(), watch = p => { p.on('console', m => logs.add(m.text())); p.on('pageerror', e => logs.add('PE ' + e.stack)); };
const cx = await b.newContext({ viewport: { width: 1600, height: 900 } }), p = await cx.newPage(); watch(p); const w = ms => p.waitForTimeout(ms);
await p.goto(`${file}?seed=3`); await w(3000);
/** a low lantern makes the use key refill; but not while the demo steers: it would refill by itself */
const cnt = g => g.evaluate(() => { const s = __game.sim.stats, m = __game.sim.man; if (__game.state().mode === 'player') { m.fuel = 30; m.cans = 9; } else m.fuel = m.maxFuel; m.stamina = 100; return [(s.refill || 0) + (m.state === 'work' ? 1 : 0), s.dodge || 0]; });
/** runs f, then waits for an action (0, here: refilling) or a sidestep (1) that was not there before */
const hits = async (g, i, f, ms = 500) => { const a = (await cnt(g))[i]; await f(); for (let k = 0; k * 25 < ms; k++) { if ((await cnt(g))[i] > a) return true; await g.waitForTimeout(25); } return false; };
const st = () => p.evaluate(() => { const s = __game.state(); return { mode: s.mode, paused: s.paused, run: s.run, level: s.district, t: s.time, x: s.x, z: s.z, act: s.man.state }; });
const calm = () => p.evaluate(() => { __game.sim.god = true; __game.act('rest'); });
/** standing free, nobody steering */
const settle = async (g = p) => { for (let i = 0; i < 200; i++) { if (await g.evaluate(() => __game.sim.man.state === 'move' && __game.sim.man.dodgeCd < 0)) return; await g.waitForTimeout(30); } };
await calm();
await p.keyboard.press('Escape'); await w(100); let a = await st(); await w(600); let c = await st(); ok('esc pauses, demo keeps its pilot', a.paused && a.mode === 'attract' && a.t === c.t);
await p.screenshot({ path: shot('m1.png') });
await p.keyboard.press('Space'); await w(300); c = await st(); ok('space on RESUME resumes, still demo, no action taken over', !c.paused && c.mode === 'attract' && c.t > a.t);
await p.keyboard.press('Escape'); await w(50); await p.keyboard.press('Escape'); await w(100); ok('esc closes', !(await st()).paused);
// slot positions from the panel
const at = async (r, c) => p.evaluate(([r, c]) => { const e = document.querySelector('[role=dialog] canvas').getBoundingClientRect(), s = e.width / 183, x = r < 9 ? [76, 126][c] + 24 : (c ? 93 : 9) + 40, y = r < 9 ? 37 + r * 13 + 5 : 160 + (r - 9) * 17 + 7; return [e.left + x * s, e.top + y * s]; }, [r, c]);
const click = async (r, c, o) => p.mouse.click(...await at(r, c), o); const keysOf = () => p.evaluate(() => JSON.parse(localStorage.getItem('last-lamplighter.keys')));
await p.keyboard.press('p'); await w(50); ok('P pauses', (await st()).paused);
await click(4, 0); await w(50); await p.screenshot({ path: shot('m2.png') }); await p.keyboard.press('j'); await w(50); ok('use -> J', (await keysOf()).use[0] === 'KeyJ');
await click(5, 0); await p.keyboard.press('m'); await w(50); let k = await keysOf(); ok('conflict swaps', k.run[0] === 'KeyM' && k.sound[0] === 'Shift'); await p.screenshot({ path: shot('m3.png') });
await click(7, 1); await p.keyboard.press('Escape'); await w(50); ok('esc cancels capture, menu stays', (await st()).paused && (await keysOf()).sound[1] === null);
await click(7, 1); await p.keyboard.press('F5'); await w(50); ok('F-key refused', (await keysOf()).sound[1] === null);
await click(7, 1); await p.mouse.click(300, 300, { button: 'middle' }); await w(50); ok('mouse button binds', (await keysOf()).sound[1] === 'Mouse1' && (await st()).paused);
await click(9, 0); await w(300); ok('click RESUME: not a takeover', (await st()).mode === 'attract' && !(await st()).paused);
await settle(); { const j = await hits(p, 0, () => p.keyboard.press('j'), 350); c = await st(); ok('first key only takes over', c.mode === 'player' && !j, c.act); }
await settle(); ok('old action key is dead', !await hits(p, 0, () => p.keyboard.press('Space'), 350)); await settle(); ok('J acts', await hits(p, 0, () => p.keyboard.press('j'))); await w(1500);
await settle(); ok('tapping M sidesteps', await hits(p, 1, () => p.keyboard.press('m'))); await w(1100);
await settle(); ok('left click acts', await hits(p, 0, () => p.mouse.click(700, 400))); await w(1600); await settle(); await p.mouse.move(700, 400); await p.mouse.down({ button: 'right' }); await w(400); ok('right button raises the lantern', await p.evaluate(() => __game.sim.man.raise > .5)); await p.mouse.up({ button: 'right' }); await w(500);
await settle(); ok('holding M runs, no sidestep', !await hits(p, 1, async () => { await p.keyboard.down('w'); await p.keyboard.down('m'); await w(450); await p.keyboard.up('m'); await p.keyboard.up('w'); }, 200));
await p.keyboard.down('w'); await w(200); await p.keyboard.press('Escape'); await w(16000); await p.keyboard.press('Escape'); await w(150); a = await st(); await w(300); c = await st(); await p.keyboard.up('w'); ok('16 s pause keeps player in control, held key does not run on', c.mode === 'player' && Math.hypot(a.x - c.x, a.z - c.z) < .6);
await p.reload(); await w(1500); ok('bindings survive reload', (await keysOf()).use[0] === 'KeyJ'); await calm(); await p.keyboard.press('w'); await w(400); await settle(); ok('J acts after reload', await hits(p, 0, () => p.keyboard.press('j')));
await p.evaluate(() => __game.act('setDistrict', 4)); await w(500); await p.keyboard.press('Escape'); await w(50);
await click(9, 1); await w(50); c = await st(); ok('restart asks first', c.paused && c.level === 5); await p.screenshot({ path: shot('m4.png') }); await click(9, 1); await w(500); c = await st(); ok('restart -> fresh run at the docks', c.level === 1 && c.run === 2 && !c.paused && c.t < 1.5, JSON.stringify(c));
await p.evaluate(() => { __game.act('lose'); }); await w(4500); await p.keyboard.press('Escape'); await w(11000); c = await st(); ok('journey-ended card waits while paused', c.run === 2); await click(9, 1); await click(9, 1); await w(500); c = await st(); ok('restart from the card', c.run === 3 && c.level === 1); await calm();
await p.keyboard.press('Escape'); await click(10, 1); await click(10, 1); await w(50); ok('reset keys', (await keysOf()).use[0] === 'Space' && (await keysOf()).run[0] === 'Shift');
await click(10, 0); await w(400); ok('sound toggles in menu, stays silent while paused', await p.evaluate(() => /mute/i.test(document.querySelector('[aria-label*="sound"]').getAttribute('aria-label'))));
for (const [x, y] of [[1280, 720], [390, 844], [844, 390], [2560, 1440]]) { await p.setViewportSize({ width: x, height: y }); await w(300); const r = await p.evaluate(() => { const r = document.querySelector('[role=dialog] canvas').getBoundingClientRect(); return [r.left, r.top, r.right, r.bottom].map(Math.round); }); ok(`fits ${x}x${y}`, r[0] >= 0 && r[1] >= 0 && r[2] <= x && r[3] <= y, r.join()); await p.screenshot({ path: shot(`mr${x}.png`) }); }
await p.setViewportSize({ width: 1600, height: 900 }); await p.keyboard.press('Escape'); await w(200);
const ic = await p.evaluate(() => { const r = document.querySelector('[aria-label="Pause menu"]').getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; }); await p.mouse.click(...ic); await w(80); ok('pause icon', (await st()).paused, ic.map(Math.round).join());
await p.keyboard.press('ArrowUp'); await p.keyboard.press('ArrowRight'); await p.keyboard.press('Enter'); await w(50); ok('Esc slot locked / pause slot 2 capturable by keyboard', /PRESS A KEY/.test(await p.evaluate(() => document.querySelector('[role=dialog]').getAttribute('aria-label')))); await p.keyboard.press('Escape'); await p.keyboard.press('Escape'); await w(100);
// simulated gamepad
await p.evaluate(() => { __game.act('attract'); const g = window.__pad = { connected: true, axes: [0, 0], buttons: Array.from({ length: 17 }, () => ({ pressed: false })) }; navigator.getGamepads = () => [g]; }); const pad = async (i, ms = 90) => { await p.evaluate(i => { __pad.buttons[i].pressed = true; }, i); await w(ms); await p.evaluate(i => { __pad.buttons[i].pressed = false; }, i); await w(90); };
await pad(9); ok('pad start pauses', (await st()).paused); await pad(0, 300); c = await st(); ok('pad A resumes without acting or taking over', !c.paused && c.mode === 'attract', JSON.stringify(c)); await pad(9); await pad(9, 300); c = await st(); ok('pad start resumes', !c.paused && c.mode === 'attract');
await settle(); ok('pad button takes over, no action', !await hits(p, 0, () => pad(0), 300) && (await st()).mode === 'player'); await settle(); ok('pad A acts', await hits(p, 0, () => pad(0))); await w(1500); await settle(); ok('pad B sidesteps', await hits(p, 1, () => pad(1)));
await cx.close();
// touch
const tx = await b.newContext({ viewport: { width: 844, height: 390 }, hasTouch: true, isMobile: true }), t = await tx.newPage(); watch(t); await t.goto(`${file}?seed=4`); await t.waitForTimeout(1500); await t.evaluate(() => { __game.sim.god = true; }); const ts = () => t.evaluate(() => { const s = __game.state(); return [s.mode, s.paused, s.man.state]; });
const ip = await t.evaluate(() => { const r = document.querySelector('[aria-label="Pause menu"]').getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; }); await t.touchscreen.tap(...ip); await t.waitForTimeout(150); ok('touch: icon pauses', (await ts())[1]);
const rp = await t.evaluate(() => { const e = document.querySelector('[role=dialog] canvas').getBoundingClientRect(), s = e.width / 183; return [e.left + 49 * s, e.top + 167 * s]; }); await t.touchscreen.tap(...rp); await t.waitForTimeout(150); let u = await ts(); ok('touch: resume, still demo', !u[1] && u[0] === 'attract', u.join());
await settle(t); { await t.evaluate(() => __game.act('rest')); await settle(t); await t.touchscreen.tap(700, 150); await t.waitForTimeout(350); u = await ts(); ok('touch: first tap only takes over', u[0] === 'player' && u[2] === 'move', u.join()); } // (hits() lowers the fuel, which would make the demo itself refill)
await settle(t); ok('touch: second tap acts', await hits(t, 0, () => t.touchscreen.tap(700, 150)));
ok('console clean', logs.size === 0, [...logs].slice(0, 5).join('\n')); console.log(fails ? fails + ' FAILED' : 'ALL PASSED'); process.exitCode = fails ? 1 : 0; await b.close();
