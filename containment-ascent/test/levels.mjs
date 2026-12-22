import { launch, url, shot } from './browser.mjs';
const b = await launch();
const p = await b.newPage({ viewport: { width: 1600, height: 900 } }); const logs = []; p.on('console', m => logs.push(m.text())); p.on('pageerror', e => logs.push(e.message));
await p.goto(url(process.argv[2]) + '?seed=21'); await p.waitForTimeout(4000);
for (const l of [4, 7]) { await p.evaluate(l => __game.act('setLevel', l), l); await p.waitForTimeout(11000); await p.screenshot({ path: shot(`v${l}.png`) }); }
console.log(logs); await b.close();
