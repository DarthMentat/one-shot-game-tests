// The building, taken apart: floors, walls, passages, stairwells, doors, traps, and what lies on floors and hangs on walls, for each of the ten levels.
// The game merges a room into one mesh, so every piece is built in a fake level: one huge room with the piece in the middle, everything outside `box` cut away.
import { createEnv } from '@game/env'; import { LEVELS, RNG } from '@game/shared'; import { THREE, still, at } from '../_util.js';
const S = 30, C = 0, FAR = -300; export const slug = d => (d.label + '_' + d.name).toLowerCase().replace(/[^a-z0-9]+/g, '_');
/** cut the merged meshes of a room down to a box [x0, y0, z0, x1, y1, z1]; moving parts are groups of their own and stay */
const prune = (group, b, floor, clean) => { for (const room of group.children) room.children.forEach((m, i) => {
  if (!m.isMesh) return; if ((i === 0) !== !!floor || clean && m.material.transparent) { m.visible = false; return; }
  const p = m.geometry.attributes.position, ix = m.geometry.index, out = []; for (let k = 0; k < ix.count; k += 3) { const t = [ix.getX(k), ix.getX(k + 1), ix.getX(k + 2)], mid = f => (p[f](t[0]) + p[f](t[1]) + p[f](t[2])) / 3, x = mid('getX'), y = mid('getY'), z = mid('getZ'); if (x > b[0] && y > b[1] && z > b[2] && x < b[3] && y < b[4] && z < b[5]) out.push(...t); }
  if (out.length) m.geometry.setIndex(out); else m.visible = false;
}); };
/** the game paints faces that no lamp reaches up to 6.5 times brighter than their texture; that is light, so it is capped */
export const EVEN = { fragment: f => f.replace('#include <color_fragment>', '#include <color_fragment>\n#if defined(USE_COLOR)||defined(USE_COLOR_ALPHA)\n{ float v_=max(vColor.r,max(vColor.g,vColor.b)); diffuseColor.rgb*=min(1.,1.5/max(v_,.001)); }\n#endif') };
/** add: what the fake level contains besides its room */
const piece = (index, name, add, box, o = {}) => {
  const def = LEVELS[index]; let L;
  const build = () => {
    const room = { id: 0, kind: 'mid', x0: -S, z0: -S, x1: S, z1: S, y: 0, cx: C, cz: C, seed: o.seed || (index === 6 ? 1083 : 77 + index), holes: { N: [], S: [], W: [], E: [] } };
    L = { def: o.bare ? { ...def, nature: 0 } : def, index, rooms: [room], corridors: [], stairwell: { axis: 'x', x0: FAR, x1: FAR + 6, z0: FAR, z1: FAR + 2.8, ya: 3, yb: 0, door: -1 }, doors: [], walls: [], decor: [], hazards: [], lamps: [], ...add(def) };
    const e = labelled(() => o.label, () => createEnv().build(L)); prune(e.group, box, o.floor, o.clean); return e;
  };
  return still(`${o.dir || 'architecture'}/${o.common ? 'all_levels' : slug(def)}/${name}`, build, { density: o.density || 90, warm: .1, clips: o.clips?.(() => L) || [], set: o.set && (() => o.set(L)), more: { origin: o.origin || (() => at(C, 0, C)), nameOf: o.nameOf, additive: o.additive, skip: o.skip, wrap: o.wrap || (() => EVEN) } });
};
const around = (r, h = 4) => [C - r, -2, C - r, C + r, h, C + r], T = .4;

// ---- structure
const wall = (i, name, kind, len, seed) => piece(i, name, () => ({ walls: [kind === 'back' ? { x0: C - len / 2, x1: C + len / 2, z0: -S - T, z1: -S, y: 0, h: 3.2, kind, style: 'room', side: 'N', room: 0 } : { x0: C - len / 2, x1: C + len / 2, z0: S, z1: S + T, y: 0, h: .5, kind, style: 'room', side: 'S', room: 0 }] }), kind === 'back' ? [C - len, -3, -S - 2, C + len, 5, .8 - S] : [C - len, -3, S - .5, C + len, 5, S + 2], { bare: true, clean: true, seed, origin: () => at(C, 0, kind === 'back' ? -S : S) });
const corridor = (i, name, axis, rise) => { const L = 4.8, w = 2.9, z = axis === 'z', a = C - L, b = C, c0 = C, c1 = C + w, W = (u0, v0, u1, v1, h, kind, side) => ({ ...(z ? { x0: u0, x1: u1, z0: v0, z1: v1 } : { z0: u0, z1: u1, x0: v0, x1: v1 }), y: 0, h, kind, style: 'corridor', side, room: 'c1' });
  return piece(i, name, () => ({ corridors: [{ id: 1, axis, a: 0, b: 0, ...(z ? { x0: c0, x1: c1, z0: a, z1: b } : { z0: c0, z1: c1, x0: a, x1: b }), ya: rise, yb: 0, seed: 640 + i, door: -1 }], walls: [W(c0 - T, a + T, c0, b - T, 2.7 + rise, 'back', z ? 'W' : 'N'), W(c1, a + T, c1 + T, b - T, .3 + rise, 'front', z ? 'E' : 'S')] }), [C - 8, -4, C - 8, C + 8, 6, C + 8], { bare: true, clean: true, origin: () => z ? at(C + w / 2, 0, C) : at(C, 0, C + w / 2) }); };
const stairwell = (i, name, axis) => { const L = 6, w = 2.8, z = axis === 'z', a = C - L, b = C, c0 = C, c1 = C + w, W = (u0, v0, u1, v1, h, kind, side) => ({ ...(z ? { x0: u0, x1: u1, z0: v0, z1: v1 } : { z0: u0, z1: u1, x0: v0, x1: v1 }), y: 0, h, kind, style: 'corridor', side, room: 'stairwell' });
  return piece(i, name, () => ({ stairwell: { axis, ...(z ? { x0: c0, x1: c1, z0: a, z1: b } : { z0: c0, z1: c1, x0: a, x1: b }), ya: 3, yb: 0, door: -1 }, walls: [W(c0 - T, a, c0, b - T, 5.4, 'back', z ? 'W' : 'N'), W(c1, a, c1 + T, b - T, 3.3, 'front', z ? 'E' : 'S'), W(c0 - T, a - T, c1 + T, a, 5.4, 'back', z ? 'N' : 'W')] }), [C - 9, -4, C - 9, C + 9, 9, C + 9], { bare: true, clean: true, origin: () => z ? at(C + w / 2, 0, C) : at(C, 0, C + w / 2) }); };
/** the writing over a room door is the builder's random pick: `see` hears each pick and may replace it */
export const DOORS = ['07', '12', 'A4', 'C3', 'LAB'], labelled = (see, build) => { const P = RNG.prototype, own = P.pick; P.pick = function (a) { const v = own.call(this, a); return a.length === DOORS.length && DOORS.every((l, i) => a[i] === l) ? see(v) ?? v : v; }; try { return build(); } finally { P.pick = own; } };
const door = (i, name, kind, o = {}) => { const st = kind === 'stair', rate = st ? 1.5 : 3.2, dur = st ? 1 : .6, D = L => L.doors[0], clamp = x => Math.max(0, Math.min(1, x)), run = (get, f, locked) => t => { const d = D(get()); d.open = f(clamp(t * rate)); d.locked = st && locked; }, leaf = new Map();
  return piece(i, name, () => ({ [st ? 'stairwell' : 'corridors']: st ? { axis: 'z', x0: FAR, x1: FAR + 2.8, z0: FAR, z1: FAR + 6, ya: 3, yb: 0, door: 7 } : [{ id: 1, axis: 'z', x0: FAR, x1: FAR + 2.9, z0: FAR, z1: FAR + 5, ya: .9, yb: 0, seed: 5, door: 7 }], doors: [{ id: 7, kind, axis: 'x', x: C, z: C, y: 0, w: st ? 2.8 : 2.9, h: st ? 2.6 : 2.5, open: o.open || 0, locked: !!o.locked, broken: !!o.broken }] }), around(3, 5), { bare: true, density: 120, label: o.label, set: L => { D(L).open = o.open || 0; D(L).locked = !!o.locked; },
    nameOf: m => m.parent.children.length === 2 && m.parent.children.every(q => q.isMesh && !q.name) && m.parent.parent?.name.startsWith('room') ? (leaf.has(m) || leaf.set(m, ['leaf_left', 'leaf_right'][m.parent.children.indexOf(m)]), leaf.get(m)) : 'frame', clips: get => o.clips ? [{ name: 'open', dur, warm: .1, set: run(get, x => x, false) }, { name: 'close', dur, warm: .1, set: run(get, x => 1 - x, false) }] : [] }); };

// ---- traps
const PHASE = { off: 'plate_dead', warn: 'plate_warning', on: 'plate_live' };
/** light that is added, as a layer with alpha */
const OVER = { glow: 'all', fragment: f => f.replace('gl_FragColor=vec4(c,1.)', 'float a_=clamp(max(c.r,max(c.g,c.b)),0.,1.); gl_FragColor=vec4(c/max(a_,.002),a_)') };
const plate = (i, phase) => piece(i, 'electrified_' + PHASE[phase], () => ({ hazards: [{ id: 5, kind: 'plate', x0: C - 1.2, x1: C + 1.2, z0: C - 1.1, z1: C + 1.1, y: 0, phase, t: 0, room: 0 }] }), around(2.2), { dir: 'hazards', density: 160, additive: phase !== 'off', wrap: m => m.blending === THREE.AdditiveBlending ? OVER : EVEN, nameOf: m => m.material.blending === THREE.AdditiveBlending ? 'arcs' : 'plate' });
const SPIN = 22, LEN = 1.3 * Math.PI * 2 * 9 / SPIN, PERIOD = 2 * LEN / 2.6; // nine turns of the blade while it goes there and back
const saw = i => piece(i, 'saw_track', () => ({ hazards: [{ id: 6, kind: 'saw', ax: C, az: C, bx: C + LEN, bz: C, x: C, z: C, y: 0, r: .55, spin: 0, room: 0 }] }), [C - 2, -1, C - 2, C + LEN + 2, 3, C + 2], { dir: 'hazards', density: 160, nameOf: m => m.parent.children.length === 2 && !m.parent.name ? ['blade', 'carriage'][m.parent.children.indexOf(m)] : 'track',
  clips: get => [{ name: 'run', dur: PERIOD, loop: true, warm: 0, set: t => { const h = get().hazards[0], u = ((t % PERIOD) + PERIOD) % PERIOD / PERIOD, k = u < .5 ? u * 2 : 2 - u * 2; h.x = C + LEN * k * k * (3 - 2 * k); h.spin = t * SPIN; } }] });

/** the blade alone, for maps: the tracks there have the length the level gives them */
const blade = i => piece(i, 'saw_blade', () => ({ hazards: [{ id: 6, kind: 'saw', ax: C, az: C, bx: C + 3, bz: C, x: C, z: C, y: 0, r: .55, spin: 0, room: 0 }] }), around(5), { dir: 'hazards', density: 160, skip: m => !!m.parent.name, nameOf: m => ['blade', 'carriage'][m.parent.children.indexOf(m)], clips: get => [{ name: 'spin', dur: Math.PI * 8 / SPIN, loop: true, warm: 0, set: t => { get().hazards[0].spin = t * SPIN; } }] });

// ---- on the floor and on the walls; the seeds pick the pictures
const decor = (i, name, kind, seed, o = {}) => piece(i, name, () => ({ decor: [{ id: 3, kind, x: C, z: C, y: 0, rot: o.rot ?? .4, s: o.s || 1, seed, room: 0, wall: false }] }), around(3), { dir: 'decor', density: 150, common: o.common });
const onWall = (i, name, kind, y, w, seed, lamp) => piece(i, name, d => ({ decor: [{ id: 3, kind, x: C, z: -S, y, nx: 0, nz: 1, w, rot: 0, seed, room: 0, wall: true }], lamps: lamp ? [{ id: 4, kind: lamp, x: C, y, z: .9 - S, room: 0, prop: null, color: lamp === 'daylight' && i === 9 ? 0xffd9b0 : d.cold, level: 1 }] : [] }), [C - 2, -1, -S - 1, C + 2, 5, 1 - S], { dir: 'decor', density: 170, origin: () => at(C, 0, -S) });
export const architecture = () => LEVELS.flatMap((_, i) => [
  piece(i, 'floor', () => ({}), [-5.59, -1, -5.59, 5.59, 1, 5.59], { bare: true, floor: true, density: 100 }),
  wall(i, 'wall_back_1', 'back', 6, 31 + i), wall(i, 'wall_back_2', 'back', 6, 95 + i), wall(i, 'wall_back_short', 'back', 3, 12 + i), wall(i, 'wall_front', 'front', 6, 31 + i),
  corridor(i, 'steps_left', 'z', .9), corridor(i, 'steps_right', 'x', .9), corridor(i, 'steps_left_low', 'z', .54), stairwell(i, 'stairwell_left', 'z'), stairwell(i, 'stairwell_right', 'x'),
  ...DOORS.flatMap(label => [door(i, 'door_' + label.toLowerCase(), 'room', { label, clips: true }), door(i, 'door_broken_' + label.toLowerCase(), 'room', { label, broken: true, open: 1 })]), door(i, 'exit_door_locked', 'stair', { locked: true }), door(i, 'exit_door', 'stair', { clips: true }),
  plate(i, 'off'), plate(i, 'warn'), plate(i, 'on'), ...i ? [saw(i), blade(i)] : [],
  ...[1, 2].map(v => decor(i, 'growth_' + v, 'growth', 500 * v + i, { s: .6 + v * .25 })), decor(i, 'puddle', 'puddle', 60 + i), ...i ? [] : [7, 1, 2].map((q, v) => decor(i, 'crack_' + (v + 1), 'crack', q, { s: .9, common: true })), decor(i, 'crack_hole', 'crack', 7, { s: 1.2 }), decor(i, 'cables_coiled', 'cables', 1), decor(i, 'cables_loose', 'cables', 6), decor(i, 'hazmat_suit', 'suit', 9 + i), ...[1, 2].map(v => decor(i, 'debris_' + v, 'debris', 320 * v + i, { s: .5 + v * .3 })), decor(i, 'stain_1', 'stain', 7), decor(i, 'stain_2', 'stain', 1),
  ...i ? [] : [['trefoil', 7], ['arrow', 12]].map(([n, q]) => decor(i, 'marking_' + n, 'marking', q, { rot: 0, common: true })), decor(i, 'marking_level', 'marking', 1, { rot: 0 }), ...i > 2 ? [1, 2].map(v => decor(i, 'weeds_' + v, 'leaves', 77 * v + i, { s: .6 + v * .25 })) : [],
  ...[1, 2, 11, 5].map((q, v) => onWall(i, 'sign_' + (v + 1), 'sign', 1.75, 1.2, q)), onWall(i, 'pipes', 'pipes', 0, .9, 5 + i), onWall(i, 'vent', 'vent', .7, 1.4, 6, 'vent'), onWall(i, 'hazard_rail', 'hazardstripe', 0, 2, 7), ...i > 7 ? [onWall(i, 'window_1', 'window', 1.55, 2.2, 7, 'daylight'), onWall(i, 'window_2', 'window', 1.55, 2.2, 1, 'daylight'), onWall(i, 'vines', 'vines', 0, 1.6, 9 + i)] : [],
]);
