// The Sculta-refined geometry (tools/refine.mjs -> src/gen/models.bin): same parts, pivots and mounts as the base models, only the surface is better. Anything missing here simply uses its base model.
import packed from './gen/models.bin';
let table = null;
/** unpacks once at start (gzip inside the page) */
export async function loadRefined() {
  table = {}; if (!packed || packed.length < 16) return table; const buf = await new Response(new Blob([packed]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer(), dv = new DataView(buf), n = dv.getUint32(0, true), head = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 4, n))); const o0 = 4 + n + (4 - n % 4) % 4;
  for (const [kind, parts] of Object.entries(head)) { const T = table[kind] = {}; for (const [name, p] of Object.entries(parts)) { const { o, v, i, s, c } = p; let at = o0 + o; if (p.ao) { T[name] = { ao: new Uint8Array(buf, at, v) }; continue; } const take = (A, len) => { const a = new A(buf.slice(at, at + len * A.BYTES_PER_ELEMENT)); at += len * A.BYTES_PER_ELEMENT; at += (4 - at % 4) % 4; return a; }; const q = take(Int16Array, v * 3), pos = new Float32Array(v * 3); for (let j = 0; j < v * 3; j++) pos[j] = q[j] * s + c[j % 3]; T[name] = { pos, nor: take(Int8Array, v * 3), col: take(Uint8Array, v * 4), mat: take(Uint8Array, v * 4), idx: take(v > 65535 ? Uint32Array : Uint16Array, i) }; } }
  return table;
}
export const refined = key => table && table[key];
