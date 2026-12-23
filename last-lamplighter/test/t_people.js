// Residents: catalogue, acts and the real game. For --eval: S.api.still(zoom), S.api.cat(page, variant, per), .one(role), .act(name, {role}), .walk([roles], speed), .state(name, [roles]), .game(district, seed, {zoom, look, warm, restore}), .lost(i), .time()
import { stage } from './stage.js';
import { createPeople } from '../src/people.js';
import { ROLES, roleModel } from '../src/people_body.js';

const NAMES = Object.keys(ROLES), rt = Math.SQRT1_2;
let S, ppl, list = [], sim, mode = 'cat', speed = 0;
/** screen-aligned position: u right, w toward the viewer */
const at = (u, w) => [u * rt + w * rt, -u * rt + w * rt];
let n = 0;
const person = (role, u, w, o = {}) => { const [x, z] = at(u, w); return { id: ++n, role, x, y: 0, z, face: Math.PI / 4, act: 'look', t: 0, i: 0, v: 0, gait: n * .37, state: 'act', carry: null, load: null, lantern: false, show: 1, d: null, thing: null, seed: 100 + n * 37, route: [{ x, z, act: 'look' }], notice: 0, ...o }; };
const seedFor = (v) => { const h = m => { const s = Math.sin(m * 127.1 + 311.7) * 43758.5453; return s - Math.floor(s); }; for (let i = v * 131 + 7; ; i++) if (Math.floor(h(i % 9973) * 64) % 4 === v) return i; };
const ACT = { lift: ['docker', { load: 'crate' }], drop: ['docker', { load: 'sack' }], roll: ['docker', { load: 'barrel' }], look: ['sailor'], smoke: ['gent'], point: ['foreman'], shovel: ['worker'], sweep: ['sweeper'], rake: ['gardener'], play: ['child', { load: 'hoop' }], sell: ['newsboy'], pack: ['grocer'], wave: ['woman'], call: ['newsboy'], talk: ['oldman'], thank: ['gent', { state: 'thank' }], huddle: ['woman', { state: 'stranded', thing: 1, route: [] }] };
const LEN = { lift: 1.6, drop: 1.6, shovel: 2.3, sweep: 1.55, rake: 2.1, play: .75, pack: 5, smoke: 6, sell: 9, call: .9, wave: 1, thank: 1.7 };
function reset() { ppl.clear(); list.length = 0; sim.people = list; sim.phase = 'play'; sim.dawn = 0; sim.level.def.theme = 'none'; sim.man.x = 1.5; sim.man.z = 9; }
const api = {
  cat(page = 0, v = 0, per = 10, o = {}) { mode = 'cat'; reset(); const c = Math.min(per, 5), q = NAMES.slice(page * per, page * per + per); q.forEach((r, i) => list.push(person(r, (i % c - (c - 1) / 2) * 2.4, per <= 5 ? 0 : i < 5 ? -2.2 : 2.6, { seed: seedFor(v), face: Math.PI / 4 + (o.turn ?? .35), ...o }))); return q; },
  one(role, o = {}) { mode = 'cat'; reset(); for (let i = 0; i < 4; i++) list.push(person(role, (i - 1.5) * 2.2, 0, { seed: seedFor(i), face: Math.PI / 4 + i * .6 - .7, ...o })); },
  act(name, o = {}, cols = 6) { mode = 'strip'; reset(); const [r, a] = ACT[name], L = LEN[name] || 4; for (let i = 0; i < cols; i++) list.push(person(o.role || r, (i - (cols - 1) / 2) * 2.3, 0, { seed: seedFor(o.v || 0), act: name, face: Math.PI / 4 + (o.turn ?? .6), T0: L * i / (cols - (name === 'lift' || name === 'drop' || name === 'thank' ? 1 : 0)), ...a, ...o })); sim.strip = name; },
  walk(roles, v = 1.4, o = {}) { mode = 'walk'; reset(); speed = v; roles.forEach((r, i) => list.push(person(r, (i - (roles.length - 1) / 2) * 2.4, 0, { state: 'walk', act: 'walk', v, face: Math.PI / 4 + (o.turn ?? 1.2), seed: seedFor(o.v || 0), ...o, x0: at((i - (roles.length - 1) / 2) * 2.4, 0) }))); },
  /** stranded | wave | thank | after | greet | emerge | dawn: everybody plays the same moment, watch it over time */
  state(name, roles, o = {}) { mode = 'state'; reset(); sim.show = name; sim.st = 0; const lost = ['stranded', 'wave', 'thank', 'after'].includes(name); roles.forEach((r, i) => { const [x, z] = at((i - (roles.length - 1) / 2) * 2.5, 0); list.push(person(r, (i - (roles.length - 1) / 2) * 2.5, 0, { seed: seedFor(o.v || 0) + i * 77, face: Math.PI / 4 + (i % 3 - 1) * .7, ...(lost ? { state: 'stranded', act: 'huddle', thing: 1, route: [] } : name === 'emerge' ? { state: 'emerge', face: Math.PI / 4, d: { x: x - 1, z: z - 1 } } : {}), ...o })); }); },
  time() { const o = []; for (const r of NAMES) for (let v = 0; v < 4; v++) { const a = performance.now(), m = roleModel(r, v); o.push([r + v, +(performance.now() - a).toFixed(1), (m.geo.index ? m.geo.index.count : m.geo.attributes.position.count) / 3]); } return o; },
};
S = stage({ still: true, people: createPeople, frame(dt, t, St) {
  if (!ppl || St.sim) return; sim.t = t;
  for (const p of list) {
    if (mode === 'strip') { p.t = p.T0; p.warm = (p.warm || 0) + dt; if (sim.strip === 'drop') { if (p.warm < .5) { p.act = 'walk'; p.carry = p.load; } else { p.act = 'drop'; p.t = Math.min(p.T0, (p.warm - .5) * 2.2); p.carry = p.t > .8 ? null : p.load; } } if (p.act === 'lift') p.carry = p.t > .8 ? p.load : null; if (p.live) p.t = (p.T0 + t) % 99; }
    else p.t += dt;
    if (mode === 'walk') { const run = (t * speed) % 3 - 1.5; p.gait += speed * dt; p.x = p.x0[0] + Math.sin(p.face) * run; p.z = p.x0[1] + Math.cos(p.face) * run; }
    if (mode === 'state') {
      const s = sim.st, k = sim.show, go = () => { p.v = 1.5; p.gait += 1.5 * dt; p.x += Math.sin(p.face) * 1.5 * dt; p.z += Math.cos(p.face) * 1.5 * dt; p.state = 'walk'; p.act = 'walk'; };
      if (k === 'wave' || k === 'thank' || k === 'after') { sim.man.x = p.x; const m = Math.atan2(sim.man.x - p.x, sim.man.z - p.z); if (s > .8 && p.act === 'huddle') { p.act = 'wave'; p.t = 0; } if (k !== 'wave' && s > 1.8 && p.state === 'stranded') { p.state = 'thank'; p.act = 'thank'; p.t = 0; p.lantern = true; } if (p.state === 'thank') p.face = m; if (k === 'after' && s > 3.5) { p.face = Math.PI / 4 + 1.2; if (s < 4.5) go(); else { p.v = 0; } } }
      if (k === 'greet' && s > .6 && !p.hi) { p.hi = 1; p.notice = 7; } p.notice = Math.max(0, p.notice - dt);
      if (k === 'emerge' && s > .9) { p.face = Math.PI / 4 + .5; go(); } if (k === 'dawn' && s > .6) { sim.phase = 'dawn'; sim.dawn = Math.min(1, (s - .6) / 3); }
    }
  }
  sim.st += dt; ppl.update(dt, t, sim); if (St.level) { const L = St.level.lamps; L.length = 3; L.push(...ppl.lamps); }
} });
sim = { people: list, man: { x: 1.5, y: 0, z: 9, face: 0 }, phase: 'play', dawn: 0, level: { def: { theme: 'none' }, axis: 'N', lamps: [] }, t: 0, st: 0 };
ppl = createPeople(S.scene); S.api = api; S.sim2 = sim; S.ppl = ppl;
api.game = (district, seed = 7, o = {}) => { reset(); ppl.update(0, 0, sim); S.go({ still: false, district, seed, restore: 1, warm: 22, ...o }); };
api.lost = (district, seed = 7, i = 0, o = {}) => api.game(district, seed, { restore: 0, warm: 2, look: s => s.people.filter(p => p.state === 'stranded')[i], ...o });
api.still = (zoom = 1) => S.go({ still: true, zoom });
api.cat(0, 0);
