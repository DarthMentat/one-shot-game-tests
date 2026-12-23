// The machines the lamplighter mends, and the hazards. Every machine: start (dead to running), run (loop), work (hands on it). Painted while running: its glow map is what is lit then.
import { createMachines, MACHINES } from '@game/machines'; import { LEVELS } from '@game/shared'; import { still } from '../_util.js';
const HOME = { boiler: 'foundry', hammer: 'foundry', crane: 'docks', winch: 'docks', beacon: 'docks', signal: 'railway', clockwork: 'oldtown', telescope: 'observatory', orrery: 'observatory', heliostat: 'observatory', apparatus: 'observatory', pump: 'gardens' };
/** what is reflected in glass and what a fire throws on its own machine is not part of the surface */
const wrap = () => ({ fragment: s => s.replace('if(uGl[i].w>0.)', 'if(false)').replace('outgoingLight=outgoingLight*.7+vec3(.03,.045,.066)*(.35+1.5*sh)*(1.-.7*min(gK,1.))+emC*gK*(.34+.86*pow(max(0.,dot(wn,uCutV)),1.6))', 'outgoingLight=emC*gK*.8').replace(/outgoingLight\+=emC\*\(mix\(vec3\(\.022.*?vO\.y\*\.8\)\)\);/s, 'outgoingLight+=emC*vec3(.42,.54,.72)*gK*.1;') });
const TAU = Math.PI * 2, LONG = { dynamo: TAU / 4.2 * 6, clockwork: TAU / 3.3 * 6, orrery: TAU / (.75 * (.62 / 1.1) ** 1.2), apparatus: TAU / (2.7 * .62) * 8 }; // many wheels that never all come back together: `spread` closes them
function make(kind, theme, all) {
  const D = LEVELS.find(l => l.theme === theme), haz = kind === 'grate' || kind === 'jet', name = `machines/${kind}${all ? '_' + theme : ''}`; let L, man, t0;
  const build = () => {
    const p = { id: 1, kind, x: 0, y: 0, z: 0, rot: 0, band: 0, seed: 36, variant: 0 }, thing = { id: 1, kind: kind === 'beacon' ? 'lamp' : 'lever', done: true, run: 1, x: 0, y: 0, z: 1 }; if (kind === 'beacon') thing.lamp = { level: 1, on: 1, color: 0xffc070, x: 0, y: 7.2, z: 0 }; if (!haz && kind !== 'hammer' && kind !== 'crane') p.thing = 1;
    man = { x: 0, y: 0, z: 3, state: 'idle', work: null, st: 0, dur: 2 }; L = { def: D, axis: 'N', props: haz ? [] : [p], things: [thing], hazards: haz ? [{ id: 90, kind: 'steam', up: kind === 'grate', x: 0, y: kind === 'jet' ? .9 : 0, z: 0, dx: 0, dz: 1, r: 1, k: 1, phase: 'on' }] : kind === 'hammer' ? [{ id: 80, kind: 'hammer', prop: 1, k: 1, phase: 'idle', x: 0, z: 1.45, r: .95 }] : [], byId: new Map([[1, thing]]), bands: [{ life: 1 }], finale: { k: 1, state: 'run' }, lots: [], floors: [], hAt: () => -99 };
    thing_ = thing; return createMachines().build(L);
  };
  let thing_; const run = k => { thing_.done = k > 0; thing_.run = k; if (thing_.lamp) thing_.lamp.level = k; L.bands[0].life = k; L.finale.k = k; }, idle = () => { man.state = 'idle'; man.work = null; };
  const hammer = t => { const h = L.hazards[0]; if (kind !== 'hammer') return; const u = (t % 4 + 4) % 4; h.phase = u < 2 ? 'idle' : u < 2.9 ? 'warn' : u < 3.05 ? 'fall' : 'idle'; h.k = u < 2.9 ? 1 : u < 3.05 ? 1 - (u - 2.9) / .15 : Math.min(1, (u - 3.05) / .9); };
  const clips = haz ? [] : [{ name: 'run', loop: true, warm: 6, dur: kind === 'hammer' ? 4 : LONG[kind] || { min: 1.5, max: 14 }, spread: !!LONG[kind], blend: .4, set: t => { idle(); run(1); hammer(t); } }, { name: 'start', dur: 5, warm: 1, set: t => { idle(); run(Math.max(0, Math.min(1, t / 1.4))); hammer(0); } }];
  if (!haz && kind !== 'hammer' && kind !== 'crane') clips.push({ name: 'work', dur: 2, warm: 4, set: t => { run(0); man.state = 'work'; man.work = 1; man.st = Math.max(0, t); } });
  const STILL = { lever: ['run'], pipebreak: ['run', 'start'], signal: ['run'], heliostat: ['run'], telescope: ['run'], hammer: ['start'], beacon: ['work'] }[kind] || []; // nothing moves in these
  return still(name, build, { density: 180, clips: clips.filter(c => !STILL.includes(c.name)), warm: 6, set: () => { idle(); run(1); hammer(0); }, sim: { get man() { return man; }, get level() { return L; } }, more: { wrap } });
}
export const machines = () => [...MACHINES, 'grate', 'jet'].map(k => make(k, HOME[k] || 'foundry'));
