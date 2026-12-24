# One-page games

Self-playing three.js games, each built into one self-contained HTML file. Watch them play themselves, or press any key to take over.

| Game | What it is | |
| --- | --- | --- |
| Containment Ascent | a lone survivor climbs out of a breached underground research facility | [Play](https://darthmentat.github.io/one-shot-game-tests/containment-ascent/) · [Source](https://github.com/DarthMentat/one-shot-game-tests/tree/main/containment-ascent) |
| Iron Exodus | a combat mech fights across a ruined city to an evacuation zone | [Play](https://darthmentat.github.io/one-shot-game-tests/iron-exodus/) · [Source](https://github.com/DarthMentat/one-shot-game-tests/tree/main/iron-exodus) |
| A Cat's Way Home | a lost cat crosses 1890s New York to a mansion kitchen, without fighting | [Play](https://darthmentat.github.io/one-shot-game-tests/cats-way-home/) · [Source](https://github.com/DarthMentat/one-shot-game-tests/tree/main/cats-way-home) |
| The Last Lamplighter | a lamplighter brings light, people and finally the sunrise back to a dark Victorian city | [Play](https://darthmentat.github.io/one-shot-game-tests/last-lamplighter/) · [Source](https://github.com/DarthMentat/one-shot-game-tests/tree/main/last-lamplighter) |
| Low Altitude: Strike Force | a strike fighter flies freely over seven open battlefields and takes their installations apart | [Play](https://darthmentat.github.io/one-shot-game-tests/low-altitude/) · [Source](https://github.com/DarthMentat/one-shot-game-tests/tree/main/low-altitude) |

Move with WASD or the arrow keys, attack with Space (the cat jumps, the lamplighter lights lamps and repairs), dodge or dash with Shift. Esc opens the pause menu, where you can change the keys. Click the corner hint for sound.

To play offline, download a game's `index.html` and open it in a browser.

## Export the assets

[`tools/export-assets`](tools/export-assets) writes the models (GLB with skeletons and animations), textures (lossless WebP or PNG), sounds (MP3 or WAV) and level maps (JSON and GLB) of all five games to ordinary files for other engines and editors.

## Credits

The first three games are inspired by and use [loktar00's awesome one-shot prompt](https://x.com/loktar00/status/2135188103421657434), which I modified to make them. Follow [@loktar00 on X](https://x.com/loktar00). The Last Lamplighter was invented by an AI agent, which I asked what game it would like to make. The code was written with GitHub Copilot. Rendering uses [three.js](https://threejs.org) (MIT license).

## License

I claim no ownership of these games or the ideas behind them. Learn from them, copy them, change them, sell them: no permission or credit needed. They're released into the public domain under the [Unlicense](LICENSE), as is, with no warranty.

Two things aren't mine to give away: three.js, which keeps its [MIT license](https://github.com/mrdoob/three.js/blob/dev/LICENSE) (its notice must stay in any copy), and loktar00's original prompt.
