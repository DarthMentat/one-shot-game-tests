// Materials of the ground (one each for paving, relief, decals, puddles, water, pond) and the mesh buffers that fill them.
import { THREE, uniforms, TAU, clamp, lerp, patchMaterial } from './shared.js'; import { T, TILE, DIRT, CELL, initTextures, initAtlas } from './ground_tex.js';

// ---------------------------------------------------------------- materials (shared by all levels)
export const U = { uPk: { value: 1 }, uField: uniforms.uField, uFieldR: uniforms.uFieldR, uFieldC: uniforms.uFieldC, tA: { value: null }, tN: { value: null }, uNz: { value: null }, uWet: { value: .5 }, uTime: uniforms.uTime }; export let MAT = null;
const COMMON = `varying vec3 vWp; uniform sampler2D uNz; uniform float uWet, uTime;
  float wetAt(vec2 p){ float n=texture2D(uNz,p/37.).r*.6+texture2D(uNz,p/11.+.37).g*.4; return smoothstep(.72-uWet*.22,.86-uWet*.14,n); }`;
// mirror image of every active lamp (it follows lamp.level already) as a wavering streak pointing at the camera
const STREAKS = `vec3 streaks(vec3 P, vec2 off, float wd, float ln, float far){ vec3 s=vec3(0.);
  #if NUM_POINT_LIGHTS > 0
    vec3 R=reflect(vec3(0.,0.,-1.),(viewMatrix*vec4(0.,1.,0.,0.)).xyz), al=normalize(cross(R,vec3(1.,0.,0.)));
    for(int i=0;i<NUM_POINT_LIGHTS;i++){ vec3 c=pointLights[i].color; float li=max(c.r,max(c.g,c.b)); if(li<.01) continue; vec3 L=pointLights[i].position-P; float d=dot(L,R); if(d<=0.) continue; vec3 q=L-R*d; float a=q.x+off.x, b=dot(q,al)+off.y;
      s+=c/li*min(li,14.)*smoothstep(far,far*.3,d)*(.62*exp(-a*a/(wd*wd)-b*b/(ln*ln))+.085*exp(-a*a/1.6-b*b/12.)); }
  #endif
  return s; }`;
// lamps too far away to own a real light still glimmer in water and wet stone: g of the light map, looked up toward the lamp
const GLIM = (off, k) => `{ vec2 q=(vWp.xz-vec2(1.6)+${off}-uFieldR.xy)*uFieldR.zw; if(min(min(q.x,q.y),min(1.-q.x,1.-q.y))>0.){ float g=texture2D(uField,q).g*2.; outgoingLight+=uFieldC*g*g*(${k}); } }`;
function patch(mat, key, { attrs = '', vert = '', pars = '', map = '', rough = '', normal = '', out = '' }) {
  patchMaterial(mat); const base = mat.onBeforeCompile; mat.onBeforeCompile = sh => { // the light map of the shared patch stays; the ground adds its own steps around it
    base(sh); Object.assign(sh.uniforms, U);
    sh.vertexShader = sh.vertexShader.replace('#include <common>', `#include <common>\nvarying vec3 vWp; ${attrs}`).replace('#include <begin_vertex>', `#include <begin_vertex>\nvWp=position; ${vert}`);
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>\n${COMMON}\n${pars}`).replace('#include <lights_physical_pars_fragment>', `#include <lights_physical_pars_fragment>\n${STREAKS}`)
      .replace('#include <color_fragment>', '').replace('#include <map_fragment>', `#include <map_fragment>\n#include <color_fragment>\n${map}`).replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>\n${rough}`).replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>\n${normal}`).replace('#include <opaque_fragment>', `${out}\n#include <opaque_fragment>`);
  }; mat.customProgramCacheKey = () => 'll-ground-' + key; return mat;
}
export function initMaterials() {
  if (MAT) return MAT; initTextures(); U.tA.value = T.A; U.tN.value = T.N; U.uNz.value = T.nz; const std = o => new THREE.MeshStandardMaterial({ metalness: 0, vertexColors: true, ...o });
  const flat = (o = {}) => ({ transparent: true, depthWrite: false, ...o }); MAT = {};
  // surface: aG = (layer A, layer B, mix, grime), aW = (wetness, polish, raggedness of the mix), aC = tint of B
  MAT.surface = patch(std({}), 'surface', {
    attrs: 'attribute vec4 aG; attribute vec3 aW, aC; varying vec4 vG; varying vec3 vW, vC; varying vec2 vGu;', vert: 'vG=aG; vW=aW; vC=aC; vGu=uv;',
    pars: `uniform mediump sampler2DArray tA, tN; varying vec4 vG; varying vec3 vW, vC; varying vec2 vGu; float gWet, gB; vec4 gA; vec2 gNa, gNb;
      mat3 tbn(vec3 e, vec3 N, vec2 u){ vec3 a=dFdx(e),b=dFdy(e); vec2 s=dFdx(u),t=dFdy(u); vec3 p=cross(b,N),q=cross(N,a),X=p*s.x+q*t.x,Y=p*s.y+q*t.y; float d=max(dot(X,X),dot(Y,Y)); float k=d==0.?0.:inversesqrt(d); return mat3(X*k,Y*k,N); }`,
    map: `{ vec2 p=vWp.xz+vWp.y*vec2(.6,.8); vec3 ua=vec3(vGu,floor(vG.x+.5)), ub=vec3(vWp.xz/16.,floor(vG.y+.5)); vec4 a=texture(tA,ua), b=texture(tA,ub); gNa=texture(tN,ua).xy*2.-1.; gNb=texture(tN,ub).xy*2.-1.;
      float m1=texture2D(uNz,p/63.).r-.5, m2=texture2D(uNz,p/19.+.21).g-.5, m3=texture2D(uNz,p/6.1).r-.5, m4=texture2D(uNz,p/2.3+.4).b-.5, k4=4.*vG.z*(1.-vG.z);
      float k=vG.z+k4*(vW.z*(m3*1.5+m4*.8)+(b.b-a.b)*.9); gB=smoothstep(.44,.56,k); gA=mix(a,b,gB); vec3 tint=mix(diffuseColor.rgb,vC,gB);
      float w=gA.g-.5, tone=gA.r*gA.r*2.5; vec3 c=tint*tone*(1.+w*vec3(1.,.08,-1.05)); c*=(1.+m1*.9)*(1.+m2*.8)*(1.+m3*.42); c*=1.+vec3(.14,.02,-.12)*(m2+m3*.6);
      float gr=clamp(vG.w*(.75+m3*1.5+m4*.7+m2),0.,.86); c*=1.-gr*(1.-.35*gA.b); c*=1.+vW.y*.22*(gA.b-.3); gWet=clamp(wetAt(p)*(1.25-gA.b*.55)+vW.x*(.75+m3*1.3+m4*.5),0.,1.); c*=1.-.42*gWet; diffuseColor.rgb=max(c,0.); }`,
    rough: 'roughnessFactor=mix(gA.a-vW.y*.16,.3,gWet*.75);',
    normal: `{ vec3 N0=normal; float f=(1.-.4*gWet)*(1.-.35*vW.y); vec3 q=vec3(gNa*f,0.); q.z=sqrt(max(0.,1.-dot(q.xy,q.xy))); vec3 r=vec3(gNb*f,0.); r.z=sqrt(max(0.,1.-dot(r.xy,r.xy))); vec3 A=tbn(-vViewPosition,N0,vGu)*q, B=tbn(-vViewPosition,N0,vWp.xz/16.)*r; normal=normalize(mix(A,B,gB)); }`,
    out: 'if(gWet>.02){ vec2 w=texture2D(uNz,vWp.xz*.9).ba-.5; outgoingLight+=streaks(-vViewPosition,(w+(gNa*.35))*vec2(.9,1.5),.34,1.5,9.)*gWet*(.25+gA.b*1.1)*.0100; ' + GLIM('w*1.2', 'gWet*gA.b*.10*smoothstep(.35,.8,w.x+w.y*.6+.55)') + '}',
  });
  MAT.decal = patch(std({ map: initAtlas(), ...flat() }), 'decal', {
    attrs: 'attribute vec2 aW; varying vec2 vW;', vert: 'vW=aW;', pars: 'varying vec2 vW; float gWet;',
    map: `{ vec2 p=vWp.xz; float n=.5+(texture2D(uNz,p*.21).g-.5)*.8+(texture2D(uNz,p*.55).b-.5)*.8+(texture2D(uNz,p*1.7).a-.5)*.35; if(vW.y>0.) diffuseColor.a*=smoothstep(vW.y-.13,vW.y+.13,n); gWet=wetAt(p); diffuseColor.rgb*=(1.-.3*gWet)*(.74+.52*texture2D(uNz,p*.9).b); }`,
    rough: 'roughnessFactor=mix(vW.x,.35,gWet*.6);',
  });
  // aP = (local x, z; seed; kind 0 rain puddle | 1 oily)
  MAT.puddle = patch(std({ vertexColors: false, ...flat() }), 'puddle', {
    attrs: 'attribute vec4 aP; varying vec4 vP;', vert: 'vP=aP;', pars: 'varying vec4 vP; float gW; vec2 gR;',
    map: `{ vec2 p=vWp.xz; float t=uTime, n=texture2D(uNz,p*.085+vP.z).r*.5+texture2D(uNz,p*.21+vP.z).g*.35+texture2D(uNz,p*.5).b*.15, l=length(vP.xy), f=.86-l+(n-.5)*2.2; f=min(f,(1.32-l)*2.); gW=smoothstep(.05,.115,f); float damp=smoothstep(-.20,.08,f);
      vec2 a=texture2D(uNz,p*.23+t*vec2(.011,.007)).rg-.5, b=texture2D(uNz,p*.55-t*vec2(.017,-.013)).gr-.5, c=texture2D(uNz,p*.8+t*vec2(-.02,.031)).ab-.5; gR=a*.75+b*.5+c*.22; diffuseColor.rgb=mix(vec3(.012,.012,.012),vec3(.012,.015,.019),gW); diffuseColor.a=mix(damp*.5,vP.w>.5?.78:.86,gW); }`,
    rough: 'roughnessFactor=mix(.5,.34,gW);', normal: 'normal=normalize(normal+(viewMatrix*vec4(gR.x,0.,gR.y,0.)).xyz*.05*gW);',
    out: `{ float br=.80+.9*gR.y+.5*gR.x; outgoingLight-=reflectedLight.directSpecular*.8*gW; outgoingLight+=streaks(-vViewPosition,gR*vec2(.42,.9),.20,1.25,11.)*gW*max(br,.1)*.085; float sky=texture2D(uNz,vWp.xz*.05+.3+gR*.02).r; float cl=smoothstep(.36,.68,sky+gR.y*.22); outgoingLight+=mix(vec3(.0016,.0024,.0038),vec3(.010,.0145,.0225),cl)*gW*(1.+gR.x*1.6); outgoingLight+=vec3(.012,.013,.014)*smoothstep(.0,.3,gW)*smoothstep(1.,.7,gW)*1.5;
      if(vP.w>.5){ vec2 q=vWp.xz; float s=texture2D(uNz,q*.42+.13).b*.55+texture2D(uNz,q*.31+gR*.03).r*.45; vec3 lit=(reflectedLight.directDiffuse+reflectedLight.indirectDiffuse)/max(diffuseColor.rgb,vec3(.002))*.8+vec3(.02,.026,.034);
        { float ph=s*13.+gR.x*1.5; vec3 ir=.5+.5*cos(ph+vec3(0.,2.1,4.2)); outgoingLight+=lit*mix(vec3(.42,.40,.36),ir,.26)*smoothstep(.40,.60,s)*.16*gW; } }
      ${GLIM('gR*1.6', 'gW*max(br,.1)*.16')} }`,
  });
  // drops falling into the pond once the fountain plays: one ring per cell, at its own time
  const RINGS = `vec2 rings(vec2 p, float t){ vec2 s=vec2(0.); for(int k=0;k<2;k++){ vec2 g=p*(k==0?.42:.61)+float(k)*7.3, i=floor(g); float h=fract(sin(dot(i,vec2(12.9898,78.233)))*43758.5453), u=fract(t*(.32+h*.2)+h*7.), r=u*.5; vec2 d=fract(g)-.5-.18*(vec2(h,fract(h*9.7))-.5); float l=length(d); s+=d/max(l,.01)*sin((l-r)*70.)*exp(-(l-r)*(l-r)*256.)*(1.-u)*.9; } return s; }`;
  const water = pond => patch(std({}), pond ? 'pond' : 'water', {
    attrs: 'attribute float aF; varying float vF;', vert: 'vF=aF;', pars: `varying float vF; vec2 gR; float gC, gF; uniform float uPk;
      ${pond ? RINGS : ''}`,
    map: `{ vec2 p=vWp.xz; float t=uTime; vec4 a=texture2D(uNz,p*.041+t*vec2(.0045,.003)), b=texture2D(uNz,p*.12+t*vec2(-.009,.008)), c=texture2D(uNz,p*.31+t*vec2(.017,-.013)); gR=(a.rg-.5)*1.1+(b.gr-.5)*.9+(c.rg-.5)*.5; gC=(a.r-.5)+(b.g-.5)*.8+(c.r-.5)*.6; diffuseColor.rgb*=1.+gC*1.6;
      float n=texture2D(uNz,p*.26+gR*.05+t*vec2(.006,-.004)).b*.5+texture2D(uNz,p*.09-t*vec2(.004,.003)).a*.5, lap=.5+.5*sin(t*1.1+a.r*14.); gF=smoothstep(.62,.72,n+vF*(.10+.10*lap)+max(0.,vF-.75)*.3); gF*=.35+.65*vF; diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.085,.10,.11),gF*.75);
      ${pond ? 'float sh=texture2D(uNz,p*.045+.6).r*.6+texture2D(uNz,p*.16).g*.4; if(sh<1.-smoothstep(-.35,.24,uPk)) discard; gR+=rings(p,t)*uPk;' : ''} }`,
    rough: 'roughnessFactor=mix(.2,.8,gF);', normal: 'normal=normalize(normal+(viewMatrix*vec4(gR.x,0.,gR.y,0.)).xyz*.30);',
    out: `{ outgoingLight-=reflectedLight.directSpecular*.9; vec2 s=vec2(vWp.x-vWp.z,vWp.x+vWp.z)*.7071; float rp=texture2D(uNz,s*vec2(.10,.42)+uTime*vec2(.006,-.012)).b*.6+texture2D(uNz,s*vec2(.21,.71)-uTime*vec2(.009,.007)).a*.4; float br=smoothstep(.47,.60,rp)*1.5+.06; vec3 sk=streaks(-vViewPosition,vec2((rp-.5)*1.3+gR.x*.14,gR.y*.35),.27,2.5,15.); sk/=1.+.16*max(sk.r,max(sk.g,sk.b)); outgoingLight+=sk*br*.085*(1.-gF*.5); ${GLIM('vec2((rp-.5)*3.,gR.y)', 'br*.10')} outgoingLight+=vec3(.012,.019,.028)*smoothstep(.44,.66,rp)*(.5+gC); float g=texture2D(uNz,s*vec2(.16,.62)+uTime*vec2(.012,-.02)).b*.55+texture2D(uNz,s*vec2(.23,.8)-uTime*vec2(.015,.01)).a*.45; outgoingLight+=vec3(.20,.27,.38)*smoothstep(.64,.78,g+gC*.12)*.40; outgoingLight+=vec3(.0045,.0075,.0115)*(1.+gC*2.); ${pond ? 'outgoingLight+=vec3(.09,.12,.15)*smoothstep(.25,.9,length(gR)-.35)*uPk*.5;' : ''} }`,
  }); MAT.water = water(false); MAT.pond = water(true);
  // relief: vertex alpha = roughness (below .5: polished rails and brass, which mirror the lamps)
  MAT.solid = patch(std({ roughness: .86 }), 'solid', { attrs: 'attribute float aR; varying float vR;', vert: 'vR=aR;', pars: 'varying float vR;', map: '{ vec2 p=vWp.xz+vWp.y*vec2(1.1,.7); diffuseColor.rgb*=.60+.42*texture2D(uNz,p*.13).r+.36*texture2D(uNz,p*.7).b+.22*texture2D(uNz,p*1.9).a; }', rough: 'roughnessFactor=vR;', out: 'if(vR<.5) outgoingLight+=diffuseColor.rgb*streaks(-vViewPosition,(texture2D(uNz,vWp.xz*.7).ba-.5)*.3,.4,2.2,11.)*.16;' });
  return MAT;
}

// ---------------------------------------------------------------- mesh building
export const lin = (hex, k = 1) => { const c = new THREE.Color(hex); return [c.r * k, c.g * k, c.b * k]; }, mul = (c, k) => [c[0] * k, c[1] * k, c[2] * k], mix3 = (a, b, t) => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)], greyed = (c, t) => { const m = c[0] * .3 + c[1] * .55 + c[2] * .15; return mix3(c, [m, m, m], t); };
/** flip: mirrored level, x and z of everything written are swapped; y: height of the floor being built; rough: of the relief */
export const G = { flip: false, y: 0, rough: .86 };
export class Buf {
  constructor(spec) { this.spec = spec; this.n = 0; this.I = []; for (const k in spec) this[k] = []; }
  pos(x, y, z, nx, ny, nz) { y += G.y; if (G.flip) { this.position.push(z, y, x); this.normal.push(nz, ny, nx); } else { this.position.push(x, y, z); this.normal.push(nx, ny, nz); } this.n++; }
  tri(a, b, c) { if (G.flip) this.I.push(a, c, b); else this.I.push(a, b, c); }
  fan(n) { const a = this.n - n; for (let i = 1; i < n - 1; i++) this.tri(a, a + i, a + i + 1); }
  build() { if (!this.n) return null; const g = new THREE.BufferGeometry(); for (const k in this.spec) g.setAttribute(k, new THREE.BufferAttribute(new Float32Array(this[k]), this.spec[k])); g.setIndex(new THREE.BufferAttribute(this.n > 65535 ? new Uint32Array(this.I) : new Uint16Array(this.I), 1)); g.computeBoundingSphere(); return g; }
}
export const V = { mix: 0, grime: 0, wet: 0, pol: 0, rag: 1, nx: 0, nz: 0, k: 1 };
export class Surface extends Buf {
  constructor() { super({ position: 3, normal: 3, uv: 2, color: 3, aG: 4, aW: 3, aC: 3 }); }
  /** o: {y, a (layer), ta (tint), b, tb, ox, oz, s (texture scale), swap, sx, sz (grid step), f(x, z, V)} */
  floor(x0, z0, x1, z1, o) {
    if (x1 - x0 < .004 || z1 - z0 < .004) return; const nx = Math.max(1, Math.ceil((x1 - x0) / (o.sx || 1.3) - .01)), nz = Math.max(1, Math.ceil((z1 - z0) / (o.sz || o.sx || 1.3) - .01)), base = this.n, k = (o.s || 1) / TILE, y = o.y || 0, B = o.b ?? DIRT, ta = o.ta, tb = o.tb || ta;
    for (let j = 0; j <= nz; j++) for (let i = 0; i <= nx; i++) {
      const x = lerp(x0, x1, i / nx), z = lerp(z0, z1, j / nz), u = (x - (o.ox || 0)) * k, v = (z - (o.oz || 0)) * k; V.mix = V.grime = V.wet = V.pol = V.nx = V.nz = 0; V.rag = V.k = 1; if (o.f) o.f(x, z, V);
      const l = 1 / Math.sqrt(1 + V.nx * V.nx + V.nz * V.nz); this.pos(x, y, z, V.nx * l, l, V.nz * l); if (o.swap) this.uv.push(v, u); else this.uv.push(u, v); this.color.push(ta[0] * V.k, ta[1] * V.k, ta[2] * V.k); this.aG.push(o.a, B, clamp(V.mix, 0, 1), V.grime); this.aW.push(V.wet, V.pol, V.rag); this.aC.push(tb[0] * V.k, tb[1] * V.k, tb[2] * V.k);
    }
    for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) { const a = base + j * (nx + 1) + i, b = a + nx + 1; this.tri(a, b, b + 1); this.tri(a, b + 1, a + 1); }
  }
}
const _c = Array.from({ length: 8 }, () => [0, 0, 0]), FACES = [[2, 6, 7, 3], [1, 3, 7, 5], [4, 5, 7, 6], [0, 4, 6, 2], [0, 2, 3, 1]], FSH = [1.12, .9, .8, .8, .7]; // corner index = x + 2y + 4z; the first three are the visible ones
export class Solid extends Buf {
  constructor() { super({ position: 3, normal: 3, color: 3, aR: 1 }); }
  quad(a, b, c, d, col, k = 1) {
    const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2]; let x = uy * vz - uz * vy, y = uz * vx - ux * vz, z = ux * vy - uy * vx; const l = Math.hypot(x, y, z) || 1; x /= l; y /= l; z /= l;
    for (const p of [a, b, c, d]) { this.pos(p[0], p[1], p[2], x, y, z); this.color.push(col[0] * k, col[1] * k, col[2] * k); this.aR.push(G.rough); } this.fan(4);
  }
  /** box by centre and full size; yaw about y, then pitch about its x and roll about its z; jit displaces the corners */
  box(x, y, z, w, h, d, col, { yaw = 0, pitch = 0, roll = 0, jit = 0, rng = null } = {}) {
    const cy = Math.cos(yaw), sy = Math.sin(yaw), cp = Math.cos(pitch), sp = Math.sin(pitch), cr = Math.cos(roll), sr = Math.sin(roll);
    for (let i = 0; i < 8; i++) { let a = (i & 1 ? .5 : -.5) * w, b = (i & 2 ? .5 : -.5) * h, c = (i & 4 ? .5 : -.5) * d; if (jit) { a *= 1 - rng.next() * jit; b *= 1 - rng.next() * jit; c *= 1 - rng.next() * jit; } const a1 = a * cr - b * sr, b1 = a * sr + b * cr, b2 = b1 * cp - c * sp, c2 = b1 * sp + c * cp, q = _c[i]; q[0] = x + a1 * cy + c2 * sy; q[1] = y + b2; q[2] = z - a1 * sy + c2 * cy; }
    for (let f = 0; f < (yaw ? 5 : 3); f++) { const q = FACES[f]; this.quad(_c[q[0]], _c[q[1]], _c[q[2]], _c[q[3]], col, FSH[f]); }
  }
  span(x0, y0, z0, x1, y1, z1, col, o) { this.box((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2, x1 - x0, y1 - y0, z1 - z0, col, o); }
  /** dressed stone or squared beam: worn (bevelled) upper edges, only the visible sides */
  dressed(x0, y0, z0, x1, y1, z1, col, b = .03) {
    const h = y1 - b, a0 = x0 + b, a1 = x1 - b, c0 = z0 + b, c1 = z1 - b; this.quad([a0, y1, c0], [a0, y1, c1], [a1, y1, c1], [a1, y1, c0], col, 1.1);
    this.quad([a0, y1, c1], [x0, h, z1], [x1, h, z1], [a1, y1, c1], col, 1.3); this.quad([a1, y1, c1], [x1, h, z1], [x1, h, z0], [a1, y1, c0], col, 1.3); this.quad([a0, y1, c0], [a1, y1, c0], [x1, h, z0], [x0, h, z0], col, .8); this.quad([a0, y1, c1], [a0, y1, c0], [x0, h, z0], [x0, h, z1], col, .8);
    if (h > y0 + .01) { this.quad([x0, h, z1], [x0, y0, z1], [x1, y0, z1], [x1, h, z1], col, .8); this.quad([x1, h, z1], [x1, y0, z1], [x1, y0, z0], [x1, h, z0], col, .9); }
  }
  chunk(x, y, z, r, rng, col) { this.box(x, y, z, r * rng.range(1.1, 2.2), r * rng.range(.6, 1.1), r * rng.range(.9, 1.7), mul(col, rng.range(.75, 1.25)), { yaw: rng.range(.1, TAU), pitch: rng.range(-.4, .4), roll: rng.range(-.4, .4), jit: .55, rng }); }
  cyl(x, y0, z, r, h, col, seg = 8, rt = r, top = 1.12) { for (let i = 0; i < seg; i++) { const a = i / seg * TAU, b = (i + 1) / seg * TAU, ca = Math.cos(a), sa = Math.sin(a), cb = Math.cos(b), sb = Math.sin(b), C = [x + cb * rt, y0 + h, z + sb * rt], D = [x + ca * rt, y0 + h, z + sa * rt]; if (ca + sa + cb + sb > -.6) this.quad([x + cb * r, y0, z + sb * r], [x + ca * r, y0, z + sa * r], D, C, col, .85); this.quad([x, y0 + h, z], C, D, [x, y0 + h, z], col, top); } }
  tube(pts, r, col, seg = 5) {
    let prev = null; for (let i = 0; i < pts.length; i++) { const p = pts[i], a = pts[Math.max(0, i - 1)], b = pts[Math.min(pts.length - 1, i + 1)]; let tx = b[0] - a[0], ty = b[1] - a[1], tz = b[2] - a[2]; const l = Math.hypot(tx, ty, tz) || 1; tx /= l; ty /= l; tz /= l; let sx = tz, sz = -tx; const sl = Math.hypot(sx, sz) || 1; sx /= sl; sz /= sl; const ux = ty * sz, uy = tz * sx - tx * sz, uz = -ty * sx, q = [];
      for (let k = 0; k < seg; k++) { const w = k / seg * TAU, c = Math.cos(w), s = Math.sin(w), nx = sx * c + ux * s, ny = uy * s, nz = sz * c + uz * s; q.push([p[0] + nx * r, p[1] + ny * r, p[2] + nz * r, nx, ny, nz]); }
      if (prev) for (let k = 0; k < seg; k++) { const m = (k + 1) % seg; for (const v of [prev[k], prev[m], q[m], q[k]]) { const e = .7 + .6 * Math.max(0, v[4]); this.pos(...v); this.color.push(col[0] * e, col[1] * e, col[2] * e); this.aR.push(G.rough); } this.fan(4); } prev = q; }
  }
  /** a few upright leaves */
  sprig(x, y, z, r, h, col, rng, n = 5) { for (let i = 0; i < n; i++) { const a = i / n * TAU + rng.range(-.5, .5), c = Math.cos(a), s = Math.sin(a), w = r * .34, q = h * rng.range(.7, 1.2), k = rng.range(.7, 1.25), P = [[x - s * w, y, z + c * w], [x + s * w, y, z - c * w], [x + c * r, y + q, z + s * r]]; for (const o of [1, -1]) { for (const p of o > 0 ? P : [P[1], P[0], P[2]]) { this.pos(p[0], p[1], p[2], c * .35, .85, s * .35); const e = k * (p === P[2] ? 1.35 : .5); this.color.push(col[0] * e, col[1] * e, col[2] * e); this.aR.push(.86); } this.fan(3); } } }
}
function clip(P, k, lim, sg) { const o = []; for (let i = 0; i < P.length; i++) { const a = P[i], b = P[(i + 1) % P.length], da = (a[k] - lim) * sg, db = (b[k] - lim) * sg; if (da >= 0) o.push(a); if (da >= 0 !== db >= 0) { const t = da / (da - db); o.push([lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t), lerp(a[3], b[3], t)]); } } return o; }
export const clipRect = (P, r) => { if (!r) return P; for (const [k, l, s] of [[0, r.x0, 1], [0, r.x1, -1], [1, r.z0, 1], [1, r.z1, -1]]) { if (P.some(p => (p[k] - l) * s < 0)) P = clip(P, k, l, s); if (P.length < 3) return P; } return P; };
/** flat decals in five layers drawn in order: 0 stains, 1 lines and rails, 2 cracks, plants, 3 iron, 4 litter. `at` = region (clip rectangle and height) */
export class Decals {
  constructor() { this.L = Array.from({ length: 5 }, () => new Buf({ position: 3, normal: 3, uv: 2, color: 4, aW: 2 })); this.at = null; }
  poly(l, P, col, a = 1, wear = 0, rough = .85) { P = clipRect(P, this.at); if (P.length < 3) return; const b = this.L[l], y = (this.at?.y || 0) + .009 + l * .0006; for (const p of P) { b.pos(p[0], y, p[1], 0, 1, 0); b.uv.push(p[2], p[3]); b.color.push(col[0], col[1], col[2], a); b.aW.push(rough, wear); } b.fan(P.length); }
  put(l, name, x, z, rot, hw, hd, col = WHITE1, a = 1, wear = 0, rough = .85) { const c = Math.cos(rot), s = Math.sin(rot), u = CELL[name], q = (i, j) => [x + i * hw * c + j * hd * s, z - i * hw * s + j * hd * c, i < 0 ? u[0] : u[2], j < 0 ? u[1] : u[3]]; this.poly(l, [q(-1, -1), q(-1, 1), q(1, 1), q(1, -1)], col, a, wear, rough); }
  rect(l, x0, z0, x1, z1, col, a, wear, rough) { const [u, v] = CELL.white; this.poly(l, [[x0, z0, u, v], [x0, z1, u, v], [x1, z1, u, v], [x1, z0, u, v]], col, a, wear, rough); }
  /** a cell stretched over a rectangle; along: 'x' = the cell's u runs along x. flip = its upper edge lies at the far (max) side */
  strip(l, name, x0, z0, x1, z1, along, flip, col, a, len = 4) { const u = CELL[name], X = along === 'x', s0 = X ? x0 : z0, s1 = X ? x1 : z1, n = Math.max(1, Math.round((s1 - s0) / len)); for (let i = 0; i < n; i++) { const p = lerp(s0, s1, i / n), q = lerp(s0, s1, (i + 1) / n), v0 = flip ? u[3] : u[1], v1 = flip ? u[1] : u[3], ua = i & 1 ? u[2] : u[0], ub = i & 1 ? u[0] : u[2]; this.poly(l, X ? [[p, z0, ua, v0], [p, z1, ua, v1], [q, z1, ub, v1], [q, z0, ub, v0]] : [[x0, p, ua, v0], [x0, q, ub, v0], [x1, q, ub, v1], [x1, p, ua, v1]], col, a); } }
  build() { const o = this.L[0]; for (let i = 1; i < 5; i++) { const b = this.L[i]; for (const k in o.spec) { const s = b[k], d = o[k]; for (let j = 0; j < s.length; j++) d.push(s[j]); } for (const q of b.I) o.I.push(q + o.n); o.n += b.n; } return o.build(); }
}
export const WHITE1 = [1, 1, 1];
