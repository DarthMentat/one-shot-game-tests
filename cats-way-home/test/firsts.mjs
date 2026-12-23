// how soon does a fresh journey show every mechanic? node test/firsts.mjs [seeds]
import { Sim } from '../src/sim.js';
const n = +process.argv[2] || 30, want = ['walk', 'run', 'jumps', 'climbs', 'balance', 'crouch', 'under_wagon', 'curio', 'treats', 'traffic', 'chases', 'escapes', 'rest', 'route', 'route_cat', 'friend', 'sleep', 'ability', 'advance', 'dash', 'rival', 'gap_jump', 'courtyard'], T = Object.fromEntries(want.map(k => [k, []]));
for (let r = 0; r < n; r++) { const s = new Sim(9000 + r * 313); for (let k = 0; k < 150 * 60; k++) { s.step(1 / 60); s.events.length = 0; } for (const k of want) T[k].push(s.first[k] ?? 999); }
for (const k of want) { const a = T[k].sort((x, y) => x - y); console.log(k.padEnd(12), 'median', a[n >> 1].toFixed(0).padStart(4), ' within 60 s', (a.filter(x => x <= 60).length / n * 100).toFixed(0) + '%', ' within 90 s', (a.filter(x => x <= 90).length / n * 100).toFixed(0) + '%'); }
