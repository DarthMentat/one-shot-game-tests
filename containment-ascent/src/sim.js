// The whole game simulation (pure; runs in node for soak tests). Views only read it.
import { RNG, LEVELS, clamp, lerp, damp, angDiff, TAU } from './data.js';
import { generateLevel } from './levelgen.js';
import { Nav } from './nav.js';
import { Autopilot } from './autopilot.js';

export const COST = [40, 90, 150, 230], MAXUP = 4, UPS = ['blade', 'health', 'flare'];
const ATK = [null, { dur: .37, range: 1.75, arc: 1.35, dmg: 1, step: 2.6, kb: 3.2 }, { dur: .37, range: 1.8, arc: 1.4, dmg: 1, step: 2.4, kb: 3.6 }, { dur: .56, range: 2.1, arc: 2.7, dmg: 2, step: 3.4, kb: 7.5, heavy: true }];
const fx = a => Math.sin(a), fz = a => Math.cos(a), dir = (x, z) => Math.atan2(x, z);
const _d = { x: 0, z: 0 };

export class Sim {
  constructor(seed = 1) { this.seed = seed >>> 0; this.run = 0; this.rng = new RNG(this.seed ^ 0x9e3779b9); this.mode = 'attract'; this.events = []; this.nid = 1e5; this.ai = new Autopilot(this); this.startLevel = 0; this.god = false; this.newRun(); }
  emit(type, x, y, z, o) { const e = { type, x, y, z, ...o }; this.events.push(e); if (this.events.length > 400) this.events.shift(); return e; }
  newRun() {
    this.run++; this.t = 0; this.credits = 0; this.slain = 0; this.levelsCleared = 0; this.hitstop = 0; this.phase = 'play'; this.phaseT = 0; this.runTime = 0; this.runSeed = this.rng.int(1, 2 ** 31);
    this.player = { x: 0, y: 0, z: 0, vx: 0, vz: 0, kx: 0, kz: 0, face: 0, r: .38, hp: 6, maxHp: 6, meds: 1, hasKey: false, upg: { health: 0, blade: 0, flare: 0 }, state: 'move', t: 0, dur: 1, p: 0, combo: 0, spd: 0, gait: 0, flash: 0, flareBoost: 0, invuln: 0, dodgeCd: 0, flareCd: 0, buf: 0, chain: 0, act: null };
    this.ai.reset(this.runSeed); this.loadLevel(this.startLevel);
  }
  loadLevel(i) {
    const L = this.level = generateLevel(i, (this.runSeed + i * 104729) >>> 0); this.nav = new Nav(L); this.levelTime = 0; this.floor = i;
    this.enemies = []; this.projectiles = []; this.pickups = []; this.telegraphs = []; this.flowT = 0; this.visited = new Set(); this.boss = null; this.tokens = 0;
    const p = this.player; Object.assign(p, { x: L.entry.x, z: L.entry.z, face: L.entry.face, vx: 0, vz: 0, kx: 0, kz: 0, hasKey: false, state: 'move', t: 0, p: 0, invuln: 1.2, act: null }); p.y = L.floorY(p.x, p.z);
    for (const s of L.spawns) this.spawn(s.kind, s.x, s.z, { room: s.room });
    this.emit('levelStart', p.x, p.y, p.z, { index: i }); this.ai.onLevel();
  }
  spawn(kind, x, z, o = {}) {
    const lv = this.floor, rng = this.rng, H = { subject: 4 + lv * .8, vermin: 2 + lv * .4, amorph: 4 + lv * .6, boss: 40 + lv * 10 }, R = { subject: .42, vermin: .3, amorph: .62, boss: 1.15 };
    const e = { id: this.nid++, kind, x, z, y: 0, vx: 0, vz: 0, kx: 0, kz: 0, face: rng.range(-3, 3), r: R[kind], hp: Math.round(H[kind]), maxHp: 1, state: 'idle', t: 0, dur: 1, p: 0, spd: 0, gait: rng.range(0, 3), flash: 0, gen: 0, variant: kind === 'boss' ? Math.floor(lv / 3) : rng.int(0, 2), seed: rng.int(1, 1e6), aware: false, hop: 0, blocking: false, room: o.room, cd: rng.range(.3, 1.4), delay: rng.range(.15, .8), side: rng.chance(.5) ? 1 : -1, blockCd: rng.range(.5, 2), tok: false, hx: x, hz: z, hitId: -1, enter: 0, haz: 0, orbit: rng.range(2.6, 3.6) };
    Object.assign(e, o); if (kind === 'amorph' && e.gen) { e.r = .42; e.hp = Math.round(2 + lv * .3); } e.maxHp = e.hp; this.nav.resolve(e, e.r, true); e.y = this.level.floorY(e.x, e.z); this.enemies.push(e); if (kind === 'boss') this.boss = e; return e;
  }
  set(e, state, dur = 1) { if (e.tok && !/wind|swing|dart|bite|squash|leap/i.test(state)) { e.tok = false; this.tokens--; } e.state = state; e.t = 0; e.dur = dur; e.p = 0; e.blocking = state === 'block'; }
  token(e) { if (e.tok) return true; if (this.tokens >= 2 + (this.floor > 2 ? 1 : 0) + (this.floor > 6 ? 1 : 0)) return false; e.tok = true; this.tokens++; return true; }

  step(dt, human) {
    this.phaseT += dt; const p = this.player;
    if (this.hitstop > 0) { this.hitstop -= dt; return; }
    this.t += dt; this.runTime += dt; this.levelTime += dt;
    if (this.phase === 'play') { const inp = this.mode === 'attract' ? this.ai.think(dt) : human; this.updatePlayer(dt, inp || {}); }
    else if (this.phase === 'ascend') this.updateAscend(dt); else { this.tick(p, dt); p.kx = damp(p.kx, 0, 6, dt); p.kz = damp(p.kz, 0, 6, dt); if (this.phase === 'dead') this.move(p, p.kx * dt, p.kz * dt); }
    if (this.phase === 'dead' && this.phaseT > 7) { this.newRun(); return; } if (this.phase === 'escaped' && this.phaseT > 7.5) { this.newRun(); return; }
    this.flowT -= dt; if (this.flowT <= 0) { this.flowT = .2; this.nav.flow(p.x, p.z); }
    for (let i = this.enemies.length - 1; i >= 0; i--) { const e = this.enemies[i]; if (e) this.updateEnemy(e, dt); }
    this.enemies = this.enemies.filter(e => !e.dead); this.separate(); this.hunt(dt); this.updateWorld(dt); this.updatePickups(dt); this.updateProjectiles(dt);
  }
  /** when it has been quiet for a moment the nearest unaware creatures pick up the survivor's scent and come looking */
  hunt(dt) { const p = this.player; if (this.phase !== 'play') return; if (this.near(p, 8)) { this.quiet = 0; return; } this.quiet = (this.quiet || 0) + dt; if (this.quiet < 1.1 || this.levelTime < 2.5) return; this.quiet = 0; let b = null, bd = 26; for (const e of this.enemies) { if (e.aware || e.kind === 'boss' || (this.boss && e.room === this.level.exitRoom)) continue; const d = Math.hypot(e.x - p.x, e.z - p.z); if (d < bd) { bd = d; b = e; } } if (b) for (const e of this.enemies) if (e.room === b.room && Math.hypot(e.x - b.x, e.z - b.z) < 3.4 && !e.aware) { e.aware = true; e.scent = true; } }
  tick(e, dt) { e.t += dt; e.p = clamp(e.t / e.dur, 0, 1); e.flash = Math.max(0, e.flash - dt * 7); }
  move(e, dx, dz, stairs) { const d = Math.hypot(dx, dz), n = Math.max(1, Math.ceil(d / (e.r * .6))); let hit = false; for (let i = 0; i < n; i++) { e.x += dx / n; e.z += dz / n; if (this.nav.resolve(e, e.r, !stairs)) hit = true; } e.y = this.level.floorY(e.x, e.z); return hit; }

  // ------------------------------------------------------------ survivor
  updatePlayer(dt, inp) {
    const p = this.player, L = this.level; this.tick(p, dt); p.invuln = Math.max(0, p.invuln - dt); p.dodgeCd = Math.max(0, p.dodgeCd - dt); p.flareCd = Math.max(0, p.flareCd - dt); p.flareBoost = Math.max(0, p.flareBoost - dt * 1.8); p.chain = Math.max(0, p.chain - dt);
    if (inp.attack) p.buf = .22; else p.buf = Math.max(0, p.buf - dt);
    let mx = inp.mx || 0, mz = inp.mz || 0; const ml = Math.hypot(mx, mz); if (ml > 1) { mx /= ml; mz /= ml; }
    let tvx = 0, tvz = 0, acc = 16; const st = p.state;
    const canAct = st === 'move' || (st === 'attack' && p.p > .62) || (st === 'use' && p.p > .9);
    // dodge cancels everything except being hurt / healing
    if (inp.dodge && p.dodgeCd <= 0 && (canAct || (st === 'attack' && (p.p < .2 || p.p > .5)) || st === 'use')) { const a = ml > .15 ? dir(mx, mz) : p.face + Math.PI; p.dx = fx(a); p.dz = fz(a); if (ml > .15) p.face = a; this.stat('dodge'); this.set(p, 'dodge', .42); p.dodgeCd = .72; p.invuln = Math.max(p.invuln, .3); p.act = null; p.buf = 0; this.emit('dodge', p.x, p.y, p.z, { dx: p.dx, dz: p.dz }); }
    else if (inp.flare && p.flareCd <= 0 && canAct) { this.aim(p, 3.4); this.set(p, 'flare', .5); p.fired = false; p.flareCd = 3.2; p.act = null; }
    else if (p.buf > 0 && canAct) { const n = st === 'attack' ? (p.combo % 3) + 1 : p.chain > 0 ? (p.combo % 3) + 1 : 1; p.combo = n; p.buf = 0; if (ml > .2) p.face = dir(mx, mz); this.aim(p, 3.1); this.set(p, 'attack', ATK[n].dur); p.hitSet = new Set(); p.swung = false; p.act = null; }
    else if ((inp.inject || (p.hp <= Math.max(2, Math.floor(p.maxHp * .4)))) && p.meds > 0 && p.hp < p.maxHp && st === 'move' && !this.imminent(p)) { this.set(p, 'inject', .62); p.fired = false; }
    switch (p.state) {
      case 'move': { tvx = mx * 4.25; tvz = mz * 4.25; if (ml > .12) p.face += clamp(angDiff(p.face, dir(mx, mz)), -13 * dt, 13 * dt); this.interact(p); break; }
      case 'attack': { const A = ATK[p.combo]; if (!p.swung && p.p > .22) { p.swung = true; this.stat('combo' + p.combo); this.emit('swing', p.x, p.y + 1.1, p.z, { combo: p.combo, face: p.face }); } let near = 9; for (const e of this.enemies) { const dx = e.x - p.x, dz = e.z - p.z, d = Math.hypot(dx, dz) - e.r - p.r; if (Math.abs(angDiff(p.face, dir(dx, dz))) < 1) near = Math.min(near, d); } const s = p.p < .42 && near > .35 ? A.step : 0; tvx = fx(p.face) * s + mx * .7; tvz = fz(p.face) * s + mz * .7; acc = 22; if (p.p >= .27 && p.p <= .52) this.strike(p, A); if (p.p >= 1) { p.chain = .28; this.set(p, 'move'); } break; }
      case 'dodge': { const s = 8.6 * (1 - .55 * p.p); p.vx = tvx = p.dx * s; p.vz = tvz = p.dz * s; if (p.p >= 1) this.set(p, 'move'); break; }
      case 'flare': { tvx = fx(p.face) * .8; tvz = fz(p.face) * .8; if (!p.fired && p.p > .3) { p.fired = true; p.flareBoost = 1; const R = 3 + p.upg.flare * .3; this.emit('flareSwing', p.x + fx(p.face) * .8, p.y + 1.2, p.z + fz(p.face) * .8, { face: p.face, r: R }); this.repel(p, R); } if (p.p >= 1) this.set(p, 'move'); break; }
      case 'inject': { tvx = mx * 1.5; tvz = mz * 1.5; if (!p.fired && p.p > .5) { p.fired = true; p.meds--; p.hp = Math.min(p.maxHp, p.hp + 3); this.emit('inject', p.x, p.y + 1, p.z); this.stat('inject'); } if (p.p >= 1) this.set(p, 'move'); break; }
      case 'use': { if (p.act) { p.face += clamp(angDiff(p.face, dir(p.act.x - p.x, p.act.z - p.z)), -12 * dt, 12 * dt); if (!p.fired && p.p > .55) { p.fired = true; this.finishUse(p); } } if (p.p >= 1) { p.act = null; this.set(p, 'move'); } break; }
      case 'hurt': { if (p.p >= 1) this.set(p, 'move'); break; }
    }
    if (p.state !== 'dodge') { p.vx = damp(p.vx, tvx, acc, dt); p.vz = damp(p.vz, tvz, acc, dt); }
    p.kx = damp(p.kx, 0, 9, dt); p.kz = damp(p.kz, 0, 9, dt);
    const ox = p.x, oz = p.z; this.move(p, (p.vx + p.kx) * dt, (p.vz + p.kz) * dt, true); const m = Math.hypot(p.x - ox, p.z - oz); p.spd = damp(p.spd, m / dt, 25, dt);
    if (p.state === 'move') { const g = p.gait; p.gait += m; if (Math.floor(p.gait / .78) !== Math.floor(g / .78) && p.spd > .8) this.emit('step', p.x, p.y, p.z, { surface: this.surface(p.x, p.z), run: p.spd > 3 }); }
    const r = L.rooms.find(r => p.x > r.x0 && p.x < r.x1 && p.z > r.z0 && p.z < r.z1); this.room = r ? r.id : null; if (r && !this.visited.has(r.id)) { this.visited.add(r.id); this.progress(); for (const e of this.enemies) if (e.room === r.id && !e.aware) e.enter = this.t + e.delay; }
    const S = L.stairwell, into = S.axis === 'z' ? S.z1 - p.z : S.x1 - p.x; if (p.x > S.x0 && p.x < S.x1 && p.z > S.z0 && p.z < S.z1 && into > .75) { this.phase = 'ascend'; this.phaseT = 0; this.set(p, 'climb', 2.4); this.levelsCleared++; this.emit('ascend', p.x, p.y, p.z); this.stat('ascend'); }
  }
  surface(x, z) { const t = this.level.def.theme; for (const d of this.level.decor) if (d.kind === 'puddle' && Math.hypot(d.x - x, d.z - z) < d.s * .85) return 'water'; return t === 'vault' || t === 'reactor' || (this.level.zoneAt(x, z) || {}).axis ? 'metal' : 'concrete'; }
  stat(k, n = 1) { (this.stats ||= {})[k] = (this.stats[k] || 0) + n; (this.first ||= {})[k] ??= this.t; }
  progress() { this.ai.lastProgress = this.t; }
  imminent(p) { return this.enemies.some(e => e.aware && Math.hypot(e.x - p.x, e.z - p.z) < 2.6 && /windup|swing|dart|squash|leap|Wind|slam|charge/.test(e.state)); }
  aim(p, R) { let b = null, bs = 1e9; for (const e of this.enemies) { const dx = e.x - p.x, dz = e.z - p.z, d = Math.hypot(dx, dz) - e.r; if (d > R) continue; const a = Math.abs(angDiff(p.face, dir(dx, dz))); if (a > 1.9) continue; const s = d + a * .8; if (s < bs) { bs = s; b = e; } } if (b) p.face = dir(b.x - p.x, b.z - p.z); return b; }
  strike(p, A) {
    for (const e of this.enemies) { if (e.dead || p.hitSet.has(e.id) || e.state === 'dying') continue; const dx = e.x - p.x, dz = e.z - p.z, d = Math.hypot(dx, dz) || .01; if (d - e.r > A.range - .1 || Math.abs(angDiff(p.face, dir(dx, dz))) > A.arc || !this.nav.sees(p.x, p.z, e.x, e.z)) continue; p.hitSet.add(e.id); this.hurtEnemy(e, A.dmg * (1 + .34 * p.upg.blade), dx / d, dz / d, A.kb, !!A.heavy); }
    if (A.heavy && p.p > .4 && !p.hitSet.has('f')) { p.hitSet.add('f'); p.flareBoost = Math.max(p.flareBoost, .5); this.repel(p, 1.9, true); }
  }
  repel(p, R, soft) { let n = 0; for (const e of this.enemies) { const dx = e.x - p.x, dz = e.z - p.z, d = Math.hypot(dx, dz) || .01; if (d - e.r > R || (e.kind !== 'vermin' && e.kind !== 'amorph') || !this.nav.sees(p.x, p.z, e.x, e.z)) continue; n++; this.set(e, 'recoil', soft ? .6 : 1.25); const k = soft ? 3 : 6.5; e.kx = dx / d * k; e.kz = dz / d * k; e.aware = true; if (n < 4) this.emit('squeal', e.x, e.y, e.z, { kind: e.kind }); } if (!soft) { this.stat('flare'); if (n) { this.stat('repel', n); this.hitstop = .03; this.progress(); } } return n; }
  hurtEnemy(e, dmg, dx, dz, kb, heavy, world) {
    const p = this.player; e.aware = true;
    if (!world && e.kind === 'subject' && e.blocking && Math.abs(angDiff(e.face, dir(-dx, -dz))) < 1.15) { if (!heavy) { this.emit('blocked', e.x - dx * .4, e.y + 1.2, e.z - dz * .4, { dx, dz }); this.hitstop = .035; e.kx = dx * 1.6; e.kz = dz * 1.6; p.kx -= dx * 2; p.kz -= dz * 2; this.stat('blocked'); return; } this.set(e, 'stagger', .9); dmg *= .6; this.emit('blocked', e.x - dx * .4, e.y + 1.2, e.z - dz * .4, { dx, dz, broken: true }); }
    e.hp -= dmg; e.flash = 1; const killed = e.hp <= 0; if (!world) { this.stat('hits'); this.progress(); }
    this.emit('hit', e.x - dx * e.r * .6, e.y + (e.kind === 'boss' ? 1.4 : e.kind === 'subject' ? 1.15 : .4), e.z - dz * e.r * .6, { kind: e.kind, dmg, heavy, dx, dz, killed });
    if (!world) this.hitstop = Math.max(this.hitstop, killed ? .075 : heavy ? .085 : .045);
    const m = e.kind === 'boss' ? .08 : e.kind === 'subject' ? .85 : 1.25; e.kx = dx * kb * m; e.kz = dz * kb * m;
    if (killed) { if (e.kind === 'boss') { this.set(e, 'dying', 1.6); e.kx = e.kz = 0; } else this.kill(e, dx, dz); return; }
    if (e.kind === 'amorph' && e.gen === 0 && !world) { e.dead = true; if (e.tok) { e.tok = false; this.tokens--; } this.emit('split', e.x, e.y + .4, e.z, { r: e.r, kind: 'amorph' }); this.stat('split'); for (const s of [-1, 1]) { const q = this.spawn('amorph', e.x - dz * s * .55 + dx * .3, e.z + dx * s * .55 + dz * .3, { gen: 1, variant: e.variant, aware: true, room: e.room }); q.kx = (-dz * s + dx * .6) * 5; q.kz = (dx * s + dz * .6) * 5; this.set(q, 'stagger', .4); q.flash = .8; } return; }
    if (e.kind === 'boss') { if (heavy && (e.state === 'chase' || e.state === 'idle') && this.rng.chance(.3)) this.set(e, 'stagger', .35); return; }
    if (e.state === 'swing') return; this.set(e, 'stagger', heavy ? .6 : .34); if (this.rng.chance(.4)) this.emit('squeal', e.x, e.y, e.z, { kind: e.kind });
  }
  kill(e, dx, dz) {
    e.dead = true; if (e.tok) { e.tok = false; this.tokens--; } this.slain++; this.stat('kills'); this.stat('kill_' + e.kind); this.progress(); this.emit('kill', e.x, e.y, e.z, { kind: e.kind, gen: e.gen, variant: e.variant, dx, dz, r: e.r });
    const rng = this.rng, n = e.kind === 'boss' ? 12 : e.kind === 'subject' ? 3 : e.kind === 'amorph' ? 2 : rng.int(1, 2), v = e.kind === 'boss' ? 3 : 1; for (let i = 0; i < n; i++) this.drop(rng.chance(.3) ? 'salvage' : 'credit', e.x, e.y, e.z, v + (rng.chance(.3) ? 1 : 0), e.kind === 'boss' ? 5 : 3);
    const need = this.player.hp + this.player.meds * 3 < 6 ? .07 : .02; if (e.kind === 'boss' || rng.chance(need)) this.drop('med', e.x, e.y, e.z, 1, 2);
    if (e.kind === 'boss') { this.boss = null; this.level.key = { x: e.x, z: e.z, y: e.y, room: this.level.exitRoom, taken: false }; this.emit('keySpawn', e.x, e.y, e.z); }
  }
  drop(kind, x, y, z, v, sp) { const a = this.rng.range(0, TAU), s = this.rng.range(.5, 1) * sp; this.pickups.push({ id: this.nid++, kind, x, y: y + .5, z, vx: fx(a) * s, vz: fz(a) * s, vy: this.rng.range(3, 5), v, t: 0, r: .12, pulled: false }); }
  hurtPlayer(dmg, sx, sz, kb = 5) {
    const p = this.player; if (p.invuln > 0 || this.phase !== 'play') return false; const dx = p.x - sx, dz = p.z - sz, d = Math.hypot(dx, dz) || 1; if (!this.god) p.hp -= dmg; p.flash = 1; p.invuln = .8; p.kx = dx / d * kb; p.kz = dz / d * kb; p.act = null; this.stat('taken', dmg); this.hitstop = .07;
    this.emit('playerHit', p.x, p.y + 1.1, p.z, { dmg, dx: dx / d, dz: dz / d });
    if (p.hp <= 0) { p.hp = 0; this.phase = 'dead'; this.phaseT = 0; this.set(p, 'dead', 1.3); this.stat('deaths'); this.emit('death', p.x, p.y, p.z); } else this.set(p, 'hurt', .3); return true;
  }
  interact(p) {
    const L = this.level; if (this.level.key && !L.key.taken && Math.hypot(L.key.x - p.x, L.key.z - p.z) < .85) { L.key.taken = true; p.hasKey = true; this.emit('key', p.x, p.y + 1, p.z); this.stat('key'); this.progress(); }
    for (const q of L.props) {
      if (q.kind === 'locker' && !q.used && Math.hypot(q.use[0] - p.x, q.use[1] - p.z) < .62 && !this.near(p, 3)) { q.used = true; p.act = q; p.fired = false; this.set(p, 'use', .5); return; }
      if (q.kind === 'station' && Math.hypot(q.use[0] - p.x, q.use[1] - p.z) < .7 && !this.near(p, 4)) { if (!q.on) { q.on = true; this.emit('stationOn', q.x, p.y + 1.2, q.z); } if (this.canBuy() || (!q.healed && p.hp < p.maxHp)) { p.act = q; p.fired = false; this.set(p, 'use', .55); return; } }
    }
    const D = L.doors.find(d => d.kind === 'stair'); if (D.locked && p.hasKey && Math.hypot(D.x - p.x, D.z - p.z) < 1.25) { p.act = D; p.fired = false; this.set(p, 'use', .6); }
  }
  near(p, R) { return this.enemies.some(e => e.aware && Math.hypot(e.x - p.x, e.z - p.z) < R + e.r); }
  nextUp() { const u = this.player.upg; const l = UPS.filter(k => u[k] < MAXUP).sort((a, b) => u[a] - u[b]); return l[0] || null; }
  canBuy() { const k = this.nextUp(); return k && this.credits >= COST[this.player.upg[k]] ? k : null; }
  finishUse(p) {
    const q = p.act; if (q.kind === 'locker') { this.emit('locker', q.x, q.y + 1, q.z); this.stat('locker'); this.progress(); const n = 5; for (let i = 0; i < n; i++) { this.drop(i % 3 ? 'credit' : 'salvage', q.use[0], q.y + .4, q.use[1], Math.ceil(q.loot.credits / n), 2); } if (q.loot.med) this.drop('med', q.use[0], q.y + .4, q.use[1], 1, 1.5); }
    else if (q.kind === 'station') { if (!q.healed && p.hp < p.maxHp) { q.healed = true; p.hp = Math.min(p.maxHp, p.hp + 3); this.emit('inject', p.x, p.y + 1, p.z); this.stat('stationHeal'); } else { const k = this.canBuy(); if (k) { this.credits -= COST[p.upg[k]]; p.upg[k]++; if (k === 'health') { p.maxHp++; p.hp = Math.min(p.maxHp, p.hp + 2); } this.emit('buy', p.x, p.y + 1, p.z, { what: k }); this.stat('buy'); } } this.progress(); }
    else if (q.locked) { q.locked = false; q.opening = true; this.emit('unlock', q.x, q.y + 1.4, q.z, { id: q.id }); this.emit('doorOpen', q.x, q.y + 1.2, q.z, { kind: 'stair', id: q.id }); this.stat('unlock'); this.progress(); }
  }
  updateAscend(dt) {
    const p = this.player, S = this.level.stairwell; this.tick(p, dt); const tx = S.axis === 'z' ? (S.x0 + S.x1) / 2 : S.x0 + .6, tz = S.axis === 'z' ? S.z0 + .6 : (S.z0 + S.z1) / 2; const a = dir(tx - p.x, tz - p.z); p.face += clamp(angDiff(p.face, a), -8 * dt, 8 * dt); const d = Math.hypot(tx - p.x, tz - p.z), s = d > .2 ? 2.4 : 0; const ox = p.x, oz = p.z; this.move(p, fx(a) * s * dt, fz(a) * s * dt, true); const m = Math.hypot(p.x - ox, p.z - oz); p.spd = m / dt; const g = p.gait; p.gait += m; if (Math.floor(p.gait / .55) !== Math.floor(g / .55)) this.emit('step', p.x, p.y, p.z, { surface: 'metal', run: false });
    if (this.phaseT > 2.1) { if (this.floor >= LEVELS.length - 1) { this.phase = 'escaped'; this.phaseT = 0; this.stat('escapes'); this.set(p, 'move'); p.spd = 0; this.emit('escape', p.x, p.y, p.z); } else { this.phase = 'play'; this.phaseT = 0; this.loadLevel(this.floor + 1); } }
  }

  // ------------------------------------------------------------ creatures
  updateEnemy(e, dt) {
    if (e.dead) return; const p = this.player, L = this.level; this.tick(e, dt); e.cd -= dt; e.blockCd -= dt; e.haz = Math.max(0, e.haz - dt);
    const dx = p.x - e.x, dz = p.z - e.z, d = Math.hypot(dx, dz) || .01, a = dir(dx, dz), alive = this.phase === 'play';
    if (!e.aware) { if (alive && ((e.enter && this.t > e.enter) || (d < 7.5 && this.nav.sees(e.x, e.z, p.x, p.z)))) { e.aware = true; if (this.rng.chance(.6)) this.emit('squeal', e.x, e.y, e.z, { kind: e.kind }); } }
    let tx = 0, tz = 0, face = null, acc = 9; const flow = (s) => { let f = 0; if (d < 9 && this.nav.walkable(e.x, e.z, p.x, p.z, false)) { _d.x = dx / d; _d.z = dz / d; } else f = this.nav.flowDir(e.x, e.z, _d); if (f < 0) { _d.x = _d.z = 0; } tx = _d.x * s; tz = _d.z * s; if (s && (tx || tz)) face = dir(tx, tz); return f >= 0; };
    const turn = (f, r) => { e.face += clamp(angDiff(e.face, f), -r * dt, r * dt); };
    const wander = (s) => { if (e.cd < 0) { e.cd = this.rng.range(1, 3); const w = this.rng.range(0, TAU); e.wx = this.rng.chance(.55) ? fx(w) : 0; e.wz = e.wx ? fz(w) : 0; } if (Math.hypot(e.x - e.hx, e.z - e.hz) > 2.4) { const b = dir(e.hx - e.x, e.hz - e.z); e.wx = fx(b); e.wz = fz(b); } if (e.wx) { tx = e.wx * s; tz = (e.wz || 0) * s; face = dir(tx, tz); } };
    const hitP = (R, arc, dmg, kb) => d - p.r < R && Math.abs(angDiff(e.face, a)) < arc && this.nav.sees(e.x, e.z, p.x, p.z) && this.hurtPlayer(dmg, e.x, e.z, kb);
    const done = e.t >= e.dur; const spdK = 1 + this.floor * .025;
    if (e.state === 'stagger') { acc = 14; if (done) this.set(e, e.kind === 'vermin' ? 'retreat' : e.kind === 'amorph' ? 'idle' : 'chase', .5); }
    else if (e.state === 'recoil') { const s = e.kind === 'vermin' ? 3.6 : 1.3; if (d < 6) { tx = -dx / d * s; tz = -dz / d * s; } face = a; if (done) { this.set(e, e.kind === 'vermin' ? 'prowl' : 'idle', 1); e.cd = this.rng.range(.6, 1.4); } }
    else if (!alive && this.phase !== 'ascend') { if (e.kind === 'boss' && e.state === 'dying') { if (done) this.finishBoss(e); } else { if (e.state !== 'idle') this.set(e, 'idle', 1); if (d < 2.4) { tx = -dx / d; tz = -dz / d; } else wander(.8); } }
    else if (e.kind === 'subject') switch (e.state) {
      case 'idle': wander(.7); if (e.aware) this.set(e, 'chase'); break;
      case 'chase': { const ok = d > 1.35; flow(ok ? (1.95 + (e.variant === 2 ? .35 : 0)) * spdK : 0); face = d < 3 ? a : face; if (p.state === 'attack' && p.p < .22 && d < 2.7 && e.blockCd < 0 && Math.abs(angDiff(e.face, a)) < .9) { e.blockCd = this.rng.range(2.4, 4.5); if (this.rng.chance(.42)) { this.set(e, 'block', .85); break; } } if (d < 1.7 && e.cd < 0 && this.nav.sees(e.x, e.z, p.x, p.z) && this.token(e)) { this.set(e, 'windup', .66 - this.floor * .012); this.emit('enemySwing', e.x, e.y + 1.2, e.z, { kind: 'subject', wind: true }); } break; }
      case 'windup': if (e.p < .6) face = a; if (done) { this.set(e, 'swing', .18); this.emit('enemySwing', e.x, e.y + 1.2, e.z, { kind: 'subject' }); e.landed = false; } break;
      case 'swing': tx = fx(e.face) * 2.4; tz = fz(e.face) * 2.4; acc = 30; if (!e.landed && e.p > .3) { if (hitP(1.85, 1.05, this.floor > 2 ? 2 : 1, 5.5)) e.landed = true; } if (done) { this.set(e, 'recover', .7); e.cd = this.rng.range(.7, 1.4) / (1 + this.floor * .03); } break;
      case 'recover': if (done) this.set(e, 'chase'); break;
      case 'block': face = a; if (d < 1.2) { tx = -dx / d * .8; tz = -dz / d * .8; } if (done) { this.set(e, 'chase'); e.cd = Math.min(e.cd, .25); } break;
      default: this.set(e, 'chase');
    }
    else if (e.kind === 'vermin') { const fear = 2.15 + p.upg.flare * .22; switch (e.state) {
      case 'idle': wander(1.6); if (e.aware) { this.set(e, 'prowl'); e.cd = this.rng.range(.3, 1.3); } break;
      case 'prowl': { const see = this.nav.walkable(e.x, e.z, p.x, p.z, false); if (!see || d > 5.2) { flow(5 * spdK); if (d < 6 && !see) e.cd = Math.max(e.cd, .15); } else { if (this.rng.chance(dt * .35)) e.side *= -1; const w = Math.max(e.orbit, fear), rad = clamp((d - w) * 1.4, -1.2, 1), nx = dx / d, nz = dz / d; let vx = nx * rad - nz * e.side * .85, vz = nz * rad + nx * e.side * .85; const l = Math.hypot(vx, vz) || 1, s = 3.5 * spdK; tx = vx / l * s; tz = vz / l * s; face = dir(tx, tz); if (!this.nav.walkable(e.x, e.z, e.x + tx * .22, e.z + tz * .22, false)) { e.bump = (e.bump || 0) + dt; if (e.bump > .15) { e.side *= -1; e.bump = 0; } } else e.bump = 0; if (e.cd < 0 && d < 4.6) { if (this.token(e)) { this.set(e, 'dart', .56); this.emit('squeal', e.x, e.y, e.z, { kind: 'vermin' }); } else e.cd = .3; } } break; }
      case 'dart': { if (e.p < .34) { face = a; acc = 25; e.da = a; } else { const s = 8.4; turn(a, 1.6); tx = fx(e.da) * s; tz = fz(e.da) * s; face = e.da; acc = 40; if (d < e.r + p.r + .32) { this.set(e, 'bite', .22); this.emit('enemySwing', e.x, e.y + .4, e.z, { kind: 'vermin' }); this.hurtPlayer(this.floor > 5 ? 2 : 1, e.x, e.z, 3.2); break; } } if (done) { this.set(e, 'retreat', .55); } break; }
      case 'bite': if (done) this.set(e, 'retreat', this.rng.range(.6, .9)); break;
      case 'retreat': { const b = a + Math.PI + e.side * .5; tx = fx(b) * 4.8; tz = fz(b) * 4.8; face = b; if (done) { this.set(e, 'prowl'); e.cd = this.rng.range(.6, 1.7) / (1 + this.floor * .05); } break; }
      default: this.set(e, 'prowl'); } }
    else if (e.kind === 'amorph') switch (e.state) {
      case 'idle': face = e.aware ? a : null; if (done || e.t > .55) { if (e.aware) { if (d < 3 && e.cd < 0 && this.nav.walkable(e.x, e.z, p.x, p.z, false) && this.token(e)) this.set(e, 'squash', .55); else { this.set(e, 'hop', .5); this.emit('hop', e.x, e.y, e.z, { kind: 'amorph' }); } } else if (e.cd < 0) { e.cd = this.rng.range(1.4, 3); const w = Math.hypot(e.x - e.hx, e.z - e.hz) > 1.5 ? dir(e.hx - e.x, e.hz - e.z) : this.rng.range(0, TAU); e.wa = w; this.set(e, 'hop', .5); } } break;
      case 'hop': e.hop = Math.sin(Math.PI * e.p); if (e.aware) flow(e.gen ? 2.9 : 2.3); else { tx = fx(e.wa || 0) * 1.4; tz = fz(e.wa || 0) * 1.4; } acc = 30; if (done) { e.hop = 0; this.set(e, 'idle', this.rng.range(.3, .55)); } break;
      case 'squash': face = a; if (done) { const k = Math.min(d, 3.4); e.lx = dx / d * k / .5; e.lz = dz / d * k / .5; this.set(e, 'leap', .5); this.emit('hop', e.x, e.y, e.z, { kind: 'amorph', leap: true }); } break;
      case 'leap': e.hop = Math.sin(Math.PI * e.p) * 1.7; tx = e.lx; tz = e.lz; acc = 60; if (done) { e.hop = 0; this.emit('land', e.x, e.y, e.z, { r: e.r }); if (d < e.r + p.r + .42) this.hurtPlayer(e.gen === 0 && this.floor > 4 ? 2 : 1, e.x, e.z, 5); this.set(e, 'idle', .8); e.cd = this.rng.range(1.2, 2.4); } break;
      default: this.set(e, 'idle', .4);
    }
    else this.updateBoss(e, dt, { d, a, dx, dz, flow, done, setT: (x, z, f, ac) => { tx = x; tz = z; if (f != null) face = f; if (ac) acc = ac; } }), face = e._f ?? face, acc = e._ac ?? acc, tx = e._tx ?? tx, tz = e._tz ?? tz;
    if (face !== null) turn(face, e.kind === 'boss' ? (e.state === 'chase' ? 3.4 : 5) : e.kind === 'vermin' ? 14 : 8);
    e.vx = damp(e.vx, tx, acc, dt); e.vz = damp(e.vz, tz, acc, dt); e.kx = damp(e.kx, 0, 8, dt); e.kz = damp(e.kz, 0, 8, dt);
    const ox = e.x, oz = e.z; const hit = this.move(e, (e.vx + e.kx) * dt, (e.vz + e.kz) * dt); const m = Math.hypot(e.x - ox, e.z - oz); e.spd = damp(e.spd, m / dt, 20, dt); e.gait += m; e.wall = hit;
  }
  updateBoss(e, dt, c) {
    const p = this.player, { d, a, done } = c; e._f = e._ac = e._tx = e._tz = undefined; const near = this.phase === 'play'; const tele = (o) => { const q = { id: this.nid++, y: e.y, p: 0, t: 0, ...o }; this.telegraphs.push(q); return q; };
    switch (e.state) {
      case 'idle': e._tx = e._tz = 0; if (e.aware) { e._f = a; if (done) { this.set(e, 'chase'); } } break;
      case 'chase': { if (!near) { e._tx = e._tz = 0; break; } const n = this.nav, dx = c.dx / d, dz = c.dz / d; let ok = n.walkable(e.x, e.z, p.x, p.z, false, n.big), vx = dx, vz = dz; if (!ok && d > 2.6) { e.pt = (e.pt || 0) - dt; if (e.pt <= 0 || !e.path) { e.pt = .5; e.path = n.path(e.x, e.z, p.x, p.z, n.big); } if (e.path && e.path.length) { while (e.path.length > 1 && Math.hypot(e.path[0][0] - e.x, e.path[0][1] - e.z) < .5) e.path.shift(); const l = Math.hypot(e.path[0][0] - e.x, e.path[0][1] - e.z) || 1; vx = (e.path[0][0] - e.x) / l; vz = (e.path[0][1] - e.z) / l; } } const s = d > 2.1 ? 2.05 + this.floor * .06 : 0; e._tx = vx * s; e._tz = vz * s; e._f = dir(d < 3.4 ? c.dx : vx, d < 3.4 ? c.dz : vz);
        if (e.cd < 0) { const R = this.rng, see = this.nav.sees(e.x, e.z, p.x, p.z), o = []; if (d < 3.3) o.push('slam', 'slam'); if (d > 3.4 && see) o.push('charge', 'spit'); if (d > 5 && see) o.push('spit'); if (e.hp < e.maxHp * .62 && (e.sum || 0) < 2 && this.enemies.length < 6) o.push('summon', 'summon'); if (o.length) { let k = R.pick(o); if (k === e.last && o.length > 1) k = R.pick(o); e.last = k;
          if (k === 'slam') { this.set(e, 'slamWind', .92); e.face = dir(c.dx, c.dz); const f = Math.min(1.7, d); e.tl = tele({ kind: 'circle', x: e.x + fx(a) * f, z: e.z + fz(a) * f, r: 2.35, dur: .92 }); } else if (k === 'charge') { this.set(e, 'chargeWind', .85); let D = 1; while (D < 11 && !this.nav.big[this.nav.idx(e.x + fx(a) * D, e.z + fz(a) * D)]) D += .25; e.ca = a; e.cD = D; e.face = a; e.tl = tele({ kind: 'line', x: e.x, z: e.z, x2: e.x + fx(a) * (D + 1), z2: e.z + fz(a) * (D + 1), w: 2.3, r: 1.15, dur: .85 }); } else if (k === 'spit') this.set(e, 'spitWind', .6); else { this.set(e, 'summonWind', .7); e.sum = (e.sum || 0) + 1; } this.emit('squeal', e.x, e.y + 2, e.z, { kind: 'boss' }); } } break; }
      case 'slamWind': e._tx = e._tz = 0; if (done) { this.set(e, 'slam', .3); const t = e.tl; this.emit('slam', t.x, e.y, t.z, { r: t.r }); if (Math.hypot(p.x - t.x, p.z - t.z) < t.r + .1) this.hurtPlayer(2, e.x, e.z, 8); for (const o of this.enemies) if (o !== e && Math.hypot(o.x - t.x, o.z - t.z) < t.r) this.hurtEnemy(o, 2, 0, 1, 4, false, true); } break;
      case 'slam': e._tx = e._tz = 0; if (done) this.set(e, 'stunned', .75); break;
      case 'chargeWind': e._tx = e._tz = 0; e._f = e.ca; if (done) { this.set(e, 'charge', e.cD / 10.5 + .05); e.landed = false; } break;
      case 'charge': { e._tx = fx(e.ca) * 10.5; e._tz = fz(e.ca) * 10.5; e._ac = 40; e._f = e.ca; if (!e.landed && d < e.r + p.r + .3) { e.landed = this.hurtPlayer(2, e.x - fx(e.ca), e.z - fz(e.ca), 9); } if (done || (e.wall && e.p > .3)) { this.emit('chargeHit', e.x + fx(e.ca), e.y + 1, e.z + fz(e.ca)); this.set(e, 'stunned', 1.35); e.vx = e.vz = 0; } break; }
      case 'stunned': e._tx = e._tz = 0; if (done) { this.set(e, 'chase'); e.cd = this.rng.range(.7, 1.5); } break;
      case 'spitWind': e._tx = e._tz = 0; e._f = a; if (done) { this.set(e, 'spit', .35); const n = 3 + (this.floor > 4 ? 1 : 0) + (this.floor > 7 ? 1 : 0); for (let i = 0; i < n; i++) { const lead = .75, T = this.rng.range(.8, 1.05), j = i === 0 ? 0 : 2.1, q = this.rng.range(0, TAU); let x = p.x + p.vx * lead * .5 + fx(q) * j * this.rng.range(.6, 1.3), z = p.z + p.vz * lead * .5 + fz(q) * j * this.rng.range(.6, 1.3); const R = this.level.rooms[this.level.exitRoom]; x = clamp(x, R.x0 + .6, R.x1 - .6); z = clamp(z, R.z0 + .6, R.z1 - .6); const sx = e.x + fx(e.face) * .9, sz = e.z + fz(e.face) * .9, sy = e.y + 2; this.projectiles.push({ id: this.nid++, kind: 'acid', x: sx, y: sy, z: sz, vx: (x - sx) / T, vz: (z - sz) / T, vy: (e.y - sy) / T + .5 * 12 * T, r: .24, tx: x, tz: z, T }); tele({ kind: 'circle', x, z, r: 1.05, dur: T }); } this.emit('shoot', e.x, e.y + 2, e.z); } break;
      case 'spit': e._tx = e._tz = 0; if (done) { this.set(e, 'chase'); e.cd = this.rng.range(1, 1.9); } break;
      case 'summonWind': e._tx = e._tz = 0; if (done) { this.set(e, 'summon', .5); for (let i = 0; i < 3; i++) { const q = i / 3 * TAU + e.face; this.spawn('vermin', e.x + fx(q) * 1.8, e.z + fz(q) * 1.8, { aware: true, room: e.room }); } } break;
      case 'summon': e._tx = e._tz = 0; if (done) { this.set(e, 'chase'); e.cd = 1.2; } break;
      case 'dying': e._tx = e._tz = 0; if (done) this.finishBoss(e); break;
      default: this.set(e, 'chase');
    }
    if (/Wind/.test(e.state) === false && e.tl) e.tl = null;
  }
  finishBoss(e) { this.emit('bossDie', e.x, e.y + 1, e.z, { variant: e.variant }); this.stat('bosses'); this.kill(e, 0, 1); this.telegraphs = []; for (const o of this.enemies) if (!o.dead && o !== e) this.set(o, 'stagger', .6); }
  separate() {
    const E = this.enemies, p = this.player, M = { subject: 2, vermin: .8, amorph: 1.6, boss: 60 };
    for (let it = 0; it < 2; it++) {
      for (let i = 0; i < E.length; i++) { const a = E[i]; if (a.hop > .9) continue; for (let j = i + 1; j < E.length; j++) { const b = E[j]; if (b.hop > .9) continue; const dx = b.x - a.x, dz = b.z - a.z, m = a.r + b.r, q = dx * dx + dz * dz; if (q < m * m) { const d = Math.sqrt(q) || .01, o = m - d, w = M[b.kind] / (M[a.kind] + M[b.kind]); a.x -= (dx / d || 1) * o * w; a.z -= dz / d * o * w; b.x += (dx / d || 1) * o * (1 - w); b.z += dz / d * o * (1 - w); a._t = b._t = true; } }
        const dx = p.x - a.x, dz = p.z - a.z, m = a.r + p.r, q = dx * dx + dz * dz; if (q < m * m && this.phase !== 'dead') { const d = Math.sqrt(q) || .01, o = m - d, w = 3 / (3 + M[a.kind]); a.x -= (dx / d || 1) * o * w; a.z -= dz / d * o * w; p.x += (dx / d || 1) * o * (1 - w); p.z += dz / d * o * (1 - w); a._t = true; this._pt = true; } }
      for (const a of E) if (a._t) { this.nav.resolve(a, a.r, true); a.y = this.level.floorY(a.x, a.z); a._t = false; } if (this._pt) { this.nav.resolve(p, p.r); p.y = this.level.floorY(p.x, p.z); this._pt = false; }
    }
    // last word: the survivor is never overlapped even when a creature is pinned to a wall
    for (const a of E) if (a.hop <= .9 && this.phase === 'play') { const dx = p.x - a.x, dz = p.z - a.z, d = Math.hypot(dx, dz) || .01, o = a.r + p.r - d; if (o > .005) { p.x += dx / d * o; p.z += dz / d * o; this.nav.resolve(p, p.r); p.y = this.level.floorY(p.x, p.z); const ex = a.x - p.x, ez = a.z - p.z, l = Math.hypot(ex, ez) || .01, k = a.r + p.r - l; if (k > .005) { a.x += ex / l * k; a.z += ez / l * k; this.nav.resolve(a, a.r, true); } } }
  }
  updateWorld(dt) {
    const p = this.player, L = this.level;
    for (const d of L.doors) { if (d.broken) continue; const pd = Math.hypot(d.x - p.x, d.z - p.z); let want = d.want; if (d.kind === 'stair') want = d.opening ? 1 : 0; else { const e = this.enemies.some(e => e.aware && Math.hypot(d.x - e.x, d.z - e.z) < 1.7 + e.r && (d.open > 0 || pd < 9 || e.scent)); if (pd < 2.9 || e) want = 1; else if (pd > 7 && !this.enemies.some(e => Math.hypot(d.x - e.x, d.z - e.z) < 2)) want = 0; } if (want !== d.want && d.kind === 'room') { if (want === 1 && d.open < .5) this.emit('doorOpen', d.x, d.y + 1.2, d.z, { kind: 'room', id: d.id }); else if (want === 0 && d.want === 1) this.emit('doorClose', d.x, d.y + 1.2, d.z, { id: d.id }); } d.want = want ?? 0; d.open = clamp(d.open + (d.want ? 1 : -1) * dt * (d.kind === 'stair' ? 1.5 : 3.2), 0, 1); }
    for (const q of L.props) { if (q.kind === 'locker' && q.used && q.open < 1 && (p.act !== q || p.fired)) q.open = Math.min(1, q.open + dt * 4); if (q.kind === 'station') q.active = damp(q.active || 0, Math.hypot(q.x - p.x, q.z - p.z) < 3 ? 1 : 0, 5, dt); }
    const zap = (e, dmg, x, z) => { if (e.haz > 0 || e.dead || e.state === 'dying') return; e.haz = .7; const dx = e.x - x, dz = e.z - z, d = Math.hypot(dx, dz) || 1; this.stat('hazardHits'); this.hurtEnemy(e, dmg, dx / d, dz / d, 5, false, true); };
    for (const h of L.hazards) { h.t += dt;
      if (h.kind === 'plate') { const c = h.t % 4.6, ph = c < 2.2 ? 'off' : c < 3.2 ? 'warn' : 'on'; if (ph !== h.phase) { h.phase = ph; const x = (h.x0 + h.x1) / 2, z = (h.z0 + h.z1) / 2; if (Math.hypot(x - p.x, z - p.z) < 14) { if (ph === 'warn') this.emit('plateWarn', x, h.y, z, { id: h.id }); if (ph === 'on') this.emit('plateOn', x, h.y, z, { id: h.id, x0: h.x0, z0: h.z0, x1: h.x1, z1: h.z1 }); } } if (ph === 'on') { const ins = e => e.x > h.x0 && e.x < h.x1 && e.z > h.z0 && e.z < h.z1; if (ins(p) && this.hurtPlayer(1, (h.x0 + h.x1) / 2, (h.z0 + h.z1) / 2, 5)) this.emit('zap', p.x, p.y, p.z); for (const e of this.enemies) if (ins(e) && (e.hop || 0) < .5) { if (e.haz <= 0) this.emit('zap', e.x, e.y, e.z); zap(e, 2, (h.x0 + h.x1) / 2, (h.z0 + h.z1) / 2); } } }
      else { const len = Math.hypot(h.bx - h.ax, h.bz - h.az), P = 2 * len / 2.6, u = (h.t % P) / P, k = u < .5 ? u * 2 : 2 - u * 2, s = k * k * (3 - 2 * k); h.x = lerp(h.ax, h.bx, s); h.z = lerp(h.az, h.bz, s); h.spin = (h.spin || 0) + dt * 22; const ins = e => Math.hypot(e.x - h.x, e.z - h.z) < e.r + h.r * .9; if (ins(p) && this.hurtPlayer(1, h.x, h.z, 7)) this.emit('sawHit', p.x, p.y + .5, p.z); for (const e of this.enemies) if (ins(e) && e.haz <= 0) { this.emit('sawHit', e.x, e.y + .5, e.z); zap(e, 3, h.x, h.z); } } }
    for (const t of this.telegraphs) { t.t += dt; t.p = clamp(t.t / t.dur, 0, 1); } if (this.telegraphs.length) this.telegraphs = this.telegraphs.filter(t => t.t < t.dur + .05);
  }
  updatePickups(dt) {
    const p = this.player, calm = !this.near(p, 7), ok = this.phase === 'play';
    for (const q of this.pickups) { q.t += dt; const gy = this.level.floorY(q.x, q.z), dx = p.x - q.x, dz = p.z - q.z, d = Math.hypot(dx, dz) || .01; const want = q.kind !== 'med' || p.meds < 3; if (!q.pulled && ok && q.t > .45 && want && d < (calm ? 5 : 3.1) && this.nav.sees(q.x, q.z, p.x, p.z)) q.pulled = true;
      if (q.pulled && ok) { q.sp = Math.min(15, (q.sp || 1) + dt * 26); q.x += dx / d * q.sp * dt; q.z += dz / d * q.sp * dt; q.y = damp(q.y, p.y + .9, 8, dt); if (d < .5) { q.dead = true; if (q.kind === 'med') { p.meds++; this.emit('med', q.x, q.y, q.z); this.stat('med'); } else { this.credits += q.v; this.emit('credit', q.x, q.y, q.z, { amount: q.v }); this.stat('credits', q.v); } this.progress(); } }
      else { q.vy -= 14 * dt; q.y += q.vy * dt; q.x += q.vx * dt; q.z += q.vz * dt; if (q.y < gy + .16) { q.y = gy + .16; q.vy = Math.abs(q.vy) > 1.2 ? -q.vy * .4 : 0; q.vx *= .55; q.vz *= .55; } this.nav.resolve(q, q.r, true); } }
    this.pickups = this.pickups.filter(q => !q.dead);
  }
  updateProjectiles(dt) { for (const q of this.projectiles) { q.vy -= 12 * dt; q.x += q.vx * dt; q.y += q.vy * dt; q.z += q.vz * dt; if (q.y <= this.level.floorY(q.tx, q.tz) + .05) { q.dead = true; this.emit('acidLand', q.tx, this.level.floorY(q.tx, q.tz), q.tz, { r: 1.05 }); if (Math.hypot(this.player.x - q.tx, this.player.z - q.tz) < 1.05 + .2) this.hurtPlayer(1, q.tx, q.tz, 4); } } if (this.projectiles.length) this.projectiles = this.projectiles.filter(q => !q.dead); }
}
