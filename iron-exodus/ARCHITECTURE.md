# IRON EXODUS - architecture
Self-playing isometric three.js mech combat game, shipped as ONE html file (esbuild bundles `src/main.js`). A lone pilot in a heavily armoured combat walker (autocannon on its left shoulder, powered blade on its right arm, twin searchlights) fights from the industrial docks through six districts of a devastated futuristic city to an evacuation dropship.

## Art direction
Dark, gritty, LOVINGLY LIT miniature diorama. Light is the star: warm firelight pools and warm searchlight beams against cold, desaturated blue-grey concrete, asphalt and industrial metal; a few cold accents. Everything is grounded, industrial, heavy, weathered, battle-damaged. NEVER glossy plastic, saturated or bright colours, pristine sci-fi, neon cyberpunk. No haze or fog planes, no big additive glow washes, no bloom.
Everything must read at a glance: chunky, slightly exaggerated silhouettes, strong value contrast between planes (lighter tops, darker sides), worn edges, clear big shapes first and detail second. The scene renders at about 500 lines for 13.8 units: **1 pixel is about .027 units**, so details under .04 vanish and details of .06-.15 are what the eye sees.
Albedo: mid value (.15-.5), LOW saturation. Warmth comes from the LIGHTS. Faded paint only as accents.

## Scale and conventions
- 1 unit is about 3.6 real metres: the city is a miniature. Player mech 1.6 tall, walker about 1.5, drone .5 wide, building storey 1.0, car 1.0 x 2.0 x .75, a person would be .5 (there are none).
- three r188, ES modules. Import `THREE` ONLY from `./shared.js`. No other libraries, network or external assets (textures = canvas / DataTexture generated in code).
- y up, the world is flat: ground at y = 0. Orthographic camera at (+x,+y,+z) looking toward (-x,-z), yaw 45, elevation 40. VISIBLE faces: top, +x and +z. Facades on the N (-z) and W (-x) side of a street face +z / +x: these are the ones the player sees. Buildings on the S and E side are seen from behind and above; their street facades are never visible. Screen up = (-x,-z). About 24.5 x 21.5 units of ground are on screen.
- `face` angle: forward = (sin face, cos face) in (x,z) = `rotation.y = face` for a model whose FRONT IS +Z. A character's LEFT is +X, its RIGHT is -X.
- Lights: NOBODY creates THREE lights. All light comes from render.js (`rig`), driven by `level.lamps`; fixtures, bulbs and flames are emissive meshes whose brightness must follow `lamp.level` (0..1.2, updated each frame). `rig.flash(x,y,z,color,intensity,dur)` gives short flashes (muzzle, explosions, sparks): only fx.js calls it.
- Materials: MeshStandardMaterial (roughness .7-1, metalness 0-.4) or Lambert for lit; MeshBasicMaterial only for small emissive parts (HDR colours up to about 3 via color.multiplyScalar). No tone mapping in the renderer: post does exposure, ACES and dither.
- `patchMaterial(mat,{cutaway,rim,flash})` from shared.js: buildings use `cutaway:true`, street props `cutaway:1.25`, characters `rim` + `flash`.
- `addOutline(mesh, width)` gives a skinned character a thin dark outline so it stands out from busy ground; when you swap the mesh's geometry, swap the outline's too.
- castShadow + receiveShadow on all solid geometry (moon, searchlight, fill and 3 lamps all cast real shadows). Ground receives only. Flat decals receive only.
- Performance: every mesh is drawn several times (shadow passes), so merge static geometry by area (GeoBuilder: vertex colours, world-planar uv) to allow frustum culling. Whole main pass at most about 200 draw calls. No per-frame allocations in hot loops. dispose() everything created per level; cache materials and textures across levels. Building a level must take less than 250 ms in total for all modules together (after the first time).
- Determinism: use `new RNG(seed)` from shared.js with the seeds in the level data, not Math.random, for anything static.
- Zero console errors or warnings.

## Files (`src/`)
The simulation never touches three.js or the DOM, so it also runs headless in node (`npm run soak`).

| File | Role |
| --- | --- |
| main.js | entry point: input, game loop, pause menu wiring, `window.__game` |
| sim.js | game rules: player, enemies, combat, pickups, doors, hazards, districts |
| autopilot.js | the AI player; produces the same input a human does, never writes to the sim |
| nav.js | collision, line of sight, pathfinding |
| levelgen.js | seeded district generator |
| data.js | RNG, maths helpers, `LEVELS` (district themes), `PROPS` (sizes) |
| shared.js | three.js helpers: `patchMaterial`, `GeoBuilder`, camera constants |
| render.js | pipeline, post-process, light rig |
| ground.js | streets, pavement, road paint, puddles, bridges, water, ground decals, hazard plates, landing pad |
| city.js | buildings, freighter, wall decor, elevated highway scenery |
| props.js | vehicles, cargo, wrecks, cover |
| gear.js | lamp fixtures and interactive / animated objects: gates, barricades, supply containers, station, turrets, transformers, pipes |
| mech.js | the player's mech |
| machines.js | hostile machines, bosses, the evacuation dropship |
| fx.js | particles, flames, debris, projectiles, telegraphs, pickups |
| hud.js | pixel font, HUD, cards |
| menu.js / keys.js | pause menu / key bindings and their storage |
| audio.js | synthesized sound |

## View module contracts
Static modules (ground, city, props, gear): `export function createX()` returns `{ build(level) }`; `build` returns `{ group, update(dt, t, sim), dispose() }`. main adds `group` to the scene. `update` runs every frame.
- `createMech(scene)` returns `{ update(dt,t,sim), out }`. `out` is rewritten each frame (world space THREE.Vector3): `lampL, lampR` (lens centres), `muzzle`, `bladeBase, bladeTip`, `chest`, `vent` (back exhaust), and numbers `tilt` (extra searchlight pitch from the gait, about +-.03), `roll` (+-.1). `sim.player.hidden` (aboard the dropship) = invisible.
- `createMachines(scene)` returns `{ update(dt,t,sim) }`.
- `createFx(scene, rig)` returns `{ onEvent(ev, sim), update(dt,t,sim,ctx), setLevel(level), clear() }`; `ctx = { mech: mech.out, focus: Vector3 }`.
- `createAudio()` returns `{ enabled, enable(), toggle() -> bool, setPaused(bool), onEvent(ev, sim), update(dt,t,sim) }`.

## Level data (`generateLevel(index 0..5, seed)`; levelgen.js is the truth)
`level.def = LEVELS[index]`: `name, theme ('docks'|'industrial'|'residential'|'commercial'|'cbd'|'military'), concrete, brick, metal, asphalt, paving, accent, accent2 (base albedos), lamp, cold (light colours), damage 0..1, wet 0..1`.
- `areas[]` city blocks (open, walkable rectangles about 13 x 12): `{id, kind:'start'|'block'|'exit'|'boss'|'evac'|'key', x0,x1,z0,z1,cx,cz, ground:'asphalt'|'concrete'|'paving', seed, holes:{N,S,W,E:[[a,b]]}}` (holes = where streets open).
- `streets[]` `{id, kind:'street'|'alley'|'bridge', x0,x1,z0,z1, w, axis:'x'|'z' (running direction), seed}`: short links between areas. Bridges cross a canal lot. `exitway` (same shape, or null) is the street behind the final gate and `exitRoad` the same street extended 7 units further, visible beyond the gate but never walked.
- `roads[]` `{area, axis, x0,x1,z0,z1}`: carriageway rectangles inside areas (asphalt with lane paint and kerbs; overlapping rectangles form crossings). Outside them an area is `ground`.
- `lots[]` everything between streets, together they fill the rest of the map: `{id, kind, x0,x1,z0,z1, seed, nx, nz, hs[], hm[], annex (area id when the lot is a ruin biting into an area's corner), side}`. Kinds: `warehouse, stack` (container stacks), `factory, tanks, apartment, shop, office, tower, bunker, hangar, rubble` (low debris), `water` (harbour), `canal` (concrete channel, water at about y -1), `freighter` (`side` 'N' | 'W': its long hull lies along that side of an area). `hs[i + j*nx]` = storeys in bay (i,j), i along x, j along z; 0 = ruined stub (solid, .6-.75 high; it must LOOK impassable); `hm` = the tallest allowed height there. `level.maxH(x,z)` = tallest height at a point that hides no walkable ground: NOTHING may be taller (except thin things: poles, rebar, masts, wires).
- `props[]` `{id, kind (PROPS key), x,z, rot (0, PI/2, PI, -PI/2; local +z = front), w,d,h, shape, variant, seed, area, bb, gone}`: solid, geometry must fill the footprint w x d (local) and about the height h, never stick out more than .1. `gone` turns true when drums explode etc.
- `decor[]` never collides. Ground: `puddle, crack, crater, cables, debris, scorch, oil, manhole, litter` `{x,z,rot,s (radius),seed,area}`. Facade (`wall:true`): `walllamp, litwindow, signage, poster, pipes, fireescape` `{x,z on the facade plane, y (centre, or base 0), nx,nz outward normal (+x or +z), rot, w, seed}`.
- `lamps[]` `{id, kind:'fire'|'flood'|'street'|'wall'|'post'|'gate'|'transformer'|'window'|'sign'|'station', cold, color, x,y,z (light position), intensity, range, flicker, prop (id of the prop carrying it) or null, decor (id) or null, level}`.
- `hazards[]` `plate` / `jet` `{id, x,z, x0,x1,z0,z1, phase:'off'|'warn'|'on', t}`; jet = burning gas from a ruptured pipe in the facade at (x,z), blowing along (nx,nz) for `len`. `turret` `{prop, x,z, aim (yaw), hp, dead, flash, phase}`.
- `doors[]` `{id, kind:'gate'|'barricade', axis ('x' = spans along x), x,z, w (full street width), h, open 0..1, locked, broken, exit, hp, maxHp, flash}`.
- `key` `{x,z,taken}` or null (security access module), `pad` `{x,z,r}` (evacuation landing pad, district 6 only), `bounds`, `zoneAt(x,z)`.

## Simulation state (read-only for views)
`sim.level, t, district 0..5, phase 'play'|'advance'|'dead'|'evac'|'escaped', phaseT, player, enemies[], projectiles[], pickups[], telegraphs[], target, boss, ship, salvage, destroyed, cleared, mode 'attract'|'player', hitstop`.

**player** `{x,z,vx,vz, face (legs yaw), aim (torso yaw), state,t,dur,p (0..1), combo 1..3, spd (actual), gait (distance walked; one step per .95), hp,maxHp, kits, hasKey, upg:{armor,weapon,light} 0..4, flash 0..1, recoil 0..1, pulse 0..1 (searchlight burst), burst (rounds left), dashCd, hidden}`. States: `move` (idle when spd < .2), `attack` (blade combo: anticipation p < .25, strike .25-.55, follow-through; 1 = slash from its right to left, 2 = back, 3 = big overhead/spin finisher), `dash` (thrusters, travels along vx,vz), `pulse`, `repair`, `use`, `hurt`, `dead`.

**enemy** `{id, kind, variant, x,z,vx,vz, face, aim, r, state,t,dur,p, hp,maxHp, spd, gait, flash, recoil, blocking, aware, seed}`; `kind`:
- `walker` (r .55, about 1.5 tall; variant 0 cannon, 1 heavy shield arm, 2 triple-barrel): `idle, chase, aimWind` (aims, a line telegraph shows), `shoot, hide, windup` (melee, .7 s, arm raised far back), `swing, recover, block` (shield / forearms in front), `stagger`
- `drone` (r .35; hovers at about .8): `idle, prowl, shootWind, shoot, dart` (p < .42 = wind-up, then a fast ram), `retreat, recoil` (sensors disrupted: tumbling, sparking), `stagger`
- `support` (r .72, about 1.3 tall, slow, carries two bits): `idle, chase, mortarWind, shoot, stagger`
- `bit` (r .3, small legged or hovering unit released by a support machine): same states as drone
- `boss` (r 1.2, about 3 tall; variant 0 = heavy assault mech, district 3; 1 = autonomous war machine, district 6): `idle, chase, slamWind, slam, chargeWind, charge, stunned, rocketWind, rocket, burstWind, burstshoot, beamWind, beam` (`beamA` yaw, `beamLen`, `sw` sweep direction), `deployWind, deploy, stagger, dying` (2 s)

Dead machines are removed at once; the view bursts through the `kill` event.
**projectile** `{id, kind:'round'|'shell'|'bolt'|'mortar'|'rocket', owner:'player'|'enemy'|'hazard', x,y,z,vx,vy,vz, sx,sz (origin), tx,tz (landing point of lobbed ones)}`. **pickup** `{id, kind:'salvage'|'cell'|'kit', x,y,z,t,pulled}`. **telegraph** `{id, kind:'circle', x,z,r, p 0..1}` or `{kind:'line', x,z,x2,z2,w,p}`. **ship** (null or) `{x,y,z,yaw, phase:'inbound'|'landed'|'liftoff', t, ramp 0..1}`; its ramp faces local +z.

**Events** in `sim.events`, every one `{type,x,y,z,...}`: `levelStart{index} step{surface:'asphalt'|'concrete'|'metal'|'water',left} estep{kind} dash swing{combo,face} pulse{r,face} disrupted repair{station} shot{owner,kind,dx,dz,last} hit{kind,dmg,heavy,blade,dx,dz,killed} blocked{blade} ricochet{mat:'metal'|'stone',kind,owner} explode{r,kind} playerHit{dmg,dx,dz} death kill{kind,variant,dx,dz,r,face,id} release key keySpawn supply{id} stationOn buy{what:'armor'|'weapon'|'light'} unlock doorOpen barricadeHit barricadeBreak{axis,w} salvage{amount,kind} kit plateWarn plateOn jetWarn jetOn turretWarn turretDie zap burn alert{kind} drone{dart} ram enemySwing{wind,kind} lock{kind} bossTell{what} slam{r} charge chargeHit beam bossDie{variant} reinforce{kind} advance shipInbound shipLand shipBoard shipLift escape`.

## Test tools
- `node test/shot.mjs <entry.js> <outPrefix> --w 1600 --h 900 --at 1.0,2.5 [--eval "js"]` bundles an entry (see `test/t_render.js`), runs it in headless Chrome on the GPU, writes `<outPrefix>_<t>.png` and prints console errors. The `t_*.js` files are such entries, one per visual module.
- `node test/gen.mjs <count> <district> <seed>` prints generator statistics and an ASCII map.
- `node test/soak.mjs <runs> <seconds>` plays the simulation headless: clear times, deaths, invariants, watchdog count.
