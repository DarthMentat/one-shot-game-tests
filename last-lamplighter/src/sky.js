// The view from the summit of the last district: a far-off miniature of the city the lamplighter has walked through, and the sky over it, from deep night to morning.
// One full-screen quad at the far plane, drawn first; everything else covers it. Screen space (a thing infinitely far away does not move), with a little parallax in whole texels.
import { THREE, uniforms, clamp, damp, lerp, smooth, VIEW_H, CAM_V } from './shared.js';
import { paintCity, PAN_W, PAN_H, HORIZON, SUN_X } from './sky_paint.js';

// The colours below are the colours wanted on the screen. `lin` finds the linear value that the grade of render.js turns into them.
const aces = x => clamp((x * (2.51 * x + .03)) / (x * (2.43 * x + .59) + .14), 0, 1), TINT = [.8, .95, 1.22], LUM = [.2126, .7152, .0722];
const grade = c => { const L = c[0] * LUM[0] + c[1] * LUM[1] + c[2] * LUM[2], k = .42 * (1 - smooth(0, .16, L)); return c.map((v, i) => { let q = Math.pow(aces((v + (L * TINT[i] - v) * k) * .92), 1 / 2.2); q += (q * q * (3 - 2 * q) - q) * .28; return q; }); };
const memo = new Map(), lin = hex => { let c = memo.get(hex); if (c) return c; const T = [hex >> 16 & 255, hex >> 8 & 255, hex & 255].map(v => Math.max(.004, v / 255)); c = T.map(v => v ** 2.2); for (let n = 0; n < 60; n++) { const g = grade(c); c = c.map((v, i) => clamp(v * (T[i] / Math.max(1e-4, g[i])) ** 1.4, 1e-5, 6)); } memo.set(hex, c); return c; };
/** colour over time: [[t, hex]...] -> writes into a Vector3 */
const track = keys => { const K = keys.map(([t, h]) => [t, lin(h)]); return (t, v) => { let i = 0; while (i < K.length - 2 && t > K[i + 1][0]) i++; const [a, A] = K[i], [b, B] = K[i + 1], k = smooth(a, b, t), q = j => Math.exp(lerp(Math.log(A[j]), Math.log(B[j]), k)); return v.set(q(0), q(1), q(2)); }; };
const DAY = {
  uTop: track([[0, 0x070b18], [.16, 0x0b1434], [.32, 0x1d2748], [.48, 0x3f4b6c], [.64, 0x5f748e], [.82, 0x7a99b4], [1, 0x8fb3c9]]),
  uMid: track([[0, 0x0b1224], [.16, 0x162046], [.32, 0x3c3c60], [.48, 0x766c86], [.64, 0x9a98a2], [.82, 0xafbcc6], [1, 0xbdd2da]]),
  uLow: track([[0, 0x131c30], [.16, 0x283156], [.32, 0x76586e], [.48, 0xb68a80], [.64, 0xd2b08c], [.82, 0xe2cca6], [1, 0xe2dcc8]]),
  uSunC: track([[0, 0x151d32], [.2, 0x4a3c5a], [.32, 0xac6c62], [.48, 0xe0a474], [.64, 0xeac690], [.82, 0xecd8b0], [1, 0xf0dfba]]), // the sky round the sun
  uDisc: track([[0, 0xf09a60], [.42, 0xf8ae6c], [.6, 0xfcd898], [.8, 0xfef2cc], [1, 0xfffbe8]]),
  uDark: track([[0, 0x070a13], [.16, 0x0d1328], [.32, 0x1e2038], [.48, 0x33344a], [.64, 0x3e4454], [.82, 0x465058], [1, 0x4a5868]]), // near walls in the shade
  uLit: track([[0, 0x26304a], [.16, 0x263154], [.32, 0x54445e], [.48, 0xd89a72], [.64, 0xeabb86], [.82, 0xe8cfa4], [1, 0xf0dcb4]]), // near roofs that look at the sun
};
const VERT = `void main(){ gl_Position = vec4(position.xy, .99999, 1.); }`;
const FRAG = `
  uniform sampler2D uMap; uniform vec2 uRes, uOff; uniform float uS, uFlip, uT, uK, uSunY, uFire; uniform vec4 uSmoke[3]; uniform vec3 uTop, uMid, uLow, uSunC, uDisc, uDark, uLit, uWarm;
  float h1(vec2 p){ vec3 q=fract(vec3(p.xyx)*.1031); q+=dot(q,q.yzx+33.33); return fract((q.x+q.y)*q.z); }
  float vn(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.-2.*f); return mix(mix(h1(i),h1(i+vec2(1,0)),f.x),mix(h1(i+vec2(0,1)),h1(i+vec2(1,1)),f.x),f.y); }
  const float HZ = ${HORIZON.toFixed(1)}, SX = ${SUN_X.toFixed(1)};
  vec3 sky(vec2 p){
    float up = max(0., HZ-p.y), h = up/HZ; vec2 d = vec2(p.x-SX, p.y-uSunY); float side = exp(-pow(abs(d.x)/210.,2.));
    vec3 c = mix(uMid, uTop, smoothstep(.18,1.15,h)); vec3 lowC = mix(uLow, uSunC, side*.85); c = mix(lowC, c, smoothstep(-.12,.62-.12*side,h));
    float r = length(d*vec2(.8,1.)), halo = exp(-r/34.)*.55 + exp(-r/95.)*.28; c = mix(c, uSunC*1.04, clamp(halo,0.,1.)*uFire);
    // long thin clouds near the horizon, their undersides catch the light first
    float n = vn(vec2(p.x*.011+uT*.004, p.y*.15+3.))*.62 + vn(vec2(p.x*.034+uT*.007, p.y*.34+9.))*.38, band = smoothstep(.05,.2,h)*(1.-smoothstep(.5,1.05,h)), cl = smoothstep(.56,.8,n)*band;
    float n2 = vn(vec2(p.x*.011+uT*.004, (p.y+2.6)*.15+3.))*.62 + vn(vec2(p.x*.034+uT*.007, (p.y+2.6)*.34+9.))*.38, edge = clamp((n-n2)*7.+.35,0.,1.);
    c = mix(c, mix(mix(uMid,uTop,.45)*.86, mix(uLow,uSunC,.4+.6*side)*1.03, edge*smoothstep(.2,.45,uK)), cl*mix(.35,.62,smoothstep(.15,.4,uK)));
    return c;
  }
  void main(){
    vec2 f = floor(gl_FragCoord.xy); if (uFlip>.5) f.x = uRes.x-1.-f.x; vec2 px = vec2(f.x, uRes.y-1.-f.y)+uOff, p = (px+.5)/uS; // p: 540 = screen height, from the top left (mirrored districts: top right)
    ivec2 sz = textureSize(uMap,0); vec4 m = vec4(0.); int yy = int(px.y); if (yy>=0) m = texelFetch(uMap, ivec2(int(mod(px.x,float(sz.x))), min(yy,sz.y-1)), 0);
    float z = m.r, night = 1.-smoothstep(.12,.42,uK); vec3 c;
    bool water = m.b>.9; vec2 sd = vec2(p.x-SX, p.y-uSunY);
    if (z < .05) {
      c = sky(p);
      vec2 cell = floor(px/5.), o = floor(vec2(h1(cell+7.),h1(cell+19.))*5.); float s = h1(cell+3.); // stars: single texels, few, brighter towards the top
      if (s > .955 && px-cell*5. == o) { float b = pow(fract(s*431.7),3.), tw = .82+.18*sin(uT*(1.+b*2.)+s*900.), v = smoothstep(4.,46.,HZ-p.y); c += mix(vec3(.72,.82,1.),vec3(1.,.88,.72),step(.7,fract(s*77.)))*(.035+.42*b)*tw*v*(1.-smoothstep(.1,.36,uK-.12*b)); }
      float R = 10.5, r = length(sd), q = atan(sd.y,sd.x), ray = .55+.45*sin(q*9.+uT*.05)*sin(q*5.-uT*.034+1.3);
      c += uSunC*uFire*ray*exp(-max(0.,r-R)/17.)*smoothstep(R-1.,R+3.,r)*.2;
      c = mix(c, uDisc, (1.-smoothstep(R-.7,R+.5,r))*smoothstep(.27,.32,uK));
    } else if (water) {
      float dep = max(0.,p.y-HZ), rip = vn(vec2(p.x*.16, p.y*1.1+uT*.35))-.5; vec2 rp = vec2(p.x+rip*5., HZ-dep*1.25-1.+rip*5.); c = mix(sky(rp)*mix(.74,.86,uK), uDark, .1+.22*smoothstep(20.,160.,dep));
      float w = 7.+dep*.42, col = exp(-pow((p.x-SX+rip*8.)/w,2.)), sp = h1(floor(px*vec2(.5,1.))+floor(uT*2.6+h1(floor(px*vec2(.5,1.)))*9.)*13.);
      c += uDisc*uFire*col*(.12+.5*step(.7,sp))*(1.-smoothstep(16.,90.,dep)); c += mix(uSunC,uDisc,.5)*uFire*.22*step(.95,sp)*exp(-pow((p.x-SX)/130.,2.));
      c += vec3(.6,.72,1.)*night*.035*step(.93,sp); // the moon on the ripples
    } else {
      float lit = m.g, far = pow(1.-z,1.7), wave = .33+.24*z, sun = smoothstep(wave, wave+.15, uK), var = h1(floor(p/vec2(13.,7.)))-.5; vec3 tint = mix(vec3(1.), var>.18 ? vec3(1.12,.93,.84) : var<-.2 ? vec3(.86,.97,1.08) : vec3(1.), smoothstep(.2,.7,z));
      vec3 shade = uDark*(.7+lit*1.1)*(1.+var*.3)*tint, bright = uLit*(.4+.68*lit)*(1.+var*.22)*tint, haze = mix(mix(uLow,uMid,.45*smoothstep(.5,1.,uK)), uSunC, .8*exp(-pow(sd.x/150.,2.)))*mix(.7,.86,uK);
      c = mix(shade, bright, smoothstep(.36,.72,lit)*max(sun, .34*night)); // at night the moon draws the roofs very faintly
      c = mix(c, haze, clamp(far*mix(.5,.8,smoothstep(.1,.6,uK)),0.,.9));
      float on = m.b>.02 ? 1.-smoothstep(m.b*.5+.22, m.b*.5+.3, uK) : 0.; on *= .9+.1*sin(uT*1.3+m.b*300.);
      c = mix(c, uWarm*(.62+.75*fract(m.b*37.))*(1.-.35*far), on);
      c += uWarm*m.a*.2*(1.-smoothstep(.2,.55,uK))*(.4+.6*lit+.2);
    }
    for (int i=0;i<3;i++) { vec2 q = vec2(p.x-uSmoke[i].x, uSmoke[i].y-p.y); float w = 1.3+q.y*.15; if (q.y>0. && q.y<46. && uSmoke[i].x>0.) { // a thin plume over the works
      float n = vn(vec2(q.y*.11-uT*.42+uSmoke[i].x, q.x*.09)), e = (q.x-q.y*.42-(n-.5)*q.y*.34)/w; c = mix(c, mix(uDark*1.6, mix(uMid,uSunC,.55)*.92, smoothstep(.1,.6,uK)), exp(-e*e)*.55*(1.-q.y/46.)*smoothstep(0.,3.,q.y)*(.5+n)); } }
    gl_FragColor = vec4(c,1.);
  }`;

const right = new THREE.Vector3(1, 0, -1).normalize(), up = new THREE.Vector3().crossVectors(CAM_V, right).normalize();

export function createSky() {
  return {
    build(level) {
      const group = new THREE.Group(); if (level.index !== 6) return { group, update() {}, dispose() {} };
      const W = level.axis === 'W', U = { uMap: { value: null }, uRes: { value: new THREE.Vector2(1, 1) }, uSmoke: { value: [0, 1, 2].map(() => new THREE.Vector4()) }, uOff: { value: new THREE.Vector2() }, uS: { value: 1 }, uFlip: { value: W ? 1 : 0 }, uT: uniforms.uTime, uK: { value: 0 }, uSunY: { value: 200 }, uFire: { value: 0 }, uWarm: { value: new THREE.Vector3(...lin(0xf0b468)) } };
      for (const k in DAY) U[k] = { value: new THREE.Vector3() };
      const mat = new THREE.ShaderMaterial({ uniforms: U, vertexShader: VERT, fragmentShader: FRAG, depthWrite: false }), geo = new THREE.PlaneGeometry(2, 2), mesh = new THREE.Mesh(geo, mat); mesh.frustumCulled = false; mesh.renderOrder = -1000; group.add(mesh);
      // where the camera stands at the end of the dawn (main.js: 4.5 units towards the open side); there the picture sits exactly as composed
      const F = level.finale, home = new THREE.Vector3(F.x + (W ? -4.5 : -1.8), 0, F.z + (W ? -1.8 : -4.5)), size = new THREE.Vector2(), foc = new THREE.Vector3(); let tex = null, texH = 0, extra = 0;
      const paint = S => { tex?.dispose(); const c = paintCity(level.seed, S); tex = new THREE.DataTexture(c.data, c.w, c.h, THREE.RGBAFormat); tex.minFilter = tex.magFilter = THREE.NearestFilter; tex.wrapS = THREE.RepeatWrapping; tex.needsUpdate = true; U.uMap.value = tex; U.uSmoke.value.forEach((v, i) => v.set(...(c.smoke[i] || [-1, 0]), 0, 0)); };
      paint(1); // the usual size of a 1080 screen; painted again if the picture turns out to have another one
      mesh.onBeforeRender = (r, scene, cam) => {
        const rt = r.getRenderTarget(); if (rt) size.set(rt.width, rt.height); else r.getDrawingBufferSize(size); U.uRes.value.copy(size);
        const S = size.y / 540; if (texH !== size.y) { texH = size.y; if (Math.abs(S - U.uS.value) > .004) { U.uS.value = S; paint(S); } }
        foc.copy(cam.position).sub(home); const sx = foc.dot(right) * (W ? -1 : 1), sy = foc.dot(up); U.uOff.value.set(Math.round(clamp(sx * 2.4, -46, 46) * S), Math.round(clamp((sy - 55 * CAM_V.dot(up)) * -1.5, -26, 26) * S)); mat.uniformsNeedUpdate = true;
      };
      const set = sim => { const k = sim ? sim.dawn || 0 : 0, k1 = k + extra; U.uK.value = k; for (const n in DAY) DAY[n](k, U[n].value); U.uSunY.value = HORIZON + 13 - 50 * Math.pow(clamp((k1 - .27) / .73, 0, 1.3), .82); U.uFire.value = smooth(.24, .44, k); };
      set(null);
      return { group, update(dt, t, sim) { extra = sim && sim.phase === 'won' ? damp(extra, .22, .02, dt) : 0; set(sim); }, dispose() { tex?.dispose(); geo.dispose(); mat.dispose(); } };
    },
  };
}
