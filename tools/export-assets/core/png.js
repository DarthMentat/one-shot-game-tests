// PNG files without a canvas: no premultiplied alpha, no colour conversion, every value exactly as given.
const T = new Uint32Array(256).map((_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
const crc = (b, from) => { let c = 0xffffffff; for (let i = from; i < b.length; i++) c = T[(c ^ b[i]) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
const chunk = (type, data) => { const b = new Uint8Array(data.length + 8), v = new DataView(b.buffer); v.setUint32(0, data.length); for (let i = 0; i < 4; i++) b[4 + i] = type.charCodeAt(i); b.set(data, 8); const c = new Uint8Array(4); new DataView(c.buffer).setUint32(0, crc(b, 4)); return [b, c]; };
const deflate = async d => new Uint8Array(await new Response(new Blob([d]).stream().pipeThrough(new CompressionStream('deflate'))).arrayBuffer());
/** px: Uint8Array with n = 1 (grey), 3 or 4 channels, first row on top (flip = first row at the bottom) */
export async function png(px, w, h, n, flip = false, srgb = true) {
  const L = w * n, raw = new Uint8Array((L + 1) * h), row = new Uint8Array(L), best = new Uint8Array(L); let prev = new Uint8Array(L);
  for (let y = 0; y < h; y++) {
    const s = (flip ? h - 1 - y : y) * L, cur = px.subarray(s, s + L); let bs = Infinity, bt = 0;
    for (const f of [1, 2, 4]) { let sum = 0; for (let i = 0; i < L && sum < bs; i++) { const a = i >= n ? cur[i - n] : 0, b = prev[i], c = i >= n ? prev[i - n] : 0; let p = f === 1 ? a : b; if (f === 4) { const q = a + b - c, pa = Math.abs(q - a), pb = Math.abs(q - b), pc = Math.abs(q - c); p = pa <= pb && pa <= pc ? a : pb <= pc ? b : c; } const v = cur[i] - p & 255; row[i] = v; sum += v < 128 ? v : 256 - v; } if (sum < bs) { bs = sum; bt = f; best.set(row); } }
    raw[y * (L + 1)] = bt; raw.set(best, y * (L + 1) + 1); prev = cur;
  }
  const hd = new Uint8Array(13), v = new DataView(hd.buffer); v.setUint32(0, w); v.setUint32(4, h); hd[8] = 8; hd[9] = { 1: 0, 3: 2, 4: 6 }[n];
  const parts = [new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]), ...chunk('IHDR', hd), ...(srgb ? chunk('sRGB', new Uint8Array([0])) : []), ...chunk('IDAT', await deflate(raw)), ...chunk('IEND', new Uint8Array(0))]; let t = 0; for (const p of parts) t += p.length; const o = new Uint8Array(t); t = 0; for (const p of parts) { o.set(p, t); t += p.length; } return o;
}
