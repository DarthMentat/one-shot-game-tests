// Plays the game through the very same input struct a human produces: {mx,mz,attack,dash,pulse,repair}. Reads the world, never writes to it.
import { RNG, clamp, damp, angDiff, TAU } from './data.js';
const dir = (x, z) => Math.atan2(x, z), sin = Math.sin, cos = Math.cos, hyp = Math.hypot;
const NAME = { walker: 'combat walker', drone: 'attack drone', support: 'support machine', bit: 'attack unit', boss: 'heavy assault machine' };
const small = e => e.kind === 'drone' || e.kind === 'bit';
export class Autopilot {
  constructor(sim) { this.sim = sim; this.goal = null; this.rng = new RNG(1); this.lastProgress = 0; this.stuck = 0; this.log = null; }
  reset(seed) { const r = this.rng = new RNG(seed ^ 0x51ed27); this.tr = { dodge: r.range(.25, .6), rush: r.range(0, 1), melee: r.range(.25, .6), pulse: r.range(.5, 1), cover: r.range(.35, .75), range: r.range(4.2, 6) }; this.mx = this.mz = this.wx = this.wz = 0; }
  onLevel() { this.goal = null; this.path = null; this.black = new Map(); this.sides = new Map(); this.lastProgress = this.sim.t; this.react = new Map(); this.pickT = 0; this.pulsed = 0; this.target = null; this.press = 0; this.best = 1e9; this.wob = this.rng.range(0, 9); this.mode = 'gun'; this.modeT = 0; this.side = 1; this.sideT = 0; this.coverCd = this.rng.range(3, 8); this.hop = 3; }
  handover() { this.goal = null; this.path = null; this.target = null; this.lastProgress = this.sim.t; this.mx = this.mz = 0; this.react.clear(); }
  get label() { return this.goal ? this.goal.label : 'survey'; }

  think(dt) {
    const s = this.sim, p = s.player, n = s.nav, inp = this.inp ||= {}; inp.mx = inp.mz = 0; inp.attack = inp.dash = inp.pulse = inp.repair = false; this.dt = dt; this.press -= dt; this.pickT -= dt; this.modeT -= dt; this.sideT -= dt; this.coverCd -= dt; this.hop -= dt;
    if (this.react.size > 90) this.react.clear();
    if (!this.valid(this.goal)) this.goal = null;
    if (!this.goal || this.pickT <= 0) { this.pickT = .2; this.choose(); }
    // watchdog: nothing achieved for 6 s -> drop this goal for a while and take another one
    if (s.t - this.lastProgress > 6) { this.lastProgress = s.t; this.stuck++; if (this.log) this.log(`watchdog D${s.district} goal=${this.label} at ${p.x.toFixed(1)},${p.z.toFixed(1)} state=${p.state}`); if (this.goal) this.black.set(this.goal.key, s.t + 9); this.goal = null; this.target = null; this.path = null; this.choose(); if (!this.goal) this.roam(); }
    const hidden = this.goal && this.goal.type === 'cover' && this.exposed(p.x, p.z) === 0; if (p.kits && p.hp <= p.maxHp - 4 && (!s.near(p, 5) || hidden)) inp.repair = true;
    const g = this.goal; let wx, wz;
    if (!this.reflex(inp)) {
      if (g && g.type === 'fight') this.fight(g.e, inp); else if (g) this.travel(g, inp);
      wx = this.wx; wz = this.wz;
      // never stroll onto a live hazard; if it lies on the only route, wait for the gap
      this.cross = (this.cross || 0) - dt; const H = n.hazard(p.x, p.z);
      if ((wx || wz) && !H && this.cross <= 0) { const a = dir(wx, wz), x = p.x + sin(a) * .85, z = p.z + cos(a) * .85; if (n.hazard(x, z)) { this.sim.stat('avoidHazard', dt); const P = this.path, must = P && P.length && !(g && g.type === 'fight') && n.walkable(p.x, p.z, P[0][0], P[0][1], false) && !n.walkable(p.x, p.z, P[0][0], P[0][1]);
        if (must) { if (this.hazardOpen(x, z)) this.cross = 1.1; else wx = wz = 0; } else { let ok = false; for (const o of [.6, -.6, 1.1, -1.1, 1.6, -1.6, 2.2, -2.2]) { const X = p.x + sin(a + o) * .95, Z = p.z + cos(a + o) * .95; if (!n.hazard(X, Z) && n.walkable(p.x, p.z, X, Z)) { wx = sin(a + o); wz = cos(a + o); ok = true; break; } } if (!ok) wx = wz = 0; } } }
      else if (H && !(wx || wz)) { const a = this.escape(null, 1.6, true); if (a !== null) { wx = sin(a); wz = cos(a); } }
      this.mx = damp(this.mx, wx, 14, dt); this.mz = damp(this.mz, wz, 14, dt);
    } else { this.mx = damp(this.mx, this.wx, 40, dt); this.mz = damp(this.mz, this.wz, 40, dt); }
    // keep shooting at whatever the guns are tracking while moving with a purpose
    if (!inp.attack && s.target && g && g.type !== 'fight' && p.state !== 'use' && this.press <= 0) this.shootAt(s.target, inp);
    if (hyp(this.mx, this.mz) < .06) this.mx = this.mz = 0;
    if (!inp.dash) { inp.mx = this.mx; inp.mz = this.mz; } else { inp.mx = this.wx; inp.mz = this.wz; }
    this.wx = this.wz = 0; return inp;
  }

  // ---------------------------------------------------------------- goals
  valid(g) {
    if (!g) return false; const s = this.sim, L = s.level, p = s.player;
    switch (g.type) { case 'fight': return !g.e.dead && g.e.state !== 'dying' && s.enemies.includes(g.e); case 'pickup': return !g.q.dead; case 'supply': return !g.q.used || p.act === g.q; case 'key': return L.key && !L.key.taken; case 'explore': return !(s.visited.has(g.area.id) && this.inside(g.area, 1.6)); case 'station': return p.act === g.q || !!s.canBuy() || (!g.q.healed && p.hp < p.maxHp); case 'exit': case 'ship': return true; case 'barricade': return !g.D.broken; case 'cover': return s.t < g.until; case 'roam': return hyp(g.x - p.x, g.z - p.z) > .6; } return false;
  }
  inside(r, m) { const p = this.sim.player; return p.x > r.x0 + m && p.x < r.x1 - m && p.z > r.z0 + m && p.z < r.z1 - m; }
  isBlack(k) { const t = this.black.get(k); return t !== undefined && t > this.sim.t; }
  /** how many armed machines can see this spot */
  exposed(x, z) { let k = 0; for (const e of this.sim.enemies) if (e.aware && !e.dead && !small(e) && hyp(e.x - x, e.z - z) < 11 && this.sim.nav.sees(e.x, e.z, x, z)) k++; return k; }
  threat() {
    const s = this.sim, p = s.player; let best = null, bs = 1e9; for (const e of s.enemies) { if (e.dead || !e.aware || e.state === 'dying' || this.isBlack('f' + e.id)) continue; const d = hyp(e.x - p.x, e.z - p.z), see = s.nav.sees(p.x, p.z, e.x, e.z); if (d > (e.kind === 'boss' ? 18 : 10) || (!see && d > 5.5)) continue;
      let v = d - (e.kind === 'boss' ? 1 : 0) + (see ? 0 : 3.5) + Math.abs(angDiff(p.aim, dir(e.x - p.x, e.z - p.z))) * .4; if (/[wW]ind|dart/.test(e.state)) v -= 1; if (e.kind === 'support') v -= .8; if (e.state === 'recoil') v += .6; if (e.hp <= 2) v -= .6; if (e === this.target) v -= 1.4; if (e === s.target) v -= .7; if (e.kind === 'boss' && s.enemies.length > 1) v += 2; if (v < bs) { bs = v; best = e; } } return best;
  }
  takeCover(why, R1 = 5) { const s = this.sim, p = s.player, n = s.nav; let b = null, bs = 1e9; for (let i = 0; i < 40; i++) { const a = this.rng.range(0, TAU), r = this.rng.range(.9, R1), x = p.x + sin(a) * r, z = p.z + cos(a) * r, k = n.idx(x, z); if (n.blk[k] || n.cost[k] >= 40 || !n.walkable(p.x, p.z, x, z)) continue; const ex = this.exposed(x, z); if (ex) continue; const v = r; if (v < bs) { bs = v; b = [x, z]; } } if (!b) return false; this.coverCd = this.rng.range(7, 13); this.set({ type: 'cover', key: 'cover', label: 'take cover' + why, x: b[0], z: b[1], until: s.t + this.rng.range(1.8, 2.8) }); s.stat('cover'); return true; }
  choose() {
    const s = this.sim, p = s.player, L = s.level, g = this.goal, t = this.threat(); if (g && g.type === 'cover') return;
    const want = q => q.kind === 'kit' && p.kits < 3 && (p.hp < p.maxHp * .7 || p.kits < 2);
    if (t) {
      if (p.hp <= p.maxHp * .4) { const m = p.kits ? null : s.pickups.find(q => q.kind === 'kit' && !q.dead && hyp(q.x - p.x, q.z - p.z) < 8 && s.nav.sees(p.x, p.z, q.x, q.z)); if (m && !this.isBlack('p' + m.id)) { this.set({ type: 'pickup', q: m, key: 'p' + m.id, label: 'grab repair kit' }); return; } }
      if (this.coverCd <= 0 && this.exposed(p.x, p.z) && ((p.hp <= p.maxHp - 4 && p.kits) || this.exposed(p.x, p.z) > 1 || this.rng.chance(.03 * this.tr.cover)) && this.takeCover(p.kits && p.hp <= p.maxHp - 4 ? ' and repair' : '')) return;
      if (!g || g.type !== 'fight' || g.e !== t) this.set({ type: 'fight', e: t, key: 'f' + t.id, label: 'destroy ' + NAME[t.kind] }); this.target = t; return;
    }
    this.target = null; if (g && g.type !== 'fight' && g.type !== 'roam') { if (g.type === 'pickup' || s.pickups.length === 0) return; const c = this.loot(6); if (!c || c === g.q || hyp(c.x - p.x, c.z - p.z) > 3.8) return; }
    const C = []; const add = (o, x, z, k, b) => { if (this.isBlack(o.key)) return; o.x = x; o.z = z; o.v = hyp(x - p.x, z - p.z) * k + b; C.push(o); };
    const late = s.levelTime > 70 + 25 * (1 - this.tr.rush), S = s.ship; if (S) add({ type: 'ship', key: 'ship', label: S.phase === 'landed' ? 'board evacuation dropship' : 'hold the evacuation zone' }, S.ux, S.uz, .3, 2);
    for (const q of s.pickups) if (want(q) && !q.dead) add({ type: 'pickup', q, key: 'p' + q.id, label: 'grab repair kit' }, q.x, q.z, .35, -3);
    const c = this.loot(7.5); if (c) add({ type: 'pickup', q: c, key: 'p' + c.id, label: 'collect salvage' }, c.x, c.z, .5, -2);
    if (L.key && !L.key.taken && s.visited.has(L.key.area)) add({ type: 'key', key: 'key', label: 'take security access module' }, L.key.x, L.key.z, .45, 0);
    for (const q of L.props) if (q.kind === 'supply' && !q.used && s.visited.has(q.area) && (!late || s.area === q.area)) add({ type: 'supply', q, key: 'l' + q.id, label: 'open supply container' }, q.use[0], q.use[1], .5, 0);
    for (const q of L.props) if (q.kind === 'station' && s.visited.has(q.area) && (s.canBuy() || (!q.healed && p.hp < p.maxHp - 1))) add({ type: 'station', q, key: 'st', label: 'use field maintenance station' }, q.use[0], q.use[1], .5, p.hasKey ? -1 : 2);
    for (const e of s.enemies) if (e.aware && !e.dead && hyp(e.x - p.x, e.z - p.z) < 22 && !(s.boss && e.kind === 'boss' && !s.visited.has(e.area))) add({ type: 'fight', e, key: 'f' + e.id, label: 'hunt ' + NAME[e.kind] }, e.x, e.z, .7, late ? 20 : 4);
    for (const r of L.areas) if (!s.visited.has(r.id)) { const ex = r.id === L.exitArea; if (p.hasKey && !ex && !r.anchorsOnly && (late || this.tr.rush > .5)) continue; add({ type: 'explore', area: r, key: 'r' + r.id, label: ex ? (L.pad ? 'reach the evacuation zone' : 'reach the district checkpoint') : 'explore next city block' }, r.cx, r.cz, .8, ex ? (p.hasKey ? 3 : 16) : 4); }
    const D = L.doors.find(d => d.kind === 'gate'); if (D && p.hasKey && (D.exit ? s.visited.has(L.exitArea) : D.locked)) { const q = this.before(D, 1.15); add({ type: 'exit', D, key: 'exit', label: D.locked ? 'unlock security checkpoint' : 'advance to next district' }, q[0], q[1], D.exit ? .4 : .8, D.exit ? 9 : 4); }
    for (const d of L.doors) if (d.kind === 'barricade' && !d.broken) { const q = this.before(d, 3); add({ type: 'barricade', D: d, key: 'b' + d.id, label: 'clear the barricade' }, q[0], q[1], .8, 6); }
    C.sort((a, b) => a.v - b.v); let best = null, bv = 1e9, tried = 0; // refine the best few with true path length
    for (const o of C) { if (tried >= 5 && best) break; if (tried++ > 12) break; const P = s.nav.path(p.x, p.z, o.x, o.z); if (!P) { this.black.set(o.key, s.t + 2.5); continue; } const v = o.v + s.nav.len * .35; if (v < bv) { bv = v; best = o; } }
    if (best) this.set(best); else if (!g) this.roam();
  }
  /** a standing point in front of a gate or barricade, on the side that can be reached */
  before(d, k) { const p = this.sim.player, n = this.sim.nav; if (d.exit) return d.axis === 'x' ? [d.x, d.z + k] : [d.x + k, d.z]; const a = d.axis === 'x' ? [[d.x, d.z + k], [d.x, d.z - k]] : [[d.x + k, d.z], [d.x - k, d.z]]; const c = this.sides.get(d.id); const len = q => n.path(p.x, p.z, q[0], q[1]) ? n.len : 1e9, l0 = len(a[0]) - (c === 0 ? 5 : 0), l1 = len(a[1]) - (c === 1 ? 5 : 0), i = l0 <= l1 ? 0 : 1; this.sides.set(d.id, i); return a[i]; }
  loot(R) { const s = this.sim, p = s.player; let b = null, bd = R; for (const q of s.pickups) { if (q.kind === 'kit' && p.kits >= 3) continue; if (q.t < .5 || q.pulled || this.isBlack('p' + q.id)) continue; const d = hyp(q.x - p.x, q.z - p.z); if (d < bd && s.nav.sees(p.x, p.z, q.x, q.z)) { bd = d; b = q; } } return b; }
  roam() { const s = this.sim, L = s.level, rs = L.areas.filter(r => s.visited.has(r.id)), r = this.rng.pick(rs.length ? rs : L.areas); for (let i = 0; i < 20; i++) { const x = this.rng.range(r.x0 + 1, r.x1 - 1), z = this.rng.range(r.z0 + 1, r.z1 - 1); if (!s.nav.blk[s.nav.idx(x, z)] && !s.nav.hazard(x, z)) { this.set({ type: 'roam', key: 'roam', label: 'patrol', x, z }); return; } } }
  set(g) { if (this.goal && this.goal.key === g.key) { Object.assign(this.goal, g); return; } this.goal = g; this.path = null; this.best = 1e9; }
  hazardOpen(x, z) { for (const h of this.sim.level.hazards) { if (h.kind === 'turret') continue; if (x > h.x0 - .8 && x < h.x1 + .8 && z > h.z0 - .8 && z < h.z1 + .8) { const T = h.kind === 'plate' ? [2.4, 4.8] : [2.4, 5], c = h.t % T[1]; return c < T[0] - .7; } } return true; }

  // ---------------------------------------------------------------- moving
  go(x, z, stop = .12) {
    const s = this.sim, p = s.player, n = s.nav, d = hyp(x - p.x, z - p.z); if (d < stop) return true;
    this.rp = (this.rp || 0) - this.dt; if (!this.path || this.rp <= 0 || hyp(this.px - x, this.pz - z) > .9) { this.path = n.path(p.x, p.z, x, z); this.rp = .45; this.px = x; this.pz = z; if (this.path) { this.path.push([x, z]); const l = this.path.length; if (l > 1 && hyp(this.path[l - 2][0] - x, this.path[l - 2][1] - z) < .5) this.path.splice(l - 2, 1); } }
    const P = this.path; let tx = x, tz = z; if (P) { while (P.length > 1 && (hyp(P[0][0] - p.x, P[0][1] - p.z) < .3 || n.walkable(p.x, p.z, P[1][0], P[1][1]))) P.shift(); tx = P[0][0]; tz = P[0][1]; let rem = hyp(tx - p.x, tz - p.z); for (let i = 1; i < P.length; i++) rem += hyp(P[i][0] - P[i - 1][0], P[i][1] - P[i - 1][1]); this.rem = rem; if (rem < this.best - .7) { this.best = rem; if (this.goal && this.goal.type !== 'fight') this.lastProgress = s.t; } }
    const dx = tx - p.x, dz = tz - p.z, l = hyp(dx, dz) || 1; let k = 1; if (P && P.length <= 1 && l < .6) k = clamp(l / .6, .35, 1); const w = l > 2.5 ? sin(s.t * 1.7 + this.wob) * .07 : 0; // tiny human sway on long legs
    this.wx = (dx / l + dz / l * w) * k; this.wz = (dz / l - dx / l * w) * k; return false;
  }
  travel(g, inp) {
    const s = this.sim, p = s.player; if (p.state === 'use' || p.state === 'repair') { return; }
    switch (g.type) {
      case 'pickup': this.go(g.q.x, g.q.z, .1); break; case 'key': this.go(s.level.key.x, s.level.key.z, .1); break;
      case 'supply': case 'station': this.go(g.q.use[0], g.q.use[1], .2); break;
      case 'cover': if (this.go(g.x, g.z, .25)) { this.lastProgress = Math.max(this.lastProgress, s.t - 3); if (p.hp > p.maxHp - 4 || !p.kits) g.until = Math.min(g.until, s.t + .9); } break;
      case 'explore': this.go(g.area.cx, g.area.cz, .5); break; case 'roam': this.go(g.x, g.z, .3); break;
      case 'ship': { const S = s.ship; if (S.phase === 'inbound') { this.lastProgress = Math.max(this.lastProgress, s.t - 2); const a = s.t * .25 + this.wob; this.go(S.x + sin(a) * 4.6, S.z + cos(a) * 4.6, .5); } else { g.label = 'board evacuation dropship'; this.go(S.ux, S.uz, .15); } break; }
      case 'barricade': { const D = g.D, d = hyp(D.x - p.x, D.z - p.z); if (d > 3.6 || s.target !== D) this.go(g.x, g.z, .2); else if (this.tr.melee > .42 && d > 1.4) { this.wx = (D.x - p.x) / d; this.wz = (D.z - p.z) / d; } if (s.target === D && this.press <= 0) this.shootAt(D, inp); break; }
      case 'exit': { const D = g.D; if (D.locked) this.go(g.x, g.z, .15); else if (D.open < .75) this.go(g.x, g.z, .2); else { g.label = 'advance to next district'; if (!D.exit) { this.goal = null; return; } const z = D.axis === 'x', lat = z ? Math.abs(p.x - D.x) : Math.abs(p.z - D.z), past = z ? p.z < D.z + .5 : p.x < D.x + .5; if (lat > .9 && !past) this.go(g.x, g.z, .1); else { const cx = z ? D.x : D.x - 3, cz = z ? D.z - 3 : D.z, dx = cx - p.x, dz = cz - p.z, l = hyp(dx, dz) || 1; this.wx = dx / l; this.wz = dz / l; } } break; }
    }
    // a thruster hop now and then on a long clear leg, the way a player covers open ground
    if (this.hop <= 0 && p.dashCd <= 0 && p.state === 'move' && this.path && this.path.length && (this.wx || this.wz)) { const a = dir(this.wx, this.wz); if (hyp(this.path[0][0] - p.x, this.path[0][1] - p.z) > 5 && s.nav.walkable(p.x, p.z, p.x + sin(a) * 4, p.z + cos(a) * 4)) { inp.dash = true; this.hop = this.rng.range(5, 11); } }
  }
  escape(pref, R = 2.6, anyway) {
    const s = this.sim, p = s.player, n = s.nav; let b = null, bs = -1e9; for (let i = 0; i < 16; i++) { const a = i / 16 * TAU, x = p.x + sin(a) * R, z = p.z + cos(a) * R; if (!n.walkable(p.x, p.z, x, z, !anyway) || (anyway && n.hazard(x, z))) continue; let v = pref === null ? 0 : cos(angDiff(a, pref)) * 1.5; for (const e of s.enemies) if (e.aware && !e.dead) v -= clamp(2.2 - (hyp(e.x - x, e.z - z) - e.r), 0, 2.2) * .7; for (const t of s.telegraphs) if (this.inTele(t, x, z, .6)) v -= 4; if (v > bs) { bs = v; b = a; } } return b;
  }
  inTele(t, x, z, m) { if (t.kind === 'circle') return hyp(t.x - x, t.z - z) < t.r + m; const dx = t.x2 - t.x, dz = t.z2 - t.z, l = hyp(dx, dz) || 1, u = ((x - t.x) * dx + (z - t.z) * dz) / l; return u > -.5 && u < l + .5 && Math.abs((x - t.x) * dz - (z - t.z) * dx) / l < t.r + .5 + m * .4; }
  roll(inp, a) { this.wx = sin(a); this.wz = cos(a); inp.dash = true; return true; }
  decide(key, prob) { let r = this.react.get(key); if (r === undefined) { r = this.rng.chance(prob) ? this.rng.range(.13, .26) : -1; this.react.set(key, r); } return r; }

  // ---------------------------------------------------------------- reactions to telegraphed attacks (with human-like misses)
  reflex(inp) {
    const s = this.sim, p = s.player; if (p.state === 'dash' || p.state === 'hurt' || p.invuln > .45) return false; const ready = p.dashCd <= 0;
    for (const t of s.telegraphs) if (this.inTele(t, p.x, p.z, .25)) {
      const left = t.dur - t.t; if (t.t < .2 + .15 * (1 - this.tr.dodge)) continue; const L = hyp(t.x2 - t.x, t.z2 - t.z) || 1; let pref = null; if (t.kind === 'circle') pref = dir(p.x - t.x, p.z - t.z); else { const c = (p.x - t.x) * (t.z2 - t.z) - (p.z - t.z) * (t.x2 - t.x), sg = c >= 0 ? 1 : -1; pref = dir((t.z2 - t.z) / L * sg, -(t.x2 - t.x) / L * sg); }
      const r = this.decide('t' + t.id, this.tr.dodge + .08); if (r < 0) continue; if (t.kind === 'line' && t.p < .7) continue; // the shooter still tracks: moving early is pointless
      const out = t.kind === 'circle' ? Math.max(.1, t.r + .6 - hyp(t.x - p.x, t.z - p.z)) : t.r + .7, a = this.escape(pref); if (a === null) continue; if (ready && (left < r + .12 || out / 3.4 > left)) return this.roll(inp, a); this.wx = sin(a); this.wz = cos(a); if (s.target) this.shootAt(s.target, inp); return true;
    }
    const B = s.boss; if (B && B.state === 'charge') { const dx = p.x - B.x, dz = p.z - B.z, d = hyp(dx, dz); if (d < 5 && Math.abs(angDiff(B.ca, dir(dx, dz))) < .75 && ready && this.decide('c' + B.id + s.t.toFixed(0), this.tr.dodge) > 0) { const c = sin(B.ca) * dz - cos(B.ca) * dx, a = this.escape(B.ca + (c > 0 ? -1.57 : 1.57)); if (a !== null) return this.roll(inp, a); } }
    if (B && (B.state === 'beam' || (B.state === 'beamWind' && B.p > .5))) { const dx = p.x - B.x, dz = p.z - B.z, d = hyp(dx, dz), rel = angDiff(B.beamA, dir(dx, dz)) * B.sw; if (d < 13 && rel > -.12 && rel < 1.5 && s.nav.sees(B.x, B.z, p.x, p.z)) { const tan = dir(dx, dz) - B.sw * 1.57; if (B.state === 'beam' && rel < .42 && ready && this.decide('b' + (s.t - B.t).toFixed(1), this.tr.dodge + .15) > 0) return this.roll(inp, tan); if (rel > .5) { const a = this.escape(dir(dx, dz) + B.sw * 1.2); if (a !== null) { this.wx = sin(a); this.wz = cos(a); if (s.target) this.shootAt(s.target, inp); return true; } } } }
    for (const q of s.projectiles) if (q.owner !== 'player' && !q.G && ready) { const dx = p.x - q.x, dz = p.z - q.z, sp = hyp(q.vx, q.vz), u = (dx * q.vx + dz * q.vz) / sp, off = Math.abs(dx * q.vz - dz * q.vx) / sp; if (u > .4 && u < 3.4 && off < .55) { const r = this.decide('q' + q.id, q.kind === 'shell' ? this.tr.dodge * .75 : this.tr.dodge * .28); if (r > 0) { const c = dx * q.vz - dz * q.vx, a = this.escape(dir(q.vz * (c >= 0 ? 1 : -1), -q.vx * (c >= 0 ? 1 : -1))); if (a !== null) return this.roll(inp, a); } } }
    for (const e of s.enemies) {
      if (!e.aware || e.dead) continue; const dx = e.x - p.x, dz = e.z - p.z, d = hyp(dx, dz), left = e.dur - e.t;
      if (e.state === 'windup' && d < 2.8) { const r = this.decide('w' + e.id + ':' + (s.t - e.t).toFixed(1), this.tr.dodge); if (r > 0 && ready && left < r + .06 && Math.abs(angDiff(e.face, dir(-dx, -dz))) < 1.1) { const a = this.escape(dir(-dx, -dz) + (e.id % 2 ? 1.3 : -1.3)); if (a !== null) return this.roll(inp, a); } }
      else if (e.state === 'dart' && e.p > .36 && d < 3.4) { const r = this.decide('d' + e.id + ':' + (s.t - e.t).toFixed(1), .3); if (r > 0 && ready && d < 2.6) { const a = this.escape(dir(-dx, -dz) + 1.4 * (e.id % 2 ? 1 : -1)); if (a !== null) return this.roll(inp, a); } else if (d - e.r < 1.9 && p.state === 'move') { this.wx = dx / d * .4; this.wz = dz / d * .4; inp.attack = true; return true; } }
    } return false;
  }
  /** pull the trigger when the guns are on target (a human also waits for the torso to come round) */
  shootAt(t, inp) { const p = this.sim.player; if (this.press > 0 || p.gunCd > 0 || p.burst > 0) return; if (Math.abs(angDiff(p.aim, dir(t.x - p.x, t.z - p.z))) < .3) { inp.attack = true; this.press = this.rng.range(.03, .14); } }
  fight(e, inp) {
    const s = this.sim, p = s.player, n = s.nav, dx = e.x - p.x, dz = e.z - p.z, d = hyp(dx, dz) || .01, gap = d - e.r - p.r, see = n.sees(p.x, p.z, e.x, e.z), a = dir(dx, dz), T = s.target, st = p.state, weak = p.hp <= p.maxHp * .3;
    let swarm = 0; for (const q of s.enemies) if (q.aware && !q.dead && small(q) && q.state !== 'recoil' && hyp(q.x - p.x, q.z - p.z) - q.r < 3.5 + p.upg.light * .4) swarm++;
    if (p.pulseCd <= 0 && swarm && st !== 'attack' && (swarm >= 3 || (!this.pulsed && s.levelTime > 2) || (swarm >= 2 && this.rng.chance(this.dt * 2.4 * this.tr.pulse)))) { inp.pulse = true; this.pulsed++; return; }
    // range or blade? picked for a few seconds at a time
    if (this.modeT <= 0) { this.modeT = this.rng.range(2.4, 4.6); const m = small(e) ? .25 : e.kind === 'support' ? .75 : e.kind === 'boss' ? .22 : this.tr.melee + .15; this.mode = !weak && this.rng.chance(m) ? 'blade' : 'gun'; }
    let blade = this.mode === 'blade' || (e.state === 'stunned' && !weak) || (e.blocking && !weak) || (e.state === 'recoil' && d < 4.5); if (e.kind === 'boss' && /slamWind|charge/.test(e.state)) blade = false;
    if (T && gap < 1.3 && T === e && see) blade = true; // it is already on us: cut it down
    if (st === 'attack') { if (p.p > .52 && this.press <= 0 && gap < 1.7) { const stop = p.combo === 3 || (weak && p.combo === 2); if (!stop || this.rng.chance(.3)) { inp.attack = true; this.press = .1; } else { this.press = .3; if (this.rng.chance(.5)) { this.mode = 'gun'; this.modeT = this.rng.range(1.2, 2.4); } } } this.wx = dx / d * .6; this.wz = dz / d * .6; return; }
    if (T && T !== e && st === 'move') { const g2 = hyp(T.x - p.x, T.z - p.z) - (T.r || .5) - p.r; if (g2 < 1.1 && this.press <= 0) { inp.attack = true; this.press = .1; } }
    if (blade && see) {
      if (gap < 1.15) { this.path = null; if (st === 'move' && this.press <= 0) { inp.attack = true; this.press = .1; } this.wx = dx / d * (gap > .4 ? .7 : .1); this.wz = dz / d * (gap > .4 ? .7 : .1); return; }
      if (T) this.shootAt(T, inp); if (gap > 3 && gap < 5.5 && p.dashCd <= 0 && n.walkable(p.x, p.z, e.x, e.z) && this.rng.chance(this.dt * 1.2)) { this.wx = dx / d; this.wz = dz / d; inp.dash = true; return; }
      if (n.walkable(p.x, p.z, e.x, e.z) && d < 7) { this.path = null; this.wx = dx / d; this.wz = dz / d; } else this.go(e.x, e.z, .4); return;
    }
    if (T) this.shootAt(T, inp);
    if (!see || d > 8.6) { this.go(e.x, e.z, .5); return; }
    // circle-strafe at gun range, reversing when blocked
    this.path = null; const want = e.kind === 'boss' ? Math.max(5.2, this.tr.range) : small(e) ? 3.6 : this.tr.range; if (this.sideT <= 0) { this.sideT = this.rng.range(1.1, 2.8); if (this.rng.chance(.55)) this.side *= -1; }
    for (let k = 0; k < 2; k++) { const rad = clamp((d - want) * .9, -1, 1), nx = dx / d, nz = dz / d; let vx = nx * rad + nz * this.side * .9, vz = nz * rad - nx * this.side * .9; const l = Math.max(.8, hyp(vx, vz)); vx /= l; vz /= l; if (n.walkable(p.x, p.z, p.x + vx * 1.1, p.z + vz * 1.1)) { this.wx = vx * .85; this.wz = vz * .85; return; } this.side *= -1; this.sideT = this.rng.range(.8, 1.8); }
    const b = this.escape(a + Math.PI * .5 * this.side, 1.6); if (b !== null) { this.wx = sin(b) * .8; this.wz = cos(b) * .8; }
  }
}
