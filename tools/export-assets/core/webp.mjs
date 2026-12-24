// Runs in node: turns the PNGs of an export (single files and those inside GLB files) into lossless WebP. Every pixel is compared before anything is written.
import sharp from 'sharp'; import { createHash } from 'node:crypto'; import { availableParallelism } from 'node:os';
process.env.UV_THREADPOOL_SIZE ||= String(Math.max(4, Math.min(16, availableParallelism() - 2))); // before the first picture: sharp works on these threads
sharp.cache(false); sharp.concurrency(1);
const done = new Map(); // a texture comes twice: inside its GLB and as a separate copy
export function webp(png) { const k = createHash('sha1').update(png).digest('hex'); if (!done.has(k)) { done.set(k, encode(png)); if (done.size > 48) done.delete(done.keys().next().value); } return done.get(k); }
async function encode(png) {
  const out = await sharp(png, { limitInputPixels: false }).webp({ lossless: true, quality: 60, effort: 4, exact: true }).toBuffer(), [a, b] = await Promise.all([png, out].map(f => sharp(f, { limitInputPixels: false }).toColourspace('srgb').raw().toBuffer({ resolveWithObject: true })));
  const n = a.info.channels, m = b.info.channels, same = n === m ? a.data.equals(b.data) : m >= 3 && a.data.length / n === b.data.length / m && a.data.every((v, i) => { const p = i / n | 0, k = i % n; return b.data[p * m + (n < 3 ? k ? 3 : 0 : k)] === v; }) && (m < 4 || n === 2 || n === 4 || b.data.every((v, i) => i % m < 3 || v === 255));
  if (!same || a.info.width !== b.info.width || a.info.height !== b.info.height) throw new Error(`WebP differs from the PNG (${a.info.width}x${a.info.height}, ${n} -> ${m} channels)`); return out;
}
/** a GLB with its PNG textures as WebP (EXT_texture_webp); null when it holds none */
export async function webpGlb(glb) {
  const len = glb.readUInt32LE(12), j = JSON.parse(glb.subarray(20, 20 + len)), at = 28 + len, set = (j.images || []).filter(m => m.mimeType === 'image/png'); if (!set.length) return null;
  const data = j.bufferViews.map(v => glb.subarray(at + (v.byteOffset || 0), at + (v.byteOffset || 0) + v.byteLength)); await Promise.all(set.map(async m => { data[m.bufferView] = await webp(data[m.bufferView]); m.mimeType = 'image/webp'; }));
  let n = 0; const bin = []; j.bufferViews.forEach((v, i) => { v.byteOffset = n; v.byteLength = data[i].length; bin.push(data[i]); n += data[i].length; const p = -n & 3; if (p) { bin.push(Buffer.alloc(p)); n += p; } }); j.buffers[0].byteLength = n;
  for (const t of j.textures) if (set.includes(j.images[t.source])) { t.extensions = { ...t.extensions, EXT_texture_webp: { source: t.source } }; delete t.source; } for (const k of ['extensionsUsed', 'extensionsRequired']) j[k] = [...new Set([...(j[k] || []), 'EXT_texture_webp'])];
  let s = Buffer.from(JSON.stringify(j)); s = Buffer.concat([s, Buffer.alloc(-s.length & 3, 32)]); const h = Buffer.alloc(20), k = Buffer.alloc(8); h.write('glTF', 0); [2, 28 + s.length + n, s.length, 0x4e4f534a].forEach((x, i) => h.writeUInt32LE(x, 4 + i * 4)); k.writeUInt32LE(n, 0); k.writeUInt32LE(0x4e4942, 4); return Buffer.concat([h, s, k, ...bin]);
}
