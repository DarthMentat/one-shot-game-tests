// Draws everything that is a MODEL (catalog.js) with instancing. Immediate mode: begin(); draw(entity) for all that is visible; end().
import { THREE, uniforms, NOISE, LIGHT_PARS, CAM_V, clamp } from './shared.js';
import { model, solve, mountIn } from './rig.js';
import { refined } from './refined.js';

const VERT = `attribute vec4 aCol,aMat,iA,iB,iC; varying vec4 vCol,vMat,vA,vB; varying vec3 vLoc,wPos; varying float vHeat;`;
// iA damage, flash, power, engine | iB charge, wreck, seed, fade | iC base height, height of the remains, crumple width, heat of the embers
const DISPLACE = `{ vec3 w=(instanceMatrix*vec4(transformed,1.)).xyz; float wr=iB.y; vLoc=position; 
  if(wr>0.){ float n=vnoise(w*.85+iB.z*3.), n2=vnoise(w*.85+iB.z*3.+19.), h=w.y-iC.x, top=mix(60.,iC.y*(.35+1.1*n),smoothstep(0.,1.,wr)); w.xz+=(vec2(n,n2)-.5)*2.*iC.z*wr*smoothstep(0.,1.2,h+.3); if(h>top) w.y=iC.x+top+(h-top)*mix(1.,.05,wr); w.y-=wr*iC.z*.12*n2; }
  transformed=w; wPos=w; }
#undef USE_INSTANCING`;
function material(ground) {
  const m = new THREE.MeshStandardMaterial({ side: THREE.FrontSide });
  m.onBeforeCompile = sh => {
    Object.assign(sh.uniforms, uniforms);
    sh.vertexShader = sh.vertexShader.replace('#include <common>', `#include <common>\n${VERT}${NOISE}`).replace('#include <begin_vertex>', `#include <begin_vertex>\nvCol=aCol; vMat=aMat; vA=iA; vB=iB; vHeat=iC.w; ${DISPLACE}`);
    let f = sh.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec4 vCol,vMat,vA,vB; varying vec3 vLoc,wPos; varying float vHeat; uniform float uTime,uCutR; uniform vec3 uPlayer,uRock; uniform vec4 uDust; ${LIGHT_PARS}${NOISE}
      float gDmg=0.; vec3 gEm=vec3(0.);`);
    f = f.replace('#include <clipping_planes_fragment>', `#include <clipping_planes_fragment>
      { float n=fract(52.9829189*fract(dot(floor(gl_FragCoord.xy),vec2(.06711056,.00583715)))); if(vB.w<.999&&n>=vB.w) discard;
      ${ground ? `vec3 d=wPos-uPlayer; float al=dot(d,uCutV); if(al>.9){ float pr=length(d-al*uCutV); vec3 g=normalize(cross(dFdx(wPos),dFdy(wPos))); if(dot(g,uCutV)<0.) g=-g; if(dot(d,g)>.05&&pr<uCutR-n*.7) discard; }` : ''} }`);
    f = f.replace('#include <color_fragment>', `#include <color_fragment>
      vec3 base=pow(vCol.rgb,vec3(2.2)); float ch=floor(vMat.w*255./32.+.01), rnd=fract(vMat.w*255./32.)*1.032, sd=vB.z; bool lit=vMat.z>.01;
      if(ch==6.) base*=uRock*3.2;
      float n1=vnoise(vLoc*2.3+sd*7.), n2=vnoise(vLoc*9.+sd*3.); if(!lit) base*=mix(.74,1.12,n1)*mix(.9,1.06,n2);
      ${ground ? 'if(!lit){ float sk=vnoise(vec3(vLoc.x*5.,vLoc.y*.5,vLoc.z*5.)); base*=mix(1.,.72,smoothstep(.55,.8,sk)*.7); }' : ''}
      { float dm=max(vA.x,vB.y), q=vnoise(vLoc*1.9+sd*11.)*.62+n2*.38; float s=smoothstep(1.02-dm*.62,1.2-dm*.62,q+.001); gDmg=max(s*step(.02,dm),vB.y*.86); base=mix(base,vec3(.018,.016,.015)*(.7+1.2*n2),gDmg*.9);
        float rg=1.-abs(2.*vnoise(vLoc*2.7+sd*13.)-1.), pk=vnoise(vLoc*.9+vec3(0.,-uTime*.08,sd*5.)), e=smoothstep(.62,1.,s)*smoothstep(.84,.97,rg)*smoothstep(.5,.66,pk)*step(.35,dm)*(1.-vB.y)*.7; e+=vB.y*vHeat*(smoothstep(.86,.99,rg)*smoothstep(.46,.68,pk)*(.35+.65*n1)+.22*smoothstep(.62,.8,pk)*n2)*.55; gEm+=vec3(1.,.27,.05)*e*(1.5+1.1*sin(uTime*7.+sd*40.+n2*9.)); }
      diffuseColor.rgb=base;`)
      .replace('#include <roughnessmap_fragment>', `float roughnessFactor=clamp(mix(vMat.x+.16*(n1-.5),.96,gDmg),.05,1.);`).replace('#include <metalnessmap_fragment>', `float metalnessFactor=vMat.y*(1.-gDmg*.8);`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
      if(vB.y>.02){ vec3 g=normalize(cross(dFdx(-vViewPosition),dFdy(-vViewPosition))); normal=normalize(mix(normal,g,clamp(vB.y*3.,0.,1.))); }
      ${ground ? 'if(!lit){ vec3 q=inverseTransformDirection(normal,viewMatrix); float k=smoothstep(.55,.95,q.y)*uDust.a*1.35*smoothstep(.3,.8,n1+.35*n2)+uDust.a*.5*(1.-smoothstep(0.,1.1,vLoc.y)); k=clamp(k,0.,.92)*(1.-gDmg*.85)*1.; diffuseColor.rgb=mix(diffuseColor.rgb,uDust.rgb*(.8+.4*n2),k); roughnessFactor=mix(roughnessFactor,.95,k); metalnessFactor*=1.-k; }' : ''}
      diffuseColor.rgb*=min(1.14,mix(.28,1.22,pow(vCol.a,.8)));`)
      .replace('#include <opaque_fragment>', `{ vec3 wN=inverseTransformDirection(normalize(normal),viewMatrix); float fz=1.-max(dot(wN,uCutV),0.);
        outgoingLight+=diffuseColor.rgb*lampMap(wPos,wN); outgoingLight+=mix(vec3(.05),diffuseColor.rgb*1.15,metalnessFactor)*skyRefl(wN,roughnessFactor)*(1.-roughnessFactor*.62)*(1.+2.*pow(fz,4.))*(1.-gDmg*.8);
        ${ground ? '' : 'outgoingLight+=(uSky*.55+uSunC*.05)*pow(fz,2.4)*.55*(.5+.5*wN.y)*(1.-gDmg);'}
        if(lit){ float k=1.; float pw=vA.z*(1.-vB.y); if(ch==1.) k=pw; else if(ch==2.) k=vA.w*(1.-vB.y)*(.9+.1*sin(uTime*61.+sd*9.)); else if(ch==3.) k=vB.x*(.7+.3*sin(uTime*40.)); else if(ch==4.) k=pw*step(.55,fract(uTime*.8+sd)); else if(ch==5.) k=pw*step(.42,fract(rnd*7.31+sd*3.7))*(.55+.9*fract(rnd*3.1+sd))*mix(.25,1.,uNight); else k=1.-vB.y; k*=1.-gDmg; vec3 ec=pow(vCol.rgb,vec3(2.2)); outgoingLight=outgoingLight*.35+ec*(vMat.z*8.)*k; }
        outgoingLight+=gEm; outgoingLight=mix(outgoingLight,vec3(2.4,2.1,1.7)*(.25+.75*max(dot(wN,normalize(vec3(.3,.8,.5))),0.)),clamp(vA.y,0.,1.)); }
      #include <opaque_fragment>`);
    sh.fragmentShader = f;
  };
  m.customProgramCacheKey = () => 'model' + (ground ? 1 : 0); return m;
}
const depthPatch = m => { m.onBeforeCompile = sh => { sh.vertexShader = sh.vertexShader.replace('#include <common>', `#include <common>\n${VERT.replace(/varying.*$/, 'varying vec3 vLoc,wPos;')}${NOISE}`).replace('#include <begin_vertex>', `#include <begin_vertex>\n${DISPLACE}`); }; m.customProgramCacheKey = () => 'modelDepth'; return m; };
const MAT = { air: material(false), ground: material(true) }, DEPTH = depthPatch(new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking })), DIST = depthPatch(new THREE.MeshDistanceMaterial());

class Batch {
  constructor(scene, part, geoData, ground, cast) {
    this.geoData = geoData; this.n = 0; this.cap = 0; this.ground = ground; this.cast = cast; this.scene = scene; const g = this.geo = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(geoData.pos, 3));
    g.setAttribute('normal', geoData.nor instanceof Int8Array ? new THREE.BufferAttribute(geoData.nor, 3, true) : new THREE.BufferAttribute(geoData.nor, 3)); g.setAttribute('aCol', new THREE.BufferAttribute(geoData.col, 4, true)); g.setAttribute('aMat', new THREE.BufferAttribute(geoData.mat, 4, true)); g.setIndex(new THREE.BufferAttribute(geoData.idx, 1));
    g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e4); this.grow(4);
  }
  grow(n) {
    const old = this.mesh, cap = Math.max(n, this.cap * 2), geo = old ? this.geo.clone() : this.geo; if (old) { this.scene.remove(old); this.geo.dispose(); old.dispose(); this.geo = geo; geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e4); }
    const attr = k => { const a = new THREE.InstancedBufferAttribute(new Float32Array(cap * 4), 4); a.setUsage(THREE.DynamicDrawUsage); if (old) a.array.set(this[k].array); geo.setAttribute(k, a); this[k] = a; }; attr('iA'); attr('iB'); attr('iC');
    const mesh = this.mesh = new THREE.InstancedMesh(geo, this.ground ? MAT.ground : MAT.air, cap); mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage); if (old) mesh.instanceMatrix.array.set(old.instanceMatrix.array); mesh.frustumCulled = false; mesh.castShadow = this.cast; mesh.receiveShadow = true; mesh.customDepthMaterial = DEPTH; mesh.customDistanceMaterial = DIST; mesh.matrixAutoUpdate = false; mesh.count = 0; mesh.visible = false; this.cap = cap; this.scene.add(mesh);
  }
}

export function createModels(scene, { base = false } = {}) {
  const sets = new Map(); let frame = 0, drawn = 0, tris = 0, useBase = base;
  /** view volume: things whose sphere cannot be on screen (nor throw a shadow into it) are skipped */
  const view = { x: 0, y: 0, z: 0, hw: 30, hh: 18, sx: 0, sz: 0 };
  function setOf(kind, variant, b = useBase) {
    const key = kind + '#' + variant + (b ? 'b' : ''); let s = sets.get(key); if (s) return s; const m = model(kind, variant), c = m.cat, ground = !c.air; m.flashK = Math.min(.36, Math.max(.045, (2 / (c.w * c.d)) ** .8)); const R = b ? null : refined(m.key);
    s = { m, r: c.r3 || (c.r3 = Math.hypot(c.w, c.h, c.d) / 2 + .4), batches: m.parts.map((p, i) => { let g = (R && R[p.name]) || p; if (g.ao) { const col = p.col.slice(), n = g.ao.length; if (n * 4 === col.length) for (let j = 0; j < n; j++) col[j * 4 + 3] = g.ao[j]; g = { ...p, col }; } return g.idx.length ? new Batch(scene, p, g, ground, !c.flat) : null; }), refined: !!R };
    if (c.comps) s.comp = m.parts.map((_, i) => { for (; i >= 0; i = m.parts[i].parent) if (c.comps[m.parts[i].name]) return m.parts[i].name; return null; }); sets.set(key, s); return s;
  }
  function put(B, W, o, e, s, dmg = e.damage || 0) {
    if (B.n >= B.cap) B.grow(B.n + 1); const i = B.n++, M = B.mesh.instanceMatrix.array, k = i * 16;
    for (let r = 0; r < 3; r++) { M[k + r] = W[o + r * 4]; M[k + 4 + r] = W[o + r * 4 + 1]; M[k + 8 + r] = W[o + r * 4 + 2]; M[k + 12 + r] = W[o + r * 4 + 3]; } M[k + 3] = M[k + 7] = M[k + 11] = 0; M[k + 15] = 1;
    const A = B.iA.array, C = B.iB.array, D = B.iC.array, j = i * 4, cat = s.m.cat; A[j] = dmg; A[j + 1] = (e.flash || 0) * s.m.flashK; A[j + 2] = e.power ?? 1; A[j + 3] = e.engine ?? 1; C[j] = e.charge || 0; C[j + 1] = e.wreck || 0; C[j + 2] = e.seed || 0; C[j + 3] = e.fade ?? 1;
    D[j] = e.baseY ?? e.y; D[j + 1] = e.wreckTop ?? (cat.air || cat.group === 'GROUND' || cat.group === 'NAVAL' ? 60 : cat.h * cat.wreckH); D[j + 2] = e.crumple ?? (cat.air || cat.group === 'GROUND' ? .16 : cat.group === 'NAVAL' ? .25 : Math.min(1.3, .25 + cat.h * .12)); D[j + 3] = e.heat ?? 0;
  }
  const api = {
    /** called with the camera focus each frame; hw/hh = half size of the view in world units; sun = direction toward the sun */
    begin(fx, fy, fz, hw, hh, sun) { frame++; drawn = tris = 0; view.x = fx; view.y = fy; view.z = fz; view.hw = hw; view.hh = hh; const l = sun ? Math.max(.25, sun.y) : 1; view.sx = sun ? -sun.x / l : 0; view.sz = sun ? -sun.z / l : 0; for (const s of sets.values()) for (const b of s.batches) if (b) b.n = 0; },
    /** is a sphere (or its shadow) on screen? */
    sees(x, y, z, r, h = 0) {
      const dx = x - view.x, dy = y - view.y, dz = z - view.z, a = (dx - dz) * Math.SQRT1_2, b = dy * CAM_COS - (dx + dz) * Math.SQRT1_2 * CAM_SIN; if (Math.abs(a) < view.hw + r && Math.abs(b) < view.hh + r) return true;
      if (!h) return false; const ex = dx + view.sx * h, ez = dz + view.sz * h, c = (ex - ez) * Math.SQRT1_2, d = (dy - h) * CAM_COS - (ex + ez) * Math.SQRT1_2 * CAM_SIN; return Math.min(a, c) < view.hw + r && Math.max(a, c) > -view.hw - r && Math.min(b, d) < view.hh + r && Math.max(b, d) > -view.hh - r;
    },
    /** e: { kind, variant?, x,y,z, yaw,pitch,roll, scale?, damage 0..1, flash 0..1, power 0..1, engine 0..1.5, charge 0..1, wreck 0..1, heat 0..1, seed, fade 0..1, off: Set or object of torn-off part names, + whatever the animation of the kind reads }. Returns the solved model (for mountIn) or null when it is out of view */
    draw(e, t) {
      const s = setOf(e.kind, e.variant || 0), c = s.m.cat, cy = c.air ? 0 : c.h / 2; if (!api.sees(e.x, e.y + cy, e.z, s.r * (e.scale || 1), c.air ? 9 : c.h)) return null;
      const m = solve(s.m, e, t), P = m.parts; for (let i = 0; i < P.length; i++) { const B = s.batches[i]; if (!B || m.pose[i].hide || isOff(m, e, i)) continue; let d = e.damage || 0; const q = s.comp && e.comps && e.comps[s.comp[i]]; if (q) d = Math.max(d, q.dead ? .95 : (1 - q.hp / q.max) * .7); put(B, m.W, i * 12, e, s, d); drawn++; tris += B.geoData.idx.length / 3; } return m;
    },
    /** one single part with an explicit 3x4 matrix: flying wreckage, dropped turrets. e gives damage, wreck, heat, seed */
    drawPart(kind, variant, name, W, e) { const s = setOf(kind, variant || 0), i = s.m.index[name]; if (i == null || !s.batches[i]) return; put(s.batches[i], W, 0, e, s); drawn++; },
    end() { for (const s of sets.values()) for (const b of s.batches) if (b) { const m = b.mesh; m.count = b.n; m.visible = b.n > 0; if (!b.n) continue; const up = (a, k) => { a.clearUpdateRanges(); a.addUpdateRange(0, b.n * k); a.needsUpdate = true; }; up(m.instanceMatrix, 16); up(b.iA, 4); up(b.iB, 4); up(b.iC, 4); } },
    mountIn, setOf, set base(v) { useBase = v; }, get base() { return useBase; }, get stats() { return { drawn, tris, kinds: sets.size }; },
    /** builds the GPU data of these kinds now, so that the first appearance costs nothing */
    warm(list) { for (const k of list) setOf(k, 0); },
  };
  return api;
}
const CAM_SIN = CAM_V.y, CAM_COS = Math.hypot(CAM_V.x, CAM_V.z);
/** torn-off parts take their children with them */
export function isOff(m, e, i) { if (!e.off) return false; while (i >= 0) { if (e.off[m.parts[i].name]) return true; i = m.parts[i].parent; } return false; }
