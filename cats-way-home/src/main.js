import { uniforms, LEVELS, CUT_Y, clamp, damp, smooth } from './shared.js';
import { createRender } from './render.js';
import { Sim, LOST_T, HOME_T } from './sim.js';
import { createGround } from './ground.js';
import { createCity } from './city.js';
import { createProps } from './props.js';
import { createGear } from './gear.js';
import { createCats } from './cat.js';
import { createAnimals } from './animals.js';
import { createTraffic } from './traffic.js';
import { createPeople } from './people.js';
import { createFx } from './fx.js';
import { createAudio } from './audio.js';
import { createHud } from './hud.js';
import { createKeys, canon } from './keys.js';
import { createMenu } from './menu.js';

const IDLE_BACK = 5, CARD_LOST = 3.2, CARD_HOME = .6, TAP = .2, LAST = LEVELS.length - 1;
const q = new URLSearchParams(location.search), seed = q.has('seed') ? +q.get('seed') >>> 0 : (Date.now() ^ (Math.random() * 1e9)) >>> 0;

const R = createRender(document.getElementById('c')), { rig, scene } = R;
const ground = createGround(); ground.preload(); // all paving at once, so that no district change has to draw any
const sim = new Sim(seed), makers = [ground, createCity(), createProps(), createGear()], cats = createCats(scene), animals = createAnimals(scene), traffic = createTraffic(scene), people = createPeople(scene), actors = [cats, animals, traffic, people];
const fx = createFx(scene, rig), audio = createAudio(), toggleSound = () => { hud.setSound(audio.toggle()); }, hud = createHud({ onSoundClick: toggleSound, onMenuClick: () => pauseMenu() }), binds = createKeys();
const menu = createMenu({
  keys: binds, isSound: () => audio.enabled, onSound: toggleSound, onRestart: () => { sim.newRun(); },
  onClose: () => { audio.setPaused(false); dropInput(); padMute = true; lastInput = now; },
});
/** freezes the journey whoever is playing it; closing the menu hands it back to the same pilot */
function pauseMenu() { if (menu.open) return; dropInput(); audio.setPaused(true); menu.show(); }

// ------------------------------------------------------------------ district views
const CUT_R = uniforms.uCutR.value; let shown = null, views = [], fadeIn = 1, focusSnap = true, loads = 0; const loadMs = {};
function showLevel() {
  const L = sim.level, time = (k, f) => { const t0 = performance.now(), v = f(); loadMs[k] = Math.round(performance.now() - t0); return v; }; shown = L; for (const v of views) { scene.remove(v.group); v.dispose(); } views = [];
  for (const a of actors) a.clear(); fx.clear(); rig.setTheme(L.def); makers.forEach((m, i) => { const v = time(['ground', 'city', 'props', 'gear'][i], () => m.build(L)); views.push(v); scene.add(v.group); });
  const smoke = views[1].group.userData.smoke; if (smoke?.length) L.emitters = smoke.map(([x, y, z]) => ({ kind: 'chimney', x, y, z, r: .3 }));
  time('fx', () => fx.setLevel(L)); time('compile', () => R.renderer.compile(scene, R.camera)); fadeIn = 1; focusSnap = true; loads++; slowSkip = 40;
}

// ------------------------------------------------------------------ input: the first touch of anything only hands over control
const keys = new Map(), MOVE = { up: [0, 1], down: [0, -1], left: [-1, 0], right: [1, 0] };
let now = 0, lastInput = -99, jumpT = -9, meowT = -9, dashT = -9; // jump and dash are remembered for a moment, so a press just before landing still counts
const human = { mx: 0, mz: 0, sprint: false, jump: false, dash: false, hiss: false }, forget = () => { jumpT = dashT = -9; };
/** registers activity; returns true when this very input was the one that took over */
function takeover() { lastInput = now; if (sim.mode === 'player') return false; sim.mode = 'player'; forget(); return true; }
/** keys and mouse buttons share one path */
function press(code) { const first = takeover(), a = binds.action(code); keys.set(code, { t: now, mute: first }); if (!first) { if (a === 'jump') jumpT = now; else if (a === 'meow') meow(); } }
/** run key: held = sprint, tapped = quick dash */
function release(code) { const k = keys.get(code); if (k && !k.mute && binds.action(code) === 'run' && now - k.t < TAP) dashT = now; keys.delete(code); }
function meow() { if (now - meowT < .7 || sim.phase !== 'play') return; meowT = now; const c = sim.cat; sim.emit('meow', c.x, c.y, c.z); }
addEventListener('keydown', e => {
  if (menu.open) { menu.key(e); return; } if (e.ctrlKey || e.metaKey || e.altKey || /^F\d+$/.test(e.code)) return; const code = canon(e.code), a = binds.action(code); if (a) e.preventDefault();
  if (a === 'pause') { if (!e.repeat) pauseMenu(); return; } if (a === 'sound') { if (!e.repeat) toggleSound(); return; }
  if (e.repeat) { lastInput = now; return; } press(code);
});
addEventListener('keyup', e => { release(canon(e.code)); if (e.key === 'Shift') release('Shift'); });
const touches = new Map(), cv = document.getElementById('c'); let touchT = -1e9;
function dropInput() { keys.clear(); touches.clear(); forget(); }
addEventListener('blur', dropInput);
cv.addEventListener('contextmenu', e => e.preventDefault());
addEventListener('mousedown', e => {
  if (e.timeStamp - touchT < 900) return; const code = 'Mouse' + e.button, a = binds.action(code); // (browsers repeat a tap as a mouse click)
  if (a === 'pause') { pauseMenu(); return; } if (a === 'sound') { toggleSound(); return; } press(code);
});
addEventListener('mouseup', e => { release('Mouse' + e.button); });
addEventListener('pointerdown', e => {
  if (e.pointerType === 'mouse') return; touchT = e.timeStamp; const first = takeover();
  touches.set(e.pointerId, { x: e.clientX, y: e.clientY, cx: e.clientX, cy: e.clientY, t: now, left: e.clientX < innerWidth / 2, mute: first });
});
addEventListener('pointermove', e => { const t = touches.get(e.pointerId); if (t) { t.cx = e.clientX; t.cy = e.clientY; lastInput = now; } });
const lift = e => { if (e.pointerType !== 'mouse') touchT = e.timeStamp; const t = touches.get(e.pointerId); touches.delete(e.pointerId); if (!t || t.mute || t.left) return; if (Math.hypot(t.cx - t.x, t.cy - t.y) > 40) dashT = now; else if (now - t.t < .25) jumpT = now; lastInput = now; };
addEventListener('pointerup', lift); addEventListener('pointercancel', e => touches.delete(e.pointerId));
const padWas = []; let padMute = false;
function readInput() {
  let sx = 0, sy = 0, held = false; const on = id => binds.list(id).some(c => { const k = c && keys.get(c); return k && !k.mute; });
  for (const [c, k] of keys) { const m = MOVE[binds.action(c)]; held = true; if (m && (!k.mute || now - k.t > .2)) { sx += m[0]; sy += m[1]; } }
  human.sprint = on('run'); human.hiss = on('hiss');
  // touch: the left half is a virtual stick; on the right half a tap jumps, a swipe dashes and a finger held down runs
  for (const t of touches.values()) { held = true; if (t.left || t.mute) { const dx = t.cx - t.x, dy = t.cy - t.y, l = Math.hypot(dx, dy); if (l > 12) { const k = Math.min(1, l / 55) / l; sx += dx * k; sy -= dy * k; } } else if (now - t.t > .25) human.sprint = true; }
  for (const g of navigator.getGamepads ? navigator.getGamepads() : []) {
    if (!g || !g.connected) continue; const ax = g.axes[0] || 0, ay = g.axes[1] || 0, l = Math.hypot(ax, ay), B = i => !!(g.buttons[i] && g.buttons[i].pressed), edge = i => { const p = B(i), e = p && !padWas[i]; padWas[i] = p; return e; }; let gx = l > .22 ? ax : 0, gy = l > .22 ? -ay : 0; gx += (B(15) ? 1 : 0) - (B(14) ? 1 : 0); gy += (B(12) ? 1 : 0) - (B(13) ? 1 : 0);
    let any = false; for (let i = 0; i < g.buttons.length; i++) if (i !== 9 && B(i)) any = true; if (any || gx || gy) { held = true; if (!padMute && takeover()) padMute = true; } if (!any) padMute = false;
    sx += gx; sy += gy; const J = edge(0), D = edge(1), M = edge(3); if (!padMute) { if (J) jumpT = now; if (D) dashT = now; if (M) meow(); if (B(2)) human.hiss = true; if (B(4) || B(5) || B(6) || B(7)) human.sprint = true; } break;
  }
  if (held) lastInput = now; const l = Math.hypot(sx, sy), k = l > 1 ? 1 / l : 1, s = sim.cat.state; sx *= k; sy *= k; human.mx = (sx - sy) * Math.SQRT1_2; human.mz = (-sx - sy) * Math.SQRT1_2;
  if (s === 'crouch') jumpT = -9; if (s === 'dash') dashT = -9; human.jump = now - jumpT < .16; human.dash = now - dashT < .12;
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
let fright = 0, cardUp = false; const nearness = e => clamp(1.25 - Math.hypot(e.x - sim.cat.x, e.z - sim.cat.z) / 11, 0, 1);
function onEvent(ev) {
  fx.onEvent(ev, sim); audio.onEvent(ev, sim); hud.onEvent(ev, sim);
  switch (ev.type) {
    case 'land': if (ev.hard) R.shake(.13); break; case 'scare': R.shake(.04 + .07 * Math.min(1.4, ev.amount)); fright = Math.max(fright, clamp(ev.amount, .3, 1)); break; case 'bump': R.shake(.05); break; case 'caught': R.shake(.12); fright = 1; break;
    case 'crash': R.shake(.26 * nearness(ev)); break; case 'thud': R.shake(.05 * nearness(ev)); break;
  }
}

// ------------------------------------------------------------------ frame
const lamps = [], ctx = { cat: cats.out, focus: R.focus, lamps }, look = { x: 0, z: 0 }, scr = { x: 0, y: 0 };
let vt = 0, paused = false, timeScale = 1;
function advance(dt) { readInput(); const n = Math.max(1, Math.ceil(dt * 60 - .15)), h = dt / n; for (let i = 0; i < n; i++) sim.step(h, human); }
/** soft follow, a little ahead of the walk; heights are followed more slowly than the ground, so a jump reads as a jump */
function camera(dt, c) {
  const F = R.focus, snap = focusSnap ? 1e3 : 0, H = sim.level.home, inside = H && sim.homeState !== 'closed' && sim.homeState !== 'seen'; let ax = c.vx * .28 + Math.sin(c.face) * .35, az = c.vz * .28 + Math.cos(c.face) * .35; if (c.state === 'air' || c.state === 'climb') { ax = look.x; az = look.z; }
  if (inside) { ax = ((H.rect.x0 + H.rect.x1) / 2 - c.x) * .35; az = ((H.rect.z0 + H.rect.z1) / 2 - c.z) * .35; } look.x = damp(look.x, ax, snap || 1.8, dt); look.z = damp(look.z, az, snap || 1.8, dt);
  F.x = damp(F.x, c.x + look.x, snap || 5.5, dt); F.z = damp(F.z, c.z + look.z, snap || 5.5, dt); F.y = damp(F.y, c.y + .9, snap || 3.4, dt); uniforms.uCutR.value = damp(uniforms.uCutR.value, inside ? .8 : CUT_R, snap || 3, dt); focusSnap = false;
}
function card() {
  const lost = sim.phase === 'lost'; if (cardUp || !(lost ? sim.phaseT > CARD_LOST : sim.phase === 'home' && sim.phaseT > CARD_HOME)) return; cardUp = true;
  hud.showCard(lost ? 'lost' : 'home', { level: `${sim.district + 1}/${LEVELS.length}`, explored: sim.explored, discoveries: sim.discoveries, obstacles: sim.obstacles, treats: sim.treats }, lost ? LOST_T - CARD_LOST - .3 : HOME_T - CARD_HOME - .3);
}
function view(dt) {
  vt += dt; const c = sim.cat; if (sim.level !== shown) { showLevel(); if (cardUp) { hud.hideCard(); cardUp = false; } }
  for (const a of actors) a.update(dt, vt, sim); lamps.length = 0; lamps.push(...sim.level.lamps); for (const a of actors) if (a.lamps) lamps.push(...a.lamps);
  for (const e of sim.events) onEvent(e); sim.events.length = 0; card(); camera(dt, c); uniforms.uPlayer.value.set(c.x, c.y + CUT_Y, c.z); const F = R.focus;
  rig.update(dt, vt, lamps, F.x, F.z); for (const v of views) v.update(dt, vt, sim); fx.update(dt, vt, sim, ctx); audio.update(dt, vt, sim, ctx); hud.update(dt, sim);
  fadeIn = Math.max(0, fadeIn - dt * 1.7); let f = smooth(0, 1, fadeIn); const P = sim.phase, T = sim.phaseT; if (P === 'advance') f = Math.max(f, smooth(1.45, 2.05, T)); else if (P === 'lost') f = Math.max(f, smooth(LOST_T - .6, LOST_T - .05, T)); else if (P === 'home') f = Math.max(f, smooth(HOME_T - .7, HOME_T - .05, T)); R.fade = f;
  fright = Math.max(0, fright - dt * 2.2); const low = P === 'play' && c.composure < c.maxComposure * .25 ? .2 + .08 * Math.sin(vt * 5) : 0; R.hurt = Math.max(fright * .4, low, P === 'lost' ? .25 : 0);
  R.project(c.x, c.y + .4, c.z, scr); R.band = 1 - scr.y / innerHeight; R.render(dt, vt);
}

// ------------------------------------------------------------------ pacing + adaptive quality
let last = 0, rafN = 0, every = 1, deltas = [], slowSkip = 60, acc = 0, cnt = 0, bad = 0, tier = 0; const perf = { fps: 60, cpu: 0 };
const TIERS = [() => { rig.lampShadows = 2; R.setResScale(1); }, () => { rig.lampShadows = 1; }, () => { R.setResScale(.85); }, () => { R.setResScale(.72); }];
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
  takeover: () => { takeover(); }, attract: () => { sim.mode = 'attract'; lastInput = -99; sim.ai.handover(); }, newRun: () => sim.newRun(), restart: () => sim.newRun(),
  setDistrict: a => { sim.loadLevel(clamp(num(a, 'index', 0) | 0, 0, LAST)); }, place: a => { const c = sim.cat; c.x = a.x; c.z = a.z; c.y = c.gy = a.y ?? sim.nav.floor(a.x, a.z) ?? 0; c.vx = c.vz = 0; c.jump = null; sim.setState('move'); sim.ai.handover(); focusSnap = true; },
  rest: () => { sim.cat.energy = sim.cat.maxEnergy; sim.cat.composure = sim.cat.maxComposure; }, tire: a => { sim.cat.energy = clamp(sim.cat.energy - num(a, 'amount', 3), 0, 99); }, scare: a => { sim.scare(num(a, 'amount', 1), sim.cat.x + 1, sim.cat.z, { kind: 'test' }); }, lose: () => { sim.god = false; sim.cat.composure = 0; },
  learn: () => sim.learn(), meow: () => { meowT = -9; meow(); }, god: a => { sim.god = a !== false; }, jump: () => { takeover(); jumpT = now; }, dash: () => { takeover(); dashT = now; },
  pause: a => { paused = a !== false; }, menu: a => { if (a === false) menu.close(); else pauseMenu(); }, speed: a => { timeScale = clamp(num(a, 'value', 1), .05, 4); },
  settle: () => { view(1e-3); fadeIn = 0; focusSnap = true; for (let i = 0; i < 24; i++) view(1 / 30); }, // camera, lamps and poses catch up with the rules
  step: a => { const s = num(a, 'seconds', 1 / 60); for (let t = 0; t < s; t += 1 / 60) { sim.step(1 / 60, human); if (sim.events.length > 300) sim.events.length = 0; } view(1 / 60); },
};
window.__game = {
  state() {
    const c = sim.cat, L = sim.level; return {
      x: c.x, y: c.y, z: c.z, elevation: c.gy, face: c.face, cat: { x: c.x, y: c.y, z: c.z, elevation: c.gy, state: c.state, act: c.act, speed: c.speed, mood: c.mood, crouching: c.crouch > .5, balancing: c.balance, abilities: { ...c.abil } }, energy: c.energy, maxEnergy: c.maxEnergy, composure: c.composure, maxComposure: c.maxComposure,
      district: sim.district + 1, districtName: L.def.name, theme: L.def.theme, treats: sim.treats, discoveries: sim.discoveries, obstacles: sim.obstacles, districtsExplored: sim.explored, goal: sim.mode === 'player' ? 'player control' : sim.ai.label, mode: sim.mode, paused: paused || menu.open, phase: sim.phase, home: sim.homeState, exitOpen: L.exit.open, run: sim.run, time: sim.runTime, districtTime: sim.levelTime, watchdog: sim.ai.stuck, seed: sim.runSeed,
      dogs: sim.dogs.map(d => ({ x: d.x, z: d.z, kind: d.kind, state: d.state })), people: sim.people.length, vehicles: sim.vehicles.length,
    };
  },
  act(name, args) { if (!Object.hasOwn(acts, name)) return { ok: false, error: 'unknown action', actions: Object.keys(acts) }; acts[name](args); return { ok: true, state: this.state() }; },
  actions: Object.keys(acts), perf: () => ({ ...perf, tier, every, loads, loadMs: { ...loadMs }, calls: R.renderer.info.render.calls, tris: R.renderer.info.render.triangles, geometries: R.renderer.info.memory.geometries, textures: R.renderer.info.memory.textures, programs: R.renderer.info.programs.length, stats: { ...sim.stats }, first: { ...sim.first } }), sim, R, fx,
};
hud.showTitle(); requestAnimationFrame(t => { last = t; frame(t); });
