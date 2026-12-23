// Flames, embers, steam, lamplit dust, leaves, moths, paw dust, splashes, prints, scratches and debris. Four instanced draw calls, no lights of its own (rig.flash only).
// Everything that is not glowing itself is lit in the vertex shader by the same lamps that light the scene (rig.slots), so dust and leaves are dark where the street is dark.
import { THREE, CAM_V, TAU, clamp, smooth, uniforms } from './shared.js';

const MAX_P = 900, MAX_SPR = 1100, MAX_MARK = 260, MAX_DEB = 120, N_L = 15, PER_LAMP = 46, N_ASH = 46;
const { sin, cos, atan2, hypot, min, max, floor, abs, PI, round } = Math;
const lin = hex => { const c = new THREE.Color(hex); return [c.r, c.g, c.b]; };
const rnd = Math.random, rr = (a, b) => a + (b - a) * rnd(), pick = a => a[(rnd() * a.length) | 0], chance = p => rnd() < p;

// ---- palettes: albedo (linear) for lit particles, HDR for glowing ones ----
const DUST = lin(0xa89c8a), DIRT = lin(0x7d6248), COALDUST = lin(0x35332f), WATER = [.62, .82, .95], STEAM = lin(0xcfd2d2), SMOKE = lin(0x4a4642), RUST = lin(0x8f6f50), WOODDUST = lin(0xb08c62), FUR = lin(0xf0e6d4), FEATHER = lin(0xc9ccd6), CRUMB = lin(0xe2bd84), MOTH = [.13, .115, .09], PETAL = lin(0xb5654e);
const LEAVES = [0xa87c48, 0xb89a58, 0x966446, 0xa28a5a, 0x86784e].map(lin), STRAW = [0xc0a468, 0xa88a4c, 0xcdbb88].map(lin);
const WOOD = [0x9a7548, 0x86633c, 0xb08c5c].map(lin), TERRA = [0xb4603c, 0xa04f30, 0xc07048].map(lin), SOIL = [0x4a3626, 0x3c2c20].map(lin), COAL = [0x2c2c30, 0x3a3a3e].map(lin);
const EMB = [2.6, .85, .13], SPARKC = [2.9, 1.9, .8], WARM = [1.35, .66, .19], GOLD = [2.1, 1.25, .42], PALE = [1.5, 1.45, 1.3], WETC = [.016, .02, .026], DIRTC = [.03, .023, .017];

// ---- instanced batches ----
/** one interleaved dynamic instance buffer; `n` instances are written per frame and only that range is uploaded. Always at least one (degenerate) instance, so every shader is compiled at once */
function makeBatch(geo, cap, names, mat, order) {
  const stride = names.length * 4, data = new Float32Array(cap * stride), buf = new THREE.InstancedInterleavedBuffer(data, stride, 1);
  buf.setUsage(THREE.DynamicDrawUsage); names.forEach((n, i) => geo.setAttribute(n, new THREE.InterleavedBufferAttribute(buf, 4, i * 4)));
  geo.instanceCount = 1; const mesh = new THREE.Mesh(geo, mat); mesh.frustumCulled = false; mesh.renderOrder = order; mesh.matrixAutoUpdate = false;
  const range = { start: 0, count: 0 };
  return { mesh, data, stride, cap, n: 0, commit() { if (!this.n) { data.fill(0, 0, stride); this.n = 1; } geo.instanceCount = this.n; range.count = this.n * stride; buf.updateRanges.length = 0; buf.updateRanges.push(range); buf.needsUpdate = true; } };
}
function quadGeo() {
  const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3)); g.setIndex([0, 1, 2, 0, 2, 3]); return g;
}
const PREMULT = { transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.CustomBlending, blendEquation: THREE.AddEquation, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor };
const HASH = `float h21(vec2 p){ vec3 q=fract(vec3(p.xyx)*.1031); q+=dot(q,q.yzx+33.33); return fract((q.x+q.y)*q.z); }
 float vn(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); return mix(mix(h21(i),h21(i+vec2(1,0)),f.x),mix(h21(i+vec2(0,1)),h21(i+vec2(1,1)),f.x),f.y); }
 vec3 ramp(float f){ return f<.16?vec3(.6,.06,.012):f<.38?vec3(1.35,.23,.03):f<.64?vec3(1.9,.56,.07):f<.88?vec3(2.2,1.05,.2):vec3(2.5,1.8,.7); }`;
// the light of the scene at a point, for something small without a normal (three's own falloff, mean cosine .6)
const LIGHT = `uniform vec4 uLp[${N_L}]; uniform vec3 uLc[${N_L}]; uniform vec3 uAmb;
 vec3 lightAt(vec3 p){ vec3 li=uAmb; for (int i=0;i<${N_L};i++) { vec3 d=p-uLp[i].xyz; float r=length(d), q=r*uLp[i].w; if (q<1.) { q*=q; q=1.-q*q; li+=uLc[i]*q*q/pow(max(r,1.1),1.25); } } return li; }`;
const SNAP = `float texel(){ return 2./(projectionMatrix[1][1]*uRes.y); }
 vec4 snapped(vec4 P, float n){ vec2 s=(P.xy*.5+.5)*uRes; s=floor(s-n*.5+.5)+(position.xy*.5+.5)*n; return vec4((s/uRes)*2.-1.,P.zw); }`;

// Sprites. a: pos, width | b: axis (world vector, full length), shape + seed fraction | c: rgb, alpha | d: lit 0/1, age or parameter, angle, height/width
// 0 pixel-snapped square  1 streak (bright at the +axis end)  2 small lobed puff (d.y = age)  3 plus glint  4 flame tongue (base to tip; alpha = strength)  5 leaf  6 feather  7 sound arc (opens along the axis; d.y = half angle)
// 8 tapered stroke  9 pixel z  10 bird (d.y = wing beat -1..1)
const SPRITE_VS = `attribute vec4 a,b,c,d; uniform vec2 uRes; ${LIGHT} ${SNAP} varying vec2 vQ,vPx; varying vec4 vC; varying vec2 vD; varying float vS,vSeed;
 void main(){ vS=floor(b.w+.001); vSeed=fract(b.w)*97.; vPx=vec2(1.); vQ=position.xy; vC=c; vD=d.yw; if (a.w<=0.) { gl_Position=vec4(2.,2.,2.,1.); return; }
  if (d.x>0.) vC.rgb*=mix(vec3(1.),lightAt(a.xyz),d.x);
  vec4 mv=viewMatrix*vec4(a.xyz,1.); float tx=texel();
  if (vS<.5 || (vS>2.5 && vS<3.5) || (vS>8.5 && vS<9.5)) {
    mv.z+=.12; float n=max(1.,floor(a.w/tx+.5)); if (vS>8.) n=max(5.,floor(n/5.+.5)*5.); else if (vS>2.5) n=floor(n*.5)*2.+1.; vPx=vec2(n); gl_Position=snapped(projectionMatrix*mv,n);
  } else if ((vS>.5 && vS<1.5) || (vS>3.5 && vS<4.5) || (vS>7.5 && vS<8.5)) {
    mv.z+=vS>3.5&&vS<4.5?.2:.12; vec2 ax=(viewMatrix*vec4(b.xyz,0.)).xy; float L=length(ax), w=max(a.w,tx*1.15); vec2 e=L>1e-4?ax/L:vec2(1.,0.); L=max(L,w);
    mv.xy+=e*vQ.x*L*.5+vec2(-e.y,e.x)*vQ.y*w*.5; vPx=vec2(L,w)/tx; gl_Position=projectionMatrix*mv;
  } else {
    float an=d.z; if (vS>6.5 && vS<7.5) { vec2 ax=(viewMatrix*vec4(b.xyz,0.)).xy; an=atan(ax.y,ax.x); } vec2 q=vQ*a.w*.5*vec2(1.,d.w); float s=sin(an),k=cos(an);
    mv.z+=.12+(vS<2.5?a.w*.3:0.); mv.xy+=vec2(q.x*k-q.y*s,q.x*s+q.y*k); vPx=a.w*vec2(1.,d.w)/tx; gl_Position=projectionMatrix*mv;
  } }`;
const SPRITE_FS = `varying vec2 vQ,vPx; varying vec4 vC; varying vec2 vD; varying float vS,vSeed; uniform float uTime; ${HASH}
 void main(){ float u=vQ.x*.5+.5, ay=abs(vQ.y), al=vC.a; int S=int(vS+.5); vec3 o=vC.rgb;
  if (S==1) { if (ay>max(.35+.65*u,1.6/vPx.y)) discard; al*=.35+.65*u; }
  else if (S==2) { float r=length(vQ), an=atan(vQ.y,vQ.x); r*=1.+.1*sin(an*3.+vSeed)+.1*sin(an*5.-vSeed*2.); vec2 px=floor((vQ*.5+.5)*vPx)/max(vPx,1.);
    float n=vn(px*4.2+vSeed)*.6+vn(px*9.-vSeed)*.4, f=1.-r+(n-.5)*.5-vD.x*.62; if (f<.1) discard; float top=vQ.y*.5+f*.6; o*=top>.28?1.15:.72; al*=f>.34?1.:.62; }
  else if (S==3) { vec2 px=abs(floor((vQ*.5+.5)*vPx)-floor(vPx*.5)); if (min(px.x,px.y)>.5) discard; float k=1.-(px.x+px.y)/(vPx.x*.5+.5); al*=k; }
  else if (S==4) { float w=smoothstep(-.12,.2,u)*pow(1.-u,.72)*1.02, y=vQ.y+(vn(vec2(u*2.1-uTime*2.7,vSeed))-.5)*1.25*u;
    float n=vn(vec2(y*2.1+vSeed,u*2.7-uTime*3.3))*.6+vn(vec2(y*4.4-vSeed,u*5.5-uTime*5.4))*.4, f=(1.-abs(y)/max(w,.02))*1.02+(n-.5)*1.3-u*.34-(1.-al)*.95-.07; if (f<0. || w<=0.) discard; al=f<.16?.62:.9; o*=ramp(f); }
  else if (S==5) { float w=(1.-vQ.x*vQ.x)*.95; if (ay>max(w,.02)) discard; o*=vQ.y>0.?1.:.7; }
  else if (S==6) { float y=vQ.y-.45*(vQ.x*vQ.x-.4), w=(1.-vQ.x*vQ.x)*.5+.08; if (abs(y)>w) discard; o*=y>0.?1.:.75; }
  else if (S==7) { float r=length(vQ), q=abs(r-.9)*vPx.x*.5, an=abs(atan(vQ.y,vQ.x)); if (q>.75 || an>vD.x) discard; al*=an>vD.x*.72?.6:1.; }
  else if (S==8) { if (ay>max(.25+.75*u,1.2/vPx.y)) discard; }
  else if (S==9) { vec2 g=floor((vQ*.5+.5)*5.); bool on=g.y>3.5||g.y<.5||abs(g.x-g.y)<.5; if (!on) discard; }
  else if (S==10) { float x=abs(vQ.x), y=vQ.y-vD.x*x*.8+.25*x*x; if (abs(y)>max(.2*(1.2-x),.75/vPx.y)) discard; }
  gl_FragColor=vec4(o*al,al); }`;

// Marks on the ground and on walls. a: pos, angle | b: half x, half z, type, progress | c: rgb, alpha | d: seed, plane (0 ground, 1 wall facing x, 2 wall facing z), lit, -
// 0 ripple ring  1 paw print  2 claw scratches  3 skid streaks  4 wet splat  5 dotted ring
const MARK_VS = `attribute vec4 a,b,c,d; uniform vec3 uV; ${LIGHT} varying vec2 vL; varying vec4 vB,vC; varying float vE;
 void main(){ vec2 l=position.xy*b.xy; float s=sin(a.w),k=cos(a.w); vec2 w=vec2(l.x*k+l.y*s,-l.x*s+l.y*k); vec3 o=d.y<.5?vec3(w.x,0.,w.y):d.y<1.5?vec3(0.,w.y,w.x):vec3(w.x,w.y,0.); vL=l; vB=b; vC=c; vE=d.x; if (d.z>0.) vC.rgb*=lightAt(a.xyz+vec3(0.,.2,0.));
  gl_Position=b.x>0.?projectionMatrix*viewMatrix*vec4(a.xyz+o+uV*.05,1.):vec4(2.,2.,2.,1.); }`;
const MARK_FS = `varying vec2 vL; varying vec4 vB,vC; varying float vE; ${HASH}
 void main(){ int T=int(vB.z+.5); float p=vB.w, r=length(vL), al=0.; vec2 q=vL/vB.xy;
  if (T==0) { float w=max(fwidth(r)*.5,.01), R=vB.x-w; al=step(abs(r-R),w)*step(p*.55,vn(q*2.6+vE)+.12)*(1.-p); }
  else if (T==1) { float f=length((q-vec2(0.,.3))/vec2(.62,.5)); for (int i=0;i<4;i++) { float x=float(i)-1.5; f=min(f,length((q-vec2(x*.46,-.5-.2*(1.-abs(x)*.55)))/vec2(.21,.27))); } al=step(f,1.)*step(p,.35+.65*vn(q*3.+vE)); }
  else if (T==2) { float i=floor((q.x*.5+.5)*3.), x=fract((q.x*.5+.5)*3.)-.5, y=q.y+(i-1.)*.14; al=step(abs(x+.09*sin(y*2.+vE)),.25*(1.-abs(y)*.8))*step(abs(y),.86)*step(p,.95); }
  else if (T==3) { float x=abs(q.x)-.62; al=step(abs(x+.05*sin(q.y*4.+vE)),.17)*step(.42+p*.5,vn(vec2(q.x*5.+vE,q.y*3.5)))*(1.-q.y*q.y); }
  else if (T==4) { float an=atan(q.y,q.x), f=length(q)*(1.+.22*sin(an*3.+vE)+.16*sin(an*5.-vE*2.)); al=step(f+p*.7*vn(q*2.4+vE),.86); }
  else { float an=atan(q.y,q.x)/6.28318; float w=max(fwidth(r)*.8,.014), R=vB.x-w; al=step(abs(r-R),w)*step(.62,fract(an*20.+vE))*(1.-p)*step(p*.8,h21(vec2(floor(an*20.+vE),7.))+.1); }
  al*=vC.a; if (al<.01) discard; gl_FragColor=vec4(vC.rgb*al,al); }`;

// Dust that hangs in the lamplight, and falling ash: entirely in the vertex shader. r: 4 randoms, k: lamp slot (or 99 = ash around the focus)
const MOTE_VS = `attribute vec4 r; attribute float k; uniform vec2 uRes; uniform float uTime,uAsh; uniform vec3 uF; ${LIGHT} ${SNAP} varying vec3 vC;
 void main(){ float t=uTime, e=1., sz=.03, n; vec3 p, dr=vec3(sin(t*.31+r.w*40.),sin(t*.23+r.x*50.),cos(t*.27+r.z*60.)); vec3 alb; gl_Position=vec4(2.,2.,2.,1.); vC=vec3(0.);
  if (k<50.) { vec4 L=uLp[int(k)]; if (L.w<=0.) return; float H=min(L.y+.7,4.6); vec3 q=fract(r.xyz+(vec3(.055,-.03,.035)*t+dr*.09)/vec3(7.,H,7.)); p=vec3(L.x+(q.x-.5)*7.,L.y+.7-q.y*H,L.z+(q.z-.5)*7.);
    e=(1.-smoothstep(2.2,3.5,length(p.xz-L.xz)))*smoothstep(0.,.12,q.y)*(1.-smoothstep(.88,1.,q.y)); float tw=sin(t*(.5+r.w*1.1)+r.x*90.)*.5+.5; e*=.12+.88*tw*tw; if (r.w>.9) sz=.055; alb=vec3(.42,.39,.35); }
  else { if (uAsh<=0.) return; vec3 b=vec3(26.,8.,26.), c=uF+vec3(0.,3.4,0.), v=vec3(.2,-.32-.2*r.w,.1)*t+dr*.3; p=c+mod(r.xyz*b+v-c+b*.5,b)-b*.5; e=smoothstep(0.,.12,.5-abs(p.y-c.y)/b.y)*uAsh*(.6+.4*sin(t*3.+r.x*70.)); sz=r.w>.6?.06:.034; alb=vec3(.3,.29,.28); }
  vec3 li=lightAt(p); float s=max(li.r,max(li.g,li.b)); vC=li*alb*e*smoothstep(.12,.75,s); vC/=1.+1.5*max(vC.r,max(vC.g,vC.b)); if (max(vC.r,vC.b)<.02) return;
  n=max(1.,floor(sz/texel()+.5)); gl_Position=snapped(projectionMatrix*viewMatrix*vec4(p,1.),n); }`;
const MOTE_FS = `varying vec3 vC; void main(){ gl_FragColor=vec4(vC,.35); }`;

// ---- debris: one instanced mesh, every vertex knows its variant and the others collapse to a point ----
function debrisGeo() { // about 1 unit long; colours multiply the instance colour
  const P = [], C = [], V = [], add = (v, geo, col, fn) => { const g = geo.index ? geo.toNonIndexed() : geo, a = g.attributes.position; for (let i = 0; i < a.count; i++) { const p = [a.getX(i), a.getY(i), a.getZ(i)]; if (fn) fn(p); P.push(...p); const q = col * (1 + .12 * sin(((i / 6) | 0) * 7.3 + v)); C.push(q, q, q); V.push(v); } };
  add(0, new THREE.BoxGeometry(1, .07, .2, 2, 1, 1), 1, p => { if (p[0] > .4 && p[2] > 0) p[0] -= .16; if (p[0] < -.4 && p[2] < 0) p[0] += .1; }); for (const x of [-.36, .3]) add(0, new THREE.BoxGeometry(.05, .02, .05), .3, p => { p[0] += x; p[1] += .045; });
  add(1, new THREE.CylinderGeometry(.02, .09, 1, 3), 1.1, p => { const x = p[0]; p[0] = p[1]; p[1] = x; });
  add(2, new THREE.CylinderGeometry(.5, .38, .62, 5, 1, true, 0, 1.5), 1, p => { p[0] -= .3; p[2] -= .3; if (p[1] > 0) p[1] -= abs(p[0]) * .6; });
  add(3, new THREE.IcosahedronGeometry(.5, 0), 1, p => { p[1] *= .75; p[0] *= 1 + .2 * sin(p[2] * 9); });
  add(4, new THREE.BoxGeometry(1, .5, .7), 1);
  const g = new THREE.BufferGeometry(), B = THREE.Float32BufferAttribute; g.setAttribute('position', new B(P, 3)); g.setAttribute('color', new B(C, 3)); g.setAttribute('aVar', new B(V, 1)); g.computeVertexNormals(); return g;
}
function debrisMesh() {
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .9, side: THREE.DoubleSide }), geo = debrisGeo();
  mat.onBeforeCompile = sh => { sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute float aVar,iVar;').replace('#include <begin_vertex>', 'vec3 transformed = abs(aVar-iVar)<.5 ? position : vec3(0.);'); }; mat.customProgramCacheKey = () => 'fxdebris';
  const mesh = new THREE.InstancedMesh(geo, mat, MAX_DEB), iv = new THREE.InstancedBufferAttribute(new Float32Array(MAX_DEB), 1); geo.setAttribute('iVar', iv);
  mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(MAX_DEB * 3).fill(1), 3); mesh.frustumCulled = false; mesh.receiveShadow = true; mesh.count = 1; mesh.instanceMatrix.array.fill(0);
  for (const a of [mesh.instanceMatrix, mesh.instanceColor, iv]) a.setUsage(THREE.DynamicDrawUsage);
  return { mesh, iv: iv.array, commit(n) { if (!n) mesh.instanceMatrix.array.fill(0, 0, 16); mesh.count = max(1, n); mesh.instanceMatrix.needsUpdate = mesh.instanceColor.needsUpdate = iv.needsUpdate = true; } };
}

// ---- records ----
// particle: 0-2 pos, 3-5 vel, 6 life (> life0 = not started yet), 7 life0, 8 size, 9-11 rgb, 12 alpha, 13 kind, 14 seed, 15 gravity, 16 drag, 17 bounce, 18 stretch, 19 growth/s, 20 lit, 21 floor, 22 angle, 23 spin
const PS = 24, PIX = 0, STREAK = 1, PUFF = 2, GLINT = 3, EMBER = 4, LEAF = 5, FEATH = 6, CURL = 7, STROKE = 8, ARC = 9, DROP = 10, STALK = 11, SWIRL = 12, MOTE = 13;
// mark: 0-2 pos, 3 angle, 4-5 half size, 6 growth (final size / size), 7 type, 8 age (< 0 = not started yet), 9 life, 10-12 rgb, 13 alpha, 14 seed, 15 plane, 16 lit
const MS = 17, RING = 0, PRINT = 1, CLAW = 2, SKID = 3, DOTS = 5;
// debris: 0-2 pos, 3-5 vel, 6-8 euler, 9-11 spin, 12-14 scale, 15 variant, 16 life, 17-19 rgb, 20 floor
const DS = 21;

export function createFx(scene, rig) {
  const group = new THREE.Group(); group.name = 'fx'; scene.add(group);
  const uRes = { value: new THREE.Vector2(960, 540) }, uTime = { value: 0 }, uV = { value: CAM_V }, uAsh = { value: 0 }, uF = { value: new THREE.Vector3() }, vp = new THREE.Vector4();
  const uLp = { value: Array.from({ length: N_L }, () => new THREE.Vector4()) }, uLc = { value: Array.from({ length: N_L }, () => new THREE.Vector3()) }, uAmb = { value: new THREE.Vector3() }, U = { uRes, uTime, uV, uAsh, uF, uLp, uLc, uAmb };
  const shader = (vertexShader, fragmentShader) => new THREE.ShaderMaterial({ ...PREMULT, vertexShader, fragmentShader, uniforms: U });
  const SP = makeBatch(quadGeo(), MAX_SPR, ['a', 'b', 'c', 'd'], shader(SPRITE_VS, SPRITE_FS), 12), MK = makeBatch(quadGeo(), MAX_MARK, ['a', 'b', 'c', 'd'], shader(MARK_VS, MARK_FS), 3), DB = debrisMesh();
  const mg = quadGeo(), nm = 13 * PER_LAMP + N_ASH, mr = new Float32Array(nm * 4).map(() => rnd()), mk = new Float32Array(nm); for (let i = 0; i < nm; i++) mk[i] = i < N_ASH ? 99 : (i - N_ASH) % 13;
  mg.setAttribute('r', new THREE.InstancedBufferAttribute(mr, 4)); mg.setAttribute('k', new THREE.InstancedBufferAttribute(mk, 1)); mg.instanceCount = nm;
  const MO = new THREE.Mesh(mg, shader(MOTE_VS, MOTE_FS)); MO.frustumCulled = false; MO.renderOrder = 11; MK.mesh.onBeforeRender = r => { r.getCurrentViewport(vp); uRes.value.set(vp.z, vp.w); };
  group.add(MK.mesh, DB.mesh, MO, SP.mesh);

  const F = new Float32Array(MAX_P * PS), M = new Float32Array(MAX_MARK * MS), D = new Float32Array(MAX_DEB * DS); let np = 0, nk = 0, nd = 0, kn = 0, FY = 0, T = 0, L = null, sim = null;
  const wind = [.16, .06];

  // ---- spawning; every spawner returns the offset of its record, so callers can change single fields ----
  function part(kind, x, y, z, vx, vy, vz, life, size, c, al = 1) {
    const i = (np < MAX_P ? np++ : (rnd() * MAX_P) | 0) * PS; F[i] = x; F[i + 1] = y; F[i + 2] = z; F[i + 3] = vx; F[i + 4] = vy; F[i + 5] = vz; F[i + 6] = F[i + 7] = life; F[i + 8] = size; F[i + 9] = c[0]; F[i + 10] = c[1]; F[i + 11] = c[2]; F[i + 12] = al; F[i + 13] = kind; F[i + 14] = rnd() * .98;
    F[i + 15] = 0; F[i + 16] = 0; F[i + 17] = .3; F[i + 18] = 0; F[i + 19] = 0; F[i + 20] = 1; F[i + 21] = FY; F[i + 22] = rnd() * TAU; F[i + 23] = 0; return i;
  }
  const late = (i, s) => { F[i + 6] += s; return i; };
  function mark(type, x, y, z, angle, hx, hz, life, c, al, grow = 1, plane = 0, lit = 1) {
    const i = (nk < MAX_MARK ? nk++ : kn++ % MAX_MARK) * MS; M[i] = x; M[i + 1] = y; M[i + 2] = z; M[i + 3] = angle; M[i + 4] = hx; M[i + 5] = hz; M[i + 6] = grow; M[i + 7] = type; M[i + 8] = 0; M[i + 9] = life; M[i + 10] = c[0]; M[i + 11] = c[1]; M[i + 12] = c[2]; M[i + 13] = al; M[i + 14] = rnd() * 40; M[i + 15] = plane; M[i + 16] = lit; return i;
  }
  function chunk(v, x, y, z, vx, vy, vz, sx, sy, sz, c, life = 6) {
    const i = (nd < MAX_DEB ? nd++ : (rnd() * MAX_DEB) | 0) * DS; D[i] = x; D[i + 1] = y; D[i + 2] = z; D[i + 3] = vx; D[i + 4] = vy; D[i + 5] = vz; for (let k = 6; k < 9; k++) { D[i + k] = rnd() * TAU; D[i + k + 3] = rr(-9, 9); } D[i + 12] = sx; D[i + 13] = sy; D[i + 14] = sz; D[i + 15] = v; D[i + 16] = life * rr(.8, 1.2); D[i + 17] = c[0]; D[i + 18] = c[1]; D[i + 19] = c[2]; D[i + 20] = FY; return i;
  }
  const own = [0, 1].map(() => ({ x: 0, y: 0, z: 0, r: 0, g: 0, b: 0, t: 0, d: 1, i: 0 })), _c = new THREE.Color();
  function flash(x, y, z, hex, i, d) { rig.flash?.(x, y, z, hex, i, d); const s = own[0].t < own[1].t ? own[0] : own[1]; _c.set(hex); s.x = x; s.y = y; s.z = z; s.r = _c.r; s.g = _c.g; s.b = _c.b; s.i = i; s.t = s.d = d; }

  // ---- building blocks ----
  /** low puffs rolling outward on the ground */
  function dust(x, y, z, n, sp, size, c, al = .5, dx = 0, dz = 0) { for (let k = 0; k < n; k++) { const a = rnd() * TAU, v = sp * rr(.4, 1), i = part(PUFF, x + cos(a) * (.04 + sp * .14), y + rr(.03, .1), z + sin(a) * (.04 + sp * .14), cos(a) * v + dx, rr(.12, .5) * min(1.2, sp), sin(a) * v + dz, rr(.35, .75), size * rr(.65, 1.15), c, al); F[i + 16] = 3.4; F[i + 19] = size * .9; } }
  /** specks thrown up and falling back */
  function specks(x, y, z, n, sp, up, c, size = .034, life = .7, dx = 0, dz = 0) { for (let k = 0; k < n; k++) { const a = rnd() * TAU, v = sp * rr(.3, 1), i = part(PIX, x, y + .04, z, cos(a) * v + dx, up * rr(.5, 1), sin(a) * v + dz, life * rr(.6, 1.2), size * (chance(.25) ? 1.8 : 1), c); F[i + 15] = 7; F[i + 16] = .8; } }
  function drops(x, y, z, n, sp, up, dx = 0, dz = 0) { for (let k = 0; k < n; k++) { const a = rnd() * TAU, v = sp * rr(.3, 1), i = part(DROP, x + cos(a) * .05, y + .03, z + sin(a) * .05, cos(a) * v + dx, up * rr(.45, 1), sin(a) * v + dz, 1.4, chance(.3) ? .05 : .03, WATER, .9); F[i + 15] = 8.5; F[i + 18] = .035; } }
  function ring(x, y, z, r, life, al = .5, delay = 0) { const i = mark(RING, x, y + .012, z, 0, r * .25, r * .25, life, WATER, al, 4); M[i + 8] = -delay; return i; }
  function sparks(x, y, z, n, sp, up, dx = 0, dz = 0) { for (let k = 0; k < n; k++) { const a = rnd() * TAU, v = sp * rr(.3, 1), i = part(STREAK, x, y, z, cos(a) * v + dx, up * rr(.2, 1), sin(a) * v + dz, rr(.16, .42), .032, SPARKC); F[i + 15] = 9; F[i + 18] = .035; F[i + 20] = 0; F[i + 17] = .4; } }
  function motes(x, y, z, n, r, up, c, life, size = .034) { for (let k = 0; k < n; k++) { const a = rnd() * TAU, q = r * sqrtR(), i = part(MOTE, x + cos(a) * q, y + rr(0, .3), z + sin(a) * q, cos(a) * .12, up * rr(.5, 1), sin(a) * .12, life * rr(.6, 1.1), size * (chance(.3) ? 1.8 : 1), c); F[i + 20] = 0; F[i + 16] = .5; } }
  const sqrtR = () => Math.sqrt(rnd());
  function stalks(x, y, z, n, sp, up, cols, len = .16) { for (let k = 0; k < n; k++) { const a = rnd() * TAU, v = sp * rr(.3, 1), i = part(STALK, x + cos(a) * .08, y + .05, z + sin(a) * .08, cos(a) * v, up * rr(.4, 1), sin(a) * v, rr(1.1, 2.4), .03, pick(cols)); F[i + 15] = 5; F[i + 16] = 1.6; F[i + 17] = 0; F[i + 18] = len * rr(.6, 1.2); F[i + 23] = rr(-8, 8); } }
  function leaf(x, y, z, vx, vy, vz, c, life, size = .15) { const i = part(LEAF, x, y, z, vx, vy, vz, life, size * rr(.8, 1.15), c); F[i + 15] = .9; F[i + 16] = 2; F[i + 17] = 0; F[i + 18] = .6; F[i + 23] = rr(-3, 3); return i; }
  function kickLeaves(x, y, z, n, sp, up) { for (let k = 0; k < n; k++) { const a = rnd() * TAU, v = sp * rr(.3, 1), i = leaf(x + cos(a) * .1, y + .05, z + sin(a) * .1, cos(a) * v, up * rr(.5, 1), sin(a) * v, pick(LEAVES), rr(1.4, 2.8)); F[i + 15] = 3; } }
  function glint(x, y, z, size, life, c, vy = 0) { const i = part(GLINT, x, y, z, 0, vy, 0, life, size, c); F[i + 20] = 0; return i; }
  function planks(x, y, z, n, sp, up, cols, len = .5) { for (let k = 0; k < n; k++) { const a = rnd() * TAU, v = sp * rr(.35, 1), s = len * rr(.5, 1.1); chunk(k % 3 === 2 ? 1 : 0, x + cos(a) * .2, y + rr(.1, .5), z + sin(a) * .2, cos(a) * v, up * rr(.4, 1), sin(a) * v, s, k % 3 === 2 ? .5 : .55, k % 3 === 2 ? .5 : .6, pick(cols), 7); } }
  function splinters(x, y, z, n, sp, up, cols) { for (let k = 0; k < n; k++) { const a = rnd() * TAU, v = sp * rr(.3, 1), i = part(STALK, x, y, z, cos(a) * v, up * rr(.3, 1), sin(a) * v, rr(.5, 1.1), .03, pick(cols)); F[i + 15] = 8; F[i + 16] = .8; F[i + 17] = .25; F[i + 18] = rr(.06, .15); F[i + 23] = rr(-16, 16); } }

  // ---- what is underfoot ----
  const ground = (x, z) => { const y = sim?.nav?.floor ? sim.nav.floor(x, z) : 0; return y === y && y != null ? y : 0; };
  /** 0 dry, 1 puddle or slick, 2 running or deep water */
  function wetAt(x, z) {
    if (!L) return 0; for (const h of L.hazards) { if (h.kind === 'gutter' && x > h.x0 && x < h.x1 && z > h.z0 && z < h.z1) return 2; if (h.kind === 'slick' && hypot(x - h.x, z - h.z) < h.r * .85) return 1; }
    for (const p of puddles) if (abs(x - p.x) < p.s && abs(z - p.z) < p.s && hypot(x - p.x, z - p.z) < p.s * .75) return 1; return 0;
  }
  /** what flies up when it is stirred: 1 leaves, 2 straw, 3 garden soil, 4 dirt, 0 stone or planks */
  function softAt(x, z) { if (!L) return 0; for (const p of litterD) if (abs(x - p.x) < p.s && abs(z - p.z) < p.s) return p.kind === 'leaves' ? 1 : 2; const b = L.bandAt ? L.bands[L.bandAt(x, z)] : null; return b?.ground === 'garden' ? 3 : b?.ground === 'dirt' ? 4 : 0; }
  const softProp = p => p && (p.kind === 'hay' || p.kind === 'haycart' ? 2 : p.kind === 'hedge' ? 1 : p.kind === 'sacks' || p.kind === 'bed' ? 5 : 0);
  /** a burst under the paws or under something that lands; k = strength 0..1.5 */
  function stir(x, y, z, k, on, dx = 0, dz = 0) {
    FY = y; const w = on ? 0 : wetAt(x, z), s = on ? softProp(on) : softAt(x, z), n = k * 6;
    if (w) { drops(x, y, z, 4 + n * 1.6 | 0, .8 + k, 1.4 + k * 1.3, dx, dz); ring(x, y, z, .4 + k * .35, .7, .55); if (k > .6) ring(x, y, z, .3 + k * .25, .6, .4, .14); return; }
    if (s === 1) kickLeaves(x, y, z, 2 + n * .8 | 0, .9 + k, 1.2 + k); else if (s === 2) stalks(x, y, z, 3 + n | 0, .8 + k, 1.2 + k, STRAW); else if (s === 3) { specks(x, y, z, 3 + n * .7 | 0, .7 + k * .5, 1 + k, SOIL[0]); if (chance(.5 * k)) kickLeaves(x, y, z, 2, .8, 1.3); }
    dust(x, y, z, (s === 1 || s === 2 ? 1 : 2) + n * .8 | 0, .5 + k * .9, .17 + k * .09, s >= 3 && s < 5 ? DIRT : DUST, .34 + k * .16, dx, dz); if (!s && k > .5) specks(x, y, z, k * 5 | 0, .9, 1.1, DUST);
  }
  const RX = Math.SQRT1_2, UX = -Math.SQRT1_2 * CAM_V.y, UY = Math.hypot(CAM_V.x, CAM_V.z); // screen right = (RX,0,-RX), screen up = (UX,UY,UX)
  /** short strokes fanned out in the picture plane above a point */
  function strokes(x, y, z, n, spread, r, len, c, sp = .9, life = .34) { for (let k = 0; k < n; k++) { const a = (n > 1 ? k / (n - 1) - .5 : 0) * spread, s = sin(a), u = cos(a), dx = RX * s + UX * u, dy = UY * u, dz = -RX * s + UX * u, i = part(STROKE, x + dx * r, y + dy * r, z + dz * r, dx * sp, dy * sp, dz * sp, life, .05, c); F[i + 16] = 5; F[i + 18] = len * (k % 2 ? .75 : 1); F[i + 20] = 0; } }
  /** sound arcs travelling along dx,dz */
  function arcs(x, y, z, dx, dz, n, size, c, half = .6, sp = 1.7) { for (let k = 0; k < n; k++) { const i = late(part(ARC, x, y, z, dx * sp, .12, dz * sp, .3, size, c, .85), k * .085); F[i + 18] = half; F[i + 19] = size * 3.2; F[i + 20] = 0; F[i + 16] = 2; } }
  function swirl(x, y, z, n, r, up, life, c, c2) { for (let k = 0; k < n; k++) { const q = k / n, i = late(part(SWIRL, x, y + rr(0, .15), z, r * rr(.8, 1.1), up * rr(.75, 1.1), 3.4, life * rr(.75, 1), chance(.35) ? .062 : .034, k % 3 ? c : c2), q * .7); F[i + 20] = 0; F[i + 22] = q * TAU * 2; } }
  const near = (list, x, z, r = 1.5) => { let b = null, bd = r; if (list) for (const e of list) { const d = hypot(e.x - x, e.z - z); if (d < bd) { bd = d; b = e; } } return b; };

  // ---- one-off work at a person's place; also repeated while the work goes on ----
  function work(act, x, z, face, k = 1) {
    const fx = sin(face), fz = cos(face), px = x + fx * .75, pz = z + fz * .75, y = FY = ground(px, pz);
    switch (act) {
      case 'shovel': case 'coal': dust(px, y + .1, pz, 2 * k | 0, .5, .2, COALDUST, .6); specks(px, y + .2, pz, 5 * k | 0, .7, 1.5, COAL[1], .04); break;
      case 'sweep': case 'broom': dust(px, y, pz, 2 * k | 0, .35, .17, DUST, .34, fx * .7, fz * .7); specks(px, y, pz, 3, .3, .5, DUST, .034, .5, fx * .8, fz * .8); break;
      case 'rake': kickLeaves(px, y, pz, 3 * k | 0, .6, .8); break;
      case 'hammer': case 'forge': case 'weld': case 'grind': case 'anvil': sparks(px, y + 1, pz, 7 * k | 0, 1.3, 1.8); break;
      case 'scrub': case 'wash': case 'mop': case 'pour': drops(px, y + .3, pz, 4, .5, 1); break;
      case 'cook': case 'stir': break;
      case 'carry': case 'load': case 'stack': case 'pack': dust(px, y, pz, 2, .4, .16, DUST, .32); break;
    }
  }

  // ---- events ----
  function onEvent(ev, s) {
    sim = s || sim; const { x, y, z } = ev, c = sim?.cat, gy = c ? (c.gy ?? c.y ?? 0) : 0, on = c?.on || null; FY = c ? gy : y || 0;
    switch (ev.type) {
      case 'jump': stir(x, gy, z, .3, on); break;
      case 'land': { const k = clamp(.3 + (ev.drop || 0) * .22, .3, 1) + (ev.hard ? .5 : 0); if ((ev.drop || 0) > .15 || ev.hard) stir(x, gy, z, k, on); if (ev.surf === 'water') splash(x, gy, z, .7); break; }
      case 'dash': { const f = c?.face || 0; stir(x - sin(f) * .3, gy, z - cos(f) * .3, .75, on, -sin(f) * .9, -cos(f) * .9); break; }
      case 'splash': splash(x, gy, z, 1); break;
      case 'slip': { const f = c?.face || 0; mark(SKID, x, gy + .012, z, f + PI, .15, .55, 5, WETC, .5); mark(SKID, x + sin(f) * .7, gy + .012, z + cos(f) * .7, f + PI + .3, .15, .4, 5, WETC, .45); drops(x, gy, z, 8, 1.1, 1.3, sin(f) * 1.4, cos(f) * 1.4); ring(x, gy, z, .45, .6, .45); break; }
      case 'scratch': claw(c); break;
      case 'bump': { const f = c?.face || 0, bx = x + sin(f) * .5, bz = z + cos(f) * .5; dust(bx, gy + .3, bz, 3, .5, .16, DUST, .4); specks(bx, gy + .4, bz, 4, .6, .5, DUST); break; }
      case 'treat': FY = max(0, y - .02); glint(x, y + .3, z, .3, .42, GOLD, .5); specks(x, y + .08, z, 7, .7, 1.2, CRUMB, .036, .6); motes(x, y + .1, z, 5, .22, .8, WARM, .8); break;
      case 'discover': { const big = ev.kind !== 'curio', r = big ? 1.05 : .62, g = ground(x, z), yy = big && c ? gy : g; FY = yy; mark(DOTS, x, yy + .015, z, 0, r * .35, r * .35, big ? 1.1 : .85, WARM, .75, 2.9, 0, 0); ringMotes(x, max(yy + .1, y - .2), z, big ? 18 : 11, r * .55, big ? .9 : .65, big ? 1.4 : 1.1); glint(x, max(y, yy) + .5, z, big ? .42 : .3, big ? .9 : .7, GOLD, .9); if (big) for (const a of [1, 3, 5]) late(glint(x + cos(a) * .4, max(y, yy) + .3 + a * .12, z + sin(a) * .4, .2, .4, WARM, .6), a * .1); break; }
      case 'ability': FY = gy; swirl(x, gy + .05, z, 34, .62, 1.05, 1.5, WARM, GOLD); late(glint(x, gy + 1.2, z, .42, .8, GOLD, .35), .8); mark(DOTS, x, gy + .015, z, 0, .3, .3, 1.2, WARM, .7, 2.6, 0, 0); flash(x, gy + 1.3, z, 0xffb060, 7, .8); break;
      case 'escape': stir(x, gy, z, .45, on); motes(x, gy + .5, z, 4, .3, .7, WARM, .9); break;
      case 'crossed': motes(x, gy + .4, z, 5, .35, .7, WARM, .9); break;
      case 'scare': { const a = clamp(ev.amount ?? .4, .15, 1); strokes(HEAD.x, HEAD.y + .1, HEAD.z, a > .3 ? 5 : 3, 1.9, .3, .16 + a * .08, PALE); break; }
      case 'yelp': strokes(x, y + .45, z, 3, 1.3, .25, .16, PALE); break;
      case 'bark': { const d = near(sim?.dogs, x, z), f = d ? d.face : c ? atan2(c.x - x, c.z - z) : 0, k = ev.kind === 'baffled' ? 1 : ev.kind === 'alert' ? 3 : 2; arcs(x + sin(f) * .72, y + .12, z + cos(f) * .72, sin(f), cos(f), k, k > 1 ? .3 : .2, PALE); break; }
      case 'hiss': { const q = ev.who === 'rival' ? near(sim?.cats, x, z) : c, f = q?.face || 0, hx = ev.who === 'rival' ? x + sin(f) * .5 : HEAD.x + sin(f) * .16, hy = ev.who === 'rival' ? .62 : HEAD.y, hz = ev.who === 'rival' ? z + cos(f) * .5 : HEAD.z + cos(f) * .16; arcs(hx, hy, hz, sin(f), cos(f), 2, .15, PALE, .75, 1.2); specks(hx, hy, hz, 5, .35, .5, WATER, .03, .35, sin(f) * 1.5, cos(f) * 1.5); break; }
      case 'swipe': { const q = near(sim?.cats, x, z), f = q?.face || 0; for (let k = -1; k < 2; k++) { const i = part(STROKE, x + sin(f) * .55 + cos(f) * k * .1, y + .1, z + cos(f) * .55 - sin(f) * k * .1, sin(f) * .8, -.9, cos(f) * .8, .2, .045, PALE); F[i + 18] = .26; F[i + 20] = 0; } break; }
      case 'meow': { const f = c?.face || 0; arcs(HEAD.x + sin(f) * .16, HEAD.y, HEAD.z + cos(f) * .16, sin(f) * .7, cos(f) * .7, 2, .14, PALE, .6, 1); break; }
      case 'whistle': { const q = near(sim?.people, x, z), f = q?.face || 0; arcs(x + sin(f) * .3, y, z + cos(f) * .3, sin(f), cos(f), 3, .18, PALE, .5, 1.6); break; }
      case 'purr': FY = gy; for (let k = 0; k < 3; k++) { const i = mark(DOTS, x, gy + .015, z, 0, .32, .32, 1.3, WARM, .27, 2.1, 0, 0); M[i + 8] = -k * .6; } for (let k = 0; k < 3; k++) { const i = late(part(MOTE, x + rr(-.25, .25), gy + .5, z + rr(-.25, .25), 0, .38, 0, 1.5, .06, WARM), k * .5); F[i + 20] = 0; } break;
      case 'sleep': zzz(); break;
      case 'home': motes(x, gy + .2, z, 9, .6, .5, WARM, 2); break;
      case 'sniff': FY = ground(x, z); motes(x, y, z, 3, .2, .4, WARM, .7); break;
      case 'eat': case 'bowl': FY = y; specks(x, y + .1, z, 3, .3, .6, CRUMB, .03, .4); break;
      case 'crash': crash(ev.kind, x, z); break;
      case 'creak': { FY = ground(x, z); if (ev.kind === 'bale') { stalks(x, y - .2, z, 9, .3, .2, STRAW); dust(x, y - .2, z, 2, .3, .16, DUST, .4); } else if (ev.kind === 'pot') { for (let k = 0; k < 4; k++) late(part(PUFF, x + rr(-.1, .1), y - .1, z, 0, -.7, 0, .7, .13, DIRT, .5), k * .12); specks(x, y, z, 16, .3, .3, DIRT, .045, 1.6); for (let k = 0; k < 3; k++) leaf(x, y, z, rr(-.3, .3), .2, rr(-.3, .3), PETAL, 2.2, .1); } else { splinters(x, y, z, 11, .9, .9, WOOD); specks(x, y, z, 12, .5, .3, WOODDUST, .042, 1.1); dust(x, y - .2, z, 4, .4, .17, WOODDUST, .5); } break; }
      case 'thud': FY = ground(x, z); dust(x, FY, z, 6, 1, .2, DUST, .45); specks(x, FY, z, 5, .8, 1, DUST); break;
      case 'flutter': FY = ground(x, z); for (let k = 0; k < 4; k++) { const i = part(FEATH, x + rr(-.2, .2), y + .1, z + rr(-.2, .2), rr(-.8, .8), rr(.8, 1.7), rr(-.8, .8), rr(1.6, 2.8), .15, FEATHER); F[i + 15] = .9; F[i + 16] = 2.4; F[i + 17] = 0; F[i + 18] = .5; F[i + 23] = rr(-2.5, 2.5); } dust(x, FY, z, 2, .7, .14, DUST, .34); break;
      case 'rivalYields': FY = 0; dust(x, 0, z, 4, .9, .17, DUST, .4); break;
      case 'rustle': { FY = ground(x, z); if (ev.kind === 'leaves') kickLeaves(x, FY, z, 8, 1, 1.4); else if (ev.kind === 'papers') for (let k = 0; k < 2; k++) { const i = leaf(x, FY + .1, z, rr(-.7, .7), rr(.7, 1.3), rr(-.7, .7), FUR, 1.6, .17); F[i + 15] = 2.4; } else specks(x, FY, z, 4, .5, .7, DUST); break; }
      case 'whoa': { const v = near(sim?.vehicles, x, z, 3); hooves(v, x, z, 9); break; }
      case 'drayGo': FY = ground(x, z); dust(x, FY, z, 4, .7, .19, DUST, .4); hooves(sim?.dray?.p, x, z, 4); break;
      case 'lampLit': glint(x, y, z, .5, .55, GOLD); sparks(x, y, z, 6, .6, .8); motes(x, y - .1, z, 5, .15, .5, WARM, .8); flash(x, y, z, 0xffb060, 9, .5); break;
      case 'gateOpen': case 'exitOpen': if (ev.kind === 'cart') { FY = 0; dust(x, 0, z, 5, .8, .19, DUST, .4); break; } FY = ground(x, z); for (let k = 0; k < 4; k++) { const W = L?.axis === 'W', o = k % 2 ? .75 : -.75, h = .3 + (k >> 1) * 1.1; dust(x + (W ? 0 : o), h, z + (W ? o : 0), 1, .25, .15, RUST, .5); specks(x + (W ? 0 : o), h, z + (W ? o : 0), 5, .25, .3, RUST, .036, .9); } break;
      case 'homeDoor': { const W = L?.axis === 'W', w = (L?.home?.door?.w || 1.5) * .5; FY = 0; for (let k = 0; k < 48; k++) { const o = rr(-w, w), v = rr(.9, 2.6), i = late(part(MOTE, x + (W ? -.3 : o), rr(.25, 2), z + (W ? o : -.3), W ? v : o * .25, rr(-.05, .28), W ? o * .25 : v, rr(1.2, 2.4), chance(.25) ? .056 : .03, k % 3 ? GOLD : WARM), k * .03); F[i + 20] = 0; F[i + 16] = .45; } flash(x + (W ? .7 : 0), 1.5, z + (W ? 0 : .7), 0xffa850, 12, .9); break; }
      case 'work': { const p = near(sim?.people, x, z, .8); work(ev.act, x, z, p ? p.face : 0, 1.6); break; }
      case 'caught': stir(x, gy, z, .8, on); break;
      case 'newRun': case 'level': wetPaw = 0; break;
    }
  }
  function splash(x, y, z, k) { FY = y; drops(x, y, z, 24 * k | 0, 1.9, 3); ring(x, y, z, .75, .85, .7); ring(x, y, z, .55, .75, .5, .16); for (let q = 0; q < 2; q++) ring(x + rr(-.45, .45), y, z + rr(-.45, .45), .22, .5, .45, rr(.25, .45)); wetPaw = 1; }
  function ringMotes(x, y, z, n, r, up, life) { for (let k = 0; k < n; k++) { const a = k / n * TAU, i = part(MOTE, x + cos(a) * r, y + rr(0, .12), z + sin(a) * r, cos(a) * .4, up * rr(.5, 1), sin(a) * .4, life * rr(.65, 1.1), k % 3 ? .034 : .062, k % 2 ? WARM : GOLD); F[i + 20] = 0; F[i + 16] = 1.4; } }
  function zzz() { const f = sim?.cat?.face || 0; for (let k = 0; k < 2; k++) { const i = late(part(CURL, HEAD.x + sin(f) * .08, HEAD.y + .18, HEAD.z + cos(f) * .08, .1, .3, -.1, 1.8, .15, PALE, .7), k * 1); F[i + 20] = 0; } }
  /** three fresh lines in the wall under the front paws, with shavings */
  function claw(c, up = .45) {
    if (!c) return; const J = c.jump, climbing = c.state === 'climb' && J, nx = climbing ? J.nx : 0, nz = climbing ? J.nz : 0; let wx = climbing && (nx || nz) ? nx : sin(c.face), wz = climbing && (nx || nz) ? nz : cos(c.face); if (climbing && (nx || nz) && wx * sin(c.face) + wz * cos(c.face) < 0) { wx = -wx; wz = -wz; }
    const X = abs(wx) > abs(wz), sx = X ? Math.sign(wx) : 0, sz = X ? 0 : Math.sign(wz), x = c.x + sx * .235 + (X ? 0 : rr(-.12, .12)), z = c.z + sz * .235 + (X ? rr(-.12, .12) : 0), y = c.y + up + rr(-.06, .06);
    if (sx <= 0 && sz <= 0) mark(CLAW, x, y, z, rr(-.12, .12), .13, .2, 7, [.4, .33, .25], .75, 1, X ? 1 : 2); FY = ground(c.x, c.z);
    for (let k = 0; k < 4; k++) { const i = part(STALK, x - sx * .03, y, z - sz * .03, -sx * rr(.3, 1) + rr(-.4, .4), rr(-.2, .7), -sz * rr(.3, 1) + rr(-.4, .4), rr(.4, .8), .03, pick(WOOD)); F[i + 15] = 8; F[i + 18] = rr(.05, .09); F[i + 23] = rr(-14, 14); }
    if (chance(.5)) dust(x - sx * .05, y, z - sz * .05, 1, .3, .13, DUST, .34);
  }
  function crash(kind, x, z) {
    const y = FY = ground(x, z);
    if (kind === 'crate') { planks(x, y, z, 13, 2.3, 3.4, WOOD, .6); splinters(x, y + .3, z, 16, 2.4, 3, WOOD); dust(x, y, z, 10, 1.7, .28, WOODDUST, .5); specks(x, y + .2, z, 12, 1.8, 2.4, WOODDUST); }
    else if (kind === 'pot') { for (let k = 0; k < 9; k++) { const a = rnd() * TAU, v = rr(.5, 1.7), s = rr(.13, .26); chunk(2, x, y + .12, z, cos(a) * v, rr(1, 2.6), sin(a) * v, s, s, s, pick(TERRA), 8); } for (let k = 0; k < 9; k++) { const a = rnd() * TAU, v = rr(.2, 1), s = rr(.05, .12); chunk(3, x, y + .1, z, cos(a) * v, rr(.6, 1.8), sin(a) * v, s, s, s, pick(SOIL), 7); } specks(x, y, z, 12, 1.2, 1.8, DIRT); dust(x, y, z, 5, 1, .2, DIRT, .5); for (let k = 0; k < 4; k++) leaf(x, y + .2, z, rr(-1, 1), rr(1, 2), rr(-1, 1), k ? PETAL : LEAVES[4], 4, .12); }
    else { for (let k = np, e = (stalks(x, y, z, 38, 2.1, 2.7, STRAW, .19), np); k < e; k++) { F[k * PS + 6] *= 2.4; F[k * PS + 7] *= 2.4; } dust(x, y, z, 14, 2.1, .3, STRAW[0], .42); specks(x, y, z, 12, 1.7, 1.9, STRAW[2]); }
    if (wetAt(x, z)) splash(x, y, z, .8);
  }
  /** iron shoes on cobbles; v = vehicle or the dray prop */
  function hooves(v, x, z, n) { let hx = x, hz = z, dx = 0, dz = 0, y = -.12; if (v && v.len != null) { const r = v.rot ?? 0; dx = sin(r); dz = cos(r); const q = v.len * .5 - (v.horse || 2) * .3; hx = v.x + dx * q; hz = v.z + dz * q; y = v.y ?? -.12; } FY = y; for (const s of [-.22, .22]) sparks(hx + dz * s, y + .06, hz - dx * s, n, 1, 1.1, dx * 1.3, dz * 1.3); dust(hx, y, hz, 3, .7, .18, DUST, .4); if (n > 5) flash(hx, .7, hz, 0xffb468, 3, .14); }

  // ---- the level ----
  let puddles = [], litterD = [], fires = [], moths = [], vents = [], drift = null, wetPaw = 0, spd = 0, clawT = 0, zT = 0, dripT = 0, leafT = 0, workT = 0, px = NaN, pz = 0; const HEAD = new THREE.Vector3(), breath = new WeakMap();
  const vent = (kind, x, y, z, o) => vents.push({ kind, x, y, z, acc: rnd(), ph: rnd() * 9, ...o });
  function setLevel(level) {
    L = level; const D = L.def || {}, th = D.theme; puddles = L.decor.filter(d => d.kind === 'puddle'); litterD = L.decor.filter(d => d.kind === 'leaves' || d.kind === 'straw'); vents = []; moths = [];
    fires = L.lamps.filter(l => l.kind === 'fire').map(l => { const p = l.prop != null ? L.props.find(p => p.id === l.prop) : null; return { l, x: p ? p.x : l.x, z: p ? p.z : l.z, y: p ? (p.y || 0) + (p.h || 1) - .13 : l.y - .6, acc: 0, sm: 0, tongues: Array.from({ length: 7 }, (_, i) => { const a = i / 6 * TAU + .4, r = i === 6 ? 0 : .19; return { x: cos(a) * r, z: sin(a) * r, h: i === 6 ? 1.05 : .5 + .28 * rnd(), w: i === 6 ? .34 : .22, s: rnd() * .97, p: rnd() * 9 }; }) }; });
    L.lamps.forEach((l, i) => { if (l.kind === 'gas' && (i * 7 + 3) % 10 < 5) moths.push({ l, n: 1 + i % 3, s: i * 3.7 }); });
    L.decor.forEach((d, i) => { if (d.kind === 'grate' && i % 3) vent('steam', d.x, ground0(d.x, d.z) + .03, d.z, { r: (d.s || .4) * .5 }); });
    for (const l of L.lots) { const cx = (l.x0 + l.x1) / 2, cz = (l.z0 + l.z1) / 2; if (l.kind === 'factory' || (l.kind === 'warehouse' && th === 'industrial' && l.id % 3 === 0)) vent('chimney', cx, roof(l) + 1.6, cz, { r: .18, guess: true }); else if (l.kind === 'ship') vent('funnel', cx, roof(l) + 1.2, cz, { r: .25, guess: true }); }
    if (L.home) { const r = L.home.rect, W = L.axis === 'W', s = L.props.find(p => p.kind === 'stove'); vent('pot', s ? s.x : W ? r.x0 + .6 : r.x0 + 1.1, (s ? (s.y || 0) + (s.h || 1.5) : 1.6) + .22, s ? s.z : W ? r.z0 + 1.1 : r.z0 + .6, { r: .1 }); }
    if (L.emitters) useEmitters(L.emitters);
    uAsh.value = th === 'industrial' ? 1 : 0; drift = th === 'townhouse' || th === 'mansion' ? 1 : th === 'tenement' ? .4 : 0;
  }
  const ground0 = (x, z) => { for (const r of L.floors) if (x > r.x0 && x < r.x1 && z > r.z0 && z < r.z1) return r.y ?? -.12; return 0; };
  const roof = l => { let h = 1; if (l.hs) for (const v of l.hs) h = max(h, v); return h * 3.3; };
  /** real positions replace the guessed ones of the same kind */
  function useEmitters(list) { const have = {}; for (const e of list) have[e.kind] = 1; vents = vents.filter(v => !(v.guess && have[v.kind])); for (const e of list) vent(e.kind, e.x, e.y, e.z, { r: e.r || .15 }); known = list; }
  let known = null;
  function clear() { np = nk = nd = 0; own[0].t = own[1].t = 0; wetPaw = 0; px = NaN; known = null; vents = []; fires = []; moths = []; puddles = []; litterD = []; L = null; sim = null; SP.n = MK.n = 0; SP.commit(); MK.commit(); DB.commit(0); for (const v of uLp.value) v.set(0, 0, 0, 0); for (const v of uLc.value) v.set(0, 0, 0); uAsh.value = 0; }

  // ---- things that go on by themselves ----
  const REACH = 17, close = (x, z, r = REACH) => abs(x - uF.value.x) < r && abs(z - uF.value.z) < r;
  function smokePuff(x, y, z, size, c, al, up, life) { const i = part(PUFF, x, y, z, wind[0] * 1.5 + rr(-.06, .06), up * rr(.8, 1.2), wind[1] * 1.5 + rr(-.06, .06), life * rr(.8, 1.2), size, c, al); F[i + 19] = size * .55; F[i + 21] = -9; F[i + 16] = .15; return i; }
  function ember(x, y, z, r, up, life, size = .034) { const a = rnd() * TAU, i = part(EMBER, x + cos(a) * r * rnd(), y, z + sin(a) * r * rnd(), wind[0] + rr(-.15, .15), up * rr(.7, 1.3), wind[1] + rr(-.15, .15), life * rr(.6, 1.2), chance(.25) ? size * 1.8 : size, EMB); F[i + 20] = 0; F[i + 21] = -9; return i; }
  function ambient(dt, ctx) {
    const room = np < MAX_P * .72; if (!room) return;
    for (const f of fires) { if (!close(f.x, f.z)) continue; const lv = f.l.level ?? f.l.on ?? 1; f.acc += dt * 7 * lv; while (f.acc > 1) { f.acc--; ember(f.x, f.y + .25, f.z, .2, 1, 1.5); } f.sm += dt * 1.5 * lv; if (f.sm > 1) { f.sm = rr(0, .4); smokePuff(f.x + rr(-.08, .08), f.y + .95, f.z + rr(-.08, .08), .13, SMOKE, .34, .85, 1.3); } }
    for (const v of vents) {
      if (abs(v.x - uF.value.x) > REACH + v.y || abs(v.z - uF.value.z) > REACH + v.y) continue; const gust = .55 + .45 * sin(T * .7 + v.ph);
      if (v.kind === 'chimney') { v.acc += dt * 5 * gust; while (v.acc > 1) { v.acc--; if (chance(.6)) ember(v.x, v.y, v.z, v.r, 1.1, 2.4); else smokePuff(v.x + rr(-v.r, v.r), v.y, v.z + rr(-v.r, v.r), .2, SMOKE, .4, 1, 2); } }
      else { const pot = v.kind === 'pot', fun = v.kind === 'funnel'; v.acc += dt * (pot ? 5 : fun ? 3 : 9 * max(0, gust - .25)); while (v.acc > 1) { v.acc--; smokePuff(v.x + rr(-v.r, v.r), v.y, v.z + rr(-v.r, v.r), pot ? .12 : fun ? .28 : .15, STEAM, pot ? .34 : .3, pot ? .45 : .6, pot ? .8 : fun ? 1.9 : 1.05); } }
    }
    if (sim) {
      if (sim.vehicles) for (const v of sim.vehicles) { if (!close(v.x, v.z, 14)) continue; let b = breath.get(v); if (b === undefined) b = rnd(); b += dt * (.5 + min(1, abs(v.v || 0)) * .35); if (b > 1) { b = 0; const r = v.rot || 0, q = v.len * .5 + .08, dx = sin(r), dz = cos(r); for (let k = 0; k < 4; k++) { const s = k % 2 ? .05 : -.05; { const i = late(part(PUFF, v.x + dx * q + dz * s, (v.y || 0) + 1.86, v.z + dz * q - dx * s, dx * .7 + dz * s * 1.2, -.12, dz * .7 - dx * s * 1.2, .8, .07, STEAM, .36), k * .09); F[i + 16] = 1.7; F[i + 19] = .17; } } } breath.set(v, b); }
      workT += dt; if (workT > .55) { workT = 0; if (sim.people) for (const p of sim.people) if (p.state === 'act' && p.act && close(p.x, p.z, 12)) { if (p.act === 'smoke') { const i = smokePuff(p.x + sin(p.face) * .3, 2.35, p.z + cos(p.face) * .3, .07, STEAM, .3, .3, 1); F[i + 19] = .08; } else if (chance(.6)) work(p.act, p.x, p.z, p.face, .8); } }
      const c = sim.cat; if (c?.state === 'sleep') { zT += dt; if (zT > 2.4) { zT = 0; zzz(); } } else zT = 1;
    }
    if (drift && L) { leafT += dt * 2.6 * drift; while (leafT > 1) { leafT--; const x = uF.value.x + rr(-11, 11), z = uF.value.z + rr(-11, 11), g = sim?.nav?.floor ? sim.nav.floor(x, z) : 0; if (g === g) { FY = g; const i = leaf(x + 1, rr(3, 5.5), z + .5, wind[0] * -1.2, -.4, wind[1] * -1.2, pick(LEAVES), rr(9, 12)); F[i + 15] = .75; F[i + 16] = 1.3; } } }
    if (L && (L.def?.wet || 0) > .55 && puddles.length) { dripT += dt; if (dripT > .5) { dripT = rr(0, .3); const p = pick(puddles); if (close(p.x, p.z, 11)) ring(p.x + rr(-.3, .3) * p.s, ground0(p.x, p.z), p.z + rr(-.3, .3) * p.s, .2, .7, .3); } }
  }

  function paws(dt, ctx) {
    const o = ctx?.cat, c = sim?.cat; if (!o) return; const x = o.chest.x, z = o.chest.z; if (px !== px || hypot(x - px, z - pz) > 2) { px = x; pz = z; } if (dt > 0) spd += (hypot(x - px, z - pz) / dt - spd) * min(1, dt * 10); px = x; pz = z; if (!c) return;
    if (c.state === 'climb' && c.jump) { clawT += dt; if (c.part === 1 && clawT > .15) { clawT = 0; claw(c); } return; }
    const gy = c.gy ?? c.y ?? 0, on = c.on || null, run = clamp((spd - 2.8) / 2.6, 0, 1); if (!o.step || c.state === 'air') return;
    for (const k of o.step) {
      const p = o.paws[k], y = FY = gy, w = on ? 0 : wetAt(p.x, p.z);
      if (w) { wetPaw = 1; if (run < .5 || rnd() < .4) ring(p.x, y, p.z, .22 + run * .12, .55, .42); drops(p.x, y, p.z, 2 + run * 5 | 0, .5 + run * .7, .9 + run * 1.1, sin(c.face) * run, cos(c.face) * run); continue; }
      const s = on ? softProp(on) : softAt(p.x, p.z);
      if (wetPaw > .14 && !s) { mark(PRINT, p.x, y + .012, p.z, c.face + PI + rr(-.12, .12), .085, .105, 7, WETC, .16 + wetPaw * .28); wetPaw *= .93; } else if (s === 4 || s === 3) mark(PRINT, p.x, y + .012, p.z, c.face + PI + rr(-.12, .12), .085, .105, 9, DIRTC, .34);
      if (run > .05) { const bx = -sin(c.face) * run * .5, bz = -cos(c.face) * run * .5;
        if (s === 1) kickLeaves(p.x, y, p.z, 1 + (chance(run) ? 1 : 0), .7, 1.1); else if (s === 2) stalks(p.x, y, p.z, 2, .7, 1.1, STRAW);
        else if (s >= 3 && s < 5) { dust(p.x, y, p.z, 1, .5, .15, DIRT, .3 + run * .14, bx, bz); specks(p.x, y, p.z, 2, .5, 1, DIRT, .034, .5, bx, bz); }
        else if ((L?.def?.wet || 0) > .5 && !on && y < -.05) { if (chance(.7)) drops(p.x, y, p.z, 2, .5, .8, bx, bz); }
        else { dust(p.x, y, p.z, 1, .4, .13 + run * .04, DUST, .3 + run * .18, bx, bz); if (chance(run * .5)) specks(p.x, y, p.z, 1, .4, .8, DUST, .034, .4, bx, bz); } }
      else if (s === 1 && chance(.2)) kickLeaves(p.x, y, p.z, 1, .3, .5);
    }
  }

  // ---- moving the records ----
  function moveParticles(dt) {
    for (let n = np - 1; n >= 0; n--) {
      const i = n * PS; F[i + 6] -= dt; if (F[i + 6] <= 0) { np--; if (n < np) F.copyWithin(i, np * PS, np * PS + PS); continue; } if (F[i + 6] > F[i + 7]) continue; const kind = F[i + 13];
      if (kind === SWIRL) { F[i + 22] += F[i + 5] * dt; F[i + 1] += F[i + 4] * dt; F[i + 3] *= 1 - .35 * dt; continue; } // vel = radius, climb, turning speed around a fixed axis
      const q = max(0, 1 - F[i + 16] * dt); F[i + 3] *= q; F[i + 4] = (F[i + 4] - F[i + 15] * dt) * q; F[i + 5] *= q; if (F[i + 19]) F[i + 8] += F[i + 19] * dt; F[i + 22] += F[i + 23] * dt;
      if (kind === LEAF || kind === FEATH) { if (F[i + 1] > F[i + 21] + .03) { const a = F[i + 14] * 40 + T * 2.3; F[i] += (cos(a) * .42 + wind[0]) * dt; F[i + 2] += (sin(a * .8) * .3 + wind[1]) * dt; } } else if (kind === EMBER) { F[i] += sin(T * 5 + F[i + 14] * 50) * .16 * dt; F[i + 2] += cos(T * 4.3 + F[i + 14] * 70) * .16 * dt; } else if (kind === CURL) F[i] += sin(T * 2.4 + F[i + 14] * 9) * .1 * dt;
      F[i] += F[i + 3] * dt; F[i + 1] += F[i + 4] * dt; F[i + 2] += F[i + 5] * dt;
      if (F[i + 1] < F[i + 21] + .015 && F[i + 4] < 0) {
        F[i + 1] = F[i + 21] + .015; if (kind === DROP) { if (F[i + 14] < .22) ring(F[i], F[i + 21], F[i + 2], .13, .35, .32); F[i + 6] = 0; continue; }
        if (F[i + 4] < -.6 && F[i + 17] > 0) { F[i + 4] *= -F[i + 17]; F[i + 3] *= .6; F[i + 5] *= .6; F[i + 23] *= .5; } else { F[i + 3] = F[i + 4] = F[i + 5] = F[i + 23] = 0; F[i + 15] = 0; }
      }
    }
  }
  function moveDebris(dt) {
    const Mx = DB.mesh.instanceMatrix.array, Cc = DB.mesh.instanceColor.array;
    for (let n = nd - 1; n >= 0; n--) {
      const i = n * DS; D[i + 16] -= dt; if (D[i + 16] <= 0) { nd--; if (n < nd) D.copyWithin(i, nd * DS, nd * DS + DS); continue; }
      D[i + 4] -= 9.5 * dt; for (let k = 0; k < 3; k++) { D[i + k] += D[i + 3 + k] * dt; D[i + 6 + k] += D[i + 9 + k] * dt; } const v = D[i + 15], rest = D[i + 20] + (v === 0 ? .04 * D[i + 13] : v === 1 ? .02 : D[i + 13] * (v === 2 ? .2 : .3));
      if (D[i + 1] < rest) { D[i + 1] = rest; if (D[i + 4] < -.9) { D[i + 4] *= -.32; D[i + 3] *= .55; D[i + 5] *= .55; for (let k = 9; k < 12; k++) D[i + k] *= .5; } else { D[i + 4] = 0; const q = max(0, 1 - 9 * dt); D[i + 3] *= q; D[i + 5] *= q; for (let k = 9; k < 12; k++) D[i + k] *= q; if (v < 2) for (const k of [6, 8]) { const a = round(D[i + k] / PI) * PI; D[i + k] += (a - D[i + k]) * min(1, dt * 12); } } }
    }
    for (let n = 0; n < nd; n++) {
      const i = n * DS, o = n * 16, s = min(1, D[i + 16] * 1.6), a = cos(D[i + 6]), b = sin(D[i + 6]), c = cos(D[i + 7]), d = sin(D[i + 7]), e = cos(D[i + 8]), f = sin(D[i + 8]), X = D[i + 12] * s, Y = D[i + 13] * s, Z = D[i + 14] * s;
      // yaw * pitch * roll (euler order YXZ), so that a lying plank stays flat whatever its yaw
      Mx[o] = (c * e + d * b * f) * X; Mx[o + 1] = a * f * X; Mx[o + 2] = (c * b * f - d * e) * X; Mx[o + 3] = 0; Mx[o + 4] = (d * b * e - c * f) * Y; Mx[o + 5] = a * e * Y; Mx[o + 6] = (d * f + c * b * e) * Y; Mx[o + 7] = 0; Mx[o + 8] = d * a * Z; Mx[o + 9] = -b * Z; Mx[o + 10] = c * a * Z; Mx[o + 11] = 0; Mx[o + 12] = D[i]; Mx[o + 13] = D[i + 1]; Mx[o + 14] = D[i + 2]; Mx[o + 15] = 1;
      Cc[n * 3] = D[i + 17]; Cc[n * 3 + 1] = D[i + 18]; Cc[n * 3 + 2] = D[i + 19]; DB.iv[n] = D[i + 15];
    }
    DB.commit(nd);
  }
  function moveMarks(dt) {
    const B = MK.data; MK.n = 0;
    for (let n = nk - 1; n >= 0; n--) { const i = n * MS; M[i + 8] += dt; if (M[i + 8] >= M[i + 9]) { nk--; if (n < nk) M.copyWithin(i, nk * MS, nk * MS + MS); } }
    for (let n = 0; n < nk; n++) {
      const i = n * MS, t = M[i + 8] / M[i + 9]; if (t < 0) continue; const o = MK.n++ * 16, ty = M[i + 7], wave = ty === RING || ty === DOTS, g = 1 + (M[i + 6] - 1) * (1 - (1 - t) * (1 - t)), p = wave ? t : ty === CLAW ? 0 : smooth(.35, 1, t);
      B[o] = M[i]; B[o + 1] = M[i + 1]; B[o + 2] = M[i + 2]; B[o + 3] = M[i + 3]; B[o + 4] = M[i + 4] * g; B[o + 5] = M[i + 5] * g; B[o + 6] = ty; B[o + 7] = p; B[o + 8] = M[i + 10]; B[o + 9] = M[i + 11]; B[o + 10] = M[i + 12]; B[o + 11] = M[i + 13] * (wave ? 1 : 1 - smooth(.6, 1, t)); B[o + 12] = M[i + 14]; B[o + 13] = M[i + 15]; B[o + 14] = M[i + 16]; B[o + 15] = 0;
    }
    MK.commit();
  }

  // ---- writing the sprites ----
  const S = SP.data;
  function spr(shape, seed, x, y, z, w, ax, ay, az, r, g, b, al, lit, prm, ang, asp) { if (SP.n >= MAX_SPR) return; const o = SP.n++ * 16; S[o] = x; S[o + 1] = y; S[o + 2] = z; S[o + 3] = w; S[o + 4] = ax; S[o + 5] = ay; S[o + 6] = az; S[o + 7] = shape + seed; S[o + 8] = r; S[o + 9] = g; S[o + 10] = b; S[o + 11] = al; S[o + 12] = lit; S[o + 13] = prm; S[o + 14] = ang; S[o + 15] = asp; }
  function write(soft) {
    for (let n = 0; n < np; n++) {
      const i = n * PS, kind = F[i + 13], life = F[i + 6], l0 = F[i + 7]; if ((kind === PUFF) !== soft || life > l0) continue; const k = life / l0, x = F[i], y = F[i + 1], z = F[i + 2], w = F[i + 8], r = F[i + 9], g = F[i + 10], b = F[i + 11], lit = F[i + 20], sd = F[i + 14]; let al = F[i + 12];
      switch (kind) {
        case PUFF: spr(2, sd, x, y, z, w, 0, 0, 0, r, g, b, al * min(1, k * 2.5), lit, 1 - k, 0, 1); break;
        case PIX: spr(0, sd, x, y, z, w, 0, 0, 0, r, g, b, al * min(1, k * 3), lit, 0, 0, 1); break;
        case STREAK: case DROP: { const s = F[i + 18], q = kind === STREAK ? min(1, k * 1.6) : 1; spr(1, sd, x, y, z, w, F[i + 3] * s, F[i + 4] * s, F[i + 5] * s, r * q, g * q * q, b * q * q, al, lit, 0, 0, 1); break; }
        case GLINT: { const q = 1 - k, e = q < .25 ? q * 4 : 1 - (q - .25) / .75; spr(3, sd, x, y, z, max(.09, w * e), 0, 0, 0, r, g, b, al * min(1, e * 2), 0, 0, 0, 1); break; }
        case EMBER: { const q = k * (.62 + .38 * sin(T * 17 + sd * 60)); spr(0, sd, x, y, z, w, 0, 0, 0, r * (.25 + q), g * q * (.5 + k * .8), b * q, min(1, k * 3), 0, 0, 0, 1); break; }
        case MOTE: { const q = min(1, k * 2) * min(1, (1 - k) * 8) * (.7 + .3 * sin(T * 9 + sd * 60)); spr(0, sd, x, y, z, w, 0, 0, 0, r * q, g * q, b * q, al * min(1, q * 1.4), lit, 0, 0, 1); break; }
        case SWIRL: { const a = F[i + 22], R = F[i + 3], q = min(1, k * 2.2) * min(1, (1 - k) * 7); spr(0, sd, x + cos(a) * R, y, z + sin(a) * R, w, 0, 0, 0, r * q, g * q, b * q, min(1, q * 1.4), 0, 0, 0, 1); break; }
        case LEAF: case FEATH: { const down = F[i + 15] === 0, h = down ? F[i + 18] * .85 : F[i + 18] * (.35 + .65 * abs(sin(T * 3.1 + sd * 40))); spr(kind === LEAF ? 5 : 6, sd, x, y, z, w, 0, 0, 0, r, g, b, al * min(1, k * 6), lit, 0, F[i + 22], h); break; }
        case STALK: { const a = F[i + 22], s = F[i + 18], c = F[i + 15] === 0 ? 0 : sin(a * .7 + sd * 9) * .7; spr(8, sd, x, y, z, w, cos(a) * s, c * s, sin(a) * s, r, g, b, al * min(1, k * 4), lit, 0, 0, 1); break; }
        case STROKE: { const v = hypot(F[i + 3], F[i + 4], F[i + 5]) || 1, s = F[i + 18] * (k > .75 ? (1 - k) * 4 : .35 + .65 * k / .75) / v; spr(8, sd, x, y, z, w, F[i + 3] * s, F[i + 4] * s, F[i + 5] * s, r, g, b, al * min(1, k * 3), lit, 0, 0, 1); break; }
        case ARC: spr(7, sd, x, y, z, w * 2, F[i + 3], F[i + 4], F[i + 5], r, g, b, al * min(1, k * 1.8), 0, F[i + 18], 0, 1); break;
        case CURL: spr(9, sd, x, y, z, w, 0, 0, 0, r * .6, g * .6, b * .62, al * min(1, k * 2.5) * min(1, (1 - k) * 6), 0, 0, 0, 1); break;
      }
    }
  }
  function flames() { for (const f of fires) { if (!close(f.x, f.z, 19)) continue; const lv = f.l.level ?? f.l.on ?? 1; if (lv < .04) continue; for (const t of f.tongues) { const b = .72 + .2 * sin(T * 6.1 + t.p) + .14 * sin(T * 10.7 + t.p * 2.3), h = t.h * b * (.45 + .55 * lv), lean = .1 * sin(T * 2.3 + t.p) + wind[0] * .5; spr(4, t.s, f.x + t.x + lean * h * .5, f.y + h * .5 - .04, f.z + t.z + wind[1] * h * .3, t.w, lean * h, h, wind[1] * h * .5, 1, 1, 1, min(1, .5 + .5 * lv), 0, 0, 0, 1); } } }
  function flyers() {
    for (const m of moths) { const l = m.l; if ((l.level ?? 0) < .3 || !close(l.x, l.z, 15)) continue; for (let k = 0; k < m.n; k++) { const a = T * (2.1 + k * .7) + m.s + k * 2.4, r = .34 + .2 * sin(T * 1.7 + m.s * 3 + k), q = sin(T * 31 + k * 2) > -.2; spr(0, 0, l.x + cos(a) * r, l.y - .1 + .26 * sin(T * 3.3 + m.s + k * 1.9), l.z + sin(a * 1.13) * r, q ? .062 : .034, 0, 0, 0, MOTH[0], MOTH[1], MOTH[2], 1, 1, 0, 0, 1); } }
    if (L?.def?.theme === 'docks') for (let k = 0; k < 3; k++) { const a = T * .13 + k * .5, R = 8 + k; spr(10, k * .3, uF.value.x - 3 + cos(a) * R, 8.5 + k * .5, uF.value.z - 3 + sin(a) * R, .5, 0, 0, 0, .5, .52, .56, .9, 1, sin(T * 4.2 + k * 2) * (sin(T * .6 + k) > -.2 ? 1 : .15), sin(a * 2) * .2, .55); }
  }

  function lights(ctx, dt) {
    const h = rig.hemi, m = rig.moon, A = uAmb.value; A.set(.02, .024, .034); if (h) { const k = h.intensity / PI * .5; A.x += (h.color.r + h.groundColor.r) * k; A.y += (h.color.g + h.groundColor.g) * k; A.z += (h.color.b + h.groundColor.b) * k; } if (m) { const k = m.intensity / PI * .3; A.x += m.color.r * k; A.y += m.color.g * k; A.z += m.color.b * k; }
    for (let i = 0; i < 13; i++) { const s = rig.slots?.[i], P = uLp.value[i], C = uLc.value[i]; let on = false; if (s) { const l = s.L, k = l.intensity * .6 / PI; if (k > .001) { P.set(l.position.x, l.position.y, l.position.z, 1 / l.distance); C.set(l.color.r * k, l.color.g * k, l.color.b * k); on = true; } } else if (!rig.slots && ctx?.lamps?.[i]) { const l = ctx.lamps[i], k = l.intensity * (l.level ?? 1) * .6 / PI; _c.set(l.color); P.set(l.x, l.y, l.z, 1 / l.range); C.set(_c.r * k, _c.g * k, _c.b * k); on = true; } if (!on) { P.w = 0; C.set(0, 0, 0); } }
    for (let i = 0; i < 2; i++) { const f = own[i], k = f.i * (f.t / f.d) ** 2 * .6 / PI; f.t = max(0, f.t - dt); uLp.value[13 + i].set(f.x, f.y, f.z, 1 / 7); uLc.value[13 + i].set(f.r * k, f.g * k, f.b * k); }
  }
  function update(dt, t, s, ctx) {
    sim = s || sim; dt = clamp(dt || 0, 0, .05); T = t; uTime.value = t; if (ctx?.focus) uF.value.copy(ctx.focus); if (ctx?.emitters && ctx.emitters !== known) useEmitters(ctx.emitters);
    if (ctx?.cat) HEAD.copy(ctx.cat.head); lights(ctx, dt); if (dt > 0) { paws(dt, ctx); ambient(dt, ctx); } moveParticles(dt); moveDebris(dt); moveMarks(dt); SP.n = 0; write(true); flames(); flyers(); write(false); SP.commit();
  }
  return { onEvent, update, setLevel, clear, group, stats: () => ({ particles: np, marks: nk, debris: nd, sprites: SP.n, draws: group.children.length }) };
}
