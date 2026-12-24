import { uniforms, LEVELS, clamp, damp, smooth } from './shared.js';
import { createRender } from './render.js';
import { loadRefined } from './refined.js';
import { createModels } from './models.js';
import { createTerrain } from './terrain.js';
import { createWires } from './wires.js';
import { createFx } from './fx.js';
import { createAudio } from './audio.js';
import { createHud } from './hud.js';
import { createKeys, canon } from './keys.js';
import { createMenu } from './menu.js';
import { Sim } from './sim.js';
import { Pilot } from './pilot.js';

const IDLE_BACK = 15, STEP = 1 / 60, S2 = Math.SQRT1_2;
const q = new URLSearchParams(location.search), seed = q.has('seed') ? +q.get('seed') >>> 0 : (Date.now() ^ (Math.random() * 1e9)) >>> 0;

if (!q.has('base')) try { await loadRefined(); } catch (e) { console.warn('refined models not available, using the base models', e); }

const R = createRender(document.getElementById('c')), { rig, scene } = R, sim = new Sim({ seed: seed % 1e6 + 1, start: clamp((+q.get('level') || 1) - 1, 0, 6) }), pilot = new Pilot(sim);
const models = createModels(scene, { base: q.has('base') }), terrain = createTerrain(R, models), fx = createFx(scene, R, models), wires = createWires(scene), audio = createAudio();
const toggleSound = () => { hud.setSound(audio.toggle()); }, binds = createKeys(), hud = createHud({ onSoundClick: toggleSound, onMenuClick: () => pauseMenu(), keys: binds });
const menu = createMenu({ keys: binds, isSound: () => audio.enabled, onSound: toggleSound, isPixel: () => R.pixel, onPixel: () => { setPixel(!R.pixel); try { localStorage.setItem('low-altitude.pixel', R.pixel ? 1 : 0); } catch { } }, onRestart: () => sim.again(), onUi: kind => audio.onEvent({ type: 'ui', kind }, sim), onClose: () => { audio.setPaused(false); dropInput(); padMute = true; lastInput = now; } });
/** freezes the battle whoever is flying; closing the menu hands the aircraft back to the same pilot */
function pauseMenu() { if (menu.open) return; dropInput(); audio.setPaused(true); menu.show(); }

// ------------------------------------------------------------------ battlefield views
let shown = null, land = null, fadeIn = 1, snap = true, loads = 0, warm = 0, loadMs = 0;
function showLevel() {
  const t0 = performance.now(), L = shown = sim.L; land = terrain.build(L); fx.terrain = land; fx.setLevel(L); wires.build(L); rig.setTheme(L.def); rig.setLamps(L.lamps);
  models.warm(new Set(['fighter', ...L.structs.map(s => s.kind), ...sim.units.map(u => u.kind), ...L.air.mix.map(m => m[0])])); fadeIn = 1; snap = true; warm = 2; slowSkip = 45; loads++; zoomT = 0; loadMs = Math.round(performance.now() - t0);
}
/** compiles and uploads everything behind the opening black: otherwise the first bomber would cost a visible hitch */
function warmUp() { const back = []; scene.traverse(o => { if (!o.isInstancedMesh || o.count) return; back.push([o, o.visible, o.count]); o.visible = true; o.count = 1; }); R.fade = 1; R.render(1e-3, vt); for (const [o, v, n] of back) { o.visible = v; o.count = n; } }

// ------------------------------------------------------------------ input: the first touch of anything only hands over control
const keys = new Map(), MOVE = { up: [0, 1], down: [0, -1], left: [-1, 0], right: [1, 0] }, TAPS = ['missile', 'bomb', 'evade', 'flare'];
let now = 0, lastInput = -99, script = null; const taps = {}; // a press is remembered for a moment: it still counts just before a cooldown ends
const human = { mx: 0, mz: 0, climb: 0, fire: false, missile: false, bomb: false, boost: false, brake: false, evade: false, cm: false }, forget = () => { for (const k of TAPS) taps[k] = -9; }; forget();
/** registers activity; returns true when this very input was the one that took over */
function takeover(by = 'keys') { lastInput = now; if (sim.mode === 'player') return false; sim.mode = 'player'; forget(); sim.emit('takeover', { by }); return true; }
function handback() { sim.mode = 'attract'; lastInput = -99; script = null; pilot.reset(); sim.emit('handback'); }
/** a finished campaign or a lost aircraft: any action starts the next run at once */
const onCard = () => cardUp && sim.carded; let cardUp = false, cardT = 0;
function press(code, by) { const first = takeover(by); if (onCard() && cardT > .8) { sim.again(); keys.set(code, { t: now, mute: true }); return; } keys.set(code, { t: now, mute: first }); const a = binds.action(code); if (!first && TAPS.includes(a)) taps[a] = now; }
const release = code => keys.delete(code), ctrlFlies = () => sim.mode === 'player' && binds.action('Control');
addEventListener('keydown', e => {
  if (menu.open) { menu.key(e); return; } const code = canon(e.code); if (e.metaKey || e.altKey || /^F\d+$/.test(e.code) || e.ctrlKey && !ctrlFlies()) { if (code !== 'Control') return; } const a = binds.action(code); if (a) e.preventDefault();
  if (a === 'pause') { if (!e.repeat) pauseMenu(); return; } if (a === 'sound') { if (!e.repeat) toggleSound(); return; } if (code === 'Control' && sim.mode !== 'player') return; // browser shortcuts begin with it
  if (e.repeat) { lastInput = now; return; } press(code);
});
addEventListener('keyup', e => { release(canon(e.code)); if (e.key === 'Shift') release('Shift'); if (e.key === 'Control') release('Control'); });
// Ctrl brakes and W flies: together they would close the tab
addEventListener('beforeunload', e => { if (keys.has('Control') && ctrlFlies()) e.preventDefault(); });
const touches = new Map(), cv = document.getElementById('c'); let touchT = -1e9;
function dropInput() { keys.clear(); touches.clear(); forget(); }
addEventListener('blur', dropInput);
cv.addEventListener('contextmenu', e => e.preventDefault());
cv.addEventListener('mousedown', e => { if (e.timeStamp - touchT < 900) return; const code = 'Mouse' + e.button, a = binds.action(code); if (a === 'pause') { pauseMenu(); return; } if (a === 'sound') { toggleSound(); return; } press(code); }); // (browsers repeat a tap as a mouse click)
addEventListener('mouseup', e => release('Mouse' + e.button));
// touch: the left half is a virtual stick; on the right half a held finger fires, a swipe up launches a missile, down the strike pod, sideways evades; a second finger there boosts
cv.addEventListener('pointerdown', e => { if (e.pointerType === 'mouse') return; touchT = e.timeStamp; const first = takeover('touch'); if (onCard() && cardT > .8) { sim.again(); return; } touches.set(e.pointerId, { x: e.clientX, y: e.clientY, cx: e.clientX, cy: e.clientY, t: now, left: e.clientX < innerWidth / 2, mute: first, used: false }); });
addEventListener('pointermove', e => { const t = touches.get(e.pointerId); if (!t) return; t.cx = e.clientX; t.cy = e.clientY; lastInput = now; const dx = t.cx - t.x, dy = t.cy - t.y; if (!t.left && !t.used && !t.mute && Math.hypot(dx, dy) > 46) { t.used = true; taps[Math.abs(dx) > Math.abs(dy) ? 'evade' : dy < 0 ? 'missile' : 'bomb'] = now; } });
for (const n of ['pointerup', 'pointercancel']) addEventListener(n, e => { if (e.pointerType !== 'mouse') touchT = e.timeStamp; if (touches.delete(e.pointerId)) lastInput = now; });
const padWas = []; let padMute = false;
function readInput() {
  let sx = 0, sy = 0, held = false; const on = id => binds.list(id).some(c => { const k = c && keys.get(c); return k && !k.mute; });
  for (const [c, k] of keys) { const m = MOVE[binds.action(c)]; held = true; if (m && (!k.mute || now - k.t > .2)) { sx += m[0]; sy += m[1]; } }
  human.climb = (on('climb') ? 1 : 0) - (on('descend') ? 1 : 0); human.fire = on('fire'); human.boost = on('boost'); human.brake = on('brake'); const HOLD = { missile: on('missile'), bomb: on('bomb') };
  let right = 0; for (const t of touches.values()) { held = true; if (t.left || t.mute) { const dx = t.cx - t.x, dy = t.cy - t.y, l = Math.hypot(dx, dy); if (l > 12) { const k = Math.min(1, l / 55) / l; sx += dx * k; sy -= dy * k; } } else { right++; if (now - t.t > .1) human.fire = true; } } if (right > 1) human.boost = true;
  for (const g of navigator.getGamepads ? navigator.getGamepads() : []) {
    if (!g || !g.connected) continue; const ax = g.axes[0] || 0, ay = g.axes[1] || 0, l = Math.hypot(ax, ay), B = i => !!(g.buttons[i] && g.buttons[i].pressed), edge = i => { const p = B(i), e = p && !padWas[i]; padWas[i] = p; return e; }, ry = g.axes[3] || 0;
    let any = false; for (let i = 0; i < g.buttons.length; i++) if (i !== 9 && B(i)) any = true; const st = l > .22 || Math.abs(ry) > .4; if (any || st) { held = true; if (!padMute && takeover('pad')) padMute = true; if (any && !padMute && onCard() && cardT > .8) { sim.again(); padMute = true; } } if (!any) padMute = false;
    if (l > .22) { sx += ax; sy -= ay; } const E = [2, 5, 3, 4, 1, 8].map(edge); if (!padMute) { if (B(0) || B(7)) human.fire = true; if (E[0] || E[1]) taps.missile = now; if (E[2] || E[3]) taps.bomb = now; if (E[4]) taps.evade = now; if (E[5]) taps.flare = now; if (B(6)) human.boost = true; if (B(10) || B(11)) human.brake = true; human.climb += (B(12) ? 1 : 0) - (B(13) ? 1 : 0) + (Math.abs(ry) > .4 ? -ry : 0); } break;
  }
  if (held) lastInput = now; const l = Math.hypot(sx, sy), k = l > 1 ? 1 / l : 1; sx *= k; sy *= k; human.mx = (sx - sy) * S2; human.mz = (-sx - sy) * S2;
  human.missile = HOLD.missile || now - taps.missile < .25; human.bomb = now - taps.bomb < .25; human.evade = now - taps.evade < .2; human.cm = now - taps.flare < .2;
  if (script) { lastInput = now; Object.assign(human, script.input); if (now > script.end) script = null; }
  if (sim.mode === 'player' && now - lastInput > IDLE_BACK) handback();
}
/** gamepad: Start opens and closes the menu, stick / d-pad and A / B work inside it */
let padMenu = 0;
function pollMenuPad() {
  const g = [...(navigator.getGamepads ? navigator.getGamepads() : [])].find(g => g && g.connected); if (!g) return; const B = i => !!(g.buttons[i] && g.buttons[i].pressed), ax = g.axes[0] || 0, ay = g.axes[1] || 0;
  const m = (B(9) ? 1 : 0) | (B(12) || ay < -.55 ? 2 : 0) | (B(13) || ay > .55 ? 4 : 0) | (B(14) || B(15) || Math.abs(ax) > .55 ? 8 : 0) | (B(0) ? 16 : 0) | (B(1) ? 32 : 0), hit = m & ~padMenu; padMenu = m; if (!hit) return;
  if (!menu.open) { if (hit & 1) pauseMenu(); return; } if (hit & 1) menu.close(); else if (hit & 32) menu.back(); else if (hit & 16) menu.activate(); else if (hit & 6) menu.move(0, hit & 2 ? -1 : 1); else menu.move(1, 0);
}

// ------------------------------------------------------------------ events -> feel
let hurtK = 0, stop = 0, zoom = 1.1, zoomTo = 1.1, zoomT = 0; const show = { x: 0, z: 0, t: 0 }; const near = (e, r = 22) => clamp(1.15 - Math.hypot(e.x - sim.ship.x, e.z - sim.ship.z) / r, 0, 1);
/** the camera draws back for a moment to show what has changed */
const pullBack = (z, t, e) => { zoomTo = z; zoomT = t; if (e && e.x !== undefined) { show.x = e.x; show.z = e.z; show.t = t; } };
function onEvent(ev) {
  fx.onEvent(ev, sim); audio.onEvent(ev, sim); hud.onEvent(ev, sim);
  switch (ev.type) {
    case 'explosion': { const k = near(ev, 14 + (ev.big || 0) * 7); R.shake((.035 + .07 * (ev.big || 0)) * k); if (ev.big >= 2 && k > .45) stop = Math.max(stop, .045); break; }
    case 'hurt': R.shake(ev.shield ? .05 : .13); if (!ev.shield) hurtK = Math.min(1, hurtK + .5); break; case 'scrape': R.shake(.16); break; case 'shieldDown': R.shake(.12); break;
    case 'objective': pullBack(1.32, 2.4, ev); break; case 'compDown': R.shake(.12 * near(ev)); stop = .05; break;
    case 'bossIn': pullBack(1.38, 3, ev.e); break; case 'bossPhase': pullBack(1.3, 1.6); stop = .07; break; case 'bossDown': pullBack(1.42, 4.6, ev); stop = .1; break; case 'dead': stop = .12; R.shake(.3); break;
    case 'crash': R.shake(.12 * near(ev)); break; case 'evade': R.shake(.02); break;
    case 'card': { const s = sim.stats; hud.showCard(ev.kind, { ...s, index: sim.index, cleared: s.battlefields, score: sim.score, credits: s.salvage, upgrades: { ...sim.ship.up }, best: best(ev.kind) }, ev.kind === 'dead' ? 15 : 15.4); cardUp = true; cardT = 0; break; }
    case 'newRun': if (cardUp) { cardUp = false; hud.hideCard(); } break;
  }
}
/** best results of this browser, only for the victory card */
function best(kind) { try { const o = JSON.parse(localStorage.getItem('low-altitude.best') || '{}'); if (kind === 'victory') { o.score = Math.max(o.score || 0, sim.score); o.time = Math.min(o.time || 1e9, sim.stats.time); localStorage.setItem('low-altitude.best', JSON.stringify(o)); } return o.score ? [['BEST SCORE', o.score], ['FASTEST CAMPAIGN', Math.floor(o.time / 60) + ':' + String(Math.floor(o.time % 60)).padStart(2, '0')]] : []; } catch { return []; } }

// ------------------------------------------------------------------ frame
const look = { x: 0, z: 0 }, scr = { x: 0, y: 0 }, ctx = { focus: R.focus }; let vt = 0, paused = false, timeScale = 1, acc = 0, crowd = 0;
function advance(dt) {
  readInput(); if (stop > 0) { stop -= dt; dt *= .12; } for (const k of [1, 2, 3]) if (Math.abs(dt - k * STEP) < .0022) dt = k * STEP; acc = Math.min(acc + dt, .1); let n = 0; while (acc >= STEP - 1e-6 && n++ < 6) { acc -= STEP; sim.step(STEP, sim.mode === 'player' ? human : pilot.input(STEP)); }
  if (acc < 1e-5) acc = 0;
}
/** soft follow with a view ahead of the flight; closer when slow, wider when fast or in company */
function camera(dt, s) {
  const F = R.focus, z0 = snap ? 1e3 : 0, sp = Math.hypot(s.vx, s.vz), P = sim.phase; let n = 0; for (const u of sim.units) if (u.alive && !u.friendly && (u.airborne || u.objective)) { const d = Math.hypot(u.x - s.x, u.z - s.z); if (d < 24) n += u.cat.mass ? 3 : 1; } crowd = damp(crowd, Math.min(4, n), .8, dt);
  zoomT -= dt; show.t -= dt; let z = .9 + .15 * smooth(6, 15, sp) + .03 * crowd; if (zoomT > 0) z = Math.max(z, zoomTo); if (P === 'dead') z = .95; else if (P === 'exit') z = sim.exitStage === 'dock' ? 1.05 : 1.3; else if (P === 'victory') z = 1.35; zoom = damp(zoom, z, z0 || (z > zoom ? 1.7 : .8), dt); R.zoom = zoom;
  let ax = s.vx * .34, az = s.vz * .34; const t = s.target; if (P === 'play' || P === 'extract') { if (t && sp < 11) { const dx = t.x - s.x, dz = t.z - s.z, l = Math.hypot(dx, dz) || 1, k = Math.min(3, l * .25) / l; ax += dx * k; az += dz * k; } if (show.t > 0) { const dx = show.x - s.x, dz = show.z - s.z, l = Math.hypot(dx, dz) || 1, k = l < 45 ? Math.min(5.5, l * .4) / l : 0; ax = ax * .5 + dx * k; az = az * .5 + dz * k; } } const l = Math.hypot(ax, az), m = Math.min(1, 5.4 / (l || 1));
  look.x = damp(look.x, ax * m, z0 || 1.6, dt); look.z = damp(look.z, az * m, z0 || 1.6, dt); F.x = s.x + look.x; F.z = s.z + look.z; const g = sim.world.ground(clamp(s.x, -139, 139), clamp(s.z, -139, 139)), y = g + (s.y - g) * .62 + .3; F.y = damp(F.y, y, z0 || 3.2, dt); snap = false;
}
const moved = []; function shift(e, a) { if (!a || !e.vx && !e.vz && !e.vy) return; moved.push(e, e.x, e.y, e.z); e.x += (e.vx || 0) * a; e.y += (e.vy || 0) * a; e.z += (e.vz || 0) * a; }
function view(dt) {
  if (sim.L !== shown) showLevel(); if (cardUp) cardT += dt; for (let i = 0; i < sim.events.length; i++) onEvent(sim.events[i]); sim.events.length = 0; vt += dt; const s = sim.ship;
  if (acc) { shift(s, acc); for (const u of sim.units) if (u.alive || u.falling) shift(u, acc); } // displays that are not in step with the 60 Hz simulation
  camera(dt, s); const F = R.focus, h = R.half(); uniforms.uPlayer.value.set(s.x, s.y, s.z); models.begin(F.x, F.y, F.z, h.w, h.h, rig.sunDir);
  for (const e of sim.structs) models.draw(e, vt); for (const u of sim.units) models.draw(u, vt); if (sim.phase !== 'gone') models.draw(s, vt); fx.update(dt, vt, sim, ctx); fx.drawParts(vt); models.end(); wires.update(dt); land.update(dt, vt, sim);
  const D = sim.L.def, dawn = D.theme === 'terminus' && (sim.phase === 'exit' || sim.phase === 'victory') ? sim.phase === 'exit' ? smooth(0, 7, sim.phaseT) * .8 : .8 + .2 * smooth(0, 6, sim.phaseT) : 0; rig.setDawn(dawn, D); rig.update(dt, vt, F, D.night * (1 - .8 * dawn)); audio.update(dt, vt, sim); hud.update(dt, sim, R);
  fadeIn = Math.max(0, fadeIn - dt * 1.6); let f = Math.max(smooth(0, 1, fadeIn), sim.fade || 0); const P = sim.phase, T = sim.phaseT; if (sim.auto && P === 'dead') f = Math.max(f, smooth(19.8, 20.45, T)); else if (sim.auto && P === 'victory') f = Math.max(f, smooth(15.2, 15.95, T)); R.fade = f;
  hurtK = Math.max(0, hurtK - dt * 2); const low = P !== 'dead' && s.hp < s.maxHp * .25 ? .22 + .08 * Math.sin(vt * 5) : 0; R.hurt = Math.max(hurtK * .45, low, P === 'dead' ? .3 : 0); R.project(s.x, s.y, s.z, scr); R.band = 1 - scr.y / innerHeight; if (warm && !--warm) warmUp(); R.render(dt, vt);
  for (let i = 0; i < moved.length; i += 4) { const e = moved[i]; e.x = moved[i + 1]; e.y = moved[i + 2]; e.z = moved[i + 3]; } moved.length = 0;
}

// ------------------------------------------------------------------ pacing + adaptive quality
let last = 0, rafN = 0, every = 1, deltas = [], slowSkip = 60, sum = 0, cnt = 0, bad = 0, tier = 0; const perf = { fps: 60, cpu: 0, worst: 0 };
const TIERS = [() => { R.reflections = true; R.setResScale(1); }, () => R.setResScale(.85), () => { R.reflections = false; R.setResScale(.75); }, () => R.setResScale(.62), () => R.setResScale(R.pixel ? .62 : .45)];
function frame(ts) {
  requestAnimationFrame(frame); const raw = ts - (frame.p || ts); frame.p = ts; if (deltas && raw > 0 && raw < 40) { deltas.push(raw); if (deltas.length >= 45) { deltas.sort((a, b) => a - b); every = Math.max(1, Math.floor(1000 / deltas[22] / 60 + .1)); deltas = null; } }
  if (++rafN % every) return; pollMenuPad(); if (paused || menu.open) { last = ts; return; }
  const real = (ts - last) / 1000 || STEP, dt = clamp(real, .001, .066); last = ts; now += Math.min(real, .25);
  const c0 = performance.now(); advance(dt * timeScale); view(dt); const c = performance.now() - c0; perf.cpu = perf.cpu * .95 + c * .05; if (slowSkip <= 0) perf.worst = Math.max(perf.worst, c);
  if (slowSkip > 0) { slowSkip--; sum = cnt = 0; } else if (real < .25) { sum += real; if (++cnt >= 90) { perf.fps = cnt / sum; bad = perf.fps < 50 ? bad + 1 : 0; sum = cnt = 0; if (bad >= 2 && tier < TIERS.length - 1) { TIERS[++tier](); bad = 0; slowSkip = 30; } } }
}
/** the menu's pixel filter; either look starts again at full quality */
function setPixel(on) { R.pixel = on; TIERS[tier = 0](); bad = 0; slowSkip = 30; if (shown) view(0); }
{ let v = q.get('pixel'); try { v ??= localStorage.getItem('low-altitude.pixel'); } catch { } setPixel(v === '1'); } // off unless it was chosen
addEventListener('resize', () => { R.resize(); if (menu.open && shown) view(0); });

// ------------------------------------------------------------------ test API: everything goes through the input record, so cooldowns, ammunition, physics and mission rules apply
const num = (a, k, d) => { const v = +(a && typeof a === 'object' ? a[k] : a); return Number.isFinite(v) ? v : d; };
const run = (input, a, d = .3) => { takeover('api'); script = { input, end: now + num(a, 'seconds', d) }; };
const acts = {
  takeover: () => takeover('api'), attract: () => handback(), fly: a => run({ mx: num(a, 'x', 0), mz: num(a, 'z', 0), climb: num(a, 'climb', 0) }, a, 1), climb: a => run({ climb: 1 }, a, 1), descend: a => run({ climb: -1 }, a, 1), boost: a => run({ boost: true, mx: Math.sin(sim.ship.yaw), mz: Math.cos(sim.ship.yaw) }, a, 1), brake: a => run({ brake: true }, a, 1),
  fire: a => run({ fire: true }, a, .5), missile: a => run({ missile: true }, a, .1), strike: a => run({ bomb: true }, a, .1), countermeasures: a => run({ cm: true }, a, .1), evade: a => run({ evade: true }, a, .1),
  resupply: () => { handback(); pilot.order = 'resupply'; }, simulate: a => { const n = Math.min(60, num(a, 'seconds', 1)) * 60; for (let i = 0; i < n; i++) { sim.step(STEP, sim.mode === 'player' ? human : pilot.input(STEP)); if (sim.events.length > 80) sim.events.splice(0, sim.events.length - 80); } snap = true; view(STEP); }, // the same rules and the same pilot, only faster
  newRun: a => sim.newRun(num(a, 'seed', sim.seed + 1), clamp(num(a, 'level', 1) - 1, 0, 6)), restart: () => sim.again(), battlefield: a => sim.startLevel(clamp(num(a, 'index', 1) - 1, 0, 6)), sound: () => toggleSound(), pixelFilter: a => setPixel(a !== false), pause: a => { paused = a !== false; }, menu: a => { if (a === false) menu.close(); else pauseMenu(); }, speed: a => { timeScale = clamp(num(a, 'value', 1), .05, 4); },
};
const r2 = v => Math.round(v * 100) / 100;
window.__game = {
  state() {
    const s = sim.ship, L = sim.L, st = sim.stats; return {
      mode: sim.mode, phase: sim.phase, paused: paused || menu.open, seed: sim.seed, campaign: sim.runs, time: r2(st.time), battlefield: sim.index + 1, battlefieldName: L.def.name, battlefieldTime: r2(sim.levelT),
      position: { x: r2(s.x), y: r2(s.y), z: r2(s.z) }, altitude: r2(s.y - sim.world.ground(s.x, s.z)), heading: r2(s.yaw), pitch: r2(s.pitch), bank: r2(s.roll), velocity: { x: r2(s.vx), y: r2(s.vy), z: r2(s.vz), speed: r2(Math.hypot(s.vx, s.vy, s.vz)) },
      hull: r2(s.hp), maxHull: s.maxHp, shield: r2(s.shield), maxShield: s.maxShield, ammo: { cannonHeat: r2(s.gunHeat), missiles: s.missiles, maxMissiles: s.maxMissiles, strike: r2(s.bombs), maxStrike: s.maxBombs, countermeasures: r2(s.flares) }, boost: r2(s.boost),
      objectives: sim.objectives.map(o => ({ id: o.id, label: o.label, progress: o.n, total: o.total, done: o.done, locked: !!o.locked, optional: o.optional, effect: o.effect })), aircraftDestroyed: st.air, groundDestroyed: st.ground + st.naval, structuresDestroyed: st.structs, score: sim.score, credits: sim.credits, salvage: st.salvage, upgrades: { ...s.up },
      goal: sim.mode === 'player' ? 'player control' : pilot.goal ? pilot.goal.type : sim.phase, behaviour: sim.mode === 'player' ? 'player control' : pilot.status, stage: pilot.stage, watchdog: r2(pilot.idle || 0), stalls: pilot.stalls, extraction: { open: !!sim.extraction.open, kind: sim.extraction.kind }, hostiles: sim.units.filter(u => u.alive && !u.friendly).length, warnings: sim.warnings,
    };
  },
  act(name, args) { if (!Object.hasOwn(acts, name)) return { ok: false, error: 'unknown action', actions: Object.keys(acts) }; acts[name](args); return { ok: true, state: this.state() }; },
  actions: Object.keys(acts), perf: () => ({ ...perf, tier, every, loads, loadMs, calls: R.renderer.info.render.calls, tris: R.renderer.info.render.triangles, geometries: R.renderer.info.memory.geometries, textures: R.renderer.info.memory.textures, programs: R.renderer.info.programs.length, models: models.stats, fx: fx.stats, counts: { units: sim.units.length, shots: sim.shots.length, missiles: sim.missiles.length, pickups: sim.pickups.length } }), sim, pilot, R, fx, models, LEVELS,
};
requestAnimationFrame(t => { last = t; frame(t); });
