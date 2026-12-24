// A level as data: what the game's own generator made, plus where which exported model stands.
const r5 = v => Number.isFinite(v) ? +v.toFixed(5) : null;
/** plain JSON of a level. Objects that occur twice (a prop and its collision boxes, for example) are written once and pointed to with { "$ref": "#/level/props/3" }; functions, Maps and Sets are left out. omit: paths such as 'nav' or 'field.spots' */
export function plain(L, omit = [], root = '#/level') {
  const no = new Set(omit), out = {}, seen = new Map([[L, root]]), queue = [[L, out, '', root]];
  while (queue.length) {
    const [src, dst, path, ptr] = queue.shift();
    for (const k of Array.isArray(src) ? src.keys() : Object.keys(src)) {
      const v = src[k], p = Array.isArray(src) ? path : path ? path + '.' + k : k, q = ptr + '/' + String(k).replace(/~/g, '~0').replace(/\//g, '~1'); if (no.has(p) || typeof v === 'function' || v === undefined || v instanceof Map || v instanceof Set || v?.isObject3D || v?.isMaterial || v?.isTexture) { if (Array.isArray(src)) dst[k] = null; continue; }
      if (typeof v === 'number') dst[k] = r5(v); else if (v === null || typeof v !== 'object') dst[k] = v; else if (ArrayBuffer.isView(v)) dst[k] = Array.from(v, r5); else if (seen.has(v)) dst[k] = { $ref: seen.get(v) }; else { seen.set(v, q); dst[k] = Array.isArray(v) ? [] : {}; queue.push([v, dst[k], p, q]); }
    }
  }
  return out;
}
/** one thing on the map: which model stands where. o: { id, kind, layer, scale, rotation: [x, y, z], from: '#/level/props/3', ... } */
export const put = (model, x, y, z, turn = 0, o = {}) => ({ model, position: [x, y, z], rotation: [0, turn, 0], scale: [1, 1, 1], ...o });
/** def: entry of the catalogue's maps(); returns the file as an object */
export function mapFile(game, def, name, seed, k, empty = []) {
  const L = def.make(seed), list = def.placements(L).filter(Boolean).map(q => ({ ...q, file: q.model ? `models/${q.model}.glb` : null, position: q.position.map(v => r5(v * k)), rotation: q.rotation.map(r5), scale: q.scale.map(r5) })), lights = (def.lights?.(L) || []).map(q => ({ ...q, position: q.position.map(v => r5(v * k)), range: r5((q.range || 0) * k) }));
  const sc = a => a.map(v => r5(v * k)), cut = (name, f) => { const v = def[name]?.(L); return v ? { [name]: f(v) } : {}; };
  return {
    format: 'one-shot-map', version: 1, game: game.title, name: L.def?.name || def.name, levelIndex: def.level, seed, up: 'y', modelScale: k, metresPerUnit: game.metresPerUnit ?? null,
    notes: 'Files are relative to the folder of the game. static = geometry that exists only on this map, already in place. placements = models of the dump, to be set at position with rotation (radians, order XYZ) and scale. lights, placements, colliders (boxes nothing walks through), floors (walkable rectangles, y = height) and points use the units of the GLB files, level is the untouched data of the game in its own units (multiply lengths by modelScale). Colours in level are 0xRRGGBB as numbers. {"$ref"} points to another place in this file.',
    static: def.statics.filter(s => !empty.includes(s.name)).map(s => ({ name: s.name, file: `${name}/${s.name}.glb` })), placements: list, lights,
    ...cut('colliders', a => a.map(c => ({ ...c, min: sc(c.min), max: sc(c.max), ...(c.center ? { center: sc(c.center), half: sc(c.half) } : {}) }))), ...cut('floors', a => a.map(c => { const o = { ...c }; for (const q of ['x0', 'x1', 'z0', 'z1', 'y', 'yb']) if (q in o) o[q] = r5(o[q] * k); return o; })), ...cut('points', o => Object.fromEntries(Object.entries(o).map(([n, v]) => [n, v && sc(v)]))),
    ...(def.extra ? { extra: plain(def.extra(L, k), [], '#/extra') } : {}), level: plain(L, def.omit),
  };
}
