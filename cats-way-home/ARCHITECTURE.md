# A CAT'S WAY HOME - architecture
Self-playing isometric three.js exploration game, shipped as ONE html file (esbuild bundles `src/main.js`). A lost domestic cat crosses Gilded Age Manhattan (late 1890s) from the docks to the servants' entrance of a Fifth Avenue mansion. Exploration, curiosity and agility; NO combat, nobody is ever hurt.

## Art direction
Dark, gritty, LOVINGLY LIT, handcrafted miniature diorama of 1890s New York. Light is the star: warm gaslight pools (amber, orange) on brick, stone and cobbles against cold, desaturated blue-grey shadow; a few cold accents (moonlight in an alley, the Hudson). The city is enormous from the cat's point of view.
Everything reads at a glance: big clear shapes first, slightly exaggerated chunky silhouettes, strong value contrast between planes (lighter tops, darker sides), worn edges. The scene renders at about 500 lines for 12.4 units (`VIEW_H`): **1 pixel is about .025 units**, so details under .04 vanish and details of .06-.2 are what the eye sees.
Albedo: mid value (.15-.5), LOW saturation. Warmth comes from the LIGHTS, not from orange paint, and the image must not turn sepia. NEVER glossy plastic, bright saturated colour, a clean modern look, stained glass. No haze or fog planes, no big additive glows, no bloom.
**Period:** no cars, electric street signs, traffic lights, plastic, jeans, baseball caps, wheelie bins, asphalt. Yes: gas lamps, oil lanterns, cobbles, bowler and top hats, flat caps, shawls, bustles and long skirts, aprons, enamel and painted wood signs, cast iron, rope, coal, horses.

## Scale and conventions
- The cat is about 1 long and .92 tall (.5 crouched, radius .28); a person 2.7 (child 1.8); a horse about 2.6 at the head, back 1.9; a building storey `STOREY` 3.3. The cat is a bit bigger than life so it reads.
- three r188, ES modules. Import `THREE` ONLY from `./shared.js`. No other libraries, network or external assets (textures = canvas / DataTexture generated in code).
- y up. Ground (pavement, yards) y = 0, carriageways y = -.12, kitchen floor .12, water pits -.7. Orthographic camera at (+x,+y,+z) looking toward (-x,-z), yaw 45, elevation 40. VISIBLE faces: top, +x and +z. Facades on the N (-z) and W (-x) side of open ground face +z / +x and are the ones the player sees; the street facades of buildings on the S and E side are never seen (their backs, roofs and chimneys are). Screen up = (-x,-z), screen right = (+x,-z). About 24.5 x 21.5 units of ground are on screen, centred on the cat.
- **Half of all levels are mirrored** (`level.axis === 'W'`: x and z swapped, progress toward -x instead of -z). Code must treat both axes alike.
- `face`/`rot`: forward = (sin a, cos a) in (x,z) = `rotation.y = a` for a model whose FRONT IS +Z. A character's LEFT is +X, its RIGHT is -X.
- Lights: NOBODY creates THREE lights. Light comes from render.js (`rig`), driven by lamp objects `{x,y,z,color,intensity,range,flicker,seed,shadow,kind,level}`. Emissive parts (flames, mantles, lit panes) are meshes whose brightness MUST follow `lamp.level` (0..1.2, rewritten every frame; 0 while a gas lamp still waits for the lamplighter). Vehicles and people with lanterns publish their own moving lamp objects through `lamps` (below). `rig.flash(...)` is called only by fx.js.
- Materials: MeshStandardMaterial (roughness .75-1, metalness 0-.35) or Lambert when lit; MeshBasicMaterial only for small emissive parts (HDR colours up to about 3 via color.multiplyScalar). No tone mapping in materials: post does exposure, ACES and dither.
- `patchMaterial(mat,{cutaway,rim,flash})` (shared.js). cutaway discards what stands between camera and cat: buildings, ships, walls, fences, trees, railway `cutaway:true` (radius 3.3); props `cutaway:1.1`; people, animals and vehicles `cutaway:.95` plus `rim`. The part lower than .3 above the cat's feet always stays. Cut surfaces show near-black insides, so close your meshes.
- `addOutline(mesh, width, color, cutaway)` gives a SKINNED character a thin dark outline (about .022-.03).
- castShadow + receiveShadow on all solid geometry (the moon and 4 lamps cast real shadows). Ground and flat decals only receive.
- **Performance:** everything is drawn several times per frame (shadow passes): merge static geometry (GeoBuilder: vertex colours, world-planar uv) into chunks of about one screen so frustum culling works. Main pass at most about 200 draw calls in total. No per-frame allocations in hot loops. Characters: one SkinnedMesh each (rigid weights, merged parts) with geometry shared per type; hide those farther than about 22 from the cat. `dispose()` everything made per level; cache materials and textures across levels. Building a level: under 250 ms for all modules together (your share: about 40 ms).
- Determinism: `new RNG(seed)` from shared.js with the seeds in the level data, never Math.random, for anything static.
- **Zero console errors or warnings.** Geometry must match the collision boxes: never poke more than .08 out of them where the cat can walk, and tops the cat can stand on must be flat and exactly at the box height.

## Files (`src/`)
The simulation never touches three.js or the DOM, so it also runs headless in node.

| File | Role |
| --- | --- |
| main.js | entry point: input, loop, menu wiring, `window.__game` |
| sim.js, autopilot.js, nav.js, levelgen.js, data.js | rules, AI player, collision and layered navigation, city generator, tables. VIEWS NEVER WRITE TO THEM |
| shared.js, render.js | materials, GeoBuilder, camera / pipeline, post-process, light rig |
| ground.js | cobbles, pavements, piers, water, puddles, gutters, gardens, ground decals, kitchen floor |
| city.js | buildings, ships, elevated railway, laundry, lit windows, the home and its kitchen shell |
| props.js | every static prop and barrier in `level.props` |
| gear.js | lamp fixtures, gates and doors, curios, treats, beds, toppling and falling things, loose objects |
| cat.js | the player's cat and the territorial cats |
| animals.js | dogs, rats, pigeons |
| traffic.js | horses, moving vehicles, the dray that blocks an exit |
| people.js | everybody on two legs |
| fx.js | flames, embers, smoke (chimneys: `level.emitters`, set by main.js from the city module), dust, splashes, leaves, light-beam motes |
| audio.js | synthesized sound |
| hud.js, menu.js, keys.js | HUD and cards, pause menu, key bindings |

## View module contracts
- **Static** (ground, city, props, gear): `createX()` returns `{ build(level) }`; `build` returns `{ group, update(dt, t, sim), dispose() }`. main adds `group` to the scene. `update` runs every frame.
- **Actors**: `createCats(scene)`, `createAnimals(scene)`, `createTraffic(scene)`, `createPeople(scene)` return `{ update(dt, t, sim), clear(), lamps? }`. They read the sim's arrays each frame, pool their meshes, and must cope with a new level (entities appear and vanish; key by object identity, not index). `clear()` is called on every level change. `traffic.lamps` and `people.lamps` are arrays (rewritten in place each frame, with a STABLE object per lantern) of moving lamps `{x,y,z,color,intensity,range,flicker,seed,shadow,kind:'lantern',on:1,level}`; `level` is written by the rig and read back for the flame's brightness.
- `createCats` also returns `out` for fx and audio: `{ chest, head, paws:[4 x Vector3], step }`; `paws` in world space, order front-left, front-right, hind-left, hind-right; `step` = array of indexes of the paws that touched down this frame (rewritten each frame).
- `createFx(scene, rig)` returns `{ onEvent(ev, sim), update(dt,t,sim,ctx), setLevel(level), clear() }`, `ctx = { cat: cats.out, focus: Vector3, lamps }`.
- `createAudio()` returns `{ enabled, enable(), toggle() -> bool, setPaused(bool), onEvent(ev, sim), update(dt,t,sim,ctx) }`.

## Level data (`generateLevel(index 0..5, seed)`; levelgen.js is the truth)
`level.def = LEVELS[index]` (data.js): `name, theme ('docks'|'industrial'|'tenement'|'market'|'townhouse'|'mansion'), brick, brick2, stone, wood, metal, ground, paving, trim, accent, accent2 (base albedos), lamp, cold (light colours), wet, wear (0..1), storeys`.
- `bands[]` strips of open city crossed one after another: `{id, kind:'pier'|'street'|'yard'|'court'|'market'|'garden'|'crossing'|'estate'|'stable', street (bool), x0,x1,z0,z1, ground:'paving'|'planks'|'garden'|'dirt'|'cobble', roads:[{x0,x1,z0,z1,y:-.12}], seed}`. `outer[]` = the streets continuing beyond the walkable part, left and right (traffic and people come from there). `exitRoad` = the way on beyond the exit, seen but not walked. `rows[]` = the building rows between bands. `walk[]` = every walkable rectangle. `floors[]` = lowered rectangles: roads y -.12 and pits y -.7 (`kind:'pit'`: open water channel under a plank).
- `passages[]` through the rows: `{id, kind:'wagon'|'fence'|'gap'|'wall'|'plank'|'ledge'|'cat'|'open'|'gate'|'cart', row, rect, x,z,w, alt, exit, works (scaffold / street works), seed}`. `pockets[]` `{kind:'backyard'|'nook', rect, south, seed}`.
- `lots[]` everything that isn't walkable; together they fill the map: `{id, kind:'warehouse'|'factory'|'tenement'|'shop'|'brownstone'|'mansion'|'ship'|'water', x0,x1,z0,z1, seed, row, behind, low (water), nx, nz, hs[i + j*nx] (storeys in bay i along x, j along z), hm[] (height limit there)}`. `level.maxH(x,z)` = tallest height that hides no walkable ground: NOTHING may be taller, except thin things (masts, wires, chimney pots, tree twigs). `hs` 0 = a low yard wall, sheds and lean-tos (solid; must LOOK impassable), at most about 1 high.
- `props[]` `{id, kind (PROPS key), x,y,z, rot (multiples of PI/2, local +z front), w,d,h, variant (integer), seed, band, passage, pocket, bb, boxes (WORLD boxes x0,x1,y0,y1,z0,z1), gone, unstable, toppled, lamp (id), hole {x,w,h} (cat hole in a fence/wall, local x), spiked, hedge, estate, shut, open (0..1, gates), aim (crane), leaves (dray)}`. `PROPS` in data.js gives the exact collision boxes: `[x,z,w,d,y0,y1,flags]` local; geometry must match them.
- `decor[]` never collides. Ground: `puddle, crack, litter, straw, grate, stain, leaves, moss` `{x,z,rot,s (radius),seed,band}`. `laundry {x,z,x2,z2,y}` (line between two points). Walls: `shopwindow, walllamp` `{x,z (on the facade plane), nx,nz (outward normal +x or +z), y (centre), w, seed, lot, lamp}`.
- `lamps[]` `{id, kind:'gas'|'wall'|'moon'|'fire'|'lantern'|'window'|'gate'|'stove', cold, color, x,y,z, intensity, range, flicker, seed, shadow, on (0..1), prop (id) or undefined, wall [nx,nz], level}`. gas = street lamp on a `lamppost` prop; wall = bracket lamp at a walllamp decor; window = light falling out of a shopwindow; moon = cold light from above with no fixture; fire = brazier; lantern = hung on a stall, pushcart or inside; gate = on gate piers.
- `hazards[]`: `gutter {x0..z1, fx,fz (flow), y, pit}` rushing water; `slick {x,z,r}` slippery wet patch; `drop {variant:'bale'|'pot', x,z,r, top, phase:'idle'|'warn'|'fall'|'down'|'rise', t, prop (crane id), y, shards}` = a load on a crane rope or a flowerpot from a sill; `topple {prop, x,z, fx,fz, phase:'idle'|'warn'|'fall'|'done', t, lx,lz}` = the top crate of an unstable pile falls to (lx,lz).
- `treats[]` `{id, kind:'fish'|'scrap'|'sausage'|'milk'|'cheese'|'bowl', x,y,z, taken}`; `curios[]` `{id, prop, kind (CURIOS), px,pz, x,z, found}`; `rests[]` `{x,y,z, prop (bed), used}`; `warm[]`; `loose[]`; `friend`; `gates[]`; `exit {kind:'gap'|'wall'|'gate'|'cart'|'home', x,z, open, found, dray}`; `home` (district 6) `{rect (kitchen, y .12), door {x,z,w,open 0..1}, bowl, bed, cook}`.

## Simulation state (READ ONLY for views)
`sim.level, district 0..5, phase:'play'|'advance'|'lost'|'home', phaseT, mode:'attract'|'player', cat, people[], dogs[], cats[], rats[], pigeons[], vehicles[], loose[], dray, signal, homeState:'closed'|'seen'|'open'|'eating'|'asleep'`.

**sim.cat** `{x,y,z, gy (ground below), vx,vz, speed, face, state, st (time in state), dur, act, jump, jt, part, pu, crouch 0..1, low, stalk, balance, energy,maxEnergy, composure,maxComposure (6 up), abil {stamina,leap,nerve,scent} 0..5, mood:'calm'|'alert'|'scared'|'proud'|'nervous'|'content', look {x,y,z}|null, surf:'cobble'|'wood'|'stone'|'soft'|'dirt'|'water', hop, wet 0..1, nibble, on, hidden, hard, slip, scareT}`. Speeds: walk 1.7, trot 3.3, run 5.7. `low` = a roof forces it down; `crouch` = how far down it is; `stalk` = sneaking; `balance` = on a narrow surface. States:
- `move` (stand, walk, trot, run by `speed`), `crouch` = compressing before a jump (`st/dur`, .1-.2 s; look at `jump.x,y,z`)
- `air`: `jump {kind:'up'|'across'|'down'|'hop', x0,y0,z0, x,y,z, T, dx,dz}` (from `x0..` to `x,y,z`), `jt` 0..1 along the arc; `cat.x,y,z` already follow it
- `climb`: `part` 0 = leap to the wall, 1 = clawing straight up it (body vertical, belly to the wall in direction dx,dz), 2 = pulling over the edge; `pu` 0..1 within the pull-over
- `land` (`hard` = heavy), `dash` (quick low evasive dart), `startle` (arched, fur up; `hop` = height off the ground), `hiss` (arched sideways, ears flat, with a forepaw swipe), `sniff`, `eat`, `sleep` (curled up), `act` (`act` = `look, sit, groom, stretch, watch, cower`), `rest`

**sim.cats[]** `{x,y,z, face, state:'rest'|'warn'|'leave', act:'groom'|'sit'|'loaf'|'look', t, v, gait, coat 0-4, seed}`; `warn` = arched, hissing.
**sim.dogs[]** `{x,y,z, face, kind:'stray'|'watchdog', coat 0-3, state:'idle'|'sniff'|'sleep'|'walk'|'alert'|'chase'|'baffled'|'sated'|'flee', t, v, gait, seed}` (`gait` = distance walked; `baffled` = looks for the cat, whines; `sated` = lying content).
**sim.rats[]** `{x,z, face, state:'nose'|'run'|'flee'|'hole', out}`; **sim.pigeons[]** `{x,y,z, face, state:'peck'|'fly'|'away'|'return'}`.
**sim.people[]** `{role, x,y,z, face, state:'walk'|'act' (friend: 'wait','greet','watch','toGate','open','hold'; cook: 'cook','todoor','welcome'), act, t, v, gait, carry|null, load|null, lantern, notice, seed}`. Roles: `sailor docker worker foreman teamster fishwife woman child oldman lady gent police nurse maid footman fishmonger grocer baker butcher sweeper vendor newsboy gardener groom coachman lamplighter cook`. Acts: `lift drop roll shovel smoke look point hang play sell pack sweep rake lamp signal call pass wait kneel open cook`. `carry` crate|sack|barrel|hay is in the arms or on the shoulder; `load` `hoop` (rolls beside a child) and `pram` (pushed by a nurse) while walking; `load` `barrel` with act `roll` or while walking = rolled along the ground in front.
**sim.vehicles[]** `{id, kind:'hansom'|'brougham'|'cart'|'wagon'|'dray'|'horsecar', x,z,y (-.12), rot, dist (distance rolled: wheels and hooves), v, len, horse, w, variant 0-3, seed, brake 0..1}`. (x,z) is the middle of the whole length `len` (nose to tail board, `VEHICLES` in data.js); the horse fills the front `horse` units. **sim.dray** null or `{p (the dray prop), state:'wait'|'mount'|'go'|'gone', t, off (distance driven away), v}`. **sim.signal** `{t, hold}`: the policeman halts the traffic while `hold`.
**sim.loose[]** `{kind:'papers'|'can'|'leaves'|'bottle'|'basket'|'apple'|'cabbage'|'ball', x,y,z, rot, roll, spin}` small things the cat knocks about.

**Events** (`{type,x,y,z,...}`, delivered to `onEvent`): `newRun level{district} scare{amount,kind} crouch jump{kind,surf} climb scratch land{hard,surf,drop,kind} dash hiss{who:'cat'|'rival'} act{act} splash slip bump{prop} treat{kind,value,id} sniff discover{kind:'curio'|'route'|'courtyard'|'friend'} line{text} purr sleep eat crossed ability{kind,level} exitFound exitOpen{kind} advance{next} lost home homeDoor meow driver drayGo lampLit thud work{act} greet bowl gateOpen bark{kind:'alert'|'chase'|'run'|'baffled'} yelp escape caught swipe rivalYields squeak flutter whistle{hold} whoa creak{kind:'topple'|'bale'|'pot'} crash{kind:'crate'|'bale'|'pot'} rustle{kind} watchdog`.

## Test tools
- `node test/shot.mjs <entry.js> <outPrefix> --w 1600 --h 900 --at 1.0,2.5 [--eval "js"]` bundles an entry, runs it in headless Chrome on the GPU, writes `<outPrefix>_<t>.png` and prints console errors. Put pictures in `shots/` (ignored by git).
- `test/stage.js` runs the REAL simulation with plain grey blocks for everything and lets a module replace its part: see its header. The `t_*.js` entries, one per visual module, use it.
- `node test/gen.mjs [count]`, `node test/gen.mjs map <district> <seed>`: generator statistics, ASCII map. `node test/soak.mjs [runs] [seconds] [district]`: plays headless and checks the rules. `node test/firsts.mjs [seeds]`: when each mechanic first shows.
