// Every kind of thing as a posed skeleton of parts: pure JS, shared by the renderer and the simulation (muzzle positions come from the same numbers that are drawn).
import { CATALOG } from './catalog.js';
import { ModelKit } from './kit.js';
import { MODELS } from './models/index.js';

const cache = new Map();
/** the compiled BASE model of a kind (kinds without a model yet get their collision boxes, so the game always runs). variant: some kinds have several looks */
export function model(kind, variant = 0) {
  const key = variant ? kind + '#' + variant : kind; let m = cache.get(key); if (m) return m;
  const c = CATALOG[kind], tall = !c.air && Math.max(c.w, c.h, c.d) > 2.2 && c.hp > 0; let seed = 7; for (const ch of key) seed = seed * 31 + ch.charCodeAt(0) >>> 0;
  const k = new ModelKit(seed, tall ? Math.max(.9, Math.max(c.w, c.h, c.d) / 7) : 0), f = MODELS[kind]; let r = null;
  if (f) r = f(k, variant); else { k.m(c.rock ? 'rock' : c.air || c.group === 'GROUND' ? 'foe' : 'concrete'); for (const h of c.hulls.length ? c.hulls : [[0, c.h / 2, 0, c.w / 2, c.h / 2, c.d / 2]]) k.box(h[3] * 2, h[4] * 2, h[5] * 2, { at: [h[0], h[1], h[2]], rot: [0, h[6] || 0, 0] }); }
  m = k.build(); m.kind = kind; m.key = key; m.variant = variant; m.cat = c; m.anim = r && r.anim; m.pose = m.parts.map(() => ({ rx: 0, ry: 0, rz: 0, x: 0, y: 0, z: 0, hide: false })); m.P = {}; m.parts.forEach((p, i) => { m.P[p.name] = m.pose[i]; }); m.W = new Float32Array(m.parts.length * 12); m.has = !!f; cache.set(key, m); return m;
}

/** 3x4 row-major world matrix of an entity: x, y, z, yaw (heading), pitch (nose up +), roll (right wing down +) */
export function entityMatrix(e, W, o = 0) {
  const x = -(e.pitch || 0), y = e.yaw || 0, z = e.roll || 0, a = Math.cos(x), b = Math.sin(x), c = Math.cos(y), d = Math.sin(y), f = Math.cos(z), g = Math.sin(z), s = e.scale || 1;
  W[o] = (c * f + d * b * g) * s; W[o + 1] = (d * b * f - c * g) * s; W[o + 2] = d * a * s; W[o + 3] = e.x; W[o + 4] = a * g * s; W[o + 5] = a * f * s; W[o + 6] = -b * s; W[o + 7] = e.y; W[o + 8] = (c * b * g - d * f) * s; W[o + 9] = (d * g + c * b * f) * s; W[o + 10] = c * a * s; W[o + 11] = e.z;
}
const E = new Float32Array(12), L = new Float32Array(12);
/** runs the animation of e and computes the world matrix of every part (into m.W; valid until the next call for the same model) */
export function solve(m, e, t) {
  for (const p of m.pose) { p.rx = p.ry = p.rz = p.x = p.y = p.z = 0; p.hide = false; } if (m.anim) m.anim(e, m.P, t);
  entityMatrix(e, E); const W = m.W;
  for (let i = 0; i < m.parts.length; i++) {
    const p = m.parts[i], q = m.pose[i], v = p.pivot, B = p.parent < 0 ? E : W, o = p.parent < 0 ? 0 : p.parent * 12, pv = p.parent < 0 ? null : m.parts[p.parent].pivot;
    const tx = v[0] - (pv ? pv[0] : 0) + q.x, ty = v[1] - (pv ? pv[1] : 0) + q.y, tz = v[2] - (pv ? pv[2] : 0) + q.z;
    if (q.rx || q.ry || q.rz) { const a = Math.cos(q.rx), b = Math.sin(q.rx), c = Math.cos(q.ry), d = Math.sin(q.ry), f = Math.cos(q.rz), g = Math.sin(q.rz); L[0] = c * f + d * b * g; L[1] = d * b * f - c * g; L[2] = d * a; L[4] = a * g; L[5] = a * f; L[6] = -b; L[8] = c * b * g - d * f; L[9] = d * g + c * b * f; L[10] = c * a; } else { L[0] = L[5] = L[10] = 1; L[1] = L[2] = L[4] = L[6] = L[8] = L[9] = 0; }
    for (let r = 0; r < 3; r++) { const j = o + r * 4, a = B[j], b = B[j + 1], c = B[j + 2], k = i * 12 + r * 4; W[k] = a * L[0] + b * L[4] + c * L[8]; W[k + 1] = a * L[1] + b * L[5] + c * L[9]; W[k + 2] = a * L[2] + b * L[6] + c * L[10]; W[k + 3] = a * tx + b * ty + c * tz + B[j + 3]; }
    if (q.hide && p.parent >= 0) { for (let k = 0; k < 12; k++) if ((k & 3) !== 3) W[i * 12 + k] = 0; }
  }
  return m;
}
/** world position + direction of a mount of entity e: out {x,y,z,dx,dy,dz}. Unknown names give the middle of the model */
export function mountOf(e, name, t, out = {}) { const m = solve(model(e.kind, e.variant || 0), e, t); return mountIn(m, name, e, out); }
/** the same without solving again (right after solve() for this entity) */
export function mountIn(m, name, e, out = {}) {
  const q = m.mounts[name]; if (!q) { out.x = e.x; out.y = e.y + (m.cat.air ? 0 : m.cat.h / 2); out.z = e.z; out.dx = Math.sin(e.yaw || 0); out.dy = 0; out.dz = Math.cos(e.yaw || 0); return out; }
  const W = m.W, o = q.i * 12, v = m.parts[q.i].pivot, a = q.p[0] - v[0], b = q.p[1] - v[1], c = q.p[2] - v[2], d = q.d;
  out.x = W[o] * a + W[o + 1] * b + W[o + 2] * c + W[o + 3]; out.y = W[o + 4] * a + W[o + 5] * b + W[o + 6] * c + W[o + 7]; out.z = W[o + 8] * a + W[o + 9] * b + W[o + 10] * c + W[o + 11]; out.dx = W[o] * d[0] + W[o + 1] * d[1] + W[o + 2] * d[2]; out.dy = W[o + 4] * d[0] + W[o + 5] * d[1] + W[o + 6] * d[2]; out.dz = W[o + 8] * d[0] + W[o + 9] * d[1] + W[o + 10] * d[2]; return out;
}
/** local point (model space) -> world, for hulls and components */
export function toWorld(e, x, y, z, out) { entityMatrix(e, E); out.x = E[0] * x + E[1] * y + E[2] * z + E[3]; out.y = E[4] * x + E[5] * y + E[6] * z + E[7]; out.z = E[8] * x + E[9] * y + E[10] * z + E[11]; return out; }
