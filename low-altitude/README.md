# Low Altitude: Strike Force

A self-playing isometric air combat game in one HTML file. A strike fighter flies freely over seven open battlefields: naval yards, a desert industrial zone, a frozen mountain base, a flooded industrial river, a ruined city, a carrier group at sea and the enemy's main complex. Each has several objectives; destroying them has visible consequences (the power goes out, radars stop, shields fall) and opens the way out. Open `index.html` in a browser; it needs no server or network. Press any key to take over, Esc for the pause menu and key bindings.

| | Keyboard and mouse | Gamepad | Touch |
| --- | --- | --- | --- |
| Fly | WASD or arrow keys | left stick | drag on the left half |
| Descend, climb | Q, E | right stick or d-pad | follows the ground |
| Cannon | hold Space or left click | A or right trigger | hold on the right half |
| Missile | F or right click | X or right shoulder | swipe up |
| Strike weapon | R | Y or left shoulder | swipe down |
| Boost | Shift | left trigger | second finger on the right |
| Brake | X or Ctrl | press a stick | |
| Evade | V | B | swipe sideways |
| Decoys | C | Back | |

Leave the controls alone for 15 seconds and the pilot flies on by himself.

**Pixel filter** in the pause menu switches from the sharp full-resolution picture to a chunky, dithered look. It starts off, and the choice is remembered.

`index.html` is generated. Edit `src/` and rebuild.

## Build

Needs Node 20.11 or newer.

```
npm install
npm run build
```

## Models

Every model was first built in code (`src/models/`), put into the running game and checked there. Afterwards the important ones were refined with [Sculta](https://www.npmjs.com/package/sculta-3d), a modelling tool that was used only during development: the scripts in `art/` take a base part and rebuild it with bevels, panels and mechanical detail, keeping its size, pivots, weapon mounts and breakable parts. `node tools/refine.mjs pack --ao 1` runs them all and writes `src/gen/models.bin`, which the build embeds. Nothing of Sculta itself is in the game. Add `?base` to the URL to play with the original models; `art/before-after.jpg` shows some of them beside the refined ones.

## Test

The browser tests use an installed Google Chrome. To use another Chromium build, set the `CHROME` environment variable to its path. Screenshots go to `shots/`. They test the built `index.html`, so build first.

| Command | What it does |
| --- | --- |
| `npm test` | three whole campaigns without a browser, then the input test |
| `npm run test:input` | takeover and hand-back, every control, pause menu, cards, resizing, touch and simulated gamepad; fails on any error or network request |
| `npm run test:long` | 25 minutes of unattended play: frame rate, hitches, memory (prints results) |
| `npm run test:audio` | measures every sound and the mix offline (about 6 minutes) |
| `npm run soak` | simulates many campaigns without a browser: completion, pacing, stuck checks |

`?seed=N` in the URL gives a repeatable run, `?level=1` to `7` starts at that battlefield, `?pixel=1` starts with the pixel filter on. See [ARCHITECTURE.md](ARCHITECTURE.md) for how the code fits together.

## Credits

The code was written with GitHub Copilot. Rendering uses [three.js](https://threejs.org) (MIT license, included in `index.html`).

## License

Public domain ([Unlicense](../LICENSE)), with no warranty. three.js keeps its own MIT license.
