import { THREE, uniforms, LEVELS, clamp, damp, smooth } from './shared.js';
import { createRender } from './render.js';
import { Sim } from './sim.js';
import { createEnv } from './env.js';
import { createProps } from './props.js';
import { createActors } from './actors.js';
import { createFx } from './fx.js';
import { createAudio } from './audio.js';
import { createHud } from './hud.js';
import { createKeys, canon } from './keys.js';
import { createMenu } from './menu.js';

const IDLE_BACK = 5, CARD_DEAD = 7, CARD_ESC = 7.5;
const q = new URLSearchParams(location.search), seed = q.has('seed') ? +q.get('seed') >>> 0 : (Date.now() ^ (Math.random() * 1e9)) >>> 0;

const R = createRender(document.getElementById('c')), { rig, scene } = R;
const sim = new Sim(seed), env = createEnv(), props = createProps(), actors = createActors(scene), fx = createFx(scene, rig), audio = createAudio();
const toggleSound = () => { hud.setSound(audio.toggle()); }, hud = createHud({ onSoundClick: toggleSound, onMenuClick: () => pauseMenu() }), binds = createKeys();
const menu = createMenu({
  keys: binds, isSound: () => audio.enabled, onSound: toggleSound, onRestart: () => { sim.newRun(); },
  onClose: () => { audio.setPaused(false); dropInput(); padMute = true; lastInput = now; },
});
/** freezes the run whoever is playing it; closing the menu hands it back to the same pilot */
function pauseMenu() { if (menu.open) return; dropInput(); audio.setPaused(true); menu.show(); }

// ------------------------------------------------------------------ level views
let shown = null, envV = null, propV = null, fadeIn = 1, focusSnap = true, loads = 0;
function showLevel() {
  const L = sim.level; shown = L; if (envV) { scene.remove(envV.group); envV.dispose(); } if (propV) { scene.remove(propV.group); propV.dispose(); }
  fx.clear(); rig.setTheme(L.def); envV = env.build(L); propV = props.build(L); scene.add(envV.group, propV.group); fx.setLevel(L);
  R.renderer.compile(scene, R.camera); fadeIn = 1; focusSnap = true; loads++; slowSkip = 40;
}

// ------------------------------------------------------------------ input: the first touch of anything only hands over control
const keys = new Map(), MOVE = { up: [0, 1], down: [0, -1], left: [-1, 0], right: [1, 0] };
let now = 0, lastInput = -99, once = { attack: false, dodge: false };
const human = { mx: 0, mz: 0, attack: false, dodge: false, flare: false, inject: false };
/** registers activity; returns true when this very input was the one that took over */
function takeover() { lastInput = now; if (sim.mode === 'player') return false; sim.mode = 'player'; once.attack = once.dodge = false; return true; }
/** keys and mouse buttons share one path */
function press(code) { const first = takeover(), a = binds.action(code); keys.set(code, { t: now, mute: first }); if (!first && (a === 'dodge' || a === 'attack')) once[a] = true; }
addEventListener('keydown', e => {
  if (menu.open) { menu.key(e); return; } if (e.ctrlKey || e.metaKey || e.altKey || /^F\d+$/.test(e.code)) return; const code = canon(e.code), a = binds.action(code); if (a) e.preventDefault();
  if (a === 'pause') { if (!e.repeat) pauseMenu(); return; } if (a === 'sound') { if (!e.repeat) toggleSound(); return; }
  if (e.repeat) { lastInput = now; return; } press(code);
});
addEventListener('keyup', e => { keys.delete(canon(e.code)); if (e.key === 'Shift') keys.delete('Shift'); });
const touches = new Map(), cv = document.getElementById('c'); let touchT = -1e9;
function dropInput() { keys.clear(); touches.clear(); once.attack = once.dodge = false; }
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
const lift = e => { if (e.pointerType !== 'mouse') touchT = e.timeStamp; const t = touches.get(e.pointerId); touches.delete(e.pointerId); if (!t || t.mute || t.left) return; const d = Math.hypot(t.cx - t.x, t.cy - t.y); if (d > 40) once.dodge = true; else once.attack = true; lastInput = now; };
addEventListener('pointerup', lift); addEventListener('pointercancel', e => touches.delete(e.pointerId));
const padWas = []; let padMute = false;
function readInput() {
  let sx = 0, sy = 0, held = false; const on = (id) => binds.list(id).some(c => { const k = c && keys.get(c); return k && !k.mute; });
  for (const [c, k] of keys) { const m = MOVE[binds.action(c)]; held = true; if (m && (!k.mute || now - k.t > .2)) { sx += m[0]; sy += m[1]; } }
  for (const t of touches.values()) { held = true; if (t.left || t.mute) { const dx = t.cx - t.x, dy = t.cy - t.y, l = Math.hypot(dx, dy); if (l > 12) { const k = Math.min(1, l / 55) / l; sx += dx * k; sy -= dy * k; } } }
  human.attack = on('attack') || once.attack; human.dodge = once.dodge; human.flare = on('flare'); human.inject = on('inject'); once.attack = once.dodge = false;
  const pads = navigator.getGamepads ? navigator.getGamepads() : [];
  for (const g of pads) { if (!g || !g.connected) continue; const ax = g.axes[0] || 0, ay = g.axes[1] || 0, l = Math.hypot(ax, ay), B = i => !!(g.buttons[i] && g.buttons[i].pressed); let gx = l > .22 ? ax : 0, gy = l > .22 ? -ay : 0; gx += (B(15) ? 1 : 0) - (B(14) ? 1 : 0); gy += (B(12) ? 1 : 0) - (B(13) ? 1 : 0);
    let any = false; for (let i = 0; i < g.buttons.length; i++) if (i !== 9 && B(i)) any = true; if (any || gx || gy) { held = true; if (!padMute && takeover()) padMute = true; } if (!any) padMute = false;
    sx += gx; sy += gy; if (!padMute) { if (B(0) || B(2) || B(7)) human.attack = true; if ((B(1) || B(5)) && !padWas[1]) human.dodge = true; if (B(3) || B(6)) human.flare = true; if (B(4)) human.inject = true; } padWas[1] = B(1) || B(5); break; }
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
function onEvent(ev) {
  fx.onEvent(ev, sim); audio.onEvent(ev, sim); hud.onEvent(ev, sim);
  switch (ev.type) {
    case 'hit': R.shake(ev.killed ? .1 : ev.heavy ? .12 : .055); break; case 'kill': if (ev.kind === 'boss') R.shake(.4); break; case 'blocked': R.shake(.05); break;
    case 'playerHit': R.shake(.2); hurt = 1; break; case 'slam': R.shake(.32); break; case 'chargeHit': R.shake(.3); break; case 'land': if (near(ev, 6)) R.shake(.06); break; case 'bossDie': R.shake(.45); break;
  }
}
const near = (e, r) => Math.hypot(e.x - sim.player.x, e.z - sim.player.z) < r;

// ------------------------------------------------------------------ frame
const flare = new THREE.Vector3(), bA = new THREE.Vector3(), bB = new THREE.Vector3(), ctx = { flare, bladeBase: bA, bladeTip: bB, focus: R.focus }, look = { x: 0, z: 0 }, bias = { x: 0, z: 0 }, scr = { x: 0, y: 0 };
let vt = 0, paused = false, timeScale = 1;
function advance(dt) {
  readInput(); const n = Math.max(1, Math.ceil(dt * 60 - .15)), h = dt / n; for (let i = 0; i < n; i++) sim.step(h, human);
}
function view(dt) {
  vt += dt; const p = sim.player, fresh = sim.level !== shown; if (fresh) { showLevel(); if (cardUp) { hud.hideCard(); cardUp = false; } }
  for (const e of sim.events) onEvent(e); sim.events.length = 0;
  if (!cardUp && ((sim.phase === 'dead' && sim.phaseT > 1.5) || (sim.phase === 'escaped' && sim.phaseT > .5))) { cardUp = true; const esc = sim.phase === 'escaped'; hud.showCard(esc ? 'escape' : 'death', { level: LEVELS[sim.floor].label, cleared: sim.levelsCleared, slain: sim.slain, credits: sim.credits, time: sim.runTime }, esc ? CARD_ESC - .5 : CARD_DEAD - 1.5); }
  const adt = sim.hitstop > 0 ? dt * .08 : dt; actors.update(adt, vt, sim); 
  actors.getFlare(flare); actors.getBlade(bA, bB);
  // camera: soft follow with a little lead in the walking direction
  const rm = sim.room != null ? sim.level.rooms[sim.room] : null; let bx = rm ? (rm.cx - p.x) * .42 : 0, bz = rm ? (rm.cz - p.z) * .42 : 0; const bl = Math.hypot(bx, bz); if (bl > 2.6) { bx *= 2.6 / bl; bz *= 2.6 / bl; } bias.x = damp(bias.x, bx, focusSnap ? 1e3 : 2, dt); bias.z = damp(bias.z, bz, focusSnap ? 1e3 : 2, dt);
  const F = R.focus, k = focusSnap ? 1e3 : 5.5; look.x = damp(look.x, p.vx * .22, focusSnap ? 1e3 : 2.2, dt); look.z = damp(look.z, p.vz * .22, focusSnap ? 1e3 : 2.2, dt); F.x = damp(F.x, p.x + look.x + bias.x, k, dt); F.z = damp(F.z, p.z + look.z + bias.z, k, dt); F.y = damp(F.y, p.y + .9, focusSnap ? 1e3 : 4, dt); focusSnap = false;
  uniforms.uPlayer.value.set(p.x, p.y + 1, p.z);
  const dead = sim.phase === 'dead' ? clamp(1 - sim.phaseT * .12, .45, 1) : 1; rig.setFlare(flare.x, Math.max(flare.y + .3, p.y + (sim.phase === 'dead' ? .8 : 1.9)), flare.z, (1 + p.upg.flare * .13) * dead, p.flareBoost, vt, dt); rig.update(dt, vt, sim.level.lamps, F.x, F.z); envV.update(dt, vt, sim); propV.update(dt, vt, sim);
  fx.update(dt, vt, sim, ctx); audio.update(dt, vt, sim); hud.update(dt, sim);
  fadeIn = Math.max(0, fadeIn - dt * 1.7); let f = smooth(0, 1, fadeIn); if (sim.phase === 'ascend' && sim.floor < LEVELS.length - 1) f = Math.max(f, smooth(1.45, 2.05, sim.phaseT)); if (sim.phase === 'dead') f = Math.max(f, smooth(CARD_DEAD - .6, CARD_DEAD - .05, sim.phaseT)); if (sim.phase === 'escaped') f = Math.max(f, smooth(CARD_ESC - .6, CARD_ESC - .05, sim.phaseT)); R.fade = f;
  hurt = Math.max(0, hurt - dt * 2.4); const low = sim.phase === 'play' && p.hp <= 2 ? .3 + .12 * Math.sin(vt * 5) : 0; R.hurt = Math.max(hurt * .8, low, sim.phase === 'dead' ? .5 : 0);
  R.project(p.x, p.y + .9, p.z, scr); R.band = 1 - scr.y / innerHeight; R.render(dt, vt);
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
const acts = {
  takeover: () => { takeover(); }, attract: () => { sim.mode = 'attract'; lastInput = -99; sim.ai.handover(); },
  setLevel: (a) => { const i = clamp((typeof a === 'object' ? a.index : +a) | 0, 0, LEVELS.length - 1); sim.phase = 'play'; sim.phaseT = 0; sim.loadLevel(i); }, newRun: () => sim.newRun(), restart: () => sim.newRun(),
  giveCredits: (a) => { sim.credits += (typeof a === 'object' ? a.amount : +a) || 100; }, giveKey: () => { sim.player.hasKey = true; if (sim.level.key) sim.level.key.taken = true; }, heal: () => { sim.player.hp = sim.player.maxHp; },
  damage: (a) => { sim.player.invuln = 0; sim.hurtPlayer((typeof a === 'object' ? a.amount : +a) || 1, sim.player.x + 1, sim.player.z); }, kill: () => acts.damage(99), upgrade: (a) => { const k = (a && a.what) || a || 'blade'; if (sim.player.upg[k] < 4) { sim.player.upg[k]++; if (k === 'health') { sim.player.maxHp++; sim.player.hp++; } } },
  killAll: () => { for (const e of [...sim.enemies]) if (!e.dead) sim.hurtEnemy(e, 999, 0, 1, 3, false, true); }, spawn: (a = {}) => { sim.spawn(a.kind || 'vermin', a.x ?? sim.player.x + 2, a.z ?? sim.player.z + 2, { aware: true, room: sim.room ?? 0 }); }, god: (a) => { sim.god = a !== false; },
  teleport: (a) => { sim.player.x = a.x; sim.player.z = a.z; sim.player.y = sim.level.floorY(a.x, a.z); focusSnap = true; }, escape: () => { sim.phase = 'escaped'; sim.phaseT = 0; sim.levelsCleared = LEVELS.length; sim.emit('escape', sim.player.x, sim.player.y, sim.player.z); },
  pause: (a) => { paused = a !== false; }, menu: (a) => { if (a === false) menu.close(); else pauseMenu(); }, speed: (a) => { timeScale = clamp(+(typeof a === 'object' ? a.value : a) || 1, .05, 4); }, step: (a) => { const s = typeof a === 'object' && a ? a.seconds : +a || 1 / 60; for (let t = 0; t < s; t += 1 / 60) { sim.step(1 / 60, human); if (sim.events.length > 300) sim.events.length = 0; } view(1 / 60); },
};
window.__game = {
  state() {
    const p = sim.player, L = sim.level; return { x: p.x, y: p.y, z: p.z, face: p.face, health: p.hp, maxHealth: p.maxHp, player: { x: p.x, y: p.y, z: p.z, health: p.hp, maxHealth: p.maxHp, injectors: p.meds, hasKey: p.hasKey, action: p.state, upgrades: { ...p.upg } }, level: sim.floor + 1, facilityLevel: LEVELS[sim.floor].label, levelName: LEVELS[sim.floor].name, theme: L.def.theme, credits: sim.credits, slain: sim.slain, goal: sim.mode === 'player' ? 'player control' : sim.ai.label, mode: sim.mode, paused: paused || menu.open, phase: sim.phase, run: sim.run, levelsCleared: sim.levelsCleared, roomsVisited: sim.visited.size, rooms: L.rooms.length, room: sim.room ?? null, enemies: sim.enemies.filter(e => !e.dead).map(e => ({ kind: e.kind, x: e.x, z: e.z, hp: e.hp, state: e.state, aware: e.aware })), time: sim.runTime, levelTime: sim.levelTime, watchdog: sim.ai.stuck, seed: sim.runSeed };
  },
  act(name, args) { if (!acts[name]) return { ok: false, error: 'unknown action', actions: Object.keys(acts) }; acts[name](args); return { ok: true, state: this.state() }; },
  actions: Object.keys(acts), perf: () => ({ ...perf, tier, every, loads, calls: R.renderer.info.render.calls, tris: R.renderer.info.render.triangles, geometries: R.renderer.info.memory.geometries, textures: R.renderer.info.memory.textures, programs: R.renderer.info.programs.length, stats: { ...sim.stats }, first: { ...sim.first } }), sim, R, fx,
};
hud.showTitle(); requestAnimationFrame(t => { last = t; frame(t); });
