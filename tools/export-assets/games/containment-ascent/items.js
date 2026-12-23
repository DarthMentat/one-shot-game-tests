// What lies about and flies around: pickups, the access card, the spat acid, and the pieces that fly off beaten creatures.
// fx.js keeps all variants of a kind in one instanced mesh; here one instance is shown and the triangles of the others are cut out.
import { createFx } from '@game/fx'; import { THREE } from '../_util.js';
const TAU = Math.PI * 2, lin = h => new THREE.Color(h);
/** part 2 of the fx group: debris, part 3: items */
const single = (scene, part, variant, tint) => {
  const fx = createFx(scene, { flash() {} }), mesh = fx.group.children[part], g = mesh.geometry, v = g.attributes.aVar, keep = []; for (let i = 0; i < v.count; i++) if (v.getX(i) === variant) keep.push(i); g.setIndex(keep); g.attributes.iVar.setXY(0, variant, 0);
  mesh.count = 1; mesh.visible = true; mesh.setMatrixAt(0, new THREE.Matrix4()); if (tint) mesh.setColorAt(0, tint); const holder = new THREE.Group(); holder.rotation.order = 'YXZ'; holder.add(mesh); scene.add(holder); return { fx, holder };
};
/** bobs: how often it bobs (period 2.42 s) while it turns `turns` times; close to the game's own speeds, whose common period is over 30 s */
const pickup = (name, variant, { y, amp = .05, tilt = 0, size = 1, bobs, turns }) => ({ name: 'items/' + name, density: 700, setup({ scene }) {
  const { fx, holder: h } = single(scene, 3, variant), dur = bobs * TAU / 2.6, pose = t => { h.position.set(0, y + amp * Math.sin(t * 2.6), 0); h.rotation.set(tilt, t / dur * turns * TAU, 0); h.scale.setScalar(size); };
  return { rest: () => pose(0), nameOf: () => name, clips: [{ name: 'idle', dur, loop: true, warm: 0, step: (t, dt, abs) => pose(t) }], dispose: () => fx.dispose() };
} });
const acid = { name: 'items/acid_glob', density: 400, setup({ scene }) { const { fx, holder: h } = single(scene, 3, 4), r = .23; return { rest: () => h.scale.set(r, r, r * 1.3), nameOf: () => 'acid_glob', clips: [], dispose: () => fx.dispose() }; } };

// ---- pieces: shape, size and half thickness, and the colours of each family (as in fx.js, which does not export them)
const PIECE = { flesh: [0, .31, .32], bone: [1, .42, .1], hide: [2, .31, .14], limb: [3, .43, .16], ooze: [4, .31, .3], plate: [5, .34, .15], ribs: [6, .56, .2] };
const FAMILY = {
  subject: [1.22, 0x9c9588, { flesh: 0x6a3a34, bone: 0, hide: 0x84706a, limb: 0x4e2a28, ribs: 0 }], vermin: [.86, 0x9a8a74, { flesh: 0x5e3434, bone: 0, hide: 0x40292c, limb: 0x6e463e, plate: 0x40292c }], amorph: [1.1, 0x8a5a86, { ooze: 0x3a7a68, flesh: 0x74386a, hide: 0x4a8a70 }],
  warden: [1.55, 0x9c9588, { flesh: 0x784238, bone: 0, hide: 0x8a7060, limb: 0x56302a, plate: 0x4e565e, ribs: 0 }], matriarch: [1.5, 0xa89080, { flesh: 0x7c3a44, ooze: 0x74386a, bone: 0, limb: 0x5a2a34, plate: 0x3a7a68, ribs: 0 }], chimera: [1.5, 0x9c9588, { flesh: 0x6a3430, plate: 0x5a6268, bone: 0, hide: 0x7c4a3a, limb: 0x49525a, ribs: 0 }],
};
const debris = Object.entries(FAMILY).flatMap(([who, [k, bone, set]]) => Object.entries(set).map(([p, hex]) => ({ name: `items/debris/${who}_${p}`, density: 400, setup({ scene }) {
  const [variant, size, half] = PIECE[p], s = size * k, { fx, holder: h } = single(scene, 2, variant, lin(hex || bone)); return { rest: () => { h.scale.setScalar(s); h.position.y = half * s; }, nameOf: () => p, clips: [], dispose: () => fx.dispose() };
} })));
export const items = () => [
  pickup('credit', 0, { y: .3, bobs: 3, turns: 4 }), pickup('salvage', 1, { y: .32, tilt: .75, bobs: 3, turns: 2 }), pickup('med_injector', 2, { y: .46, tilt: .3, bobs: 3, turns: 2 }), pickup('access_card', 3, { y: 1, amp: .08, tilt: -.15, size: 1.12, bobs: 5, turns: 3 }), acid, ...debris,
];
