# A Cat's Way Home

A self-playing isometric exploration game in one HTML file: a lost cat crosses 1890s New York, from the docks to a mansion kitchen, by climbing, sneaking and keeping out of trouble. No fighting. Open `index.html` in a browser; it needs no server or network. Press any key to take over, Esc for the pause menu and key bindings.

Move with WASD or the arrow keys. Space jumps and climbs. Hold Shift to run, tap it to dash. F hisses, E meows. Let go for a few seconds and the cat carries on by itself.

`index.html` is generated. Edit `src/` and rebuild.

## Build

Needs Node 20.11 or newer.

```
npm install
npm run build
```

## Test

The browser tests use an installed Google Chrome. To use another Chromium build, set the `CHROME` environment variable to its path. Screenshots go to `shots/`. They test the built `index.html`, so build first.

| Command | What it does |
| --- | --- |
| `npm test` | pause menu, remapping, takeover, touch and simulated gamepad; fails on any error |
| `npm run test:input` | movement, AI hand-back, resizing, memory (prints results to read) |
| `npm run test:scenes` | waits for each kind of moment in the self-playing run (climb, wagon, chase, crossing, kitchen and so on); fails if one never comes up, saves screenshots |
| `npm run test:long` | several minutes of play: frame hitches, memory (prints results) |
| `npm run test:audio` | renders and checks every sound |
| `npm run soak` | simulates hours of AI play without a browser: pacing, collisions, stuck checks |

`?seed=N` in the URL gives a repeatable run. See [ARCHITECTURE.md](ARCHITECTURE.md) for how the code fits together.

## Credits

Inspired by and using a modified version of [loktar00's awesome one-shot prompt](https://x.com/loktar00/status/2135188103421657434). Rendering uses [three.js](https://threejs.org) (MIT license, included in `index.html`).

## License

Public domain ([Unlicense](../LICENSE)), with no warranty. three.js keeps its own MIT license.
