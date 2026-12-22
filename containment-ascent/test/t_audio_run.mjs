// usage: node test/t_audio_run.mjs [--soak 300] [--raw dir] [--only substring] [--no-soak] [--seeds 1]
import { launch, url } from './browser.mjs'; import esbuild from 'esbuild'; import { writeFileSync, unlinkSync, mkdirSync } from 'fs'; import { resolve } from 'path';
const a = process.argv.slice(2), opt = (n, d) => { const i = a.indexOf('--' + n); return i < 0 ? d : a[i + 1]; }, raw = opt('raw', ''), only = opt('only', '');
if (raw) mkdirSync(raw, { recursive: true });
const r = await esbuild.build({ entryPoints: ['test/t_audio.js'], bundle: true, write: false, format: 'iife', logLevel: 'error' });
const html = resolve('test/t_audio.tmp.html'); writeFileSync(html, `<!doctype html><meta charset=utf8><body>x<script>${r.outputFiles[0].text.replace(/<\/script/g, '<\\/script')}</script>`);
const b = await launch(['--autoplay-policy=user-gesture-required']);
const fails = [], ok = (c, m) => { if (!c) fails.push(m); }, logs = [];
try {
  const p = await b.newPage(); p.setDefaultTimeout(600000);
  p.on('console', m => logs.push(`[${m.type()}] ${m.text()}`)); p.on('pageerror', e => logs.push('[pageerror] ' + e.stack));
  await p.goto(url(html));
  const show = m => console.log(m.name.padEnd(22), `peak ${m.peak.toFixed(3)} rms ${m.rms.toFixed(4)} loud50ms ${m.loud.toFixed(3)} dur ${m.dur.toFixed(2)}s centroid ${m.centroid.toFixed(0).padStart(5)}Hz <150Hz ${(m.lo * 100).toFixed(0).padStart(3)}% >5k ${(m.hi * 100).toFixed(1)}% nan ${m.nan}` + (m.ambient ? ` amb=${m.ambient} combat=${m.combat.toFixed(2)}` : ''));
  const save = m => { if (raw && m.raw) writeFileSync(`${raw}/${m.name.replace(/[^\w]+/g, '_')}.s16`, Buffer.from(m.raw, 'base64')); };
  console.log('compressor small-signal gains', (await p.evaluate(() => T.unity())).map(x => x.toFixed(3)).join(' '));
  const miss = await p.evaluate(() => T.covered()); ok(!miss.length, 'events without a test: ' + miss);
  const names = await p.evaluate(() => T.names);
  for (let i = 0; i < names.length; i++) {
    if (only && !names[i].includes(only)) continue;
    const m = await p.evaluate(([i, raw]) => T.event(i, 7, raw), [i, !!raw]); show(m); save(m);
    ok(m.nan === 0, m.name + ' NaN'); ok(m.peak < .95, m.name + ' clips ' + m.peak); ok(m.peak > .02 && m.loud > .005, m.name + ' silent'); ok(m.dur < 8 || m.name === 'escape' /* flows into the open-air ambience */, m.name + ' never ends'); ok(m.hi < .35, m.name + ' harsh');
  }
  for (let sd = 1, n = +opt('seeds', 1); sd < n; sd++) { // random variation must never push a sound out of range
    const v = await p.evaluate(async sd => { const o = []; for (let i = 0; i < T.names.length; i++) o.push(await T.event(i, sd * 7919)); return o; }, sd); let hi = v[0]; for (const m of v) { if (m.peak > hi.peak) hi = m; ok(!m.nan && m.peak < .95 && m.peak > .02 && m.hi < .35, `seed ${sd} ${m.name} peak ${m.peak}`); } console.log(`seed ${sd}: loudest ${hi.name} ${hi.peak.toFixed(3)}`);
  }
  if (!only) {
    const F = { player: null }; // no player => flare/blade loops silent: judge the ambience alone
    for (const [i, o] of [[0, F], [2, F], [4, F], [6, F], [8, F], [9, F], [9, { ...F, phase: 'escaped' }], [0, { tag: '+flare' }], [2, { tag: '+boss', enemies: [{ kind: 'boss', x: 5, z: 0, hp: 9, state: 'chase', aware: true }] }]]) { const m = await p.evaluate(([i, o, raw]) => T.ambient(i, 30, o, raw), [i, o || {}, !!raw]); show(m); save(m); ok(m.nan === 0 && m.peak < .5 && m.rms > .003 && m.rms < .09, 'ambient level ' + m.name); }
    const m = await p.evaluate(raw => T.fight(0, raw), !!raw); show(m); save(m); ok(m.peak < .95 && !m.nan, 'fight');
    const pan = await p.evaluate(() => T.pan()); console.log('pan L/R rms (right, left, near-centre, far):', pan.map(x => x.map(v => v.toFixed(4)).join('/')).join('  ')); ok(pan[0][1] > pan[0][0] * 1.5 && pan[1][0] > pan[1][1] * 1.5 && Math.abs(pan[2][0] / pan[2][1] - 1) < .2 && pan[3][1] < pan[0][1] * .3, 'panning');
    const f = await p.evaluate(() => { const f = T.fuzz(); return { n: f.n, ctxCount: f.ctxCount, enabled: f.enabled }; }); ok(f.ctxCount === 0 && !f.enabled, 'context created before enable()'); console.log('fuzz (disabled)', JSON.stringify(f), ' fuzz (enabled) events:', await p.evaluate(() => T.fuzzLive()));
    if (!a.includes('--no-soak')) {
      const s = await p.evaluate(x => T.soak(x), +opt('soak', 300)); show({ name: 'soak', ...s }); console.log(`soak nodes: idle ${s.base} -> final ${s.final}, mean early ${s.meanEarly.toFixed(0)} late ${s.meanLate.toFixed(0)}, max ${s.maxNodes}, max voices ${s.maxVoices}, rendered in ${s.renderS.toFixed(1)}s`, '[t,voices,dying,nodes]', JSON.stringify(s.log));
      ok(s.final <= s.base, 'nodes leak'); ok(s.meanLate < s.meanEarly * 1.25, 'nodes grow'); ok(s.maxVoices <= 32, 'voice cap'); ok(s.peak < .95 && !s.nan, 'soak clips');
    }
    // real AudioContext lifecycle
    ok(await p.evaluate(() => T.startLive()) === 0, 'ctx before gesture'); await p.click('body'); const l = await p.evaluate(() => window.liveResult); console.log('live enable', JSON.stringify(l)); ok(l.ok && l.en && l.state === 'running' && l.ctxCount === 1, 'live enable');
    const st = await p.evaluate(async () => {
      const a = T.live, w = ms => new Promise(f => setTimeout(f, ms)), o = []; a.onEvent({ type: 'slam', x: 0, z: 0 }, null); o.push(a.stats().voices); await w(2600); a.update(0, 0, null); o.push(a.stats().voices, a.stats().nodes);
      o.push(a.toggle()); await w(500); o.push(a.context.state, a.enabled); a.onEvent({ type: 'hit' }, null); o.push(a.stats().voices); o.push(a.toggle()); await w(200); o.push(a.context.state);
      const hide = async h => { Object.defineProperty(document, 'hidden', { configurable: true, get: () => h }); document.dispatchEvent(new Event('visibilitychange')); await w(200); o.push(a.context.state); }; await hide(true); await hide(false); a.dispose(); o.push(a.enabled); return o;
    }); console.log('live lifecycle', JSON.stringify(st)); ok(JSON.stringify(st) === JSON.stringify([1, 0, 0, false, 'suspended', false, 0, true, 'running', 'suspended', 'running', false]), 'live lifecycle');
  }
} finally { await b.close(); unlinkSync(html); }
ok(!logs.length, 'console output'); console.log(logs.slice(0, 20).join('\n') || 'no console output'); console.log(fails.length ? 'FAIL\n ' + fails.join('\n ') : 'ALL OK'); process.exit(fails.length ? 1 : 0);
