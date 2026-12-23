import { uniforms, LEVELS, CUT_Y, clamp, damp, smooth } from './shared.js';
import { createRender } from './render.js';
import { Sim, LAST, ADVANCE_T, LOST_T, CARD_T } from './sim.js';
import { createGround } from './ground.js';
import { createCity } from './city.js';
import { createLandmarks } from './landmarks.js';
import { createSky } from './sky.js';
import { createProps } from './props.js';
import { createGear } from './gear.js';
import { createMachines } from './machines.js';
import { createMan } from './man.js';
import { createCreatures } from './creatures.js';
import { createAnimals } from './animals.js';
import { createTraffic } from './traffic.js';
import { createPeople } from './people.js';
import { createFx } from './fx.js';
import { createAudio } from './audio.js';
import { createHud } from './hud.js';
import { createKeys, canon } from './keys.js';
import { createMenu } from './menu.js';

const IDLE_BACK = 15, CARD_LOST = 3.4, CARD_WON = .8, TAP = .2;
const q = new URLSearchParams(location.search), seed = q.has('seed') ? +q.get('seed') >>> 0 : (Date.now() ^ (Math.random() * 1e9)) >>> 0;

const R = createRender(document.getElementById('c')), { rig, scene } = R;
const sim = new Sim(seed), MAKERS = { ground: createGround, city: createCity, landmarks: createLandmarks, sky: createSky, props: createProps, gear: createGear, machines: createMachines }, makers = Object.entries(MAKERS).map(([k, f]) => [k, f()]);
const man = createMan(scene), traffic = createTraffic(scene), animals = createAnimals(scene), actors = [man, createCreatures(scene), animals, traffic, createPeople(scene)];
const fx = createFx(scene, rig), audio = createAudio(), toggleSound = () => { hud.setSound(audio.toggle()); }, hud = createHud({ onSoundClick: toggleSound, onMenuClick: () => pauseMenu() }), binds = createKeys();
const menu = createMenu({
  keys: binds, isSound: () => audio.enabled, onSound: toggleSound, onRestart: () => { sim.newRun(); },
  onClose: () => { audio.setPaused(false); dropInput(); padMute = true; lastInput = now; },
});
/** freezes the city whoever is playing it; closing the menu hands him back to the same pilot */
function pauseMenu() { if (menu.open) return; dropInput(); audio.setPaused(true); menu.show(); }

// ------------------------------------------------------------------ district views
let shown = null, views = [], zoom = 1, zoomTo = 1, zoomT = 0, fadeIn = 1, focusSnap = true, loads = 0; const loadMs = {};
function showLevel() {
  const L = sim.level, time = (k, f) => { const t0 = performance.now(), v = f(); loadMs[k] = Math.round(performance.now() - t0); return v; }; shown = L; for (const v of views) { scene.remove(v.group); v.dispose(); } views = [];
  if (!loads) for (const a of [animals, traffic]) a.warm();
  for (const a of actors) a.clear(); fx.clear(); rig.setTheme(L.def); rig.setField(L.field, L.lamps);
  for (const [k, m] of makers) { const v = time(k, () => m.build(L)); views.push(v); scene.add(v.group); }
  fx.emitters = views.flatMap(v => v.emitters || []).concat(traffic.emitters || []); zoomT = 0; zoomTo = 1; R.zoom = zoom = 1;
  time('fx', () => fx.setLevel(L)); time('compile', () => R.renderer.compile(scene, R.camera)); fadeIn = 1; focusSnap = true; if (!loads++) warm = 2; slowSkip = 40;
}
/** draws everything once behind the opening black, also what is still hidden or out of view: otherwise the first cat or creature would cost a visible hitch */
let warm = 0;
function warmUp() {
  const back = []; scene.traverse(o => { if (o.isLight) return; const n = o.isInstancedMesh ? o.count : -1; back.push([o, o.visible, o.frustumCulled, n]); o.visible = true; o.frustumCulled = false; if (n === 0) o.count = 1; });
  R.fade = 1; R.render(1e-3, vt); for (const [o, v, c, n] of back) { o.visible = v; o.frustumCulled = c; if (n >= 0) o.count = n; }
}

// ------------------------------------------------------------------ input: the first touch of anything only hands over control
const keys = new Map(), MOVE = { up: [0, 1], down: [0, -1], left: [-1, 0], right: [1, 0] };
let now = 0, lastInput = -99, useT = -9, dodgeT = -9; // a press is remembered for a moment, so that one just before the end of a movement still counts
const human = { mx: 0, mz: 0, run: false, dodge: false, use: false, raise: false }, forget = () => { useT = dodgeT = -9; };
/** registers activity; returns true when this very input was the one that took over */
function takeover() { lastInput = now; if (sim.mode === 'player') return false; sim.mode = 'player'; forget(); return true; }
/** a finished journey: any action starts the next one at once */
const onCard = () => cardUp && (sim.phase === 'lost' || sim.phase === 'won') && sim.phaseT > 5;
function use() { if (onCard()) sim.newRun(); else useT = now; }
/** keys and mouse buttons share one path */
function press(code) { const first = takeover(); keys.set(code, { t: now, mute: first }); if (!first && binds.action(code) === 'use') use(); }
/** run key: held = run, tapped = sidestep */
function release(code) { const k = keys.get(code); if (k && !k.mute && binds.action(code) === 'run' && now - k.t < TAP) dodgeT = now; keys.delete(code); }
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
  touches.set(e.pointerId, { x: e.clientX, y: e.clientY, cx: e.clientX, cy: e.clientY, t: now, left: e.clientX < innerWidth / 2, high: e.clientY < innerHeight / 2, mute: first });
});
addEventListener('pointermove', e => { const t = touches.get(e.pointerId); if (t) { t.cx = e.clientX; t.cy = e.clientY; lastInput = now; } });
const lift = e => { if (e.pointerType !== 'mouse') touchT = e.timeStamp; const t = touches.get(e.pointerId); touches.delete(e.pointerId); if (!t || t.mute || t.left) return; if (Math.hypot(t.cx - t.x, t.cy - t.y) > 40) dodgeT = now; else if (now - t.t < .25) use(); lastInput = now; };
addEventListener('pointerup', lift); addEventListener('pointercancel', e => touches.delete(e.pointerId));
const padWas = []; let padMute = false;
function readInput() {
  let sx = 0, sy = 0, held = false; const on = id => binds.list(id).some(c => { const k = c && keys.get(c); return k && !k.mute; });
  for (const [c, k] of keys) { const m = MOVE[binds.action(c)]; held = true; if (m && (!k.mute || now - k.t > .2)) { sx += m[0]; sy += m[1]; } }
  human.run = on('run'); human.raise = on('raise'); human.use = on('use') || now - useT < .16;
  // touch: the left half is a virtual stick; on the right half a tap acts, a swipe sidesteps, a finger held low runs and one held high raises the lantern
  for (const t of touches.values()) { held = true; if (t.left || t.mute) { const dx = t.cx - t.x, dy = t.cy - t.y, l = Math.hypot(dx, dy); if (l > 12) { const k = Math.min(1, l / 55) / l; sx += dx * k; sy -= dy * k; } } else if (now - t.t > .25) { if (t.high) human.raise = true; else human.run = true; } }
  for (const g of navigator.getGamepads ? navigator.getGamepads() : []) {
    if (!g || !g.connected) continue; const ax = g.axes[0] || 0, ay = g.axes[1] || 0, l = Math.hypot(ax, ay), B = i => !!(g.buttons[i] && g.buttons[i].pressed), edge = i => { const p = B(i), e = p && !padWas[i]; padWas[i] = p; return e; }; let gx = l > .22 ? ax : 0, gy = l > .22 ? -ay : 0; gx += (B(15) ? 1 : 0) - (B(14) ? 1 : 0); gy += (B(12) ? 1 : 0) - (B(13) ? 1 : 0);
    let any = false; for (let i = 0; i < g.buttons.length; i++) if (i !== 9 && B(i)) any = true; if (any || gx || gy) { held = true; if (!padMute && takeover()) padMute = true; } if (!any) padMute = false;
    sx += gx; sy += gy; const A = edge(0), D = edge(1); if (!padMute) { if (A) use(); if (B(0)) human.use = true; if (D) dodgeT = now; if (B(2) || B(3) || B(4) || B(6)) human.raise = true; if (B(5) || B(7)) human.run = true; } break;
  }
  if (held) lastInput = now; const l = Math.hypot(sx, sy), k = l > 1 ? 1 / l : 1, s = sim.man.state; sx *= k; sy *= k; human.mx = (sx - sy) * Math.SQRT1_2; human.mz = (-sx - sy) * Math.SQRT1_2;
  if (s === 'work') useT = -9; if (s === 'dodge' || s === 'work') dodgeT = -9; human.dodge = now - dodgeT < .14;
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
let fright = 0, cardUp = false; const nearness = e => clamp(1.25 - Math.hypot(e.x - sim.man.x, e.z - sim.man.z) / 13, 0, 1);
/** the camera steps back for a moment to show what has changed */
const easeOut = (z, t) => { if (z >= zoomTo || zoomT <= 0) { zoomTo = z; zoomT = t; } };
function onEvent(ev) {
  fx.onEvent(ev, sim); audio.onEvent(ev, sim); hud.onEvent(ev, sim);
  switch (ev.type) {
    case 'hurt': R.shake(.16); fright = 1; break; case 'startle': R.shake(.07); fright = Math.max(fright, .5); break; case 'lunge': R.shake(.1 * nearness(ev)); break;
    case 'slam': R.shake(.12 * nearness(ev)); break; case 'machine': R.shake(.05 * nearness(ev)); break; case 'bridgeDown': R.shake(.14 * nearness(ev)); break; case 'finaleStep': R.shake(.07); break;
    case 'street': easeOut(1.22, 3.4); break; case 'finale': easeOut(1.36, sim.level.finale.dur + 1); break; case 'hollowGo': easeOut(1.1, 2); break;
  }
}

// ------------------------------------------------------------------ frame
const lamps = [], ctx = { man: man.out, focus: R.focus, lamps }, look = { x: 0, z: 0 }, scr = { x: 0, y: 0 };
let vt = 0, paused = false, timeScale = 1;
function advance(dt) { readInput(); const n = Math.max(1, Math.ceil(dt * 60 - .15)), h = dt / n; for (let i = 0; i < n; i++) sim.step(h, human); }
/** soft follow, a little ahead of the walk; a machine that comes to life and the sunrise draw the camera toward them */
function camera(dt, m) {
  const F = R.focus, snap = focusSnap ? 1e3 : 0, L = sim.level, f = L.finale; let ax = m.vx * .32 + Math.sin(m.face) * .5, az = m.vz * .32 + Math.cos(m.face) * .5;
  zoomT -= dt; let z = zoomT > 0 ? zoomTo : 1; const dawn = sim.phase === 'dawn' || sim.phase === 'won';
  if (dawn) z = 1.3 + .35 * smooth(0, .8, sim.dawn); else if (f.state === 'run' && sim.phase === 'play') { let dx = f.x - m.x, dz = f.z - m.z; const l = Math.hypot(dx, dz) || 1, k = Math.min(1, 5 / l) * .7; ax = dx * k; az = dz * k; } else if (sim.phase === 'lost') z = .86;
  if (dawn) { const k = 4.5 * smooth(.1, .8, sim.dawn); if (L.axis === 'W') { ax = -k; az = -k * .4; } else { ax = -k * .4; az = -k; } }
  look.x = damp(look.x, ax, snap || 1.5, dt); look.z = damp(look.z, az, snap || 1.5, dt); zoom = damp(zoom, z, dawn ? .55 : z > zoom ? 1.6 : .9, dt); R.zoom = zoom;
  F.x = damp(F.x, m.x + look.x, snap || 5, dt); F.z = damp(F.z, m.z + look.z, snap || 5, dt); F.y = damp(F.y, m.y + 1.2, snap || 3, dt); focusSnap = false;
}
function card() {
  const lost = sim.phase === 'lost'; if (cardUp || !(lost ? sim.phaseT > CARD_LOST : sim.phase === 'won' && sim.phaseT > CARD_WON)) return; cardUp = true;
  hud.showCard(lost ? 'lost' : 'won', { level: `${sim.district + 1}/${LEVELS.length}`, revived: sim.revived, lamps: sim.lampsLit, machines: sim.machines, residents: sim.residents }, lost ? LOST_T - CARD_LOST - .3 : CARD_T - CARD_WON - .3);
}
function view(dt) {
  vt += dt; const m = sim.man; if (sim.level !== shown) { showLevel(); if (cardUp) { hud.hideCard(); cardUp = false; } }
  for (const a of actors) a.update(dt, vt, sim); lamps.length = 0; lamps.push(...sim.level.lamps); for (const v of views) if (v.lamps) lamps.push(...v.lamps); for (const a of actors) if (a.lamps) lamps.push(...a.lamps);
  for (const e of sim.events) onEvent(e); sim.events.length = 0; card(); camera(dt, m); uniforms.uPlayer.value.set(m.x, m.y + CUT_Y, m.z); const F = R.focus;
  rig.setDawn(sim.dawn, sim.level.axis === 'W'); rig.update(dt, vt, lamps, F.x, F.z); for (const v of views) v.update(dt, vt, sim); fx.update(dt, vt, sim, ctx); audio.update(dt, vt, sim, ctx); hud.update(dt, sim);
  fadeIn = Math.max(0, fadeIn - dt * 1.7); let f = smooth(0, 1, fadeIn); const P = sim.phase, T = sim.phaseT; if (P === 'advance') f = Math.max(f, smooth(ADVANCE_T - .6, ADVANCE_T - .02, T)); else if (P === 'lost') f = Math.max(f, smooth(LOST_T - .6, LOST_T - .05, T)); else if (P === 'won') f = Math.max(f, smooth(CARD_T - .9, CARD_T - .05, T)); R.fade = f;
  fright = Math.max(0, fright - dt * 2.2); const low = P === 'play' && m.health < m.maxHealth * .25 ? .2 + .08 * Math.sin(vt * 5) : 0; R.hurt = Math.max(fright * .4, low, P === 'lost' ? .25 : 0);
  R.project(m.x, m.y + 1.2, m.z, scr); R.band = 1 - scr.y / innerHeight; if (warm && !--warm) warmUp(); R.render(dt, vt);
}

// ------------------------------------------------------------------ pacing + adaptive quality
let last = 0, rafN = 0, every = 1, deltas = [], slowSkip = 60, acc = 0, cnt = 0, bad = 0, tier = 0; const perf = { fps: 60, cpu: 0 };
const TIERS = [() => { rig.lampShadows = 1; R.setResScale(1); }, () => { R.setResScale(.85); }, () => { rig.lampShadows = 0; R.setResScale(.75); }, () => { R.setResScale(.65); }];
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
  setDistrict: a => { sim.loadLevel(clamp(num(a, 'index', 0) | 0, 0, LAST)); }, place: a => { const m = sim.man; m.x = a.x; m.z = a.z; const y = sim.level.hAt(a.x, a.z); if (y > -90) m.y = y; m.vx = m.vz = 0; sim.set('move'); sim.ai.handover(); focusSnap = true; },
  rest: () => { const m = sim.man; m.fuel = m.maxFuel; m.stamina = m.maxStamina; m.health = m.maxHealth; }, hurt: a => { const m = sim.man; m.hurtT = 9; sim.hurt(num(a, 'amount', 20), m.x + 1, m.z, 'watcher'); }, burn: a => { sim.man.fuel = clamp(sim.man.fuel - num(a, 'amount', 30), 0, 999); }, lose: () => { sim.god = false; sim.man.health = sim.man.hurtT = 0; },
  restore: a => { const L = sim.level, q = L.things.filter(t => sim.counts(t) || t.kind === 'valve' || t.kind === 'part'); q.slice(0, Math.round(q.length * clamp(num(a, 'share', 1), 0, 1))).forEach(t => { if (!t.done) { if (t.kind === 'lamp') sim.spark(t); else sim.finish(t); } }); },
  give: a => { sim.man.brass += num(a, 'brass', 5); sim.man.cans += num(a, 'cans', 0); }, god: a => { sim.god = a !== false; }, use: () => { takeover(); use(); }, dodge: () => { takeover(); dodgeT = now; }, raise: a => { takeover(); keys.set('KeyE', { t: now, mute: false }); setTimeout(() => keys.delete('KeyE'), num(a, 'seconds', 1) * 1000); },
  pause: a => { paused = a !== false; }, menu: a => { if (a === false) menu.close(); else pauseMenu(); }, speed: a => { timeScale = clamp(num(a, 'value', 1), .05, 4); },
  settle: () => { view(1e-3); fadeIn = 0; focusSnap = true; for (let i = 0; i < 24; i++) view(1 / 30); }, // camera, lamps and poses catch up with the rules
  step: a => { const s = num(a, 'seconds', 1 / 60); for (let t = 0; t < s; t += 1 / 60) { sim.step(1 / 60, human); if (sim.events.length > 300) sim.events.length = 0; } view(1 / 60); },
};
window.__game = {
  state() {
    const m = sim.man, L = sim.level; return {
      x: m.x, y: m.y, z: m.z, face: m.face, man: { x: m.x, y: m.y, z: m.z, state: m.state, act: m.act, speed: m.speed, mood: m.mood, lanternRaised: m.raise > .5, upgrades: { ...m.up } }, fuel: m.fuel, maxFuel: m.maxFuel, stamina: m.stamina, maxStamina: m.maxStamina, resilience: m.health, maxResilience: m.maxHealth,
      district: sim.district + 1, districtName: L.def.name, lampsLit: sim.lampsLit, machinesRepaired: sim.machines, residentsHelped: sim.residents, districtsRestored: sim.revived, resources: { brass: m.brass, cans: m.cans, parts: m.parts }, progress: sim.progress, cityProgress: sim.cityProgress, goal: sim.mode === 'player' ? 'player control' : sim.ai.label, mode: sim.mode === 'player' ? 'player' : 'attract', paused: paused || menu.open,
      phase: sim.phase, exitOpen: !!(L.exit && L.exit.open), dawn: sim.dawn, run: sim.run, time: sim.runTime, districtTime: sim.levelTime, watchdog: sim.ai.stuck, seed: sim.runSeed, threat: sim.threat, people: sim.people.filter(p => p.show > .5).length, watchers: sim.watchers.filter(w => w.state !== 'gone').length, vehicles: sim.vehicles.length,
    };
  },
  act(name, args) { if (!Object.hasOwn(acts, name)) return { ok: false, error: 'unknown action', actions: Object.keys(acts) }; acts[name](args); return { ok: true, state: this.state() }; },
  actions: Object.keys(acts), perf: () => ({ ...perf, tier, every, loads, loadMs: { ...loadMs }, calls: R.renderer.info.render.calls, tris: R.renderer.info.render.triangles, geometries: R.renderer.info.memory.geometries, textures: R.renderer.info.memory.textures, programs: R.renderer.info.programs.length, stats: { ...sim.stats }, first: { ...sim.first } }), sim, R, fx,
};
hud.showTitle(); requestAnimationFrame(t => { last = t; frame(t); });
