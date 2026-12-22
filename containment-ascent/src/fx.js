// Particles, combat effects, debris, fluid decals, pickups, projectiles, telegraphs. 6 draw calls, no lights of its own (rig.flash only).
import { THREE, CAM_V, TAU, clamp, lerp, smooth, RNG } from './shared.js';

const MAX_P = 900, MAX_MOTE = 170, MAX_NOW = 420, MAX_DEB = 160, MAX_DEC = 120, MAX_MARK = 150, MAX_ITEM = 90, MAX_LIGHT = 10;
const lin = hex => { const c = new THREE.Color(hex); return [c.r, c.g, c.b]; };
const rnd = Math.random, rr = (a, b) => a + (b - a) * rnd(), pick = a => a[(rnd() * a.length) | 0];

// ---- palettes (linear rgb) ----
const HOT = [2.6, 1.35, .42], STEEL = [2.7, 1.75, .62], ELEC = [1.5, 2.0, 2.7], HEAL = [.5, 1.25, .62], AMBER = [1.7, .85, .22], ACID = [.42, .52, .12];
const DUST = lin(0x8d877c), CHIP = lin(0x777b7e), WATER = lin(0x8fb0b2), CLOTH = lin(0x4c5258), BLOOD = lin(0x6a1712), STEAM = lin(0x9aa6ac);
const GORE = {
  subject: { flesh: [0x6a3a34, 0x4e2a28, 0x84706a, 0x40242a].map(lin), bone: lin(0x9c9588), fluid: [0x5e1710, 0x4a120e].map(lin), lum: 0, h: 1.05, n: 22, s: 1.22, vars: [0, 0, 0, 0, 1, 1, 1, 2, 2, 3, 3, 3, 6] },
  vermin: { flesh: [0x5e3434, 0x40292c, 0x6e463e].map(lin), bone: lin(0x9a8a74), fluid: [0x64101c, 0x4e0e18].map(lin), lum: 0, h: .3, n: 14, s: .86, vars: [0, 0, 0, 1, 2, 3, 5] },
  amorph: { flesh: [0x3a7a68, 0x2c5e56, 0x74386a, 0x4a8a70].map(lin), bone: lin(0x8a5a86), fluid: [0x1f6a58, 0x5c1f4e, 0x1c5a50].map(lin), lum: .2, h: .5, n: 17, s: 1.1, vars: [4, 4, 4, 0, 2] },
  boss0: { flesh: [0x784238, 0x56302a, 0x8a7060, 0x4e565e].map(lin), bone: lin(0x9c9588), fluid: [0x5e1710, 0x46100e, 0x5e1710].map(lin), lum: 0, h: 1.5, n: 30, s: 1.55, vars: [0, 0, 0, 0, 1, 1, 2, 2, 3, 3, 5, 6] },
  boss1: { flesh: [0x7c3a44, 0x74386a, 0x5a2a34, 0x3a7a68].map(lin), bone: lin(0xa89080), fluid: [0x64101c, 0x5c1f4e, 0x1f6a58].map(lin), lum: .1, h: 1.4, n: 30, s: 1.5, vars: [0, 4, 4, 1, 3, 5, 6] },
  boss2: { flesh: [0x6a3430, 0x5a6268, 0x7c4a3a, 0x49525a].map(lin), bone: lin(0x9c9588), fluid: [0x5e1710, 0x2a2420, 0x50303a].map(lin), lum: 0, h: 1.5, n: 30, s: 1.5, vars: [0, 0, 0, 5, 5, 1, 2, 2, 3, 6] },
};

// ---- small instanced helpers ----
/** one interleaved dynamic instance buffer; `n` instances written per frame, only that range is uploaded */
function makeBatch(geo, cap, names, mat, order) {
  const stride = names.length * 4, data = new Float32Array(cap * stride), buf = new THREE.InstancedInterleavedBuffer(data, stride, 1);
  buf.setUsage(THREE.DynamicDrawUsage); names.forEach((n, i) => geo.setAttribute(n, new THREE.InterleavedBufferAttribute(buf, 4, i * 4)));
  geo.instanceCount = 0; const mesh = new THREE.Mesh(geo, mat); mesh.frustumCulled = false; mesh.renderOrder = order; mesh.matrixAutoUpdate = false;
  const range = { start: 0, count: 0 };
  return { mesh, data, stride, cap, n: 0, commit() { geo.instanceCount = this.n; mesh.visible = this.n > 0; if (this.n) { range.count = this.n * stride; buf.updateRanges.length = 0; buf.updateRanges.push(range); buf.needsUpdate = true; } } };
}
function quadGeo(flat) {
  const g = new THREE.InstancedBufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(flat ? [-1, 0, -1, -1, 0, 1, 1, 0, 1, 1, 0, -1] : [-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3));
  if (flat) g.setAttribute('normal', new THREE.Float32BufferAttribute([0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0], 3));
  g.setIndex([0, 1, 2, 0, 2, 3]); return g;
}
const PREMULT = { transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendEquation: THREE.AddEquation, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor };
const HASH = `float h21(vec2 p){ vec3 q=fract(vec3(p.xyx)*.1031); q+=dot(q,q.yzx+33.33); return fract((q.x+q.y)*q.z); }
 float vn(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); return mix(mix(h21(i),h21(i+vec2(1,0)),f.x),mix(h21(i+vec2(0,1)),h21(i+vec2(1,1)),f.x),f.y); }`;

// Particle quads. a: pos, width(m) | b: axis (world vector, full length), shape + seed fraction | c: PREMULTIPLIED rgb, alpha (0 = additive)
// shape 0 pixel-snapped square, 1 streak (bright at +axis end), 2 stippled puff, 3 plus-shaped glint, 4 vertical light sliver, 5 even line
const SPRITE_VS = `attribute vec4 a,b,c; uniform vec2 uRes; varying vec2 vQ; varying vec4 vC; varying float vS,vSeed; varying vec2 vPx;
 void main(){ vC=c; vS=floor(b.w+.001); vSeed=fract(b.w)*97.; vec4 mv=viewMatrix*vec4(a.xyz,1.); mv.z+=.12;
  float tx=2./(projectionMatrix[1][1]*uRes.y); vec2 q=position.xy; vQ=q;
  if (vS<.5 || (vS>1.5 && vS<3.5)) {
    float n=max(1.,floor(a.w/tx+.5)); if (vS>2.5) n=floor(n*.5)*2.+1.; vPx=vec2(n);
    vec4 p=projectionMatrix*mv; vec2 s=(p.xy*.5+.5)*uRes; s=floor(s-n*.5+.5)+(q*.5+.5)*n; p.xy=(s/uRes)*2.-1.; gl_Position=p;
  } else {
    vec2 ax=(viewMatrix*vec4(b.xyz,0.)).xy; float L=length(ax), w=max(a.w,tx*1.15); vec2 d=L>1e-4?ax/L:vec2(1.,0.); L=max(L,w);
    mv.xy+=d*q.x*L*.5+vec2(-d.y,d.x)*q.y*w*.5; vPx=vec2(L,w)/tx; gl_Position=projectionMatrix*mv;
  } }`;
const SPRITE_FS = `varying vec2 vQ,vPx; varying vec4 vC; varying float vS,vSeed; ${HASH}
 void main(){ float k=1.;
  if (vS>.5 && vS<1.5) { float u=vQ.x*.5+.5; if (abs(vQ.y)>max(.35+.65*u, 1.6/vPx.y)) discard; k=u*u*.9+.1; }
  else if (vS>1.5 && vS<2.5) { float r=length(vQ), an=atan(vQ.y,vQ.x); r*=1.+.22*sin(an*3.+vSeed)+.14*sin(an*5.-vSeed*2.); if (r>1.) discard;
    vec2 px=floor((vQ*.5+.5)*vPx); float d=(1.-r*r)*vC.a*1.5*(.55+.9*vn(px*.33+vSeed)); if (d<.12+.5*h21(px+vSeed)) discard; float al=d>.5?.5:.36; gl_FragColor=vec4(vC.rgb*al,al); return; }
  else if (vS>2.5 && vS<3.5) { vec2 px=abs(floor((vQ*.5+.5)*vPx)-floor(vPx*.5)); if (min(px.x,px.y)>.5) discard; k=1.-(px.x+px.y)/(vPx.x*.5+.5); k*=k; }
  else if (vS>3.5 && vS<4.5) { float u=vQ.x*.5+.5; k=(1.-u)*(1.-u)*smoothstep(1.,.2,abs(vQ.y)); }
  gl_FragColor=vC*k; }`;

// Ground marks. a: pos, rot | b: half x, half z, type, p | c: rgb, alpha | d: slope x, slope z, extra, seed
// type 0 circle telegraph, 1 lane telegraph, 2 eroding ring, 3 soft contact shadow, 4 key ring, 5 stippled dust ring
const MARK_VS = `attribute vec4 a,b,c,d; uniform vec3 uV; varying vec2 vL,vW; varying vec4 vB,vC; varying vec2 vE;
 void main(){ vec2 l=position.xz*b.xy; float s=sin(a.w),k=cos(a.w); vec2 w=vec2(l.x*k+l.y*s,-l.x*s+l.y*k); vec3 p=a.xyz+vec3(w.x,dot(w,d.xy),w.y);
  p+=uV*(dot(d.xy,d.xy)>1e-4?.26:.07); vL=l; vW=p.xz; vB=b; vC=c; vE=d.zw; gl_Position=projectionMatrix*viewMatrix*vec4(p,1.); }`;
const MARK_FS = `varying vec2 vL,vW; varying vec4 vB,vC; varying vec2 vE; ${HASH}
 void main(){ float t=floor(vB.z+.5), p=vB.w, r=length(vL), R=vB.x; vec3 col=vC.rgb; float al=0., worn=vn(vW*7.+vE.y)*.6+vn(vW*17.)*.4;
  if (t<.5) { R-=.06; float ring=step(abs(r-R),.055)*step(.3,worn); float an=atan(vL.y,vL.x), seg=step(fract(an*24./6.28318),.55); float tick=step(abs(r-R+.17),.045)*seg*step(.32,worn);
    float in1=step(r,R*p), st=step(fract((vL.x+vL.y)*1.9),.42); float front=step(abs(r-R*p),.04)*step(r,R-.2);
    al=max(ring*.95,tick*.6); al=max(al,in1*st*step(r,R-.24)*step(.36,worn)*.55); al=max(al,front*.8); al=max(al,step(r,R)*.10); col*=mix(.42,1.,clamp(ring+tick*.7+front,0.,1.));
  } else if (t<1.5) { float len=vB.y, x=abs(vL.x), z=vL.y+len; float edge=step(R-.09,x)*step(.33,worn); float ch=fract((z+x*.75)*.62), on=step(z+x*.75,p*2.*len);
    float chev=step(ch,.34)*step(x,R-.22)*step(.33,worn); al=max(edge*.9,chev*mix(.22,.8,on)); al=max(al,.08+.07*on); al*=smoothstep(0.,.5,z)*step(z,2.*len);
    float cap=step(2.*len-.09,z); al=max(al,cap*.9*step(.3,worn)); col*=mix(mix(.2,.46,on),1.,clamp(edge+cap,0.,1.));
  } else if (t<2.5) { float w=vE.x*(1.-p*.6), q=abs(r-(R-vE.x)); al=step(q,w)*step(p*p*.6+.27,worn+.14*(1.-q/w))*vC.a; gl_FragColor=vec4(col*al,al*.35); return; }
  else if (t<3.5) { al=smoothstep(1.,.35,r/R)*vC.a; }
  else if (t<4.5) { float an=atan(vL.y,vL.x)+p; float g=step(abs(r-R+.05),.03)*step(fract(an*3./6.28318),.72)+step(abs(r-R+.17),.03)*step(fract(-an*8./6.28318),.3); al=min(g,1.)*vC.a; gl_FragColor=vec4(col*al,al*.3); return; }
  else { float w=vE.x, q=1.-abs(r-(R-w))/w; if (q<0.) discard; vec2 px=floor(gl_FragCoord.xy); al=step(h21(px+vE.y),q*(1.-p)*(.35+worn)*1.1)*vC.a; }
  if (al<.01) discard; gl_FragColor=vec4(col*al,al); }`;

const ARC_VS = `attribute vec3 u; varying vec3 vU; uniform vec3 uV; void main(){ vU=u; gl_Position=projectionMatrix*viewMatrix*vec4(position+uV*.35,1.); }`;
const ARC_FS = `varying vec3 vU; void main(){ float x=vU.x, a=vU.y; float life=1.-a; if (life<=0.) discard;
  float edge=smoothstep(.80,.88,x)*life; float body=x*x*x*x*life*life*.42; float lead=pow(life,14.)*smoothstep(.1,.6,x)*.7;
  float k=edge+body*.8+lead; k=floor(k*7.+.35)/7.; if (k<=0.) discard;
  vec3 c=mix(vec3(1.2,.36,.07),vec3(2.6,1.6,.7),clamp(edge*life*1.15+lead,0.,1.)); float al=min(k,1.)*(.8+.2*vU.z); gl_FragColor=vec4(c*al,al*.6); }`;

// ---- splat atlas: 4x2 cells, rgb = world-space bump normal (x,z,y), a = fluid height ----
const CELL = 128;
function splatAtlas() {
  const W = CELL * 4, H = CELL * 2, px = new Uint8Array(W * H * 4), R = new RNG(9137), f = new Float32Array(CELL * CELL);
  for (let c = 0; c < 8; c++) {
    const B = []; // blobs [x,y,r] in -1..1
    if (c < 4) { // body + fingers thrown outward + satellites
      for (let i = 0; i < 6; i++) { const a = R.range(0, TAU), d = R.range(0, .24); B.push([Math.cos(a) * d, Math.sin(a) * d, R.range(.16, .30)]); }
      const n = R.int(6, 9); for (let i = 0; i < n; i++) { const a = i / n * TAU + R.range(-.3, .3), L = R.range(.42, .86); let r = R.range(.07, .12); for (let d = .22; d < L; d += .07) { B.push([Math.cos(a) * d, Math.sin(a) * d, r]); r *= .86; } B.push([Math.cos(a) * L, Math.sin(a) * L, R.range(.055, .11)]); }
      for (let i = 0; i < 5; i++) { const a = R.range(0, TAU), d = R.range(.6, .9); B.push([Math.cos(a) * d, Math.sin(a) * d, R.range(.03, .065)]); }
    } else if (c === 4) for (let i = 0; i < 20; i++) { const a = R.range(0, TAU), d = Math.sqrt(R.next()) * .85; B.push([Math.cos(a) * d, Math.sin(a) * d, R.range(.04, .13)]); }
    else if (c === 5) { for (let i = 0; i < 26; i++) { const u = R.next(); B.push([lerp(-.8, .88, u), R.range(-.2, .2) * (1 - u * .6), lerp(.17, .045, u)]); } } // directional smear along +x
    else if (c === 6) for (let i = 0; i < 15; i++) { const a = R.range(0, TAU), d = R.range(0, .55); B.push([Math.cos(a) * d, Math.sin(a) * d, R.range(.13, .3)]); }
    if (c === 7) { // radial fracture
      f.fill(0); const line = (x, y, a, L, w) => { for (let d = 0; d < L; d += .012) { a += R.range(-.13, .13); x += Math.cos(a) * .012; y += Math.sin(a) * .012; const ww = w * (1 - d / L) + .007, i0 = Math.round((x * .5 + .5) * CELL), j0 = Math.round((y * .5 + .5) * CELL); for (let j = -3; j <= 3; j++) for (let i = -3; i <= 3; i++) { const X = i0 + i, Y = j0 + j; if (X < 1 || Y < 1 || X > CELL - 2 || Y > CELL - 2) continue; const q = Math.hypot((X / CELL) * 2 - 1 - x, (Y / CELL) * 2 - 1 - y); f[X + Y * CELL] = Math.max(f[X + Y * CELL], clamp(1.4 - q / ww, 0, 1)); } if (w > .012 && R.chance(.035)) line(x, y, a + R.range(.5, 1) * (R.chance(.5) ? 1 : -1), (L - d) * .6, w * .6); } };
      for (let i = 0; i < 9; i++) { const a = i / 9 * TAU + R.range(-.25, .25), q = R.range(.04, .2); line(Math.cos(a) * q, Math.sin(a) * q, a, R.range(.35, .78), .021); };
    } else for (let j = 0; j < CELL; j++) for (let i = 0; i < CELL; i++) {
      const x = (i + .5) / CELL * 2 - 1, y = (j + .5) / CELL * 2 - 1; let s = 0; for (const b of B) { const q = ((x - b[0]) ** 2 + (y - b[1]) ** 2) / (b[2] * b[2]); if (q < 6) s += Math.exp(-q * 1.4); }
      f[i + j * CELL] = clamp((s - .28) * .9, 0, 1) * (Math.max(Math.abs(x), Math.abs(y)) > .97 ? 0 : 1);
    }
    const g = (i, j) => f[clamp(i, 0, CELL - 1) + clamp(j, 0, CELL - 1) * CELL], ox = (c % 4) * CELL, oy = (c >> 2) * CELL;
    for (let j = 0; j < CELL; j++) for (let i = 0; i < CELL; i++) { const nx = (g(i - 2, j) - g(i + 2, j)) * 1.1, nz = (g(i, j - 2) - g(i, j + 2)) * 1.1, l = 1 / Math.hypot(nx, nz, 1), k = ((oy + j) * W + ox + i) * 4; px[k] = (nx * l * .5 + .5) * 255; px[k + 1] = (nz * l * .5 + .5) * 255; px[k + 2] = l * 255; px[k + 3] = g(i, j) * 255; }
  }
  const t = new THREE.DataTexture(px, W, H, THREE.RGBAFormat); t.minFilter = t.magFilter = THREE.LinearFilter; t.needsUpdate = true; return t;
}
function decalMaterial(tex) {
  const m = new THREE.MeshStandardMaterial({ roughness: .34, metalness: 0, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
  m.onBeforeCompile = sh => {
    sh.uniforms.tS = { value: tex }; sh.uniforms.uV = { value: CAM_V };
    // a: pos, rot | b: half x, half z, cell, dry 0..1 | c: rgb, luminance | d: slope x, slope z
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 a,b,c,d; uniform vec3 uV; varying vec2 vSu; varying vec4 vSc; varying vec3 vSr;')
      .replace('#include <begin_vertex>', `vec3 transformed; { float s=sin(a.w),k=cos(a.w); vec2 l=position.xz*b.xy; vec2 w=vec2(l.x*k+l.y*s,-l.x*s+l.y*k);
        transformed=a.xyz+vec3(w.x,dot(w,d.xy)+.012,w.y)+uV*(dot(d.xy,d.xy)>1e-4?.22:.02); vSu=(vec2(mod(b.z,4.),floor(b.z/4.))+(position.xz*.5+.5)*.98+.01)/vec2(4.,2.); vSc=c; vSr=vec3(s,k,b.w); }`);
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nuniform sampler2D tS; varying vec2 vSu; varying vec4 vSc; varying vec3 vSr; vec4 sp;')
      .replace('#include <color_fragment>', `sp=texture2D(tS,vSu); { float th=.05+vSr.z*.95; float e=smoothstep(th,th+.09,sp.a); if (e<.02) discard; diffuseColor.a=e*.94; diffuseColor.rgb=vSc.rgb*mix(.55,1.15,smoothstep(th,.75,sp.a)); }`)
      .replace('#include <normal_fragment_maps>', `{ vec2 q=sp.xy*2.-1.; vec3 nw=normalize(vec3(q.x*vSr.y+q.y*vSr.x, sp.z, -q.x*vSr.x+q.y*vSr.y)); normal=normalize((viewMatrix*vec4(nw,0.)).xyz); }`)
      .replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance += vSc.rgb*vSc.a*(.35+.65*sp.a);')
      .replace('#include <aomap_fragment>', 'reflectedLight.directSpecular=min(max(reflectedLight.directSpecular-.3,0.)*.4,vec3(.3));'); // only crisp wet glints
  };
  m.customProgramCacheKey = () => 'fxdecal'; return m;
}

// ---- multi-variant instanced geometry: every vertex knows its variant, others collapse ----
class Variants {
  constructor() { this.P = []; this.C = []; this.V = []; this.E = []; }
  /** add flat-shaded triangles of `geo`; fn(vertex) deforms, col(faceIndex, ny) -> [r,g,b] multiplier, em = emissive amount */
  add(v, geo, { col = [1, 1, 1], em = 0, pos = [0, 0, 0], rot = [0, 0, 0], scale = [1, 1, 1], fn = null, vary = 0 } = {}) {
    const g = geo.index ? geo.toNonIndexed() : geo, pa = g.attributes.position, m = new THREE.Matrix4().compose(new THREE.Vector3(...pos), new THREE.Quaternion().setFromEuler(new THREE.Euler(...rot)), new THREE.Vector3(...scale)), p = new THREE.Vector3();
    for (let i = 0; i < pa.count; i++) {
      p.fromBufferAttribute(pa, i); if (fn) fn(p); p.applyMatrix4(m); this.P.push(p.x, p.y, p.z);
      const f = (i / 3) | 0, h = Math.sin(f * 12.9898 + v * 78.2) * 43758.5453, q = 1 + vary * ((h - Math.floor(h)) * 2 - 1), c = typeof col === 'function' ? col(f, h - Math.floor(h)) : col; this.C.push(c[0] * q, c[1] * q, c[2] * q); this.V.push(v); this.E.push(em);
    }
    if (g !== geo) g.dispose(); geo.dispose(); return this;
  }
  build() { const g = new THREE.BufferGeometry(), F = THREE.Float32BufferAttribute; g.setAttribute('position', new F(this.P, 3)); g.setAttribute('color', new F(this.C, 3)); g.setAttribute('aVar', new F(this.V, 1)); g.setAttribute('aEm', new F(this.E, 1)); g.computeVertexNormals(); return g; }
}
function variantMesh(geo, cap, matOpts, key) {
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, ...matOpts });
  mat.onBeforeCompile = sh => {
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute float aVar,aEm; attribute vec2 iVar; varying float vEm;').replace('#include <begin_vertex>', 'vec3 transformed = abs(aVar-iVar.x)<.5 ? position : vec3(0.); vEm = aEm+iVar.y;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vEm;').replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance += vColor.rgb*vEm;');
  };
  mat.customProgramCacheKey = () => 'fx' + key;
  const mesh = new THREE.InstancedMesh(geo, mat, cap), iv = new THREE.InstancedBufferAttribute(new Float32Array(cap * 2), 2); geo.setAttribute('iVar', iv);
  mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(cap * 3).fill(1), 3); mesh.frustumCulled = false; mesh.receiveShadow = true; mesh.count = 0; mesh.visible = false;
  const all = [mesh.instanceMatrix, mesh.instanceColor, iv], ranges = all.map(a => { a.setUsage(THREE.DynamicDrawUsage); return { start: 0, count: 0 }; });
  return { mesh, M: mesh.instanceMatrix.array, C: mesh.instanceColor.array, V: iv.array, commit(n) { mesh.count = n; mesh.visible = n > 0; if (n) all.forEach((a, i) => { ranges[i].count = n * a.itemSize; a.updateRanges.length = 0; a.updateRanges.push(ranges[i]); a.needsUpdate = true; }); } };
}
const lump = (k, s) => p => { const n = Math.sin(p.x * 9.1 * k + s) * Math.cos(p.z * 7.7 * k + s * 2) + Math.sin(p.y * 8.3 * k + s * 3); p.multiplyScalar(1 + n * .2); };
function debrisGeo() { // ~1 unit long, colours are multipliers of the instance colour
  const V = new Variants(), meat = (f, h) => h > .74 ? [1.9, 1.7, 1.45] : h < .3 ? [.5, .42, .42] : [1, 1, 1];
  V.add(0, new THREE.IcosahedronGeometry(.5, 1), { fn: lump(1.25, 1.3), col: meat, vary: .2, scale: [1.05, .7, .85] }).add(0, new THREE.CylinderGeometry(.09, .11, .36, 5), { pos: [.52, .1, .06], rot: [0, 0, -1.25], col: [2.3, 2.7, 2.5], vary: .1 }); // torn chunk with a bone stub
  V.add(6, new THREE.CylinderGeometry(.07, .1, .8, 5), { pos: [0, .12, 0], rot: [0, 0, Math.PI / 2], vary: .2 }); const RIB = [[.42, .5], [.5, .3], [.36, .46]];
  for (let i = 0; i < 3; i++) for (const s of [0, 1]) { const L = RIB[i][s], z = s ? 1 : -1, x0 = -.28 + i * .26; for (let q = 0; q < 3; q++) { const u = (q + .5) / 3; V.add(6, new THREE.BoxGeometry(.08 - q * .012, .07, L / 3 + .05), { pos: [x0 + u * u * .26, .14 + .2 * Math.sin(u * 2.5) - .1 * u, z * L * u], rot: [z * -(.75 - u * 1.7), z * u * .8, 0], vary: .14, col: q ? [1, 1, 1] : [.6, .3, .28] }); } } // rib cage
  for (const s of [-1, 1]) V.add(1, new THREE.CylinderGeometry(.07, .09, .5, 5), { pos: [s * .22, .035 - .0, 0], rot: [0, 0, Math.PI / 2 + s * .32], vary: .12 }); // bent bone + knuckles
  V.add(1, new THREE.IcosahedronGeometry(.15, 0), { pos: [-.47, -.05, 0], vary: .15 }).add(1, new THREE.IcosahedronGeometry(.12, 0), { pos: [.47, -.05, .03], vary: .15 });
  V.add(2, new THREE.BoxGeometry(.95, .13, .62, 5, 1, 4), { fn: p => { const e = Math.abs(p.x) > .4 || Math.abs(p.z) > .3 ? 1 : 0; p.y += .13 * Math.cos(p.x * 4) * (1 + p.z) + .09 * Math.sin(p.x * 11 + p.z * 9) - .06; p.z *= 1 + .3 * Math.sin(p.x * 5 + 1) + e * .22 * Math.sin(p.x * 23); p.x *= 1 + e * .16 * Math.sin(p.z * 19); }, col: meat, vary: .18 }); // hide flap
  V.add(3, new THREE.CylinderGeometry(.13, .2, .6, 6), { pos: [-.16, 0, 0], rot: [0, 0, Math.PI / 2], vary: .15 }).add(3, new THREE.CylinderGeometry(.07, .15, .42, 6), { pos: [.25, .09, 0], rot: [0, 0, -Math.PI / 2 + .55], vary: .15 }); // limb stump
  V.add(3, new THREE.CylinderGeometry(.15, .15, .05, 6), { pos: [-.47, 0, 0], rot: [0, 0, Math.PI / 2], col: [.45, .22, .2] }).add(3, new THREE.CylinderGeometry(.06, .06, .12, 5), { pos: [-.52, .01, 0], rot: [0, 0, Math.PI / 2], col: [2.1, 2.3, 2.1] });
  for (let i = -1; i < 2; i++) V.add(3, new THREE.ConeGeometry(.045, .26, 4), { pos: [.52, .2 - Math.abs(i) * .03, i * .08], rot: [0, i * -.3, -Math.PI / 2 - .3], col: [1.5, 1.5, 1.3] });
  V.add(4, new THREE.IcosahedronGeometry(.5, 1), { fn: lump(.8, 2.1), scale: [1, .62, .95], vary: .1 }); // ooze lump
  V.add(5, new THREE.ConeGeometry(.5, .3, 6, 1), { scale: [1.1, 1, .7], vary: .22 }).add(5, new THREE.ConeGeometry(.5, .06, 6, 1), { scale: [1.05, 1, .68], pos: [0, -.15, 0], rot: [Math.PI, 0, 0], col: [.35, .3, .3] }); // carapace / armour scale
  return V.build();
}
const HALF_T = [.32, .1, .14, .16, .3, .15, .2];
function itemGeo() { // true size, absolute colours
  const V = new Variants(), L = lin, B = (w, h, d) => new THREE.BoxGeometry(w, h, d), Cy = (a, b, h, n) => new THREE.CylinderGeometry(a, b, h, n);
  // 0 credit chit: thick octagonal token, bright rim, dark core with a bar
  V.add(0, Cy(.17, .17, .075, 8), { rot: [Math.PI / 2, 0, 0], col: L(0xc08a34), em: .16 }); for (const s of [1, -1]) V.add(0, Cy(.105, .105, .02, 8), { pos: [0, 0, .035 * s], rot: [Math.PI / 2, 0, 0], col: L(0x5a3a14) }).add(0, B(.055, .15, .03), { pos: [0, 0, .042 * s], col: L(0xffc860), em: .75 });
  // 1 salvage: snapped circuit board with lit teal traces and a chip
  V.add(1, B(.44, .06, .34), { fn: p => { if (p.x > 0) p.x += p.z * .4; }, col: L(0x35645a), vary: .08 }).add(1, B(.13, .08, .13), { pos: [-.02, .06, .02], scale: [1.35, 1, 1.35], col: L(0x1b2126) }).add(1, B(.09, .02, .09), { pos: [-.02, .11, .02], col: L(0x4fd8c4), em: 1.0 });
  for (const [x, z, w, d] of [[-.17, 0, .045, .26], [.12, -.12, .16, .045]]) V.add(1, B(w, .02, d), { pos: [x, .03, z], col: L(0x4fc8b8), em: .85 }); V.add(1, Cy(.03, .03, .1, 6), { pos: [.17, .06, .06], col: L(0xb08a4a) });
  // 2 medical injector: pale body, green vial, red cross plate
  V.add(2, B(.2, .3, .14), { col: L(0xb4b2a6), vary: .04 }).add(2, Cy(.05, .05, .2, 6), { pos: [0, .24, 0], col: L(0x58c87a), em: .7 }).add(2, B(.17, .045, .12), { pos: [0, .36, 0], col: L(0x6c7274) }).add(2, Cy(.018, .03, .16, 5), { pos: [0, -.23, 0], col: L(0xa0a6a8) });
  for (const s of [1, -1]) V.add(2, B(.15, .055, .02), { pos: [0, 0, .075 * s], col: L(0xa8302a), em: .35 }).add(2, B(.055, .15, .02), { pos: [0, 0, .075 * s], col: L(0xa8302a), em: .35 });
  // 3 access card
  V.add(3, B(.62, .42, .05), { col: L(0xb9b3a2), vary: .03 }).add(3, B(.64, .1, .062), { pos: [0, .13, 0], col: L(0xc8812c), em: .55 });
  for (const s of [1, -1]) V.add(3, B(.15, .17, .02), { pos: [-.18, -.06, .026 * s], col: L(0x2c3a46) }).add(3, B(.1, .09, .02), { pos: [.2, -.04, .028 * s], col: L(0x9fdcff), em: .9 }).add(3, B(.12, .03, .02), { pos: [0, -.02, .026 * s], col: L(0x4a5258) }).add(3, B(.12, .03, .02), { pos: [0, -.1, .026 * s], col: L(0x4a5258) });
  V.add(3, B(.14, .06, .07), { pos: [0, .24, 0], col: L(0x4c545a) });
  // 4 acid glob
  V.add(4, new THREE.IcosahedronGeometry(1, 1), { fn: lump(.5, .7), col: L(0x7e8c38), vary: .25, em: .16 });
  return V.build();
}

// particle record: 0-2 pos, 3-5 vel, 6 life, 7 life0, 8 size, 9-11 rgb, 12 alpha, 13 kind, 14 floor y, 15 seed, 16 gravity, 17 drag, 18 bounce, 19 streak s, 20 self-lum, 21 growth/s
const PS = 22, SPARK = 0, EMBER = 1, SPECK = 2, PUFF = 3, GLINT = 4, GLOW = 5, DRIP = 6, GOO = 7;
// debris record: 0-2 pos, 3-5 vel, 6-8 euler, 9-11 spin, 12-14 scale, 15 variant, 16 life, 17-20 clamp rect, 21-23 rgb, 24 lum, 25 floor y, 26 settled, 27 shrink 1..0
const DS = 28;
// decal: 0-2 pos, 3 rot, 4 half x, 5 half z, 6 cell, 7 age(neg = delay), 8 life, 9-11 rgb, 12 lum, 13-14 slope
const CS = 15;
// ring: 0-2 pos, 3 type, 4 radius, 5 age, 6 dur, 7 thickness, 8-10 rgb, 11 alpha, 12-13 slope, 14 seed, 15 start radius fraction
const RS = 16;

export function createFx(scene, rig) {
  const group = new THREE.Group(); group.name = 'fx'; scene.add(group);
  const atlas = splatAtlas(), uRes = { value: new THREE.Vector2(960, 540) }, uV = { value: CAM_V }, vp = new THREE.Vector4();
  const matS = new THREE.ShaderMaterial({ ...PREMULT, vertexShader: SPRITE_VS, fragmentShader: SPRITE_FS, uniforms: { uRes } });
  const matM = new THREE.ShaderMaterial({ ...PREMULT, vertexShader: MARK_VS, fragmentShader: MARK_FS, uniforms: { uV } });
  const matA = new THREE.ShaderMaterial({ ...PREMULT, side: THREE.DoubleSide, vertexShader: ARC_VS, fragmentShader: ARC_FS, uniforms: { uV } });
  const matD = decalMaterial(atlas);
  const S = makeBatch(quadGeo(false), MAX_P + MAX_MOTE + MAX_NOW, ['a', 'b', 'c'], matS, 9), M = makeBatch(quadGeo(true), MAX_MARK, ['a', 'b', 'c', 'd'], matM, 3), D = makeBatch(quadGeo(true), MAX_DEC, ['a', 'b', 'c', 'd'], matD, 2);
  S.mesh.onBeforeRender = r => { r.getCurrentViewport(vp); uRes.value.set(vp.z, vp.w); }; D.mesh.receiveShadow = true;
  const deb = variantMesh(debrisGeo(), MAX_DEB, { roughness: .62, metalness: 0 }, 'debris'), item = variantMesh(itemGeo(), MAX_ITEM, { roughness: .6, metalness: .15 }, 'item');
  // blade ribbon
  const TR = 26, SUB = 4, RV = TR * SUB * 2, arcG = new THREE.BufferGeometry(), arcP = new Float32Array(RV * 3), arcU = new Float32Array(RV * 3), arcI = [];
  for (let i = 0; i < TR * SUB - 1; i++) arcI.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2);
  const aP = new THREE.BufferAttribute(arcP, 3), aU = new THREE.BufferAttribute(arcU, 3); aP.setUsage(THREE.DynamicDrawUsage); aU.setUsage(THREE.DynamicDrawUsage);
  arcG.setAttribute('position', aP); arcG.setAttribute('u', aU); arcG.setIndex(arcI); const arc = new THREE.Mesh(arcG, matA); arc.frustumCulled = false; arc.renderOrder = 8; arc.visible = false; arc.matrixAutoUpdate = false;
  group.add(D.mesh, M.mesh, deb.mesh, item.mesh, arc, S.mesh);

  // ---- state ----
  const P = new Float32Array(MAX_P * PS), B = new Float32Array(MAX_DEB * DS), C = new Float32Array(MAX_DEC * CS), Q = new Float32Array(48 * RS), O = new Float32Array(MAX_MOTE * 9); // motes: pos, vel, life, life0, seed
  let nP = 0, nB = 0, nC = 0, nQ = 0, curP = 0, curC = 0, curQ = 0, clock = 0, level = null, fx0 = 0, fy0 = 0, fz0 = 0;
  const LT = new Float32Array(MAX_LIGHT * 7); let nL = 0; const amb = [.1, .1, .12], out = [0, 0, 0];
  const trail = new Float32Array(TR * 8); let trN = 0, trHead = 0, trSeg = 0; // base, tip, time, seg
  let combo = 1, specks = 0, lastFlash = -9, emF = 0, emD = 0, emSaw = 0, emA = 0, bossKill = -9, playerBoss = 0, dyT = .12;
  const stars = Array.from({ length: 10 }, () => ({ t: 1, d: .07, x: 0, y: 0, z: 0, s: 1, seed: 0, c: HOT })); let starI = 0;
  const bolts = Array.from({ length: 18 }, () => ({ t: 0, x0: 0, y0: 0, z0: 0, x1: 0, y1: 0, z1: 0, j: .2 })); let boltI = 0;
  const jobs = Array.from({ length: 16 }, () => ({ on: false, t: 0, dur: 0, kind: 0, x: 0, y: 0, z: 0, a: 0, r: 0, k: '', dx: 0, dz: 0, acc: 0 })); // timed emitters
  let sources = [], fires = [], vents = [], plateT = [], flooded = false;

  const floorAt = (x, z, fb) => { if (!level) return fb; const s = level._ly; level._ly = fb || 1e-6; const y = level.floorY(x, z); level._ly = s; return y; };
  const slope = [0, 0]; const slopeAt = (x, z) => { slope[0] = slope[1] = 0; const c = level && level.zoneAt(x, z); if (c && c.axis) { if (c.axis === 'x') slope[0] = (floorAt(Math.min(x + .1, c.x1), z, 0) - floorAt(Math.max(x - .1, c.x0), z, 0)) / .2; else slope[1] = (floorAt(x, Math.min(z + .1, c.z1), 0) - floorAt(x, Math.max(z - .1, c.z0), 0)) / .2; } return slope; };
  const flash = (x, y, z, c, i, d, major) => { if (!major && clock - lastFlash < .5) return; lastFlash = clock; rig.flash(x, y, z, c, i, d); };

  // ---- light sampling for unlit particles: same falloff family as the real point lights ----
  function gatherLights(ctx) {
    nL = 0; const add = (x, y, z, c, i, R) => { const k = nL++ * 7; i *= .19; LT[k] = x; LT[k + 1] = y; LT[k + 2] = z; LT[k + 3] = c.r * i; LT[k + 4] = c.g * i; LT[k + 5] = c.b * i; LT[k + 6] = 1 / (R * R); };
    if (ctx && ctx.flare) add(ctx.flare.x, ctx.flare.y, ctx.flare.z, rig.flare ? rig.flare.color : _flareC, rig.flare ? rig.flare.intensity : 14, rig.flare ? rig.flare.distance || 13 : 13);
    if (rig.slots) { for (const s of rig.slots) if (s.L.intensity > .3 && nL < MAX_LIGHT && Math.abs(s.L.position.x - fx0) + Math.abs(s.L.position.z - fz0) < 22) add(s.L.position.x, s.L.position.y, s.L.position.z, s.L.color, s.L.intensity, s.L.distance); }
    if (rig.hemi) { const h = rig.hemi, k = h.intensity * .3; amb[0] = h.color.r * k; amb[1] = h.color.g * k; amb[2] = h.color.b * k; }
  }
  const _flareC = new THREE.Color(1, .55, .25);
  function light(x, y, z, base) { // -> out rgb
    let r = amb[0] * base, g = amb[1] * base, b = amb[2] * base;
    for (let i = 0, k = 0; i < nL; i++, k += 7) { const dx = x - LT[k], dy = y - LT[k + 1], dz = z - LT[k + 2], d2 = dx * dx + dy * dy + dz * dz, q = d2 * LT[k + 6]; if (q >= 1) continue; const w = 1 - q * q, d = Math.sqrt(d2), f = w * w / (Math.max(d, .4) * (1 + .05 * d)); r += LT[k + 3] * f; g += LT[k + 4] * f; b += LT[k + 5] * f; }
    out[0] = r; out[1] = g; out[2] = b;
  }

  const grey = k => { const l = out[0] * .3 + out[1] * .55 + out[2] * .15; out[0] = (out[0] * .5 + l * .5) * k; out[1] = (out[1] * .5 + l * .5) * k; out[2] = (out[2] * .5 + l * .5) * k; }; // dust: scattered, paler tint
  // ---- emit primitives ----
  function part(kind, x, y, z, vx, vy, vz, life, size, c, alpha, grav, drag, bounce, streak, lum, grow, fl) {
    let i; if (nP < MAX_P) i = nP++; else { i = curP; curP = (curP + 1) % MAX_P; } const k = i * PS;
    P[k] = x; P[k + 1] = y; P[k + 2] = z; P[k + 3] = vx; P[k + 4] = vy; P[k + 5] = vz; P[k + 6] = P[k + 7] = life; P[k + 8] = size; P[k + 9] = c[0]; P[k + 10] = c[1]; P[k + 11] = c[2]; P[k + 12] = alpha; P[k + 13] = kind;
    P[k + 14] = fl === undefined ? floorAt(x, z, y) : fl; P[k + 15] = rnd() * 97; P[k + 16] = grav; P[k + 17] = drag; P[k + 18] = bounce; P[k + 19] = streak; P[k + 20] = lum; P[k + 21] = grow;
  }
  const room = () => nP < MAX_P * .72; // ambient emitters stop well before the pool is full
  const spark = (x, y, z, vx, vy, vz, c, life, size = .034) => part(SPARK, x, y, z, vx, vy, vz, life, size, c, 0, 11, 1.2, .38, .028, 0, 0);
  const ember = (x, y, z, vx, vy, vz, life, size = .045) => part(EMBER, x, y, z, vx, vy, vz, life, size, HOT, 0, -.9, 1.1, 0, 0, 0, 0, y - 9);
  const speck = (x, y, z, vx, vy, vz, c, size, life = 1.2, lum = 0) => part(SPECK, x, y, z, vx, vy, vz, life, size, c, 1, 11, .4, .12, .012, lum, 0);
  const puff = (x, y, z, vx, vy, vz, c, size, life, dens, grow = .3, grav = -.12) => part(PUFF, x, y, z, vx, vy, vz, life, size, c, dens, grav, 3, 0, 0, 0, grow, y - 9);
  const goo = (x, y, z, vx, vy, vz, c, size, lum) => part(GOO, x, y, z, vx, vy, vz, 1.6, size, c, 1, 11, .3, 0, .022, lum, 0);
  function sparks(n, x, y, z, dx, dz, up, sp, spread, c, life = .45) { for (let i = 0; i < n; i++) { const a = Math.atan2(dx, dz) + rr(-spread, spread), v = sp * rr(.35, 1.15); spark(x, y, z, Math.sin(a) * v, up * rr(.1, 1.2), Math.cos(a) * v, c, life * rr(.45, 1.25), rnd() < .3 ? .06 : .034); } }
  function dust(n, x, y, z, R, sp, size, dens = .5) { for (let i = 0; i < n; i++) { const a = i / n * TAU + rr(-.4, .4), v = sp * rr(.5, 1.1); puff(x + Math.sin(a) * R, y + rr(.04, .14), z + Math.cos(a) * R, Math.sin(a) * v, rr(.1, .45), Math.cos(a) * v, DUST, size * rr(.7, 1.2), rr(.45, .85), dens); if (i & 1) speck(x + Math.sin(a) * R, y + .06, z + Math.cos(a) * R, Math.sin(a) * v * 1.3, rr(.6, 1.8), Math.cos(a) * v * 1.3, CHIP, rr(.03, .06), .7); } }
  function ring(type, x, z, y, R, dur, thick, c, alpha, from = .15) { let i; if (nQ < 48) i = nQ++; else { i = curQ; curQ = (curQ + 1) % 48; } const k = i * RS, s = slopeAt(x, z); Q[k] = x; Q[k + 1] = y; Q[k + 2] = z; Q[k + 3] = type; Q[k + 4] = R; Q[k + 5] = 0; Q[k + 6] = dur; Q[k + 7] = thick; Q[k + 8] = c[0]; Q[k + 9] = c[1]; Q[k + 10] = c[2]; Q[k + 11] = alpha; Q[k + 12] = s[0]; Q[k + 13] = s[1]; Q[k + 14] = rnd() * 50; Q[k + 15] = from; }
  function decal(x, z, hx, hz, rot, cell, c, lum, life, delay = 0, fb = 0) {
    const zn = level && level.zoneAt(x, z); if (level && !zn) return; if (zn) { const m = Math.min(hx, hz) * .75; x = clamp(x, zn.x0 + m, zn.x1 - m); z = clamp(z, zn.z0 + m, zn.z1 - m); }
    let i; if (nC < MAX_DEC) i = nC++; else { i = curC; curC = (curC + 1) % MAX_DEC; } const k = i * CS, s = slopeAt(x, z);
    C[k] = x; C[k + 1] = floorAt(x, z, fb); C[k + 2] = z; C[k + 3] = rot; C[k + 4] = hx; C[k + 5] = hz; C[k + 6] = cell; C[k + 7] = -delay; C[k + 8] = life; C[k + 9] = c[0]; C[k + 10] = c[1]; C[k + 11] = c[2]; C[k + 12] = lum; C[k + 13] = s[0]; C[k + 14] = s[1];
  }
  const star = (x, y, z, s, c = HOT, d = .07) => { const q = stars[starI]; starI = (starI + 1) % stars.length; q.x = x; q.y = y; q.z = z; q.s = s; q.c = c; q.d = d; q.t = 0; q.seed = rnd() * 6; };
  const bolt = (x0, y0, z0, x1, y1, z1, t, j = .22) => { const q = bolts[boltI]; boltI = (boltI + 1) % bolts.length; q.x0 = x0; q.y0 = y0; q.z0 = z0; q.x1 = x1; q.y1 = y1; q.z1 = z1; q.t = t; q.j = j; };
  function job(kind, dur, x, y, z, o) { let q = jobs.find(j => !j.on) || jobs[0]; q.on = true; q.t = 0; q.kind = kind; q.dur = dur; q.x = x; q.y = y; q.z = z; q.a = o && o.a || 0; q.r = o && o.r || 1; q.k = o && o.k || ''; q.dx = o && o.dx || 0; q.dz = o && o.dz || 0; q.acc = 0; return q; }

  function debris(x, y, z, g, n, dx, dz, pow, scale) {
    const zn = level && level.zoneAt(x, z), m = .28, fl = floorAt(x, z, y);
    for (let i = 0; i < n; i++) {
      let j; if (nB < MAX_DEB) j = nB++; else { j = 0; let best = 1e9; for (let q = 0; q < nB; q++) { const l = B[q * DS + 16]; if (l < best) { best = l; j = q; } } }
      const k = j * DS, a = rnd() * TAU, v = pow * Math.sqrt(rnd()) , vr = pick(g.vars), bone = vr === 1 || vr === 6, c = bone ? g.bone : pick(g.flesh), big = i < n * .2 ? 1.5 : i < n * .5 ? 1.1 : .85, s = scale * big * (vr === 6 ? rr(.5, .62) : bone ? rr(.34, .5) : vr === 3 ? rr(.36, .5) : vr === 5 ? rr(.26, .42) : rr(.2, .36));
      B[k] = x + Math.sin(a) * .16 * scale; B[k + 1] = y + rr(-.35, .4) * Math.min(1, (y - fl)); B[k + 2] = z + Math.cos(a) * .16 * scale;
      B[k + 3] = Math.sin(a) * v + dx * pow * rr(.2, .9); B[k + 4] = rr(1.4, 4.6) * (.7 + pow * .1); B[k + 5] = Math.cos(a) * v + dz * pow * rr(.2, .9);
      for (let q = 0; q < 3; q++) { B[k + 6 + q] = rnd() * TAU; B[k + 9 + q] = rr(-13, 13); B[k + 12 + q] = s * rr(.85, 1.15); }
      B[k + 15] = vr; B[k + 16] = rr(15, 20); if (zn) { B[k + 17] = Math.min(zn.x0 + m, x); B[k + 18] = Math.max(zn.x1 - m, x); B[k + 19] = Math.min(zn.z0 + m, z); B[k + 20] = Math.max(zn.z1 - m, z); } else { B[k + 17] = x - .5; B[k + 18] = x + .5; B[k + 19] = z - .5; B[k + 20] = z + .5; }
      const sh = rr(.8, 1.2); B[k + 21] = c[0] * sh; B[k + 22] = c[1] * sh; B[k + 23] = c[2] * sh; B[k + 24] = bone ? g.lum * .3 : g.lum; B[k + 25] = fl; B[k + 26] = 0; B[k + 27] = 1;
    }
  }
  function splats(x, z, g, n, R, scale, dx = 0, dz = 0, fb = 0) {
    decal(x + dx * .15, z + dz * .15, .8 * scale, .8 * scale, rnd() * TAU, (rnd() * 4) | 0, g.fluid[0], g.lum, rr(24, 28), .06, fb);
    for (let i = 1; i < n; i++) { const a = rnd() * TAU, d = R * Math.sqrt(rr(.06, 1)), px = x + Math.sin(a) * d + dx * R * rr(.1, .8), pz = z + Math.cos(a) * d + dz * R * rr(.1, .8), dir = i % 3 === 0, s = scale * rr(.24, .52) * (1.15 - .35 * d / R);
      decal(px, pz, dir ? s * 1.5 : s, dir ? s * .9 : s, dir ? Math.atan2(-(pz - z), px - x) : rnd() * TAU, dir ? 5 : i % 3 === 1 ? 4 : (rnd() * 4) | 0, pick(g.fluid), g.lum, rr(22, 28), .05 + d * .1, fb); }
  }
  function gooBurst(x, y, z, g, n, sp, dx, dz, size = .07) { for (let i = 0; i < n; i++) { const a = rnd() * TAU, v = sp * rr(.25, 1); goo(x, y, z, Math.sin(a) * v + dx * sp * rr(0, .8), rr(1, 4.2), Math.cos(a) * v + dz * sp * rr(0, .8), pick(g.fluid), size * rr(.6, 1.5), g.lum); } }
  const bossGore = sim => { const b = sim && sim.enemies && sim.enemies.find(e => e.kind === 'boss'); if (b) playerBoss = b.variant | 0; else if (level && level.index != null) playerBoss = clamp((level.index / 3) | 0, 0, 2); return GORE['boss' + playerBoss] || GORE.boss0; };
  const goreOf = (kind, sim) => kind === 'boss' ? bossGore(sim) : GORE[kind] || GORE.subject;
  const chest = (ev, h) => { const f = floorAt(ev.x, ev.z, ev.y); return ev.y - f < .25 ? f + h : ev.y; };

  function killBurst(ev, sim, mul = 1) {
    const g = goreOf(ev.kind, sim), boss = ev.kind === 'boss', small = ev.kind === 'amorph' && ev.gen ? .68 : 1, y = floorAt(ev.x, ev.z, ev.y) + g.h * small, dx = ev.dx || 0, dz = ev.dz || 0;
    debris(ev.x, y, ev.z, g, Math.round(g.n * small * mul), dx, dz, boss ? 4.4 : 3, g.s * small);
    splats(ev.x, ev.z, g, boss ? 14 : ev.kind === 'vermin' ? 8 : 11, boss ? 3 : 1.75 * small, boss ? 1.5 : ev.kind === 'vermin' ? .74 : small, dx, dz, ev.y);
    gooBurst(ev.x, y, ev.z, g, boss ? 60 : 28 * small, boss ? 5.5 : 3.8, dx, dz, boss ? .1 : .075); star(ev.x, y, ev.z, boss ? 1.5 : .8 * small, g.lum ? HEAL : HOT, .08);
  }
  const H = {
    step(e) { if (e.surface === 'water') { ring(2, e.x, e.z, e.y, .42, .5, .05, WATER_G, .5); for (let i = 0; i < 4; i++) speck(e.x, e.y + .05, e.z, rr(-1, 1), rr(1, 2.2), rr(-1, 1), WATER, .035, .5); } else { const n = e.run ? 2 : 1; for (let i = 0; i < n; i++) puff(e.x + rr(-.1, .1), e.y + .06, e.z + rr(-.1, .1), rr(-.3, .3), .18, rr(-.3, .3), DUST, rr(.14, .22), rr(.3, .5), .32); if (e.run) speck(e.x, e.y + .04, e.z, rr(-.8, .8), rr(.5, 1.2), rr(-.8, .8), CHIP, .035, .4); } },
    swing(e) { combo = e.combo || 1; trSeg++; },
    hit(e, sim) { const g = goreOf(e.kind, sim), y = chest(e, g.h), dx = e.dx || 0, dz = e.dz || 0, hv = e.heavy ? 1.5 : 1, x = e.x - dx * .08, z = e.z - dz * .08;
      sparks(9 * hv, x, y, z, dx, dz, 3, 6 * hv, .65, HOT, .34); for (let i = 0; i < 9 * hv; i++) { const a = Math.atan2(dx, dz) + rr(-.8, .8), v = rr(1.5, 5) * hv; speck(x, y + rr(-.2, .2), z, Math.sin(a) * v, rr(.6, 3.6), Math.cos(a) * v, i % 4 ? pick(g.flesh) : g.bone, rr(.05, .11), 1.3, g.lum); }
      gooBurst(x, y, z, g, 7 * hv, 3.4, dx, dz, .06); star(x, y, z, .55 * hv); flash(x, y, z, 0xffb070, 9 * hv, .1, true); if (rnd() < .6) decal(e.x + dx * rr(.5, 1.2), e.z + dz * rr(.5, 1.2), .34 * hv, .22 * hv, Math.atan2(-dz, dx), 5, pick(g.fluid), g.lum, 24, .16, e.y); },
    blocked(e) { const y = chest(e, 1.15), dx = e.dx || 0, dz = e.dz || 0, x = e.x - dx * .1, z = e.z - dz * .1; sparks(16, x, y, z, -dx, -dz, 3.4, 5.5, 1.25, STEEL, .42);
      for (let i = 0; i < 14; i++) { const a = i / 14 * TAU, v = 3.4, u = Math.cos(a), w = Math.sin(a); part(SPARK, x, y, z, dz * u * v, w * v, -dx * u * v, .17, .045, STEEL, 0, 0, 5, 0, .07, 0, 0); } star(x, y, z, .7, STEEL, .08); flash(x, y, z, 0xffd890, 12, .12, true); },
    playerHit(e, sim) { const y = chest(e, 1.1), dx = e.dx || 0, dz = e.dz || 0; for (let i = 0; i < 16; i++) { const a = Math.atan2(dx, dz) + rr(-.9, .9), v = rr(1, 4.4); speck(e.x, y + rr(-.25, .25), e.z, Math.sin(a) * v, rr(.8, 3.4), Math.cos(a) * v, i % 3 ? BLOOD : CLOTH, rr(.045, .09), 1.2); } star(e.x - dx * .2, y, e.z - dz * .2, .45, RED); decal(e.x + dx * .6, e.z + dz * .6, .26, .2, Math.atan2(-dz, dx), 4, GORE.subject.fluid[0], 0, 20, .15, e.y); },
    death(e, sim) { splats(e.x, e.z, GORE.subject, 4, .7, .8, 0, 0, e.y); dust(6, e.x, e.y, e.z, .4, 1, .3); },
    sawHit(e) { const y = e.y + .35; sparks(18, e.x, y, e.z, rr(-1, 1), rr(-1, 1), 4, 5, 1.4, STEEL); gooBurst(e.x, y, e.z, GORE.subject, 8, 3, 0, 0, .06); flash(e.x, y, e.z, 0xffd090, 8, .1, true); },
    dodge(e) { dust(6, e.x, e.y, e.z, .2, 1.4, .3, .5); job(4, .3, e.x, e.y, e.z); },
    flareSwing(e) { job(0, .2, e.x, e.y, e.z, { a: e.face || 0, r: e.r || 3 }); ring(2, e.x, e.z, floorAt(e.x, e.z, e.y), e.r || 3, .36, .1, HEAT, 1, .25); },
    kill(e, sim) { if (e.kind === 'boss') { if (clock - bossKill < .3) return; bossKill = clock; } killBurst(e, sim); if (e.kind === 'boss') { ring(5, e.x, e.z, e.y, 4, .6, .6, DUSTL, .8); flash(e.x, e.y + 1.2, e.z, 0xffa060, 26, .25, true); } },
    split(e) { const g = GORE.amorph; gooBurst(e.x, e.y + .5, e.z, g, 34, 4.4, 0, 0, .09); splats(e.x, e.z, g, 7, 1.2, .8, 0, 0, e.y); debris(e.x, e.y + .5, e.z, g, 6, 0, 0, 2.6, .8); ring(2, e.x, e.z, e.y, 1.5, .3, .07, OOZE, .8); },
    hop(e) { for (let i = 0; i < 4; i++) goo(e.x, e.y + .15, e.z, rr(-1, 1), rr(.8, 1.8), rr(-1, 1), pick(GORE.amorph.fluid), .05, .2); },
    land(e) { const r = e.r || 1; ring(5, e.x, e.z, e.y, r * 1.5, .4, .3, DUSTL, .7); dust(6, e.x, e.y, e.z, r * .5, 1.8, .3); gooBurst(e.x, e.y + .15, e.z, GORE.amorph, 9, 2.6, 0, 0, .06); decal(e.x, e.z, r * .55, r * .55, rnd() * TAU, (rnd() * 4) | 0, pick(GORE.amorph.fluid), .2, 14, 0, e.y); },
    slam(e) { const r = e.r || 2.5; ring(5, e.x, e.z, e.y, r * 1.35, .5, .6, DUSTL, .95); ring(2, e.x, e.z, e.y, r * 1.1, .26, .12, HEAT, .7); decal(e.x, e.z, r * .8, r * .8, rnd() * TAU, 7, CRACK, 0, 30, 0, e.y); dust(16, e.x, e.y, e.z, r * .45, 3.4, .46, .62);
      for (let i = 0; i < 26; i++) { const a = rnd() * TAU, d = r * rr(.1, .7), v = rr(.8, 3.4); speck(e.x + Math.sin(a) * d, e.y + .08, e.z + Math.cos(a) * d, Math.sin(a) * v, rr(2, 5.4), Math.cos(a) * v, CHIP, rr(.05, .13), 1.7); } flash(e.x, e.y + .7, e.z, 0xffa868, 14, .16, true); },
    chargeHit(e) { ring(5, e.x, e.z, e.y, 1.8, .4, .4, DUSTL, .9); dust(10, e.x, e.y + .4, e.z, .3, 2.6, .42, .6); for (let i = 0; i < 18; i++) speck(e.x, e.y + rr(.3, 1.6), e.z, rr(-3, 3), rr(.5, 4), rr(-3, 3), CHIP, rr(.05, .12), 1.6); sparks(10, e.x, e.y + 1, e.z, rr(-1, 1), rr(-1, 1), 3, 4, 3, STEEL); },
    shoot(e) { const y = chest(e, 1.3); for (let i = 0; i < 9; i++) goo(e.x, y, e.z, rr(-1.6, 1.6), rr(0, 2.2), rr(-1.6, 1.6), ACIDL, .055, .25); },
    acidLand(e) { const r = e.r || 1; for (let i = 0; i < 16; i++) { const a = rnd() * TAU, v = rr(.6, 3); goo(e.x, e.y + .12, e.z, Math.sin(a) * v, rr(1, 3.4), Math.cos(a) * v, ACIDL, rr(.045, .09), .25); } decal(e.x, e.z, r * .8, r * .8, rnd() * TAU, (rnd() * 4) | 0, ACIDD, .35, 9, 0, e.y); ring(2, e.x, e.z, e.y, r * 1.15, .35, .08, ACID, .9); dust(4, e.x, e.y, e.z, r * .3, .7, .24, .4); },
    bossDie(e, sim) { bossGore(sim); for (let i = 0; i < 3; i++) job(3, .01 + .15 * i, e.x, e.y, e.z); if (clock - bossKill > .3) H.kill({ kind: 'boss', x: e.x, y: e.y, z: e.z }, sim); },
    credit(e) { const y = chest(e, .5); part(GLINT, e.x, y, e.z, 0, .5, 0, .22, .26, AMBER, 0, 0, 0, 0, 0, 0, 0, y - 9); for (let i = 0; i < 4; i++) part(GLOW, e.x + rr(-.15, .15), y, e.z + rr(-.15, .15), rr(-.6, .6), rr(.8, 1.8), rr(-.6, .6), rr(.25, .45), .035, AMBER, 0, 0, 2, 0, 0, 0, 0, y - 9); },
    keySpawn(e) { ring(2, e.x, e.z, e.y, 1.1, .5, .06, AMBER, .9); job(1, .5, e.x, e.y, e.z, { k: 'amber' }); },
    key(e) { const y = chest(e, .9); star(e.x, y, e.z, .6, AMBER, .1); job(1, .4, e.x, e.y, e.z, { k: 'amber' }); ring(2, e.x, e.z, e.y, 1, .35, .06, AMBER, .8); },
    med(e) { job(1, .35, e.x, e.y, e.z, { k: 'med', r: 1 }); }, inject(e) { job(1, .8, e.x, e.y, e.z, { k: 'med', r: 1 }); },
    buy(e) { job(1, .8, e.x, e.y, e.z, { k: 'buy', r: 1 }); ring(2, e.x, e.z, e.y, .95, .5, .06, AMBER, .8); },
    stationOn(e) { sparks(6, e.x, chest(e, 1.6), e.z, rr(-1, 1), 1, 1, 2, 2, ELEC, .3); },
    locker(e) { dust(9, e.x, e.y + .1, e.z, .35, .9, .34, .5); for (let i = 0; i < 8; i++) puff(e.x + rr(-.4, .4), e.y + rr(.5, 1.7), e.z + rr(-.4, .4), rr(-.3, .3), -.2, rr(-.3, .3), DUST, rr(.16, .28), rr(.6, 1), .4, .2, .4); for (let i = 0; i < 3; i++) part(GLINT, e.x + rr(-.3, .3), e.y + rr(.7, 1.5), e.z + rr(-.3, .3), 0, .1, 0, .2 + i * .1, .24, AMBER, 0, 0, 0, 0, 0, 0, 0, -99); },
    doorOpen(e) { const y = floorAt(e.x, e.z, e.y); for (let i = 0; i < 9; i++) speck(e.x + rr(-1, 1), y + 2.4, e.z + rr(-1, 1), 0, rr(-.4, 0), 0, DUST, rr(.03, .055), 1.4); for (let i = 0; i < 5; i++) puff(e.x + rr(-1, 1), y + .1, e.z + rr(-1, 1), rr(-.6, .6), .2, rr(-.6, .6), DUST, rr(.18, .3), rr(.4, .8), .4); },
    unlock(e) { const y = chest(e, 2.1); sparks(14, e.x, y, e.z, 1, 1, 1.6, 3, 1.1, ELEC, .5); sparks(8, e.x, y, e.z, 1, 1, 1, 2, 1.1, STEEL, .5); star(e.x, y, e.z, .4, ELEC); flash(e.x + .3, y, e.z + .3, 0xa8d4ff, 9, .2, true); },
    plateOn(e) { const y = floorAt((e.x0 + e.x1) / 2, (e.z0 + e.z1) / 2, e.y); for (let i = 0; i < 3; i++) plateBolt(e.x0, e.z0, e.x1, e.z1, y); for (let i = 0; i < 14; i++) spark(rr(e.x0, e.x1), y + .08, rr(e.z0, e.z1), rr(-1.6, 1.6), rr(1.5, 4.2), rr(-1.6, 1.6), ELEC, rr(.2, .5)); flash((e.x0 + e.x1) / 2, y + .5, (e.z0 + e.z1) / 2, 0x9cc8ff, 11, .16, true); },
    plateWarn(e) { const h = level && level.hazards && level.hazards.find(q => q.id === e.id); if (h && h.kind === 'plate') for (let i = 0; i < 8; i++) spark(rnd() < .5 ? h.x0 : h.x1, h.y + .06, rnd() < .5 ? h.z0 : h.z1, rr(-1, 1), rr(.8, 2.4), rr(-1, 1), ELEC, rr(.15, .35)); },
    zap(e) { const y = chest(e, .9); for (let i = 0; i < 4; i++) bolt(e.x + rr(-.7, .7), y - .8, e.z + rr(-.7, .7), e.x + rr(-.2, .2), y + rr(-.2, .5), e.z + rr(-.2, .2), .2, .16); for (let i = 0; i < 12; i++) spark(e.x, y, e.z, rr(-3, 3), rr(0, 4), rr(-3, 3), ELEC, rr(.2, .45)); flash(e.x, y, e.z, 0x9cc8ff, 12, .14, true); },
  };
  // the sim raises y on some events; these handlers work from the floor up
  const GROUND = new Set(['step', 'death', 'sawHit', 'dodge', 'flareSwing', 'kill', 'split', 'land', 'slam', 'chargeHit', 'acidLand', 'bossDie', 'keySpawn', 'key', 'med', 'inject', 'buy', 'locker']);
  const WATER_G = WATER.map(v => v * .55), HEAT = [1.5, .5, .1], DUSTL = DUST, OOZE = [.18, .7, .5], CRACK = lin(0x14161a), RED = [1.6, .3, .16], ACIDL = lin(0x7f8c3a), ACIDD = lin(0x4a5522), EL2 = [.35, .75, 1.7], GREEN = [.35, 1.15, .5], WHITE = [1.3, 1.45, 1.35];
  function plateBolt(x0, z0, x1, z1, y) { const ax = rnd() < .5, a = rnd(), b = clamp(a + rr(-.5, .5), 0, 1); if (ax) bolt(x0, y + .05, lerp(z0, z1, a), x1, y + .05, lerp(z0, z1, b), rr(.1, .22), .3); else bolt(lerp(x0, x1, a), y + .05, z0, lerp(x0, x1, b), y + .05, z1, rr(.1, .22), .3); }

  function bossBurst(bx, by, bz, sim) { const g = bossGore(sim), x = bx + rr(-.6, .6), z = bz + rr(-.6, .6), y = by + rr(.7, 2.1); gooBurst(x, y, z, g, 26, 4.6, 0, 0, .09); debris(x, y, z, g, 9, 0, 0, 3.2, g.s * .8); splats(x, z, g, 4, 1.8, 1, 0, 0, by); star(x, y, z, 1.1, HOT, .08); sparks(12, x, y, z, rr(-1, 1), rr(-1, 1), 4, 5, 3, HOT, .5); flash(x, y, z, 0xffa060, 15, .16, true); }
  // the boss convulses for a while before bossDie fires: rupture in stages until then
  function bossDying(dt, sim) { if (sim && sim.enemies) for (const e of sim.enemies) if (e.kind === 'boss' && e.state === 'dying' && !e.dead) { dyT -= dt; if (dyT <= 0) { dyT = .3; bossBurst(e.x, floorAt(e.x, e.z, e.y), e.z, sim); } return; } dyT = .12; }

  function runJobs(dt, sim, ctx) {
    for (const j of jobs) { if (!j.on) continue; const t0 = j.t; j.t += dt; const p = clamp(j.t / j.dur, 0, 1), pl = sim && sim.player;
      if (j.kind === 0) { const n = 120; j.acc += n * dt / j.dur; const fl = ctx && ctx.flare; while (j.acc >= 1) { j.acc--; const u = clamp((t0 + rnd() * dt) / j.dur, 0, 1), a = j.a + lerp(1.05, -1.05, u) + rr(-.12, .12), v = rr(5, 13) * (.6 + j.r * .16), bx = j.x + Math.sin(a) * .7, bz = j.z + Math.cos(a) * .7, y = fl ? lerp(floorAt(j.x, j.z, j.y) + 1.1, fl.y, .3) : j.y + 1.2; part(SPARK, bx, y + rr(-.25, .25), bz, Math.sin(a) * v, rr(-.8, 1.8), Math.cos(a) * v, rr(.25, .6), rnd() < .3 ? .075 : .045, HOT, 0, 3.2, 3.6, .3, .045, 0, 0); } }
      else if (j.kind === 1) { const n = j.k === 'amber' ? 34 : 80; j.acc += n * dt; const x = pl && j.k !== 'amber' ? pl.x : j.x, z = pl && j.k !== 'amber' ? pl.z : j.z, y = pl && j.k !== 'amber' ? pl.y : j.y; while (j.acc >= 1) { j.acc--; const a = rnd() * TAU, r = rr(.4, .72), c = j.k === 'med' ? (rnd() < .4 ? WHITE : GREEN) : j.k === 'buy' ? (rnd() < .6 ? AMBER : GREEN) : AMBER; part(GLOW, x + Math.sin(a) * r, y + rr(.05, .5), z + Math.cos(a) * r, Math.cos(a) * .7, rr(1.1, 2.6), -Math.sin(a) * .7, rr(.4, .85), rnd() < .45 ? .095 : .06, c, 0, 0, .8, 0, .035, 0, 0, y - 9); } }
      else if (j.kind === 3 && p >= 1) bossBurst(j.x, j.y, j.z, sim);
      else if (j.kind === 4 && pl) { j.acc += 40 * dt; while (j.acc >= 1) { j.acc--; puff(pl.x + rr(-.2, .2), pl.y + .08, pl.z + rr(-.2, .2), rr(-.5, .5) + (pl.vx || 0) * .15, rr(.1, .4), rr(-.5, .5) + (pl.vz || 0) * .15, DUST, rr(.18, .32), rr(.3, .6), .5); } }
      if (p >= 1) j.on = false; }
  }

  function ambient(dt, sim, ctx) {
    if (!level) return; const near = (x, z, R) => (x - fx0) ** 2 + (z - fz0) ** 2 < R * R;
    if (ctx && ctx.flare) { const f = ctx.flare, bo = sim && sim.player ? sim.player.flareBoost || 0 : 0; emF += dt * (13 + 40 * bo); while (emF >= 1) { emF--; if (!room()) continue; if (rnd() < .62) ember(f.x + rr(-.06, .06), f.y + rr(0, .15), f.z + rr(-.06, .06), rr(-.3, .3), rr(.5, 1.5), rr(-.3, .3), rr(.6, 1.5), rnd() < .25 ? .065 : .035); else spark(f.x, f.y, f.z, rr(-1.1, 1.1), rr(.2, 1.9), rr(-1.1, 1.1), HOT, rr(.4, .9)); } }
    for (const l of fires) if (near(l.x, l.z, 12)) { const big = l.prop && l.nx === undefined && l.y - floorAt(l.x, l.z, l.y) > 1.9; if (rnd() < dt * (big ? 17 : 11) && room()) { ember(l.x + rr(-.22, .22), l.y - .35 + rr(-.1, .2), l.z + rr(-.22, .22), rr(-.25, .25), rr(.8, 2), rr(-.25, .25), rr(.9, 2.2), rnd() < .3 ? .058 : .038); if (rnd() < .06) for (let i = 0; i < 6; i++) spark(l.x, l.y - .3, l.z, rr(-1.4, 1.4), rr(1.5, 3.4), rr(-1.4, 1.4), HOT, rr(.4, .8)); } }
    for (const s of sources) { s.t -= dt; if (s.t > 0) continue; if (!near(s.x, s.z, 11)) { s.t = rr(.5, 3); continue; } const again = s.n > 0; s.n = again ? s.n - 1 : (rnd() * 3) | 0; s.t = s.n > 0 ? rr(.07, .3) : rr(2.5, 9); if (!room()) continue;
      const k = 6 + (rnd() * 9) | 0; sparks(k, s.x, s.y, s.z, s.nx, s.nz, 2.2, 2.8, .9, rnd() < .5 ? ELEC : STEEL, .55); star(s.x, s.y, s.z, .3, ELEC, .06); if (rnd() < .5) bolt(s.x, s.y, s.z, s.x + rr(-.35, .35), s.y - rr(.1, .4), s.z + rr(-.35, .35), .09, .1); flash(s.x + s.nx * .3, s.y, s.z + s.nz * .3, 0xa8ccff, 4.5, .1); }
    emD += dt * (flooded ? 5 : .5); while (emD >= 1) { emD--; const x = fx0 + rr(-9, 9), z = fz0 + rr(-9, 9); if (!level.zoneAt(x, z) || !room()) continue; const y = floorAt(x, z, 0); part(DRIP, x, y + rr(2.4, 3), z, 0, -.5, 0, 2, .035, WATER, flooded ? 1 : 0, 10, 0, 0, .035, .1, 0, y); }
    for (const v of vents) if (near(v.x, v.z, 11)) { v.t -= dt; if (v.t <= 0) { v.t = v.n > 0 ? rr(.08, .16) : rr(2, 6); v.n = v.n > 0 ? v.n - 1 : 7; if (room()) puff(v.x + rr(-.06, .06), v.y, v.z + rr(-.06, .06), v.nx * rr(.5, .9), rr(.4, .8), v.nz * rr(.5, .9), STEAM, rr(.12, .18), rr(.5, .9), .4, .3, -.5); } }
    if (level.hazards) for (const h of level.hazards) {
      if (h.kind === 'plate') { if (!near((h.x0 + h.x1) / 2, (h.z0 + h.z1) / 2, 12)) continue; if (h.phase === 'on') { if (rnd() < dt * 26) plateBolt(h.x0, h.z0, h.x1, h.z1, h.y); if (rnd() < dt * 24) spark(rr(h.x0, h.x1), h.y + .08, rr(h.z0, h.z1), rr(-1.2, 1.2), rr(1.5, 3.6), rr(-1.2, 1.2), ELEC, rr(.2, .5)); if (rnd() < dt * 5) flash(rr(h.x0, h.x1), h.y + .4, rr(h.z0, h.z1), 0x9cc8ff, 5, .1); } else if (h.phase === 'warn' && rnd() < dt * 12) { const cx = rnd() < .5 ? h.x0 : h.x1, cz = rnd() < .5 ? h.z0 : h.z1; bolt(cx, h.y + .05, cz, cx + rr(-.3, .3), h.y + rr(.1, .3), cz + rr(-.3, .3), .07, .09); } }
      else if (h.kind === 'saw' && near(h.x, h.z, 12)) { emSaw += dt * 9; if (emSaw >= 1) { emSaw = 0; const a = Math.atan2(h.bx - h.ax, h.bz - h.az) + (rnd() < .5 ? 0 : Math.PI); spark(h.x + Math.sin(a) * .4, h.y + .08, h.z + Math.cos(a) * .4, Math.sin(a) * rr(1, 3), rr(.8, 2.6), Math.cos(a) * rr(1, 3), STEEL, rr(.2, .5)); } }
    }
  }

  // ---- writers ----
  const SD = S.data, MD = M.data;
  function spr(x, y, z, w, ax, ay, az, sh, r, g, b, al) { if (S.n >= S.cap) return; const k = S.n++ * 12; SD[k] = x; SD[k + 1] = y; SD[k + 2] = z; SD[k + 3] = w; SD[k + 4] = ax; SD[k + 5] = ay; SD[k + 6] = az; SD[k + 7] = sh; SD[k + 8] = r; SD[k + 9] = g; SD[k + 10] = b; SD[k + 11] = al; }
  function mark(x, y, z, rot, hx, hz, type, p, r, g, b, al, sx, sz, ex, seed) { if (M.n >= M.cap) return; const k = M.n++ * 16; MD[k] = x; MD[k + 1] = y; MD[k + 2] = z; MD[k + 3] = rot; MD[k + 4] = hx; MD[k + 5] = hz; MD[k + 6] = type; MD[k + 7] = p; MD[k + 8] = r; MD[k + 9] = g; MD[k + 10] = b; MD[k + 11] = al; MD[k + 12] = sx; MD[k + 13] = sz; MD[k + 14] = ex; MD[k + 15] = seed; }

  let frame = 0;
  function stepParticles(dt, t) {
    for (let i = 0; i < nP; i++) {
      const k = i * PS; let dead = (P[k + 6] -= dt) <= 0; const kind = P[k + 13], u = Math.max(0, P[k + 6] / P[k + 7]), sd = P[k + 15];
      if (!dead) {
        const dr = Math.max(0, 1 - P[k + 17] * dt); P[k + 4] -= P[k + 16] * dt; P[k + 3] *= dr; P[k + 4] *= dr; P[k + 5] *= dr;
        if (kind === EMBER) { P[k + 3] += Math.sin(t * 2.3 + sd + P[k + 1] * 2.1) * 2.6 * dt; P[k + 5] += Math.cos(t * 1.9 + sd * 1.7 + P[k + 1] * 2.7) * 2.6 * dt; }
        else if (kind === PUFF) { P[k + 3] += Math.sin(sd + t) * .25 * dt; P[k + 8] += P[k + 21] * dt; }
        P[k] += P[k + 3] * dt; P[k + 1] += P[k + 4] * dt; P[k + 2] += P[k + 5] * dt;
        if (P[k + 16] > 0) { if (((i + frame) & 3) === 0) {
            if (level && !level.zoneAt(P[k], P[k + 2]) && kind !== DRIP) { P[k] -= P[k + 3] * dt * 4; P[k + 2] -= P[k + 5] * dt * 4; if (!level.zoneAt(P[k], P[k + 2])) P[k + 6] = Math.min(P[k + 6], .1); P[k + 3] *= -.25; P[k + 5] *= -.25; }
            P[k + 14] = floorAt(P[k], P[k + 2], P[k + 14]); }
          const fl = P[k + 14] + .025; if (P[k + 1] < fl && P[k + 4] < 0) {
            if (kind === SPARK) { P[k + 1] = fl; P[k + 4] *= -P[k + 18]; P[k + 3] *= .62; P[k + 5] *= .62; P[k + 6] *= .7; }
            else if (kind === SPECK) { P[k + 1] = fl; if (P[k + 4] < -1.2) { P[k + 4] *= -.28; P[k + 3] *= .5; P[k + 5] *= .5; } else { P[k + 3] = P[k + 4] = P[k + 5] = 0; P[k + 16] = 0; P[k + 6] = Math.max(P[k + 6], .6 + (sd % 1)); P[k + 7] = P[k + 6]; } }
            else if (kind === DRIP) { if (P[k + 12] > .5) ring(2, P[k], P[k + 2], P[k + 14], .3, .5, .035, WATER_G, .4); const x = P[k], y = P[k + 14] + .04, z = P[k + 2]; dead = true; if (rnd() < .7) for (let q = 0; q < 2; q++) speck(x, y, z, rr(-.7, .7), rr(.7, 1.5), rr(-.7, .7), WATER, .03, .3, .05); }
            else if (kind === GOO) { dead = true; if (P[k + 8] > .075 && nC < MAX_DEC * .8 && rnd() < .3) { _c3[0] = P[k + 9]; _c3[1] = P[k + 10]; _c3[2] = P[k + 11]; decal(P[k], P[k + 2], P[k + 8] * 2, P[k + 8] * 1.7, sd, 6, _c3, P[k + 20], 14, 0, P[k + 14]); } } } }
      }
      if (dead) { nP--; if (i < nP) P.copyWithin(k, nP * PS, nP * PS + PS); i--; continue; }
      const x = P[k], y = P[k + 1], z = P[k + 2], r = P[k + 9], g = P[k + 10], b = P[k + 11], st = P[k + 19], vx = P[k + 3], vy = P[k + 4], vz = P[k + 5];
      if (kind <= EMBER) { const h = kind === EMBER ? (.55 + .45 * Math.sin(t * 17 + sd * 5)) * Math.min(1, u * 2.4) * .9 + .1 * u : .2 + .8 * u, cg = .35 + .65 * u, cb = u * u; if (st > 0 && vx * vx + vy * vy + vz * vz > .8) spr(x - vx * st * .5, y - vy * st * .5, z - vz * st * .5, P[k + 8], vx * st, vy * st, vz * st, 1, r * h, g * h * cg, b * h * cb, 0); else spr(x, y, z, P[k + 8], 0, 0, 0, 0, r * h * .9, g * h * cg * .9, b * h * cb * .9, 0); }
      else if (kind === PUFF) { light(x, y + .15, z, 1); grey(.8); const f = P[k + 12] * smooth(0, .16, 1 - u) * Math.min(1, u * 1.6); spr(x, y, z, P[k + 8], 0, 0, 0, 2 + (sd / 97) * .99, r * out[0], g * out[1], b * out[2], f); }
      else if (kind === GLINT) { const h = Math.sin(u * Math.PI); spr(x, y, z, P[k + 8] * (.5 + .5 * h), 0, 0, 0, 3, r * h, g * h, b * h, 0); }
      else if (kind === GLOW) { const h = Math.min(1, u * 2); if (st > 0) spr(x, y - vy * st, z, P[k + 8], 0, vy * st * 2, 0, 1, r * h, g * h, b * h, 0); else spr(x, y, z, P[k + 8], 0, 0, 0, 0, r * h, g * h, b * h, 0); }
      else { light(x, y, z, 1); const lm = P[k + 20], q = kind === GOO ? 1 : kind === DRIP ? 1 : .62; let s = P[k + 8]; if (kind === SPECK && P[k + 16] === 0) s *= Math.min(1, u * 3); const cr = r * (out[0] * q + lm), cg = g * (out[1] * q + lm), cb = b * (out[2] * q + lm); if (st > 0 && vx * vx + vy * vy + vz * vz > 2) spr(x, y, z, s, vx * st, vy * st, vz * st, 5, cr, cg, cb, 1); else spr(x, y, z, s, 0, 0, 0, 0, cr, cg, cb, 1); }
    }
  }
  const _c3 = [0, 0, 0];

  function stepMotes(dt, t) {
    if (!level || !nL) return; const E = .5 * (amb[0] + amb[1] + amb[2]);
    for (let i = 0; i < MAX_MOTE; i++) { const k = i * 9; O[k + 6] -= dt;
      if (O[k + 6] <= 0 || (O[k] - fx0) ** 2 + (O[k + 2] - fz0) ** 2 > 260) { const l = ((rnd() < .3 ? 0 : rnd() * nL) | 0) * 7, a = rnd() * TAU, d = rr(.3, 2.9), x = LT[l] + Math.sin(a) * d, z = LT[l + 2] + Math.cos(a) * d; O[k + 7] = O[k + 6] = rr(3.5, 9); if (!level.zoneAt(x, z)) { O[k + 7] = 0; O[k + 6] = rr(.05, .4); continue; } const f = floorAt(x, z, 0);
        O[k] = x; O[k + 1] = rr(f + .3, Math.max(f + 1.4, LT[l + 1] + .7)); O[k + 2] = z; O[k + 3] = rr(-.09, .09); O[k + 4] = rr(-.07, .02); O[k + 5] = rr(-.09, .09); O[k + 8] = rnd() * 50; }
      if (O[k + 7] === 0) continue; const sd = O[k + 8]; O[k] += (O[k + 3] + Math.sin(t * .5 + sd) * .07) * dt; O[k + 1] += (O[k + 4] + Math.sin(t * .37 + sd * 3) * .05) * dt; O[k + 2] += (O[k + 5] + Math.cos(t * .43 + sd * 2) * .07) * dt;
      light(O[k], O[k + 1], O[k + 2], 0); const s = out[0] + out[1] + out[2]; if (s < .9 + E) continue; const age = O[k + 6], fade = Math.min(1, age, O[k + 7] - age), tw = .55 + .45 * Math.sin(t * (.8 + (sd % 1)) + sd * 7), m = Math.min(.34 / s, .085) * (s - .9) / (s + .6) * fade * tw * 1.9; spr(O[k], O[k + 1], O[k + 2], sd % 5 < .6 ? .06 : .028, 0, 0, 0, 0, out[0] * m, out[1] * m, out[2] * m, 0); }
  }

  const _e = new THREE.Euler(), _q = new THREE.Quaternion(), _p = new THREE.Vector3(), _s = new THREE.Vector3(), _m = new THREE.Matrix4();
  const put = (V, i, x, y, z, rx, ry, rz, sx, sy, sz) => { _e.set(rx, ry, rz, 'YXZ'); _q.setFromEuler(_e); _p.set(x, y, z); _s.set(sx, sy, sz); _m.compose(_p, _q, _s); _m.toArray(V.M, i * 16); };
  function stepDebris(dt) {
    const props = level && level.props;
    for (let i = 0; i < nB; i++) { const k = i * DS; B[k + 16] -= dt; if (B[k + 16] <= 0) { nB--; if (i < nB) B.copyWithin(k, nB * DS, nB * DS + DS); i--; continue; }
      const th = HALF_T[B[k + 15]] * B[k + 13];
      if (!B[k + 26]) {
        B[k + 4] -= 12.5 * dt; const x0 = B[k], z0 = B[k + 2]; let x = x0 + B[k + 3] * dt, y = B[k + 1] + B[k + 4] * dt, z = z0 + B[k + 5] * dt;
        if (x < B[k + 17]) { x = B[k + 17]; B[k + 3] *= -.4; } else if (x > B[k + 18]) { x = B[k + 18]; B[k + 3] *= -.4; } if (z < B[k + 19]) { z = B[k + 19]; B[k + 5] *= -.4; } else if (z > B[k + 20]) { z = B[k + 20]; B[k + 5] *= -.4; }
        let fl = floorAt(x, z, B[k + 25]); if (props) for (let q = 0; q < props.length; q++) { const p = props[q], b = p.bb; if (!b || x < b.x0 - .1 || x > b.x1 + .1 || z < b.z0 - .1 || z > b.z1 + .1 || y > p.y + p.h + .5) continue; if (B[k + 1] >= p.y + p.h) fl = Math.max(fl, p.y + p.h); else { const a = x - b.x0 + .1, c = b.x1 + .1 - x, d = z - b.z0 + .1, e = b.z1 + .1 - z, n = Math.min(a, c, d, e); if (n === a) { x = b.x0 - .1; B[k + 3] = -Math.abs(B[k + 3]) * .4; } else if (n === c) { x = b.x1 + .1; B[k + 3] = Math.abs(B[k + 3]) * .4; } else if (n === d) { z = b.z0 - .1; B[k + 5] = -Math.abs(B[k + 5]) * .4; } else { z = b.z1 + .1; B[k + 5] = Math.abs(B[k + 5]) * .4; } x = clamp(x, B[k + 17], B[k + 18]); z = clamp(z, B[k + 19], B[k + 20]); } }
        B[k + 25] = fl; for (let q = 0; q < 3; q++) B[k + 6 + q] += B[k + 9 + q] * dt;
        if (y < fl + th) { y = fl + th; if (B[k + 4] < -1.5) { B[k + 4] *= B[k + 15] === 1 || B[k + 15] === 5 ? -.42 : -.27; B[k + 3] *= .6; B[k + 5] *= .6; for (let q = 9; q < 12; q++) B[k + q] *= .5; if (B[k + 15] !== 1 && B[k + 15] !== 5 && nC < MAX_DEC * .7 && rnd() < .25) { _c3[0] = B[k + 21] * .4; _c3[1] = B[k + 22] * .32; _c3[2] = B[k + 23] * .32; decal(x, z, .2, .18, rnd() * TAU, 6, _c3, B[k + 24], 18, 0, fl); } }
          else { B[k + 4] = 0; const f = Math.max(0, 1 - 9 * dt); B[k + 3] *= f; B[k + 5] *= f; B[k + 10] *= f; const w = 1 - Math.exp(-14 * dt); let far = 0; for (const q of [6, 8]) { const tq = Math.round(B[k + q] / Math.PI) * Math.PI, d = tq - B[k + q]; B[k + q] += d * w; B[k + q + 3] = 0; far += Math.abs(d); } if (far < .03 && Math.abs(B[k + 3]) + Math.abs(B[k + 5]) < .05) B[k + 26] = 1; } }
        B[k] = x; B[k + 1] = y; B[k + 2] = z;
      }
      const sh = smooth(0, 1.1, B[k + 16]); put(deb, i, B[k], B[k + 1] - th * (1 - sh), B[k + 2], B[k + 6], B[k + 7], B[k + 8], B[k + 12] * sh, B[k + 13] * sh, B[k + 14] * sh);
      deb.C[i * 3] = B[k + 21]; deb.C[i * 3 + 1] = B[k + 22]; deb.C[i * 3 + 2] = B[k + 23]; deb.V[i * 2] = B[k + 15]; deb.V[i * 2 + 1] = B[k + 24];
    } deb.commit(nB);
  }
  function stepDecals(dt) {
    const A = D.data; D.n = 0; for (let i = 0; i < nC; i++) { const k = i * CS; C[k + 7] += dt; const age = C[k + 7], L = C[k + 8]; if (age > L) { nC--; if (i < nC) C.copyWithin(k, nC * CS, nC * CS + CS); i--; continue; } if (age < 0) continue;
      const grow = C[k + 6] === 7 ? 1 : .35 + .65 * (1 - Math.exp(-age * 13)) , n = D.n++ * 16; A[n] = C[k]; A[n + 1] = C[k + 1] + (i % 7) * .0008; A[n + 2] = C[k + 2]; A[n + 3] = C[k + 3]; A[n + 4] = C[k + 4] * grow; A[n + 5] = C[k + 5] * grow; A[n + 6] = C[k + 6]; A[n + 7] = smooth(L - 4.5, L, age); A[n + 8] = C[k + 9]; A[n + 9] = C[k + 10]; A[n + 10] = C[k + 11]; A[n + 11] = C[k + 12]; A[n + 12] = C[k + 13]; A[n + 13] = C[k + 14]; }
    D.commit();
  }
  function stepRings(dt) {
    for (let i = 0; i < nQ; i++) { const k = i * RS; Q[k + 5] += dt; const p = Q[k + 5] / Q[k + 6]; if (p >= 1) { nQ--; if (i < nQ) Q.copyWithin(k, nQ * RS, nQ * RS + RS); i--; continue; }
      const R = Q[k + 4] * lerp(Q[k + 15], 1, 1 - (1 - p) * (1 - p)), type = Q[k + 3]; let r = Q[k + 8], g = Q[k + 9], b = Q[k + 10]; if (type === 5) { light(Q[k], Q[k + 1] + .3, Q[k + 2], 1); grey(.62); r *= out[0]; g *= out[1]; b *= out[2]; } else { g *= 1 - p * .4; }
      mark(Q[k], Q[k + 1] + .01, Q[k + 2], 0, R, R, type, p, r, g, b, Q[k + 11], Q[k + 12], Q[k + 13], Math.min(Q[k + 7], R * .45), Q[k + 14]); }
  }
  function telegraphs(sim) {
    const T = sim && sim.telegraphs; if (!T) return; for (let i = 0; i < T.length && i < 14; i++) { const e = T[i], p = clamp(e.p, 0, 1), hot = p > .86 ? 1.7 : 1, r = lerp(.95, 1.15, p) * hot, g = lerp(.46, .15, p) * hot, b = lerp(.12, .05, p) * hot, y = floorAt(e.x, e.z, e.y) + .02;
      if (e.kind === 'line') { const dx = e.x2 - e.x, dz = e.z2 - e.z, L = Math.hypot(dx, dz) || 1; mark((e.x + e.x2) / 2, y, (e.z + e.z2) / 2, Math.atan2(dx, dz), (e.w || 2) / 2, L / 2, 1, p, r, g, b, .85, 0, 0, 0, e.id || 0); } else { const s = slopeAt(e.x, e.z); mark(e.x, y, e.z, 0, e.r, e.r, 0, p, r, g, b, .85, s[0], s[1], 0, e.id || 0); } }
  }
  function drawItem(kind, x, y, z, id, t, pulled, pl) {
    const i = item.n; if (i >= MAX_ITEM) return; const v = kind === 'credit' ? 0 : kind === 'salvage' ? 1 : kind === 'med' ? 2 : 3, ph = (id || 0) * 1.7, fl = floorAt(x, z, y), base = Math.max(y, fl), bob = Math.sin(t * 2.6 + ph) * .05; let ry = t * (v === 0 ? 3.4 : v === 3 ? 1.5 : 1.8) + ph, rx = 0, s = 1, yy;
    if (v === 0) yy = base + .3 + bob; else if (v === 1) { yy = base + .32 + bob; rx = .75; } else if (v === 2) { yy = base + .46 + bob; rx = .3; } else { yy = base + 1.0 + bob * 1.6; s = 1.12; rx = -.15; }
    if (pulled) yy = Math.max(yy, y); put(item, i, x, yy, z, rx, ry, 0, s, s, s); item.C[i * 3] = item.C[i * 3 + 1] = item.C[i * 3 + 2] = 1; item.V[i * 2] = v; item.V[i * 2 + 1] = v === 3 ? .22 : .1; item.n++;
    if (!pulled) mark(x, fl + .01, z, 0, v === 3 ? .46 : .26, v === 3 ? .46 : .26, 3, 0, 0, 0, 0, .5, 0, 0, 0, 0);
    if (pulled && pl) { let dx = x - pl.x, dy = yy - pl.y - 1, dz = z - pl.z; const l = .5 / (Math.hypot(dx, dy, dz) || 1), c = v === 1 ? TEAL : v === 2 ? GREEN : AMBER; dx *= l; dy *= l; dz *= l; spr(x + dx * .6, yy + dy * .6, z + dz * .6, .07, -dx, -dy, -dz, 1, c[0] * .8, c[1] * .8, c[2] * .8, 0); }
    if (v === 3) { mark(x, fl + .02, z, 0, .72, .72, 4, t * .7, .62, .27, .07, .85, 0, 0, 0, 0); const pu = .85 + .15 * Math.sin(t * 3.1); for (let q = 0; q < 6; q++) { const a = t * .7 + q * TAU / 6, h = (q & 1 ? .95 : 1.5) * pu, cx = x + Math.sin(a) * .5, cz = z + Math.cos(a) * .5, cold = q & 1; spr(cx, fl + h / 2, cz, .045, 0, h, 0, 4, cold ? .2 : .6, cold ? .36 : .27, cold ? .55 : .06, 0); }
      if (rnd() < .12 && room()) part(GLOW, x + rr(-.4, .4), fl + .1, z + rr(-.4, .4), 0, rr(.5, .9), 0, rr(.8, 1.5), .035, AMBER, 0, 0, 0, 0, 0, 0, 0, -99); }
    else if (((t * .55 + ph * .37) % 1) < .07) { const h = Math.sin(((t * .55 + ph * .37) % 1) / .07 * Math.PI), c = v === 1 ? TEAL : v === 2 ? GREEN : AMBER; spr(x, yy + .12, z, .2 * h + .06, 0, 0, 0, 3, c[0] * h, c[1] * h, c[2] * h, 0); }
  }
  const TEAL = [.35, 1.15, 1.0];
  function items(dt, t, sim) {
    item.n = 0; const pl = sim && sim.player, K = sim && sim.pickups; let hasKey = false;
    if (K) for (let i = 0; i < K.length; i++) { const p = K[i]; if (p.kind === 'key') hasKey = true; drawItem(p.kind, p.x, p.y, p.z, p.id, t, p.pulled, pl); }
    const lk = level && level.key; if (lk && !lk.taken && !hasKey) drawItem('key', lk.x, lk.y, lk.z, 0, t, false, pl);
    const J = sim && sim.projectiles; if (J) { emA += dt * 38; const n = emA | 0; emA -= n; for (let i = 0; i < J.length && item.n < MAX_ITEM; i++) { const p = J[i], r = (p.r || .2) * 1.15, sp = Math.hypot(p.vx, p.vy, p.vz), st = 1 + Math.min(.5, sp * .04), k = item.n++; put(item, k, p.x, p.y, p.z, -Math.asin(clamp(p.vy / (sp || 1), -1, 1)), Math.atan2(p.vx, p.vz), 0, r, r, r * st); const w = 1 + .18 * Math.sin(t * 21 + i); item.C[k * 3] = w; item.C[k * 3 + 1] = w; item.C[k * 3 + 2] = w; item.V[k * 2] = 4; item.V[k * 2 + 1] = .1; const fl = floorAt(p.x, p.z, p.y - 1); mark(p.x, fl + .01, p.z, 0, r * 1.7, r * 1.7, 3, 0, 0, 0, 0, .55, 0, 0, 0, 0);
      for (let q = 0; q < n; q++) if (room()) goo(p.x + rr(-.08, .08), p.y + rr(-.08, .08), p.z + rr(-.08, .08), p.vx * .25 + rr(-.3, .3), p.vy * .2, p.vz * .25 + rr(-.3, .3), ACIDL, rr(.045, .1), .3); } }
    item.commit(item.n);
  }
  function drawTransients(dt) {
    for (const q of stars) { if (q.t >= q.d) continue; const u = q.t / q.d, s = q.s * (.55 + .4 * u), f = 1 - u * .55, x = q.x + CAM_V.x * .7, y = q.y + CAM_V.y * .7, z = q.z + CAM_V.z * .7, c = q.c; for (let i = 0; i < 6; i++) { const a = q.seed + i * TAU / 6 + Math.sin(i * 5 + q.seed) * .3, L = s * (i & 1 ? .55 : 1), rx = Math.cos(a) * Math.SQRT1_2, up = Math.sin(a), in0 = .5; spr(x + rx * L * in0, y + up * L * in0, z - rx * L * in0, .13 * q.s + .05, -rx * L, -up * L, rx * L, 1, c[0] * f, c[1] * f, c[2] * f, .5); } spr(x, y, z, .26 * q.s * f + .04, 0, 0, 0, 0, 2.7 * f, 2.4 * f, 1.9 * f, .8); q.t += dt; }
    const slot = (clock * 28) | 0; for (let i = 0; i < bolts.length; i++) { const q = bolts[i]; if (q.t <= 0) continue; q.t -= dt; const dx = q.x1 - q.x0, dy = q.y1 - q.y0, dz = q.z1 - q.z0, L = Math.hypot(dx, dy, dz), n = clamp(Math.ceil(L / .2), 3, 11); let px = q.x0, py = q.y0, pz = q.z0; const h = (a, b) => { const v = Math.sin((slot + i * 7.3) * 12.9898 + a * 78.233 + b * 37.7) * 43758.5453; return (v - Math.floor(v)) * 2 - 1; };
      for (let s = 1; s <= n; s++) { const u = s / n, w = s === n ? 0 : q.j * Math.min(1, L); const nx = q.x0 + dx * u + h(s, 1) * w * .6, ny = q.y0 + dy * u + Math.abs(h(s, 2)) * w, nz = q.z0 + dz * u + h(s, 3) * w * .6; const mx = (px + nx) / 2, my = (py + ny) / 2, mz = (pz + nz) / 2; spr(mx, my, mz, .1, nx - px, ny - py, nz - pz, 5, EL2[0] * .28, EL2[1] * .3, EL2[2] * .34, .1); spr(mx, my, mz, .036, nx - px, ny - py, nz - pz, 5, 1.6, 2.1, 2.6, .5); if (h(s, 4) > .62) { const bx = h(s, 5) * .22, by = h(s, 6) * .15 + .05, bz = h(s, 7) * .22; spr(nx + bx / 2, ny + by / 2, nz + bz / 2, .03, bx, by, bz, 5, .6, 1.0, 1.7, .2); } px = nx; py = ny; pz = nz; } }
  }
  function drawArc(dt, sim, ctx) {
    const pl = sim && sim.player, on = pl && pl.state === 'attack' && pl.p >= .22 && pl.p <= .6 && ctx && ctx.bladeTip; if (pl && pl.state === 'attack' && pl.combo) combo = pl.combo;
    if (on && dt > 0) { const b = ctx.bladeBase, q = ctx.bladeTip; const l = ((trHead + TR - 1) % TR) * 8; if (!trN || trail[l + 7] !== trSeg || Math.abs(trail[l + 3] - q.x) + Math.abs(trail[l + 4] - q.y) + Math.abs(trail[l + 5] - q.z) > .02) { const k = trHead * 8; trail[k] = b.x; trail[k + 1] = b.y; trail[k + 2] = b.z; trail[k + 3] = q.x; trail[k + 4] = q.y; trail[k + 5] = q.z; trail[k + 6] = clock; trail[k + 7] = trSeg; trHead = (trHead + 1) % TR; if (trN < TR) trN++;
      if (combo === 3) { specks += dt * 170; while (specks >= 1) { specks--; const u = rr(.72, 1); part(SPARK, lerp(b.x, q.x, u), lerp(b.y, q.y, u), lerp(b.z, q.z, u), rr(-1.4, 1.4), rr(-.2, 2), rr(-1.4, 1.4), rr(.18, .5), rnd() < .3 ? .065 : .038, HOT, 0, 4, 2, .3, .02, 0, 0); } } } }
    const life = combo === 3 ? .2 : .145, ex = combo === 3 ? .16 : .05; while (trN && clock - trail[((trHead - trN + TR) % TR) * 8 + 6] > life) trN--;
    if (trN < 2) { arc.visible = false; return; } arc.visible = true; let v = 0; const at = i => ((trHead - trN + i + TR) % TR) * 8;
    for (let i = 0; i < trN - 1; i++) { const a = at(Math.max(0, i - 1)), b = at(i), c = at(i + 1), d = at(Math.min(trN - 1, i + 2)), brk = trail[b + 7] !== trail[c + 7], a1 = trail[a + 7] !== trail[b + 7] ? b : a, d1 = trail[d + 7] !== trail[c + 7] ? c : d, end = i === trN - 2 ? SUB : SUB - 1;
      for (let s = 0; s <= end; s++) { const u = s / SUB, u2 = u * u, u3 = u2 * u, w0 = -.5 * u3 + u2 - .5 * u, w1 = 1.5 * u3 - 2.5 * u2 + 1, w2 = -1.5 * u3 + 2 * u2 + .5 * u, w3 = .5 * u3 - .5 * u2, tm = brk ? trail[b + 6] - 9 : lerp(trail[b + 6], trail[c + 6], u), age = clamp((clock - tm) / life, 0, 1), inn = .18 + .62 * age;
        for (let e = 0; e < 2; e++) { const f = e ? 1 + ex : inn; const o = v * 3; for (let q = 0; q < 3; q++) { const B0 = trail[a1 + q] * w0 + trail[b + q] * w1 + trail[c + q] * w2 + trail[d1 + q] * w3, T0 = trail[a1 + 3 + q] * w0 + trail[b + 3 + q] * w1 + trail[c + 3 + q] * w2 + trail[d1 + 3 + q] * w3; arcP[o + q] = B0 + (T0 - B0) * f; } arcU[o] = e; arcU[o + 1] = age; arcU[o + 2] = combo === 3 ? 1 : 0; v++; } } }
    arcG.setDrawRange(0, Math.max(0, (v / 2 - 1) * 6)); aP.needsUpdate = aU.needsUpdate = true;
  }

  function clear() {
    nP = nB = nC = nQ = nL = 0; curP = curC = curQ = 0; trN = trHead = 0; emF = emD = emSaw = emA = specks = 0; dyT = .12; bossKill = lastFlash = -9; O.fill(0); for (const q of stars) q.t = q.d; for (const q of bolts) q.t = 0; for (const j of jobs) j.on = false;
    S.n = M.n = D.n = 0; S.commit(); M.commit(); D.commit(); deb.commit(0); item.commit(0); arc.visible = false;
  }
  const api = {
    group,
    setLevel(L) {
      clear(); level = L; sources = []; fires = []; vents = []; flooded = false; if (!L) return; flooded = !!(L.def && L.def.theme === 'flooded'); const R = new RNG((L.seed || 1) ^ 0x5f3a);
      for (const l of L.lamps || []) { if (l.kind === 'fire') fires.push(l); else if ((l.kind === 'monitor' || l.kind === 'station') && R.chance(.75)) sources.push({ x: l.x, y: l.y + R.range(-.35, .1), z: l.z, nx: R.range(-.3, 1), nz: R.range(-.3, 1), t: R.range(.5, 6), n: 0 }); }
      const dmg = L.def && L.def.damage != null ? L.def.damage : .5;
      for (const p of L.props || []) if ((p.kind === 'machine' || p.kind === 'generator' || p.kind === 'console' || p.kind === 'cabinet') && R.chance(dmg * (p.kind === 'cabinet' ? .2 : .5))) { const s = Math.sin(p.rot), c = Math.cos(p.rot), a = R.range(-.35, .35) * p.w, f = p.d * .5 + .05; sources.push({ x: p.x + c * a + s * f, y: p.y + p.h * R.range(.35, .8), z: p.z - s * a + c * f, nx: s, nz: c, t: R.range(1, 9), n: 0 }); }
      for (const d of L.decor || []) { if (d.kind === 'cables' && !d.wall && R.chance(dmg * .7)) sources.push({ x: d.x, y: d.y + .12, z: d.z, nx: R.range(-1, 1), nz: R.range(-1, 1), t: R.range(1, 9), n: 0 }); else if (d.wall && (d.kind === 'pipes' || d.kind === 'vent') && R.chance(.6)) vents.push({ x: d.x + d.nx * .3, y: (d.kind === 'pipes' ? d.y + R.range(.8, 1.9) : d.y), z: d.z + d.nz * .3, nx: d.nx, nz: d.nz, t: R.range(0, 5), n: 0 }); }
    },
    onEvent(ev, sim) { const f = H[ev.type]; if (f) f(GROUND.has(ev.type) ? { ...ev, y: floorAt(ev.x, ev.z, ev.y) } : ev, sim); },
    update(dt, t, sim, ctx) {
      dt = clamp(dt || 0, 0, .05); clock += dt; frame++; const f = ctx && ctx.focus || sim && sim.player; if (f) { fx0 = f.x; fy0 = f.y; fz0 = f.z; }
      gatherLights(ctx); if (dt > 0) { runJobs(dt, sim, ctx); bossDying(dt, sim); ambient(dt, sim, ctx); }
      S.n = 0; M.n = 0; stepDecals(dt); telegraphs(sim); stepRings(dt); stepMotes(dt, clock); items(dt, clock, sim); stepParticles(dt, clock); stepDebris(dt); drawTransients(dt); drawArc(dt, sim, ctx); S.commit(); M.commit();
    },
    clear,
    dispose() { clear(); scene.remove(group); for (const m of [S.mesh, M.mesh, D.mesh, deb.mesh, item.mesh, arc]) { m.geometry.dispose(); m.material.dispose(); } deb.mesh.dispose(); item.mesh.dispose(); atlas.dispose(); level = null; },
    get stats() { return { particles: nP, debris: nB, decals: nC, rings: nQ, sprites: S.n, marks: M.n }; },
  };
  clear(); return api;
}
