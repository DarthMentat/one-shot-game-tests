# CONTAINMENT ASCENT - architecture
Self-playing isometric three.js survival action game, shipped as ONE html file (esbuild bundles src/main.js). A lone survivor with a burning flare (left hand) and a powered cutting blade (right hand) fights up from the deepest level (B10) of an underground bio-research facility to the surface.

## Art direction
Dark, gritty, LOVINGLY LIT miniature diorama. Light is the star: warm amber pools against cold desaturated blue-grey concrete/industrial metal, a few cold accents. Worn, used, physical, industrial; evidence of a biological disaster. NEVER glossy plastic, saturated/bright colours, clean modern, stained glass. No haze/fog planes, no big additive glow washes, no bloom. Everything must read clearly at a glance: chunky, slightly exaggerated silhouettes; the scene renders at ~540 lines for 15.6 m => 1 pixel ~ 3 cm, so details < 4 cm vanish; prefer strong shapes, value contrast between planes (lighter tops, darker sides), worn edges.
Keep albedos mid/low saturation (value .15-.5): warmth comes from the LIGHTS.

## Conventions
- three r188, ES modules. Import `THREE` ONLY from `./shared.js`. No other libs, no network, no external assets (textures = canvas, generated in code).
- metres, y up. Camera orthographic from (+x,+y,+z) looking toward (-x,-z), yaw 45, elevation 40. So walls on -x / -z sides are BACK walls (tall, faces +x/+z visible), +x/+z walls are low stubs. Screen up = (-x,-z).
- `face` angle: forward = (sin face, cos face) in (x,z) = `rotation.y = face` for a model whose FRONT IS +Z. Character's right hand is at -X, left hand at +X.
- Every floor has a height: rooms are flat at room.y, corridors ramp (stairs) between rooms: `level.floorY(x,z)`. Entities carry their own `y` (feet).
- Lights: NOBODY creates THREE lights. All light comes from render.js's fixed pool (`rig`), driven by `level.lamps`. Fixtures/visible bulbs are emissive meshes; brightness must follow `lamp.level` (0..1.2, updated each frame by the rig).
- Materials: MeshStandardMaterial (rough .7-1, metal 0-.4) or Lambert for lit; MeshBasicMaterial only for small emissive things (values >1 allowed via color.multiplyScalar, HDR, up to ~3). Renderer has no tone mapping: post does exposure/ACES/dither.
- Use `patchMaterial(mat,{cutaway,rim,flash})` from shared.js. All tall static geometry (>0.6 m) uses cutaway:true.
- Performance: whole frame <= ~220 draw calls, 60 fps on an integrated GPU. Merge static geometry (GeoBuilder in shared.js: vertex colours, world-planar uv). No per-frame allocations in hot loops. dispose() everything (geometries, materials, textures) that you create per level; share/cached materials+textures across levels where possible.
- Zero console errors/warnings.

## Files
All in `src/`. The simulation never touches three.js or the DOM, so it also runs headless in node (`npm run soak`).

| File | Role |
| --- | --- |
| main.js | entry point: input, game loop, pause menu wiring, `window.__game` |
| sim.js | game rules: player, creatures, combat, pickups, doors, hazards, level changes |
| autopilot.js | the AI player; produces the same input a human does, never writes to the sim |
| nav.js | collision and pathfinding grid |
| levelgen.js | seeded level generator |
| data.js | RNG, maths helpers, `LEVELS` (themes), `PROPS` (sizes) |
| shared.js | three.js helpers: `patchMaterial`, `GeoBuilder`, camera constants |
| render.js | pipeline, post-process, light pool |
| env.js / props.js | architecture / furniture, machinery and lamp fixtures |
| actors.js / fx.js | survivor and creatures / particles, debris, pickups, telegraphs |
| hud.js | pixel font, HUD, cards |
| menu.js / keys.js | pause menu / key bindings and their storage |
| audio.js | synthesized sound |

## Level data (`generateLevel(index 0..9, seed)`; read levelgen.js for truth)
rooms[{id,kind:'start'|'lab'|'key'|'exit'|'boss',x0,z0,x1,z1,y,cx,cz,seed,holes:{N,S,W,E:[[a,b]]}}] interior rects; N=-z,W=-x (back), S=+z,E=+x (front)
corridors[{id,axis:'x'|'z',x0,z0,x1,z1,ya(floor y at min-coord end),yb(at max-coord end),seed}] flat for the first/last .4 m then a ramp -> draw as real steps
walls[{x0,z0,x1,z1,y(base),h,kind:'back'|'front',style:'room'|'corridor',side:'N'|'W'|'S'|'E',room}] solid boxes; openings already cut
doors[{id,kind:'room'|'stair',axis('x' = panel spans along x),x,z,y,w,h,open 0..1 (animated by sim),locked,broken}] doors sit in back walls
props[{id,kind (PROPS key),x,z,y,rot(0,PI/2,PI,-PI/2; local +z = front),w,d,h,shape,variant,seed,room,aim?(worklight/firedrum facing),open?(locker 0..1),use?}]
decor[{id,kind:'growth'|'puddle'|'crack'|'cables'|'suit'|'debris'|'stain'|'marking'|'leaves' (floor, x,z,y,rot,s=radius) or wall:true 'sign'|'pipes'|'vent'|'window'|'vines'|'hazardstripe' (x,z on the wall plane, y=centre height or base for pipes/vines/stripe, nx,nz outward normal, w=width)}]
lamps[{id,kind:'wall'|'work'|'fire'|'monitor'|'cell'|'tank'|'vent'|'station'|'daylight',cold,x,y,z,nx,nz,color,intensity,range,flicker,seed,shadow,room,prop(id of prop carrying it or null),level}]
hazards[{id,kind:'plate',x0,z0,x1,z1,y,phase:'off'|'warn'|'on',t} | {id,kind:'saw',ax,az,bx,bz,x,z(current pos),y,r,spin}]
stairwell{axis,x0,z0,x1,z1,ya(top, +3 m),yb(bottom)} behind the locked 'stair' door; going up away from the camera
key{x,z,y,room,taken} security access card (null on boss levels until the boss drops it -> then set); level.def = LEVELS[index] theme palette.

## Runtime sim state (sim.js, read-only for views)
sim.level, sim.t, sim.player, sim.enemies[], sim.projectiles[], sim.pickups[], sim.telegraphs[], sim.mode 'attract'|'player', sim.phase 'play'|'ascend'|'dead'|'escaped', sim.phaseT, sim.credits, sim.slain, sim.levelsCleared
player{x,y,z,vx,vz,face,r:.38,hp,maxHp,meds,hasKey,upg:{health,blade,flare} (0..4),state,t,dur,p(=t/dur),combo 1..3,spd(m/s actual),gait(metres walked),flash 0..1,flareBoost 0..1,invuln}
 player states: 'move'(idle if spd<.2), 'attack'(combo; anticipation p<.25, strike .25-.5, follow-through), 'dodge'(roll, travels along vx,vz), 'hurt', 'inject'(medical injector), 'flare'(thrust/sweep the flare forward), 'use'(opening locker / station), 'dead', 'climb'(walking up the stairs, uses gait)
enemy{id,kind:'subject'|'vermin'|'amorph'|'boss',x,y,z,vx,vz,face,r,hp,maxHp,state,t,dur,p,spd,gait,flash 0..1,gen (amorph 0 big,1 small),variant,seed,aware,hop 0..1 (amorph hop height phase), blocking:bool}
 subject r.42: 'idle','chase','windup'(~.65s clear telegraph: arm raised far back),'swing'(.18s),'recover','block'(forearms raised in front),'stagger','recoil'
 vermin r.3 (body ~.9 m long, .4 tall): 'idle','prowl'(circling),'dart'(fast lunge),'bite','retreat','stagger','recoil'(flees flare)
 amorph r .62 (gen0) / .42 (gen1): 'idle','hop','squash'(telegraph before a leap),'leap','stagger','recoil'
 boss r 1.15 (~2.7 m tall), variant 0 'THE WARDEN SUBJECT' (vault, level 3), 1 'BROOD MATRIARCH' (genetics, level 6), 2 'SECURITY CHIMERA' (admin, level 9): 'idle','chase','slamWind','slam','chargeWind','charge','stunned','spitWind','spit','summonWind','summon','stagger','dying'(1.6 s)
 dead small enemies are removed at once (view bursts via the 'kill' event)
projectile{id,kind:'acid',x,y,z,vx,vy,vz,r}; pickup{id,kind:'credit'|'salvage'|'med'|'key',x,y,z,t,pulled}; telegraph{id,kind:'circle'|'line',x,z,y,r,x2,z2,w,p 0..1}
events pushed each step into sim.events (consumed by main -> fx.onEvent(ev), audio.onEvent(ev), hud.onEvent(ev)); every ev has {type,x,y,z}:
 step{surface:'concrete'|'metal'|'water',run} swing{combo,face} hit{kind,dmg,heavy,dx,dz(knock dir),killed} blocked{dx,dz} playerHit{dmg,dx,dz} dodge{dx,dz} flareSwing{face,r} kill{kind,gen,dx,dz,r} split{r} squeal{kind} enemySwing{kind} hop land{r} slam{r} chargeHit acidLand{r} shoot
 credit{amount} med inject locker(opened) keySpawn key doorOpen{kind,id} doorClose unlock buy{what:'health'|'blade'|'flare'} stationOn plateWarn{id} plateOn{id,x0,z0,x1,z1} sawHit zap ascend levelStart{index} death escape bossDie

## Test tool
`node test/shot.mjs <entry.js> <outPrefix> --w 1920 --h 1080 --at 1.0,2.5 [--eval "js"]` bundles an entry (see test/t_render.js), runs it in headless Chrome on the GPU, writes `<outPrefix>_<t>.png`, prints console errors. The `t_*.js` files in `test/` are such entries, one per visual module (`t_audio.js` is the exception: run it with `npm run test:audio`).
