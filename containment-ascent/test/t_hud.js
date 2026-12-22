// HUD test page. window.__seek(name) jumps to a scenario; without it a timeline plays through everything.
import { createHud } from '../src/hud.js';
import { LEVELS } from '../src/data.js';
const cv = document.getElementById('c'), g = cv.getContext('2d');
function scene() {
  const w = cv.width = innerWidth, h = cv.height = innerHeight; g.fillStyle = '#14171d'; g.fillRect(0, 0, w, h);
  for (let i = 0; i < 90; i++) { const x = (i * 137.5) % w, y = (i * 91.7) % h, s = 60 + (i * 53) % 140; g.fillStyle = `hsl(${i % 3 ? 212 : 28},${12 + i % 9}%,${9 + i % 14}%)`; g.save(); g.translate(x, y); g.rotate(Math.PI / 4); g.fillRect(-s / 2, -s / 2, s, s * .6); g.restore(); }
  for (const [x, y, r, c] of [[.5, .5, .5, '255,160,80'], [.93, .08, .3, '255,176,100'], [.08, .1, .22, '150,180,220'], [.55, .92, .3, '255,170,90'], [.5, .05, .2, '200,190,170']]) { const q = g.createRadialGradient(w * x, h * y, 0, w * x, h * y, h * r); q.addColorStop(0, `rgba(${c},.62)`); q.addColorStop(1, `rgba(${c},0)`); g.fillStyle = q; g.fillRect(0, 0, w, h); }
  g.fillStyle = '#e8c090'; g.fillRect(w / 2 - 14, h / 2 - 30, 28, 60);
}
scene(); addEventListener('resize', scene);
let soundOn = false, takeovers = 0; for (const n of ['pointerdown', 'mousedown', 'click', 'touchstart']) addEventListener(n, () => takeovers++);
const hud = createHud({ onSoundClick() { soundOn = !soundOn; hud.setSound(soundOn); } });
hud.update(.016, null); hud.update(.016, undefined); hud.onEvent(null); // null safety
const sim = { level: { def: LEVELS[2] }, player: { hp: 5, maxHp: 5, meds: 2, hasKey: false }, enemies: [], credits: 0, slain: 0 };
const ev = (type, o) => hud.onEvent({ type, x: 0, y: 0, z: 0, ...o }, sim), boss = { kind: 'boss', variant: 0, hp: 60, maxHp: 60, aware: true, state: 'chase' };
const S = {
  title() { hud.showTitle(); },
  play() { sim.credits += 185; sim.slain = 23; sim.player.hp = 3; sim.player.hasKey = true; ev('key'); },
  boss() { sim.level = { def: LEVELS[3] }; boss.variant = 0; boss.hp = 60; boss.state = 'chase'; sim.enemies = [boss]; setTimeout(() => { boss.hp = 41; }, 900); setTimeout(() => { boss.hp = 33; }, 1200); },
  bossDie() { boss.hp = 0; boss.state = 'dying'; ev('bossDie'); setTimeout(() => { sim.enemies = []; ev('keySpawn'); }, 1600); },
  low() { sim.player.hp = 1; sim.player.meds = 0; },
  heal() { sim.player.maxHp = 9; sim.player.hp = 9; ev('buy', { what: 'health' }); ev('buy', { what: 'blade' }); },
  death() { sim.player.hp = 0; ev('death'); hud.showCard('death', { level: 'B7', cleared: 3, slain: 47, credits: 12, time: 412 }); },
  escape() { ev('escape'); hud.showCard('escape', { level: 'B1', cleared: 10, slain: 213, credits: 90, time: 1147 }, 8); },
  hide() { hud.hideCard(); },
};
window.__seek = n => S[n](); window.__hud = hud; window.__sim = sim; window.__stats = () => ({ soundOn, takeovers, writes, puts });
let writes = 0, puts = 0; new MutationObserver(m => { writes += m.length; }).observe(document.body, { subtree: true, attributes: true, childList: true });
const put = CanvasRenderingContext2D.prototype.putImageData; CanvasRenderingContext2D.prototype.putImageData = function (...a) { puts++; return put.apply(this, a); };
let last = performance.now(); (function loop(n) { requestAnimationFrame(loop); hud.update((n - last) / 1000 || 0, sim); last = n; })(last);
if (!window.__manual) [['title', 0], ['play', 2300], ['boss', 4300], ['low', 6000], ['bossDie', 7000], ['heal', 9900], ['death', 12200], ['hide', 14500], ['escape', 15200]].forEach(([n, t]) => setTimeout(S[n], t));
