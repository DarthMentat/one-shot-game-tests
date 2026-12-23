// People: catalogue, acts and the real game. For --eval: S.api.still(zoom), S.api.cat(page, variant), .one(role), .act(name, {role}), .walk([roles], speed), .game(district, seed, {zoom, look}), .time()
import { stage } from './stage.js';
import { createPeople } from '../src/people.js';
import { ROLES, roleModel } from '../src/people_body.js';
import { ACT_NAMES } from '../src/people_rig.js';

const NAMES = Object.keys(ROLES), rt = Math.SQRT1_2;
let S, ppl, list = [], sim, mode = 'cat', speed = 0;
/** screen-aligned position: u right, w toward the viewer */
const at = (u, w) => [u * rt + w * rt, -u * rt + w * rt];
let n = 0;
const person = (role, u, w, o = {}) => { const [x, z] = at(u, w); return { id: ++n, role, x, y: 0, z, face: Math.PI / 4, act: 'look', t: 0, i: 0, v: 0, gait: n * .37, state: 'act', carry: null, load: null, lantern: false, seed: 100 + n * 37, route: [{ x, z, act: 'look' }], notice: 0, ...o }; };
const seedFor = (v) => { const h = m => { const s = Math.sin(m * 127.1 + 311.7) * 43758.5453; return s - Math.floor(s); }; for (let i = v * 131 + 7; ; i++) if (Math.floor(h(i % 9973) * 64) % 4 === v) return i; };
const ACT = { lift: ['docker', { load: 'crate' }], drop: ['docker', { load: 'sack' }], roll: ['worker', { load: 'barrel' }], look: ['sailor'], smoke: ['gent'], point: ['foreman'], shovel: ['worker'], sweep: ['sweeper'], rake: ['gardener'], hang: ['woman'], play: ['child', { load: 'hoop' }], sell: ['fishmonger'], pack: ['grocer'], lamp: ['lamplighter', { route: [{ lampId: 77 }] }], signal: ['police'], call: ['newsboy'], kneel: ['sailor', { bowl: 0, state: 'greet' }], open: ['gent'], cook: ['cook'], todoor: ['cook'], welcome: ['cook'], wait: ['foreman'] };
const LEN = { lift: 1.6, drop: 1.6, lamp: 3.5, shovel: 2.3, sweep: 1.55, rake: 2.1, hang: 3.2, play: .75, pack: 5, open: 1.8, kneel: 1.6, smoke: 6, sell: 9, signal: 1.4, call: .9, cook: 1.2 };
function reset() { ppl.clear(); list.length = 0; sim.people = list; sim.level.lamps.length = 0; }
const api = {
  cat(page = 0, v = 0, per = 10, o = {}) { mode = 'cat'; reset(); NAMES.slice(page * per, page * per + per).forEach((r, i) => list.push(person(r, (i % 5 - 2) * 2.4, (per <= 5 ? 0 : i < 5 ? -2.2 : 2.6), { seed: seedFor(v), face: Math.PI / 4 + (o.turn ?? .35), ...o }))); return NAMES.slice(page * per, page * per + per); },
  one(role, o = {}) { mode = 'cat'; reset(); for (let i = 0; i < 4; i++) list.push(person(role, (i - 1.5) * 2.2, 0, { seed: seedFor(i), face: Math.PI / 4 + i * .6 - .7, ...o })); },
  act(name, o = {}, cols = 6) { mode = 'strip'; reset(); const [r, a] = ACT[name], L = LEN[name] || 4; for (let i = 0; i < cols; i++) list.push(person(o.role || r, (i - (cols - 1) / 2) * 2.3, 0, { seed: seedFor(o.v || 0), act: name, face: Math.PI / 4 + (o.turn ?? .6), T0: L * i / (cols - (name === 'lift' || name === 'drop' ? 1 : 0)), ...a, ...o })); if (name === 'lamp') for (const p of list) { p.route = [{ lampId: p.id }]; p.face = Math.atan2(-.55, .62); sim.level.lamps.push({ id: p.id, x: p.x - .55, y: 3.75, z: p.z + .62 }); } sim.strip = name; },
  walk(roles, v = 1.4, o = {}) { mode = 'walk'; reset(); speed = v; roles.forEach((r, i) => list.push(person(r, (i - (roles.length - 1) / 2) * 2.4, 0, { state: 'walk', act: 'walk', v, face: Math.PI / 4 + (o.turn ?? 1.2), seed: seedFor(o.v || 0), ...o, x0: at((i - (roles.length - 1) / 2) * 2.4, 0) }))); },
  time() { const o = []; for (const r of NAMES) for (let v = 0; v < 4; v++) { const a = performance.now(), m = roleModel(r, v); o.push([r + v, +(performance.now() - a).toFixed(1), (m.geo.index ? m.geo.index.count : m.geo.attributes.position.count) / 3]); } return o; },
};
S = stage({ still: true, people: createPeople, frame(dt, t, St) {
  if (!ppl || St.sim) return; sim.signal.hold = t % 2.8 < 1.4; sim.t = t;
  for (const p of list) {
    if (mode === 'strip') { p.t = p.T0; if (p.warm === undefined) p.warm = 0; if (p.warm < 1.3) { p.warm += dt; if (p.act === 'drop') { if (p.warm < .5) { p.act = 'walk'; p.carry = p.load; } } } if (p.warm > .5 && sim.strip === 'drop') { p.act = 'drop'; p.t = Math.min(p.T0, (p.warm - .5) * 2.2); } if (p.act === 'drop') p.carry = p.t > .8 ? null : p.load; if (p.act === 'lift') p.carry = p.t > .8 ? p.load : null; if (p.live) p.t = (p.T0 + t) % 99; }
    else p.t += dt;
    if (mode === 'walk') { const run = (t * speed) % 3 - 1.5; p.gait += speed * dt; p.x = p.x0[0] + Math.sin(p.face) * run; p.z = p.x0[1] + Math.cos(p.face) * run; }
  }
  ppl.update(dt, t, sim); if (St.level) { const L = St.level.lamps; L.length = 3; L.push(...ppl.lamps); }
} });
sim = { people: list, cat: { x: 1.5, y: 0, z: 6, face: 0 }, signal: { hold: true }, level: { def: { lamp: 0xffa050 }, lamps: [] }, t: 0 };
ppl = createPeople(S.scene); S.people = ppl; S.api = api; S.sim2 = sim;
api.make = () => createPeople(S.scene);
api.game = (district, seed = 7, o = {}) => { reset(); ppl.update(0, 0, sim); S.go({ still: false, district, seed, ...o }); };
api.still = (zoom = 1) => S.go({ still: true, zoom });
api.cat(0, 0);
