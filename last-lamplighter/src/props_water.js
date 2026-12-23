// The water of the fountains: pool and bowls, curtains falling from the rims, jets and drops, all in one mesh whose vertex shader does the moving. createWater(p, def, variant) -> { mesh, update(t, k), dispose() }, k 0 dry .. 1 in full play.
import { THREE, RNG, TAU, clamp, lerp, patchMaterial } from './shared.js';
const G = 5.2; // slow, soft gravity: reads better from above than the real one
/** aW = [type 0 surface | 1 curtain | 2 drop | 3 jet ribbon, u, v, phase], aA = start of the arc (or rim), aB = launch velocity + flight time */
const model = p => {
  const pos = [], nrm = [], W = [], A = [], B = [], idx = [], rg = new RNG(p.seed || 1); const v = (x, y, z, nx, ny, nz, w, a = [0, 0, 0], b = [0, 0, 0, 1]) => { pos.push(x, y, z); nrm.push(nx, ny, nz); W.push(...w); A.push(...a); B.push(...b); return pos.length / 3 - 1; }, quad = (a, b, c, d) => idx.push(a, b, c, a, c, d);
  const plate = (r, y, y0, ph, rings, r0 = 0) => { const n = 40, g = []; for (let j = 0; j <= rings; j++) { const q = lerp(r0, r, j / rings), row = []; for (let i = 0; i <= n; i++) { const a = i / n * TAU; row.push(v(Math.cos(a) * q, y, Math.sin(a) * q, 0, 1, 0, [0, q, y0, ph])); } g.push(row); } for (let j = 0; j < rings; j++) for (let i = 0; i < n; i++) quad(g[j][i], g[j][i + 1], g[j + 1][i + 1], g[j + 1][i]); };
  plate(2.11, .44, .12, .12, 6); plate(1.02, 1.475, 1.4, .3, 2, .14); plate(.5, 2.375, 2.32, .22, 2, .1);
  const curtain = (r, y0, y1, ph) => { const n = 48, m = 6, g = []; for (let j = 0; j <= m; j++) { const t = j / m, row = [], q = r + .02 + .2 * Math.sqrt(t) * (.5 + r * .35), y = lerp(y0, y1, t * (.35 + .65 * t)); for (let i = 0; i <= n; i++) { const a = i / n * TAU; row.push(v(Math.cos(a) * q, y, Math.sin(a) * q, Math.cos(a) * .9, .43, Math.sin(a) * .9, [1, i / n * Math.round(r * 24), t * (y0 - y1), ph])); } g.push(row); } for (let j = 0; j < m; j++) for (let i = 0; i < n; i++) quad(g[j][i], g[j + 1][i], g[j + 1][i + 1], g[j][i + 1]); };
  curtain(1.13, 1.5, .44, .42); curtain(.58, 2.4, 1.48, .34);
  // eight jets from the pool towards the middle, one straight up from the crown falling back into the upper bowl
  const jets = []; for (let i = 0; i < 8; i++) { const a = (i + .5) / 8 * TAU, x = Math.cos(a), z = Math.sin(a), T = 1.42, vy = G * T / 2 + .05; jets.push([[x * 1.68, .52, z * 1.68], [-x * .34, vy, -z * .34], T, .5 + .04 * (i % 2)]); } for (let i = 0; i < 5; i++) { const a = i / 5 * TAU + .4, T = 1.5, dy = -1.0, vy = (dy + G * T * T / 2) / T; jets.push([[0, 3.4, 0], [Math.cos(a) * .24, vy, Math.sin(a) * .24], T, .62]); }
  for (const [s, u, T, ph] of jets) { const n = 14; let q = null; for (let i = 0; i <= n; i++) { const c = [v(...s, 0, 1, 0, [3, i / n, -1, ph], s, [...u, T]), v(...s, 0, 1, 0, [3, i / n, 1, ph], s, [...u, T])]; if (q) quad(q[0], c[0], c[1], q[1]); q = c; } for (let k = 0; k < 9; k++) { const j = .09, U = [u[0] + rg.range(-j, j), u[1] * rg.range(.9, 1.06), u[2] + rg.range(-j, j)], f = rg.next(), z = rg.range(.6, 1.2), c = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([a, b]) => v(...s, 0, 1, 0, [2, a * z, b * z, ph + f * .999 / 10], s, [...U, T])); quad(...c); } }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3)); g.setAttribute('aW', new THREE.Float32BufferAttribute(W, 4)); g.setAttribute('aA', new THREE.Float32BufferAttribute(A, 3)); g.setAttribute('aB', new THREE.Float32BufferAttribute(B, 4)); g.setIndex(idx); g.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 2.4, 0), 3.8); g.boundingBox = new THREE.Box3(new THREE.Vector3(-2.5, 0, -2.5), new THREE.Vector3(2.5, 5.2, 2.5)); return g;
};
export function createWater(p, def) {
  const U = { uK: { value: 0 }, uWT: { value: 0 } }, mat = patchMaterial(new THREE.MeshStandardMaterial({ color: new THREE.Color(0x35505a), roughness: .16, metalness: 0, side: THREE.DoubleSide }), {}), base = mat.onBeforeCompile; mat.customProgramCacheKey = () => 'props-water';
  mat.onBeforeCompile = (sh, r) => {
    base(sh, r); Object.assign(sh.uniforms, U);
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 aW, aB; attribute vec3 aA; uniform float uK, uWT; varying vec4 vW; varying vec3 vL; varying float vF;').replace('#include <begin_vertex>', `vec3 transformed = position; vW = aW; vF = 1.;
      float ph = aW.w, on = smoothstep(ph, min(1., ph+.38), uK); vec3 cx = vec3(viewMatrix[0][0],viewMatrix[1][0],viewMatrix[2][0]), cz = vec3(viewMatrix[0][2],viewMatrix[1][2],viewMatrix[2][2]);
      if (aW.x < .5) { on = smoothstep(ph-.12, ph+.3, uK); transformed.y = mix(aW.z, position.y, on) + .012*sin(uWT*2.1+aW.y*7.)*on - (1.-step(.001,uK))*.2; vF = on; }
      else if (aW.x < 1.5) { vF = on; }
      else {
        float pw = .25+.75*on, live = aW.x < 2.5 ? fract(uWT*.62+ph*10.) : aW.y, tt = live*aB.w; vec3 vel = aB.xyz*vec3(1.,mix(.35,1.,pw),1.);
        float land = aB.w*mix(.5,1.,pw); tt = live*land; vec3 q = aA+vel*tt-vec3(0.,${(G / 2).toFixed(2)}*tt*tt,0.), d = normalize(vel-vec3(0.,${G.toFixed(2)}*tt,0.));
        if (aW.x < 2.5) { float s = .035*on*(1.-.3*live); q += (cx*aW.y + normalize(cross(cz,cx))*aW.z*1.5)*s; }
        else { q.y += .02*sin(uWT*7.+live*18.+ph*40.); vec3 sd = normalize(cross(d,cz)+.0001); q += sd*aW.z*(.026+.05*live)*on; vF = on*(1.-.45*live); }
        transformed = q; }
      vL = transformed;`);
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>
      uniform float uK, uWT; varying vec4 vW; varying vec3 vL; varying float vF;
      float wh(vec2 p){ return fract(sin(dot(p,vec2(41.3,289.1)))*43758.5453); }
      float wn(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.-2.*f); return mix(mix(wh(i),wh(i+vec2(1.,0.)),f.x),mix(wh(i+vec2(0.,1.)),wh(i+vec2(1.,1.)),f.x),f.y); }
      float wd(){ return fract(52.9829189*fract(dot(floor(gl_FragCoord.xy),vec2(.06711056,.00583715)))); }`)
      .replace('#include <color_fragment>', `float foam = 0.; if (uK < .002) discard;
        if (vW.x < .5) { if (vF < .02) discard; float r = vW.y, a = atan(vL.z,vL.x), rim = smoothstep(.16,0.,abs(r-1.42)+.05*wn(vec2(a*7.,uWT*2.)))*step(1.2,r) + smoothstep(.13,0.,abs(r-.86)+.05*wn(vec2(a*6.,uWT*2.)))*step(1.4,vL.y)*step(vL.y,2.);
          foam = rim*(.35+.65*wn(vL.xz*16.+uWT*1.7))*smoothstep(.6,1.,uK); for (int i = 0; i < 8; i++) { float q = (float(i)+.5)*.7853982; foam += .7*smoothstep(.2,.02,length(vL.xz-vec2(cos(q),sin(q))*1.2))*wn(vL.xz*20.-uWT*3.)*step(vL.y,1.)*smoothstep(.8,1.,uK); } diffuseColor.rgb *= .55; }
        else if (vW.x < 1.5) { float s = wn(vec2(vW.y*2.6,vW.z*.7-uWT*1.5))*.62+wn(vec2(vW.y*6.,vW.z*1.7-uWT*3.1))*.38, edge = vF*2.2-vW.z; if (edge < 0. || s < .52-.4*vF+.2*vW.z+.12*wd()) discard; foam = .1+smoothstep(.38,.8,s)*.55+.25*smoothstep(.12,.0,vW.z); }
        else { if (vF < .03) discard; foam = vW.x < 2.5 ? .8 : .45+.4*wn(vec2(vW.y*26.-uWT*12.,vW.w*90.)); if (vW.x > 2.5 && wd() > vF*1.15 - .3*abs(vW.z)) discard; }
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.55,.62,.64), clamp(foam,0.,1.)); `)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
        if (vW.x < .5) { vec2 g = vec2(0.); float r = length(vL.xz), w = 11.; vec2 n = vL.xz/max(r,.05); g += n*cos(r*w-uWT*4.)*.09; for (int i = 0; i < 8; i++) { float q = (float(i)+.5)*.7853982; vec2 e = vL.xz-vec2(cos(q),sin(q))*1.2; float l = length(e); g += e/max(l,.03)*cos(l*24.-uWT*9.)*.16*exp(-l*3.)*uK; } g += (vec2(wn(vL.xz*5.+uWT*.6),wn(vL.zx*5.-uWT*.5))-.5)*.25; normal = normalize((viewMatrix*vec4(-g.x,1.,-g.y,0.)).xyz); }
        else { vec3 q = normalize((viewMatrix*vec4(.0,.75,0.,0.)).xyz+vec3(0.,0.,.7)); normal = normalize(mix(normal,q,.7)); }`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = mix(roughness,.7,clamp(foam,0.,1.));').replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += vec3(.02,.032,.04)*(.3+foam);');
  };
  const mesh = new THREE.Mesh(model(p), mat); mesh.name = 'fountain-water'; mesh.position.set(p.x, p.y || 0, p.z); /* never rotated: the drops are turned to the camera in world axes, and the basin is the same from all four sides */ mesh.receiveShadow = true; mesh.visible = false; void def;
  return { mesh, update(t, k) { U.uK.value = clamp(k, 0, 1); U.uWT.value = t % 1000; mesh.visible = k > .002; }, dispose() { mesh.geometry.dispose(); mat.dispose(); } };
}
