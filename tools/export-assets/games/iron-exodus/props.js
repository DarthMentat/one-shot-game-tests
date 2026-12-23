// Everything that stands around in the streets: vehicles, freight, defences, street furniture; burning and blown-up versions.
import { createProps, PROP_STYLES } from '@game/props'; import { LEVELS, PROPS } from '@game/data'; import { RNG } from '@game/shared'; import { still } from '../_util.js';
const DIR = { car: 'vehicles', van: 'vehicles', truck: 'vehicles', bus: 'vehicles', tram: 'vehicles', forklift: 'vehicles', apc: 'vehicles', mechwreck: 'military', barrier: 'military', sandbags: 'military', hedgehog: 'military', checkpoint: 'military', radar: 'military', missiles: 'military', machine: 'industrial', container: 'freight', containers: 'freight', crates: 'freight', drums: 'freight', reel: 'freight' };
const NAMES = { car: 'saloon hover_car estate_car burnt_out overturned', van: 'delivery ambulance delivery_boarded burnt_out', truck: 'box canvas tanker', bus: 'city fortified burnt_out', tram: 'intact windows_broken burnt_out', forklift: 'crate load_dropped ammo_case', apc: 'wheeled tracked', mechwreck: 'fallen kneeling legless', machine: 'press lathe boiler_pump hopper', container: 'closed open torn covered', containers: 'stack stack_torn stack_with_drums', crates: 'wooden ammo_cases tarpaulin mixed', drums: 'loose palletised with_gas_bottles', reel: 'large stacked pair', barrier: 'concrete broken wired plastic', missiles: 'pod_launcher rocket_ramp', sign: 'directions evacuation halt', busstop: 'intact collapsed boarded_up', kiosk: 'news food round', pillar: 'square round lattice', planter: 'bench flowers pots', fountain: 'tiered ring ruined', statue: 'soldier broken wreath', hedgehog: 'plain warning_sign bent' };
/** the game sets only these on fire; the rest of the burning art exists but is never placed */
const BURNS = ['car', 'van', 'truck', 'bus', 'apc', 'machine'];
/** a seed that puts the prop straight and unmirrored (the game turns each by a few degrees); n picks one of several paints */
const seed = (n = 0, odd = null) => { for (let s = 11, k = 0; s < 9999; s++) { if (odd != null && s % 2 !== odd) continue; const r = new RNG(s); r.int(0, 6); r.int(0, 4); r.range(0, 1); r.range(0, 1); if (Math.abs(r.range(-1, 1)) < .012 && !r.chance(.5) && k++ === n) return s; } return 11; };
const prop = (name, kind, o, clips) => { const D = PROPS[kind], p = { id: 1, kind, x: 0, y: 0, z: 0, rot: 0, w: D.w, d: D.d, h: D.h, shape: D.shape, variant: 0, area: 0, gone: false, seed: seed(), ...o }; return still(name, () => createProps().build({ def: LEVELS[o.def || 0], props: [p], lamps: [] }), { warm: .1, density: Math.max(D.w, D.d) > 3 ? 400 : 540, clips }); };
const path = (kind, i, burn) => (burn && !BURNS.includes(kind) ? 'props/burning_unused/' : 'props/' + (DIR[kind] || 'street') + '/') + kind + '_' + (NAMES[kind]?.split(' ')[i] || i + 1) + (burn ? '_burning' : ''), jitter = s => { const r = new RNG(s); r.int(0, 6); r.int(0, 4); r.range(0, 1); r.range(0, 1); return [r.range(-1, 1), r.chance(.5)]; };
/** for the maps: which model a prop of a level is, how far it is turned (without the turn already in the model) and whether it is mirrored; null = the prop belongs to another module */
export function propOf(p) {
  const S = PROP_STYLES[p.kind]; if (!S) return null; const lit = p.kind === 'sign' && p.variant === 1, burn = p.variant === 1 && !lit, i = lit ? p.seed % 2 : p.style ?? (burn ? S[1][p.seed % S[1].length] : p.seed % S[0]), had = jitter(lit ? seed(0, i) : seed(burn ? i + 2 : i))[0] * S[2], [j, flip] = jitter(p.seed || 1), mirror = !!S[3] && flip;
  return { model: lit ? 'props/street/sign_lit_' + (i + 1) : path(p.kind, i, burn), turn: (p.rot || 0) + j * S[2] + (mirror ? had : -had), mirror };
}
export function props() {
  const out = []; for (const kind in PROP_STYLES) {
    const [n, burn] = PROP_STYLES[kind], dir = 'props/' + (DIR[kind] || 'street') + '/', nm = i => kind + '_' + (NAMES[kind]?.split(' ')[i] || i + 1), turn = kind === 'radar';
    for (let i = 0; i < n; i++) out.push(prop(dir + nm(i), kind, { style: i, seed: seed(i), def: i % 6 }, turn ? [{ name: 'rotate', dur: i === 2 ? 1.25 * 3 : Math.PI * 4, loop: true, blend: i === 2 ? .3 : 0 }] : undefined));
    if (kind !== 'sign') for (const i of burn) out.push(prop((BURNS.includes(kind) ? dir : 'props/burning_unused/') + nm(i) + '_burning', kind, { style: i, variant: 1, seed: seed(i + 2), def: i % 6 }));
    if (kind === 'sign') for (const i of [0, 1]) out.push(prop(dir + 'sign_lit_' + (i + 1), kind, { variant: 1, seed: seed(0, i) }));
    if (kind === 'drums') out.push(prop(dir + 'drums_blown_up', kind, { gone: true }));
  }
  return out;
}
