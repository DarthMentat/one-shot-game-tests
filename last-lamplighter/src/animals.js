// The small life of the street: cats, pigeons and the things that lie about. They come back when a street is lit.
// createAnimals(scene) -> { update(dt, t, sim), clear(), cats, birds, loose }   (the last three are for tests)
// Reads sim.cats, sim.pigeons, sim.loose, sim.man, sim.level. Cats: animals_cat.js (a posed skeleton with planted paws) and animals_catmodel.js; the rest: animals_fry.js.
import { THREE, clamp, lerp, damp, smooth, angDiff, TAU } from './shared.js';
import { makeCat } from './animals_cat.js'; import { swarm, pigeonGeo, PIGEON_GLSL, looseGeo, LOOSE_GLSL, LOOSE, RADIUS } from './animals_fry.js';
const { sin, cos, max, min, floor, exp, hypot, atan2, round, sign, PI } = Math, HIDE = 28, CAT = 1.3, BIRD = 1.5, fract = x => x - floor(x);
const RIM = 0x9ab4e8;
/** build per coat: thin, broad, big headed; ear = length left and right (torn ears) */
const BUILD = [
  { size: 1, wide: 1.06, neck: 1.08, head: 1.12, ear: [1, 1] }, { size: 1.06, wide: 1.2, neck: 1.25, head: 1.18, ear: [1, .8] }, { size: 1.02, wide: 1.12, neck: 1.1, head: 1.14, ear: [.95, 1] }, { size: .97, wide: 1.08, neck: 1.08, head: 1.14, ear: [1, 1] }, { size: 1.03, wide: 1.14, neck: 1.14, head: 1.12, ear: [1.05, .85] },
];
export function createAnimals(scene) {
  const pool = [], used = new Map(), minds = new Map(), m4 = new THREE.Matrix4(), pos = new THREE.Vector3(), q4 = new THREE.Quaternion(), q1 = new THREE.Quaternion(), scl = new THREE.Vector3(), eul = new THREE.Euler(), ax = new THREE.Vector3(), UP = new THREE.Vector3(0, 1, 0), AX = new THREE.Vector3(1, 0, 0); let level = null;
  const birds = swarm(pigeonGeo(), 48, PIGEON_GLSL, 'attribute vec3 aO; attribute vec2 aW;', { color: RIM, strength: .5, power: 2.2 }), loose = swarm(looseGeo(), 64, LOOSE_GLSL, 'attribute float aK;', { color: RIM, strength: .25, power: 2.6 }); scene.add(birds.m, loose.m);
  const near = (e, c) => (e.x - c.x) ** 2 + (e.z - c.z) ** 2 < HIDE * HIDE;
  /** the ground under a paw: kerbs count, walls and pits do not */
  const nav = { ground: (x, z, y) => { const h = level && level.hAt ? level.hAt(x, z) : y; return h > y + .25 || h < y - .5 ? y : h; } };

  // ---- cats
  const release = r => { used.delete(r.q); r.cat.hide(); r.q = null; };
  const acquire = q => { const co = (q.coat || 0) % BUILD.length; let r = null; for (const p of pool) if (!p.q && p.coat === co) { r = p; break; } if (!r) { const b = BUILD[co]; r = { coat: co, q: null, look: { x: 0, y: 0, z: 0 }, cat: makeCat(scene, co, { ...b, size: b.size * CAT, seed: 3 + co * 1.7 + pool.length }), e: { x: 0, y: 0, z: 0, gy: 0, face: 0, state: 'move', st: 0, dur: 1, act: null, actT: 4, jump: null, mood: 'calm', look: null, conf: .7, near: 9, show: 1 } }; pool.push(r); } r.q = q; r.cat.clear(); used.set(q, r); return r; };
  function cat(q, dt, t, c) {
    const r = used.get(q) || acquire(q), e = r.e, d = hypot(q.x - c.x, q.z - c.z); e.x = q.x; e.y = e.gy = q.y || 0; e.z = q.z; e.face = q.face || 0; e.near = d; e.show = q.show ?? 1; e.st = q.t; r.look.x = c.x; r.look.y = (c.y || 0) + 1.6; r.look.z = c.z; e.look = d < 7 ? r.look : null; e.act = null; e.mood = 'calm';
    if (q.state === 'walk') { e.state = 'move'; e.mood = 'content'; } else if (q.act === 'loaf') e.state = d > 3 && (q.seed + floor(q.wake * 100)) % 2 ? 'sleep' : 'rest'; else { e.state = 'act'; e.act = q.act || 'sit'; }
    r.cat.update(dt, t, e, nav);
  }

  // ---- small ones: a view state per creature or thing, made once
  const mind = e => { let m = minds.get(e); if (!m) { const n = minds.size; m = { s: n * 2.399 % 40, ph: n * 1.7, b: 0, c: 0, face: e.face || 0, tw: 0, st: '', t: 0, k: .92 + .18 * fract(n * .618), x: e.x, z: e.z, roll: 0, spin: 0, q: null, wob: 0 }; minds.set(e, m); } return m; };
  const put = (S, i, x, y, z, k, a0, a1, a2, a3, b0, b1, b2, b3) => { m4.compose(pos.set(x, y, z), q4, scl.set(k, k, k)); S.m.setMatrixAt(i, m4); const A = S.a.array, B = S.b.array, o = i * 4; A[o] = a0; A[o + 1] = a1; A[o + 2] = a2; A[o + 3] = a3; B[o] = b0; B[o + 1] = b1; B[o + 2] = b2; B[o + 3] = b3; };
  const done = (S, n) => { S.m.count = n; S.m.visible = n > 0; if (n) S.m.instanceMatrix.needsUpdate = S.a.needsUpdate = S.b.needsUpdate = true; };
  function pigeon(q, dt, t, i) {
    const m = mind(q); if (m.st !== q.state) { if (m.st === '' && q.state !== 'peck') m.face = q.face || 0; m.st = q.state; m.t = 0; } m.t += dt; m.face += angDiff(m.face, q.face || 0) * (1 - exp(-10 * dt)); let a1 = 0, a2 = 0, op = 0, tk = 0, bow = 0, bob = 0, sw = 0, pitch = 0, roll = 0, k = 1;
    if (q.state === 'fly') { const T = m.t, f = T < .55 ? 1 : T < 2.2 ? .8 : .8 - .8 * smooth(.2, .5, sin(T * 2.1 + m.s)), s = sin(m.ph += dt * (T < .5 ? 58 : 40)), amp = T < .6 ? 1.25 : .9; a1 = lerp(.22, s * amp + .12, f); a2 = lerp(-.1, sin(m.ph - 1.1) * amp * .75 - .12, f); op = smooth(0, .09, T); tk = smooth(.08, .3, T); pitch = lerp(-.75, -.18, smooth(.1, .8, T)); bob = .012; roll = .12 * sin(T * 3 + m.s); m.c = 1; k = 1 - smooth(2.7, 3.2, T); }
    else if (q.state === 'return') { const u = clamp(q.t / 1.8, 0, 1), f = smooth(.55, .78, u); m.ph += dt * 46; a1 = lerp(.3 + .05 * sin(t * 9 + m.s), sin(m.ph) * .95 + .25, f); a2 = lerp(-.14, sin(m.ph - 1.1) * .7 - .1, f); op = 1; tk = 1 - smooth(.7, .95, u); pitch = lerp(.12, -.7, f); roll = .1 * sin(t * 2.3 + m.s) * (1 - f); m.c = 1; k = smooth(0, .12, u); }
    else {
      const walk = q.v > .05; m.c = damp(m.c, 0, 11, dt); op = m.c; a1 = m.c * .7; if (walk) m.ph += dt * 15; sw = walk ? 1 : 0; const c = fract(m.ph / TAU), cy = fract(t * .33 + m.s), pk = !walk && cy < .62 ? max(0, sin(fract(cy / .62 * 3) * PI)) ** .8 : 0; bob = walk ? c < .5 ? lerp(-.022, .026, smooth(0, .16, c)) : lerp(.026, -.022, (c - .5) * 2) : 0;
      m.b = damp(m.b, pk, 22, dt); bow = m.b * 1.18; m.tw = damp(m.tw, walk || cy < .62 ? 0 : sin(floor(t * 1.7 + m.s) * 2.4) * .35, 14, dt);
    }
    q4.setFromEuler(eul.set(pitch, m.face + (q.state === 'peck' ? m.tw : 0), roll, 'YXZ')); put(birds, i, q.x, q.y, q.z, BIRD * m.k * k, a1, a2, op, tk, bow, bob, m.ph, sw);
  }
  function thing(o, dt, t, i) {
    const kind = LOOSE[o.kind] ?? 0, m = mind(o), R = RADIUS[kind], k = m.k * 1.05, g = nav.ground(o.x, o.z, o.y || 0), air = clamp(((o.y || 0) - g) * 3, 0, 1); m.q ||= new THREE.Quaternion().setFromAxisAngle(UP, m.spin = o.rot || 0); let y = (o.y || 0) + .004;
    const dx = o.x - m.x, dz = o.z - m.z, l = hypot(dx, dz); m.x = o.x; m.z = o.z;
    if (R) {
      if (l > 1e-5 && l < 1) { if (kind === LOOSE.apple) m.q.premultiply(q1.setFromAxisAngle(ax.set(dz / l, 0, -dx / l), l / (R * k))).normalize(); else { const w = atan2(dx, dz); let a = w - m.spin; a -= round(a / PI) * PI; m.spin += a * min(1, dt * 6); m.roll += l / (R * k) * sign(cos(w - m.spin)); m.q.setFromAxisAngle(UP, m.spin).multiply(q1.setFromAxisAngle(AX, m.roll)); } }
      q4.copy(m.q); y += R * k;
    } else { m.wob = damp(m.wob, air, 8, dt); q4.setFromAxisAngle(UP, o.rot || 0).multiply(q1.setFromEuler(eul.set(sin(t * 7 + m.s) * .7 * m.wob, 0, cos(t * 5.3 + m.s * 2) * .7 * m.wob, 'YXZ'))); y += m.wob * .1; }
    put(loose, i, o.x, y, o.z, 1, kind, k, m.wob, t + m.s, 0, 0, 0, 0);
  }
  return {
    /** one cat of every coat, ready before the first one is met */
    warm() { const qs = BUILD.map((_, coat) => ({ coat })); for (const q of qs) acquire(q); for (const q of qs) release(used.get(q)); },
    cats: pool, birds: birds.m, loose: loose.m,
    update(dt, t, sim) {
      if (sim.level !== level) { this.clear(); level = sim.level; } const c = sim.man; let n = 0; for (const r of pool) r.seen = false;
      if (sim.cats) for (const q of sim.cats) if (q.state !== 'away' && near(q, c)) { cat(q, dt, t, c); used.get(q).seen = true; } for (const r of pool) if (r.q && !r.seen) release(r);
      if (sim.pigeons) for (const q of sim.pigeons) if (q.state !== 'gone' && !(q.state === 'return' && q.t < 0) && n < 48 && near(q, c)) pigeon(q, dt, t, n++); done(birds, n);
      n = 0; if (sim.loose) for (const o of sim.loose) if (n < 64 && near(o, c)) thing(o, dt, t, n++); done(loose, n);
    },
    clear() { for (const r of pool) if (r.q) release(r); minds.clear(); done(birds, 0); done(loose, 0); level = null; },
  };
}
