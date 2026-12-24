// Measurements for the audio test: spectrum, loudness, attack, DC, spectrogram pictures.
const SR = 48000;
function fft(re, im) { const n = re.length; for (let i = 1, j = 0; i < n; i++) { let b = n >> 1; for (; j & b; b >>= 1) j ^= b; j ^= b; if (i < j) { [re[i], re[j]] = [re[j], re[i]]; [im[i], im[j]] = [im[j], im[i]]; } } for (let l = 2; l <= n; l <<= 1) { const a = -2 * Math.PI / l; for (let k = 0; k < l / 2; k++) { const c = Math.cos(a * k), s = Math.sin(a * k); for (let i = 0; i < n; i += l) { const q = i + k + l / 2, x = re[q] * c - im[q] * s, y = re[q] * s + im[q] * c; re[q] = re[i + k] - x; im[q] = im[i + k] - y; re[i + k] += x; im[i + k] += y; } } } }
export function spectrum(m, at, N) { const re = new Float64Array(N), im = new Float64Array(N); for (let i = 0; i < N; i++) re[i] = (m[at + i] || 0) * (.5 - .5 * Math.cos(2 * Math.PI * i / N)); fft(re, im); const p = new Float64Array(N / 2); for (let i = 1; i < N / 2; i++) p[i] = re[i] ** 2 + im[i] ** 2; return p; }
const band = (p, a, b) => { const df = SR / 2 / p.length; let s = 0; for (let i = 1; i < p.length; i++) if (i * df >= a && i * df < b) s += p[i]; return s; };
/** integrated loudness, ITU-R BS.1770 (48 kHz) */
export function lufs(buf) {
  const bl = SR * .4, hop = SR * .1, n = buf.length, pw = new Float64Array(Math.max(1, Math.floor((n - bl) / hop) + 1));
  for (let c = 0; c < 2; c++) { const x = buf.getChannelData(c), o = new Float64Array(n + 1); let a1 = 0, a2 = 0, b1 = 0, b2 = 0, c1 = 0, c2 = 0, d1 = 0, d2 = 0; for (let i = 0; i < n; i++) { const v = x[i], y = 1.53512485958697 * v - 2.69169618940638 * a1 + 1.19839281085285 * a2 + 1.69065929318241 * b1 - .73248077421585 * b2; a2 = a1; a1 = v; b2 = b1; b1 = y; const z = y - 2 * c1 + c2 + 1.99004745483398 * d1 - .99007225036621 * d2; c2 = c1; c1 = y; d2 = d1; d1 = z; o[i + 1] = o[i] + z * z; } for (let k = 0; k < pw.length; k++) pw[k] += (o[Math.min(n, k * hop + bl)] - o[k * hop]) / bl; }
  const L = v => -.691 + 10 * Math.log10(v + 1e-12), mean = a => a.reduce((s, v) => s + v, 0) / Math.max(1, a.length), g = [...pw].filter(v => L(v) > -70), th = L(mean(g)) - 10; return L(mean(g.filter(v => L(v) > th)));
}
export function analyse(buf, from = 0) {
  const a = buf.getChannelData(0), b = buf.getChannelData(1), n = a.length, s0 = Math.floor(from * SR), m = new Float32Array(n); let peak = 0, nan = 0, dc = 0, sum = 0, end = s0, at = -1;
  for (let i = s0; i < n; i++) { const v = Math.max(Math.abs(a[i]), Math.abs(b[i])); if (!(v < 1e9)) { nan++; continue; } if (v > peak) peak = v; m[i] = (a[i] + b[i]) / 2; } for (let i = s0; i < n; i++) if (Math.max(Math.abs(a[i]), Math.abs(b[i])) > peak * .01) { end = i; if (at < 0) at = i; }
  for (let i = s0; i <= end; i++) { sum += (a[i] ** 2 + b[i] ** 2) / 2; dc += m[i]; } const len = Math.max(1, end - at);
  let t70 = at; while (t70 < end && Math.abs(m[t70]) < peak * .6) t70++; // attack: first audible sample to 60 % of the peak
  const N = 4096, P = new Float64Array(N / 2); for (let p = Math.max(0, at - N / 4); p < end; p += N / 2) { const q = spectrum(m, p, N); for (let i = 0; i < P.length; i++) P[i] += q[i]; } let e = 0, c = 0; for (let i = 1; i < P.length; i++) { e += P[i]; c += P[i] * i * SR / N; } e ||= 1;
  const sub = (t, n) => { const q = spectrum(m, at + Math.floor(t * SR), n), df = SR / n; let s = 0, w = 0; for (let i = Math.ceil(20 / df); i * df < 150; i++) { s += q[i]; w += q[i] * i * df; } return w / (s || 1); }; // centre of the low band at a moment
  return { peak, rms: Math.sqrt(sum / Math.max(1, end - s0)), dc: Math.abs(dc / len), nan, dur: len / SR, attack: (t70 - at) / SR * 1000, centroid: c / e, b45: band(P, 40, 95) / e, lo: band(P, 20, 150) / e, mid: band(P, 250, 2500) / e, hi: band(P, 5000, 24000) / e, sub0: sub(0, 4096), sub1: sub(.3, 8192), lufs: lufs(buf) };
}
/** waveform envelope + log-frequency spectrogram */
export function draw(g, x0, y0, w, h, name, buf, sec) {
  const a = buf.getChannelData(0), b = buf.getChannelData(1), n = Math.floor(sec * SR), m = new Float32Array(n), N = 2048, top = 26, eh = 44, img = g.createImageData(w, h - top - eh); for (let i = 0; i < n; i++) m[i] = (a[i] + b[i]) / 2;
  g.fillStyle = '#ddd'; g.fillText(`${name}  ${sec.toFixed(2)}s`, x0 + 4, y0 + 15); g.fillStyle = '#7bd'; for (let x = 0; x < w; x++) { let p = 0; for (let i = Math.floor(x / w * n); i < (x + 1) / w * n; i++) p = Math.max(p, Math.abs(m[i])); g.fillRect(x0 + x, y0 + top + eh / 2 - p * eh / 2, 1, Math.max(1, p * eh)); }
  const H = img.height; for (let x = 0; x < w; x++) { const p = spectrum(m, Math.floor(x / w * n) - N / 4, N); for (let y = 0; y < H; y++) { const f = 30 * Math.pow(16000 / 30, 1 - y / H), k = f / SR * N, i = Math.floor(k), v = p[i] * (1 - k + i) + (p[i + 1] || 0) * (k - i), d = Math.max(0, Math.min(1, (10 * Math.log10(v + 1e-9) + 32) / 75)), o = (y * w + x) * 4; img.data[o] = 255 * Math.min(1, d * 1.8); img.data[o + 1] = 255 * Math.max(0, d * 1.7 - .6); img.data[o + 2] = 255 * Math.max(d < .5 ? d : 1 - d, d * 3 - 2); img.data[o + 3] = 255; } } g.putImageData(img, x0, y0 + top + eh);
  g.fillStyle = '#5a5'; for (const f of [60, 250, 1000, 4000]) { const y = y0 + top + eh + H * (1 - Math.log(f / 30) / Math.log(16000 / 30)); g.fillRect(x0, y, 5, 1); g.fillText(f, x0 + 7, y + 4); }
}

