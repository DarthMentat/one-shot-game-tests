// Power lines sagging from pylon to pylon. They fall when a pylon falls and are only ever decoration: nothing collides with them.
import { THREE } from './shared.js';
import { model, mountOf } from './rig.js';
const N = 7, mat = new THREE.MeshStandardMaterial({ color: 0x14161a, roughness: .8 });
export function createWires(scene) {
  let spans = [], mesh = null; const up = new THREE.Vector3(0, 1, 0), a = new THREE.Vector3(), b = new THREE.Vector3(), M = new THREE.Matrix4(), Q = new THREE.Quaternion(), S = new THREE.Vector3(), D = new THREE.Vector3();
  const geo = new THREE.CylinderGeometry(.028, .028, 1, 4, 1, true); geo.translate(0, .5, 0); geo.rotateX(Math.PI / 2);
  function clear() { if (mesh) { scene.remove(mesh); mesh.dispose(); mesh = null; } spans = []; }
  function build(L) {
    clear(); for (const line of L.wires || []) for (let i = 1; i < line.length; i++) { const p = line[i - 1], q = line[i]; if (Math.hypot(p.x - q.x, p.z - q.z) > 60) continue; const names = Object.keys(model(p.kind, p.variant || 0).mounts).filter(n => /^wire/.test(n)); for (const n of names.length ? names : [null]) { let A, B; if (n) { const o = mountOf(p, n, 0), u = names.map(k => mountOf(q, k, 0)).sort((s, t) => Math.hypot(s.x - o.x, s.y - o.y, s.z - o.z) - Math.hypot(t.x - o.x, t.y - o.y, t.z - o.z))[0]; const same = Math.cos(p.yaw - q.yaw) > 0 ? mountOf(q, n, 0) : u; A = [o.x, o.y, o.z]; B = [same.x, same.y, same.z]; } else { A = [p.x, p.y + p.cat.h * .9, p.z]; B = [q.x, q.y + q.cat.h * .9, q.z]; } spans.push({ p, q, A, B, t: 0, on: true }); } }
    if (!spans.length) return; mesh = new THREE.InstancedMesh(geo, mat, spans.length * N); mesh.castShadow = true; mesh.frustumCulled = false; scene.add(mesh); spans.forEach((s, i) => pose(s, i));
  }
  function pose(s, i) {
    const [x0, y0, z0] = s.A, [x1, y1, z1] = s.B, l = Math.hypot(x1 - x0, z1 - z0), k = s.t, sag = l * .045 * (1 - k) + 0, pd = !s.p.alive, qd = !s.q.alive, at = (f, o) => { let y = y0 + (y1 - y0) * f - 4 * sag * f * (1 - f); if (k > 0) y -= k * k * 7 * (pd && qd ? 1 : pd ? 1 - f : f); return o.set(x0 + (x1 - x0) * f, y, z0 + (z1 - z0) * f); };
    for (let j = 0; j < N; j++) { at(j / N, a); at((j + 1) / N, b); D.subVectors(b, a); const len = D.length(); Q.setFromUnitVectors(S.set(0, 0, 1), D.divideScalar(len || 1)); if (k >= 1) len > 0 && S.set(0, 0, 0); else S.set(1, 1, len); M.compose(a, Q, S); mesh.setMatrixAt(i * N + j, M); } mesh.instanceMatrix.needsUpdate = true;
  }
  return { build, clear, update(dt) { for (let i = 0; i < spans.length; i++) { const s = spans[i]; if (s.t >= 1 || s.p.alive && s.q.alive) continue; s.t = Math.min(1, s.t + dt * .9); pose(s, i); } } };
}
