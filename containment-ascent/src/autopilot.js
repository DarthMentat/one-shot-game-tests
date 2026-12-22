// Plays the game through the very same input struct a human produces: {mx,mz,attack,dodge,flare}. Reads the world, never writes to it.
import { RNG, clamp, damp, angDiff, TAU } from './data.js';
const dir = (x, z) => Math.atan2(x, z);
export class Autopilot {
  constructor(sim) { this.sim = sim; this.goal = null; this.rng = new RNG(1); this.lastProgress = 0; this.stuck = 0; this.log = null; }
  reset(seed) { const r = this.rng = new RNG(seed ^ 0x51ed27); this.tr = { dodge: r.range(.3, .75), reset: r.range(.2, .5), loot: r.range(.5, 1), rush: r.range(0, 1), flare: r.range(.5, 1) }; this.mx = this.mz = 0; this.wx = this.wz = 0; }
  onLevel() { this.goal = null; this.path = null; this.black = new Map(); this.lastProgress = this.sim.t; this.react = new Map(); this.pickT = 0; this.strafe = 0; this.flared = 0; this.target = null; this.press = 0; this.best = 1e9; this.wob = this.rng.range(0, 9); this.home = null; }
  handover() { this.goal = null; this.path = null; this.target = null; this.lastProgress = this.sim.t; this.mx = this.mz = 0; this.react.clear(); }
  get label() { return this.goal ? this.goal.label : 'survey'; }

  think(dt) {
    const s = this.sim, p = s.player, inp = this.inp ||= {}; inp.mx = inp.mz = 0; inp.attack = inp.dodge = inp.flare = false; this.dt = dt; this.press -= dt; this.strafe -= dt; this.pickT -= dt;
    if (this.react.size > 80) this.react.clear();
    if (!this.valid(this.goal)) { this.goal = null; }
    if (!this.goal || this.pickT <= 0) { this.pickT = .2; this.choose(); }
    // watchdog: nothing achieved for 6 s -> drop this goal for a while and take another one
    if (s.t - this.lastProgress > 6) { this.lastProgress = s.t; this.stuck++; if (this.log) this.log(`watchdog L${s.floor} goal=${this.label} at ${p.x.toFixed(1)},${p.z.toFixed(1)} state=${p.state}`); if (this.goal) this.black.set(this.goal.key, s.t + 9); this.goal = null; this.target = null; this.path = null; this.choose(); if (!this.goal) this.roam(); }
    if (p.meds && p.hp <= p.maxHp - 3 && !s.near(p, 5)) inp.inject = true; else inp.inject = false;
    const g = this.goal; let wx = 0, wz = 0;
    if (!this.reflex(inp)) {
      if (g && g.type === 'fight') this.fight(g.e, inp); else if (g) this.travel(g);
      wx = this.wx; wz = this.wz;
      // never stroll onto live hazards
      this.cross = (this.cross || 0) - dt; const must = this.path && this.path.length && !(g && g.type === 'fight') && s.nav.walkable(p.x, p.z, this.path[0][0], this.path[0][1], false) && !s.nav.walkable(p.x, p.z, this.path[0][0], this.path[0][1]);
      if (must && !s.nav.hazard(p.x, p.z) && this.cross <= 0) { const a = dir(wx, wz), x = p.x + Math.sin(a) * .9, z = p.z + Math.cos(a) * .9; if (s.nav.hazard(x, z)) { if (this.hazardOpen(x, z)) this.cross = .7; else { wx = wz = 0; } } }
      if ((wx || wz) && this.cross <= 0 && !s.nav.hazard(p.x, p.z)) { const a = dir(wx, wz); if (s.nav.hazard(p.x + Math.sin(a) * .75, p.z + Math.cos(a) * .75)) { for (const o of [.6, -.6, 1.1, -1.1, 1.6, -1.6, 2.2, -2.2]) if (!s.nav.hazard(p.x + Math.sin(a + o) * .8, p.z + Math.cos(a + o) * .8) && s.nav.walkable(p.x, p.z, p.x + Math.sin(a + o) * .8, p.z + Math.cos(a + o) * .8)) { wx = Math.sin(a + o); wz = Math.cos(a + o); break; } } }
      this.mx = damp(this.mx, wx, 17, dt); this.mz = damp(this.mz, wz, 17, dt);
    } else { this.mx = damp(this.mx, this.wx, 40, dt); this.mz = damp(this.mz, this.wz, 40, dt); }
    if (Math.hypot(this.mx, this.mz) < .06) this.mx = this.mz = 0;
    if (!inp.dodge) { inp.mx = this.mx; inp.mz = this.mz; } else { inp.mx = this.wx; inp.mz = this.wz; }
    this.wx = this.wz = 0; return inp;
  }

  // ---------------------------------------------------------------- goals
  valid(g) {
    if (!g) return false; const s = this.sim, L = s.level;
    switch (g.type) { case 'fight': return !g.e.dead && g.e.state !== 'dying' && s.enemies.includes(g.e); case 'pickup': return !g.q.dead; case 'locker': return !g.q.used; case 'key': return L.key && !L.key.taken; case 'explore': return !(s.visited.has(g.room.id) && s.nav.L.rooms[g.room.id] && this.inside(g.room, 1.2)); case 'station': return s.player.act === g.q || !!s.canBuy() || (!g.q.healed && s.player.hp < s.player.maxHp); case 'exit': return true; case 'roam': return Math.hypot(g.x - s.player.x, g.z - s.player.z) > .5; } return false;
  }
  inside(r, m) { const p = this.sim.player; return p.x > r.x0 + m && p.x < r.x1 - m && p.z > r.z0 + m && p.z < r.z1 - m; }
  isBlack(k) { const t = this.black.get(k); return t !== undefined && t > this.sim.t; }
  threat() {
    const s = this.sim, p = s.player; let best = null, bs = 1e9; for (const e of s.enemies) { if (e.dead || !e.aware || e.state === 'dying' || this.isBlack('f' + e.id)) continue; const d = Math.hypot(e.x - p.x, e.z - p.z), see = s.nav.sees(p.x, p.z, e.x, e.z); if (d > (e.kind === 'boss' ? 18 : 9.5) || (!see && d > 5)) continue;
      let v = d - (e.kind === 'boss' ? 1 : 0) + (see ? 0 : 3) + Math.abs(angDiff(p.face, dir(e.x - p.x, e.z - p.z))) * .35; if (/windup|squash|dart/.test(e.state)) v -= 1; if (e.state === 'recoil') v += 1.2; if (e.hp <= 1.5) v -= .4; if (e === this.target) v -= 1.3; if (e.kind === 'boss' && s.enemies.length > 1) v += 1; if (v < bs) { bs = v; best = e; } } return best;
  }
  choose() {
    const s = this.sim, p = s.player, L = s.level, g = this.goal; const t = this.threat();
    const want = (q) => q.kind === 'med' && p.meds < 3 && (p.hp < p.maxHp * .7 || p.meds < 2);
    if (t) { if (p.hp <= 2 && p.meds === 0) { const m = s.pickups.find(q => q.kind === 'med' && p.meds < 3 && !q.dead && Math.hypot(q.x - p.x, q.z - p.z) < 7 && s.nav.sees(p.x, p.z, q.x, q.z)); if (m && !this.isBlack('p' + m.id)) { this.set({ type: 'pickup', q: m, key: 'p' + m.id, label: 'grab medical injector' }); return; } } if (!g || g.type !== 'fight' || g.e !== t) this.set({ type: 'fight', e: t, key: 'f' + t.id, label: 'fight ' + (t.kind === 'boss' ? 'mutated boss' : t.kind === 'subject' ? 'reanimated subject' : t.kind === 'vermin' ? 'predatory vermin' : 'amorphous organism') }); this.target = t; return; }
    this.target = null; if (g && g.type !== 'fight' && g.type !== 'roam') { if (g.type === 'pickup' || s.pickups.length === 0) return; const c = this.loot(5.5); if (!c || c === g.q || Math.hypot(c.x - p.x, c.z - p.z) > 3.4) return; }
    const C = []; const add = (o, x, z, k, b) => { if (this.isBlack(o.key)) return; o.x = x; o.z = z; o.v = Math.hypot(x - p.x, z - p.z) * k + b; C.push(o); };
    const late = s.levelTime > 85 + 25 * (1 - this.tr.rush);
    for (const q of s.pickups) if (want(q) && !q.dead) add({ type: 'pickup', q, key: 'p' + q.id, label: 'grab medical injector' }, q.x, q.z, .35, -3);
    const c = this.loot(7); if (c) add({ type: 'pickup', q: c, key: 'p' + c.id, label: 'collect salvage' }, c.x, c.z, .5, -2);
    if (L.key && !L.key.taken && (s.visited.has(L.key.room))) add({ type: 'key', key: 'key', label: 'take security access card' }, L.key.x, L.key.z, .45, 0);
    for (const q of L.props) if (q.kind === 'locker' && !q.used && s.visited.has(q.room) && (!late || s.room === q.room)) add({ type: 'locker', q, key: 'l' + q.id, label: 'open supply locker' }, q.use[0], q.use[1], .5, 0);
    if (s.visited.has(L.exitRoom)) { const st = L.props.find(q => q.kind === 'station'); if (s.canBuy() || (!st.healed && p.hp < p.maxHp - 1)) add({ type: 'station', q: st, key: 'st', label: 'use equipment station' }, st.use[0], st.use[1], .5, p.hasKey ? -1 : 2); }
    for (const e of s.enemies) if (e.aware && !e.dead && s.visited.has(e.room)) { add({ type: 'fight', e, key: 'f' + e.id, label: 'hunt creature' }, e.x, e.z, .7, late ? 20 : 3); }
    for (const r of L.rooms) if (!s.visited.has(r.id)) { const ex = r.id === L.exitRoom; if (p.hasKey && !ex && (late || this.tr.rush > .55)) continue; add({ type: 'explore', room: r, key: 'r' + r.id, label: ex ? 'reach stairwell sector' : 'explore next laboratory' }, r.cx, r.cz, .8, ex ? (p.hasKey ? 3 : 16) : 4); }
    if (p.hasKey && s.visited.has(L.exitRoom)) { const D = L.doors.find(d => d.kind === 'stair'), S = L.stairwell; add({ type: 'exit', D, key: 'exit', label: D.locked ? 'unlock emergency stairwell' : 'ascend emergency stairwell' }, S.axis === 'z' ? D.x : D.x + .95, S.axis === 'z' ? D.z + .95 : D.z, .4, 9); }
    C.sort((a, b) => a.v - b.v); // refine the best few with true path length
    let best = null, bv = 1e9; for (const o of C.slice(0, 4)) { const P = s.nav.path(p.x, p.z, o.x, o.z); if (!P) { this.black.set(o.key, s.t + 6); continue; } const v = o.v + s.nav.len * .35; if (v < bv) { bv = v; best = o; } }
    if (best) this.set(best); else if (!g) this.roam();
  }
  loot(R) { const s = this.sim, p = s.player; let b = null, bd = R; for (const q of s.pickups) { if (q.kind === 'med' && p.meds >= 3) continue; if (q.t < .5 || q.pulled || this.isBlack('p' + q.id)) continue; const d = Math.hypot(q.x - p.x, q.z - p.z); if (d < bd && s.nav.sees(p.x, p.z, q.x, q.z)) { bd = d; b = q; } } return b; }
  roam() { const s = this.sim, L = s.level, rs = L.rooms.filter(r => s.visited.has(r.id)); const r = this.rng.pick(rs.length ? rs : L.rooms); for (let i = 0; i < 20; i++) { const x = this.rng.range(r.x0 + 1, r.x1 - 1), z = this.rng.range(r.z0 + 1, r.z1 - 1); if (!s.nav.blk[s.nav.idx(x, z)] && !s.nav.hazard(x, z)) { this.set({ type: 'roam', key: 'roam', label: 'patrol', x, z }); return; } } }
  set(g) { if (this.goal && this.goal.key === g.key) { Object.assign(this.goal, g); return; } this.goal = g; this.path = null; this.best = 1e9; }

  /** is this the moment to slip through a live hazard that sits on the only route? */
  hazardOpen(x, z) { for (const h of this.sim.level.hazards) { if (h.kind === 'plate') { if (x > h.x0 - .6 && x < h.x1 + .6 && z > h.z0 - .6 && z < h.z1 + .6 && h.t % 4.6 > 1.7) return false; } else { const q = Math.hypot(h.x - x, h.z - z), l = Math.hypot(h.bx - h.ax, h.bz - h.az), u = (h.t % (2 * l / 2.6)) / (2 * l / 2.6), sg = u < .5 ? 1 : -1, away = ((x - h.x) * (h.bx - h.ax) + (z - h.z) * (h.bz - h.az)) * sg < 0; if (x > Math.min(h.ax, h.bx) - 1.2 && x < Math.max(h.ax, h.bx) + 1.2 && z > Math.min(h.az, h.bz) - 1.2 && z < Math.max(h.az, h.bz) + 1.2 && !(q > 2.4 || (away && q > 1.2))) return false; } } return true; }

  // ---------------------------------------------------------------- moving
  go(x, z, stop = .12, slow = false) {
    const s = this.sim, p = s.player, n = s.nav, d = Math.hypot(x - p.x, z - p.z); if (d < stop) return true;
    this.rp = (this.rp || 0) - this.dt; if (!this.path || this.rp <= 0 || Math.hypot(this.px - x, this.pz - z) > .9) { this.path = n.path(p.x, p.z, x, z); this.rp = .45; this.px = x; this.pz = z; if (this.path) { this.path.push([x, z]); if (this.path.length > 1 && Math.hypot(this.path[this.path.length - 2][0] - x, this.path[this.path.length - 2][1] - z) < .5) this.path.splice(this.path.length - 2, 1); } }
    const P = this.path; let tx = x, tz = z; if (P) { while (P.length > 1 && (Math.hypot(P[0][0] - p.x, P[0][1] - p.z) < .3 || n.walkable(p.x, p.z, P[1][0], P[1][1]))) P.shift(); tx = P[0][0]; tz = P[0][1]; let rem = Math.hypot(tx - p.x, tz - p.z); for (let i = 1; i < P.length; i++) rem += Math.hypot(P[i][0] - P[i - 1][0], P[i][1] - P[i - 1][1]); if (rem < this.best - .7) { this.best = rem; if (this.goal && this.goal.type !== 'fight') this.lastProgress = s.t; } }
    const dx = tx - p.x, dz = tz - p.z, l = Math.hypot(dx, dz) || 1; let k = 1; if (P && P.length <= 1 && l < .5) k = clamp(l / .5, .35, 1); const w = l > 2.5 ? Math.sin(s.t * 1.7 + this.wob) * .07 : 0; // tiny human sway on long legs
    this.wx = (dx / l + dz / l * w) * k; this.wz = (dz / l - dx / l * w) * k; return false;
  }
  travel(g) {
    const s = this.sim, p = s.player; if (p.state === 'use' || p.state === 'inject') return;
    switch (g.type) {
      case 'pickup': this.go(g.q.x, g.q.z, .1); break; case 'key': this.go(s.level.key.x, s.level.key.z, .1); break;
      case 'locker': case 'station': this.go(g.q.use[0], g.q.use[1], .2); break;
      case 'explore': this.go(g.room.cx, g.room.cz, .5); break; case 'roam': this.go(g.x, g.z, .3); break;
      case 'exit': { const D = g.D, S = s.level.stairwell; if (D.locked) this.go(g.x, g.z, .15); else if (D.open < .75) { this.go(g.x, g.z, .2); } else { g.label = 'ascend emergency stairwell'; this.path = null; const cx = S.axis === 'z' ? D.x : D.x - 2, cz = S.axis === 'z' ? D.z - 2 : D.z; const lat = S.axis === 'z' ? Math.abs(p.x - D.x) : Math.abs(p.z - D.z); if (lat > .55 && !(S.axis === 'z' ? p.z < D.z + .4 : p.x < D.x + .4)) this.go(g.x, g.z, .1); else { const dx = cx - p.x, dz = cz - p.z, l = Math.hypot(dx, dz) || 1; this.wx = dx / l; this.wz = dz / l; } } }
    }
  }
  escape(pref, R = 2.4) {
    const s = this.sim, p = s.player, n = s.nav; let b = null, bs = -1e9; for (let i = 0; i < 16; i++) { const a = i / 16 * TAU, x = p.x + Math.sin(a) * R, z = p.z + Math.cos(a) * R; if (!n.walkable(p.x, p.z, x, z)) continue; let v = pref === null ? 0 : Math.cos(angDiff(a, pref)) * 1.5; for (const e of s.enemies) if (e.aware && !e.dead) v -= clamp(2.4 - (Math.hypot(e.x - x, e.z - z) - e.r), 0, 2.4) * .8; for (const t of s.telegraphs) if (this.inTele(t, x, z, .55)) v -= 4; v += clamp(Math.min(3, this.room(x, z)), 0, 3) * .25; if (v > bs) { bs = v; b = a; } } return b;
  }
  room(x, z) { const r = this.sim.level.rooms.find(r => x > r.x0 && x < r.x1 && z > r.z0 && z < r.z1); return r ? Math.min(x - r.x0, r.x1 - x, z - r.z0, r.z1 - z) : 0; }
  inTele(t, x, z, m) { if (t.kind === 'circle') return Math.hypot(t.x - x, t.z - z) < t.r + m; const dx = t.x2 - t.x, dz = t.z2 - t.z, l = Math.hypot(dx, dz) || 1, u = ((x - t.x) * dx + (z - t.z) * dz) / l; return u > -.5 && u < l + .5 && Math.abs((x - t.x) * dz - (z - t.z) * dx) / l < t.r + .38 + m * .6; }
  roll(inp, a) { this.wx = Math.sin(a); this.wz = Math.cos(a); inp.dodge = true; return true; }
  decide(key, prob) { let r = this.react.get(key); if (r === undefined) { r = this.rng.chance(prob) ? this.rng.range(.13, .24) : -1; this.react.set(key, r); } return r; }

  // ---------------------------------------------------------------- reactions to telegraphed attacks (with human-like misses)
  reflex(inp) {
    const s = this.sim, p = s.player; if (p.state === 'dodge' || p.state === 'hurt' || p.invuln > .45) return false; const ready = p.dodgeCd <= 0;
    for (const t of s.telegraphs) if (this.inTele(t, p.x, p.z, .3)) { const left = t.dur - t.t, out = t.kind === 'circle' ? Math.max(.1, t.r + .5 - Math.hypot(t.x - p.x, t.z - p.z)) : t.r + .6; if (t.t < .16 + .12 * (1 - this.tr.dodge)) continue; const L = Math.hypot(t.x2 - t.x, t.z2 - t.z) || 1; let pref = t.kind === 'circle' ? dir(p.x - t.x, p.z - t.z) : null; if (t.kind === 'line') { const c = (p.x - t.x) * (t.z2 - t.z) - (p.z - t.z) * (t.x2 - t.x); const sg = c >= 0 ? 1 : -1; pref = dir((t.z2 - t.z) / L * sg, -(t.x2 - t.x) / L * sg); } const a = this.escape(pref); if (a === null) continue; const r = this.decide('t' + t.id, this.tr.dodge + .06); if (ready && left < Math.max(r, .1) + .12 && r > 0) return this.roll(inp, a); if (out / 4.2 < left || !ready) { this.wx = Math.sin(a); this.wz = Math.cos(a); return true; } if (r > 0 && ready && out / 4.2 >= left) return this.roll(inp, a); }
    if (s.boss && s.boss.state === 'charge') { const e = s.boss, dx = p.x - e.x, dz = p.z - e.z, d = Math.hypot(dx, dz); if (d < 4.5 && Math.abs(angDiff(e.ca, dir(dx, dz))) < .75 && ready && this.decide('c' + e.id + s.t.toFixed(0), this.tr.dodge) > 0) { const c = Math.sin(e.ca) * dz - Math.cos(e.ca) * dx; const a = this.escape(e.ca + (c > 0 ? -1.57 : 1.57)); if (a !== null) return this.roll(inp, a); } }
    for (const e of s.enemies) {
      if (!e.aware || e.dead) continue; const dx = e.x - p.x, dz = e.z - p.z, d = Math.hypot(dx, dz), left = e.dur - e.t;
      if (e.state === 'windup' && d < 2.45) { const r = this.decide('w' + e.id + ':' + (s.t - e.t).toFixed(1), this.tr.dodge); if (r > 0 && ready && left < r + .04 && Math.abs(angDiff(e.face, dir(-dx, -dz))) < 1.1) { const sd = this.rng.chance(.5) ? 1 : -1; const a = this.escape(dir(-dx, -dz) + sd * (e.id % 2 ? 1.5 : .6)); if (a !== null) return this.roll(inp, a); } }
      else if (e.state === 'dart' && e.p > .3 && d < 2.9) { const r = this.decide('d' + e.id + ':' + (s.t - e.t).toFixed(1), .32); if (r > 0 && ready && d < 2.1) { const a = this.escape(dir(-dx, -dz) + 1.4 * (e.id % 2 ? 1 : -1)); if (a !== null) return this.roll(inp, a); } else if (d - e.r < 1.95 && p.state === 'move') { this.wx = dx / d; this.wz = dz / d; inp.attack = true; return true; } }
      else if (e.state === 'leap' && e.p > .25 && e.p < .85) { const lx = e.x + e.vx * left, lz = e.z + e.vz * left, q = Math.hypot(lx - p.x, lz - p.z); if (q < e.r + .95) { const r = this.decide('j' + e.id + ':' + (s.t - e.t).toFixed(1), this.tr.dodge); if (r > 0) { const a = this.escape(q > .1 ? dir(p.x - lx, p.z - lz) : dir(-dx, -dz)); if (a !== null) { if (ready && left < .3) return this.roll(inp, a); this.wx = Math.sin(a); this.wz = Math.cos(a); return true; } } } }
    } return false;
  }
  fight(e, inp) {
    const s = this.sim, p = s.player, dx = e.x - p.x, dz = e.z - p.z, d = Math.hypot(dx, dz) || .01, gap = d - e.r, see = s.nav.sees(p.x, p.z, e.x, e.z), a = dir(dx, dz);
    let small = 0, near = 0; for (const q of s.enemies) if (q.aware && !q.dead) { const l = Math.hypot(q.x - p.x, q.z - p.z) - q.r; if (l < 2.7) { near++; if (q.kind !== 'subject' && q.kind !== 'boss' && q.state !== 'recoil') small++; } }
    if (p.flareCd <= 0 && small && p.state !== 'attack' && (small >= 3 || (small >= 2 && p.hp <= 3) || (!this.flared && small >= 1) || (small >= 2 && this.rng.chance(this.dt * 1.6 * this.tr.flare)))) { inp.flare = true; this.flared++; this.wx = dx / d; this.wz = dz / d; return; }
    const weak = p.hp <= 2 && p.meds === 0; const st = p.state;
    const reach = e.kind === 'boss' ? 1.5 : 1.4;
    if (this.strafe > 0 && gap < 3 && st !== 'attack') { const b = a + Math.PI / 2 * (this.sd || 1) + (gap < 1.6 ? (this.sd || 1) * .7 : -(this.sd || 1) * .35); const x = p.x + Math.sin(b) * .9, z = p.z + Math.cos(b) * .9; if (s.nav.walkable(p.x, p.z, x, z)) { this.wx = Math.sin(b); this.wz = Math.cos(b); return; } this.strafe = 0; }
    if (gap < reach && see) {
      this.path = null; if (st === 'attack') { if (p.p > .5 && this.press <= 0) { const stop = p.combo === 3 ? true : weak && p.combo === 2; if (!stop || (near > 1 && !weak && this.rng.chance(.4))) { inp.attack = true; this.press = .1; } else { this.press = .3; if (this.rng.chance(this.tr.reset + (weak ? .4 : 0))) { this.strafe = this.rng.range(.3, .65); this.sd = this.rng.chance(.5) ? 1 : -1; } } } this.wx = dx / d * .6; this.wz = dz / d * .6; }
      else if (st === 'move') {
        if (e.kind === 'subject' && e.blocking && this.rng.chance(.02)) { this.strafe = .5; this.sd = Math.sign(angDiff(e.face, a)) || 1; }
        if (Math.abs(angDiff(p.face, a)) < 1.5 || gap < .5) { if (this.press <= 0) { inp.attack = true; this.press = .1; } } this.wx = dx / d * (gap > .5 ? .7 : .2); this.wz = dz / d * (gap > .5 ? .7 : .2); }
      return;
    }
    if (see && s.nav.walkable(p.x, p.z, e.x, e.z) && d < 6) { this.path = null; const lead = e.kind === 'vermin' ? .22 : .1, tx = e.x + e.vx * lead - p.x, tz = e.z + e.vz * lead - p.z, l = Math.hypot(tx, tz) || 1; this.wx = tx / l; this.wz = tz / l; } else this.go(e.x, e.z, .4);
  }
}
