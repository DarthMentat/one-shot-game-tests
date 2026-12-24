// usage: node test/t_audio_run.mjs [--only substring] [--quick] [--nowav] [--sheet shot-cannon,jet-boost,calm-port,battle0 --out file.png --cols 5]
// Writes every sound, calm flights and one-minute battles to shots/audio/*.wav and checks level, clipping, DC, clicks, voices and the life cycle.
import { launch, url, shot } from './browser.mjs'; import esbuild from 'esbuild'; import { writeFileSync, rmSync, mkdirSync } from 'fs'; import { resolve } from 'path';
const a = process.argv.slice(2), opt = (n, d) => { const i = a.indexOf('--' + n); return i < 0 ? d : a[i + 1]; }, only = opt('only', ''), sheet = opt('sheet', ''), quick = a.includes('--quick'), keep = !a.includes('--nowav');
const dir = shot('audio'); mkdirSync(dir, { recursive: true });
const r = await esbuild.build({ entryPoints: ['test/t_audio.js'], bundle: true, write: false, format: 'iife', logLevel: 'error' });
const html = resolve(`test/t_audio.${process.pid}.tmp.html`); writeFileSync(html, `<!doctype html><meta charset=utf8><body>x<script>${r.outputFiles[0].text.replace(/<\/script/g, '<\\/script')}</script>`);
const fails = [], logs = [], ok = (c, m) => { if (!c) fails.push(m); }, f = (v, n = 3) => v.toFixed(n), pc = v => (v * 100).toFixed(0).padStart(3) + '%'; let b;
function save(m) {
  if (!m.wav) return; const d = Buffer.from(m.wav, 'base64'), h = Buffer.alloc(44); h.write('RIFF', 0); h.writeUInt32LE(36 + d.length, 4); h.write('WAVEfmt ', 8); h.writeUInt32LE(16, 16); h.writeUInt16LE(1, 20); h.writeUInt16LE(2, 22); h.writeUInt32LE(48000, 24); h.writeUInt32LE(192000, 28); h.writeUInt16LE(4, 32); h.writeUInt16LE(16, 34); h.write('data', 36); h.writeUInt32LE(d.length, 40);
  writeFileSync(`${dir}/${m.name}.wav`, Buffer.concat([h, d]));
}
const show = (m, x = '') => { save(m); console.log(m.name.padEnd(20), `peak ${f(m.peak)} ${f(m.lufs, 1).padStart(6)} LUFS ${f(m.dur, 2)}s attack ${f(m.attack, 0).padStart(4)}ms centroid ${f(m.centroid, 0).padStart(5)}Hz <150 ${pc(m.lo)} mid ${pc(m.mid)} >5k ${pc(m.hi)} dc ${f(m.dc, 5)}`, x); };
const sane = (m, lo = .015) => { ok(!m.nan, m.name + ' NaN'); ok(m.peak < .92, m.name + ' too hot ' + m.peak); ok(m.peak > lo, m.name + ' silent'); ok(m.dc < .004, m.name + ' DC ' + m.dc); ok(m.hi < .4, m.name + ' harsh'); ok(!m.faults, m.name + ' faults'); };
try {
  b = await launch(['--autoplay-policy=user-gesture-required']); const p = await b.newPage(); p.setDefaultTimeout(900000); p.on('console', m => logs.push(`[${m.type()}] ${m.text()}`)); p.on('pageerror', e => logs.push('[pageerror] ' + e.stack)); await p.goto(url(html));
  if (sheet) writeFileSync(opt('out', shot('audio.png')), Buffer.from((await p.evaluate(([s, c]) => T.sheet(s, c), [sheet, +opt('cols', 5)])).split(',')[1], 'base64'));
  else {
    const miss = await p.evaluate(() => T.missing()); ok(!miss.length, 'events without a test: ' + miss); const { names, cases, themes } = await p.evaluate(() => ({ names: T.names, cases: T.cases, themes: T.themes })), M = {}, use = n => n.includes(only);
    for (let i = 0; i < names.length; i++) if (use(names[i])) { const m = M[names[i]] = await p.evaluate(([i, k]) => T.event(i, 7, k), [i, keep]); show(m); sane(m); }
    for (const c of cases) if (use(c)) { const m = M[c] = await p.evaluate(([c, k]) => T.loop(c, k), [c, keep]); show(m, `chains ${m.top} clicks ${m.clicks}`); sane(m, .005); if (/jet-(cruise|low|high)|engine|boss|field/.test(c)) ok(!m.clicks, c + ' clicks'); }
    for (let i = 0; i < 7; i++) {
      if (use('calm-' + themes[i])) { const m = await p.evaluate(([i, k]) => T.calm(i, k), [i, keep]); show(m, `clicks ${m.clicks}`); sane(m, .01); ok(m.lufs > -34 && m.lufs < -22, m.name + ' level ' + m.lufs); }
      for (const hot of [0, 1]) if (use((hot ? 'score-' : 'bed-') + themes[i])) { const m = await p.evaluate(([i, h, k]) => T.part(i, h, k), [i, hot, keep]); show(m, `clicks ${m.clicks}`); sane(m, .003); }
    }
    for (const i of quick ? [0] : [0, 1, 2, 3, 4, 5, 6]) if (use('battle-' + themes[i])) {
      const m = await p.evaluate(([i, k]) => T.battle(i, k), [i, keep]); show(m, `\n   voices max ${m.maxVoices} mean ${f(m.sumV / m.frames, 1)} nodes ${m.maxNodes} js ${f(m.js / m.frames)} ms/frame worst ${f(m.worst, 1)} render ${pc(m.wall)} of real time\n   LUFS per 5 s ${m.seg.join(' ')}\n   score level  ${m.lv.join(' ')}`);
      sane(m); ok(m.maxVoices <= 40, 'voice cap'); ok(m.lufs > -22 && m.lufs < -14, m.name + ' loudness ' + m.lufs); ok(m.js / m.frames < .6, 'js cost');
    }
    for (const i of quick ? [2] : [0, 1, 2, 3, 4, 5, 6]) if (use('real-' + themes[i])) {
      const m = await p.evaluate(([i, k]) => T.real(i, k), [i, keep]); show(m, `\n   voices max ${m.maxVoices} mean ${f(m.sumV / m.frames, 1)} dropped ${m.dropped} phase ${m.phase}\n   LUFS per 5 s ${m.seg.join(' ')}\n   score level  ${m.lv.join(' ')}\n   events ${JSON.stringify(m.count).replace(/"/g, '')} not used: ${m.odd}`);
      sane(m); ok(m.maxVoices <= 40, 'voice cap'); ok(m.lufs > -26 && m.lufs < -14, m.name + ' loudness ' + m.lufs);
    }
    if (!only) {
      for (const [t, n] of [['explosion', 1], ['explosion', 30], ['hit', 1], ['hit', 60], ['die', 40]]) { const m = await p.evaluate(([t, n]) => T.pile(t, n), [t, n]); show(m, 'voices ' + m.maxVoices); sane(m); ok(m.maxVoices < 14, 'pile-up'); }
      const big = [0, 1, 2, 3].map(i => M['explosion-size' + i]); for (let i = 1; i < 4; i++) ok(big[i].dur > big[i - 1].dur * 1.05 && big[i].centroid < big[i - 1].centroid * 1.1, 'explosion sizes ' + i);
      ok(M['explosion-horizon'].centroid < M['explosion-size3'].centroid, 'distance does not dull'); ok(M['shot-cannon'].attack < 6, 'cannon attack');
      const pan = await p.evaluate(() => T.pan()); console.log('pan L/R (screen right, left, below, far right):', pan.map(x => x.map(v => f(v, 4)).join('/')).join('  ')); ok(pan[0][1] > pan[0][0] * 1.5 && pan[1][0] > pan[1][1] * 1.5 && Math.abs(pan[2][0] / pan[2][1] - 1) < .25 && pan[3][1] < pan[0][1] * .5, 'panning');
      for (const n of ['shot-cannon', 'shot-gun', 'hit-metal', 'explosion-size1']) { const v = await p.evaluate(i => T.variety(i), names.indexOf(n)); console.log(`variation ${n}: centroid +-${pc(v[0])} level +-${pc(v[1])}`); ok(v[0] > .015 && v[1] > .015, n + ' repeats identically'); }
      const z = await p.evaluate(() => T.fuzz()); console.log('fuzz', JSON.stringify(z)); ok(!z.ctx && !z.enabled, 'context before toggle'); ok(!z.faults && !z.threw && !z.nan && z.maxVoices <= 40, 'fuzz');
      if (!quick) { const s = await p.evaluate(() => T.soak(150)); show(s, 'nodes per 5 s ' + s.nodes.join(' ')); sane(s); const n = s.nodes; ok(n.at(-1) < 260 && Math.max(...n.slice(16, 24)) < Math.max(...n.slice(2, 10)) * 1.4, 'nodes leak'); }
      await p.click('body'); const l = await p.evaluate(() => T.live()); console.log('live', JSON.stringify(l)); ok(l.first === true && l.contexts === 1 && l.sync < 100 && l.stall < 120 && !l.faults, 'live start');
      ok(JSON.stringify(l.o) === JSON.stringify(['suspended', 'running', 'suspended', false, true, 'suspended', 'running', false, 'suspended', false, true, 'running', false]), 'live life cycle');
    }
  }
} finally { await b?.close(); rmSync(html, { force: true }); }
ok(!logs.length, 'console output'); console.log([...new Set(logs)].slice(0, 20).join('\n') || 'no console output'); console.log(fails.length ? 'FAIL\n ' + fails.join('\n ') : 'ALL OK'); process.exit(fails.length ? 1 : 0);
