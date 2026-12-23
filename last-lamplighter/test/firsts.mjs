// when does each mechanic first show in a run? node test/firsts.mjs [runs]
import { Sim } from '../src/sim.js';
const N = +process.argv[2] || 16, K = ['walk', 'run', 'lamp', 'raise', 'supplies', 'refill', 'pipe', 'valve', 'machine', 'repair', 'watcher', 'pack', 'dodge', 'repelled', 'evaded', 'narrow', 'resident', 'returns', 'street', 'rest', 'upgrade', 'bridge', 'gate', 'finale', 'advance'], T = {}; for (const k of K) T[k] = [];
for (let r = 0; r < N; r++) { const s = new Sim(1000 + r * 31); for (let t = 0; t < 60 * 200 && s.district === 0 && s.phase !== 'lost'; t++) { s.step(1 / 60); s.events.length = 0; } for (const k of K) T[k].push(s.first[k] ?? 999); }
for (const k of K) { const a = T[k].sort((x, y) => x - y); console.log(k.padEnd(10), 'median', String(a[N >> 1]).padStart(6), ' 75%', String(a[Math.floor(N * .75)]).padStart(6), ' max', String(a[N - 1]).padStart(6), ' <60s', a.filter(x => x <= 60).length + '/' + N); }
