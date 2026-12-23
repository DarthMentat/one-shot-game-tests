// Shared by the catalogues of the games.
import * as THREE from 'three';
export { THREE };
export const I = new THREE.Matrix4(), at = (x, y, z, face = 0) => new THREE.Matrix4().makeRotationY(face).setPosition(x, y, z);
/** a static module: build() -> { group, update?(dt, t, sim), dispose? } as a model; clips step the module after set(t) */
export function still(name, build, { clips = [], warm = 1, set = null, sim = null, more = {}, ...def } = {}) {
  return { name, ...def, setup({ scene }) { const b = build(scene); if (b.group) scene.add(b.group); const run = (t, dt, abs, f) => { f?.(t, b); b.update?.(dt, abs, sim); }; return { rest() { for (let i = 0; i < warm * 60; i++) run(0, 1 / 60, i / 60, set); if (!warm) run(0, 0, 0, set); }, clips: clips.map(c => ({ ...c, start: () => c.start?.(b), step: (t, dt, abs) => run(t, dt, abs, c.set) })), dispose() { b.dispose?.(); }, ...(typeof more === 'function' ? more(b) : more) }; } };
}
