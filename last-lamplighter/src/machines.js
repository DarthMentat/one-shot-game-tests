// The machines of the city: dead and cold until the lamplighter mends them. Every machine is a list of parts (one body that stands still, a few that move);
// all parts of a level live in two BatchedMeshes (big machines with the wide cutaway, small ones with the narrow one), so a whole district costs two draw calls per pass.
// machines_kit.js = geometry and material, machines_works.js and machines_fine.js = the machines themselves.
import { THREE, clamp, damp, smooth } from './shared.js';
import { C, mix, st, scl, take, machineMaterial, nearShadow, glows, N_GL } from './machines_kit.js';
import { WORKS } from './machines_works.js';
import { FINE } from './machines_fine.js';

const MODELS = { ...WORKS, ...FINE };
export const MACHINES = Object.keys(MODELS).filter(k => k !== 'grate' && k !== 'jet');
// paint of the machines of a district: main colour, second colour
const PAINT = { docks: [0x5a7076, 0x8a5346], foundry: [0x5d6e5c, 0x8c5a44], oldtown: [0x5c6468, 0x7d4c42], market: [0x55716a, 0x8a5446], gardens: [0x5c735c, 0x7d5a48], railway: [0x84524a, 0x55695e], observatory: [0x5a6c82, 0x7e5c50] };
const FAR = 34;

const palette = def => {
  const [a, b] = PAINT[def.theme] || PAINT.docks; return {
    main: C(a), second: C(b), red: C(0x94483a), green: C(0x54705a), cream: C(0xb5aa90), iron: C(0x5a6064), dark: C(0x3c4145), black: C(0x26292c), steel: C(0xa4aaac), brass: C(0x9c8358), copper: C(0x9c6847),
    wood: mix(C(0x866446), C(def.wood), .3), slate: C(0x4b545d), brick: C(def.brick), stone: C(def.stone), warm: C(0xffab58), fire: C(0xff7a2c), pale: C(0xcfe0ff), def,
  };
};

/** one machine: makes its parts, places them. Everything is written for a camera on the +x side of the front; where the other side is seen the whole machine is mirrored. */
class Kit {
  constructor(out, prop, thing, level, pal, cache, big, mirror) {
    this.out = out; this.p = prop; this.t = thing; this.level = level; this.c = pal; this.cache = cache; this.big = big; this.s = mirror ? -1 : 1; this.parts = []; this.world = new THREE.Matrix4().makeRotationY(prop.rot || 0).setPosition(prop.x, prop.y || 0, prop.z); this.lamps = []; this.emitters = [];
  }
  /** a part: geometry made once per district theme and name. o: tint [r,g,b] | glow 0.. | move: true = no dirt gradient near the ground */
  add(name, fn, o = {}) {
    const key = `${this.c.def.theme}.${this.p.kind}.${name}${this.s < 0 ? '-' : ''}`; let g = this.cache.get(key);
    if (!g) { st.em = 0; st.rust = o.rust ?? .3; st.ground = o.move === false ? 0 : -9; if (this.s < 0) scl(-1, 1, 1, fn); else fn(); g = take(); this.cache.set(key, g); }
    const part = { key, g, m: this.world.clone(), id: -1, w: o.glow || 0, tint: o.tint || null, mesh: null }; this.parts.push(part); this.out.push(part); return part;
  }
  /** the part that stands still */
  body(fn, o = {}) { return this.add('body', fn, { ...o, move: false }); }
  place(part, x, y, z, ry = 0, rx = 0, rz = 0, parent = null, s = 1, sy = s, sz = s) { compose(part.m, parent || this.world, x * this.s, y, z, ry * this.s, rx, rz * this.s, s, sy, sz); part.mesh?.setMatrixAt(part.id, part.m); return part.m; }
  /** a frame without geometry, as parent of others */
  frame(m, x, y, z, ry = 0, rx = 0, rz = 0, parent = null) { return compose(m, parent || this.world, x * this.s, y, z, ry * this.s, rx, rz * this.s, 1, 1, 1); }
  glow(part, w) { if (Math.abs(part.w - w) < .004) return; part.w = w; tintOf(part); }
  /** world position of a local point */
  at(x, y, z, v = new THREE.Vector3()) { return v.set(x * this.s, y, z).applyMatrix4(this.world); }
}
const compose = (out, parent, x, y, z, ry, rx, rz, sx, sy, sz) => { // parent * T * Ry * Rx * Rz * S
  const a = Math.cos(rx), b = Math.sin(rx), c = Math.cos(ry), d = Math.sin(ry), e = Math.cos(rz), f = Math.sin(rz), t = _t.elements;
  t[0] = (c * e + d * b * f) * sx; t[1] = a * f * sx; t[2] = (-d * e + c * b * f) * sx; t[3] = 0; t[4] = (-c * f + d * b * e) * sy; t[5] = a * e * sy; t[6] = (d * f + c * b * e) * sy; t[7] = 0; t[8] = d * a * sz; t[9] = -b * sz; t[10] = c * a * sz; t[11] = 0; t[12] = x; t[13] = y; t[14] = z; t[15] = 1;
  return out.multiplyMatrices(parent, _t);
};
const _t = new THREE.Matrix4(), _v4 = new THREE.Vector4();
const tintOf = p => { if (p.mesh) p.mesh.setColorAt(p.id, _v4.set(p.tint ? p.tint[0] : 1, p.tint ? p.tint[1] : 1, p.tint ? p.tint[2] : 1, p.w)); };

export function createMachines() {
  const cache = new Map(), mats = [machineMaterial(true), machineMaterial(1.8)], near = nearShadow(.75), pals = {};
  function build(level) {
    const def = level.def, pal = pals[def.theme] ||= palette(def), group = new THREE.Group(), list = [], lamps = [], emitters = [], out = [[], []];
    const make = (kind, prop, thing, extra) => {
      const M = MODELS[kind], mirror = !M.fixed && Math.cos(prop.rot || 0) < .5, k = new Kit(out[M.big ? 0 : 1], { ...prop, kind }, thing, level, pal, cache, M.big, mirror); k.haz = extra || null; const update = M.make(k);
      const run = runOf(thing, level, prop), e = { k, thing, prop, update, s: { dt: 0, t: 0, run, v: run, ph: ((prop.seed || prop.id || 1) % 97) / 97 * 20 * (run > 0 ? 1 : .13), work: 0, busy: false, jig: 0, level, fin: 0, life: run, haz: extra || null, sim: null } }; list.push(e); lamps.push(...k.lamps); emitters.push(...k.emitters);
    };
    for (const p of level.props) { if (!MODELS[p.kind]) continue; make(p.kind, p, p.thing != null ? level.byId?.get(p.thing) : null, p.kind === 'hammer' ? level.hazards.find(h => h.prop === p.id) : null); }
    for (const h of level.hazards) if (h.kind === 'steam') { if (h.up) make('grate', { id: h.id, x: h.x, y: h.y, z: h.z, rot: 0 }, null, h); else make('jet', { id: h.id, x: h.x, y: h.y - .9, z: h.z, rot: Math.atan2(h.dx || 0, h.dz || 0) }, null, h); }
    // ---- the two meshes
    const meshes = out.map((parts, i) => {
      if (!parts.length) return null; const geos = new Map(); let nv = 0; for (const p of parts) if (!geos.has(p.key)) { geos.set(p.key, -1); nv += p.g.attributes.position.count; }
      const m = new THREE.BatchedMesh(parts.length, nv, 0, mats[i]); m.sortObjects = false; m.frustumCulled = false; m.castShadow = m.receiveShadow = true; m.customDistanceMaterial = near;
      for (const p of parts) { let g = geos.get(p.key); if (g < 0) geos.set(p.key, g = m.addGeometry(p.g)); p.id = m.addInstance(g); p.mesh = m; m.setMatrixAt(p.id, p.m); tintOf(p); } group.add(m); return m;
    });
    const step = (e, dt, t, sim) => {
      const { s, thing, prop } = e, man = sim?.man, run = runOf(thing, level, prop); s.dt = dt; s.t = t; s.sim = sim; s.run = run; s.busy = !!(man && thing && man.state === 'work' && man.work === thing.id); s.work = s.busy ? clamp(man.st / man.dur, 0, 1) : 0; s.fin = level.finale?.k || 0; s.life = level.bands[prop.band]?.life ?? run;
      s.v = damp(s.v, run > .05 ? smooth(.05, 1, run) : 0, run > s.v ? 1.6 : 2.5, dt); if (s.v < .002) s.v = 0; s.jig = s.busy ? Math.sin(man.st * 10) * smooth(.08, .2, s.work) * (1 - smooth(.9, 1, s.work)) : 0; s.ph += dt * s.v; e.update(s);
    };
    for (const e of list) step(e, 0, 0, null);
    return {
      group, lamps, emitters,
      update(dt, t, sim) {
        const m = sim?.man; let n = 0; for (const e of list) { if (m && e.prop.kind !== 'apparatus' && Math.abs(e.prop.x - m.x) + Math.abs(e.prop.z - m.z) > FAR * 1.4) continue; step(e, dt, t, sim); }
        for (const e of list) for (const g of e.k.fires || []) if (g.w > .01 && n < N_GL && (!m || Math.hypot(g.x - m.x, g.z - m.z) < 26)) glows.uGl.value[n++].copy(g); while (n < N_GL) glows.uGl.value[n++].w = 0;
      },
      dispose() { for (const m of meshes) if (m) { group.remove(m); m.dispose(); } for (const g of glows.uGl.value) g.w = 0; },
      machines: list,
    };
  }
  return { build };
}
/** how far a machine has started; those nobody has to mend follow the life of their band */
const runOf = (t, level, p) => t ? (t.done ? Math.max(t.run || 0, .02) : 0) : smooth(.25, .75, level.bands[p.band]?.life ?? 0);

