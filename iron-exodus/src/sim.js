// The whole game simulation (pure; runs in node for soak tests). Views only read it.
import { RNG, LEVELS, clamp, damp, angDiff, TAU } from './data.js';
import { generateLevel } from './levelgen.js';
import { Nav } from './nav.js';
import { Autopilot } from './autopilot.js';

export const COST = [50, 95, 150, 220], MAXUP = 4, UPS = ['weapon', 'armor', 'light'], MAXKITS = 3;
export const GUN = { range: 9.6, speed: 24, gap: .09, cd: .42, dmg: 1 }, GUN_Y = .95;
export const ATK = [null, { dur: .4, range: 2.0, arc: 1.35, dmg: 3, step: 2.8, kb: 3.4 }, { dur: .4, range: 2.05, arc: 1.4, dmg: 3, step: 2.6, kb: 3.8 }, { dur: .6, range: 2.4, arc: 2.7, dmg: 6, step: 3.6, kb: 8, heavy: true }];
export const HAZ = { plate: [2.4, 1, 1.4], jet: [2.4, .9, 1.7], turret: [2.6, .85, .9] }; // seconds off / warn / on
const sin = Math.sin, cos = Math.cos, hyp = Math.hypot, dir = (x, z) => Math.atan2(x, z);
const LIGHT = new Set(['drone', 'bit']), WIND = /[wW]ind|dart|swing|shoot|charge$|beam$/;
const _d = { x: 0, z: 0 };

export class Sim {
  constructor(seed = 1) { this.seed = seed >>> 0; this.run = 0; this.rng = new RNG(this.seed ^ 0x9e3779b9); this.mode = 'attract'; this.events = []; this.nid = 1e5; this.ai = new Autopilot(this); this.startLevel = 0; this.god = false; this.newRun(); }
  emit(type, x, y, z, o) { const e = { type, x, y, z, ...o }; this.events.push(e); if (this.events.length > 500) this.events.shift(); return e; }
  stat(k, n = 1) { (this.stats ||= {})[k] = (this.stats[k] || 0) + n; (this.first ||= {})[k] ??= this.t; }
  progress() { this.ai.lastProgress = this.t; }
  newRun() {
    this.run++; this.t = 0; this.salvage = 0; this.destroyed = 0; this.cleared = 0; this.hitstop = 0; this.phase = 'play'; this.phaseT = 0; this.runTime = 0; this.runSeed = this.rng.int(1, 2 ** 31); this.first = {};
    this.player = { x: 0, y: 0, z: 0, vx: 0, vz: 0, kx: 0, kz: 0, face: 0, aim: 0, r: .5, hp: 7, maxHp: 10, kits: 1, hasKey: false, upg: { armor: 0, weapon: 0, light: 0 }, state: 'move', t: 0, dur: 1, p: 0, combo: 0, spd: 0, gait: 0, flash: 0, pulse: 0, invuln: 0, dashCd: 0, pulseCd: 0, gunCd: 0, burst: 0, burstT: 0, recoil: 0, buf: 0, chain: 0, act: null, hidden: false };
    this.ai.reset(this.runSeed); this.loadLevel(this.startLevel);
  }
  loadLevel(i) {
    const L = this.level = generateLevel(i, (this.runSeed + i * 104729) >>> 0); this.nav = new Nav(L); this.nav.pilot = this.player; this.levelTime = 0; this.district = i; this.ship = null; this.target = null;
    this.enemies = []; this.projectiles = []; this.pickups = []; this.telegraphs = []; this.fuses = []; this.flowT = 0; this.visited = new Set(); this.boss = null; this.tokens = 0; this.quiet = 0; this.waves = 0; this.area = null;
    const p = this.player; Object.assign(p, { x: L.entry.x, z: L.entry.z, y: 0, face: L.entry.face, aim: L.entry.face, vx: 0, vz: 0, kx: 0, kz: 0, hasKey: false, state: 'move', t: 0, p: 0, invuln: 1.2, act: null, burst: 0 });
    for (const q of L.props) if (q.kind === 'drums') q.hp = 2;
    for (const s of L.spawns) this.spawn(s.kind, s.x, s.z, { area: s.area });
    this.emit('levelStart', p.x, 0, p.z, { index: i }); this.ai.onLevel();
  }
  spawn(kind, x, z, o = {}) {
    const lv = this.district, rng = this.rng, H = { walker: 8.5 + lv * 2.3, drone: 3 + lv * .65, support: 11 + lv * 2.4, bit: 2.4 + lv * .45, boss: lv === 5 ? 165 : 110 }, R = { walker: .55, drone: .35, support: .72, bit: .3, boss: 1.2 };
    const e = { id: this.nid++, kind, x, z, y: 0, vx: 0, vz: 0, kx: 0, kz: 0, face: rng.range(-3, 3), aim: 0, r: R[kind], hp: Math.round(H[kind]), maxHp: 1, state: 'idle', t: 0, dur: 1, p: 0, spd: 0, gait: rng.range(0, 3), flash: 0, recoil: 0, variant: kind === 'boss' ? (lv === 5 ? 1 : 0) : kind === 'walker' ? (rng.chance(.4) ? 1 : rng.chance(.4) ? 2 : 0) : rng.int(0, 1), seed: rng.int(1, 1e6), aware: false, blocking: false, area: o.area, cd: rng.range(.4, 1.6), delay: rng.range(.1, .7), side: rng.chance(.5) ? 1 : -1, blockCd: rng.range(.3, 1.6), tok: false, hx: x, hz: z, enter: 0, haz: 0, poise: 0, orbit: rng.range(3, 4.4), cover: null };
    Object.assign(e, o); e.aim = e.face; e.maxHp = e.hp; this.nav.resolve(e, e.r); this.enemies.push(e); if (kind === 'boss') this.boss = e; return e;
  }
  set(e, state, dur = 1) { if (e.tok && !WIND.test(state)) { e.tok = false; this.tokens--; } if (e.tl && !WIND.test(state)) { e.tl.dead = true; e.tl = null; } e.state = state; e.t = 0; e.dur = dur; e.p = 0; e.blocking = state === 'block'; }
  token(e) { if (e.tok) return true; if (this.tokens >= 3 + (this.district >> 1)) return false; e.tok = true; this.tokens++; return true; }
  tele(o) { const q = { id: this.nid++, y: 0, p: 0, t: 0, ...o }; this.telegraphs.push(q); return q; }

  step(dt, human) {
    this.phaseT += dt; const p = this.player; if (this.hitstop > 0) { this.hitstop -= dt; return; }
    this.t += dt; this.runTime += dt; this.levelTime += dt;
    if (this.phase === 'play') { const inp = this.mode === 'attract' ? this.ai.think(dt) : human; this.updatePlayer(dt, inp || {}); }
    else if (this.phase === 'advance') this.updateAdvance(dt); else if (this.phase === 'evac') this.updateEvac(dt);
    else { this.tick(p, dt); p.kx = damp(p.kx, 0, 6, dt); p.kz = damp(p.kz, 0, 6, dt); p.spd = damp(p.spd, 0, 8, dt); if (this.phase === 'dead') this.move(p, p.kx * dt, p.kz * dt); }
    if ((this.phase === 'dead' && this.phaseT > 7) || (this.phase === 'escaped' && this.phaseT > 7.5)) { this.newRun(); return; }
    this.flowT -= dt; if (this.flowT <= 0) { this.flowT = .2; this.nav.flow(p.x, p.z); }
    for (let i = this.enemies.length - 1; i >= 0; i--) { const e = this.enemies[i]; if (e) this.updateEnemy(e, dt); }
    this.enemies = this.enemies.filter(e => !e.dead); this.separate(); this.hunt(dt); this.updateWorld(dt); this.updatePickups(dt); this.updateProjectiles(dt); if (this.ship) this.updateShip(dt);
  }
  tick(e, dt) { e.t += dt; e.p = clamp(e.t / e.dur, 0, 1); e.flash = Math.max(0, e.flash - dt * 7); e.recoil = Math.max(0, e.recoil - dt * 7); }
  move(e, dx, dz) { const d = hyp(dx, dz), n = Math.max(1, Math.ceil(d / (e.r * .6))); let hit = false; for (let i = 0; i < n; i++) { e.x += dx / n; e.z += dz / n; if (this.nav.resolve(e, e.r)) hit = true; } return hit; }
  near(p, R) { return this.enemies.some(e => e.aware && hyp(e.x - p.x, e.z - p.z) < R + e.r); }
  /** when it goes quiet the nearest machines pick up the pilot's trail; when nobody is left, a patrol arrives from off screen */
  hunt(dt) {
    const p = this.player; if (this.phase !== 'play') return; if (this.near(p, 7.5)) { this.quiet = 0; return; } this.quiet += dt; if (this.quiet < .35 || this.levelTime < 2) return;
    let b = null, bd = 27; for (const e of this.enemies) { if (e.scent || e.kind === 'boss' || (this.boss && e.area === this.level.exitArea)) continue; const d = hyp(e.x - p.x, e.z - p.z); if (d < bd && this.nav.dist[this.nav.idx(e.x, e.z)] >= 0) { bd = d; b = e; } }
    if (b) { this.quiet = 0; for (const e of this.enemies) if (e.area === b.area && hyp(e.x - b.x, e.z - b.z) < 3.6) { e.aware = true; e.scent = true; } return; }
    if (this.quiet < 1 || this.waves >= 4 + Math.min(this.district, 3) || this.boss && this.boss.aware) return; const s = this.entrySpot(); if (!s) return; this.quiet = 0; this.waves++; this.reinforce(s);
  }
  entrySpot() { const n = this.nav, p = this.player; for (let i = 0; i < 120; i++) { const a = this.rng.range(0, TAU), r = this.rng.range(12.5, 17), x = p.x + sin(a) * r, z = p.z + cos(a) * r, k = n.idx(x, z); if (n.blk[k] || n.dist[k] < 0 || n.hazard(x, z) || (this.boss && this.level.areas[this.level.exitArea] === this.level.zoneAt(x, z))) continue; return [x, z]; } return null; }
  reinforce([x, z]) { const q = this.rng.next(), k = q < .6 ? 'drone' : 'walker', n = k === 'drone' ? this.rng.int(2, 3) : 1; this.stat('reinforce'); for (let i = 0; i < n; i++) this.spawn(k, x + this.rng.range(-.7, .7), z + this.rng.range(-.7, .7), { aware: true, scent: true, extra: true }); this.emit('reinforce', x, 1, z, { kind: k }); }

  // ------------------------------------------------------------ the pilot's mech
  /** automatic aiming: nearest visible hostile, preferring the current one and those ahead of the guns */
  aimTarget(R = GUN.range) {
    const p = this.player, n = this.nav; let b = null, bs = 1e9;
    for (const e of this.enemies) { if (e.dead || e.state === 'dying') continue; const dx = e.x - p.x, dz = e.z - p.z, d = hyp(dx, dz) - e.r; if (d > R || !n.sees(p.x, p.z, e.x, e.z)) continue; let s = d + Math.abs(angDiff(p.aim, dir(dx, dz))) * .5; if (e === this.target) s -= 1.2; if (WIND.test(e.state)) s -= .5; if (e.state === 'recoil') s += .6; if (!e.aware) s += 1; if (s < bs) { bs = s; b = e; } }
    if (b) return b;
    for (const h of this.level.hazards) if (h.kind === 'turret' && !h.dead) { const d = hyp(h.x - p.x, h.z - p.z); if (d < 7 && d < bs && this.clearTo(p.x, p.z, h.x, h.z, .7)) { bs = d; b = h; } }
    for (const D of this.level.doors) if (D.kind === 'barricade' && !D.broken) { const d = hyp(D.x - p.x, D.z - p.z); if (d < 6 && d < bs && this.clearTo(p.x, p.z, D.x, D.z, .9)) { bs = d; b = D; } }
    return b;
  }
  clearTo(x0, z0, x1, z1, short) { const d = hyp(x1 - x0, z1 - z0), k = Math.max(0, d - short) / (d || 1); return this.nav.sees(x0, z0, x0 + (x1 - x0) * k, z0 + (z1 - z0) * k); }
  updatePlayer(dt, inp) {
    const p = this.player, L = this.level; this.tick(p, dt); for (const k of ['invuln', 'dashCd', 'pulseCd', 'gunCd', 'chain']) p[k] = Math.max(0, p[k] - dt); p.pulse = Math.max(0, p.pulse - dt * 1.8);
    if (inp.attack) p.buf = .45; else p.buf = Math.max(0, p.buf - dt);
    let mx = inp.mx || 0, mz = inp.mz || 0; const ml = hyp(mx, mz); if (ml > 1) { mx /= ml; mz /= ml; }
    // torso and weapons track the target independently of the legs
    this.aimT = (this.aimT || 0) - dt; if (this.aimT <= 0 || (this.target && this.target.dead)) { this.aimT = .1; this.target = this.aimTarget(); }
    const T = this.target; let gap = 99, ta = null; if (T) { const d = hyp(T.x - p.x, T.z - p.z), lead = T.vx ? clamp(d / GUN.speed, 0, .45) : 0; ta = dir(T.x + (T.vx || 0) * lead - p.x, T.z + (T.vz || 0) * lead - p.z); gap = d - (T.r || .5) - p.r; }
    const want = p.state === 'attack' ? p.face : ta ?? p.face; p.aim += clamp(angDiff(p.aim, want), -7.5 * dt, 7.5 * dt); if (p.state === 'attack') p.aim += angDiff(p.aim, p.face) * Math.min(1, 12 * dt);
    let tvx = 0, tvz = 0, acc = 8.5; const st = p.state, canAct = st === 'move' || (st === 'attack' && p.p > .64) || (st === 'use' && p.p > .9);
    if (inp.dash && p.dashCd <= 0 && (canAct || (st === 'attack' && (p.p < .2 || p.p > .5)) || st === 'use' || st === 'repair')) { const a = ml > .15 ? dir(mx, mz) : p.face; p.dx = sin(a); p.dz = cos(a); this.stat('dash'); this.set(p, 'dash', .4); p.dashCd = .95; p.invuln = Math.max(p.invuln, .32); p.act = null; p.buf = 0; this.emit('dash', p.x, .5, p.z, { dx: p.dx, dz: p.dz }); }
    else if (inp.pulse && p.pulseCd <= 0 && canAct) { this.set(p, 'pulse', .5); p.fired = false; p.pulseCd = 3.4; p.act = null; }
    else if (p.buf > 0 && (canAct || st === 'repair')) {
      if ((gap < 1.25 || (st === 'attack' && gap < 1.8)) && canAct) { const n = st === 'attack' || p.chain > 0 ? (p.combo % 3) + 1 : 1; p.combo = n; p.buf = 0; p.face = ta; this.set(p, 'attack', ATK[n].dur); p.hitSet = new Set(); p.swung = false; p.act = null; p.burst = 0; }
      else if (st !== 'attack' && p.gunCd <= 0 && p.burst <= 0 && (!T || Math.abs(angDiff(p.aim, ta)) < .3)) { p.burst = 3; p.burstT = 0; p.buf = 0; this.stat('burst'); }
    }
    if (p.state === 'move' && p.kits > 0 && p.hp < p.maxHp && (inp.repair || p.hp <= Math.max(2, p.maxHp * .28))) { this.set(p, 'repair', .8); p.fired = false; }
    if (p.burst > 0) { p.burstT -= dt; if (p.burstT <= 0) { p.burstT = GUN.gap; p.burst--; this.fireGun(p, p.burst === 0); if (p.burst === 0) p.gunCd = GUN.cd; } }
    switch (p.state) {
      case 'move': { tvx = mx * 3.65; tvz = mz * 3.65; if (ml > .12) p.face += clamp(angDiff(p.face, dir(mx, mz)), -8.5 * dt, 8.5 * dt); this.interact(p); break; }
      case 'attack': { const A = ATK[p.combo]; if (!p.swung && p.p > .22) { p.swung = true; this.stat('combo' + p.combo); this.emit('swing', p.x, 1, p.z, { combo: p.combo, face: p.face }); } const s = p.p < .42 && gap > .3 ? A.step : 0; tvx = sin(p.face) * s + mx * .6; tvz = cos(p.face) * s + mz * .6; acc = 22; if (p.p >= .27 && p.p <= .52) this.strike(p, A); if (p.p >= 1) { p.chain = .3; this.set(p, 'move'); } break; }
      case 'dash': { const s = 10.5 * (1 - .6 * p.p); p.vx = tvx = p.dx * s; p.vz = tvz = p.dz * s; if (p.p >= 1) this.set(p, 'move'); break; }
      case 'pulse': { tvx = mx * 1.6; tvz = mz * 1.6; if (!p.fired && p.p > .3) { p.fired = true; p.pulse = 1; const R = 3.7 + p.upg.light * .4; this.emit('pulse', p.x, 1.3, p.z, { face: p.aim, r: R }); this.disrupt(p, R); } if (p.p >= 1) this.set(p, 'move'); break; }
      case 'repair': { tvx = mx * 1.6; tvz = mz * 1.6; if (!p.fired && p.p > .55) { p.fired = true; p.kits--; p.hp = Math.min(p.maxHp, p.hp + 4); this.emit('repair', p.x, 1, p.z); this.stat('repair'); this.progress(); } if (p.p >= 1) this.set(p, 'move'); break; }
      case 'use': { if (p.act) { const a = dir(p.act.x - p.x, p.act.z - p.z); p.face += clamp(angDiff(p.face, a), -9 * dt, 9 * dt); if (!p.fired && p.p > .55) { p.fired = true; this.finishUse(p); } } if (p.p >= 1) { p.act = null; this.set(p, 'move'); } break; }
      case 'hurt': { tvx = mx * 1.2; tvz = mz * 1.2; if (p.p >= 1) this.set(p, 'move'); break; }
    }
    if (p.state !== 'dash') { p.vx = damp(p.vx, tvx, acc, dt); p.vz = damp(p.vz, tvz, acc, dt); } p.kx = damp(p.kx, 0, 9, dt); p.kz = damp(p.kz, 0, 9, dt);
    const ox = p.x, oz = p.z; this.move(p, (p.vx + p.kx) * dt, (p.vz + p.kz) * dt); const m = hyp(p.x - ox, p.z - oz); p.spd = damp(p.spd, m / dt, 25, dt);
    if (p.state !== 'dash') { const g = p.gait; p.gait += hyp(p.vx, p.vz) * dt < m * 3 ? m : 0; if (Math.floor(p.gait / .95) !== Math.floor(g / .95) && p.spd > .6) this.emit('step', p.x, 0, p.z, { surface: this.surface(p.x, p.z), left: Math.floor(p.gait / .95) % 2 === 0 }); }
    const r = L.areas.find(r => p.x > r.x0 && p.x < r.x1 && p.z > r.z0 && p.z < r.z1); this.area = r ? r.id : null; if (r && !this.visited.has(r.id)) { this.visited.add(r.id); this.stat('explore'); this.progress(); for (const e of this.enemies) if (e.area === r.id && !e.aware) e.enter = this.t + e.delay; }
    const S = L.exitway; if (S) { const D = L.doors.find(d => d.exit); if ((S.axis === 'z' ? D.z - p.z : D.x - p.x) > .7 && (S.axis === 'z' ? p.x > S.x0 && p.x < S.x1 : p.z > S.z0 && p.z < S.z1)) { this.phase = 'advance'; this.phaseT = 0; this.set(p, 'move'); p.burst = 0; this.cleared++; this.emit('advance', p.x, 0, p.z); this.stat('advance'); } }
  }
  surface(x, z) { for (const d of this.level.decor) if (d.kind === 'puddle' && hyp(d.x - x, d.z - z) < d.s * .85) return 'water'; const s = this.level.streets.find(s => s.kind === 'bridge' && x > s.x0 && x < s.x1 && z > s.z0 && z < s.z1); if (s) return 'metal'; const a = this.level.areas.find(r => x > r.x0 && x < r.x1 && z > r.z0 && z < r.z1); return a && a.ground !== 'asphalt' ? 'concrete' : 'asphalt'; }
  fireGun(p, last) {
    const s = sin(p.aim), c = cos(p.aim), a = p.aim + this.rng.range(-.022, .022), x = p.x + s * .62 + c * .42, z = p.z + c * .62 - s * .42; // muzzle sits on the mech's left shoulder (+x)
    p.recoil = 1; p.kx -= s * .55; p.kz -= c * .55; const T = this.target; let vx = sin(a), vz = cos(a); if (T) { const d = hyp(T.x - x, T.z - z), lead = T.vx ? d / GUN.speed : 0, b = dir(T.x + (T.vx || 0) * lead - x, T.z + (T.vz || 0) * lead - z) + (a - p.aim); if (Math.abs(angDiff(b, a)) < .5) { vx = sin(b); vz = cos(b); } }
    this.shoot('round', 'player', p, x, z, GUN_Y, vx * GUN.speed, vz * GUN.speed, GUN.dmg * (1 + .24 * p.upg.weapon), { ttl: .5, last });
  }
  shoot(kind, owner, src, x, z, y, vx, vz, dmg, o = {}) { const s = this.nav.sees(src.x, src.z, x, z) ? [x, z] : [src.x, src.z]; const l = hyp(vx, vz) || 1; this.projectiles.push({ id: this.nid++, kind, owner, src: src.id || 0, x: s[0], y, z: s[1], vx, vz, vy: 0, dmg, r: kind === 'shell' ? .13 : .08, t: 0, ttl: 1.4, sx: s[0], sz: s[1], ...o }); this.emit('shot', x, y, z, { owner, kind, dx: vx / l, dz: vz / l, last: !!o.last }); }
  strike(p, A) {
    const f = this.enemies.slice(), hit = (id, t, r) => { if (p.hitSet.has(id)) return null; const dx = t.x - p.x, dz = t.z - p.z, d = hyp(dx, dz) || .01; if (d - r > A.range || Math.abs(angDiff(p.face, dir(dx, dz))) > A.arc) return null; p.hitSet.add(id); return [dx / d, dz / d]; }, dmg = A.dmg * (1 + .28 * p.upg.weapon);
    for (const e of f) { if (e.dead || e.state === 'dying' || !this.nav.sees(p.x, p.z, e.x, e.z)) continue; const h = hit(e.id, e, e.r); if (h) this.hurtEnemy(e, dmg, h[0], h[1], A.kb, { heavy: !!A.heavy, blade: true }); }
    for (const h of this.level.hazards) if (h.kind === 'turret' && !h.dead && hit(h.id, h, .5)) this.hurtTurret(h, dmg, true);
    for (const d of this.level.doors) if (d.kind === 'barricade' && !d.broken && hyp(d.x - p.x, d.z - p.z) < 3.2) { const q = this.nav.doorBoxes.find(b => b.d === d), t = { x: clamp(p.x, q.x0, q.x1), z: clamp(p.z, q.z0, q.z1) }; if (hit(d.id, t, 0)) this.hurtBarricade(d, dmg, t.x, t.z, true); }
    for (const q of this.level.props) if (q.kind === 'drums' && !q.gone && A.heavy && hit(q.id, q, .5)) this.fuses.push({ q, t: .12 });
  }
  disrupt(p, R) { let n = 0; for (const e of this.enemies) { const dx = e.x - p.x, dz = e.z - p.z, d = hyp(dx, dz) || .01; if (d - e.r > R || !LIGHT.has(e.kind) || !this.nav.sees(p.x, p.z, e.x, e.z)) continue; n++; this.set(e, 'recoil', 1.5); e.kx = dx / d * 6.5; e.kz = dz / d * 6.5; e.aware = true; if (n < 4) this.emit('disrupted', e.x, .8, e.z, { kind: e.kind }); } this.stat('pulse'); if (n) { this.stat('disrupt', n); this.hitstop = .03; this.progress(); } return n; }
  hurtEnemy(e, dmg, dx, dz, kb, o = {}) {
    const p = this.player, world = !!o.world, front = Math.abs(angDiff(e.face, dir(-dx, -dz))) < 1.1; if (e.dead || e.state === 'dying') return; if (!world) e.aware = true;
    if (e.blocking && front && !o.blast) { if (!o.heavy) { this.emit('blocked', e.x - dx * .6, 1, e.z - dz * .6, { dx, dz, blade: !!o.blade }); e.kx += dx * .5; e.kz += dz * .5; if (o.blade) { this.hitstop = .035; p.kx -= dx * 2; p.kz -= dz * 2; } this.stat('blocked'); return; } this.set(e, 'stagger', 1); dmg *= .6; this.emit('blocked', e.x - dx * .5, 1, e.z - dz * .5, { dx, dz, blade: true, broken: true }); }
    e.hp -= dmg; e.flash = 1; const killed = e.hp <= 0; if (!world) { this.stat(o.blade ? 'bladeHits' : 'hits'); this.progress(); }
    this.emit('hit', e.x - dx * e.r * .7, e.kind === 'boss' ? 1.6 : e.kind === 'bit' ? .35 : .9, e.z - dz * e.r * .7, { kind: e.kind, dmg, heavy: !!o.heavy, blade: !!o.blade, dx, dz, killed, world });
    if (!world) this.hitstop = Math.max(this.hitstop, killed ? .07 : o.heavy ? .085 : o.blade ? .05 : o.last ? .017 : 0);
    const m = e.kind === 'boss' ? .06 : e.kind === 'walker' ? .8 : e.kind === 'support' ? .45 : 1.3; e.kx = e.kx * .5 + dx * kb * m; e.kz = e.kz * .5 + dz * kb * m;
    if (killed) { if (e.kind === 'boss') { this.set(e, 'dying', 2); e.kx = e.kz = 0; this.telegraphs = []; } else this.kill(e, dx, dz); return; }
    if (e.kind === 'boss') { if (o.heavy && e.state === 'chase' && this.rng.chance(.3)) this.set(e, 'stagger', .4); return; }
    e.poise += dmg; if (e.kind === 'walker' && front && !o.blade && !world && e.blockCd < 0 && /chase|recover|hide|peek/.test(e.state) && this.rng.chance(e.variant === 1 ? .7 : .22)) { e.blockCd = this.rng.range(2.5, 4.5); this.set(e, 'block', e.variant === 1 ? 1.7 : .9); return; }
    if (o.blade || o.blast || LIGHT.has(e.kind) || e.poise > (WIND.test(e.state) ? 6 : 4)) { if (e.state === 'swing' || e.state === 'recoil') return; e.poise = 0; this.set(e, 'stagger', o.heavy ? .65 : LIGHT.has(e.kind) ? .22 : .38); }
  }
  kill(e, dx, dz) {
    e.dead = true; if (e.tok) { e.tok = false; this.tokens--; } if (e.tl) e.tl.dead = true; this.destroyed++; this.stat('kills'); this.stat('kill_' + e.kind); this.progress(); this.emit('kill', e.x, .5, e.z, { kind: e.kind, variant: e.variant, dx, dz, r: e.r, face: e.face, id: e.id });
    const rng = this.rng, n = { boss: 14, walker: 3, support: 3, drone: rng.int(1, 2), bit: 1 }[e.kind], v = e.kind === 'boss' ? 4 : 2; for (let i = 0; i < n; i++) this.drop(rng.chance(.25) ? 'cell' : 'salvage', e.x, .4, e.z, v + (rng.chance(.35) ? 1 : 0), e.kind === 'boss' ? 5 : 3);
    const need = this.player.hp + this.player.kits * 5 < 11 ? .09 : .015; if (e.kind === 'boss' || rng.chance(e.kind === 'walker' || e.kind === 'support' ? need * 2 : need)) this.drop('kit', e.x, .4, e.z, 1, 2);
    if (e.kind === 'support') { this.emit('release', e.x, .6, e.z, { kind: 'bit' }); this.stat('release'); for (const s of [-1, 1]) { const q = this.spawn('bit', e.x - dz * s * .5, e.z + dx * s * .5, { aware: true, scent: true, area: e.area }); q.kx = (-dz * s + dx * .6) * 5; q.kz = (dx * s + dz * .6) * 5; this.set(q, 'stagger', .45); } }
    if (e.kind === 'boss') { this.boss = null; if (this.level.pad) this.callShip(); else { this.level.key = { x: e.x, z: e.z, y: 0, area: this.level.exitArea, taken: false }; this.emit('keySpawn', e.x, .5, e.z); } }
  }
  drop(kind, x, y, z, v, sp) { const a = this.rng.range(0, TAU), s = this.rng.range(.5, 1) * sp; this.pickups.push({ id: this.nid++, kind, x, y: y + .3, z, vx: sin(a) * s, vz: cos(a) * s, vy: this.rng.range(3, 5), v, t: 0, r: .14, pulled: false }); }
  hurtPlayer(dmg, sx, sz, kb = 4, src = '') {
    const p = this.player; if (p.invuln > 0 || this.phase !== 'play') return false; const dx = p.x - sx, dz = p.z - sz, d = hyp(dx, dz) || 1; if (!this.god) p.hp -= dmg; p.flash = 1; p.invuln = .4 + dmg * .1; p.kx = dx / d * kb; p.kz = dz / d * kb; this.stat('taken', dmg); this.stat('hurt_' + src, dmg); this.hitstop = dmg > 1 ? .07 : .04;
    this.emit('playerHit', p.x, 1, p.z, { dmg, dx: dx / d, dz: dz / d });
    if (p.hp <= 0) { p.hp = 0; this.phase = 'dead'; this.phaseT = 0; p.burst = 0; this.set(p, 'dead', 1.5); this.stat('deaths'); this.stat('killedBy_' + src); this.emit('death', p.x, .6, p.z); } else if (dmg > 1 || p.state === 'use') { p.act = null; p.burst = 0; this.set(p, 'hurt', dmg > 1 ? .34 : .18); } return true;
  }
  /** blast that hurts everything around it, friend or foe, unless solid cover is in between */
  explode(x, z, r, dmg, pdmg, kind = 'blast', skip = 0) {
    this.emit('explode', x, .4, z, { r, kind }); const p = this.player, see = o => hyp(o.x - x, o.z - z) < .9 || this.clearTo(x, z, o.x, o.z, .3);
    if (pdmg && hyp(p.x - x, p.z - z) < r + p.r * .6 && see(p)) this.hurtPlayer(pdmg, x, z, 6, kind);
    for (const e of this.enemies.slice()) if (e.id !== skip && !e.dead && hyp(e.x - x, e.z - z) < r + e.r * .6 && see(e)) { const dx = e.x - x, dz = e.z - z, d = hyp(dx, dz) || 1; this.hurtEnemy(e, dmg, dx / d, dz / d, 6, { world: kind !== 'drums', blast: true, heavy: true }); }
    for (const q of this.level.props) if (q.kind === 'drums' && !q.gone && hyp(q.x - x, q.z - z) < r + .5) this.fuses.push({ q, t: .18 });
    for (const d of this.level.doors) if (d.kind === 'barricade' && !d.broken && hyp(d.x - x, d.z - z) < r + 1) this.hurtBarricade(d, dmg, d.x, d.z); for (const h of this.level.hazards) if (h.kind === 'turret' && !h.dead && hyp(h.x - x, h.z - z) < r + .5) this.hurtTurret(h, dmg);
  }
  blowDrums(q) { if (q.gone) return; q.gone = true; this.nav.remove(q); this.stat('drums'); this.explode(q.x, q.z, 2.3, 7, 2, 'drums'); }
  hurtTurret(h, dmg, blade) { h.hp -= dmg; h.flash = 1; this.progress(); this.emit('hit', h.x, 1.1, h.z, { kind: 'turret', dmg, blade: !!blade, dx: 0, dz: 1, killed: h.hp <= 0 }); if (h.hp <= 0) { h.dead = true; h.phase = 'off'; if (h.tl) h.tl.dead = true; this.stat('turret'); this.emit('explode', h.x, 1, h.z, { r: 1.2, kind: 'turret' }); this.emit('turretDie', h.x, 1, h.z, { id: h.id }); for (let i = 0; i < 3; i++) this.drop('salvage', h.x, .8, h.z, 3, 3.5); } }
  hurtBarricade(d, dmg, x, z, blade) { d.hp -= dmg; d.flash = 1; this.progress(); this.emit('barricadeHit', x, .7, z, { id: d.id, blade: !!blade }); if (blade) this.hitstop = .04; if (d.hp <= 0 && !d.broken) { d.broken = true; d.locked = false; d.open = 1; this.stat('barricade'); this.emit('barricadeBreak', d.x, .5, d.z, { id: d.id, axis: d.axis, w: d.w }); } }
  interact(p) {
    const L = this.level; if (L.key && !L.key.taken && hyp(L.key.x - p.x, L.key.z - p.z) < .95) { L.key.taken = true; p.hasKey = true; this.emit('key', p.x, 1, p.z); this.stat('key'); this.progress(); }
    for (const q of L.props) {
      if (q.kind === 'supply' && !q.used && hyp(q.use[0] - p.x, q.use[1] - p.z) < .75 && !this.near(p, 2.4)) { q.used = true; p.act = q; p.fired = false; this.set(p, 'use', .55); return; }
      if (q.kind === 'station' && hyp(q.use[0] - p.x, q.use[1] - p.z) < .85 && !this.near(p, 3.4)) { if (!q.on) { q.on = true; this.emit('stationOn', q.x, 1.2, q.z); } if (this.canBuy() || (!q.healed && p.hp < p.maxHp)) { p.act = q; p.fired = false; this.set(p, 'use', .6); return; } }
    }
    const D = L.doors.find(d => d.kind === 'gate'); if (D && D.locked && p.hasKey && hyp(D.x - p.x, D.z - p.z) < 1.55) { p.act = D; p.fired = false; this.set(p, 'use', .65); }
  }
  nextUp() { const u = this.player.upg, l = UPS.filter(k => u[k] < MAXUP).sort((a, b) => u[a] - u[b]); return l[0] || null; }
  canBuy() { const k = this.nextUp(); return k && this.salvage >= COST[this.player.upg[k]] ? k : null; }
  finishUse(p) {
    const q = p.act; if (q.kind === 'supply') { this.emit('supply', q.x, .8, q.z, { id: q.id }); this.stat('supply'); const n = 5; for (let i = 0; i < n; i++) this.drop(i % 3 ? 'salvage' : 'cell', q.use[0], .6, q.use[1], Math.ceil(q.loot.salvage / n), 2); if (q.loot.kit) this.drop('kit', q.use[0], .6, q.use[1], 1, 1.5); }
    else if (q.kind === 'station') { if (!q.healed && p.hp < p.maxHp) { q.healed = true; p.hp = Math.min(p.maxHp, p.hp + 6); this.emit('repair', p.x, 1, p.z, { station: true }); this.stat('stationHeal'); } else { const k = this.canBuy(); if (k) { this.salvage -= COST[p.upg[k]]; p.upg[k]++; if (k === 'armor') { p.maxHp += 2; p.hp = Math.min(p.maxHp, p.hp + 4); } this.emit('buy', p.x, 1, p.z, { what: k }); this.stat('buy'); } } }
    else if (q.locked) { q.locked = false; q.opening = true; this.emit('unlock', q.x, 1.3, q.z, { id: q.id }); this.emit('doorOpen', q.x, 1, q.z, { id: q.id }); this.stat('unlock'); }
    this.progress();
  }
  walkTo(p, tx, tz, s, dt) { const a = dir(tx - p.x, tz - p.z), d = hyp(tx - p.x, tz - p.z); if (d < .15) s = 0; p.face += clamp(angDiff(p.face, a), -7 * dt, 7 * dt); p.aim += clamp(angDiff(p.aim, p.face), -5 * dt, 5 * dt); const m = Math.min(d, s * dt); p.x += sin(a) * m; p.z += cos(a) * m; p.spd = damp(p.spd, s, 12, dt); p.vx = sin(a) * s; p.vz = cos(a) * s; const g = p.gait; p.gait += m; if (Math.floor(p.gait / .95) !== Math.floor(g / .95)) this.emit('step', p.x, 0, p.z, { surface: this.ship ? 'metal' : 'asphalt', left: Math.floor(p.gait / .95) % 2 === 0 }); return d; }
  updateAdvance(dt) { const p = this.player, S = this.level.exitway; this.tick(p, dt); if (S.axis === 'z') this.walkTo(p, (S.x0 + S.x1) / 2, S.z0 - 5, 3, dt); else this.walkTo(p, S.x0 - 5, (S.z0 + S.z1) / 2, 3, dt); if (this.phaseT > 2.1) { this.phase = 'play'; this.phaseT = 0; this.loadLevel(this.district + 1); } }

  // ------------------------------------------------------------ evacuation
  callShip() { const P = this.level.pad; this.ship = { x: P.x, z: P.z, y: 16, yaw: 0, phase: 'inbound', t: 0, ramp: 0, ux: P.x, uz: P.z + 2.75 }; this.emit('shipInbound', P.x, 8, P.z); this.stat('ship'); this.waves = Math.max(0, this.waves - 3); }
  updateShip(dt) {
    const s = this.ship, p = this.player; s.t += dt;
    if (s.phase === 'inbound') { const k = clamp(s.t / 5.5, 0, 1), e = 1 - (1 - k) ** 2; s.y = 16 * (1 - e); s.yaw = (1 - e) * 1.1; if (k > .35) for (const o of [p, ...this.enemies]) { const dx = o.x - s.x, dz = o.z - s.z, d = hyp(dx, dz) || .01, R = 1.75 + o.r + .05; if (d < R) { const v = Math.min(R - d, 4 * dt); o.x += dx / d * v; o.z += dz / d * v; this.nav.resolve(o, o.r); } } if (k >= 1) { s.phase = 'landed'; s.t = 0; s.y = 0; s.yaw = 0; this.nav.addCircle(s.x, s.z, 1.75); this.emit('shipLand', s.x, .2, s.z); } }
    else if (s.phase === 'landed') { s.ramp = Math.min(1, s.ramp + dt * 1.2); if (s.ramp >= 1 && this.phase === 'play' && hyp(p.x - s.ux, p.z - s.uz) < .8) { this.phase = 'evac'; this.phaseT = 0; this.set(p, 'move'); p.burst = 0; this.cleared++; this.stat('evac'); this.emit('shipBoard', p.x, .5, p.z); } }
    else if (s.phase === 'liftoff') { const k = clamp(s.t / 3.6, 0, 1); s.ramp = Math.max(0, s.ramp - dt * 1.6); const u = clamp((k - .12) / .88, 0, 1); s.y = 17 * u * u; s.yaw = -u * u * .9; }
  }
  updateEvac(dt) { const p = this.player, s = this.ship; this.tick(p, dt); if (s.phase === 'landed') { if (this.walkTo(p, s.x, s.z + .5, 2, dt) < .25 || this.phaseT > 3) { p.hidden = true; s.phase = 'liftoff'; s.t = 0; this.emit('shipLift', s.x, 1, s.z); } p.y = clamp((s.z + 2.6 - p.z) / 1.4, 0, 1) * .5; } else if (s.t > 3.7) { this.phase = 'escaped'; this.phaseT = 0; this.stat('escapes'); this.emit('escape', p.x, 0, p.z); } }

  // ------------------------------------------------------------ hostile machines
  updateEnemy(e, dt) {
    if (e.dead) return; const p = this.player, n = this.nav, R = this.rng; this.tick(e, dt); e.cd -= dt; e.blockCd -= dt; e.haz = Math.max(0, e.haz - dt); e.poise = Math.max(0, e.poise - dt * 1.6);
    const dx = p.x - e.x, dz = p.z - e.z, d = hyp(dx, dz) || .01, a = dir(dx, dz), alive = this.phase === 'play', done = e.t >= e.dur, spdK = 1 + this.district * .03;
    e.seeT = (e.seeT || 0) - dt; if (e.seeT <= 0) { e.seeT = .1; e.see = n.sees(e.x, e.z, p.x, p.z); } const see = e.see;
    if (!e.aware && alive && ((e.enter && this.t > e.enter) || (d < 9 && see))) { e.aware = true; if (R.chance(.6)) this.emit('alert', e.x, 1, e.z, { kind: e.kind }); }
    let tx = 0, tz = 0, face = null, acc = 8, aim = null; const turn = (f, r) => { e.face += clamp(angDiff(e.face, f), -r * dt, r * dt); };
    const flow = s => { let f = 0; if (d > 9.5) s *= 1.6; if (d < 9 && see && n.walkable(e.x, e.z, p.x, p.z, false)) { _d.x = dx / d; _d.z = dz / d; } else f = n.flowDir(e.x, e.z, _d); if (f < 0) _d.x = _d.z = 0; tx = _d.x * s; tz = _d.z * s; if (s && (tx || tz)) face = dir(tx, tz); return f >= 0; };
    const wander = s => { if (e.cd < 0) { e.cd = R.range(1, 3); const w = R.range(0, TAU), g = R.chance(.6); e.wx = g ? sin(w) : 0; e.wz = g ? cos(w) : 0; } if (hyp(e.x - e.hx, e.z - e.hz) > 2.4) { const b = dir(e.hx - e.x, e.hz - e.z); e.wx = sin(b); e.wz = cos(b); } if (e.wx) { tx = e.wx * s; tz = e.wz * s; face = dir(tx, tz); if (n.hazard(e.x + e.wx * .8, e.z + e.wz * .8)) e.wx = 0; } };
    const strafe = (want, s, k = .85) => { if (R.chance(dt * .35)) e.side *= -1; const rad = clamp((d - want) * 1.3, -1.1, 1), nx = dx / d, nz = dz / d; let vx = nx * rad - nz * e.side * k, vz = nz * rad + nx * e.side * k; const l = Math.max(.7, hyp(vx, vz)); tx = vx / l * s; tz = vz / l * s; if (!n.walkable(e.x, e.z, e.x + tx * .25, e.z + tz * .25, true)) { e.bump = (e.bump || 0) + dt; if (e.bump > .15) { e.side *= -1; e.bump = 0; } } else e.bump = 0; };
    const hitP = (Rr, arc, dmg, kb, k) => d - p.r < Rr && Math.abs(angDiff(e.face, a)) < arc && n.sees(e.x, e.z, p.x, p.z) && this.hurtPlayer(dmg, e.x, e.z, kb, k);
    const dmgK = this.district > 3 ? 1 : 0;
    if (e.state === 'stagger') { acc = 14; if (done) { this.set(e, LIGHT.has(e.kind) ? 'retreat' : 'chase', .5); } }
    else if (e.state === 'recoil') { const s = 3.2; if (d < 6.5) { tx = -dx / d * s + sin(this.t * 13 + e.id) * 2; tz = -dz / d * s + cos(this.t * 11 + e.id) * 2; } face = e.face + 6 * dt; if (done) { this.set(e, 'prowl', 1); e.cd = R.range(.6, 1.4); } }
    else if (!alive) { if (e.kind === 'boss' && e.state === 'dying') { if (done) this.finishBoss(e); } else { if (e.state !== 'idle') this.set(e, 'idle', 1); wander(.8); } }
    else if (e.kind === 'walker') switch (e.state) {
      case 'idle': wander(.7); aim = e.face; if (e.aware) this.set(e, 'chase'); break;
      case 'chase': { // keep a firing distance, close in when the target is near, use cover between shots
        const melee = d < 2.6 || (e.rush || 0) > this.t; if (!see || d > 7.6) flow(2.1 * spdK); else if (melee) flow(d > 1.7 ? 2.3 * spdK : 0); else { strafe(e.variant === 1 ? 3.6 : 5.4, 1.5 * spdK); face = a; } aim = see ? a : face;
        if (d < 3.2) face = a; if (p.state === 'attack' && p.p < .22 && d < 3 && e.blockCd < 0 && Math.abs(angDiff(e.face, a)) < .9) { e.blockCd = R.range(2.6, 4.6); if (R.chance(e.variant === 1 ? .7 : .35)) { this.set(e, 'block', 1); break; } }
        if (e.cd < 0 && see) { if (d < 2.3) { if (this.token(e)) { this.set(e, 'windup', .72 - this.district * .015); this.emit('enemySwing', e.x, 1, e.z, { kind: 'walker', wind: true }); } } else if (d < 9 && Math.abs(angDiff(e.face, a)) < .7 && this.clearShot(e, p) && this.token(e)) { this.set(e, 'aimWind', .95 - this.district * .02); e.sh = a; e.tl = this.tele({ kind: 'line', x: e.x, z: e.z, x2: p.x, z2: p.z, w: .5, r: .25, dur: e.dur, owner: e.id }); this.emit('lock', e.x, 1.1, e.z, { kind: 'walker' }); } else e.cd = .2; } break; }
      case 'aimWind': { if (e.p < .74) { const T = d / 13.5 * .7; e.sh += clamp(angDiff(e.sh, dir(dx + p.vx * T, dz + p.vz * T)), -2.8 * dt, 2.8 * dt); } face = aim = e.sh; if (e.tl) { let D = 1; while (D < 11 && !n.solidAt(e.x + sin(e.sh) * D, e.z + cos(e.sh) * D)) D += .3; Object.assign(e.tl, { x: e.x, z: e.z, x2: e.x + sin(e.sh) * D, z2: e.z + cos(e.sh) * D }); } if (done) { this.set(e, 'shoot', e.variant === 2 ? .5 : .28); e.left = e.variant === 2 ? 3 : 1; e.st = 0; } break; }
      case 'shoot': { face = aim = e.sh; e.st -= dt; if (e.left > 0 && e.st <= 0) { e.left--; e.st = .15; const s = sin(e.sh), c = cos(e.sh), v = e.variant === 2 ? 14 : 13.5; e.recoil = 1; e.kx -= s * 1.4; e.kz -= c * 1.4; this.shoot('shell', 'enemy', e, e.x + s * .8 - c * .3, e.z + c * .8 + s * .3, .95, s * v, c * v, (e.variant === 2 ? 1 : 2) + (e.variant === 2 ? 0 : dmgK)); } if (done) { e.cd = R.range(.6, 1.5) / (1 + this.district * .08); const C = R.chance(.75) && this.coverSpot(e); if (C) { e.cover = C; this.set(e, 'hide', R.range(1.2, 2)); this.stat('enemyCover'); } else { if (R.chance(.35)) e.rush = this.t + 3; this.set(e, 'recover', .4); } } break; }
      case 'hide': { const C = e.cover, l = hyp(C[0] - e.x, C[1] - e.z); if (l > .25) { tx = (C[0] - e.x) / l * 2.6; tz = (C[1] - e.z) / l * 2.6; face = dir(tx, tz); if (!n.walkable(e.x, e.z, C[0], C[1], false)) e.t = e.dur; } else face = a; aim = a; if (done || d < 2.4 || (l < .3 && see)) { this.set(e, 'chase'); e.cd = Math.min(e.cd, .3); } break; }
      case 'windup': aim = e.face; if (e.p < .6) face = a; if (done) { this.set(e, 'swing', .2); this.emit('enemySwing', e.x, 1, e.z, { kind: 'walker' }); e.landed = false; } break;
      case 'swing': aim = e.face; tx = sin(e.face) * 2.6; tz = cos(e.face) * 2.6; acc = 30; if (!e.landed && e.p > .25 && hitP(2.15, 1.05, 2 + dmgK, 6, 'melee')) e.landed = true; if (done) { this.set(e, 'recover', .75); e.cd = R.range(.8, 1.5); } break;
      case 'recover': aim = e.face; if (done) this.set(e, 'chase'); break;
      case 'block': face = aim = a; if (d > 2) { tx = dx / d * 1.1; tz = dz / d * 1.1; } if (done) { this.set(e, 'chase'); e.cd = Math.min(e.cd, .3); } break;
      default: this.set(e, 'chase');
    }
    else if (LIGHT.has(e.kind)) { const bit = e.kind === 'bit', top = (bit ? 3.8 : 4.7) * spdK; switch (e.state) {
      case 'idle': wander(1.4); if (e.aware) { this.set(e, 'prowl'); e.cd = R.range(.2, 1.1); } break;
      case 'prowl': { if (!see || d > 6.4 || (d > 3 && !n.walkable(e.x, e.z, p.x, p.z, false))) { flow(top); e.cd = Math.max(e.cd, .15); } else { strafe(e.orbit, 3.5 * spdK); face = a; if (e.cd < 0) { if (this.token(e)) { const dart = d < 4.8 && n.walkable(e.x, e.z, p.x, p.z, false) && (R.chance(.55) || !this.clearShot(e, p)); if (dart) this.set(e, 'dart', .72); else this.set(e, 'shootWind', .42); this.emit('drone', e.x, .8, e.z, { kind: e.kind, dart }); } else e.cd = .3; } } break; }
      case 'shootWind': face = a; if (done) { this.set(e, 'shoot', .34); e.left = bit ? 1 : 2; e.st = 0; } break;
      case 'shoot': { face = a; e.st -= dt; if (e.left > 0 && e.st <= 0) { e.left--; e.st = .16; const T = d / 10 * R.range(.2, 1), f = dir(dx + p.vx * T, dz + p.vz * T) + R.range(-.05, .05), s = sin(f), c = cos(f); this.shoot('bolt', 'enemy', e, e.x + s * .4, e.z + c * .4, bit ? .5 : .85, s * 10, c * 10, 1); } if (done) { this.set(e, 'prowl'); e.cd = R.range(.9, 2) / (1 + this.district * .08); } break; }
      case 'dart': { if (e.p < .42) { face = a; acc = 20; tx = -dx / d * 1.4; tz = -dz / d * 1.4; e.da = a; } else { const s = 8.6; tx = sin(e.da) * s; tz = cos(e.da) * s; face = e.da; acc = 40; if (d < e.r + p.r + .24) { this.hurtPlayer(1, e.x, e.z, 3.4, 'ram'); this.emit('ram', e.x, .8, e.z, {}); this.set(e, 'retreat', .7); break; } } if (done) this.set(e, 'retreat', .5); break; }
      case 'retreat': { const b = a + Math.PI + e.side * .6; tx = sin(b) * 4.8; tz = cos(b) * 4.8; face = a; if (done) { this.set(e, 'prowl'); e.cd = R.range(.6, 1.7) / (1 + this.district * .05); } break; }
      default: this.set(e, 'prowl'); } }
    else if (e.kind === 'support') switch (e.state) {
      case 'idle': wander(.6); aim = e.face; if (e.aware) this.set(e, 'chase'); break;
      case 'chase': { if (!see || d > 7.5) flow(1.25 * spdK); else { strafe(5.6, 1.1 * spdK, .6); face = a; } aim = a; if (e.cd < 0 && d < 9.5 && this.token(e)) { this.set(e, 'mortarWind', .6); this.emit('lock', e.x, 1.1, e.z, { kind: 'support' }); } break; }
      case 'mortarWind': aim = face = a; if (done) { this.set(e, 'shoot', .4); e.recoil = 1; const N = this.district > 2 ? 2 : 1; for (let i = 0; i < N; i++) this.lob('mortar', e, p.x + p.vx * .45 + (i ? R.range(-2, 2) : 0), p.z + p.vz * .45 + (i ? R.range(-2, 2) : 0), 1.25 + i * .25, 1.25, 2, 1.2); } break;
      case 'shoot': aim = a; if (done) { this.set(e, 'chase'); e.cd = R.range(1.8, 3); } break;
      default: this.set(e, 'chase');
    }
    else { const o = this.updateBoss(e, dt, d, a, dx, dz, done, see); tx = o.tx; tz = o.tz; face = o.f; aim = o.aim ?? a; acc = o.acc || 8; }
    if (face !== null) turn(face, e.kind === 'boss' ? (e.state === 'chase' ? 2.8 : 4.5) : LIGHT.has(e.kind) ? 13 : 6.5); if (aim === null) e.aim = e.face; else e.aim += clamp(angDiff(e.aim, aim), -6 * dt, 6 * dt);
    e.vx = damp(e.vx, tx, acc, dt); e.vz = damp(e.vz, tz, acc, dt); e.kx = damp(e.kx, 0, 8, dt); e.kz = damp(e.kz, 0, 8, dt);
    const ox = e.x, oz = e.z, hit = this.move(e, (e.vx + e.kx) * dt, (e.vz + e.kz) * dt), m = hyp(e.x - ox, e.z - oz); e.spd = damp(e.spd, m / dt, 20, dt); const g = e.gait; e.gait += m; e.wall = hit;
    const L = e.kind === 'boss' ? 1.7 : e.kind === 'walker' ? .85 : 0; if (L && Math.floor(e.gait / L) !== Math.floor(g / L) && e.spd > .5 && d < 14) this.emit('estep', e.x, 0, e.z, { kind: e.kind });
  }
  clearShot(e, p) { const dx = p.x - e.x, dz = p.z - e.z, d = hyp(dx, dz) || 1; if (!this.nav.sees(e.x, e.z, p.x, p.z)) return false; return !this.enemies.some(o => { if (o === e || o.dead) return false; const u = ((o.x - e.x) * dx + (o.z - e.z) * dz) / d; return u > .3 && u < d - .3 && Math.abs((o.x - e.x) * dz - (o.z - e.z) * dx) / d < o.r + .15; }); }
  /** a reachable spot nearby that the pilot cannot see */
  coverSpot(e, R0 = 1.2, R1 = 4.6) { const n = this.nav, p = this.player; let b = null, bs = 1e9; for (let i = 0; i < 26; i++) { const a = this.rng.range(0, TAU), r = this.rng.range(R0, R1), x = e.x + sin(a) * r, z = e.z + cos(a) * r, k = n.idx(x, z); if (n.blk[k] || n.cost[k] >= 40 || n.sees(x, z, p.x, p.z) || !n.walkable(e.x, e.z, x, z)) continue; const d = hyp(x - p.x, z - p.z); if (d < 3) continue; const s = r + Math.abs(d - 6) * .5; if (s < bs) { bs = s; b = [x, z]; } } return b; }
  lob(kind, e, x, z, T, y, dmg, r) { const k = this.nav.nearestOpen(x, z, this.nav.open); if (this.nav.open[this.nav.idx(x, z)] && k >= 0) { x = this.nav.cx(k); z = this.nav.cz(k); } const c = this.level.areas.find(q => q.id === e.area); if (e.kind === 'boss' && c) { x = clamp(x, c.x0 + .5, c.x1 - .5); z = clamp(z, c.z0 + .5, c.z1 - .5); } const sx = e.x + sin(e.aim) * .4, sz = e.z + cos(e.aim) * .4, G = 12; this.projectiles.push({ id: this.nid++, kind, owner: 'enemy', src: e.id, x: sx, y, z: sz, vx: (x - sx) / T, vz: (z - sz) / T, vy: -y / T + .5 * G * T, G, dmg, r: .16, rad: r, t: 0, ttl: T, tx: x, tz: z, sx, sz }); this.tele({ kind: 'circle', x, z, r, dur: T }); this.emit('shot', sx, y, sz, { owner: 'enemy', kind, dx: sin(e.aim), dz: cos(e.aim) }); }
  updateBoss(e, dt, d, a, dx, dz, done, see) {
    const p = this.player, n = this.nav, R = this.rng, o = { tx: 0, tz: 0, f: null, aim: a, acc: 8 }, V = e.variant, rage = e.hp < e.maxHp * .5;
    switch (e.state) {
      case 'idle': o.aim = e.face; if (e.aware) { o.f = a; if (done) this.set(e, 'chase'); } break;
      case 'chase': {
        let ok = n.walkable(e.x, e.z, p.x, p.z, false, n.big), vx = dx / d, vz = dz / d; if (!ok && d > 2.6) { e.pt = (e.pt || 0) - dt; if (e.pt <= 0 || !e.path) { e.pt = .5; e.path = n.path(e.x, e.z, p.x, p.z, n.big); } if (e.path && e.path.length) { while (e.path.length > 1 && hyp(e.path[0][0] - e.x, e.path[0][1] - e.z) < .5) e.path.shift(); const l = hyp(e.path[0][0] - e.x, e.path[0][1] - e.z) || 1; vx = (e.path[0][0] - e.x) / l; vz = (e.path[0][1] - e.z) / l; } }
        const s = d > (V ? 4 : 2.6) ? (V ? 1.5 : 1.95) + (rage ? .3 : 0) : 0; o.tx = vx * s; o.tz = vz * s; o.f = d < 4 || see ? a : dir(vx, vz);
        if (e.cd < 0) { const c = []; if (d < 3.6) c.push('slam', 'slam'); if (d > 3 && see) c.push('rocket'); if (d > 5) c.push('rocket'); if (V === 0) { if (d > 3.6 && ok) c.push('charge', 'charge'); if (d > 2.6 && see) c.push('burst'); } else { if (d > 2.4) c.push('beam', 'beam'); if ((e.sum || 0) < 3 && e.hp < e.maxHp * (.8 - .25 * (e.sum || 0)) && this.enemies.length < 5) c.push('deploy', 'deploy', 'deploy'); if (see) c.push('burst'); }
          if (!c.length) break; let k = R.pick(c); if (k === e.last) k = R.pick(c); e.last = k; this.emit('bossTell', e.x, 2, e.z, { what: k });
          if (k === 'slam') { const f = Math.min(1.8, d); this.set(e, 'slamWind', rage ? .85 : 1); e.tl = this.tele({ kind: 'circle', x: e.x + sin(a) * f, z: e.z + cos(a) * f, r: V ? 2.9 : 2.5, dur: e.dur }); }
          else if (k === 'charge') { let D = 1; while (D < 12 && !n.big[n.idx(e.x + sin(a) * D, e.z + cos(a) * D)]) D += .25; this.set(e, 'chargeWind', .9); e.ca = a; e.cD = D; e.tl = this.tele({ kind: 'line', x: e.x, z: e.z, x2: e.x + sin(a) * (D + 1.1), z2: e.z + cos(a) * (D + 1.1), w: 2.4, r: 1.2, dur: .9 }); }
          else if (k === 'rocket') this.set(e, 'rocketWind', .6); else if (k === 'burst') { this.set(e, 'burstWind', .85); e.sh = a; e.tl = this.tele({ kind: 'line', x: e.x, z: e.z, x2: e.x + sin(a) * 10, z2: e.z + cos(a) * 10, w: .9, r: .45, dur: .85 }); }
          else if (k === 'beam') { const sd = R.chance(.5) ? 1 : -1; this.set(e, 'beamWind', 1); e.sw = sd; e.beamA = a - sd * .85; e.tl = this.tele({ kind: 'line', x: e.x, z: e.z, x2: e.x, z2: e.z, w: .7, r: .35, dur: 1 }); } else { this.set(e, 'deployWind', .8); e.sum = (e.sum || 0) + 1; } } break; }
      case 'slamWind': o.f = o.aim = dir((e.tl || p).x - e.x, (e.tl || p).z - e.z); if (done) { const t = e.tl; this.set(e, 'slam', .35); if (t) { this.emit('slam', t.x, 0, t.z, { r: t.r }); if (hyp(p.x - t.x, p.z - t.z) < t.r + .15) this.hurtPlayer(3, e.x, e.z, 8, 'slam'); for (const q of this.enemies.slice()) if (q !== e && hyp(q.x - t.x, q.z - t.z) < t.r) this.hurtEnemy(q, 4, 0, 1, 5, { world: true, blast: true, heavy: true }); } } break;
      case 'slam': o.aim = e.face; if (done) this.set(e, 'stunned', rage ? .7 : .95); break;
      case 'chargeWind': o.f = o.aim = e.ca; if (done) { this.set(e, 'charge', e.cD / 10.5 + .05); e.landed = false; this.emit('charge', e.x, .5, e.z); } break;
      case 'charge': { o.tx = sin(e.ca) * 10.5; o.tz = cos(e.ca) * 10.5; o.acc = 40; o.f = o.aim = e.ca; if (!e.landed && d < e.r + p.r + .3) e.landed = this.hurtPlayer(3, e.x - sin(e.ca), e.z - cos(e.ca), 9, 'charge'); if (done || (e.wall && e.p > .3)) { this.emit('chargeHit', e.x + sin(e.ca) * 1.2, 1, e.z + cos(e.ca) * 1.2); this.set(e, 'stunned', 1.5); e.vx = e.vz = 0; } break; }
      case 'stunned': o.aim = e.face; if (done) { this.set(e, 'chase'); e.cd = R.range(.6, 1.3) * (rage ? .7 : 1); } break;
      case 'rocketWind': o.f = a; if (done) { this.set(e, 'rocket', .5); const N = (V ? 5 : 4) + (rage ? 1 : 0); for (let i = 0; i < N; i++) { const q = R.range(0, TAU), j = i ? R.range(1.3, 3) : 0; this.lob('rocket', e, p.x + p.vx * .5 + sin(q) * j, p.z + p.vz * .5 + cos(q) * j, R.range(.95, 1.3), 2.6, 2, 1.15); } } break;
      case 'burstWind': if (e.p < .6) e.sh += clamp(angDiff(e.sh, a), -1.8 * dt, 1.8 * dt); o.f = o.aim = e.sh; if (e.tl) { let D = 1; while (D < 13 && !n.solidAt(e.x + sin(e.sh) * D, e.z + cos(e.sh) * D)) D += .3; Object.assign(e.tl, { x: e.x, z: e.z, x2: e.x + sin(e.sh) * D, z2: e.z + cos(e.sh) * D }); } if (done) { this.set(e, 'burstshoot', .75); e.left = 5; e.st = 0; } break;
      case 'burstshoot': o.f = o.aim = e.sh; e.st -= dt; if (e.left > 0 && e.st <= 0) { e.left--; e.st = .13; e.recoil = 1; const q = e.sh + R.range(-.07, .07), s = sin(q), c = cos(q), sd = e.left % 2 ? .8 : -.8; this.shoot('shell', 'enemy', e, e.x + s * 1.35 + c * sd, e.z + c * 1.35 - s * sd, 1.05, s * 12, c * 12, 1); } if (done) { this.set(e, 'chase'); e.cd = R.range(.8, 1.6); } break;
      case 'beamWind': o.f = o.aim = e.beamA; if (e.tl) this.beamTo(e, e.tl); if (done) { this.set(e, 'beam', 1.75); this.emit('beam', e.x, 1.4, e.z); } break;
      case 'beam': { e.beamA += e.sw * 1.0 * dt * (rage ? 1.15 : 1); o.f = o.aim = e.beamA; e.bm ||= {}; this.beamTo(e, e.bm); const c = Math.abs(angDiff(e.beamA, a)); if (c < 1.2 && d < e.beamLen + .3 && Math.abs(sin(c)) * d < .3 + p.r * .7) this.hurtPlayer(2, e.x, e.z, 5, 'beam'); for (const q of this.enemies.slice()) if (q !== e && q.haz <= 0) { const b = dir(q.x - e.x, q.z - e.z), l = hyp(q.x - e.x, q.z - e.z), k = Math.abs(angDiff(e.beamA, b)); if (k < 1.2 && l < e.beamLen + .3 && Math.abs(sin(k)) * l < .3 + q.r * .7) { q.haz = .5; this.hurtEnemy(q, 3, sin(b), cos(b), 4, { world: true }); } } const dr = this.level.props.find(q => q.kind === 'drums' && !q.gone && hyp(q.x - e.bm.x2, q.z - e.bm.z2) < .8); if (dr) this.fuses.push({ q: dr, t: .1 }); if (done) { this.set(e, 'stunned', 1.2); } break; }
      case 'deployWind': if (done) { this.set(e, 'deploy', .5); this.emit('release', e.x, 1.6, e.z, { kind: 'drone' }); for (let i = 0; i < 3; i++) { const q = i / 3 * TAU + e.face; this.spawn('drone', e.x + sin(q) * 1.9, e.z + cos(q) * 1.9, { aware: true, scent: true, area: e.area }); } } break;
      case 'dying': o.aim = e.face; if (done) this.finishBoss(e); break;
      case 'rocket': case 'deploy': case 'stagger': if (done) { this.set(e, 'chase'); e.cd = R.range(.8, 1.6) * (rage ? .75 : 1); } break;
      default: this.set(e, 'chase');
    } return o;
  }
  beamTo(e, t) { let D = 1.2; const s = sin(e.beamA), c = cos(e.beamA); while (D < 14 && !this.nav.solidAt(e.x + s * D, e.z + c * D)) D += .15; e.beamLen = D; Object.assign(t, { x: e.x, z: e.z, x2: e.x + s * D, z2: e.z + c * D }); }
  finishBoss(e) { this.emit('bossDie', e.x, 1, e.z, { variant: e.variant, face: e.face }); this.stat('bosses'); this.kill(e, 0, 1); for (const o of this.enemies.slice()) if (!o.dead && o !== e && hyp(o.x - e.x, o.z - e.z) < 9) this.hurtEnemy(o, 99, 0, 1, 4, { world: true, blast: true }); }
  separate() {
    const E = this.enemies, p = this.player, M = { walker: 3, drone: .7, support: 5, bit: .7, boss: 90 }; const go = this.phase === 'play'; if (this.phase === 'evac') return;
    for (let it = 0; it < 2; it++) {
      for (let i = 0; i < E.length; i++) { const a = E[i]; for (let j = i + 1; j < E.length; j++) { const b = E[j], dx = b.x - a.x, dz = b.z - a.z, m = a.r + b.r, q = dx * dx + dz * dz; if (q < m * m) { const d = Math.sqrt(q) || .01, o = m - d, w = M[b.kind] / (M[a.kind] + M[b.kind]); a.x -= (dx / d || 1) * o * w; a.z -= dz / d * o * w; b.x += (dx / d || 1) * o * (1 - w); b.z += dz / d * o * (1 - w); a._t = b._t = true; } }
        const dx = p.x - a.x, dz = p.z - a.z, m = a.r + p.r, q = dx * dx + dz * dz; if (q < m * m && go) { const d = Math.sqrt(q) || .01, o = m - d, w = 5 / (5 + M[a.kind]); a.x -= (dx / d || 1) * o * w; a.z -= dz / d * o * w; p.x += (dx / d || 1) * o * (1 - w); p.z += dz / d * o * (1 - w); a._t = true; this._pt = true; } }
      for (const a of E) if (a._t) { this.nav.resolve(a, a.r); a._t = false; } if (this._pt) { this.nav.resolve(p, p.r); this._pt = false; }
    }
    if (go) for (const a of E) { const dx = p.x - a.x, dz = p.z - a.z, d = hyp(dx, dz) || .01, o = a.r + p.r - d; if (o > .005) { p.x += dx / d * o; p.z += dz / d * o; this.nav.resolve(p, p.r); const ex = a.x - p.x, ez = a.z - p.z, l = hyp(ex, ez) || .01, k = a.r + p.r - l; if (k > .005) { a.x += ex / l * k; a.z += ez / l * k; this.nav.resolve(a, a.r); } } }
  }

  // ------------------------------------------------------------ world
  updateWorld(dt) {
    const p = this.player, L = this.level;
    for (const d of L.doors) { d.flash = Math.max(0, (d.flash || 0) - dt * 7); if (d.kind === 'gate' && d.opening && d.open < 1) d.open = Math.min(1, d.open + dt * .95); }
    for (const q of L.props) { if (q.kind === 'supply' && q.used && q.open < 1 && (p.act !== q || p.fired)) q.open = Math.min(1, q.open + dt * 4); if (q.kind === 'station') q.active = damp(q.active || 0, hyp(q.x - p.x, q.z - p.z) < 3.4 ? 1 : 0, 5, dt); }
    if (this.fuses.length) { for (const f of this.fuses) { f.t -= dt; if (f.t <= 0) this.blowDrums(f.q); } this.fuses = this.fuses.filter(f => f.t > 0 && !f.q.gone); }
    const zap = (e, dmg, dx, dz) => { if (e.haz > 0 || e.dead || e.state === 'dying') return false; e.haz = .7; this.stat('hazardHits'); this.hurtEnemy(e, dmg, dx, dz, 4, { world: true, blast: true }); return true; };
    for (const h of L.hazards) {
      if (h.dead) continue; const T = HAZ[h.kind], P = T[0] + T[1] + T[2]; h.t += dt; h.flash = Math.max(0, (h.flash || 0) - dt * 7); const c = h.t % P, ph = c < T[0] ? 'off' : c < T[0] + T[1] ? 'warn' : 'on', nearP = hyp(h.x - p.x, h.z - p.z) < 14;
      if (h.kind === 'turret') { this.updateTurret(h, ph, dt, nearP); continue; }
      if (ph !== h.phase) { h.phase = ph; if (nearP && ph !== 'off') this.emit(h.kind + (ph === 'warn' ? 'Warn' : 'On'), h.x, 0, h.z, { id: h.id, x0: h.x0, z0: h.z0, x1: h.x1, z1: h.z1, nx: h.nx, nz: h.nz, len: h.len }); }
      if (ph === 'on') { const m = h.kind === 'plate' ? 0 : .15, ins = e => e.x > h.x0 - m && e.x < h.x1 + m && e.z > h.z0 - m && e.z < h.z1 + m; const ox = h.kind === 'plate' ? h.x : p.x - h.nx, oz = h.kind === 'plate' ? h.z : p.z - h.nz;
        if (ins(p) && this.hurtPlayer(1, ox, oz, 5, h.kind)) this.emit(h.kind === 'plate' ? 'zap' : 'burn', p.x, .6, p.z); for (const e of this.enemies.slice()) if (ins(e)) { const dx = h.kind === 'jet' ? h.nx : e.x - h.x, dz = h.kind === 'jet' ? h.nz : e.z - h.z, d = hyp(dx, dz) || 1; if (zap(e, 3, dx / d, dz / d)) this.emit(h.kind === 'plate' ? 'zap' : 'burn', e.x, .6, e.z); } }
    }
    for (const t of this.telegraphs) { t.t += dt; t.p = clamp(t.t / t.dur, 0, 1); } if (this.telegraphs.length) this.telegraphs = this.telegraphs.filter(t => !t.dead && t.t < t.dur + .05);
  }
  /** broken automated defences: they sweep, lock on to ANY machine, and fire */
  updateTurret(h, ph, dt, nearP) {
    const p = this.player; if (ph === 'off') { h.aim += Math.sin(h.t * .7 + h.id) * 1.4 * dt; if (h.phase !== 'off') h.phase = 'off'; return; } if (!nearP) { h.phase = 'off'; h.t = 0; return; }
    if (ph !== h.phase) { if (ph === 'warn') { let b = null, bd = 8.5; for (const e of [p, ...this.enemies]) { const d = hyp(e.x - h.x, e.z - h.z); if (d < bd && this.clearFrom(h, e)) { bd = d; b = e; } } if (!b) { h.t = 0; h.phase = 'off'; return; } h.lock = b; h.aim = dir(b.x - h.x, b.z - h.z); h.tl = this.tele({ kind: 'line', x: h.x, z: h.z, x2: b.x, z2: b.z, w: .4, r: .2, dur: HAZ.turret[1], owner: h.id }); this.emit('turretWarn', h.x, 1.2, h.z, { id: h.id }); } else { h.shots = 5; h.st = 0; } h.phase = ph; }
    if (ph === 'warn') { const b = h.lock; if (b && !b.dead) h.aim += clamp(angDiff(h.aim, dir(b.x - h.x, b.z - h.z)), -1.5 * dt, 1.5 * dt); let D = .8; while (D < 11 && !this.nav.solidAt(h.x + sin(h.aim) * D, h.z + cos(h.aim) * D)) D += .3; if (h.tl) Object.assign(h.tl, { x2: h.x + sin(h.aim) * D, z2: h.z + cos(h.aim) * D }); }
    else { h.st -= dt; if (h.shots > 0 && h.st <= 0) { h.shots--; h.st = .15; const a = h.aim + this.rng.range(-.05, .05), s = sin(a), c = cos(a), x = h.x + s * .75, z = h.z + c * .75; this.projectiles.push({ id: this.nid++, kind: 'bolt', owner: 'hazard', src: h.id, x, y: 1, z, vx: s * 10, vz: c * 10, vy: 0, dmg: 1, r: .08, t: 0, ttl: 1.2, sx: x, sz: z }); this.emit('shot', x, 1.15, z, { owner: 'hazard', kind: 'bolt', dx: s, dz: c }); } }
  }
  clearFrom(h, e) { const d = hyp(e.x - h.x, e.z - h.z) || 1, k = Math.min(1, .75 / d); return this.nav.sees(h.x + (e.x - h.x) * k, h.z + (e.z - h.z) * k, e.x, e.z); }
  updatePickups(dt) {
    const p = this.player, calm = !this.near(p, 7), ok = this.phase === 'play';
    for (const q of this.pickups) { q.t += dt; const dx = p.x - q.x, dz = p.z - q.z, d = hyp(dx, dz) || .01, want = q.kind !== 'kit' || p.kits < MAXKITS; if (!q.pulled && ok && q.t > .45 && want && d < (calm ? 5.5 : 3.6) && this.nav.sees(q.x, q.z, p.x, p.z)) q.pulled = true;
      if (q.pulled && ok) { q.sp = Math.min(15, (q.sp || 1) + dt * 26); const m = Math.min(d, q.sp * dt); q.x += dx / d * m; q.z += dz / d * m; q.y = damp(q.y, .9, 8, dt); if (d < .6) { q.dead = true; if (q.kind === 'kit') { p.kits++; this.emit('kit', q.x, q.y, q.z); this.stat('kit'); } else { this.salvage += q.v; if (q.kind === 'cell') { p.pulseCd = Math.max(0, p.pulseCd - .8); this.stat('cell'); } this.emit('salvage', q.x, q.y, q.z, { amount: q.v, kind: q.kind }); this.stat('salvage', q.v); } this.progress(); } }
      else { q.vy -= 14 * dt; q.y += q.vy * dt; q.x += q.vx * dt; q.z += q.vz * dt; if (q.y < .16) { q.y = .16; q.vy = Math.abs(q.vy) > 1.2 ? -q.vy * .4 : 0; q.vx *= .55; q.vz *= .55; } this.nav.resolve(q, q.r); } }
    this.pickups = this.pickups.filter(q => !q.dead);
  }
  updateProjectiles(dt) {
    const p = this.player, n = this.nav; for (const q of this.projectiles) {
      q.t += dt; if (q.G) { q.vy -= q.G * dt; q.x += q.vx * dt; q.y += q.vy * dt; q.z += q.vz * dt; if (q.t >= q.ttl) { q.dead = true; this.explode(q.tx, q.tz, q.rad, 2, q.dmg, q.kind, q.src); } continue; }
      if (q.t > q.ttl) { q.dead = true; continue; } const sp = hyp(q.vx, q.vz), st = Math.max(1, Math.ceil(sp * dt / .14)), nx = q.vx / sp, nz = q.vz / sp;
      for (let i = 0; i < st && !q.dead; i++) { q.x += q.vx * dt / st; q.z += q.vz * dt / st;
        const s = n.solidAt(q.x, q.z); if (s) { q.dead = true; const pr = s.prop, D = s.d; this.emit('ricochet', q.x - nx * .1, q.y, q.z - nz * .1, { dx: nx, dz: nz, kind: q.kind, owner: q.owner, mat: D ? 'metal' : pr ? (/car|van|truck|bus|tram|apc|contain|machine|gener|turret|mech|pipes|supply|station|trans|fork|drums|light|sign/.test(pr.kind) ? 'metal' : 'stone') : /stack|tanks|freighter|factory|warehouse|hangar/.test(s.lot.kind) ? 'metal' : 'stone' }); if (q.owner === 'player') { if (pr && pr.kind === 'drums') { pr.hp -= q.dmg; if (pr.hp <= 0) this.fuses.push({ q: pr, t: .02 }); } if (pr && pr.kind === 'turret') { const h = this.level.hazards.find(h => h.prop === pr.id); if (h && !h.dead) this.hurtTurret(h, q.dmg); } if (D && D.kind === 'barricade') this.hurtBarricade(D, q.dmg, q.x, q.z); } else if (pr && pr.kind === 'drums' && q.kind === 'shell') this.fuses.push({ q: pr, t: .02 }); else if (D && D.kind === 'barricade') this.hurtBarricade(D, q.dmg, q.x, q.z); break; }
        if (q.owner !== 'player' && hyp(p.x - q.x, p.z - q.z) < p.r * .86 + q.r) { if (p.state === 'dash' && p.invuln > 0) continue; q.dead = true; if (!this.hurtPlayer(q.dmg, q.x - nx, q.z - nz, q.kind === 'shell' ? 5 : 2.4, q.owner === 'hazard' ? 'turret' : q.kind)) this.emit('ricochet', q.x, q.y, q.z, { dx: nx, dz: nz, kind: q.kind, owner: q.owner, mat: 'metal' }); break; }
        for (const e of this.enemies) if (!e.dead && e.id !== q.src && hyp(e.x - q.x, e.z - q.z) < e.r + q.r) { q.dead = true; this.hurtEnemy(e, q.owner === 'player' ? q.dmg : 1, nx, nz, q.owner === 'player' ? (e.kind === 'walker' ? .9 : 2.2) : 1.5, { last: q.last, world: q.owner !== 'player' }); break; } } }
    if (this.projectiles.length) this.projectiles = this.projectiles.filter(q => !q.dead);
  }
}
