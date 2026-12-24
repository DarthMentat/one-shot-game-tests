// kind -> builder(kit, variant) returning optionally { anim(e, P, t) }
import aircraft from './aircraft.js'; import airboss from './airboss.js'; import vehicles from './vehicles.js'; import turrets from './turrets.js'; import naval from './naval.js'; import military from './military.js'; import industry from './industry.js'; import city from './city.js'; import terminus from './terminus.js'; import nature from './nature.js';
export const MODELS = { ...aircraft, ...airboss, ...vehicles, ...turrets, ...naval, ...military, ...industry, ...city, ...terminus, ...nature };
