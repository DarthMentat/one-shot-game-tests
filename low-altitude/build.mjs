import esbuild from 'esbuild'; import { readFileSync, writeFileSync } from 'fs'; import { join } from 'path';
const out = process.argv[2] || join(import.meta.dirname, 'index.html');
const r = await esbuild.build({ absWorkingDir: import.meta.dirname, entryPoints: ['src/main.js'], bundle: true, write: false, format: 'esm', minify: true, target: 'es2022', legalComments: 'none', logLevel: 'warning', charset: 'ascii', loader: { '.bin': 'binary' } });
const js = r.outputFiles[0].text.replace(/<\/script/gi, '<\\/script').replace(/<!--/g, '<\\!--');
const three = readFileSync(join(import.meta.dirname, 'node_modules/three/LICENSE'), 'utf8').trim(); // its license must travel with every copy
writeFileSync(out, `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover"><title>LOW ALTITUDE: STRIKE FORCE</title>
<link rel="icon" href="data:,">
<style>html,body{margin:0;height:100%;background:#050608;overflow:hidden;overscroll-behavior:none;user-select:none;-webkit-user-select:none}#c{display:block;position:fixed;inset:0;width:100vw;height:100vh;width:100dvw;height:100dvh;touch-action:none;outline:none}</style></head>
<body><canvas id="c"></canvas>
<!-- LOW ALTITUDE: STRIKE FORCE. Hand-coded simulation and models; the surface detail of the models was refined during development with Sculta (GPL-3.0, not part of this file). -->
<!-- The game is released into the public domain under the Unlicense (https://unlicense.org), as is, with no warranty or liability. three.js keeps its own license, below. -->
<!-- This file includes three.js (https://threejs.org), under this license:

${three}
-->
<script type="module">${js}</script></body></html>
`); console.log(out, (js.length / 1048576).toFixed(2) + ' MB');
