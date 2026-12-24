// Which kinds and looks the seven battlefields use, and what the files are called. The maps rely on the same names.
import { CATALOG } from '@game/catalog'; import '@game/levels/index'; import { model } from '@game/rig'; import { refined } from '@game/refined';
export const FOLDER = { AIR: 'aircraft', GROUND: 'vehicles', NAVAL: 'ships', MIL: 'military', TURRETS: 'turrets', IND: 'industry', CITY: 'city', TERM: 'terminus', NATURE: 'nature' };
const N = { truck: 3, train: 4, cargo: 2, power: 2, substation: 3, fueltank: 3, hangar: 3, barricade: 3, crates: 4, drums: 4, antenna: 3, floodmast: 3, containers: 4, containers2: 4, container: 4, warehouse: 4, factory: 4, refinery: 4, silo: 3, coolingtower: 3, pipes: 3, pump: 3, treatment: 4, towerA: 3, towerB: 3, towerC: 3, towerR: 3, office: 3, blockA: 3, blockB: 3, ruin: 4, rooftop: 3, car: 4, carwreck: 4, kiosk: 2, vent: 3, tree: 3, spire1: 2, spire2: 2, boulder: 3, rocks: 3, deadtree: 3, cactus: 3, scrub: 3, pipeline: 2 }, SOME = { sluice: [0, 2] };
export const variantsOf = kind => SOME[kind] || Array.from({ length: N[kind] || 1 }, (_, i) => i);
const ALL = ['port', 'desert', 'snow', 'flood', 'sea', 'terminus'], WET = ['desert', 'flood'];
/** natural rock takes its colour from the battlefield: which looks stand where */
const ROCK = { bunkerdoor: [['desert', 'snow', 'city', 'terminus']], spire1: [['desert', 'sea'], ['desert']], spire2: [['desert', 'sea', 'terminus'], ['desert']], arch: [['desert', 'sea']], boulder: [ALL, WET, WET], rocks: [ALL, WET, WET] };
export const rockThemes = (kind, v) => ROCK[kind]?.[v] || null;
export const hasRock = (kind, v) => model(kind, v).parts.some(p => { for (let i = 3; i < p.mat.length; i += 4) if (Math.floor(p.mat[i] / 32 + .01) === 6) return true; return false; });
/** does this look have two real versions of its geometry? Many only got better corner shading, on the same mesh */
export const twoMeshes = (kind, v) => { const r = refined(model(kind, v).key); return !!r && Object.values(r).some(p => p.pos); };
/** name of a look without the part for wreck and level of detail; null if there is no such file */
export function lookName(kind, v = 0, theme = null) { const vs = variantsOf(kind), T = rockThemes(kind, v); if (!CATALOG[kind] || !vs.includes(v) || T && !T.includes(theme)) return null; return `${FOLDER[CATALOG[kind].group]}/${kind}${vs.length > 1 ? '_' + (v + 1) : ''}${T ? '_' + theme : ''}`; }
/** what is left standing after it was shot down; drones and everything indestructible leave nothing */
export const leavesWreck = c => c.hp > 0 && !c.friendly && c.kind !== 'drone';
