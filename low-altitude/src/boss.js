// Big machines: every weapon mount is a component with its own turret, telegraph and hit points; the hull carries them. Bosses add phases and special attacks.
import { clamp, damp, approach } from './data.js';
import { fire, rocket, beam, track, seen, muzzle, flyTo } from './units.js';

// component -> weapon; key = has to go before the hull takes full damage
const ARMS = {
  escort: { gunF: 'shell', gunR: 'flak' }, platform: { turretA: 'shell', turretB: 'gun' },
  flagship: { gunA: 'heavy', gunB: 'heavy', gunC: 'heavy', bridge: 'swarm', radar: null }, landship: { turretF: 'heavy', turretL: 'gun', turretR: 'gun', mast: null },
  riverine: { turretF: 'heavy', sideL: 'gun', sideR: 'gun', launcher: 'swarm', core: 'laser' }, carrier: { launcherF: 'swarm', launcherR: 'swarm', turretF: 'heavy', turretR: 'heavy', radar: null, elevatorA: 'planes', elevatorB: 'planes', bridge: 'flak' },
  assault: { turretL: 'gun', turretR: 'gun', turretT: 'flak', rackL: 'swarm', rackR: 'swarm', engineL: null, engineR: null }, fortress: { emitterL: null, emitterR: null, turretA: 'heavy', turretB: 'gun', turretC: 'flak', turretD: 'gun', bay: 'planes', core: 'laser' },
};
const KEYS = { fortress: ['emitterL', 'emitterR'] };
const names = n => [n + '_m', n + '_m2', n];
/** called once when a boss or big unit enters */
export function bossInit(sim, u) { const k = KEYS[u.kind]; if (k) { for (const n of k) u.comps[n].key = true; u.guarded = true; } u.arms = ARMS[u.kind] || {}; u.phase = 1; u.special = sim.rng.range(9, 13); u.openC = 0; u.orbitA = null; }

export function bossThink(sim, u, dt, F) {
  if (!u.arms) bossInit(sim, u); const s = sim.ship, C = u.cat, d = Math.hypot(s.x - u.x, s.z - u.z), hot = s.alive && sim.phase !== 'exit' && sim.phase !== 'dead' && d < (C.w > 10 ? 44 : 27) && (sim.phase !== 'intro'); u.recoil = 0;
  if (u.guarded && KEYS[u.kind].every(n => u.comps[n].dead)) { u.guarded = false; sim.refreshTargets(); sim.emit('effect', { kind: 'field', on: false, x: u.x, y: u.y, z: u.z }); }
  if (C.boss && u.maxHp) { const f = u.hp / u.maxHp, p = f < .34 ? 3 : f < .67 ? 2 : 1; if (p > u.phase) { u.phase = p; u.special = 1.2; sim.emit('bossPhase', { e: u, n: p, x: u.x, y: u.y, z: u.z }); } }
  if (C.air) move(sim, u, dt, d, hot); else F.drive(sim, u, dt);
  if (C.group === 'NAVAL') { u.y = u.baseY + Math.sin(sim.t * .7 + u.ph) * .04; const k = 1 / (1 + C.d * .15); u.pitch = Math.sin(sim.t * .6 + u.ph) * .03 * k; u.roll = Math.sin(sim.t * .5 + u.ph * 2) * .05 * k + (u.damage > .5 ? (u.seed - .5) * .1 * u.damage : 0); } u.engine = damp(u.engine, u.kind === 'fortress' ? 1 : .5 + .6 * clamp(u.speed / (C.speed || 1), 0, 1), 2, dt);
  const rage = 1 + (u.phase - 1) * .22; for (const n in u.comps) { const c = u.comps[n], W = u.arms[n]; if (c.dead || W === null || W === undefined) continue; arm(sim, u, c, W, dt * rage, hot); }
  if (u.elevT > 0) { u.elevT -= dt; u.open = Math.min(1, u.open + dt * .8); } else u.open = approach(u.open, 0, dt * .5);
  if (C.boss && hot) { u.special -= dt; if (u.special <= 0) { u.special = sim.rng.range(8, 12) / rage; special(sim, u); } } if (u.sweep) { u.charge = u.sweep.done ? 0 : u.sweep.charge; if (u.sweep.done) u.sweep = null; } else if (!u.ring) u.charge = approach(u.charge, 0, dt); if (u.ring) ring(sim, u, dt);
}
function arm(sim, u, c, W, dt, hot) {
  const s = sim.ship, D = Math.hypot(s.x - c.x, s.y - c.y, s.z - c.z), range = W === 'swarm' ? 26 : W === 'planes' ? 60 : 21, on = hot && D < range, nm = names(c.name); c.cd -= dt;
  if (W === 'planes') { if (hot && c.cd <= 0) { c.cd = sim.rng.range(11, 16) * (sim.mods.launch ? 1.8 : 1); if (sim.airCount() < sim.airCap() + 2) { u.elevT = 4; sim.launchFrom(u, c, u.kind === 'fortress' ? 'drone' : sim.rng.chance(.65) ? 'interceptor' : 'drone', u.kind === 'fortress' ? 3 : 2); } } return; }
  const err = track(sim, u, c, W === 'heavy' ? .85 : W === 'flak' ? 1.3 : 1.7, dt, !on);
  if (c.burst > 0) { c.burstT -= dt; if (c.burstT <= 0) { c.burst--; c.burstT = W === 'flak' ? .22 : W === 'swarm' ? .17 : .12; c.b ^= 1; if (W === 'swarm') rocket(sim, u, nm, 'swarm', { dmg: 6.5 }); else fire(sim, u, c.b ? nm : [nm[1], nm[0]], W, W === 'flak' ? .09 : .065); c.recoil = 1; } return; }
  if (c.beam) { c.charge = c.beam.done || c.beam.fired ? approach(c.charge, 0, dt * 3) : c.beam.charge; if (c.beam.done) c.beam = null; return; }
  if (c.winding) { c.charge = Math.min(1, c.charge + dt / (W === 'shell' ? .55 : W === 'swarm' ? .9 : .85)); if (c.charge >= 1) { c.winding = false; if (W === 'swarm') { c.burst = u.phase > 1 ? 4 : 3; c.burstT = 0; c.cd = sim.rng.range(6, 8.5); } else { fire(sim, u, nm, W, .02, W === 'heavy' ? .045 : 0); if (W === 'heavy') fire(sim, u, [nm[1], nm[0]], W, .02, -.045); c.recoil = 1; c.cd = sim.rng.range(2.6, 4.4); } } return; } c.charge = approach(c.charge, 0, dt * 2.4);
  if (!on || c.cd > 0 || err > .25) return; if ((c.see = (c.see || 0) - dt) > 0) return; c.see = .3; const m = muzzle(sim, u, nm); if (!seen(sim, u, m.x, m.y, m.z)) return; if (!sim.spend(W === 'swarm' ? 1.6 : W === 'gun' ? .7 : W === 'flak' ? .8 : 1.1)) { c.cd = .45; return; }
  if (W === 'gun') { c.burst = 5; c.cd = sim.rng.range(2, 3.4); } else if (W === 'flak') { c.burst = 4; c.cd = sim.rng.range(2.6, 4); } else if (W === 'laser') { c.beam = beam(sim, u, nm, { comp: c.name, dmg: 26, wind: 1.1, dur: .7, sweep: .8 }); c.cd = sim.rng.range(4.5, 6.5); } else { c.winding = true; sim.emit('charge', { e: u, name: c.name, x: c.x, y: c.y, z: c.z }); }
}
/** the showpiece attack of every boss, always announced for more than a second */
function special(sim, u) {
  const alive = Object.values(u.comps).filter(c => !c.dead && u.arms[c.name] && u.arms[c.name] !== 'planes'), n = u.kind; if (n === 'assault' || n === 'fortress' || n === 'riverine') { const c = n === 'fortress' ? u.comps.core : n === 'riverine' ? u.comps.core : null, mk = c && !c.dead ? names(c.name) : ['nose_m', 'core_m', 'muzzle', 'turretT_m']; if (u.phase > 1 || sim.rng.chance(.5)) { u.sweep = beam(sim, u, mk, { kind: 'heavy', wind: 1.5, dur: 1.7, track: 3, sweep: .95, w: .26, len: 32, dmg: 30, comp: c && !c.dead ? c.name : null }); return; } }
  if (alive.length) { u.ring = { t: 0, n: u.phase + 1, c: alive }; sim.emit('charge', { e: u, name: alive[0].name, x: alive[0].x, y: alive[0].y, z: alive[0].z }); } }
function ring(sim, u, dt) { // barrage: fans of slow heavy rounds with gaps to fly through
  const r = u.ring; r.t += dt; u.charge = Math.min(1, r.t / 1.1); if (r.t < 1.1) return; r.next = (r.next ?? 0) - dt; if (r.next > 0) return; r.next = .62; if (r.n-- <= 0) { u.ring = null; return; } const c = r.c[r.n % r.c.length]; if (c.dead) return; const m = 5 + u.phase, off = (r.n & 1) * .12; for (let i = 0; i < m; i++) fire(sim, u, names(c.name), 'heavy', 0, (i - (m - 1) / 2) * .24 + off); c.recoil = 1; }
function move(sim, u, dt, d, hot) {
  const s = sim.ship, C = u.cat; if (u.route) { u.s += C.speed * dt; const r = u.route, L = r.len, q = at(r, u.s % L), y = u.ty || 8; const a = Math.atan2(q.x - u.x, q.z - u.z); flyTo(sim, u, q.x, y, q.z, C.speed, dt, 1); if (Math.hypot(q.x - u.x, q.z - u.z) > 14) u.s -= C.speed * dt * .8; void a; return; }
  if (u.enter > 0) { u.enter -= dt; flyTo(sim, u, u.hx, 7.5, u.hz, C.speed * 1.8, dt, 1.6); if (Math.hypot(u.hx - u.x, u.hz - u.z) < 10) u.enter = 0; return; }
  const eng = (u.comps.engineL?.dead ? .72 : 1) * (u.comps.engineR?.dead ? .72 : 1); u.stT -= dt; if (u.state !== 'run' && u.stT <= 0) { u.state = u.state === 'orbit' && hot ? 'run' : 'orbit'; u.stT = u.state === 'run' ? 5.5 : sim.rng.range(7, 11); if (u.state === 'run') { const a = Math.atan2(s.x - u.x, s.z - u.z); u.tx = clamp(s.x + Math.sin(a) * 16, -92, 92); u.tz = clamp(s.z + Math.cos(a) * 16, -92, 92); } else u.side = sim.rng.chance(.5) ? 1 : -1; } if (u.state === 'run' && (u.stT <= 0 || Math.hypot(u.tx - u.x, u.tz - u.z) < 5)) { u.state = 'orbit'; u.stT = 8; }
  if (u.state === 'run') flyTo(sim, u, u.tx, Math.max(5.2, s.y + 1.6), u.tz, C.speed * 1.5 * eng, dt, 1.2); else { const r = 13.5, far = Math.hypot(u.x - u.hx, u.z - u.hz) > 52, cx = far || !hot ? u.hx : s.x, cz = far || !hot ? u.hz : s.z, a = Math.atan2(u.x - cx, u.z - cz) + u.side * .5; flyTo(sim, u, cx + Math.sin(a) * r, 7, cz + Math.cos(a) * r, C.speed * eng, dt, 1); }
  u.roll = damp(u.roll, u.bank * .16 + (u.comps.engineL?.dead ? -.07 : 0) + (u.comps.engineR?.dead ? .07 : 0), 2, dt); }
const AT = {}; function at(r, s) { if (!r.len) { r.cum = [0]; for (let i = 1; i < r.pts.length; i++) r.cum.push(r.cum[i - 1] + Math.hypot(r.pts[i].x - r.pts[i - 1].x, r.pts[i].z - r.pts[i - 1].z)); r.len = r.cum[r.cum.length - 1]; } s = (s % r.len + r.len) % r.len; let i = 0; while (i < r.cum.length - 2 && r.cum[i + 1] < s) i++; const t = (s - r.cum[i]) / (r.cum[i + 1] - r.cum[i] || 1); AT.x = r.pts[i].x + (r.pts[i + 1].x - r.pts[i].x) * t; AT.z = r.pts[i].z + (r.pts[i + 1].z - r.pts[i].z) * t; return AT; }
