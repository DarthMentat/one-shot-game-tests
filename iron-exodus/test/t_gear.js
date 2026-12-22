// Viewer for src/gear.js. node test/shot.mjs test/t_gear.js shots/gear --w 1600 --h 900 --at 1,1.1,1.2 --eval "run([['lamps',1],['gateX',1.2],['level:0:1',1]])"
// A trailing ! brightens the ambient light for inspecting shapes. Every screenshot shows the next [view, seconds since the view was opened] of the list. Views: lamps power loot hazards gateX gateZ barricade level:<district>:<area | gate | bN | sN | key>[:seed]
import { THREE, GeoBuilder, patchMaterial, uniforms, LEVELS, PROPS, clamp } from '../src/shared.js'; import { createRender } from '../src/render.js'; import { generateLevel } from '../src/levelgen.js'; import { createGear } from '../src/gear.js';
const R = createRender(document.getElementById('c')), gear = createGear(), mats = { wall: patchMaterial(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .9 }), { cutaway: true }), low: patchMaterial(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .9 }), { cutaway: 1.25 }) };
const h = new GeoBuilder(); h.box(.8, .6, .7, { color: 0x8a8270, pos: [0, 1.15, 0] }); for (const s of [-1, 1]) h.box(.22, .9, .3, { color: 0x4a4f55, pos: [s * .3, .45, 0] }); h.box(.2, .2, 1, { color: 0x333a44, pos: [.55, 1, .3] });
const mech = new THREE.Mesh(h.build(), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .8 })); mech.castShadow = mech.receiveShadow = true; R.scene.add(mech);
const S = Math.SQRT1_2, at = (u, v) => ({ x: (u + v) * S, z: (v - u) * S }); // screen right / screen down -> world
let cur = null, T = 0, t0 = 0, view = '', aim = 0; const player = { x: 0, z: 0, hasKey: false }, sim = { player };

function fake(idx = 0) {
  const def = LEVELS[idx], L = { index: idx, seed: 3, def, props: [], lamps: [], hazards: [], doors: [], streets: [], key: null, walls: [], drive: [], mech: [0, 0, 0], floor: [[-22, -22, 22, 22]] }; let n = 1;
  L.prop = (kind, u, v, rot = 0, o = {}) => { const p = { id: n++, kind, ...at(u, v), rot, w: PROPS[kind].w, d: PROPS[kind].d, h: PROPS[kind].h, seed: n * 37 + 5, area: 0, open: 0, active: 0, ...o }; L.props.push(p); return p; };
  L.lamp = o => { const l = { id: n++, kind: 'fire', color: def.lamp, intensity: 15, range: 10, flicker: .15, seed: n * 7, shadow: true, area: 0, prop: null, y: 1.4, ...o }; L.lamps.push(l); return l; };
  L.on = (p, kind, o = {}) => { const a = p.aim ?? p.rot, f = kind === 'flood' ? .5 : kind === 'street' ? .8 : 0; return L.lamp({ kind, prop: p.id, x: p.x + Math.sin(a) * f, z: p.z + Math.cos(a) * f, y: { street: 2.75, flood: 2.15, fire: 1.45, transformer: 1.7, station: 1.9 }[kind], ...o }); };
  return L;
}
const COLD = L => ({ cold: true, color: L.def.cold, intensity: 8, range: 7, shadow: false });
const VIEWS = {
  lamps() {
    const L = fake(0); [[-9.5, -3, .3], [-6, -3, 2], [-2.2, -3, -1]].forEach(([u, v, a]) => L.on(L.prop('streetlight', u, v, 0, { aim: a }), 'street')); [[1.6, -3, .9], [4.6, -3, -.6], [7.6, -3, .2], [10, -3, 3.4]].forEach(([u, v, a]) => L.on(L.prop('floodlight', u, v, 0, { aim: a }), 'flood', { shadow: false }));
    [-9, -6.4, -3.8].forEach(u => L.on(L.prop('firebarrel', u, 5), 'fire', { color: 0xff7a2a, flicker: 1 })); L.lamp({ kind: 'post', ...at(3, 5), y: 1.7, area: 's0' }); L.streets.push({ id: 0, axis: 'z' }); L.lamp({ kind: 'post', ...at(7, 5), y: 1.7, area: 's1' }); L.streets.push({ id: 1, axis: 'x' }); L.mech = [0, 2, .4]; return L;
  },
  power() {
    const L = fake(1); [0, Math.PI / 2].forEach((r, i) => { L.on(L.prop('transformer', -8 + i * 4, -3, r), 'transformer', COLD(L)); L.prop('generator', 1 + i * 4, -3, r); L.prop('pipes', -7 + i * 5, 5, r); }); const g = L.prop('generator', 5, 5, 0, { variant: 1 }); L.lamp({ prop: g.id, x: g.x, z: g.z, y: 1.8, color: 0xff7a2a, flicker: 1 }); L.on(L.prop('streetlight', 9, -2, 0, { aim: -1 }), 'street'); L.mech = [1.6, 1.5, 2.6]; return L;
  },
  loot() {
    const L = fake(0), s = [0, 1, 2, 3].map(i => L.prop('supply', -9 + i * 3.4, -4, i & 1 ? Math.PI / 2 : 0)); L.drive.push(t => { s[0].open = 0; s[1].open = 0; s[2].open = clamp((t - .5) * 4, 0, 1); s[3].open = 1; });
    const a = L.prop('station', -6, 3.4, 0), b = L.prop('station', 3.5, 2.6, 0), c = L.prop('station', 9, 1.6, Math.PI / 2); for (const q of [a, b, c]) { q.use = [q.x + Math.sin(q.rot) * 1.5, q.z + Math.cos(q.rot) * 1.5]; L.on(q, 'station', COLD(L)); } L.drive.push((t, dt) => { b.active += (1 - b.active) * dt * 3; c.active = 1; });
    L.key = { ...at(4.6, -4.4), taken: false }; L.lamp({ ...at(-3, -7), y: 2.4, intensity: 10 }); L.at = b.use; L.mech = [0, 0, Math.PI]; return L;
  },
  hazards() {
    const L = fake(1), H = ['off', 'warn', 'on', 'dead'].map((ph, i) => { const p = L.prop('turret', -8 + i * 4.4, -3), k = { id: 900 + i, kind: 'turret', prop: p.id, x: p.x, z: p.z, y: 1.15, aim: i * .9 - .6, phase: ph, shots: 5, flash: 0, dead: false, area: 0 }; L.hazards.push(k); return k; });
    L.drive.push(t => { H[0].aim = Math.sin(t) * 1.2; H[1].flash = Math.max(0, 1 - (t % 1.4) * 5); H[2].shots = 5 - Math.floor(t * 7) % 6; H[3].dead = t > .5; H[3].phase = t > .5 ? 'off' : 'on'; });
    ['off', 'warn', 'on'].forEach((ph, i) => { const a = at(-9 + i * 3.4, 3), b = at(2 + i * 3.4, 3); L.walls.push([a.x - 1.3, a.z - 1, a.x + 1.3, a.z, 2.2], [b.x - 1, b.z - 1.3, b.x, b.z + 1.3, 2.2]); L.hazards.push({ id: 950 + i, kind: 'jet', x: a.x, z: a.z, nx: 0, nz: 1, phase: ph, area: 1 }, { id: 960 + i, kind: 'jet', x: b.x, z: b.z, nx: 1, nz: 0, phase: ph, area: 1 }); });
    L.lamp({ ...at(-4, 0), y: 2.6 }); L.lamp({ ...at(6, 0), y: 2.6 }); L.mech = [10, -3, -1]; return L;
  },
  gateX: () => gates('x'), gateZ: () => gates('z'),
  barricade() {
    const L = fake(0), f = [1, .6, .25, 0]; f.forEach((k, i) => [0, 1].forEach(j => { const p = at(-8.4 + i * 5.2 + j * 1.2, -3.4 + j * 6.6), d = { id: 20 + i * 2 + j, kind: 'barricade', axis: j ? 'z' : 'x', ...p, w: [3.2, 4.6, 3.8, 4.2][(i + j) % 4], h: 1.1, hp: k * 6, maxHp: 6, flash: 0, broken: !k, open: k ? 0 : 1 }; L.doors.push(d); if (i === 1 && j) L.drive.push(t => { d.flash = Math.max(0, 1 - (t % 1) * 4); }); })); L.lamp({ ...at(-5, 0), y: 2.6 }); L.lamp({ ...at(5, 0), y: 2.6 }); L.mech = [0, .3, 1]; return L;
  },
};
/** three gates: locked, opening over time, open */
function gates(ax) {
  const L = fake(ax === 'x' ? 0 : 2); [0, 1, 2].forEach(i => { const p = at(ax === 'x' ? -7 + i * 7.6 : 7.4 - i * 7.6, -.4), w = [4, 4.6, 3.6][i], d = { id: 5 + i, kind: 'gate', axis: ax, ...p, w, h: 2.6, open: 0, locked: i === 0, exit: true, checkpoint: true }; L.doors.push(d); L.drive.push(t => { d.open = i === 0 ? 0 : i === 2 ? 1 : clamp((t - .4) * .95, 0, 1); });
    const z = ax === 'x'; L.lamp({ kind: 'gate', x: z ? p.x - w / 2 + .5 : p.x + 1.5, z: z ? p.z + 1.5 : p.z - w / 2 + .5, y: 2.6, range: 9.5, area: 'exit' }); const W = w / 2, q = (a, b, c, e, hh) => L.walls.push(z ? [p.x + a, p.z + b, p.x + c, p.z + e, hh] : [p.x + b, p.z - c, p.x + e, p.z - a, hh]); q(-W - 1.6, -1.6, -W, 1.6, 3.2); q(W, -1.6, W + 1.6, 1.6, .7); }); L.mech = ax === 'x' ? [-2.5, 5, Math.PI] : [2.5, 5, -Math.PI / 2]; return L;
}
function city(spec) {
  const [, q, w = '1', seed = '7'] = spec.split(':'), L = generateLevel(+q, +seed), door = k => L.doors.find(d => d.kind === k); L.walls = []; L.drive = []; L.floor = L.walk.map(a => [a.x0, a.z0, a.x1, a.z1]);
  for (const l of L.lots) { const cw = (l.x1 - l.x0) / l.nx, cd = (l.z1 - l.z0) / l.nz; if (!l.low) for (let j = 0; j < l.nz; j++) for (let i = 0; i < l.nx; i++) L.walls.push([l.x0 + i * cw, l.z0 + j * cd, l.x0 + (i + 1) * cw, l.z0 + (j + 1) * cd, Math.max(.65, l.hs[i + j * l.nx])]); }
  const spot = w === 'gate' ? (d => ({ x: d.x + (d.axis === 'z' ? 2.6 : 0), z: d.z + (d.axis === 'x' ? 2.6 : 0) }))(L.doors.filter(d => d.kind === 'gate').pop()) : w === 'key' && L.key ? { x: L.key.x + 1, z: L.key.z + 1 } : w[0] === 'b' ? (d => d ? { x: d.x + (d.axis === 'z' ? 2 : 0), z: d.z + (d.axis === 'x' ? 2 : 0) } : L.areas[1])(L.doors.filter(d => d.kind === 'barricade')[+w.slice(1) || 0]) : w[0] === 's' ? (s => ({ x: (s.x0 + s.x1) / 2, z: (s.z0 + s.z1) / 2 }))(L.streets[+w.slice(1) || 0]) : L.areas[Math.min(+w, L.areas.length - 1)]; void door;
  L.at = [spot.cx ?? spot.x, spot.cz ?? spot.z]; L.mech = [0, 0, Math.PI * .75]; L.follow = true; for (const h of L.hazards) L.drive.push(t => { const c = (t + h.id) % 3; h.phase = c < 1 ? 'off' : c < 1.6 ? 'warn' : 'on'; }); return L;
}
function show(name) {
  if (cur) { cur.G.dispose(); cur.world.removeFromParent(); cur.world.traverse(o => o.geometry && o.geometry.dispose()); } const L = name.startsWith('level') ? city(name.replace('!', '')) : VIEWS[name.replace('!', '')](), D = L.def, world = new THREE.Group(); R.rig.setTheme(D); if (name.endsWith('!')) R.rig.hemi.intensity *= 5; R.scene.add(world);
  const add = (g, m) => { const o = new THREE.Mesh(g.build(), m); o.castShadow = o.receiveShadow = true; world.add(o); }, g = new GeoBuilder(); for (const [x0, z0, x1, z1] of L.floor) g.box(x1 - x0, .2, z1 - z0, { color: D.asphalt, pos: [(x0 + x1) / 2, -.1, (z0 + z1) / 2] }); for (const [x0, z0, x1, z1, hh] of L.walls) g.box(x1 - x0, hh, z1 - z0, { color: D.concrete, pos: [(x0 + x1) / 2, hh / 2, (z0 + z1) / 2] }); add(g, mats.wall);
  const MINE = 'streetlight floodlight firebarrel generator transformer pipes turret supply station'.split(' '), b = new GeoBuilder(); let n = 0; for (const p of L.props) if (!MINE.includes(p.kind)) { n++; const r = Math.abs(Math.sin(p.rot)) > .5; b.box(r ? p.d : p.w, p.h, r ? p.w : p.d, { color: D.accent2, pos: [p.x, p.h / 2, p.z] }); } if (n) add(b, mats.low);
  const a = performance.now(), G = gear.build(L), ms = performance.now() - a; R.scene.add(G.group); const m = L.at ? { x: L.at[0], z: L.at[1] } : at(L.mech[0], L.mech[1]); player.x = m.x; player.z = m.z; aim = L.mech[2]; cur = { L, G, world, ms, meshes: 0, tris: 0 }; G.group.traverse(o => { if (o.isMesh) { cur.meshes++; cur.tris += o.geometry.attributes.position.count / 3; } }); view = name; t0 = T;
}
/** visible draw calls of the gear group in the main view */
const fr = new THREE.Frustum(), pm = new THREE.Matrix4(), visible = () => { let n = 0; const c = R.camera; fr.setFromProjectionMatrix(pm.multiplyMatrices(c.projectionMatrix, c.matrixWorldInverse)); cur.G.group.traverseVisible(o => { if (o.isMesh && (!o.frustumCulled || fr.intersectsObject(o))) n++; }); return n; };
function frame(dt) {
  T += dt; const t = T - t0, { L, G } = cur; for (const f of L.drive) f(t, dt); mech.position.set(player.x, 0, player.z); mech.rotation.y = aim + (L.follow ? Math.sin(t) * .5 : 0); const a = mech.rotation.y; uniforms.uPlayer.value.set(player.x, 1, player.z); uniforms.uTime.value = T; R.focus.set(L.follow ? player.x : 0, .9, L.follow ? player.z : 0);
  R.rig.setMech(player.x + Math.sin(a) * .45, 1.45, player.z + Math.cos(a) * .45, a, 0, 0, 0, 0, 1, T); R.rig.update(dt, T, L.lamps, R.focus.x, R.focus.z); G.update(dt, T, sim); R.render(dt, T);
}
show('lamps'); (function loop() { requestAnimationFrame(loop); frame(1 / 60); })();
let step = 0; window.run = async list => { const [n, sec = 1] = list[step++ % list.length]; if (n !== view || T - t0 > sec) show(n); while (T - t0 < sec) await new Promise(requestAnimationFrame); return `${n} build ${cur.ms.toFixed(1)}ms meshes ${cur.meshes} visible ${visible()} tris ${cur.tris | 0} ch ${cur.G.channels}`; }; window.G = () => cur;
/** footprint check: how far each prop (all states driven for 3 s) reaches beyond its PROPS size: [x, z, y] */
window.extents = () => Object.fromEntries('streetlight floodlight firebarrel generator transformer pipes turret supply station'.split(' ').map(k => { const L = fake(0), p = L.prop(k, 0, 0, 0, { aim: 0, use: [0, 1.5] }); if (k === 'turret') L.hazards.push({ prop: p.id, kind: 'turret', aim: 0, phase: 'on', shots: 5, flash: 0 }); const G = gear.build(L), b = new THREE.Box3(), q = new THREE.Box3(); for (let i = 0; i < 180; i++) { p.active = p.open = Math.min(1, i / 20); G.update(1 / 60, i / 60, { player: { x: 0, z: 1.5 } }); if (i % 6 === 0) { G.group.updateMatrixWorld(true); G.group.traverse(o => { if (o.isMesh && o.visible && o.frustumCulled) { b.union(q.setFromObject(o, true)); } }); } } G.dispose(); return [k, [Math.max(b.max.x, -b.min.x) - p.w / 2, Math.max(b.max.z, -b.min.z) - p.d / 2, b.max.y - p.h].map(v => +v.toFixed(2))]; }));
/** all districts x 4 seeds: worst build time, worst visible draw calls at every area and door, runtime boss key, gate and barricade driven, geometry leak */
window.stress = async () => {
  const mem = R.renderer.info.memory, out = { build: 0, draws: 0, where: '', channels: 0, nan: 0 }; show('level:0:0:1'); frame(1 / 60); const g0 = mem.geometries;
  for (let i = 0; i < LEVELS.length; i++) for (let seed = 1; seed < 5; seed++) {
    show(`level:${i}:0:${seed}`); const { L, G } = cur; out.build = Math.max(out.build, cur.ms); out.channels = Math.max(out.channels, G.channels); if (!L.key) { frame(1 / 60); L.key = { x: 1, z: 1, y: 0, taken: false }; }
    for (const s of [...L.areas.map(a => ({ x: a.cx, z: a.cz })), ...L.doors]) { player.x = s.x; player.z = s.z; for (const d of L.doors) { d.open = Math.random(); if (d.hp !== undefined) d.hp *= .7; } frame(1 / 60); R.camera.updateMatrixWorld(); const n = visible(); if (n > out.draws) { out.draws = n; out.where = view + ' at ' + s.x.toFixed() + ',' + s.z.toFixed(); } }
    G.group.traverse(o => { if (o.isMesh && !Number.isFinite(o.matrixWorld.determinant())) out.nan++; });
    if (i === 3 && seed === 1) { player.x = player.z = 40; let a = 0, b = 0; const count = () => { let n = 0; G.group.traverseVisible(o => { if (o.isMesh) n++; }); return n; }; frame(1 / 60); a = count(); L.key.taken = true; for (let k = 0; k < 40; k++) frame(1 / 60); b = count(); out.keyVanishes = a > b; }
  }
  show('level:0:0:1'); frame(1 / 60); out.leak = mem.geometries - g0; out.build = +out.build.toFixed(1); return out;
};
