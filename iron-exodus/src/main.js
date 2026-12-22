import { THREE, uniforms, LEVELS, clamp, damp, smooth } from './shared.js';
import { createRender } from './render.js';
import { Sim } from './sim.js';
import { createGround } from './ground.js';
import { createCity } from './city.js';
import { createProps } from './props.js';
import { createGear } from './gear.js';
import { createMech } from './mech.js';
import { createMachines } from './machines.js';
import { createFx } from './fx.js';
import { createAudio } from './audio.js';
import { createHud } from './hud.js';
import { createKeys, canon } from './keys.js';
import { createMenu } from './menu.js';

const IDLE_BACK = 5, CARD_DEAD = 7, CARD_ESC = 7.5, LAST = LEVELS.length - 1;
const q = new URLSearchParams(location.search), seed = q.has('seed') ? +q.get('seed') >>> 0 : (Date.now() ^ (Math.random() * 1e9)) >>> 0;

const R = createRender(document.getElementById('c')), { rig, scene } = R;
const sim = new Sim(seed), makers = [createGround(), createCity(), createProps(), createGear()], mech = createMech(scene), machines = createMachines(scene), fx = createFx(scene, rig), audio = createAudio();
const toggleSound = () => { hud.setSound(audio.toggle()); }, hud = createHud({ onSoundClick: toggleSound, onMenuClick: () => pauseMenu() }), binds = createKeys();
const menu = createMenu({
  keys: binds, isSound: () => audio.enabled, onSound: toggleSound, onRestart: () => { sim.newRun(); },
  onClose: () => { audio.setPaused(false); dropInput(); padMute = true; lastInput = now; },
});
/** freezes the run whoever is playing it; closing the menu hands it back to the same pilot */
function pauseMenu() { if (menu.open) return; dropInput(); audio.setPaused(true); menu.show(); }

// ------------------------------------------------------------------ district views
let shown = null, views = [], fadeIn = 1, focusSnap = true, loads = 0; const loadMs = [];
function showLevel() {
  const L = sim.level; shown = L; for (const v of views) { scene.remove(v.group); v.dispose(); } views = []; loadMs.length = 0;
  fx.clear(); rig.setTheme(L.def); for (const m of makers) { const t0 = performance.now(), v = m.build(L); views.push(v); scene.add(v.group); loadMs.push(Math.round(performance.now() - t0)); } fx.setLevel(L);
  const t1 = performance.now(); R.renderer.compile(scene, R.camera); loadMs.push(Math.round(performance.now() - t1)); fadeIn = 1; focusSnap = true; loads++; slowSkip = 40;
}

// ------------------------------------------------------------------ input: the first touch of anything only hands over control
const keys = new Map(), MOVE = { up: [0, 1], down: [0, -1], left: [-1, 0], right: [1, 0] };
let now = 0, lastInput = -99, once = { attack: false, dash: false };
const human = { mx: 0, mz: 0, attack: false, dash: false, pulse: false, repair: false };
/** registers activity; returns true when this very input was the one that took over */
function takeover() { lastInput = now; if (sim.mode === 'player') return false; sim.mode = 'player'; once.attack = once.dash = false; return true; }
/** keys and mouse buttons share one path */
function press(code) { const first = takeover(), a = binds.action(code); keys.set(code, { t: now, mute: first }); if (!first && (a === 'dash' || a === 'attack')) once[a] = true; }
addEventListener('keydown', e => {
  if (menu.open) { menu.key(e); return; } if (e.ctrlKey || e.metaKey || e.altKey || /^F\d+$/.test(e.code)) return; const code = canon(e.code), a = binds.action(code); if (a) e.preventDefault();
  if (a === 'pause') { if (!e.repeat) pauseMenu(); return; } if (a === 'sound') { if (!e.repeat) toggleSound(); return; }
  if (e.repeat) { lastInput = now; return; } press(code);
});
addEventListener('keyup', e => { keys.delete(canon(e.code)); if (e.key === 'Shift') keys.delete('Shift'); });
const touches = new Map(), cv = document.getElementById('c'); let touchT = -1e9;
function dropInput() { keys.clear(); touches.clear(); once.attack = once.dash = false; }
addEventListener('blur', dropInput);
cv.addEventListener('contextmenu', e => e.preventDefault());
addEventListener('mousedown', e => {
  if (e.timeStamp - touchT < 900) return; const code = 'Mouse' + e.button, a = binds.action(code); // (browsers repeat a tap as a mouse click)
  if (a === 'pause') { pauseMenu(); return; } if (a === 'sound') { toggleSound(); return; } press(code);
});
addEventListener('mouseup', e => { keys.delete('Mouse' + e.button); });
addEventListener('pointerdown', e => {
  if (e.pointerType === 'mouse') return; touchT = e.timeStamp; const first = takeover();
  touches.set(e.pointerId, { x: e.clientX, y: e.clientY, cx: e.clientX, cy: e.clientY, t: now, left: e.clientX < innerWidth / 2, mute: first });
});
addEventListener('pointermove', e => { const t = touches.get(e.pointerId); if (t) { t.cx = e.clientX; t.cy = e.clientY; lastInput = now; } });
const lift = e => { if (e.pointerType !== 'mouse') touchT = e.timeStamp; const t = touches.get(e.pointerId); touches.delete(e.pointerId); if (!t || t.mute || t.left) return; const d = Math.hypot(t.cx - t.x, t.cy - t.y); if (d > 40) once.dash = true; else once.attack = true; lastInput = now; };
addEventListener('pointerup', lift); addEventListener('pointercancel', e => touches.delete(e.pointerId));
const padWas = []; let padMute = false;
function readInput() {
  let sx = 0, sy = 0, held = false; const on = (id) => binds.list(id).some(c => { const k = c && keys.get(c); return k && !k.mute; });
  for (const [c, k] of keys) { const m = MOVE[binds.action(c)]; held = true; if (m && (!k.mute || now - k.t > .2)) { sx += m[0]; sy += m[1]; } }
  // touch: left half is a virtual stick; on the right half a held finger keeps attacking, a tap attacks once, a swipe dashes
  let fire = false; for (const t of touches.values()) { held = true; if (t.left || t.mute) { const dx = t.cx - t.x, dy = t.cy - t.y, l = Math.hypot(dx, dy); if (l > 12) { const k = Math.min(1, l / 55) / l; sx += dx * k; sy -= dy * k; } } else if (now - t.t > .22 && Math.hypot(t.cx - t.x, t.cy - t.y) < 30) fire = true; }
  human.attack = on('attack') || once.attack || fire; human.dash = once.dash; human.pulse = on('pulse'); human.repair = on('repair'); once.attack = once.dash = false;
  const pads = navigator.getGamepads ? navigator.getGamepads() : [];
  for (const g of pads) { if (!g || !g.connected) continue; const ax = g.axes[0] || 0, ay = g.axes[1] || 0, l = Math.hypot(ax, ay), B = i => !!(g.buttons[i] && g.buttons[i].pressed); let gx = l > .22 ? ax : 0, gy = l > .22 ? -ay : 0; gx += (B(15) ? 1 : 0) - (B(14) ? 1 : 0); gy += (B(12) ? 1 : 0) - (B(13) ? 1 : 0);
    let any = false; for (let i = 0; i < g.buttons.length; i++) if (i !== 9 && B(i)) any = true; if (any || gx || gy) { held = true; if (!padMute && takeover()) padMute = true; } if (!any) padMute = false;
    sx += gx; sy += gy; if (!padMute) { if (B(0) || B(2) || B(7)) human.attack = true; if ((B(1) || B(5)) && !padWas[1]) human.dash = true; if (B(3) || B(6)) human.pulse = true; if (B(4)) human.repair = true; } padWas[1] = B(1) || B(5); break; }
  if (held) lastInput = now; const l = Math.hypot(sx, sy), k = l > 1 ? 1 / l : 1; sx *= k; sy *= k; human.mx = (sx - sy) * Math.SQRT1_2; human.mz = (-sx - sy) * Math.SQRT1_2;
  if (sim.mode === 'player' && now - lastInput > IDLE_BACK) { sim.mode = 'attract'; sim.ai.handover(); }
}

/** gamepad: Start opens and closes the menu, stick / d-pad and A / B work inside it */
let padMenu = 0;
function pollMenuPad() {
  const g = [...(navigator.getGamepads ? navigator.getGamepads() : [])].find(g => g && g.connected); if (!g) return; const B = i => !!(g.buttons[i] && g.buttons[i].pressed), ax = g.axes[0] || 0, ay = g.axes[1] || 0;
  const m = (B(9) ? 1 : 0) | (B(12) || ay < -.55 ? 2 : 0) | (B(13) || ay > .55 ? 4 : 0) | (B(14) || B(15) || Math.abs(ax) > .55 ? 8 : 0) | (B(0) ? 16 : 0) | (B(1) ? 32 : 0), hit = m & ~padMenu; padMenu = m; if (!hit) return;
  if (!menu.open) { if (hit & 1) pauseMenu(); return; } if (hit & 1) menu.close(); else if (hit & 32) menu.back(); else if (hit & 16) menu.activate(); else if (hit & 6) menu.move(0, hit & 2 ? -1 : 1); else menu.move(1, 0);
}

// ------------------------------------------------------------------ events -> feel
let hurt = 0, cardUp = false;
const nearness = e => clamp(1.25 - Math.hypot(e.x - sim.player.x, e.z - sim.player.z) / 12, 0, 1);
function onEvent(ev) {
  fx.onEvent(ev, sim); audio.onEvent(ev, sim); hud.onEvent(ev, sim);
  switch (ev.type) {
    case 'hit': if (ev.blade) R.shake(ev.killed ? .13 : ev.heavy ? .12 : .06); else if (ev.killed) R.shake(.05); break; case 'kill': R.shake((ev.kind === 'boss' ? .45 : ev.kind === 'walker' || ev.kind === 'support' ? .14 : .06) * nearness(ev)); break;
    case 'shot': if (ev.owner === 'player') R.shake(.022); break; case 'blocked': R.shake(.05); break; case 'playerHit': R.shake(.12 + .06 * ev.dmg); hurt = 1; break; case 'explode': R.shake(.24 * nearness(ev)); break;
    case 'slam': R.shake(.34 * nearness(ev)); break; case 'chargeHit': case 'bossDie': R.shake(.42 * nearness(ev)); break; case 'ram': R.shake(.08); break; case 'barricadeBreak': R.shake(.16); break; case 'shipLand': R.shake(.18); break;
  }
}

// ------------------------------------------------------------------ frame
const M = mech.out, ctx = { mech: M, focus: R.focus }, look = { x: 0, z: 0 }, bias = { x: 0, z: 0 }, scr = { x: 0, y: 0 };
let vt = 0, paused = false, timeScale = 1;
function advance(dt) { readInput(); const n = Math.max(1, Math.ceil(dt * 60 - .15)), h = dt / n; for (let i = 0; i < n; i++) sim.step(h, human); }
/** soft follow, a little ahead of the walk and of the guns, pulled towards the centre of the current block */
function camera(dt, p) {
  const a = sim.level.areas.find(a => p.x > a.x0 - .5 && p.x < a.x1 + .5 && p.z > a.z0 - .5 && p.z < a.z1 + .5); let bx = a ? (a.cx - p.x) * .3 : 0, bz = a ? (a.cz - p.z) * .3 : 0; const bl = Math.hypot(bx, bz); if (bl > 1.9) { bx *= 1.9 / bl; bz *= 1.9 / bl; }
  const snap = focusSnap ? 1e3 : 0, T = sim.phase === 'play' && sim.target ? 1.1 : .3, F = R.focus, S = sim.ship;
  bias.x = damp(bias.x, bx, snap || 2, dt); bias.z = damp(bias.z, bz, snap || 2, dt); look.x = damp(look.x, p.vx * .2 + Math.sin(p.aim) * T, snap || 2, dt); look.z = damp(look.z, p.vz * .2 + Math.cos(p.aim) * T, snap || 2, dt);
  let x = p.x + look.x + bias.x, z = p.z + look.z + bias.z, y = .9; if (S && p.hidden) { x = S.x; z = S.z; y = .9 + Math.min(4, S.y * .45); } const k = snap || (p.hidden ? 2 : 5.5); F.x = damp(F.x, x, k, dt); F.z = damp(F.z, z, k, dt); F.y = damp(F.y, y, k, dt); focusSnap = false;
}
function view(dt) {
  vt += dt; const p = sim.player; if (sim.level !== shown) { showLevel(); if (cardUp) { hud.hideCard(); cardUp = false; } }
  for (const e of sim.events) onEvent(e); sim.events.length = 0;
  if (!cardUp && ((sim.phase === 'dead' && sim.phaseT > 1.6) || (sim.phase === 'escaped' && sim.phaseT > .4))) { cardUp = true; const esc = sim.phase === 'escaped'; hud.showCard(esc ? 'escape' : 'death', { level: `${sim.district + 1}/${LEVELS.length}`, cleared: sim.cleared, destroyed: sim.destroyed, salvage: sim.salvage, time: sim.runTime }, esc ? CARD_ESC - .4 : CARD_DEAD - 1.6); }
  const adt = sim.hitstop > 0 ? dt * .06 : dt; mech.update(adt, vt, sim); machines.update(adt, vt, sim); camera(dt, p); uniforms.uPlayer.value.set(p.x, p.y + 1, p.z);
  const power = p.hidden ? 0 : sim.phase === 'dead' ? clamp(1 - sim.phaseT * .5, .12, 1) * (Math.sin(vt * 41) + Math.sin(vt * 23) > -.6 ? 1 : .4) : 1, F = R.focus;
  rig.setMech((M.lampL.x + M.lampR.x) / 2, Math.max(.75, (M.lampL.y + M.lampR.y) / 2), (M.lampL.z + M.lampR.z) / 2, p.aim, M.tilt, M.roll, p.upg.light, p.pulse, power, vt); rig.update(dt, vt, sim.level.lamps, F.x, F.z);
  for (const v of views) v.update(dt, vt, sim); fx.update(adt, vt, sim, ctx); audio.update(dt, vt, sim); hud.update(dt, sim);
  fadeIn = Math.max(0, fadeIn - dt * 1.7); let f = smooth(0, 1, fadeIn); if (sim.phase === 'advance') f = Math.max(f, smooth(1.45, 2.05, sim.phaseT)); if (sim.phase === 'dead') f = Math.max(f, smooth(CARD_DEAD - .6, CARD_DEAD - .05, sim.phaseT)); if (sim.phase === 'escaped') f = Math.max(f, smooth(CARD_ESC - .6, CARD_ESC - .05, sim.phaseT)); R.fade = f;
  hurt = Math.max(0, hurt - dt * 2.6); const low = sim.phase === 'play' && p.hp <= p.maxHp * .28 ? .26 + .1 * Math.sin(vt * 5) : 0; R.hurt = Math.max(hurt * .7, low, sim.phase === 'dead' ? .45 : 0);
  R.project(p.x, .9, p.z, scr); R.band = 1 - scr.y / innerHeight; R.render(dt, vt);
}

// ------------------------------------------------------------------ pacing + adaptive quality
let last = 0, rafN = 0, every = 1, deltas = [], slowSkip = 60, acc = 0, cnt = 0, bad = 0, tier = 0; const perf = { fps: 60, cpu: 0 };
const TIERS = [() => { rig.lampShadows = true; R.setResScale(1); }, () => { rig.lampShadows = false; }, () => { R.setResScale(.85); }, () => { R.setResScale(.72); }];
function frame(ts) {
  requestAnimationFrame(frame); const raw = ts - (frame.p || ts); frame.p = ts; if (deltas && raw > 0 && raw < 40) { deltas.push(raw); if (deltas.length >= 45) { deltas.sort((a, b) => a - b); every = Math.max(1, Math.floor(1000 / deltas[22] / 60 + .1)); deltas = null; } }
  if (++rafN % every) return; pollMenuPad(); if (paused || menu.open) { last = ts; return; }
  const real = (ts - last) / 1000 || 1 / 60, dt = clamp(real, .001, .066); last = ts; now += Math.min(real, .25);
  const c0 = performance.now(); advance(dt * timeScale); view(dt); perf.cpu = perf.cpu * .95 + (performance.now() - c0) * .05;
  if (slowSkip > 0) { slowSkip--; acc = cnt = 0; } else if (real < .25) { acc += real; if (++cnt >= 90) { perf.fps = cnt / acc; bad = perf.fps < 50 ? bad + 1 : 0; acc = cnt = 0; if (bad >= 2 && tier < TIERS.length - 1) { TIERS[++tier](); bad = 0; slowSkip = 30; } } }
}
addEventListener('resize', () => { R.resize(); if (menu.open && shown) view(0); });

// ------------------------------------------------------------------ test API
const num = (a, k, d) => { const v = +(a && typeof a === 'object' ? a[k] : a); return Number.isFinite(v) ? v : d; };
const acts = {
  takeover: () => { takeover(); }, attract: () => { sim.mode = 'attract'; lastInput = -99; sim.ai.handover(); },
  setDistrict: (a) => { sim.phase = 'play'; sim.phaseT = 0; sim.player.hidden = false; sim.loadLevel(clamp(num(a, 'index', 0) | 0, 0, LAST)); }, newRun: () => sim.newRun(), restart: () => sim.newRun(),
  giveSalvage: (a) => { sim.salvage += num(a, 'amount', 100); }, giveKey: () => { sim.player.hasKey = true; if (sim.level.key) sim.level.key.taken = true; }, heal: () => { sim.player.hp = sim.player.maxHp; },
  damage: (a) => { sim.player.invuln = 0; sim.hurtPlayer(num(a, 'amount', 1), sim.player.x + 1, sim.player.z); }, destroy: () => acts.damage(99), upgrade: (a) => { const k = (a && a.what) || a || 'weapon', p = sim.player; if (p.upg[k] < 4) { p.upg[k]++; if (k === 'armor') { p.maxHp += 2; p.hp += 2; } } },
  clearEnemies: () => { for (const e of [...sim.enemies]) if (!e.dead) sim.hurtEnemy(e, 999, 0, 1, 3, { world: true, blast: true }); }, spawn: (a = {}) => { sim.spawn(a.kind || 'drone', a.x ?? sim.player.x + 2, a.z ?? sim.player.z + 2, { aware: true, ...(a.variant != null ? { variant: a.variant } : {}) }); }, god: (a) => { sim.god = a !== false; },
  place: (a) => { sim.player.x = a.x; sim.player.z = a.z; focusSnap = true; }, escape: () => { sim.phase = 'escaped'; sim.phaseT = 0; sim.cleared = LEVELS.length; sim.emit('escape', sim.player.x, 0, sim.player.z); },
  pause: (a) => { paused = a !== false; }, menu: (a) => { if (a === false) menu.close(); else pauseMenu(); }, speed: (a) => { timeScale = clamp(num(a, 'value', 1), .05, 4); },
  step: (a) => { const s = num(a, 'seconds', 1 / 60); for (let t = 0; t < s; t += 1 / 60) { sim.step(1 / 60, human); if (sim.events.length > 300) sim.events.length = 0; } view(1 / 60); },
};
window.__game = {
  state() {
    const p = sim.player, L = sim.level; return { x: p.x, y: p.y, z: p.z, face: p.face, aim: p.aim, health: p.hp, maxHealth: p.maxHp, player: { x: p.x, y: p.y, z: p.z, health: p.hp, maxHealth: p.maxHp, repairKits: p.kits, hasModule: p.hasKey, action: p.burst > 0 ? 'fire' : p.state, upgrades: { ...p.upg } }, district: sim.district + 1, districtName: LEVELS[sim.district].name, theme: L.def.theme, salvage: sim.salvage, destroyed: sim.destroyed, goal: sim.mode === 'player' ? 'player control' : sim.ai.label, mode: sim.mode, paused: paused || menu.open, phase: sim.phase, run: sim.run, districtsCleared: sim.cleared, blocksVisited: sim.visited.size, blocks: L.areas.length, enemies: sim.enemies.filter(e => !e.dead).map(e => ({ kind: e.kind, variant: e.variant, x: e.x, z: e.z, hp: e.hp, state: e.state, aware: e.aware })), time: sim.runTime, districtTime: sim.levelTime, watchdog: sim.ai.stuck, seed: sim.runSeed };
  },
  act(name, args) { if (!Object.hasOwn(acts, name)) return { ok: false, error: 'unknown action', actions: Object.keys(acts) }; acts[name](args); return { ok: true, state: this.state() }; },
  actions: Object.keys(acts), perf: () => ({ ...perf, tier, every, loads, loadMs: [...loadMs], calls: R.renderer.info.render.calls, tris: R.renderer.info.render.triangles, geometries: R.renderer.info.memory.geometries, textures: R.renderer.info.memory.textures, programs: R.renderer.info.programs.length, stats: { ...sim.stats }, first: { ...sim.first } }), sim, R, fx,
};
hud.showTitle(); requestAnimationFrame(t => { last = t; frame(t); });
