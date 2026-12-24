# LOW ALTITUDE: STRIKE FORCE, how it is built

One HTML file, three.js, nothing loaded at run time. The simulation (`sim*.js`, `world.js`, `nav.js`, `ai*.js`, `levels/*.js`, `data.js`, `catalog.js`, `kit.js`, `rig.js`, `models/*.js`) is pure JavaScript without three.js or DOM, so it also runs headless in node. The view (`render.js`, `models.js`, `terrain.js`, `fx.js`, `hud.js`, `audio.js`, `main.js`) only reads the simulation and consumes its events.

## Look
Gritty, warm, lovingly lit miniature military diorama. Orthographic camera from +x+y+z (yaw 45, elevation 40 deg) that never turns. The scene is rendered at full resolution with smoothed edges, then tilt-shift only at the top and bottom edge, vignette, grain. The optional pixel filter renders at half resolution with nearest filtering and adds a subtle ordered dither. No bloom, no haze, no gloss, no saturated colours. 1 unit = 5 m. One low-res pixel is about 0.04 units: details below .05 vanish, details of .08 - .2 read well. Screen height shows about 21.5 units.
Because the camera looks down from one side, only TOPS, +x sides and +z sides are ever visible for things that do not turn; vehicles and aircraft are seen from all round, but always from above. Put the design where it is seen: roofs, decks, upper surfaces, silhouettes.
Two factions. The player's side: pale ceramic grey, slate blue, orange marks, blue-white engines (`hero*`). The enemy: warm gunmetal / olive drab, oxide-red marks, amber-red sensors, orange engines (`foe*`), chunky wedge-shaped armour with chamfers, exposed dark machinery, red identification bands. All enemy machines must look as if one industry built them.

## Files
| file | what |
|---|---|
| `data.js` | maths, RNG, noise, the 7 battlefields (time of day, light), player numbers, upgrades, lamp kinds |
| `catalog.js` | every kind of object: size, collision boxes (`hulls`), hp, `lamps`, breakable `comps`. THE contract between simulation and models |
| `kit.js` | `ModelKit`, the modelling tool. READ ITS COMMENTS |
| `rig.js` | compiles models, poses them, world matrices, `mountOf(e, name, t)` |
| `models/*.js` | the base models, one builder per kind |
| `models.js` | draws models with instancing (damage, wreck, flash, power, engine glow all in one shader) |
| `refined.js`, `gen/models.bin` | Sculta-refined geometry that replaces the surface of base parts |
| `render.js` | renderer, sun, lamps, moving lights, searchlights, water reflection, post; `pixel` switches the pixel filter (shared uniforms `uPixel`, `uChunk`) |
| `shared.js` | three.js helpers, shared uniforms, `patchLit` for any other lit material |
| `terrain.js` | ground, roads, pads, markings, water |
| `fx.js` | particles, projectiles, trails, explosions, fires, decals, flying wreckage, shields, beams, weather |
| `audio.js` | all sound, synthesized |
| `hud.js`, `menu.js`, `keys.js` | pixel HUD, minimap, cards, pause menu, key bindings |
| `sim.js` ... | see below |

## Models
A builder is `kind(k, variant) { ...; return { anim(e, P, t) {} } }` in its family file. `k` is a `ModelKit`. Coordinates are model space: y up, nose / front +z, LEFT = +x, y = 0 on the ground (aircraft and airborne bosses: origin = centre of gravity; ships: y = 0 is the waterline, build the hull down to about -.5).
* Fill the size and the `hulls` of the catalogue (within about 5 %), comps exactly where the catalogue says (`p` = centre): each comp needs a PART with the same name.
* Parts: `body` first; every moving or breakable thing is its own part with a pivot. `breakAt: .3 .. .9` = tears off at that damage (wing tips, fins, radar dish, turret, armour plates, chimneys, rotor pods): 2 - 6 per important model. Children fall with their parent. Keep the number of parts low (props 1, vehicles 3 - 6, bosses up to ~30): each part is a draw call.
* Mounts (exact names): muzzles `muzzle` (or `muzzleL`, `muzzleR`), missile launch points `msl` (`mslL`, `mslR`), engine exhausts `ex` / `exL` / `exR` (.. `ex1` `ex2`; direction = where the flame goes), smoke or steam outlets `smoke` (`smoke1` ...), searchlight `beam`, headlights `headL` `headR`, crane or welding tip `tip`. For a comp with a weapon: `<comp>` + `_m`, e.g. `turretL_m`; two barrels `turretL_m`, `turretL_m2`.
* Triangles: props 50 - 400, vehicles 400 - 1500, aircraft 600 - 2500, buildings 300 - 3000, big ships and bosses 4000 - 15000. Silhouette first, then a few clear secondary forms, then small detail where it can be seen. No uniform greeble.
* Every part closed (solid primitives, slightly overlapping); that is what the later refinement needs. No coplanar overlapping faces (z-fighting): keep .02 apart.
* `anim(e, P, t)`: `P[part]` = { rx, ry, rz, x, y, z, hide } relative to the pivot, reset to 0 before each call. Angles: +ry turns toward +x (left), rx > 0 turns the nose DOWN, so elevation is `P.barrel.rx = -e.aimP`. Must be a pure function of `e` and `t` (never store anything).
* Fields of `e` for animation: `aim` (turret yaw relative to the hull), `aimP` (elevation), `recoil` 0..1, `engine` 0..1.5, `bank` -1..1 (turning; + = right), `vy`, `speed`, `dist` (distance travelled: wheels, treads), `power` 0..1 (mains; machines slow down and stop: use `e.run` = seconds the machine has been running, so it freezes without power), `open` 0..1 (doors, bays, hangars, sluices), `charge` 0..1 (weapon about to fire), `comps[name]` = { aim, aimP, charge, recoil, dead }, `seed` 0..1, `damage`, `wreck`, `up` (fighter: upgrade levels).
* Emission channels are chosen by the material name (`lampWarm` follows mains power, `heroGlow`/`foeGlow` follow engine, `charge` follows weapon charge, `window` panes are lit by chance). Put a lamp housing with a `lampWarm` / `lampCold` / `lampRed` face where the catalogue lists lamps (positions there are where the light comes from: just outside the housing).
* Damage, soot, dust, snow on top, wreck crumpling come from the shader: do not model them. Material colours are flat, wear is added by noise; break up large surfaces with panels of slightly different material and relief (.03 - .08 deep lines, plates).
* Look at your work: `node test/view.mjs shots/NAME --kinds tank,apc --yaw .6 --theme 1` (options at the top of `test/entries/models.js`: `--yaws`, `--damage`, `--wreck`, `--off partA+partB`, `--aim`, `--power 0`, `--zoom 1` = real game scale ...). It prints triangle counts, sizes and part names. Judge at `--zoom 1` as well as close up, from 3 - 4 yaws, in at least one night (0, 4, 5, 6) and one day theme (1, 2), and with `--damage .7`, `--wreck 1`.

## Level object `L` (levels/build.js)
`{ index, def (LEVELS[i]), seed, noise, hgt, surf, waterY (number or null), h(x,z), roads, pads, marks, structs, units (start list), objectives, spawn {x,z,yaw}, extraction, lamps ... }`
* `hgt` = Float32Array(281 * 281), heights at integer positions: `hgt[(z+140)*281 + (x+140)]`; `surf` = Uint8Array of the same layout with `SURF` types. `h(x,z)` interpolates (two triangles per cell, diagonal from (0,0) to (1,1)). Heights go from about -3 (sea bed) to 24 (mountains). `water` lies at `waterY` everywhere the terrain is lower.
* `roads`: `{ pts: [[x,z]...], w, kind: 'asphalt'|'dirt'|'rail'|'runway'|'taxi'|'concrete' }`, the terrain is already flattened under them.
* `pads`: `{ x, z, yaw, w, d, kind: 'concrete'|'asphalt'|'metal', mark: 'none'|'H'|'lines'|'hazard'|'cross'|'grid' }` flat slabs under installations.
* Playable square +-110; terrain continues to +-140 (scenery).

## Simulation state (what the view may read)
`sim.t`, `sim.mode` 'attract' | 'player', `sim.phase` 'intro' | 'play' | 'extract' | 'exit' | 'dead' | 'victory', `sim.phaseT`, `sim.index` (battlefield), `sim.L`, `sim.ship`, `sim.units` (all enemy aircraft, vehicles, ships, turrets, bosses + friendly carriers), `sim.structs` (= L.structs), `sim.shots`, `sim.missiles`, `sim.bombs`, `sim.beams`, `sim.decoys`, `sim.pickups`, `sim.fields` (energy shields), `sim.objectives`, `sim.boss`, `sim.score`, `sim.credits`, `sim.stats`, `sim.warnings`, `sim.events`.
* Common to unit / struct / ship: `{ id, kind, cat (catalogue entry), x,y,z, yaw,pitch,roll, hp, maxHp, damage 0..1, flash 0..1, power 0..1, wreck 0..1, heat 1..0 (embers of a fresh wreck), seed 0..1, alive, off {partName:1}, comps {name: {hp,max,dead,aim,aimP,charge,recoil}} }` and the animation fields above. Units also `vx,vy,vz, speed, state, role`, `airborne`, `falling` (shot-down aircraft on their way to the ground).
* `ship`: hp, maxHp, shield, maxShield, `heat` .. (cannon) `gunHeat` 0..1, `overheat` bool, `missiles`, `maxMissiles`, `bombs`, `maxBombs`, `flares`, `boost` 0..1 (energy), `boosting`, `engine`, `lock` {e, k 0..1}, `target` (soft cannon target), `reticle` {x,y,z,ok} (where a bomb would land now), `evadeT`, `invuln`, `up` {hull: 0.. ...}, `alt` (height above ground), `groundY`.
* `shots`: `{x,y,z, px,py,pz (last step), vx,vy,vz, who: 'player'|'foe', kind: 'cannon'|'gun'|'shell'|'flak'|'heavy'|'bolt', r}`. `missiles`: `{id, x,y,z, vx,vy,vz, yaw,pitch, who, kind: 'player'|'sam'|'swarm'|'torpedo', age, target, dead}`. `bombs`: `{id, x,y,z, vx,vy,vz}`. `beams`: `{id, x0,y0,z0,x1,y1,z1, kind: 'laser'|'heavy', charge 0..1 (thin aiming line), on (damaging), w}`. `decoys`: `{id, x,y,z, vx,vy,vz, t}`. `pickups`: `{id, x,y,z, kind: 'repair'|'missiles'|'credits'|'module', t}`. `fields`: `{id, x,y,z, r, k 0..1 (strength; 0 = off), hitT, hx,hy,hz}`.
* `objectives`: `[{ id, label, short, targets: [struct or unit ...], done, total, n (destroyed), optional, effect }]`.

### Events (`sim.events`, drained by main.js every frame). All have `type` and mostly `x,y,z`
`shot {who, kind, dx,dy,dz, e}`, `hit {nx,ny,nz, mat: 'metal'|'concrete'|'ground'|'water'|'rock'|'snow'|'shield'|'field', who, kind}`, `launch {who, m}` (missile), `drop` (bomb), `flare`, `explosion {r, kind: 'missile'|'bomb'|'air'|'vehicle'|'structure'|'fuel'|'ship'|'flak'|'boss', big 0..3}`, `die {e}` (unit destroyed), `crash {e, water}` (wreck hits the ground), `structDown {s}`, `compDown {e, name}`, `partOff {e, name}` (part tears off: fx throws it), `splash {r}`, `charge {e, name}` (telegraph begins), `lock {e}`, `lockLost`, `warn {m}` (missile after the player), `hurt {amount, shield}`, `shieldDown`, `scrape`, `evade`, `overheat`, `dry {what}`, `boost {on}`, `pickup {kind}`, `resupply`, `upgrade {id, level}`, `objective {o}` (one completed), `progress {o}` (one target of it), `effect {kind: 'power'|'field'|'radar'|'command'|'launch', on}`, `allDone`, `bossIn {e}`, `bossPhase {e, n}`, `bossDown {e}`, `reinforce {n}`, `extractOpen`, `extracted`, `levelStart {index}`, `dead`, `victory`, `newRun`, `takeover`, `handback`.

Also: `card {kind}`, `unlock {o}`, `progress {o}`, `objective {o}`, `allDone`, `extractOpen`, `extracted`, `upgrade {id, level}`, `resupply {dock}`, `hurt {kind, shield}`, `reinforce {n, gate}`, `bossIn {e}` (also when an objective with a boss already on the map unlocks), `bossPhase {e, n}`, `charge {e, name}` (a telegraphed attack begins), `effect {kind, on}` (a shield field or a mains net goes down), `takeover`, `handback`, `ui`.

## View modules (all created once by main.js)
* `createTerrain(R, models)` -> `{ build(L) -> { group, dispose(), update(dt, t, sim) } }`.
* `createFx(scene, R, models)` -> `{ setLevel(L), onEvent(ev, sim), update(dt, t, sim, ctx), clear() }`; draws flying parts itself between `models.begin()` and `models.end()` in `drawParts(t)`. Pushes moving lights to `R.rig.dyn` (`{x,y,z,color,i,range}`) and searchlights to `R.rig.beams` each frame.
* `createAudio()` -> `{ toggle() -> bool, enabled, onEvent(ev, sim), update(dt, t, sim), setPaused(b) }`.
* `createHud({ onSoundClick, onMenuClick, keys })` -> `{ update(dt, sim, R), onEvent(ev, sim), showCard(kind, data, seconds), hideCard(), setSound(b) }`.
Everything visible is culled and pooled: no allocation per particle, no new materials or geometries while playing.
