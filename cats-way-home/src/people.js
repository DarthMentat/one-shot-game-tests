// People of the city: everybody on two legs in sim.people. Geometry and wardrobe live in people_body.js, posture and movement in people_rig.js;
// this file decides who is drawn and who carries light.
import { Rig } from './people_rig.js';
import { roleModel } from './people_body.js';

const FAR = 22, HALF = 14;
export function createPeople(scene) {
  const rigs = new Map(), live = [], pool = [], lamps = [], near = []; let frame = 0, level = null;
  const drop = r => { rigs.delete(r.p); r.release(); pool.push(r); };
  function clear() { for (const r of live) drop(r); live.length = 0; lamps.length = 0; level = null; }
  function update(dt, t, sim) {
    if (!sim?.people || !sim.level) return; if (sim.level !== level) { clear(); level = sim.level; } frame++; const cat = sim.cat; let made = 0;
    for (const r of live) r.seen = false;
    for (let i = 0; i < sim.people.length; i++) {
      const p = sim.people[i], dx = p.x - cat.x, dz = p.z - cat.z, d = Math.sqrt(dx * dx + dz * dz); let r = rigs.get(p); if (p.hidden) continue;
      if (d > FAR + (r ? .6 : 0)) continue;
      if (!r) { if (frame > 2 && made > 1 && d > 12) continue; r = (pool.pop() || new Rig(scene)).assign(p); rigs.set(p, r); live.push(r); made++; }
      r.seen = true; r.dist = d; r.acc += dt; if (d > HALF && !r.fresh && (frame + i) % 2) continue; r.update(Math.min(.1, r.acc), t, sim); r.acc = 0;
    }
    lamps.length = 0; near.length = 0;
    let n = 0; for (const r of live) { if (!r.seen) { drop(r); continue; } live[n++] = r; if (r.lit) { lamps.push(r.lamp); near.push(r); } } live.length = n;
    // the two nearest lanterns throw shadows; whoever has one keeps it until clearly beaten
    for (const r of near) r.rank = r.dist - (r.lamp.shadow ? 1.5 : 0) + (r.p.lantern ? 0 : 4); for (const r of near) { let n = 0; for (const q of near) if (q.rank < r.rank) n++; r.next = n < 2 && r.dist < 16; } for (const r of near) r.lamp.shadow = r.next;
  }
  return { update, clear, lamps, warm(role, v) { return roleModel(role, v); }, rigs };
}
