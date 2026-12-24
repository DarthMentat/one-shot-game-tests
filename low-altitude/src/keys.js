// Remappable bindings. Codes are KeyboardEvent.code values, plus 'Shift' (either side) and 'Mouse0..2'.
export const ACTIONS = [
  ['up', 'FLY UP', 'KeyW', 'ArrowUp'], ['down', 'FLY DOWN', 'KeyS', 'ArrowDown'], ['left', 'FLY LEFT', 'KeyA', 'ArrowLeft'], ['right', 'FLY RIGHT', 'KeyD', 'ArrowRight'], ['climb', 'CLIMB', 'KeyE', null], ['descend', 'DESCEND', 'KeyQ', null],
  ['fire', 'CANNONS', 'Space', 'Mouse0'], ['missile', 'MISSILE', 'KeyF', 'Mouse2'], ['bomb', 'STRIKE POD', 'KeyR', null], ['boost', 'BOOST', 'Shift', null], ['brake', 'BRAKE', 'KeyX', 'Control'], ['evade', 'EVADE', 'KeyV', null], ['flare', 'DECOYS', 'KeyC', null], ['sound', 'SOUND', 'KeyM', null], ['pause', 'PAUSE', 'Escape', 'KeyP'],
];
const STORE = 'low-altitude.keys', NAMES = {
  Space: 'SPACE', Shift: 'SHIFT', Control: 'CTRL', Escape: 'ESC', Enter: 'ENTER', Tab: 'TAB', Backspace: 'BACKSPC', CapsLock: 'CAPS', Mouse0: 'L CLICK', Mouse1: 'M CLICK', Mouse2: 'R CLICK', Insert: 'INSERT', Delete: 'DELETE', Home: 'HOME', End: 'END', PageUp: 'PG UP', PageDown: 'PG DOWN',
  Semicolon: 'SEMICOL', BracketLeft: 'L BRKT', BracketRight: 'R BRKT', Backslash: 'BSLASH', IntlBackslash: 'INTL', Backquote: 'TICK', Equal: 'EQUALS', Quote: 'QUOTE', Comma: 'COMMA', Period: 'PERIOD', Slash: 'SLASH', Minus: 'MINUS',
  NumpadEnter: 'NUM ENT', NumpadAdd: 'NUM +', NumpadSubtract: 'NUM -', NumpadMultiply: 'NUM ×', NumpadDivide: 'NUM /', NumpadDecimal: 'NUM .', NumLock: 'NUMLOCK', ScrollLock: 'SCROLL', Pause: 'BREAK', ContextMenu: 'MENU',
};
export const canon = code => code === 'ShiftLeft' || code === 'ShiftRight' ? 'Shift' : code === 'ControlLeft' || code === 'ControlRight' ? 'Control' : code;
/** Alt/Meta and F-keys belong to the browser, mouse side buttons navigate away */
export const bindable = code => !!code && code !== 'Escape' && !/^(Alt|Meta|OS|F\d|Unidentified|Browser|Audio|Media|Launch)/.test(code) && !/^Mouse[3-9]/.test(code);

export function createKeys() {
  const fresh = () => Object.fromEntries(ACTIONS.map(([id, , a, b]) => [id, [a, b]]));
  let map = fresh(), index = new Map(), layout = null;
  const reindex = () => { index = new Map(); for (const [id] of ACTIONS) for (const c of map[id]) if (c) index.set(c, id); };
  const save = () => { reindex(); try { localStorage.setItem(STORE, JSON.stringify(map)); } catch { /* private mode: bindings last for this visit */ } };
  try {
    const s = JSON.parse(localStorage.getItem(STORE)); const used = new Set(['Escape']), m = {};
    if (s) { for (const [id] of ACTIONS) m[id] = [0, 1].map(i => { if (id === 'pause' && i === 0) return 'Escape'; const c = s[id] && s[id][i]; if (typeof c !== 'string' || !bindable(c) || used.has(c)) return null; used.add(c); return c; }); map = m; }
  } catch { map = fresh(); }
  reindex(); try { navigator.keyboard.getLayoutMap().then(m => { layout = m; }, () => {}); } catch { /* not supported */ }
  return {
    get: (id, i) => map[id][i], action: code => index.get(code), list: id => map[id], locked: (id, i) => id === 'pause' && i === 0,
    /** binds code; a key already in use trades places with the old one. returns the other action's label when that happened */
    set(id, i, code) {
      const old = map[id][i]; if (old === code) return null; let other = null;
      for (const [o, label] of ACTIONS) for (let j = 0; j < 2; j++) if (map[o][j] === code) { map[o][j] = old; if (o !== id) other = { label, empty: !map[o][0] && !map[o][1] }; }
      map[id][i] = code; save(); return other;
    },
    reset() { map = fresh(); save(); },
    name(code) {
      if (!code) return ''; if (/^(Key|Digit)/.test(code)) { const c = layout && layout.get(code); return c && /^[a-z0-9]$/i.test(c) ? c.toUpperCase() : code.replace(/^Key|^Digit/, ''); }
      return NAMES[code] || (/^Numpad\d$/.test(code) ? 'NUM ' + code.slice(6) : code.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 7));
    },
  };
}
