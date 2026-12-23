// Residents: everybody on two legs in sim.people. Geometry and wardrobe live in people_body.js, posture and movement in people_rig.js;
// this file decides who is drawn and who carries light.
import { Rig } from './people_rig.js';
import { roleModel } from './people_body.js';

const FAR = 30, HALF = 17;
export function createPeople(scene) {
  const rigs = new Map(), live = [], pool = [], lamps = []; let frame = 0, level = null;
  const drop = r => { rigs.delete(r.p); r.release(); pool.push(r); };
  function clear() { for (const r of live) drop(r); live.length = 0; lamps.length = 0; level = null; frame = 0; }
  /** people on the same path do not walk through each other: a small side-step, only in the drawing */
  function room() {
    for (const r of live) {
      const p = r.p, s = p.state; r.tx = r.tz = 0; if (s !== 'walk' && s !== 'toHome' && s !== 'act') continue; const mv = p.v > .2, ax = mv ? Math.cos(p.face) : 0, az = mv ? -Math.sin(p.face) : 0; let ox = 0, oz = 0;
      for (const q of live) {
        const o = q.p; if (o === p || o.state === 'home') continue; const dx = p.x - o.x, dz = p.z - o.z, d = Math.sqrt(dx * dx + dz * dz); if (d > 1.5 || !mv && (o.v > .2 || d > .8)) continue; const k = Math.min(1, (1.5 - d) * 1.4) * .45;
        if (mv) { const l = dx * ax + dz * az, g = Math.abs(l) > .08 ? Math.sign(l) : o.v > .2 && Math.cos(p.face - o.face) > 0 ? (p.id > o.id ? 1 : -1) : -1; ox += ax * g * k; oz += az * g * k; } else { const e = d > .05 ? 1 / d : 0, g = p.id > o.id ? 1 : -1; ox += (e ? dx * e : g) * .3; oz += dz * e * .3; }
      }
      const l = Math.sqrt(ox * ox + oz * oz), m = l > .5 ? .5 / l : 1; r.tx = ox * m; r.tz = oz * m;
    }
  }
  function update(dt, t, sim) {
    if (!sim?.people || !sim.level) return; if (sim.level !== level) { clear(); level = sim.level; } frame++; const man = sim.man, theme = level.def.theme; let made = 0;
    room(); for (const r of live) r.seen = false;
    for (let i = 0; i < sim.people.length; i++) {
      const p = sim.people[i]; let r = rigs.get(p); if (!r && p.state === 'home') continue; const dx = (r ? r.X : p.x) - man.x, dz = (r ? r.Z : p.z) - man.z, d = Math.sqrt(dx * dx + dz * dz);
      if (d > FAR + (r ? 1 : 0)) continue;
      if (!r) { if (frame > 2 && made > 1 && d > 14) continue; r = (pool.pop() || new Rig(scene)).assign(p, theme); rigs.set(p, r); live.push(r); made++; }
      r.acc += dt; if (d > HALF && !r.fresh && (frame + i) % 2) { r.seen = true; continue; } r.update(Math.min(.1, r.acc), t, sim); r.acc = 0; r.seen = !r.gone;
    }
    lamps.length = 0; let n = 0; for (const r of live) { if (!r.seen) { drop(r); continue; } live[n++] = r; if (r.lit) lamps.push(r.lamp); } live.length = n;
  }
  return { update, clear, lamps, warm(role, v) { return roleModel(role, v); }, rigs };
}
