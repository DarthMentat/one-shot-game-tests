// Light fixtures and everything interactive or moving that is not alive: lanterns, gates, falling things, treats, curios, beds, rubbish and scent.
//   createGear() -> { build(level) } -> { group, update(dt, t, sim), dispose() }
// Lanterns and gates are merged per stretch of the level; every small object is one instance in a single batch; every glow, glint, mote and danger shadow is one sprite in a single draw call.
import { craneTip } from './props.js';
import { THREE, clamp, lerp, TAU, CURIOS } from './shared.js';
import { N_CH, st, take, litMaterial, nearShadow, spriteMaterial, push, pop, scl } from './gear_kit.js';
import { setPalette, P, gasPost, wallLamp, hangLantern, kitchenLamp, gateLamp, GATE, item } from './gear_models.js';

const PI = Math.PI, SPR = 220, X1 = new THREE.Vector3(1, 0, 0), Y1 = new THREE.Vector3(0, 1, 0), NET = 1.68;
const ease = k => k * k * (3 - 2 * k);
const BED = { docks: 'bedStraw', industrial: 'bedStraw', tenement: 'bedBasket', market: 'bedBasket', townhouse: 'bedCushion', mansion: 'bedCushion' };
const ROLL = { ball: .16, apple: .09, cabbage: .14, can: .1, bottle: .075 }, LONG = { can: 1, bottle: 1 };

export function createGear() {
  const uFl = { value: Array.from({ length: N_CH }, () => new THREE.Vector4(0, 0, 0, 0)) }, mats = { lit: litMaterial({ uFl }, 1.1), gate: litMaterial({ uFl }, true) }, dist = nearShadow(1.35), smat = spriteMaterial();
  const m4 = new THREE.Matrix4(), q0 = new THREE.Quaternion(), q1 = new THREE.Quaternion(), v0 = new THREE.Vector3(), v1 = new THREE.Vector3(), ax = new THREE.Vector3();
  const A = { p: new Float32Array(SPR * 4), c: new Float32Array(SPR * 4), k: new Float32Array(SPR) };

  function build(L) {
    const D = L.def, group = new THREE.Group(), dead = []; setPalette(D); group.name = 'gear'; const alongX = L.axis !== 'W';
    const mesh = (mat, parent = group) => { const g = take(), m = new THREE.Mesh(g, mat); m.castShadow = m.receiveShadow = true; m.customDistanceMaterial = dist; m.matrixAutoUpdate = false; parent.add(m); dead.push(g); return m; };
    /** height of the building at a point (0 = none) */
    const wallAt = (x, z) => { let h = 0; for (const l of L.lots) if (!l.low && x >= l.x0 && x <= l.x1 && z >= l.z0 && z <= l.z1) { const i = Math.min(l.nx - 1, Math.floor((x - l.x0) / (l.x1 - l.x0) * l.nx)), j = Math.min(l.nz - 1, Math.floor((z - l.z0) / (l.z1 - l.z0) * l.nz)); h = Math.max(h, l.hs[i + j * l.nx] * 3.3); } return h; };

    // ---- lanterns, merged per 16 m of the way
    const lit = [], chunks = new Map(); for (const v of uFl.value) v.set(0, 0, 0, 0);
    for (const l of L.lamps) if (['gas', 'wall', 'lantern', 'gate'].includes(l.kind) && lit.length < N_CH - 1) { const n = lit.push({ l, k: l.kind === 'gas' ? 1 : l.kind === 'gate' ? .9 : .72, col: new THREE.Color(l.color).lerp(new THREE.Color(1, .82, .55), .25), s: (l.seed || lit.length) % 97 }); uFl.value[n].set(l.x, l.y, l.z, 0); const c = Math.floor((alongX ? l.z : l.x) / 16); (chunks.get(c) || chunks.set(c, []).get(c)).push([l, n]); }
    for (const list of chunks.values()) {
      for (const [l, ch] of list) {
        if (l.kind === 'gas') gasPost(l, ch);
        else if (l.kind === 'gate') gateLamp(l, ch, alongX ? 0 : PI / 2);
        else if (l.kind === 'wall') { const [nx, nz] = l.wall; let d = 0; for (const w of L.decor) if (w.kind === 'walllamp' && w.nx === nx && w.nz === nz) { const a = (l.x - w.x) * nx + (l.z - w.z) * nz; if (a > .1 && a < .9 && Math.abs((l.x - w.x) * nz) + Math.abs((l.z - w.z) * nx) < .15) d = Math.max(d, a); } d ||= .3; wallLamp(l, ch, d, wallAt(l.x - nx * (d + .25), l.z - nz * (d + .25)) < l.y + .3); }
        else { const h = L.home?.rect; if (h && l.x > h.x0 && l.x < h.x1 && l.z > h.z0 && l.z < h.z1) kitchenLamp(l, ch); else hangLantern(l, ch, 2.68); }
      } mesh(mats.lit);
    }

    // ---- gates
    const gates = []; for (const p of L.props) if (p.kind === 'gate') {
      const est = p.shut || p.estate, G = est ? GATE.estate : D.theme === 'market' || P.rich ? GATE.iron : GATE.timber, g = new THREE.Group(), w = p.w / 2 - G.in, rg = { s: p.id * 7.13, next() { this.s = (this.s * 16807 + 11) % 2147483647; return this.s / 2147483647; }, range(a, b) { return a + (b - a) * this.next(); } };
      g.position.set(p.x, p.y || 0, p.z); g.rotation.y = p.rot; group.add(g); st.em = 0; st.ground = 0; G.piers(p, rg); const leaf = s => { push(s * w, 0, 0); scl(-s, 1, 1, () => G.leaf(w - .012, p.h, rg, s < 0)); pop(); };
      if (est) { leaf(-1); leaf(1); mesh(mats.gate, g); continue; } mesh(mats.gate, g);
      const o = { p, max: G.max, open: -1, leaves: [] }; for (const s of [-1, 1]) { scl(-s, 1, 1, () => G.leaf(w - .012, p.h, rg, s < 0)); const m = mesh(mats.gate, g); m.position.x = s * w; m.matrixAutoUpdate = true; o.leaves.push({ m, s }); } gates.push(o);
    }

    // ---- one batch for all small things
    const keys = new Map(), list = [], want = (key, seed = 7) => { if (!keys.has(key)) keys.set(key, { seed, geo: null, id: -1 }); return key; };
    /** a copy of a model: put(...) moves it, on(false) hides it */
    const add = key => { const o = { key: want(key), id: -1, vis: true }; list.push(o); return o; };
    const still = []; const place = (key, x, y, z, rot = 0, s = 1) => { const o = add(key); still.push([o, x, y, z, rot, s]); return o; };
    const dishes = L.friend || L.treats.some(t => t.kind === 'bowl'); if (dishes || L.home) { want('bowl'); want('bowl0'); }
    const treat = t => { const dish = t.kind === 'bowl' || t.kind === 'milk'; return { t, o: null, rot: ((t.id * 2.399) % TAU), gone: 0, dish }; };
    const treats = L.treats.map(t => { const q = treat(t); q.o = add(t.kind); if (t.kind === 'milk') want('milk0'); return q; }), spare = L.friend ? [add('bowl'), add('bowl')] : [];
    const curios = L.curios.map(c => { const p = c.prop.kind ? c.prop : L.props.find(q => q.id === c.prop); place('c_' + (c.kind || CURIOS[p.variant]), p.x, p.y || 0, p.z, p.rot); return { c, x: p.x, y: p.y || 0, z: p.z }; });
    for (const p of L.props) if (p.kind === 'bed') place(BED[D.theme] || 'bedBasket', p.x, p.y || 0, p.z, p.rot);
    const H = L.home; let dish = null; if (H) { dish = place('bowl', H.bowl.x, .12, H.bowl.z, .6, 1.1); place('bedHome', H.bed.x, .12, H.bed.z, 0); }
    const loose = L.loose.map(o => ({ o: add(o.kind), kind: o.kind, x: 1e9, z: 0, y: 0, q: new THREE.Quaternion(), a: 0, r: 0, init: false }));
    const drops = [], piles = []; for (const h of L.hazards) {
      if (h.kind === 'topple') { const p = L.props.find(p => p.id === h.prop); piles.push({ h, rot: p.rot, a: add('crate'), b: add('wreck'), ph: '' }); }
      else if (h.kind === 'drop' && h.variant === 'bale') { const c = L.props.find(p => p.id === h.prop), o = { h, jib: (c && craneTip(c, L)?.y || 6.5) - .1, bale: add('bale'), rope: add('rope'), rot: h.id % 7, y: 3.6 }; drops.push(o); }
      else if (h.kind === 'drop') {
        // the ledge the pots stand on: a window sill nearby, else a shelf on the wall, else a plant stand before a low wall
        const nx = alongX ? 0 : 1, nz = alongX ? 1 : 0, wx = h.x - nx * 1.1, wz = h.z - nz * 1.1; let best = null; for (let i = 0; i < 13; i++) { const a = (i & 1 ? 1 : -1) * Math.ceil(i / 2) * .5, x = wx + nz * a, z = wz + nx * a, b = Math.min(wallAt(x + nz * .7 - nx * .3, z + nx * .7 - nz * .3), wallAt(x - nz * .7 - nx * .3, z - nx * .7 - nz * .3)), s = b > 5 ? 3 : b > 3 ? 2 : 1, c = s * 10 - Math.abs(a); if (!best || c > best.c) best = { c, s, x, z, y: s === 3 ? 4.15 : s === 2 ? 2.75 : 1.5 }; }
        for (const w of L.decor) if (best.s === 3 && w.kind === 'window' && w.nx === nx && w.nz === nz && w.y > 3.4 && w.y < 6.4 && Math.abs((w.x - wx) * nx + (w.z - wz) * nz) < .3) { const a = Math.abs((w.x - h.x) * nz + (w.z - h.z) * nx); if (a < 2.8 && (!best.w || a < best.w)) { best.w = a; best.x = w.x; best.z = w.z; best.y = w.y - (w.h || 1.7) / 2 - .02; } }
        const rot = alongX ? 0 : PI / 2; place(best.s === 1 ? 'stand' : 'sill', best.x, best.s === 1 ? 0 : best.y, best.z, rot); drops.push({ h, pot: add('pot'), sh: add('shards'), sx: best.x + nx * .22, sy: best.y, sz: best.z + nz * .22, nx, nz, grow: 1, vis: false });
      }
    }
    let batch = null; if (keys.size) {
      let n = 0; for (const [k, v] of keys) { item(k, v.seed); v.geo = take(); n += v.geo.attributes.position.count; }
      batch = new THREE.BatchedMesh(Math.max(1, list.length), n, 1, mats.lit); batch.castShadow = batch.receiveShadow = true; batch.frustumCulled = false; batch.sortObjects = false; batch.matrixAutoUpdate = false; for (const v of keys.values()) { v.id = batch.addGeometry(v.geo); v.geo.dispose(); }
      for (const o of list) { o.id = batch.addInstance(keys.get(o.key).id); } group.add(batch);
    }
    const show = (o, on) => { if (o.vis !== on) { o.vis = on; batch.setVisibleAt(o.id, on); } }, put = (o, x, y, z, q, sx = 1, sy = sx, sz = sx) => { batch.setMatrixAt(o.id, m4.compose(v0.set(x, y, z), q, v1.set(sx, sy, sz))); }, yaw = a => q0.setFromAxisAngle(Y1, a), swap = (o, key) => { batch.setGeometryIdAt(o.id, keys.get(key).id); };
    for (const [o, x, y, z, rot, s] of still) put(o, x, y, z, yaw(rot), s); for (const q of treats) put(q.o, q.t.x, q.t.y, q.t.z, yaw(q.rot)); for (const o of spare) show(o, false); for (const o of piles) show(o.b, false); for (const o of drops) if (o.sh) show(o.sh, false);

    // ---- sprites
    const sg = new THREE.InstancedBufferGeometry(); sg.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, -1, 0, 1, 1, 0, -1, 1, 0]), 3)); const at = {}; for (const [k, n, s] of [['p', 'aP', 4], ['c', 'aC', 4], ['k', 'aK', 1]]) { at[k] = new THREE.InstancedBufferAttribute(A[k], s); at[k].setUsage(THREE.DynamicDrawUsage); sg.setAttribute(n, at[k]); }
    smat.side = THREE.DoubleSide; const spr = new THREE.Mesh(sg, smat); spr.frustumCulled = false; spr.renderOrder = 6; spr.matrixAutoUpdate = false; group.add(spr); let ns = 0;
    const dot = (kind, x, y, z, s, r, g, b, a) => { if (ns >= SPR || a <= .003) return; const i = ns * 4, p = A.p, c = A.c; p[i] = x; p[i + 1] = y; p[i + 2] = z; p[i + 3] = s; c[i] = r; c[i + 1] = g; c[i + 2] = b; c[i + 3] = a; A.k[ns++] = kind; };
    /** a slow glint: dark most of the time, then a short twinkle */
    const glint = (x, y, z, t, seed, s, a) => { const u = ((t + seed * 1.7) % 3.4) / 3.4, k = u < .3 ? Math.sin(u / .3 * PI) : 0; dot(1, x, y, z, s * (.55 + .45 * k), 1, .86, .58, a * (.14 + .75 * k * k)); };
    const wisp = (x, y, z, t, seed, dx, dz, a, r, g, b) => { for (let i = 0; i < 3; i++) { const u = (t * .22 + i / 3 + seed * .37) % 1, w = Math.sin(u * PI); dot(2, x + Math.sin(t * .8 + i * 2.1 + seed) * .2 * u + dx * u, y + u * .75, z + Math.cos(t * .7 + i * 1.7 + seed) * .2 * u + dz * u, .035 + .02 * w, r, g, b, a * w); } };

    const groundY = (sim, x, z) => { if (sim?.groundY) return sim.groundY(x, z); for (const f of L.floors) if (f.y != null && x > f.x0 && x < f.x1 && z > f.z0 && z < f.z1) return f.y; return 0; };
    let fresh = true;

    function update(dt, t, sim) {
      const cat = sim?.cat, cx = cat ? cat.x : 0, cz = cat ? cat.z : 0; ns = 0;
      for (let i = 0; i < lit.length; i++) { // ---- flames follow their lamp
        const q = lit[i], l = q.l, v = uFl.value[i + 1], lv = l.level ?? l.on ?? 1; v.x = l.x + Math.sin(t * 7.3 + q.s) * .004; v.y = l.y; v.z = l.z; v.w = lv;
        if (lv > .01) dot(0, l.x, l.y + .01, l.z, .62 * q.k * (.92 + .08 * lv), q.col.r, q.col.g, q.col.b, .3 * lv);
      }
      for (const g of gates) { const o = g.p.open || 0; if (o !== g.open) { g.open = o; const a = ease(clamp(o, 0, 1)) * g.max; for (const { m, s } of g.leaves) m.rotation.y = -s * a * (s > 0 ? .94 : 1); } }
      if (batch) { stepThings(dt, t, sim, cx, cz); }
      const E = L.exit; if (E?.open && !H) { const k = clamp(1.4 - Math.hypot(E.x - cx, E.z - cz) / 14, 0, 1); for (let i = 0; i < 6; i++) { const u = (t * .16 + i / 6) % 1, w = Math.sin(u * PI), s = Math.sin(i * 2.4) * .8, go = 1.6 - 4.2 * u, wob = Math.sin(t * .9 + i * 1.9) * .18; dot(2, E.x + (alongX ? s + wob : go), .22 + .35 * w + .1 * Math.sin(i * 5), E.z + (alongX ? go : s + wob), .04, 1, .74, .42, .3 * w * k); } }
      sg.instanceCount = ns; if (ns) for (const k in at) { at[k].clearUpdateRanges(); at[k].addUpdateRange(0, ns * at[k].itemSize); at[k].needsUpdate = true; } spr.visible = ns > 0; fresh = false;
    }

    function stepThings(dt, t, sim, cx, cz) {
      const scent = sim?.cat?.abil?.scent || 0, reach = 5 + scent * 2.2, faint = scent > 0 ? .1 + .05 * scent : 0;
      while (treats.length < L.treats.length && spare.length) { const q = treat(L.treats[treats.length]); q.o = spare.pop(); q.gone = 0; q.born = 0; treats.push(q); show(q.o, true); if (q.t.kind !== 'bowl' && keys.has(q.t.kind)) swap(q.o, q.t.kind); }
      for (let i = 0; i < treats.length; i++) {
        const q = treats[i], T = q.t; if (q.born != null && q.born < 1) { q.born = Math.min(1, q.born + dt * 4); put(q.o, T.x, T.y, T.z, yaw(q.rot), .5 + .5 * q.born); }
        if (T.taken) { if (q.gone < 1) { q.gone = Math.min(1, q.gone + dt * 3); if (q.dish) { if (q.gone >= 1) swap(q.o, T.kind + '0'); } else { put(q.o, T.x, T.y, T.z, yaw(q.rot), Math.max(.01, 1 - q.gone)); if (q.gone >= 1) show(q.o, false); } } continue; }
        const d = Math.hypot(T.x - cx, T.z - cz); if (d > 17) continue; glint(T.x + .05, T.y + .16, T.z, t, i * .83, .3, .5); if (faint && d < reach) wisp(T.x, T.y + .2, T.z, t, i, 0, 0, faint, 1, .8, .5);
      }
      for (let i = 0; i < curios.length; i++) { const q = curios[i]; if (q.c.found) continue; const d = Math.hypot(q.x - cx, q.z - cz); if (d > 17) continue; glint(q.x + .1, q.y + .42, q.z + .05, t, i * 1.31 + .5, .36, .42); if (faint && d < reach) wisp(q.x, q.y + .4, q.z, t, i + 9, 0, 0, faint, .75, .85, 1); }
      if (dish && !dish.empty && (sim?.homeState === 'asleep' || (sim?.homeState === 'eating' && sim.homeT > 2.2))) { dish.empty = true; swap(dish, 'bowl0'); }

      const LO = sim?.loose || L.loose; for (let i = 0; i < loose.length; i++) { // ---- rubbish
        const o = LO[i], w = loose[i]; if (!o) continue; const x = o.x, z = o.z, y = o.y || 0, mv = x !== w.x || z !== w.z || y !== w.y; if (!mv && w.init) continue;
        const R = ROLL[w.kind]; if (!w.init) { w.a = o.rot ?? i * 1.7; w.q.setFromAxisAngle(Y1, w.a); w.init = true; } else if (R) { const dx = x - w.x, dz = z - w.z, l = Math.hypot(dx, dz); if (l > 1e-5 && l < 1) { if (LONG[w.kind]) { const g = Math.atan2(dx, dz); let e = g - w.a; e -= Math.round(e / PI) * PI; w.a += e * Math.min(1, dt * 6); w.r += l / R * Math.sign(Math.cos(g - w.a)); w.q.setFromAxisAngle(Y1, w.a).multiply(q1.setFromAxisAngle(X1, w.r)); } else w.q.premultiply(q1.setFromAxisAngle(ax.set(dz / l, 0, -dx / l), l / R)); w.q.normalize(); } } else { w.q.setFromAxisAngle(Y1, o.rot); if (y > .02) { const a = Math.min(1, y * 2.5) * .7; w.q.multiply(q1.setFromAxisAngle(X1, Math.sin(t * 7 + i) * a)); w.q.multiply(q1.setFromAxisAngle(ax.set(0, 0, 1), Math.cos(t * 5.3 + i * 2) * a)); } }
        w.x = x; w.z = z; w.y = y; const gy = y > .001 ? y : groundY(sim, x, z); if (R) { v0.set(0, R, 0).applyQuaternion(w.q); put(w.o, x - v0.x, gy + R - v0.y, z - v0.z, w.q); } else put(w.o, x, gy + .004, z, w.q);
      }

      for (const o of piles) { // ---- the top crate of a shaky pile
        const h = o.h, u = h.t; if (h.phase === 'done') { if (o.ph !== 'done') { o.ph = 'done'; show(o.a, false); show(o.b, true); put(o.b, h.lx ?? h.x + h.fx * 1.35, 0, h.lz ?? h.z + h.fz * 1.35, yaw(o.rot)); } continue; }
        if (h.phase === 'idle' && o.ph === 'idle' && !fresh) continue; o.ph = h.phase; let a = 0, off = 0, y = .95; const tw = h.phase === 'warn' ? u / .75 : 0;
        if (h.phase === 'warn') { a = .02 + .1 * tw * tw + Math.sin(u * 24) * .055 * (.4 + tw); off = .16 * tw * tw; } else if (h.phase === 'fall') { const f = clamp(u / .5, 0, 1); a = .14 + (PI * .5 - .14) * Math.pow(f, 1.25); off = .16 + 1.19 * f; y = .95 * (1 - f * f) + .16 * Math.sin(f * PI); }
        q1.setFromAxisAngle(ax.set(h.fz, 0, -h.fx), a); const X = h.x + h.fx * off, Z = h.z + h.fz * off; // pivots on its lower front edge while it still stands, tumbles about its middle in the air
        const lift = Math.abs(Math.sin(a)) * .56 * (h.phase === 'fall' ? 1 - u : 1); v0.set(0, .475, 0).applyQuaternion(q1); const px = v0.x, py = v0.y, pz = v0.z; q1.multiply(yaw(o.rot)); put(o.a, X - px, y + .475 + lift - py, Z - pz, q1);
        if (h.phase !== 'idle') { const f = h.phase === 'fall' ? clamp(u / .5, 0, 1) : 0; dot(3, h.x + h.fx * 1.35, .035, h.z + h.fz * 1.35, .55 + .45 * (tw + f) * .5 + .2 * f, 0, 0, 0, .22 * tw + (f ? .28 + .4 * f : 0)); }
      }

      for (const o of drops) { // ---- things that come down
        const h = o.h, u = h.t, r = h.r; if (Math.hypot(h.x - cx, h.z - cz) > 26 && !fresh) continue;
        if (o.bale) {
          let y = 3.55, sw = .018, tilt = 0, dark = .16, rad = .8, sq = 1; switch (h.phase) {
            case 'warn': { const k = clamp(u / 1.25, 0, 1); y = 3.55 - .34 * clamp(u * 7, 0, 1) - .1 * clamp((u - .7) * 9, 0, 1) + Math.exp(-u * 5) * Math.sin(u * 30) * .06; sw = .03 + .075 * k; tilt = Math.sin(u * 13) * .09 * k; dark = .2 + .22 * k; rad = .8 + .15 * k; break; }
            case 'fall': { const k = clamp(u / .42, 0, 1); y = 3.1 * (1 - k * k); sw = .1 * (1 - k); tilt = .1 * (1 - k); dark = .42 + .4 * k; rad = .95 + .2 * k; break; }
            case 'down': y = 0; sw = 0; sq = 1 - Math.exp(-u * 9) * .16 * Math.cos(u * 26); dark = .55; rad = 1.12; break;
            case 'rise': { const k = ease(clamp(u / 1.6, 0, 1)); y = 3.55 * k; sw = .06 * k; dark = lerp(.55, .16, k); rad = lerp(1.1, .8, k); break; } }
          const len = o.jib - (y + NET), a = Math.sin(t * 1.9 + o.rot) * sw, b = Math.cos(t * 1.55 + o.rot) * sw * .7, X = h.x + a * len, Z = h.z + b * len; // hangs from the tip of the jib
          q1.setFromAxisAngle(ax.set(b, 0, -a).normalize().lengthSq() ? ax : X1, -Math.hypot(a, b)); if (tilt) q1.multiply(q0.setFromAxisAngle(ax.set(0, 0, 1), tilt)); q1.multiply(yaw(o.rot + Math.sin(t * .5 + o.rot) * (y > .1 ? .14 : 0))); v0.set(0, NET, 0).applyQuaternion(q1); put(o.bale, X - v0.x, y + NET * sq - v0.y * sq, Z - v0.z, q1, 1 + (1 - sq) * .5, sq, 1 + (1 - sq) * .5);
          const top = y + NET * sq, dx = h.x - X, dz = h.z - Z, l = Math.hypot(dx, o.jib - top, dz); q1.setFromUnitVectors(Y1, ax.set(dx / l, (o.jib - top) / l, dz / l)); put(o.rope, X, top, Z, q1, 1, l, 1); dot(3, h.x, .035, h.z, rad * 1.25, 0, 0, 0, dark);
        } else {
          const on = h.phase === 'warn' || h.phase === 'fall' || (h.phase === 'idle' && (!h.shards || u > 2.2)); if (!on) o.grow = 0; else o.grow = h.phase === 'idle' ? Math.min(1, o.grow + dt * 2.5) : 1; show(o.pot, on);
          if (on) { let X = o.sx, Y = o.sy, Z = o.sz, a = 0; if (h.phase === 'warn') { const k = clamp(u / 1.25, 0, 1); a = Math.sin(u * 17) * .16 * (.3 + k) + .22 * k * k; X += o.nx * .2 * k * k; Z += o.nz * .2 * k * k; Y += Math.abs(Math.sin(a)) * .12; } else if (h.phase === 'fall') { const k = clamp(u / .42, 0, 1); X = lerp(o.sx + o.nx * .2, h.x, k); Z = lerp(o.sz + o.nz * .2, h.z, k); Y = o.sy * (1 - k * k); a = .35 + k * 2.3; } q1.setFromAxisAngle(ax.set(o.nz, 0, -o.nx), a); put(o.pot, X, Y, Z, q1, .2 + .8 * o.grow); }
          const lie = h.phase === 'down' || (h.shards > 0 && h.phase !== 'fall'); if (lie !== o.vis) { o.vis = lie; show(o.sh, lie); if (lie) put(o.sh, h.x, 0, h.z, yaw(h.shards || 0)); }
          if (h.phase === 'warn') dot(3, h.x, .035, h.z, .3 + .25 * clamp(u / 1.25, 0, 1), 0, 0, 0, .5 * clamp(u / .9, 0, 1)); else if (h.phase === 'fall') dot(3, h.x, .035, h.z, .55 - .1 * clamp(u / .42, 0, 1), 0, 0, 0, .5 + .3 * clamp(u / .42, 0, 1));
        }
      }
    }
    update(0, 0, null);
    return { group, update, dispose() { for (const g of dead) g.dispose(); batch?.dispose(); sg.dispose(); group.clear(); } };
  }
  return { build, mats };
}
