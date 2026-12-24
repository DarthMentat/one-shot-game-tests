// Every kind#variant that the battlefields really place (several layouts each), for the contact shading bake.
import { Sim } from '../src/sim.js';
export function build(seeds = [1, 2, 3, 4, 5]) {
  const used = new Set(), see = o => { for (const e of o || []) if (e && e.kind) used.add(e.kind + '#' + (e.variant || 0)); };
  for (const seed of seeds) for (let i = 0; i < 7; i++) try { const s = new Sim({ seed }); s.newRun(seed, i); see(s.units); see(s.L.structs); see(s.L.props); see(s.L.decor); see(s.L.things); } catch (e) { console.warn(`level ${i + 1} seed ${seed}: ${e.message}`); }
  return [...used].map(k => k.replace(/#0$/, ''));
}
if (process.argv[1] === import.meta.filename) { const u = build(); console.log(u.length, u.sort().join(' ')); }
