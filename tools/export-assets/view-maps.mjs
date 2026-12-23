// Shows the exported maps, rebuilt from the JSON files and the GLB models: node view-maps.mjs [dump folder] [--port n]
import http from 'http'; import { readFile } from 'fs/promises'; import { existsSync, readdirSync } from 'fs'; import { join, resolve, extname, sep } from 'path';
const a = process.argv.slice(2), pi = a.indexOf('--port'), port = pi < 0 ? 8090 : +a.splice(pi, 2)[1], here = import.meta.dirname, dump = resolve(a[0] || join(here, '../../asset-dump'));
if (!existsSync(dump)) { console.error(`There is no folder ${dump}. Run export.mjs first.`); process.exit(1); }
const TYPE = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.json': 'application/json', '.glb': 'model/gltf-binary' }, ROOTS = { '/dump/': dump, '/three/': join(here, 'node_modules/three'), '/': join(here, 'viewer') };
const maps = () => readdirSync(dump, { withFileTypes: true }).filter(d => d.isDirectory() && existsSync(join(dump, d.name, 'maps'))).flatMap(d => readdirSync(join(dump, d.name, 'maps')).filter(f => f.endsWith('.json')).sort().map(f => `/dump/${d.name}/maps/${f}`));
http.createServer(async (q, s) => {
  const p = decodeURIComponent(new URL(q.url, 'http://x').pathname); if (p === '/maps') { s.setHeader('content-type', TYPE['.json']); return s.end(JSON.stringify(maps())); }
  const k = Object.keys(ROOTS).find(r => p.startsWith(r)), f = resolve(ROOTS[k], p === '/' ? 'index.html' : p.slice(k.length)); if (f !== ROOTS[k] && !f.startsWith(ROOTS[k] + sep)) { s.statusCode = 403; return s.end(); }
  try { const b = await readFile(f); s.setHeader('content-type', TYPE[extname(f)] || 'application/octet-stream'); s.end(b); } catch { s.statusCode = 404; s.end('not found'); }
}).listen(port, '127.0.0.1', function () { console.log(`Maps of ${dump}\nhttp://127.0.0.1:${this.address().port}/`); });
