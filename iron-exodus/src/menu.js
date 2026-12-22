// Pause menu: one pixel panel drawn with the HUD toolkit. Owns its own input while open.
import { Pix, SMALL, BOLD, STENCIL, measure, panel, C, mix, WHITE, BONE, AMBER, COLD, DIM, HOT } from './hud.js';
import { ACTIONS, canon, bindable } from './keys.js';
const PW = 183, ROW0 = 37, ROW_H = 13, SLOT_W = 48, SLOT_X = [76, 126], BTN_Y = ROW0 + ACTIONS.length * ROW_H + 6, PH = BTN_Y + 49;
const RED = [C(0xe07a5a), C(0xb84a34)];
const ARROW = { ArrowUp: ['...#...', '..###..', '.#####.', '#######'], ArrowDown: ['#######', '.#####.', '..###..', '...#...'], ArrowLeft: ['...#', '..##', '.###', '####', '.###', '..##', '...#'], ArrowRight: ['#...', '##..', '###.', '####', '###.', '##..', '#...'] };

export function createMenu({ keys, isSound, onSound, onRestart, onClose }) {
  const root = document.createElement('div'); root.tabIndex = -1; root.setAttribute('role', 'dialog'); root.setAttribute('aria-modal', 'true'); root.setAttribute('aria-label', 'Paused');
  root.style.cssText = 'position:fixed;inset:0;z-index:20;display:none;background:rgba(5,6,8,.55);touch-action:none;outline:none;user-select:none;-webkit-user-select:none;cursor:default;';
  document.body.appendChild(root); const P = new Pix(root); P.show(true);
  const LAST = ACTIONS.length + 1; let open = false, row = ACTIONS.length, col = 0, cap = null, armed = '', note = null, s = 1, dpr = 1;
  const btn = [[['resume', 'RESUME'], ['restart', 'RESTART']], [['sound', 'SOUND'], ['reset', 'RESET KEYS']]];
  const rectOf = (r, c) => r < ACTIONS.length ? [SLOT_X[c], ROW0 + r * ROW_H, SLOT_W, 11] : [c ? 93 : 9, BTN_Y + (r - ACTIONS.length) * 17, c ? 81 : 81, 14];

  function box(x, y, w, h, on, hot) {
    P.rect(x, y, w, h, C(on ? 0xe9a24c : 0x454b54)); P.rect(x + 1, y + 1, w - 2, h - 2, C(hot ? 0x5a3418 : on ? 0x3a2a1c : 0x1d2026)); P.rect(x + 1, y + 1, w - 2, 1, C(on ? 0x6a4a2a : 0x2c3038));
    for (const [a, b] of [[x, y], [x + w - 1, y], [x, y + h - 1], [x + w - 1, y + h - 1]]) P.px(a, b, C(0x15171c));
  }
  function draw() {
    panel(P, PW, PH); const hw = measure(STENCIL, 'PAUSED'), hx = Math.round((PW - hw) / 2); P.text(STENCIL, 'PAUSED', hx + 1, 12, [C(0x08080b), C(0x08080b)]); P.text(STENCIL, 'PAUSED', hx, 11, [C(0xf0d6a0), C(0xe09a48)], 7);
    const rule = y => { for (let x = 9; x < PW - 9; x++) { P.px(x, y, C(0x4c535c)); P.px(x, y + 1, C(0x0b0b0e)); } }; rule(30); rule(BTN_Y - 5);
    ACTIONS.forEach(([id, label], r) => {
      const y = ROW0 + r * ROW_H, none = !keys.get(id, 0) && !keys.get(id, 1); P.text(SMALL, label, 10, y + 2, none ? RED : row === r ? WHITE : COLD);
      for (let c = 0; c < 2; c++) {
        const [x, , w, h] = rectOf(r, c), on = row === r && col === c, hot = on && !!cap, code = keys.get(id, c), lock = keys.locked(id, c); box(x, y, w, h, on, hot);
        const t = hot ? '...' : code ? keys.name(code) : '-', tint = hot ? HOT : lock || !code ? DIM : on ? HOT : BONE, a = !hot && ARROW[code];
        if (a) a.forEach((l, j) => { for (let i = 0; i < l.length; i++) if (l[i] === '#') P.px(x + ((w - l.length) >> 1) + i, y + ((h - a.length) >> 1) + j, tint[0]); }); else P.text(SMALL, t, x + Math.round((w - measure(SMALL, t)) / 2), y + 2, tint);
      }
    });
    btn.forEach((b, j) => b.forEach(([id, label], c) => {
      const r = ACTIONS.length + j, [x, y, w, h] = rectOf(r, c), on = row === r && col === c, hot = armed === id, t = hot ? 'SURE?' : id === 'sound' ? 'SOUND ' + (isSound() ? 'ON' : 'OFF') : label; box(x, y, w, h, on, hot);
      const F = measure(BOLD, t) <= w - 8 ? BOLD : SMALL; P.text(F, t, x + Math.round((w - measure(F, t)) / 2), y + (h - F.h + 1 >> 1), hot ? RED : on ? HOT : WHITE);
    }));
    const n = cap ? ['PRESS A KEY · ESC CANCEL', AMBER] : armed ? [armed === 'restart' ? 'PRESS AGAIN TO START OVER' : 'PRESS AGAIN TO RESET', AMBER] : note || (row < ACTIONS.length ? (keys.locked(ACTIONS[row][0], col) ? 'ESC ALWAYS PAUSES' : 'SELECT TO REBIND') : 'SELECT A KEY TO CHANGE IT');
    const [t, tc] = Array.isArray(n) ? n : [n, DIM]; P.text(SMALL, t, Math.round((PW - measure(SMALL, t)) / 2), BTN_Y + 34, tc); P.flush(); place();
    root.setAttribute('aria-label', 'Paused. ' + (row < ACTIONS.length ? `${ACTIONS[row][1]}: ${keys.name(keys.get(ACTIONS[row][0], col)) || 'not set'}` : btn[row - ACTIONS.length][col][1]) + '. ' + t);
  }
  function place() {
    const r = window.devicePixelRatio || 1, W = Math.round(innerWidth * r), H = Math.round(innerHeight * r), S = Math.max(1, Math.round(Math.max(1.5, innerHeight / 360) * r));
    dpr = r; s = Math.max(1, Math.min(S, Math.floor(W / (PW + 4)), Math.floor(H / (PH + 6)))); P.place(Math.round((W - PW * s) / 2), Math.round((H - PH * s) / 2), s, dpr);
  }
  const pick = (r, c) => { if (r === row && c === col) return false; row = r; col = c; armed = ''; note = null; return true; };
  function move(dx, dy) { if (cap) return; pick((row + dy + LAST + 1) % (LAST + 1), dx ? 1 - col : col); draw(); }
  function activate() {
    if (cap) return; if (row < ACTIONS.length) { const id = ACTIONS[row][0]; if (!keys.locked(id, col)) { cap = { id, i: col }; note = null; } return draw(); }
    const id = btn[row - ACTIONS.length][col][0]; note = null;
    if (id === 'resume') return close(); if (id === 'sound') { onSound(); return draw(); }
    if (armed !== id) { armed = id; return draw(); } armed = ''; if (id === 'restart') { onRestart(); return close(); } keys.reset(); note = ['DEFAULT KEYS RESTORED', AMBER]; draw();
  }
  function bind(code) {
    if (!bindable(code)) { note = ["CAN'T USE THAT KEY", RED]; cap = null; return draw(); }
    const o = keys.set(cap.id, cap.i, code); cap = null; note = o ? (o.empty ? [o.label + ' HAS NO KEY NOW', RED] : ['SWAPPED WITH ' + o.label, AMBER]) : null; draw();
  }
  function show() { if (open) return; open = true; row = ACTIONS.length; col = 0; cap = null; armed = ''; note = null; root.style.display = 'block'; draw(); root.focus({ preventScroll: true }); }
  function close() { if (!open) return; open = false; cap = null; root.style.display = 'none'; onClose(); }
  const back = () => { if (cap) { cap = null; draw(); } else close(); };

  // everything that happens over the menu stays in the menu
  const at = e => { const x = Math.floor((e.clientX * dpr - P.x) / s), y = Math.floor((e.clientY * dpr - P.y) / s); for (let r = 0; r <= LAST; r++) for (let c = 0; c < 2; c++) { const [a, b, w, h] = rectOf(r, c); if (x >= a && x < a + w && y >= b && y < b + h) return [r, c]; } return null; };
  let eat = false;
  for (const n of ['pointerup', 'mouseup', 'touchstart', 'touchend', 'dblclick']) root.addEventListener(n, e => e.stopPropagation(), { passive: true });
  root.addEventListener('pointerdown', e => { e.stopPropagation(); eat = false; if (cap && e.pointerType !== 'mouse') { back(); eat = true; } });
  root.addEventListener('mousedown', e => { e.stopPropagation(); if (e.button > 0) e.preventDefault(); if (cap) { eat = true; bind('Mouse' + e.button); } });
  root.addEventListener('contextmenu', e => { e.preventDefault(); e.stopPropagation(); });
  root.addEventListener('pointermove', e => { e.stopPropagation(); const h = at(e); root.style.cursor = h && !cap ? 'pointer' : 'default'; if (h && !cap && e.pointerType === 'mouse' && pick(...h)) draw(); });
  root.addEventListener('click', e => { e.stopPropagation(); if (eat) { eat = false; return; } const h = at(e); if (h) { pick(...h); activate(); } });
  addEventListener('resize', () => { if (open) place(); });

  return {
    get open() { return open; }, show, close, move, activate, back,
    /** a keydown while open */
    key(e) {
      const code = canon(e.code); if (cap) { e.preventDefault(); if (e.repeat) return; return code === 'Escape' ? back() : bind(code); }
      if (e.ctrlKey || e.metaKey || e.altKey || /^F\d+$/.test(code)) return; e.preventDefault();
      if (code === 'ArrowUp' || code === 'KeyW') move(0, -1); else if (code === 'ArrowDown' || code === 'KeyS') move(0, 1); else if (code === 'ArrowLeft' || code === 'ArrowRight' || code === 'KeyA' || code === 'KeyD') move(1, 0);
      else if (code === 'Tab') { const d = e.shiftKey ? -1 : 1, k = (row * 2 + col + d + (LAST + 1) * 2) % ((LAST + 1) * 2); pick(k >> 1, k & 1); draw(); }
      else if (e.repeat) return; else if (code === 'Enter' || code === 'NumpadEnter' || code === 'Space') activate(); else if (code === 'Escape' || keys.action(code) === 'pause') close(); else if (keys.action(code) === 'sound') { onSound(); draw(); }
    },
  };
}
