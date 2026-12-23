// Dogs, rats, pigeons. window.show(name, ...) sets up a scene and resolves when it has settled, so: --eval "show('coats')". Scenes: coats states(coat) moods(state) turn(state, coat) gait(coat, speed) fry birds game(district, seed, zoom) dogcam(district, seed, zoom, state)
import { stage } from './stage.js'; import { createAnimals } from '../src/animals.js'; import { uniforms } from '../src/shared.js'; import { createCats } from '../src/cat.js';
const S = stage({ still: true, zoom: 2.4 }), STATES = ['idle', 'sniff', 'walk', 'alert', 'chase', 'baffled', 'sated', 'sleep', 'flee'], V = { idle: 0, sniff: 0, walk: 1.7, alert: 0, chase: 4.9, baffled: 0, sated: 0, sleep: 0, flee: 4.6 };
const T0 = performance.now(), A = window.A = createAnimals(S.scene); window.buildMs = performance.now() - T0; let fake = null, frozen = false, clock = 0, tick = null;
const E = 135 * Math.PI / 180, put = (u, v) => ({ x: (u - v) * .7071, z: (-u - v) * .7071 }); // u = screen right, v = up the screen (ground units; one is .64 high)
const dog = (u, v, face, state, o = {}) => ({ ...put(u, v), y: 0, face, kind: 'stray', coat: 0, state, t: 0, v: V[state], gait: 0, seed: 1 + Math.round(u * 7 + v * 13 + 200), hold: 1e9, ...o });
const wait = s => new Promise(r => setTimeout(r, s * 1000));
function begin(f) { S.go({ still: true, zoom: f.zoom || 2.4 }); A.clear(); frozen = false; clock = 0; fake = { cat: { x: 0, y: 0, z: 0, ...f.cat }, dogs: [], rats: [], pigeons: [], level: null, ...f }; }
addEventListener('error', e => console.error(e.message));
const st0 = S.go; S.go = o => st0({ ...o, frame });
function frame(dt, t) {
  if (!fake) return; if (fake.cat && fake.dogs.length === 2) uniforms.uPlayer.value.set(fake.cat.x, .45, fake.cat.z); if (!frozen) clock += dt; const d = frozen ? 0 : dt; if (fake.until && clock >= fake.until) frozen = true;
  for (const q of fake.dogs) { q.t += d; if (q.t > q.hold) q.t = 0; if (q.run) { const s = q.v * d; q.x += Math.sin(q.face) * s; q.z += Math.cos(q.face) * s; q.gait += s; } } for (const q of fake.pigeons) { if (q.vy) { q.y += q.vy * d; q.x += Math.sin(q.face) * d * 2; q.z += Math.cos(q.face) * d * 2; } if (q.t != null) q.t += d; }
  for (const q of fake.rats) if (q.run) { q.x += Math.sin(q.face) * 3 * d; q.z += Math.cos(q.face) * 3 * d; } A.update(d, frozen ? clock : clock, fake); }
S.go({ still: true });
const run = (u, v, face, state, o, T) => { const d = dog(u, v, face, state, { run: true, ...o }); d.x -= Math.sin(face) * d.v * T; d.z -= Math.cos(face) * d.v * T; return d; };
const scenes = {
  coats(face = 1.2, state = 'idle') { begin({ zoom: 2.3, cat: { x: 30, z: 0 }, dogs: [] }); fake.cat = null; for (let i = 0; i < 5; i++) fake.dogs.push(dog(-3.9 + i * 1.95, i % 2 ? -.9 : .9, face, state, { coat: i % 4, kind: i === 4 ? 'watchdog' : 'stray', hold: 1.6 })); return 1.35; },
  states(coat = 0, face = 1.57, kind = coat === 4 ? 'watchdog' : 'stray') { begin({ zoom: 2, until: 1.3 }); fake.cat = { ...put(0, -4), y: 0 }; STATES.forEach((s, i) => { const u = -4.2 + (i % 3) * 4.2, v = 3.1 - Math.floor(i / 3) * 3.1; fake.dogs.push(V[s] ? run(u, v, face, s, { coat, kind }, 1.3) : dog(u, v, face, s, { coat, kind, t: s === 'alert' ? -.8 : 0 })); }); return 1.6; },
  moods(state = 'alert', face = 1.57, zoom = 2.3, T = 1.3) { begin({ zoom, until: T }); fake.cat = { ...put(1, -4), y: 0 }; for (let i = 0; i < 5; i++) { const o = { coat: i % 4, kind: i === 4 ? 'watchdog' : 'stray', seed: 12 + i }, u = -3.9 + i * 1.95, v = i % 2 ? -1 : 1; fake.dogs.push(V[state] ? run(u, v, face, state, o, T) : dog(u, v, face, state, o)); } return T + .4; },
  gait(coat = 1, state = 'chase', n = 8, face = E) { const T = 1.4, L = state === 'walk' ? 1.08 : 2.35; begin({ zoom: 2.1, until: T }); fake.cat = null; for (let i = 0; i < n; i++) { const u = -4.3 + (i % 4) * 2.9, v = i < n / 2 ? 1.5 : -1.5; fake.dogs.push(run(u, v, face, state, { coat, kind: coat === 4 ? 'watchdog' : 'stray', seed: 997, gait: i / n * 1.1 * 1 }, T)); } return T + .3; },
  turn(state = 'idle', coat = 0, zoom = 3.6, T = 1.3, seed = 12) { begin({ zoom, until: T }); fake.cat = null; for (let i = 0; i < 6; i++) { const o = { coat: coat % 4, kind: coat === 4 ? 'watchdog' : 'stray', seed }, u = -2.1 + (i % 3) * 2.1, v = i < 3 ? 1 : -1, f = .785 + i * Math.PI / 3; fake.dogs.push(V[state] ? run(u, v, f, state, o, T) : dog(u, v, f, state, o)); } return T + .3; },
  fry(zoom = 5) { begin({ zoom }); fake.cat = null; for (let i = 0; i < 6; i++) { const u = -1.9 + i * .75; fake.rats.push({ ...put(u, 1), y: 0, face: 1 + i * 1.05, state: 'nose', out: true }); const r = { ...put(u, .2), y: 0, face: i % 2 ? E : -.4, state: 'run', out: true, run: 1 }; r.x -= Math.sin(r.face) * 3 * .8; r.z -= Math.cos(r.face) * 3 * .8; fake.rats.push(r); fake.pigeons.push({ ...put(u, -.7), y: 0, face: 1 + i * 1.05, state: 'peck', v: i % 3 === 0 ? .7 : 0 }, { ...put(u, -1.6), y: 0, face: 2.2, state: 'peck', v: 0 }); } fake.until = .8; return 1; },
  birds(zoom = 4) { begin({ zoom, until: .9 }); fake.cat = null; for (let i = 0; i < 10; i++) { const p = { ...put(-2.5 + (i % 5) * 1.2, i < 5 ? .6 : -1.2), y: .3, face: .4 + i * .7, state: i < 5 ? 'fly' : 'return', t: i < 5 ? 0 : i * .17 - .9 }; fake.pigeons.push(p); } return 1.2; },
};
/** heights in world units: head joint (sleep), and the worst knee above the pelvis over a gallop */
window.measure = async () => {
  const out = {}; for (const seed of [12, 13]) { await show('moods', 'sleep'); begin({ until: 1 }); fake.cat = null; for (let i = 0; i < 5; i++) fake.dogs.push(dog(i * 2 - 4, 0, 1.5, 'sleep', { coat: i % 4, kind: i === 4 ? 'watchdog' : 'stray', seed })); await wait(1.2); out['head' + seed] = A.dogs.map(v => [v.B.name, +(v.M[6].elements[13] * v.B.s).toFixed(2), 'skull r', +(.115 * v.B.hd * v.B.s).toFixed(2)].join(' ')); }
  for (const st of ['chase', 'flee']) { begin({}); fake.cat = null; for (let i = 0; i < 5; i++) fake.dogs.push(run(i * 2 - 4, 0, 1.5, st, { coat: i % 4, kind: i === 4 ? 'watchdog' : 'stray' }, 1)); const w = [-9, -9, -9, -9, -9], side = [0, 0, 0, 0, 0]; for (let f = 0; f < 90; f++) { await wait(.016); if (f > 20) A.dogs.forEach((v, i) => { for (const k of [27, 31]) w[i] = Math.max(w[i], v.M[k].elements[13] - v.M[0].elements[13]); for (const k of [26, 30]) side[i] = Math.max(side[i], Math.abs(v.M[k + 1].elements[12] - v.M[k].elements[12])); }); } out['knee ' + st] = w.map(x => +x.toFixed(2)); out['knee sideways ' + st] = side.map(x => +x.toFixed(2)); }
  return out; };
/** a dog standing between the camera and the cat */
scenes.cut = (coat = 2) => { begin({ zoom: 3, until: 1 }); fake.dogs.push(dog(-1.5, -.9, 1.57, 'idle', { coat }), dog(1.6, -.9, 1.57, 'idle', { coat })); fake.cat = { ...put(-1.3, .1), y: 0 }; return 1.4; };
/** one dog alone in the middle, big */
scenes.solo = (state = 'sated', coat = 1, face = 1.57, zoom = 11, T = 1.6, seed = 13) => { begin({ zoom, until: T }); fake.cat = null; const o = { coat: coat % 4, kind: coat === 4 ? 'watchdog' : 'stray', seed }; fake.dogs.push(V[state] ? run(0, 0, face, state, o, T) : dog(0, 0, face, state, o)); return T + .3; };
window.show = async (n, ...a) => { const w = scenes[n](...a); await wait(w); return n; };
/** robustness and cost: odd dt, vanishing entities, far away, new levels, NaN hunt */
window.stress = async () => {
  begin({}); const bad = [], t0 = performance.now(); const own = createAnimals(S.scene), built = performance.now() - t0; let t = 0, slow = 0, sum = 0, n = 0;
  const check = w => { for (const v of own.dogs) for (const m of v.M) if (m.elements.some(x => !Number.isFinite(x))) { bad.push(w + ' ' + v.dog.state); return; } for (const im of [own.rats, own.birds]) for (let i = 0; i < im.count * 16; i++) if (!Number.isFinite(im.instanceMatrix.array[i])) { bad.push(w + ' ' + im.count); return; } };
  for (let r = 0; r < 6; r++) {
    const sim = { level: { floors: [] }, cat: { x: 0, y: 0, z: 0 }, dogs: [], rats: [], pigeons: [] };
    for (let i = 0; i < 12; i++) { sim.dogs.push(dog(i - 6, 0, i, STATES[i % 9], { coat: i % 4, kind: i % 5 === 4 ? 'watchdog' : 'stray', seed: i })); sim.rats.push({ x: i, y: 0, z: 1, face: i, state: ['run', 'nose', 'flee'][i % 3], out: i % 4 > 0 }); sim.pigeons.push({ x: i, y: 0, z: 2, face: i, state: ['peck', 'fly', 'return', 'away'][i % 4], v: i % 2 * .7, t: 0 }); }
    for (let f = 0; f < 400; f++) {
      const dt = [0, .016, .05, .001, .033][f % 5]; t += dt; for (const d of sim.dogs) { d.t += dt; if (f % 60 === d.seed * 5) { d.state = STATES[(STATES.indexOf(d.state) + 1) % 9]; d.v = V[d.state]; d.t = 0; } d.face += dt * Math.sin(t + d.seed) * 2; d.x += Math.sin(d.face) * d.v * dt; d.z += Math.cos(d.face) * d.v * dt; d.gait += d.v * dt; } for (const q of sim.pigeons) q.t += dt;
      if (f === 150) sim.dogs.splice(2, 4); if (f === 200) sim.cat.x = 60; if (f === 230) sim.cat.x = 0; if (f === 250) sim.cat = { x: sim.dogs[0].x, y: 0, z: sim.dogs[0].z }; if (f === 300) { sim.dogs[1].x += 15; sim.rats.length = 3; }
      const a = performance.now(); own.update(dt, t, sim); const b = performance.now() - a; sum += b; n++; if (f > 5) slow = Math.max(slow, b); check(r + ':' + f); if (f === 210 && own.dogs.length) bad.push('far dogs still drawn');
    } own.clear(); if (own.dogs.length || own.rats.visible || own.birds.visible) bad.push('clear');
  }
  return { bad: bad.slice(0, 5), createMs: +built.toFixed(1), meanMs: +(sum / n).toFixed(3), worstMs: +slow.toFixed(2) };
};
window.game = async (district = 0, seed = 7, zoom = 1, w = 2, o = {}) => { fake = null; A.clear(); st0({ still: false, district, seed, zoom, warm: 4, animals: createAnimals, cats: createCats, frame: null, ...o }); await wait(w); return { ...S.info(), dogs: S.sim.dogs.map(d => d.state + ' ' + d.coat).join() }; };
/** follow the dog nearest to the cat, or put the cat near one so something happens */
window.dogcam = async (district = 0, seed = 7, zoom = 1, state = null, w = 1) => { fake = null; A.clear(); st0({ still: false, district, seed, zoom, warm: 4, animals: createAnimals, cats: createCats, frame: null, look: s => s.dogs.reduce((a, b) => Math.hypot(a.x - s.cat.x, a.z - s.cat.z) < Math.hypot(b.x - s.cat.x, b.z - s.cat.z) ? a : b) }); const t0 = performance.now(); if (state) while (performance.now() - t0 < 60000 && !S.sim.dogs.some(d => d.state === state && Math.hypot(d.x - S.sim.cat.x, d.z - S.sim.cat.z) < 9)) await wait(.05); await wait(w); return { ...S.info(), dogs: S.sim.dogs.map(d => d.state).join() }; };
