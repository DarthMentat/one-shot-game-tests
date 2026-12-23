// GPU side of the effects: instanced batches and their shaders. No lights of its own; everything that does not glow is lit in the vertex shader by the lamps of the scene (rig.slots + the light map of the restored lamps), so dust is dark where the street is dark.
import { THREE, CAM_V, patchMaterial, uniforms } from './shared.js';
export const N_L = 15; const { sin, abs, max } = Math;

/** one interleaved dynamic instance buffer; `n` instances are written per frame and only that range is uploaded. Always at least one (degenerate) instance, so every shader is compiled at once */
export function makeBatch(geo, cap, mat, order) {
  const data = new Float32Array(cap * 16), buf = new THREE.InstancedInterleavedBuffer(data, 16, 1); buf.setUsage(THREE.DynamicDrawUsage); ['a', 'b', 'c', 'd'].forEach((n, i) => geo.setAttribute(n, new THREE.InterleavedBufferAttribute(buf, 4, i * 4)));
  geo.instanceCount = 1; const mesh = new THREE.Mesh(geo, mat); mesh.frustumCulled = false; mesh.renderOrder = order; mesh.matrixAutoUpdate = false; const range = { start: 0, count: 0 };
  return { mesh, data, cap, n: 0, commit() { if (!this.n) { data.fill(0, 0, 16); this.n = 1; } geo.instanceCount = this.n; range.count = this.n * 16; buf.updateRanges.length = 0; buf.updateRanges.push(range); buf.needsUpdate = true; } };
}
export function quadGeo() { const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3)); g.setIndex([0, 1, 2, 0, 2, 3]); return g; }
const PREMULT = { transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.CustomBlending, blendEquation: THREE.AddEquation, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor };
const HASH = `float h21(vec2 p){ vec3 q=fract(vec3(p.xyx)*.1031); q+=dot(q,q.yzx+33.33); return fract((q.x+q.y)*q.z); }
 float vn(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); return mix(mix(h21(i),h21(i+vec2(1,0)),f.x),mix(h21(i+vec2(0,1)),h21(i+vec2(1,1)),f.x),f.y); }
 vec3 ramp(float f){ return f<.16?vec3(.6,.06,.012):f<.38?vec3(1.35,.23,.03):f<.64?vec3(1.9,.56,.07):f<.88?vec3(2.2,1.05,.2):vec3(2.5,1.8,.7); }`;
// the light of the scene at a point, for something small without a normal (three's own falloff, mean cosine .6)
const LIGHT = `uniform vec4 uLp[${N_L}]; uniform vec3 uLc[${N_L}]; uniform vec3 uAmb; uniform sampler2D uField; uniform vec4 uFieldR; uniform vec3 uFieldC; uniform vec2 uFieldK;
 vec3 lightAt(vec3 p){ vec3 li=uAmb; for (int i=0;i<${N_L};i++) { vec3 d=p-uLp[i].xyz; float r=length(d), q=r*uLp[i].w; if (q<1.) { q*=q; q=1.-q*q; li+=uLc[i]*q*q/pow(max(r,1.1),1.25); } }
  vec2 uv=(p.xz-uFieldR.xy)*uFieldR.zw; if (min(min(uv.x,uv.y),min(1.-uv.x,1.-uv.y))>0.) li+=uFieldC*dot(textureLod(uField,uv,0.).rg*2.,uFieldK)*(1.-smoothstep(3.6,10.,p.y)); return li; }`;
const SNAP = `float texel(){ return 2./(projectionMatrix[1][1]*uRes.y); }
 vec4 snapped(vec4 P, float n){ vec2 s=(P.xy*.5+.5)*uRes; s=floor(s-n*.5+.5)+(position.xy*.5+.5)*n; return vec4((s/uRes)*2.-1.,P.zw); }`;

// Sprites. a: pos, width | b: axis (world vector, full length), shape + seed fraction | c: rgb, alpha | d: lit 0..1, age or parameter, angle, height/width
// 0 pixel-snapped square  1 streak (bright at the +axis end)  2 small lobed puff (d.y = age)  3 plus glint  4 flame tongue (base to tip; alpha = strength)  5 leaf  6 feather  8 tapered stroke  9 shred of darkness (axis = base to tip, rgb = its cold edge, d.y = how far it has dissolved)
const SPRITE_VS = `attribute vec4 a,b,c,d; uniform vec2 uRes; ${LIGHT} ${SNAP} varying vec2 vQ,vPx; varying vec4 vC; varying vec2 vD; varying float vS,vSeed;
 void main(){ vS=floor(b.w+.001); vSeed=fract(b.w)*97.; vPx=vec2(1.); vQ=position.xy; vC=c; vD=d.yw; if (a.w<=0.) { gl_Position=vec4(2.,2.,2.,1.); return; }
  if (d.x>0.) vC.rgb*=mix(vec3(1.),lightAt(a.xyz),d.x);
  vec4 mv=viewMatrix*vec4(a.xyz,1.); float tx=texel();
  if (vS<.5 || (vS>2.5 && vS<3.5)) {
    mv.z+=.12; float n=max(1.,floor(a.w/tx+.5)); if (vS>2.5) n=floor(n*.5)*2.+1.; vPx=vec2(n); gl_Position=snapped(projectionMatrix*mv,n);
  } else if ((vS>.5 && vS<1.5) || (vS>3.5 && vS<4.5) || vS>7.5) {
    mv.z+=vS>3.5&&vS<4.5?.2:.12; vec2 ax=(viewMatrix*vec4(b.xyz,0.)).xy; float L=length(ax), w=max(a.w,tx*1.15); vec2 e=L>1e-4?ax/L:vec2(1.,0.); L=max(L,w);
    mv.xy+=e*vQ.x*L*.5+vec2(-e.y,e.x)*vQ.y*w*.5; vPx=vec2(L,w)/tx; gl_Position=projectionMatrix*mv;
  } else {
    vec2 q=vQ*a.w*.5*vec2(1.,d.w); float s=sin(d.z),k=cos(d.z);
    mv.z+=.12+(vS<2.5?a.w*.3:0.); mv.xy+=vec2(q.x*k-q.y*s,q.x*s+q.y*k); vPx=a.w*vec2(1.,d.w)/tx; gl_Position=projectionMatrix*mv;
  } }`;
const SPRITE_FS = `varying vec2 vQ,vPx; varying vec4 vC; varying vec2 vD; varying float vS,vSeed; uniform float uTime; ${HASH}
 void main(){ float u=vQ.x*.5+.5, ay=abs(vQ.y), al=vC.a; int S=int(vS+.5); vec3 o=vC.rgb;
  if (S==1) { if (ay>max(.35+.65*u,1.6/vPx.y)) discard; al*=.35+.65*u; }
  else if (S==2) { float r=length(vQ), an=atan(vQ.y,vQ.x); r*=1.+.1*sin(an*3.+vSeed)+.1*sin(an*5.-vSeed*2.); vec2 q=vQ*.5+.5;
    float n=vn(q*4.2+vSeed)*.6+vn(q*9.-vSeed)*.4, f=1.-r+(n-.5)*.6-vD.x*.62; if (f<.06) discard; o*=mix(.66,1.16,smoothstep(.05,.42,vQ.y*.5+f*.6)); al*=smoothstep(.03,.34,f); }
  else if (S==3) { vec2 px=abs(floor((vQ*.5+.5)*vPx)-floor(vPx*.5)); if (min(px.x,px.y)>.5) discard; float k=1.-(px.x+px.y)/(vPx.x*.5+.5); al*=k; }
  else if (S==4) { float w=smoothstep(-.12,.2,u)*pow(1.-u,.72)*1.02, y=vQ.y+(vn(vec2(u*2.1-uTime*2.7,vSeed))-.5)*1.25*u;
    float n=vn(vec2(y*2.1+vSeed,u*2.7-uTime*3.3))*.6+vn(vec2(y*4.4-vSeed,u*5.5-uTime*5.4))*.4, f=(1.-abs(y)/max(w,.02))*1.02+(n-.5)*1.3-u*.34-(1.-al)*.95-.07; if (f<0. || w<=0.) discard; al=f<.16?.62:.9; o*=ramp(f); }
  else if (S==5) { float w=(1.-vQ.x*vQ.x)*.95; if (ay>max(w,.02)) discard; o*=vQ.y>0.?1.:.7; }
  else if (S==6) { float y=vQ.y-.45*(vQ.x*vQ.x-.4), w=(1.-vQ.x*vQ.x)*.5+.08; if (abs(y)>w) discard; o*=y>0.?1.:.75; }
  else if (S==8) { if (ay>max(.25+.75*u,1.2/vPx.y)) discard; }
  else if (S==9) { float y=vQ.y+sin(u*5.+vSeed+uTime*2.)*.22*u, w=smoothstep(0.,.3,u)*pow(1.-u,.7)*(.45+.95*vn(vec2(u*4.5-uTime*.8,vSeed*3.+sign(y)*7.))); float n=vn(vec2(u*5.+vSeed,vQ.y*2.6-vSeed))*.6+vn(vec2(u*12.-vSeed,vQ.y*6.))*.4;
    float f=min((w-abs(y))*1.6,n+.12-vD.x*1.12); if (f<0.) discard; float e=1.-smoothstep(.0,.1,f); o=mix(vec3(.0035,.004,.0065),o,e*e); al*=.93; }
  gl_FragColor=vec4(o*al,al); }`;

// Marks on the ground. a: pos, angle | b: half x, half z, type, progress | c: rgb, alpha | d: seed, lit
// 0 ripple ring  4 wet splat or scorch  5 dotted ring  6 damp strip (under a steam jet, starts at -x)  7 crack of light: thin broken ring
const MARK_VS = `attribute vec4 a,b,c,d; uniform vec3 uV; ${LIGHT} varying vec2 vL; varying vec4 vB,vC; varying float vE;
 void main(){ vec2 l=position.xy*b.xy; float s=sin(a.w),k=cos(a.w); vec3 o=vec3(l.x*k+l.y*s,0.,-l.x*s+l.y*k); vL=l; vB=b; vC=c; vE=d.x; if (d.y>0.) vC.rgb*=lightAt(a.xyz+vec3(0.,.2,0.));
  gl_Position=b.x>0.?projectionMatrix*viewMatrix*vec4(a.xyz+o+uV*.05,1.):vec4(2.,2.,2.,1.); }`;
const MARK_FS = `varying vec2 vL; varying vec4 vB,vC; varying float vE; ${HASH}
 void main(){ int T=int(vB.z+.5); float p=vB.w, r=length(vL), al=0.; vec2 q=vL/vB.xy;
  if (T==0) { float w=max(fwidth(r)*.6,.014), R=vB.x-w; al=step(abs(r-R),w)*step(p*.55,vn(q*2.6+vE)+.12)*(1.-p); }
  else if (T==4) { float an=atan(q.y,q.x), f=length(q)*(1.+.22*sin(an*3.+vE)+.16*sin(an*5.-vE*2.)); al=1.-smoothstep(.8,.9,f+p*.7*vn(q*2.4+vE)); }
  else if (T==5) { float an=atan(q.y,q.x)/6.28318, w=max(fwidth(r)*.8,.02), R=vB.x-w; al=step(abs(r-R),w)*step(.62,fract(an*20.+vE))*(1.-p)*step(p*.8,h21(vec2(floor(an*20.+vE),7.))+.1); }
  else if (T==6) { float u=q.x*.5+.5, w=.45+.45*u-1.1*smoothstep(.78,1.02,u); float n=vn(vL*3.1+vE)*.6+vn(vL*7.+vE)*.4; al=smoothstep(0.,.16,w-abs(q.y)+(n-.5)*.7)*smoothstep(0.,.05,u); }
  else { float w=max(fwidth(r)*.8,.03)*(1.-p*.6), R=vB.x-w; al=step(abs(r-R),w)*smoothstep(p*.9,p*.9+.12,vn(q*4.+vE)+.1)*(1.-p); }
  al*=vC.a; if (al<.01) discard; gl_FragColor=vec4(vC.rgb*al,al); }`;

// Dust that hangs in the lamplight (anchored in the world, so it does not travel with the lantern), foundry ash and the gold of the morning: entirely in the vertex shader. r: 4 randoms, k: lamp slot (or 99 = around the focus)
const MOTE_VS = `attribute vec4 r; attribute float k; uniform vec2 uRes; uniform float uTime,uAsh,uGold; uniform vec3 uF; ${LIGHT} ${SNAP} varying vec4 vC;
 void main(){ float t=uTime, e=1., sz=.045, n; vec3 p, li, alb, dr=vec3(sin(t*.31+r.w*40.),sin(t*.23+r.x*50.),cos(t*.27+r.z*60.)); gl_Position=vec4(2.,2.,2.,1.); vC=vec4(0.);
  if (k<50.) { vec4 L=uLp[int(k)]; if (L.w<=0.) return; vec3 b=vec3(9.,5.2,9.), c=L.xyz-vec3(0.,1.7,0.), v=vec3(.05,-.035,.03)*t+dr*.14; p=c+mod(r.xyz*b+v-c+b*.5,b)-b*.5; vec3 q=abs(p-c)/b*2.;
    e=(1.-smoothstep(2.6,4.4,length(p.xz-L.xz)))*(1.-smoothstep(.8,1.,q.y)); float tw=sin(t*(.5+r.w*1.1)+r.x*90.)*.5+.5; e*=.1+.9*tw*tw; if (r.w>.86) sz=.075; alb=vec3(.36,.33,.29); li=lightAt(p); }
  else { float am=max(uAsh,uGold); if (am<=0. || r.w>.25+.75*am) return; vec3 b=vec3(36.,9.,36.), c=uF+vec3(0.,3.2,0.), v=(uGold>0.?vec3(.25,.12+.15*r.w,-.1):vec3(.25,-.4-.25*r.w,.1))*t+dr*.35; p=c+mod(r.xyz*b+v-c+b*.5,b)-b*.5; e=smoothstep(0.,.12,.5-abs(p.y-c.y)/b.y)*(.6+.4*sin(t*(1.+r.w*2.)+r.x*70.)); sz=uGold>0.?(r.w>.6?.12:.075):r.w>.6?.08:.05; alb=vec3(.3,.29,.28); li=lightAt(p);
    if (uGold>0.) { vC=vec4(vec3(2.6,1.45,.42)*e*uGold*(.45+.55*r.y),.6); n=max(1.,floor(sz/texel()+.5)); gl_Position=snapped(projectionMatrix*viewMatrix*vec4(p,1.),n); return; } }
  float s=max(li.r,max(li.g,li.b)); vec3 o=li*alb*e*smoothstep(.15,.8,s); o/=1.+1.5*max(o.r,max(o.g,o.b)); if (max(o.r,o.b)<.02) return; vC=vec4(o,.3);
  n=max(1.,floor(sz/texel()+.5)); gl_Position=snapped(projectionMatrix*viewMatrix*vec4(p,1.),n); }`;
const MOTE_FS = `varying vec4 vC; void main(){ gl_FragColor=vC; }`;

export function makeMaterials(own) {
  const U = { ...own, uField: uniforms.uField, uFieldR: uniforms.uFieldR, uFieldC: uniforms.uFieldC, uFieldK: uniforms.uFieldK, uTime: { value: 0 }, uV: { value: CAM_V } };
  const mk = (vertexShader, fragmentShader) => new THREE.ShaderMaterial({ ...PREMULT, vertexShader, fragmentShader, uniforms: U }); return { U, sprite: mk(SPRITE_VS, SPRITE_FS), mark: mk(MARK_VS, MARK_FS), mote: mk(MOTE_VS, MOTE_FS) };
}
export function makeMotes(mat, perLamp, nAsh) {
  const g = quadGeo(), n = 13 * perLamp + nAsh, r = new Float32Array(n * 4).map(() => Math.random()), k = new Float32Array(n); for (let i = 0; i < n; i++) k[i] = i < nAsh ? 99 : (i - nAsh) % 13;
  g.setAttribute('r', new THREE.InstancedBufferAttribute(r, 4)); g.setAttribute('k', new THREE.InstancedBufferAttribute(k, 1)); g.instanceCount = n; const m = new THREE.Mesh(g, mat); m.frustumCulled = false; m.renderOrder = 11; return m;
}

// ---- debris: one instanced mesh, every vertex knows its variant and the others collapse to a point. 0 plank  1 splinter  2 shard  3 lump  4 box ----
function debrisGeo() { // about 1 unit long; colours multiply the instance colour
  const P = [], C = [], V = [], add = (v, geo, col, fn) => { const g = geo.index ? geo.toNonIndexed() : geo, a = g.attributes.position; for (let i = 0; i < a.count; i++) { const p = [a.getX(i), a.getY(i), a.getZ(i)]; if (fn) fn(p); P.push(...p); const q = col * (1 + .12 * sin(((i / 6) | 0) * 7.3 + v)); C.push(q, q, q); V.push(v); } };
  add(0, new THREE.BoxGeometry(1, .07, .2, 2, 1, 1), 1, p => { if (p[0] > .4 && p[2] > 0) p[0] -= .16; if (p[0] < -.4 && p[2] < 0) p[0] += .1; }); for (const x of [-.36, .3]) add(0, new THREE.BoxGeometry(.05, .02, .05), .3, p => { p[0] += x; p[1] += .045; });
  add(1, new THREE.CylinderGeometry(.02, .09, 1, 3), 1.1, p => { const x = p[0]; p[0] = p[1]; p[1] = x; });
  add(2, new THREE.CylinderGeometry(.5, .38, .62, 5, 1, true, 0, 1.5), 1, p => { p[0] -= .3; p[2] -= .3; if (p[1] > 0) p[1] -= abs(p[0]) * .6; });
  add(3, new THREE.IcosahedronGeometry(.5, 0), 1, p => { p[1] *= .75; p[0] *= 1 + .2 * sin(p[2] * 9); }); add(4, new THREE.BoxGeometry(1, .5, .7), 1);
  const g = new THREE.BufferGeometry(), B = THREE.Float32BufferAttribute; g.setAttribute('position', new B(P, 3)); g.setAttribute('color', new B(C, 3)); g.setAttribute('aVar', new B(V, 1)); g.computeVertexNormals(); return g;
}
export function debrisMesh(cap) {
  const mat = patchMaterial(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .9, side: THREE.DoubleSide })), geo = debrisGeo(), base = mat.onBeforeCompile;
  mat.onBeforeCompile = sh => { base(sh); sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute float aVar,iVar;').replace('#include <begin_vertex>', 'vec3 transformed = abs(aVar-iVar)<.5 ? position : vec3(0.);'); }; mat.customProgramCacheKey = () => 'fxdebris';
  const mesh = new THREE.InstancedMesh(geo, mat, cap), iv = new THREE.InstancedBufferAttribute(new Float32Array(cap), 1); geo.setAttribute('iVar', iv);
  mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(cap * 3).fill(1), 3); mesh.frustumCulled = false; mesh.receiveShadow = true; mesh.count = 1; mesh.instanceMatrix.array.fill(0);
  for (const a of [mesh.instanceMatrix, mesh.instanceColor, iv]) a.setUsage(THREE.DynamicDrawUsage);
  return { mesh, iv: iv.array, commit(n) { if (!n) mesh.instanceMatrix.array.fill(0, 0, 16); mesh.count = max(1, n); mesh.instanceMatrix.needsUpdate = mesh.instanceColor.needsUpdate = iv.needsUpdate = true; } };
}
