// Lamps and what feeds them: street lamps of seven kinds, hanging lanterns, pipes, line shafts and cables that visibly come alive, bridges, and the things to pick up.
//   createGear() -> { build(level) } -> { group, update(dt, t, sim), dispose() }
// Fixed parts are merged per stretch of the district; everything that turns, swings, falls or is picked up is one instance in a single batch; flames of open fires, halos, sparks and glints are sprites in one draw call.
import { THREE, clamp, TAU } from './shared.js';
import { N_CH, N_PI, st, take, built, litMaterial, nearShadow, nearDepth, spriteMaterial } from './gear_kit.js';
import { setPalette, fixture, swivelFoot, swivelHead, swivelYoke, roomLantern, item } from './gear_models.js';
import { layout, leg, corner, riser, gauge, GAUGE, NETS } from './gear_pipes.js';
import { frame, fixed, mover, PARTS } from './gear_decks.js';

const PI = Math.PI, SPR = 200, FAR = 31, Y1 = new THREE.Vector3(0, 1, 0);

/** is there a building at x,z that is higher than h */
const tall = (L, x, z, h) => L.lots.some(o => { if (x < o.x0 || x > o.x1 || z < o.z0 || z > o.z1) return false; const k = Math.min(o.nx - 1, (x - o.x0) / (o.x1 - o.x0) * o.nx | 0) + Math.min(o.nz - 1, (z - o.z0) / (o.z1 - o.z0) * o.nz | 0) * o.nx; return (o.y || 0) + Math.min((o.hs?.[k] ?? 1) * 3.3, o.hm?.[k] ?? 99) > h; });
export function createGear() {
  const uFl = { value: Array.from({ length: N_CH }, () => new THREE.Vector4()) }, uPi = { value: Array.from({ length: N_PI }, () => new THREE.Vector4()) }, mat = litMaterial({ uFl, uPi }, 1.8), dist = nearShadow(1.35), deep = nearDepth(1.35), smat = spriteMaterial();
  const m4 = new THREE.Matrix4(), q0 = new THREE.Quaternion(), q1 = new THREE.Quaternion(), e0 = new THREE.Euler(0, 0, 0, 'YXZ'), v0 = new THREE.Vector3(), v1 = new THREE.Vector3();
  const A = { p: new Float32Array(SPR * 4), c: new Float32Array(SPR * 4), k: new Float32Array(SPR) };

  function build(L) {
    setPalette(L.def); const group = new THREE.Group(), dead = [], alongX = L.axis === 'W'; group.name = 'gear'; Object.assign(st, { em: 0, kind: 0, rust: .3, ground: 0, head: 0, pipe: null, joint: 0, own: 0 });
    // ---- one batch for all moving and small things
    const keys = new Map(), list = []; let batch = null;
    const add = (key, make) => { if (!keys.has(key)) keys.set(key, { make: make || (() => { const [k, a, b] = key.split(':'); if (PARTS[k]) { st.rust = .3; st.ground = -9; PARTS[k](+a, +b); st.ground = 0; } else item(k); }), geo: null, id: -1 }); const o = { key, id: -1, vis: true }; list.push(o); return o; };
    const show = (o, on) => { if (o.vis !== on) { o.vis = on; batch.setVisibleAt(o.id, on); } }, put = (o, x, y, z, ry = 0, rx = 0, rz = 0, s = 1, twist = 0) => { q0.setFromEuler(e0.set(rx, ry, rz)); if (twist) q0.multiply(q1.setFromAxisAngle(Y1, Math.PI / 2)); batch.setMatrixAt(o.id, m4.compose(v0.set(x, y, z), q0, v1.setScalar(s))); }, B = { add, put, show };
    // ---- fixed parts are jobs of the stretch they lie in
    const jobs = new Map(), job = (x, z, fn) => { const c = Math.floor((alongX ? x : z) / 17); (jobs.get(c) || jobs.set(c, []).get(c)).push(fn); };

    // ---- lamps
    const own = (ch, fn) => () => { st.own = ch; fn(); st.own = 0; };
    const lit = []; for (const v of uFl.value) v.set(0, 0, 0, 0);
    for (const l of L.lamps) {
      const street = ['gas', 'oil', 'industrial', 'garden', 'arc', 'fire'].includes(l.kind); if (!street && l.kind !== 'lantern' && l.kind !== 'swivel' || lit.length >= N_CH - 1) continue; const q = { l, kind: l.kind, col: new THREE.Color(l.color), s: (l.seed || lit.length * 3.7) % 97, head: null, yoke: null, near: true, v: null }, ch = lit.push(q); q.v = uFl.value[ch]; q.v.set(l.x, l.y, l.z, 0);
      if (street) job(l.x, l.z, own(ch, () => fixture(l, ch))); else if (l.kind === 'swivel') { job(l.x, l.z, own(ch, () => swivelFoot(l))); q.head = add('head:' + ch, own(ch, () => swivelHead(l, ch))); q.yoke = add('yoke:' + ch, own(ch, () => swivelYoke(l))); }
      else { const r = L.room, inside = r && l.x > r.x0 && l.x < r.x1 && l.z > r.z0 && l.z < r.z1; job(l.x, l.z, own(ch, () => roomLantern(l, ch, inside ? r : null, (x, z, h) => tall(L, x, z, h)))); }
    }

    // ---- pipes
    for (const v of uPi.value) v.set(0, 1, 0, 0); const runs = L.pipes?.length ? layout(L, N_PI) : [], turning = [], dials = [];
    for (const r of runs) {
      uPi.value[r.ch].set(0, r.len, NETS.indexOf(r.net), 0); r.v = uPi.value[r.ch]; r.ang = 0; r.spots = []; let g = !r.riser && r.net !== 'wire' && r.net !== 'shaft';
      for (const l of r.legs) { const own = []; for (let t = .95; t < l.len; t += 1.9) r.spots.push([l.x + l.dx * t, l.y + r.up, l.z + l.dz * t, l.s + t]);
        job(l.x + l.dx * l.len / 2, l.z + l.dz * l.len / 2, () => leg(r, l, (key, x, y, z, q, len, s) => own.push([key, x, y, z, len, s]))); l.own = own;
        if (g && l.len > 2.6 && !l.road) { g = false; const t = l.out[0] ? 1.75 : 1.2, x = l.x + l.dx * t, z = l.z + l.dz * t, y = l.y + r.up; job(x, z, () => gauge(x, y, z, 0)); dials.push({ r, x, y: y + .3, z, o: add('needle'), a: 9, s: l.s + t }); } }
      for (const c of r.corners) if (c.new) job(c.x, c.z, () => corner(r, c));
    }
    for (const d of L.decor || []) if (d.kind === 'riser') { const r = runs.find(r => r.riser === d); const h = L.lots?.length ? [3.2, 2.6, 2.1].find(h => tall(L, d.x - d.nx * .5, d.z - d.nz * .5, h + .35)) : 3.2; const D = { ...d, top: h || 2.4, free: !h, y: 0 }, y = r ? r.y : (L.bands?.[d.band]?.y || 0); job(d.x, d.z, () => riser(D, r || { y, ch: 0, net: 'gas' })); dials.push({ r, x: d.x + d.nx * .4, y: y + 1.7, z: d.z + d.nz * .4, o: add('needle'), a: 9, s: 1.5 }); }

    // ---- decks
    const movers = []; for (const d of L.decks || []) { const f = frame(d, L.axis || 'N'), pit = (L.floors || []).find(p => p.kind === 'pit' && f.cx > p.x0 && f.cx < p.x1 && f.cz > p.z0 && f.cz < p.z1), bottom = pit ? pit.y - f.y : -.9; job(f.cx, f.cz, () => fixed(d, f, bottom)); const m = mover(d, f, B, bottom); if (m) movers.push({ d, f, m }); }

    // ---- things to pick up
    const picks = []; for (const t of L.things || []) if (t.kind === 'can' || t.kind === 'part') { const y = t.y ?? 0, s = t.kind === 'can' ? 1.12 : 1.05; picks.push({ t, o: add(t.kind === 'can' ? 'can' : 'part' + (t.variant ?? 0) % 3), y, s, ry: Math.PI / 4 + ((t.id * .7) % .8) - .4, gone: t.done ? 1 : 0 }); }

    // ---- build
    const mesh = () => { if (!built()) return; const g = take(), m = new THREE.Mesh(g, mat); m.castShadow = m.receiveShadow = true; m.customDistanceMaterial = dist; m.customDepthMaterial = deep; m.matrixAutoUpdate = false; group.add(m); dead.push(g); };
    for (const fns of jobs.values()) { for (const fn of fns) fn(); mesh(); }
    for (const r of runs) for (const l of r.legs) for (const [key, x, y, z, len, s] of l.own) turning.push({ r, o: add(key), x, y, z, len, s, ry: Math.atan2(l.dx, l.dz), a: 0 });
    if (keys.size) {
      let n = 0; for (const v of keys.values()) { v.make(); v.geo = take(); n += v.geo.attributes.position.count; }
      batch = new THREE.BatchedMesh(list.length, n, 1, mat); batch.castShadow = batch.receiveShadow = true; batch.customDistanceMaterial = dist; batch.customDepthMaterial = deep; batch.frustumCulled = false; batch.sortObjects = false; batch.matrixAutoUpdate = false; for (const v of keys.values()) { v.id = batch.addGeometry(v.geo); v.geo.dispose(); } for (const o of list) o.id = batch.addInstance(keys.get(o.key).id); group.add(batch);
    }
    const spin = q => { q0.setFromEuler(e0.set(0, q.ry, q.a)); batch.setMatrixAt(q.o.id, m4.compose(v0.set(q.x, q.y, q.z), q0, v1.set(1, 1, q.len))); }; for (const q of turning) spin(q);
    for (const p of picks) { put(p.o, p.t.x, p.y, p.t.z, p.ry, 0, 0, p.s); if (p.gone) show(p.o, false); }

    // ---- sprites
    const sg = new THREE.InstancedBufferGeometry(); sg.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, -1, 0, 1, 1, 0, -1, 1, 0]), 3)); const buf = []; for (const [k, n, s] of [['p', 'aP', 4], ['c', 'aC', 4], ['k', 'aK', 1]]) { const b = new THREE.InstancedBufferAttribute(A[k], s); b.setUsage(THREE.DynamicDrawUsage); sg.setAttribute(n, b); buf.push(b); }
    const spr = new THREE.Mesh(sg, smat); spr.frustumCulled = false; spr.renderOrder = 6; spr.matrixAutoUpdate = false; group.add(spr); let ns = 0;
    const dot = (kind, x, y, z, s, r, g, b, a) => { if (ns >= SPR || a <= .003) return; const i = ns * 4, p = A.p, c = A.c; p[i] = x; p[i + 1] = y; p[i + 2] = z; p[i + 3] = s; c[i] = r; c[i + 1] = g; c[i + 2] = b; c[i + 3] = a; A.k[ns++] = kind; };
    let first = true;

    function lamps(t, mx, mz, all) {
      for (const q of lit) {
        const l = q.l; q.near = all || Math.hypot(l.x - mx, l.z - mz) < 40; const K = q.kind, bt = l.bt ?? 99, base = l.level ?? l.on ?? 1, fl = l.on > 0 && bt < .9 ? Math.exp(-bt * 5.5) * 1.1 : 0; let lv = Math.max(base, fl > .1 ? .5 : 0) + fl; // the moment it catches it flares up
        if (K === 'arc' && lv > .02) lv *= .95 + .05 * Math.sin(t * 57 + q.s) * Math.sin(t * 13.7 + q.s * 2) - (Math.sin(t * 1.9 + q.s) * Math.sin(t * 3.17 + q.s) > .86 ? .22 * Math.abs(Math.sin(t * 43)) : 0); q.v.set(l.x, l.y, l.z, lv);
        if (q.head && (q.near || first)) { const D = l.beam?.dirs, d = l.dir, a = d ? Math.atan2(d.x, d.z) : D ? D[l.beam.side] : Math.PI / 4; if (a !== q.a) { q.a = a; put(q.head, l.x, l.y, l.z, a, .31); put(q.yoke, l.x, l.y, l.z, a); } }
        if (lv < .02 || !q.near) continue; const c = q.col, k = Math.min(lv, 1.6);
        if (K === 'fire') { for (let i = 0; i < 5; i++) { const w = i * 2.4 + q.s, r = i ? .17 : 0, h = (i ? .36 : .5) * (.55 + .45 * k) * (1 + .1 * Math.sin(t * 5.1 + w * 3)); dot(4, l.x + Math.cos(w) * r, l.y - .42 + (i ? -.04 : 0) + h * .1, l.z + Math.sin(w) * r, h, (w * .37) % 1, i ? .5 : .56, 0, Math.min(1, k * 1.1)); } for (let i = 0; i < 5; i++) { const u = (t * (.34 + .05 * i) + i * .21 + q.s) % 1; dot(2, l.x + Math.sin(u * 5 + i * 2.2 + q.s) * .22 * (.4 + u), l.y + .1 + u * 1.7, l.z + Math.cos(u * 4 + i * 1.7) * .22 * (.4 + u), .035, 2, .8, .2, Math.sin(u * Math.PI) * .8 * Math.min(1, k)); } dot(0, l.x, l.y - .1, l.z, .95, c.r, c.g * .8, c.b * .7, .2 * k); }
        else dot(0, l.x, l.y + .01, l.z, (K === 'arc' ? .85 : K === 'oil' || K === 'lantern' ? .5 : .62) * (.9 + .1 * k), c.r, c.g, c.b, (K === 'swivel' ? .16 : .26) * k);
        if (fl > .12) dot(1, l.x, l.y + .02, l.z, .5 + .5 * fl, 1.6, 1.1, .6, fl * .8);
      }
    }
    function pipes(dt, t, mx, mz, all) {
      const near = (x, z) => all || Math.hypot(x - mx, z - mz) < FAR;
      for (const r of runs) { let v = r.p.live || 0; if (r.supply && r.next) { v = 0; for (const p of r.next) v = Math.max(v, p.live || 0); } r.k = v; r.v.x = v; if (v > 0) r.ang = (r.ang + dt * 5.2) % TAU; } // a supply pipe follows the valve it leads to
      for (const q of turning) { const k = q.r.k, w = clamp((k * (q.r.len + 2.5) - q.s) / 2.5, 0, 1); if (w <= 0 || !near(q.x, q.z)) continue; let e = 0; if (w >= 1) { e = (q.r.ang - q.a) % PI; if (e > PI / 2) e -= PI; else if (e < -PI / 2) e += PI; } q.a = (q.a + dt * (5.2 * w + e * 2.5)) % TAU; spin(q); } // pieces fall into step
      for (const d of dials) { if (!d.r && d.a !== 9 || !near(d.x, d.z) && !first) continue; const r = d.r, k = r ? clamp((r.k * (r.len + 1.6) - d.s) / 1.5, 0, 1) : 0, rest = r?.supply || !r ? .42 : 0, a = rest + (.72 - rest) * k * k * (3 - 2 * k) + (k > 0 ? .012 * Math.sin(t * 2.3 + d.x) + .008 * Math.sin(t * 17 + d.z) * k + (k < 1 ? .1 * Math.sin(k * 9) * (1 - k) : 0) : 0); if (Math.abs(a - d.a) < .002) continue; d.a = a; q0.setFromEuler(e0.set(GAUGE.rx, GAUGE.ry, 0)); v0.set(0, 0, .034).applyQuaternion(q0); put(d.o, d.x + v0.x, d.y + v0.y, d.z + v0.z, GAUGE.ry, GAUGE.rx, 2.2 - a * 4.4); }
      for (const r of runs) { const k = r.k; if (k <= 0) continue; const front = k * (r.len + 1.6) - .8;
        if (r.net === 'wire') { if (k < 1) for (const l of r.legs) { const u = front - l.s; if (u < 0 || u > l.len) continue; for (let i = 0; i < 3; i++) { const j = Math.sin(t * 91 + i * 37) * .5, h = (Math.sin(t * 57 + i * 19) + 1) * .5; dot(i ? 2 : 1, l.x + l.dx * (u - i * .16 * h) + l.dz * j * .16, l.y + .12 + (i ? h * .22 : 0), l.z + l.dz * (u - i * .16 * h) + l.dx * j * .16, i ? .035 : .34, .75, .9, 1.25, i ? .9 : .55 + .45 * h); } } }
        else if (r.net === 'steam') for (let i = 0; i < r.spots.length; i++) { const s = r.spots[i]; if (front < s[3] || !near(s[0], s[2])) continue; const since = front - s[3], burst = k < 1 ? Math.max(0, 1 - since / 2.2) : 0, idle = i % 3 === 0 ? .16 : 0, a = Math.max(burst * .5, idle); if (a > .01) for (let j = 0; j < 2; j++) { const u = (t * .55 + j * .5 + i * .37) % 1; dot(0, s[0] + .1 * Math.sin(i + t * .4) * u, s[1] + .1 + u * .55, s[2] - .12 * u, .1 + .2 * u, .5, .55, .6, a * Math.sin(u * Math.PI)); } }
      }
    }
    function things(dt, t, mx, mz, all) {
      for (const p of picks) { if (p.gone >= 1) continue; const T = p.t; if (T.done) { p.gone = Math.min(1, p.gone + dt * 3.6); if (p.gone >= 1) { show(p.o, false); continue; } const g = p.gone; put(p.o, T.x, p.y + .9 * g * (2 - g), T.z, p.ry + g * 1.5, 0, 0, p.s * (1 - g * g)); continue; }
        if (!all && Math.hypot(T.x - mx, T.z - mz) > FAR) continue; const u = ((t + T.id * 1.37) % 3.6) / .75; if (u < 1) { const k = Math.sin(u * Math.PI), can = T.kind === 'can'; dot(1, T.x + (can ? .02 : .16), p.y + (can ? .52 : .68), T.z + (can ? .06 : .02), .2 + .2 * k, 1, .86, .6, .8 * k * k); } }
    }
    function update(dt, t, sim) {
      const m = sim?.man, all = !m || first, mx = m ? m.x : 0, mz = m ? m.z : 0; ns = 0; lamps(t, mx, mz, all); if (batch) { pipes(dt, t, mx, mz, all); for (const q of movers) if (all || Math.hypot(q.f.cx - mx, q.f.cz - mz) < FAR + 4 || q.d.down > 0 && q.d.down < 1) q.m(dt, t, sim); things(dt, t, mx, mz, all); }
      sg.instanceCount = ns; for (const b of buf) { b.clearUpdateRanges(); b.addUpdateRange(0, ns * b.itemSize); b.needsUpdate = true; } spr.visible = ns > 0; first = false;
    }
    update(0, 0, null);
    return { group, update, runs, dispose() { for (const g of dead) g.dispose(); batch?.dispose(); sg.dispose(); group.clear(); } };
  }
  return { build };
}
