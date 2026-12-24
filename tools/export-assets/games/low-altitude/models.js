// Everything in the catalogue as files: the refined look (LOD0), the plain look where it is really another mesh (LOD1), and what is left after it was shot down.
import * as THREE from 'three'; import { CATALOG } from '@game/catalog'; import { model } from '@game/rig'; import { createModels } from '@game/models'; import { PAL } from '@game/terrain_pal'; import { itemMesh, debrisMesh, ITEM } from '@game/fx_gpu';
import { lookName, variantsOf, rockThemes, hasRock, twoMeshes, leavesWreck } from './looks.js'; import { REST, poser, applyPose, clipsOf, animOf } from './clips.js'; import { scatterModels } from './maps.js';

const swap = (s, a, b) => { if (!(a instanceof RegExp ? a.test(s) : s.includes(a))) throw new Error('the shader of the models changed: ' + String(a).slice(0, 60)); return s.replace(a, b); };
/** places stay in the model's own space; colour without lamps, reflections and rim light; lamps, engines and lit windows as glow */
const hook = () => ({
  vertex: s => swap(swap(s, 'transformed=w; wPos=w; }', 'transformed=(inverse(instanceMatrix)*vec4(w,1.)).xyz; wPos=w; }'), '#undef USE_INSTANCING', ''),
  fragment: s => {
    s = swap(s, 'outgoingLight+=diffuseColor.rgb*lampMap(wPos,wN); outgoingLight+=mix(vec3(.05),diffuseColor.rgb*1.15,metalnessFactor)*skyRefl(wN,roughnessFactor)*(1.-roughnessFactor*.62)*(1.+2.*pow(fz,4.))*(1.-gDmg*.8);', ''); s = s.replace(/outgoingLight\+=\(uSky\*\.55[^;]*;/, '');
    s = swap(s, 'outgoingLight=outgoingLight*.35+ec*(vMat.z*8.)*k;', 'diffuseColor.rgb*=.35; outgoingLight=outgoingLight*.35+ec*(vMat.z*8.)*k;'); return swap(s, /if\(vB\.y>\.02\)\{ vec3 g=[^}]*\}/, ''); // broken surfaces are flat already in the geometry
  },
});
const CALM = { uTime: .8, uNight: 1, uCutR: 0, uWet: 0, uWaterY: -99 }, still0 = new THREE.Vector4(.3, .3, .3, 0);
const density = (c, air) => { const s = Math.max(c.w, c.h, c.d); if (c.group === 'IND' || c.group === 'CITY' || c.group === 'TERM' || c.group === 'NATURE' || c.group === 'MIL') return s < 2 ? 256 : s < 7 ? 128 : 96; return s < 2.6 ? 512 : s < 5 ? 320 : s < 10 ? 200 : s < 40 ? 160 : 80; };

function look(kind, v, name, { theme = null, lod = 0, wreck = false, up = null, other = null }) {
  const c = CATALOG[kind], kindOf = { extras: { kind, variant: v, group: c.group, lod, ...(other ? { [lod ? 'lod0' : 'lod1']: other + '.glb' } : {}), ...(theme ? { battlefield: theme } : {}), ...(wreck ? { wreck: true } : {}), size: [c.w, c.h, c.d], hitPoints: c.hp || null, unitsPerSecond: c.speed || null, hulls: c.hulls, ...(c.comps ? { components: c.comps } : {}) }, manifest: { lod, ...(other ? { [lod ? 'lod0' : 'lod1']: other } : {}), ...(wreck ? { wreck: true } : {}) } };
  return { name, density: density(c) * (lod ? .5 : 1), ...kindOf, setup({ scene }) {
    const M = createModels(scene, { base: lod === 1 }), m = model(kind, v), S = M.setOf(kind, v), comps = c.comps && Object.fromEntries(Object.keys(c.comps).map(n => [n, { hp: 1, max: 1, dead: false }]));
    if (hasRock(kind, v) !== !!theme) throw new Error(`${name}: natural rock ${theme ? 'expected but not found' : 'without a battlefield'}`);
    const off = {}, limit = c.air ? c.mass ? .7 : .55 : 1; if (wreck) for (const p of m.parts) if (p.breakAt && p.breakAt <= limit) off[p.name] = true;
    const e = { ...REST, kind, variant: v, damage: wreck ? 1 : 0, wreck: wreck ? 1 : 0, off, comps, up: up || undefined }; if (kind === 'tanker' || kind === 'megahangar') delete e.open;
    const pose = poser(m, e), anim = animOf(m), { clips, rest } = wreck || !anim ? { clips: [], rest: pose.at() } : clipsOf(m, e, pose); let now = rest; if (anim) m.anim = () => applyPose(m, now);
    const show = o => { now = o; M.begin(0, 0, 0, 1e3, 1e3, null); if (!M.draw(e, 0)) throw new Error(name + ' was not drawn'); M.end(); }; show(rest); const batch = new Map(S.batches.map((b, i) => [b?.mesh, i]));
    const parent = m.parts.map(p => p.parent), child = new Set(parent), at = () => m.parts.map((p, i) => { const W = m.W, k = i * 12; let j = i, gone = false; for (; j >= 0; j = parent[j]) if (off[m.parts[j].name]) gone = true; if (m.pose[i].hide && parent[i] < 0 && child.has(i)) throw new Error(`${name}: ${p.name} is hidden, but parts hang on it`); if (gone || m.pose[i].hide || !W[k] && !W[k + 1] && !W[k + 2]) return null; return new THREE.Matrix4().set(...W.subarray(k, k + 12), 0, 0, 0, 1); });
    const owner = i => { for (; i >= 0; i = parent[i]) if (c.comps?.[m.parts[i].name]) return m.parts[i].name; return null; };
    return {
      rest: () => show(rest), clips: clips.map(q => ({ name: q.name, dur: q.dur, loop: q.loop, fps: q.fps, blend: 0, warm: 0, extras: q.extras, step: t => show(q.pose(t)) })), info: clips, wrap: hook, facets: wreck, nameOf: o => m.parts[batch.get(o)]?.name,
      uniforms: { ...CALM, uDust: still0, uPlayer: new THREE.Vector3(0, -500, 0), ...(theme ? { uRock: new THREE.Color(PAL[theme].rock) } : {}) },
      tree: { names: m.parts.map(p => p.name), parents: parent, at, of: o => batch.get(o), extras: m.parts.map((p, i) => { const q = { ...(p.breakAt ? { tornOffAt: p.breakAt } : {}), ...(owner(i) ? { component: owner(i) } : {}) }; return Object.keys(q).length ? q : null; }), points: wreck ? [] : Object.entries(m.mounts || {}).map(([n, q]) => ({ name: 'mount_' + n, parent: q.i, position: q.p.map((x, k) => x - m.parts[q.i].pivot[k]), direction: q.d })) },
      dispose() { m.anim = anim; for (const b of S.batches) if (b) { b.geo.dispose(); b.mesh.dispose(); } },
    };
  } };
}

/** one of the shapes that live together in a mesh for missiles, bombs, pickups or torn metal */
function single(name, make, v, k) {
  return { name, density: k, setup({ scene }) {
    const q = make(1), all = q.mesh.geometry, pick = all.attributes.aVE, ids = []; for (let i = 0; i < pick.count; i++) if (pick.getX(i) === v) ids.push(i); const g = new THREE.BufferGeometry(); for (const n of ['position', 'normal', 'color', 'aVE']) { const a = all.attributes[n], o = new Float32Array(ids.length * a.itemSize); ids.forEach((s, i) => { for (let j = 0; j < a.itemSize; j++) o[i * a.itemSize + j] = a.array[s * a.itemSize + j]; }); g.setAttribute(n, new THREE.BufferAttribute(o, a.itemSize)); }
    const m = new THREE.InstancedMesh(g, q.mesh.material, 1); g.setAttribute('iV', new THREE.InstancedBufferAttribute(new Float32Array([v, make === itemMesh ? .5 : 0]), 2)); m.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(make === itemMesh ? [1, 1, 1] : [.42, .42, .4]), 3); m.setMatrixAt(0, new THREE.Matrix4()); m.name = name.split('/')[1]; m.frustumCulled = false; scene.add(m);
    return { wrap: () => ({ fragment: make === itemMesh ? s => ownGlow(plainLight(s)) : plainLight }), uniforms: CALM, dispose() { g.dispose(); all.dispose(); } };
  } };
}
/** surfaces of patchLit() without the lamps and the sky they mirror */
export const plainLight = s => swap(swap(s, 'outgoingLight+=diffuseColor.rgb*lampMap(wPos,wN);', ''), 'outgoingLight+=mix(vec3(.04),diffuseColor.rgb,metalnessFactor)*skyRefl(wN,roughnessFactor)*(1.-roughnessFactor*.75);', '');
/** items glow in their own colour; the bake blanks diffuseColor while it looks for glow, so that term gets a copy */
const ownGlow = s => swap(swap(s, '#include <color_fragment>', '#include <color_fragment>\nvec3 ownColor=diffuseColor.rgb;'), 'outgoingLight+=diffuseColor.rgb*vEm.x', 'outgoingLight+=ownColor*vEm.x');
const DEBRIS = ['armour_plate', 'shard', 'girder', 'machine_block', 'pipe', 'wheel', 'concrete_lump', 'slab_with_bars', 'skin_panel'];

export function models() {
  const out = []; for (const kind in CATALOG) for (const v of variantsOf(kind)) for (const theme of rockThemes(kind, v) || [null]) {
    const n = lookName(kind, v, theme), two = twoMeshes(kind, v), both = (name, o = {}) => { const s = name.split('/')[1]; out.push(look(kind, v, name, { theme, ...o, other: two ? s + '_lod1' : null })); if (two) out.push(look(kind, v, name + '_lod1', { theme, lod: 1, ...o, other: s })); };
    both(n); if (kind === 'fighter') both(n + '_upgraded', { up: { cannon: 3, missile: 3, bomb: 3, hull: 3, engine: 3 } }); if (leavesWreck(CATALOG[kind])) both(n + '_wreck', { wreck: true });
  }
  for (const [n, v] of Object.entries(ITEM)) out.push(single('items/' + ({ player: 'missile_player', sam: 'missile_sam', swarm: 'missile_swarm', torpedo: 'torpedo', bomb: 'bomb', decoy: 'decoy' }[n] || 'pickup_' + n), itemMesh, v, 512)); DEBRIS.forEach((n, v) => out.push(single('debris/' + n, debrisMesh, v, 256)));
  out.push(...scatterModels()); return out;
}
