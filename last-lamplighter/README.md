# The Last Lamplighter

A self-playing isometric adventure in one HTML file. The sun has stopped rising over a Victorian harbour city. One man with a lantern and a lighting pole walks from the docks to the observatory, relights the lamps, repairs the machines, helps the people who stayed, and brings back the morning. No fighting: the creatures of the dark can only be driven off with light. Open `index.html` in a browser; it needs no server or network. Press any key to take over, Esc for the pause menu and key bindings.

| | Keyboard and mouse | Gamepad | Touch |
| --- | --- | --- | --- |
| Move | WASD or arrow keys | stick or d-pad | drag on the left half |
| Light, repair, help, pick up | Space or left click | A | tap on the right half |
| Run | hold Shift | shoulder buttons on the right | hold, lower right |
| Sidestep | tap Shift | B | swipe on the right half |
| Raise the lantern | hold E or right click | X, Y or the left shoulder buttons | hold, upper right |

A raised lantern burns more oil, reaches further and drives the creatures back. Stay idle for 15 seconds and the lamplighter carries on by himself.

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
| `npm run test:scenes` | every district's finale, revisiting, failure, sunrise and the fresh start after each |
| `npm run test:input` | movement, AI hand-back, resizing, memory (prints results to read) |
| `npm run test:long` | several minutes of play: frame hitches, memory (prints results) |
| `npm run test:audio` | measures every sound and the mix offline (about 10 minutes; `-- --quick` about 5) |
| `npm run soak` | simulates many journeys without a browser: pacing, stuck checks |

`?seed=N` in the URL gives a repeatable run. See [ARCHITECTURE.md](ARCHITECTURE.md) for how the code fits together.

## Credits

The game was invented by an AI agent that was asked which game it would like to make. Another AI agent (GitHub Copilot) wrote the code. Rendering uses [three.js](https://threejs.org) (MIT license, included in `index.html`).

## License

Public domain ([Unlicense](../LICENSE)), with no warranty. three.js keeps its own MIT license.
