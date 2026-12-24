# Asset export

Writes the 3D models, textures, sounds and maps of the five games to ordinary files. The games contain no asset files: everything is built by code and drawn by shaders. This tool runs that code in Chrome, records what it does and saves the result.

| Output | Format | Contents |
| --- | --- | --- |
| Models | GLB (glTF 2.0) | geometry, materials, textures, skeleton, animations |
| Model textures | WebP (lossless), or PNG with `--png` | the maps inside each GLB, also as separate files |
| Game textures | WebP (lossless), or PNG with `--png` | the textures the games' materials sample, one file per layer; written while models are exported, for the models of that run |
| Sounds | MP3 (320 kbit/s), with `--wav` also WAV (48 kHz, 24 bit) | every effect, loop, ambience and piece of music |
| Maps | JSON and GLB | every level: ground and buildings as geometry, everything else as placements of the exported models, with lights, collision boxes and the generator's own data |

GLB opens in Blender, Unity, Unreal, Godot and three.js. Skeletons, keyframes and textures survive the import.

## Usage

Needs Node 20 or newer, Chrome, and ffmpeg for the MP3 files (without it the sounds are written as WAV).

```
cd tools/export-assets
npm install
node export.mjs                                    # all games, into asset-dump/ at the top of the repository
node export.mjs iron-exodus cats-way-home          # some games
node export.mjs last-lamplighter --only man,cat    # only names that contain one of these
node export.mjs --list                             # show what there is
```

| Option | Effect |
| --- | --- |
| `--out <folder>` | another output folder |
| `--only <text,...>` | only models, sounds and maps whose name contains one of the texts |
| `--what <list>` | any of `models,textures,sounds,maps` |
| `--seeds <n>` | how many versions of every map (1); the games build their levels from a seed |
| `--seed <n,...>` | maps for exactly these level seeds, e.g. to get the level you are standing in |
| `--density <factor>` | more or fewer texture pixels, `2` = twice the width and height |
| `--max-size <pixels>` | largest texture side (4096); bigger models get several textures |
| `--metres` | scale the models to real metres instead of the games' units |
| `--normalize` | bring every sound to the same peak instead of the game's own loudness |
| `--png` | textures as PNG instead of lossless WebP |
| `--no-copies` | no separate copies of the textures inside the GLB files |
| `--wav` | sounds also as WAV |
| `--no-mp3` | WAV instead of MP3 |
| `--jobs <n>` | browser tabs working side by side (3) |

The first four games together came to about 15 GB (measured with WAV files) and took 18 minutes on a fast desktop PC (`--jobs 5`); LOW ALTITUDE adds 8 GB and 13 minutes (`--jobs 4`). These sizes and times are for PNG; WebP makes the textures about a quarter smaller and the export somewhat slower. `--no-copies` and a lower `--density` make the output smaller; `--wav` makes it larger (1.2 GB for LOW ALTITUDE).

The WebP files hold exactly the same pixels as the PNGs; the tool compares them before it writes. GLB files then need an importer with `EXT_texture_webp`, such as three.js or Blender. Unity's glTFast does not list it: use `--png` there, or wherever textures are missing after the import. `node to-webp.mjs <folder of a game>` converts an existing PNG export in place.

MP3 adds a few milliseconds of silence at the start and end, so a loop can click or pause where it repeats. If that is audible, export the loops with `--wav`, e.g. `--what sounds --only loops,ambience --wav`.

Set `$CHROME` to use another browser. Every run updates `manifest.json` in the folder of the game: names, sizes, bones, clips with their lengths, and sounds.

## What is in a model

- **Units:** y up, front towards +z, in the game's own units unless `--metres` is given.
- **Textures:** the colours in the games are calculated in shaders, so the tool runs those shaders over a new UV layout and stores colour, roughness and metalness, normal and glow. A map that would be one flat value is stored as a number instead.
- **Skeletons:** kept with bone names, hierarchy and weights. The games move their bones by code, so each movement is sampled at 30 frames per second and stored as keyframes. Keys that make no difference are left out.
- **Rigid parts** such as wheels and gun barrels are nodes with their own keyframes.
- **Shapes made in shaders** (blobs, wings, growing plants) become morph targets.
- **Nested parts and mount points** (LOW ALTITUDE): a barrel is a child node of its turret and turns around its own pivot. Empty nodes `mount_<name>` mark muzzles, exhausts and lamps, with a `direction` in their `extras`.
- **Clips** stay in place. Clips that travel carry `speed`, in units per second, in their `extras`. Loops end where they begin; `extras.loop` marks them.

## LOW ALTITUDE: detail levels and wrecks

| File | What it is |
| --- | --- |
| `tank.glb` | LOD0: the detailed model the game shows |
| `tank_lod1.glb` | LOD1: the plain model, for weak GPUs or far away |
| `tank_wreck.glb`, `tank_wreck_lod1.glb` | what is left after it was destroyed, in both levels; no clips |

- The level is also in the file (`extras.lod`, with `extras.lod1` or `extras.lod0` naming the other file) and in `manifest.json`. Most models without a `_lod1` file have only one mesh in the game, so there is nothing plainer to export.
- LOD1 has the same nodes, clips and origin, so the two can be swapped while a clip runs. It has fewer triangles and half the texture pixels per unit (a quarter of the texture memory), but as many parts and therefore draw calls. `--density 2` doubles both levels.
- `extras` also carry size, hit points, speed, collision boxes (`hulls`) and the parts that can be shot off (`components`; `component` and `tornOffAt` on the nodes).
- `<part>_destroyed` clips snap to the broken pose, as in the game: play them once and hold the last frame. `launch` clips are marked `usedByGame: false`.
- Dust and snow are left off. Rocks take their colour from the battlefield and exist once per battlefield. Models are dry, the ground of a rainy battlefield is wet. Lights that show a weapon charging are off.
- Sounds: `events` (with several takes), `loops`, `scenes`, `ambience` (60 s loops) and `music`. Each battlefield has the score as four loops, `calm`, `contact`, `combat` and `boss`, in one tempo and key for fading between them, and short pieces (`stinger_...`) for events.

## Maps

The games build their levels at run time from a level number and a seed. The tool calls the same generator and writes one file per level, `maps/<level>.json`, plus the geometry that exists only on that map in `maps/<level>/*.glb`. With `--seeds 3` there are three versions of every level.

```
node view-maps.mjs            # rebuilds the exported maps in the browser, from the files alone
```

`viewer/load-map.js` is the loader behind that page. It is short and depends only on three.js, so it can be copied or serve as a model for another engine.

| Key | |
| --- | --- |
| `game`, `name`, `levelIndex`, `seed` | which map this is |
| `up`, `modelScale`, `metresPerUnit` | y is up; with `--metres`, `modelScale` is what lengths in `level` have to be multiplied by |
| `static` | `[{ name, file }]`: geometry already in place, load it at the origin |
| `placements` | `[{ model, file, position, rotation, scale, kind, layer, id, from, clip }]`: rotation in radians, order XYZ; `lod1` is the file of the plain model where there is one; `clip` is the animation that runs there; `from` points to the entry in `level`; `model` is null when nothing in the dump stands for it |
| `lights` | `[{ kind, position, color, intensity, range, from }]` |
| `colliders` | `[{ min, max, ... }]`: boxes nothing walks through; turned boxes also have `center`, `half` (half the size) and `turn` (radians around y), and `min`/`max` enclose them |
| `floors` | `[{ x0, z0, x1, z1, y, kind }]`: walkable rectangles; `yb` and `axis` where they slope from `y` to `yb` |
| `points` | named places such as `start` and `exit` |
| `extra` | what else the game needs, where there is something. LOW ALTITUDE: `scatter` = loose stones and grass, too many for single objects: `[{ file, count, each, data }]` with 13 numbers per piece (position, quaternion, scale, linear colour); `bounds` = the area the game is played in; `waterLevel` |
| `level` | everything the generator made, unchanged and in the game's own units: rooms, routes of people and traffic, triggers, hazards, loot, spawns |

File names are relative to the folder of the game. Colours inside `level` are numbers (`0xRRGGBB`). An object that is used twice is written once; `{ "$ref": "#/level/props/3" }` points to it.

In LOW ALTITUDE the roads are a separate surface 0.02 units above the ground, the water is a flat plane without waves, and bosses and reinforcements that arrive later are only in `level`.

The loader takes `lod1From`, the distance at which LOD1 takes over (0 = LOD1 everywhere, not given = LOD0 everywhere). In the viewer it is `?lod1=<distance>` in the address.

People, animals and enemies stand where they start. What they do afterwards is game code and not part of the map, but their routes and spawn data are in `level`.

## Limits

- A bone is hung on a higher bone when its own parent is stretched unevenly in some clip, because glTF cannot store the resulting shear. The movement stays right; the console mentions it.
- Outlines, glow sprites, smoke, sparks and other pure effects are left out.
- Buildings have no backs or undersides where the game never shows them.
- Lamps, windows and fires are stored lit; set the emissive strength to 0 to switch them off. Their flicker is not animated.
- Colours the games vary from run to run (paint, clothes, coats) are exported in one version.
- Small shader-only movements on top of a skeleton (cloth in the wind) are stored at rest.

## Layout

| Path | |
| --- | --- |
| `export.mjs` | command line: bundles a game, drives Chrome, checks and saves the files |
| `core/` | recording, UV layout, baking, GLB, PNG, WebP and WAV writers |
| `to-webp.mjs` | converts an existing PNG export to WebP |
| `view-maps.mjs`, `viewer/` | map viewer and the loader to copy |
| `games/<game>.js`, `games/<game>/` | the catalogue of a game: what there is and how each thing is brought to life |

`@game/<module>` in a catalogue is a source file of the game, `three` is the tool's own copy.

### A catalogue

```js
export default {
  title, uniforms, density,          // uniforms: the game's shared shader uniforms (uTime is set for you); density: texture pixels per unit
  metresPerUnit,
  async models() { return [def, ...]; },
  async sounds() { return [{ name, loop, render: async () => AudioBuffer }, ...]; },
  async maps() { return [mapDef, ...]; },                                 // see below
  textures(THREE) { return [{ texture, name, channels, layers }]; },     // optional: textures no model uses
  textureNames: { uniformName: 'name' },                                  // or { name, channels: ['dirt', ...], layers: [...] }, null = leave out; `normal: [i, j]` = the channels of a normal map (`[i, j, -1]` together with `topDown`), `topDown: true` = drawn with the first row on top, `by: { layerName: {...} }` = other options for single layers; or a function (texture, materialKey) => name, spec or null
};
```

A model definition is `{ name: 'characters/x', density, setup({ scene, THREE }) }`; optional `extras` go into the file and `manifest` into its entry in `manifest.json`. `setup` puts the thing into the scene and returns:

| Key | |
| --- | --- |
| `rest()` | brings it into the pose the textures are painted in |
| `clips` | `[{ name, dur, loop, start(), step(t, dt, absoluteTime), ... }]`, see below |
| `origin()` | matrix of the thing in the world; it is subtracted, so that walking stays in place |
| `skip(object)` | true for objects that do not belong to it |
| `nameOf(object, instance)` | name of a part |
| `rig(skeleton)` | `{ name, names, parents }` of the bones; `rebind: true` when the bones carry scale or the geometry lies in the space of each bone; `pivots: [[x, y, z] or null]` when bone matrices move a model that is already in place |
| `deform` | true, or a function of the mesh: the shape changes in the vertex shader, store morph targets; `morphTolerance` in units |
| `tree` | `{ names, parents, at(), of(mesh, instance), extras, points }`: rigid parts that hang on each other; `at()` gives the world matrix of every node or null, `points` are empty nodes `{ name, parent, position, direction }` |
| `facets` | true when the shader calculates flat normals from the finished shape (wrecks) |
| `attach(mesh, instance)` | `{ skeleton, bone }`: hang a rigid part on a bone |
| `wrap(material, mesh)` | `{ glow: 'all' or 'emissive', fragment(source), vertex(source) }`: change what is baked |
| `uniforms` | values to hold while baking |
| `outlines`, `additive` | include what is normally left out |
| `dispose()` | |

Clips: `dur` in seconds, or `{ min, max }` to look for the shortest time after which everything is back where it was (gaits). `warm`: seconds run before the recording (`t` is negative then; 2 for loops). `blend`: seconds over which the end of a loop runs into its beginning. `turn(skeleton, bone)`: matrix a wheel is allowed to be off by after a loop (whole spokes). `spread`: loops of many wheels that never come back together are closed over the whole length. `optional`: no message when nothing moves. `fps` 30, `rate` 60 steps per second. `extras` go into the file.

`still(name, build, options)` in `games/_util.js` makes a definition from a module that returns `{ group, update, dispose }`.

A map definition (`games/last-lamplighter/maps.js` is a complete example):

| Key | |
| --- | --- |
| `name`, `level` | file name and number of the level |
| `make(seed)` | calls the game's generator, returns its level object `L` |
| `seeds` | seeds to use instead of 1, 7920, ... |
| `statics` | `[{ name, def(fileName, make) }]`: `def` returns a model definition for geometry of this map; one that turns out empty is left out |
| `placements(L)` | `[put(model, x, y, z, turn, { id, kind, layer, from, clip, scale, rotation })]` with `put` from `core/map.js` |
| `lights(L)`, `colliders(L)`, `floors(L)`, `points(L)` | the parts of the file, in the game's units |
| `extra(L, k)` | what else the game needs; lengths have to be multiplied by `k` here |
| `omit` | paths in `L` that are not written (search grids, caches) |
