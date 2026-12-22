// Particles, flames, projectiles, telegraphs, debris, wreckage, ground decals, pickups. About 11 draw calls, no lights of its own (rig.flash only).
// All effects are records in fixed typed-array pools; every frame they are written into a few instanced batches (soft smoke, fire, sparks, ground marks).
import { THREE, CAM_V, TAU, clamp, lerp, smooth, RNG, uniforms } from './shared.js';

const MAX_P = 1300, MAX_SMOKE = 340, MAX_FIRE = 260, MAX_SPARK = 1500, MAX_DEB = 300, MAX_WRECK = 40, MAX_DEC = 220, MAX_MARK = 150, MAX_ITEM = 90, MAX_LIGHT = 14, N_LU = 10;
const { sin, cos, atan2, hypot, min, max, floor, sqrt, PI, abs, exp, round } = Math;
const lin = hex => { const c = new THREE.Color(hex); return [c.r, c.g, c.b]; };
const rnd = Math.random, rr = (a, b) => a + (b - a) * rnd(), pick = a => a[(rnd() * a.length) | 0], chance = p => rnd() < p;

// ---- palettes (linear rgb; emissive ones are HDR) ----
const HOT = [2.7, 1.3, .36], WHITEHOT = [3, 2.3, 1.3], STEEL = [2.7, 1.8, .7], EMB = [2.5, .8, .13], ELEC = [1.3, 1.95, 2.9], ELEC2 = [.35, .75, 1.7], AMBER = [1.9, .95, .24], COOL = [1.2, 1.7, 1.9], RED = [2.2, .42, .14], TRACER = [2.9, 2.35, 1.15], FOE = [2.7, .5, .09];
const DUST = lin(0x8f897e), CHIP = lin(0x83868a), WATER = lin(0x8fb0b8), SOOT = lin(0x3a3633), BLACK = lin(0x262423), GREYSM = lin(0x77736c), ASH = lin(0x9a968e), STEAM = lin(0xb9b6ad), LOWSM = lin(0x8f8a84), WASH = lin(0x7d7f82), OIL = [.022, .0135, .007], CHAR = [.013, .012, .012], BRASS = lin(0xb08a42), MARKC = [.035, .035, .038], CRACK = [.016, .017, .02];
const GM = lin(0x565e66), OL = lin(0x5a5d3e), RU = lin(0x70432e), FR = lin(0x2e3237), ST = lin(0x84857f), LT = lin(0x75756a), RD = lin(0x84301f), YL = lin(0x94722f), WOOD = lin(0x7a5f42), CONC = lin(0x85878a);
/** light colour [hex for rig.flash, r, g, b] */
const lc = h => [h, ...lin(h)], L_FIRE = lc(0xff8a3c), L_MUZ = lc(0xffc070), L_SPARK = lc(0xffb468), L_FOE = lc(0xff6a34), L_ELEC = lc(0x9cc8ff);
// n debris pieces, s size, h burst height, pow speed, oil splats, vars = debris variants
const MACH = {
  walker: { cols: [GM, OL, RU, FR, LT], n: 20, s: 1, h: .9, pow: 3.2, oil: 7, or: 1.2, vars: [0, 0, 0, 1, 2, 2, 3, 4, 5, 6, 7, 5] },
  drone: { cols: [GM, FR, LT, RD], n: 11, s: .68, h: .8, pow: 3.4, oil: 3, or: .7, vars: [0, 0, 1, 5, 5, 6, 7, 4] },
  support: { cols: [OL, YL, FR, RU, LT], n: 22, s: 1.05, h: .8, pow: 3.1, oil: 9, or: 1.4, vars: [0, 0, 0, 1, 1, 2, 3, 4, 4, 5, 6] },
  bit: { cols: [GM, FR, YL], n: 7, s: .52, h: .4, pow: 2.8, oil: 2, or: .45, vars: [0, 1, 5, 5, 6, 7] },
  turret: { cols: [GM, FR, OL], n: 12, s: .85, h: 1, pow: 3, oil: 2, or: .6, vars: [0, 0, 1, 3, 3, 5, 6] },
  boss: { cols: [GM, OL, RU, FR, LT, YL], n: 46, s: 1.5, h: 1.6, pow: 5, oil: 16, or: 2.6, vars: [0, 0, 0, 0, 1, 1, 2, 2, 3, 3, 4, 4, 5, 6] },
};

// ---- instanced batches ----
/** one interleaved dynamic instance buffer; `n` instances are written per frame and only that range is uploaded. Always at least one (degenerate) instance, so every shader is compiled at once */
function makeBatch(geo, cap, names, mat, order) {
  const stride = names.length * 4, data = new Float32Array(cap * stride), buf = new THREE.InstancedInterleavedBuffer(data, stride, 1);
  buf.setUsage(THREE.DynamicDrawUsage); names.forEach((n, i) => geo.setAttribute(n, new THREE.InterleavedBufferAttribute(buf, 4, i * 4)));
  geo.instanceCount = 1; const mesh = new THREE.Mesh(geo, mat); mesh.frustumCulled = false; mesh.renderOrder = order; mesh.matrixAutoUpdate = false;
  const range = { start: 0, count: 0 }, B = { mesh, data, stride, cap, n: 0, commit() { if (!this.n) { data.fill(0, 0, stride); this.n = 1; } geo.instanceCount = this.n; range.count = this.n * stride; buf.updateRanges.length = 0; buf.updateRanges.push(range); buf.needsUpdate = true; } };
  return B;
}
function quadGeo(flat) {
  const g = new THREE.InstancedBufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(flat ? [-1, 0, -1, -1, 0, 1, 1, 0, 1, 1, 0, -1] : [-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3));
  if (flat) g.setAttribute('normal', new THREE.Float32BufferAttribute([0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0], 3));
  g.setIndex([0, 1, 2, 0, 2, 3]); return g;
}
const PREMULT = { transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendEquation: THREE.AddEquation, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor };
const HASH = `float h21(vec2 p){ vec3 q=fract(vec3(p.xyx)*.1031); q+=dot(q,q.yzx+33.33); return fract((q.x+q.y)*q.z); }
 float vn(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); return mix(mix(h21(i),h21(i+vec2(1,0)),f.x),mix(h21(i+vec2(0,1)),h21(i+vec2(1,1)),f.x),f.y); }
 vec3 ramp(float f){ return f<.16?vec3(.78,.10,.018):f<.36?vec3(1.9,.42,.055):f<.6?vec3(2.7,1.02,.16):f<.84?vec3(3.,1.8,.48):vec3(3.,2.6,1.5); }`;

// Sprites. a: pos, width | b: axis (world vector, full length), shape + seed fraction | c: PREMULTIPLIED rgb, alpha (0 = additive) or the shape's own parameter
// 0 pixel-snapped square  1 streak (bright at the +axis end)  2 lit smoke puff  3 plus glint  4 rising sliver  5 even line  6 flame (base to tip; a = strength)  7 fireball puff (a = age; rgb = lit soot)
// 8 gas jet (a = strength)  9 orb with dark outline  10 beam  11 muzzle cone (a = age)  12 shell: dark outline, hot core, tapering tail  13 deflect ring (a = age)  14 impact star (a = age)
const SPRITE_VS = `attribute vec4 a,b,c; uniform vec2 uRes; uniform vec3 uPlayer; varying vec2 vQ,vPx; varying vec4 vC; varying float vS,vSeed,vFade;
 void main(){ vC=c; vS=floor(b.w+.001); vSeed=fract(b.w)*97.; vFade=1.; vPx=vec2(1.); vec2 q=position.xy; vQ=q; if (a.w<=0.) { gl_Position=vec4(2.,2.,2.,1.); return; }
  vec4 mv=viewMatrix*vec4(a.xyz,1.); float tx=2./(projectionMatrix[1][1]*uRes.y);
  if (vS<.5 || (vS>2.5 && vS<3.5)) {
    mv.z+=.14; float n=max(1.,floor(a.w/tx+.5)); if (vS>2.5) n=floor(n*.5)*2.+1.; vPx=vec2(n);
    vec4 p=projectionMatrix*mv; vec2 s=(p.xy*.5+.5)*uRes; s=floor(s-n*.5+.5)+(q*.5+.5)*n; p.xy=(s/uRes)*2.-1.; gl_Position=p;
  } else if ((vS>1.5 && vS<2.5) || (vS>6.5 && vS<7.5) || (vS>8.5 && vS<9.5) || vS>12.5) {
    if (vS<2.5) { vec4 pv=viewMatrix*vec4(uPlayer,1.); if (mv.z>pv.z-.3) vFade=mix(.34,1.,smoothstep(.5,1.5,length(mv.xy-pv.xy))); }
    mv.z+=.16+a.w*.5; mv.xy+=q*a.w*.5; vPx=vec2(a.w/tx); gl_Position=projectionMatrix*mv;
  } else {
    mv.z+=(vS>5.5 && vS<8.5)?.34:.16; vec2 ax=(viewMatrix*vec4(b.xyz,0.)).xy; float L=length(ax), w=max(a.w,tx*1.15); vec2 d=L>1e-4?ax/L:vec2(1.,0.); L=max(L,w);
    mv.xy+=d*q.x*L*.5+vec2(-d.y,d.x)*q.y*w*.5; vPx=vec2(L,w)/tx; gl_Position=projectionMatrix*mv;
  } }`;
const SPRITE_FS = `varying vec2 vQ,vPx; varying vec4 vC; varying float vS,vSeed,vFade; uniform float uTime; ${HASH}
 void main(){ float k=1., u=vQ.x*.5+.5, ay=abs(vQ.y); int S=int(vS+.5); vec4 o=vC;
  if (S==1) { if (ay>max(.35+.65*u,1.6/vPx.y)) discard; o*=u*u*.9+.1; }
  else if (S==2) { float r=length(vQ), an=atan(vQ.y,vQ.x); r*=1.+.2*sin(an*3.+vSeed)+.13*sin(an*5.-vSeed*2.); if (r>1.) discard; vec2 px=floor((vQ*.5+.5)*vPx);
    float n=vn(vQ*2.1+vSeed)*.65+vn(vQ*4.6-vSeed)*.35, d=(1.-r*r)*vC.a*1.5*(.5+n)*vFade; if (d<.1+.42*h21(px+vSeed)) discard; float al=clamp(.2+d*.62,0.,.72); o=vec4(vC.rgb*(.72+.36*vQ.y+.35*(n-.4))*al,al); }
  else if (S==3) { vec2 px=abs(floor((vQ*.5+.5)*vPx)-floor(vPx*.5)); if (min(px.x,px.y)>.5) discard; k=1.-(px.x+px.y)/(vPx.x*.5+.5); o*=k*k; }
  else if (S==4) o*=(1.-u)*(1.-u)*smoothstep(1.,.2,ay);
  else if (S==6) { float w=smoothstep(-.12,.2,u)*pow(1.-u,.72)*1.02, y=vQ.y+(vn(vec2(u*2.1-uTime*2.7,vSeed))-.5)*1.25*u;
    float n=vn(vec2(y*2.1+vSeed,u*2.7-uTime*3.3))*.6+vn(vec2(y*4.4-vSeed,u*5.5-uTime*5.4))*.4, f=(1.-abs(y)/max(w,.02))*1.02+(n-.5)*1.5-u*.42-(1.-vC.a)*.95+.05; if (f<0. || w<=0.) discard;
    float al=f<.16?.62:.86; o=vec4(ramp(f)*vC.rgb*al,al); }
  else if (S==7) { float r=length(vQ), g=vC.a, n=vn(vQ*2.3+vSeed)*.62+vn(vQ*5.2-vSeed)*.38; float edge=1.-r+(n-.5)*.72; if (edge<.08+max(0.,g-.45)*1.5) discard;
    float f=edge*.95+n*.62-g*1.75+.1+vQ.y*.1; if (f>0.) { o=vec4(ramp(f),.9); o.rgb*=.92; } else { vec2 px=floor((vQ*.5+.5)*vPx); float al=.8*(1.-smoothstep(.55,1.,g)); if (h21(px+vSeed)>al*1.25) discard; vec3 s=vC.rgb*(.8+.45*vQ.y+.4*(n-.5)); s+=vec3(.55,.08,.01)*max(0.,1.+f*5.); o=vec4(s*al,al); } }
  else if (S==8) { float w=mix(.2,.98,pow(u,.62))*smoothstep(1.02,.72,u+.02), y=vQ.y+(vn(vec2(u*3.-uTime*7.,vSeed))-.5)*.55*u;
    float n=vn(vec2(u*5.5-uTime*12.,y*2.4+vSeed))*.6+vn(vec2(u*12.-uTime*21.,y*5.-vSeed))*.4, f=(1.-abs(y)/max(w,.02))*1.15+(n-.5)*1.35+.22-u*.62-(1.-vC.a)*1.1; if (f<0.) discard; float al=f<.16?.6:.88; o=vec4(ramp(f)*al,al); }
  else if (S==9) { float r=length(vQ)*vPx.x*.5, R=vPx.x*.5; if (r>R) discard; o=r>R-1.6?vec4(.02,.012,.01,.85):vec4(r<R*.26?vec3(3.,1.7,.5):r<R*.55?vC.rgb:vC.rgb*vec3(.62,.36,.4),1.); }
  else if (S==10) { float n=vn(vec2(vQ.x*vPx.x*.05-uTime*26.,vQ.y*2.+vSeed)), f=1.-ay*(1.05+.5*n); if (f<.08) discard; vec3 c=f>.8?vec3(3.,2.4,1.2):f>.56?vec3(3.,1.25,.26):f>.3?vec3(2.5,.5,.07):vec3(1.,.12,.02); float al=f>.4?1.:f>.22?.8:.45; o=vec4(c*vC.rgb*al,al); }
  else if (S==11) { float g=vC.a, w=smoothstep(-.08,.16,u)*pow(1.-u,1.15)*1.05; float n=vn(vec2(vQ.y*3.+vSeed,u*4.-vSeed)); float f=(1.-ay/max(w,.02))*1.25+(n-.5)*1.1-u*.2-g*.9+.1; if (f<0.) discard; vec3 e=vec3(vC.r*.8,vC.g*.3,vC.b*.12); o=vec4(f>.66?vec3(3.,2.5,1.5):f>.36?vec3(vC.r,vC.g*.72,vC.b*.4):e,.9); }
  else if (S==12) { vec2 P=vQ*vPx*.5; float hw=vPx.y*.5, hl=vPx.x*.5, R=hw, t=clamp((P.x+hl)/(2.*hl-R),0.,1.), rad=mix(.22,1.,t*t*(3.-2.*t))*R; float d=length(vec2(max(P.x-(hl-R),0.),P.y)); if (d>rad) discard;
    float ol=step(rad-1.35,d); float q=d/rad+(1.-t)*.9; vec3 c=q<.27?vec3(3.,1.7,.5):q<.5?vec3(2.9,vC.g*1.05,vC.b):vec3(vC.r*.62,vC.g*.36,vC.b*.4); float al=t<.55?(t/.55):1.; if (al<h21(floor(P)+vSeed)) discard; o=ol>.5?vec4(.03,.012,.01,.8):vec4(c*(.35+.65*t),1.); }
  else if (S==13) { float r=length(vQ), g=vC.a, w=.075*(1.-g)+.022, q=abs(r-.88); if (q>w) discard; o=vec4((q<w*.4?vC.rgb:vC.rgb*vec3(.8,.4,.2))*(1.-g*.6),.5*(1.-g)); if (vn(vec2(atan(vQ.y,vQ.x)*3.+vSeed,1.))<g*.75) discard; }
  else if (S==14) { vec2 P=vQ; float g=vC.a, r=length(P), ia=(atan(P.y,P.x)/6.28318+.5)*7.+fract(vSeed), id=floor(ia+.5), da=(ia-id)*.8976, L=(.42+.58*h21(vec2(mod(id,7.),vSeed)))*(1.+g*.15);
    float f=max(1.-r*cos(da)/L-abs(r*sin(da))/(.1*(1.-g*.6)),1.-r/(.27*(1.-g*.5))); if (f<0.) discard; o=vec4(f>.5?vec3(3.,2.7,2.):f>.2?mix(vC.rgb,vec3(3.,2.2,.9),.5):vC.rgb*.8,.85); }
  gl_FragColor=o; }`;

// Ground marks (flat quads). a: pos, rot | b: half x, half z, type, p | c: rgb, alpha | d: extra, seed, -, -
// 0 circle telegraph  1 lane telegraph (along +z)  2 eroding shock ring  3 contact shadow  4 additive glow spot  5 dithered dust ring  6 swing sector (extra = half angle)  7 key ring
const MARK_VS = `attribute vec4 a,b,c,d; uniform vec3 uV; varying vec2 vL,vW,vE; varying vec4 vB,vC;
 void main(){ vec2 l=position.xz*b.xy; float s=sin(a.w),k=cos(a.w); vec2 w=vec2(l.x*k+l.y*s,-l.x*s+l.y*k); vec3 p=a.xyz+vec3(w.x,0.,w.y)+uV*.13; vL=l; vW=p.xz; vB=b; vC=c; vE=d.xy; gl_Position=projectionMatrix*viewMatrix*vec4(p,1.); }`;
const MARK_FS = `varying vec2 vL,vW,vE; varying vec4 vB,vC; ${HASH}
 void main(){ int T=int(vB.z+.5); float p=vB.w, r=length(vL), R=vB.x; vec3 col=vC.rgb; float al=0., worn=vn(vW*6.+vE.y)*.6+vn(vW*15.)*.4;
  if (T==0) { R-=.05; float ring=step(abs(r-R),.05), an=atan(vL.y,vL.x), tick=step(abs(r-R+.17),.035)*step(fract(an*20./6.28318),.5), fr=step(abs(r-R*p),.035)*step(r,R-.08), in1=step(r,R*p), st=step(fract((vL.x+vL.y)*2.1),.5);
    al=max(ring*step(.24,worn),tick*.75); al=max(al,fr*.9); al=max(al,in1*(.2+.16*st)*step(.3,worn)); al=max(al,step(r,R)*.13); col*=mix(.5,1.,clamp(ring+tick*.7+fr,0.,1.)); }
  else if (T==1) { float len=vB.y, x=abs(vL.x), z=vL.y+len, L2=2.*len, wide=step(.6,R), th=mix(.035,.05,wide), edge=step(R-th*2.,x), on=step(z+x*wide*.7,p*L2), fr=step(abs(z+x*wide*.7-p*L2),.06)*step(x,R), ch=step(fract((z+x*.8)*mix(1.6,.7,wide)),.45);
    al=max(edge*.8*step(.24,worn),on*(.26+.2*ch)); al=max(al,(1.-on)*(.07+.07*ch*wide)); al=max(al,fr*.9); al*=smoothstep(.2,.8,z); col*=mix(.55,1.,clamp(edge*.8+fr,0.,1.)); }
  else if (T==2) { float w=vE.x*(1.-p*.6), q=abs(r-(R-vE.x)); al=step(q,w)*step(p*p*.6+.25,worn+.16*(1.-q/w))*vC.a; gl_FragColor=vec4(col*al,al*.3); return; }
  else if (T==3) { al=smoothstep(1.,.3,length(vL/vB.xy))*vC.a; }
  else if (T==4) { float q=1.-length(vL/vB.xy); if (q<=0.) discard; gl_FragColor=vec4(col*q*q*vC.a,0.); return; }
  else if (T==5) { float w=vE.x, q=1.-abs(r-(R-w))/w; if (q<0.) discard; vec2 px=floor(gl_FragCoord.xy); al=step(h21(px+vE.y),q*(1.-p)*(.3+worn)*1.15)*vC.a; }
  else if (T==6) { float an=abs(atan(vL.x,vL.y)), H=vE.x; if (an>H+.06 || r>R || r<.35) discard; float side=step(abs(an-H)*r,.05), ring=step(abs(r-R+.05),.05), fr=step(abs(r-R*p),.04), in1=step(r,R*p), st=step(fract(r*3.2),.5);
    al=max(max(ring,side*.8)*step(.24,worn),in1*(.22+.14*st)); al=max(al,fr*.9); al=max(al,.09); col*=mix(.5,1.,clamp(ring+side+fr,0.,1.)); }
  else { float an=atan(vL.y,vL.x)+p, g=step(abs(r-R+.05),.035)*step(fract(an*3./6.28318),.72)+step(abs(r-R+.18),.03)*step(fract(-an*8./6.28318),.3); al=min(g,1.)*vC.a; gl_FragColor=vec4(col*al,al*.3); return; }
  if (al<.01) discard; al*=T==3?1.:vC.a; gl_FragColor=vec4(col*al,al); }`;

const ARC_VS = `attribute vec3 u; varying vec3 vU; uniform vec3 uV; void main(){ vU=u; gl_Position=projectionMatrix*viewMatrix*vec4(position+uV*.4,1.); }`;
const ARC_FS = `varying vec3 vU; ${HASH} void main(){ float x=vU.x, life=1.-vU.y; if (life<=0.) discard; float n=vn(vec2(x*9.,vU.y*7.));
  float edge=smoothstep(.8,.92,x)*life, body=x*x*x*life*life*life*.42, lead=pow(life,16.)*smoothstep(.1,.6,x)*.8, k=edge+body*(.7+.6*n)+lead; k=floor(k*7.+.35)/7.; if (k<=0.) discard;
  float h=clamp(edge*life*1.3+lead,0.,1.); vec3 c=h>.66?vec3(3.,2.5,1.5):h>.38?vec3(3.,1.5,.4):h>.16?vec3(2.1,.58,.09):vec3(.95,.2,.035); float al=min(k*(1.+.25*vU.z),1.); gl_FragColor=vec4(c*al,al*.7); }`;

// Floating dust, ash and embers: entirely in the vertex shader. r: 4 randoms, k: class (0 searchlight dust, 1 air dust, 2 falling ash, 3 rising ember)
const MOTE_VS = `attribute vec4 r; attribute float k; uniform vec2 uRes; uniform float uTime,uBI,uBA; uniform vec3 uF,uBp,uBd,uBr,uBu,uAmb; uniform vec4 uLp[${N_LU}]; uniform vec3 uLc[${N_LU}]; uniform float uReach[9]; varying vec3 vC;
 vec3 wrap(vec3 p, vec3 c, vec3 b){ return c+mod(p-c+b*.5,b)-b*.5; }
 void main(){ float t=uTime; vec3 b,c=uF,v; vec3 dr=vec3(sin(t*.31+r.w*40.),sin(t*.23+r.x*50.),cos(t*.27+r.z*60.));
  if (k<.5) { b=vec3(11.,2.5,11.); c=uBp+normalize(vec3(uBd.x,0.,uBd.z))*5.; c.y=1.3; v=vec3(.10,-.035,.05)*t+dr*.16; }
  else if (k<1.5) { b=vec3(24.,3.2,24.); c.y=1.7; v=vec3(.08,-.03,.05)*t+dr*.2; }
  else if (k<2.5) { b=vec3(25.,5.4,25.); c.y=2.7; v=vec3(.22,-.34-.2*r.w,.12)*t+dr*.3; }
  else { b=vec3(23.,4.6,23.); c.y=2.3; v=vec3(.2,.42+.35*r.w,.1)*t+dr*.35; }
  vec3 p=wrap(r.xyz*b+v,c,b); float edge=smoothstep(0.,.25,.5-abs(p.y-c.y)/b.y)*smoothstep(0.,.1,.5-max(abs(p.x-c.x)/b.x,abs(p.z-c.z)/b.z));
  vec3 li=uAmb*(k>1.5?1.:.25); for (int i=0;i<${N_LU};i++) { vec3 d=p-uLp[i].xyz; float d2=dot(d,d), q=d2*uLp[i].w; if (q<1.) { float w=1.-q*q, l=sqrt(d2); li+=uLc[i]*w*w/(max(l,.5)*(1.+.05*l)); } }
  vec3 bd=p-uBp; float z=dot(bd,uBd), bm=0.; if (z>.3 && uBI>0.) { vec2 q=vec2(dot(bd,uBr),dot(bd,uBu))/(z*uBA); vec2 a1=vec2((q.x-.234)/.766,q.y/.766), a2=vec2((q.x+.234)/.766,q.y/.766); bm=max(0.,1.-dot(a1,a1))+max(0.,1.-dot(a2,a2));
    float an=atan(dot(bd,uBr),z)/.85*.5+.5, f=clamp(an,0.,1.)*8.; int i0=int(f); float R=i0>7?uReach[8]:mix(uReach[i0],uReach[i0+1],fract(f)); bm*=smoothstep(R+.15,R-.25,length(bd.xz))*uBI/(1.+z*.11)*smoothstep(.3,1.4,z); }
  float tw=sin(t*(1.3+r.w*2.6)+r.x*90.)*.5+.5; tw*=tw; float big=step(.86,r.w), sz=.03; vec3 col;
  if (k<.5) { col=vec3(1.,.72,.42)*bm*(.12+.95*tw*tw); sz=big>.5?.06:.03; col*=big>.5?.8:1.; }
  else if (k<1.5) { float s=li.x+li.y+li.z; col=li*smoothstep(.5,2.4,s)*(.05+.3*tw)+vec3(1.,.72,.42)*bm*.3*tw; }
  else if (k<2.5) { col=min((li+vec3(1.,.72,.42)*bm*1.1)*.26*(.55+.45*tw),vec3(1.1)); sz=.034+.03*big; }
  else { col=vec3(2.6,.72,.1)*(.35+.65*tw)*smoothstep(0.,.3,edge); sz=.034+.026*big; }
  col*=edge; vC=col; if (max(col.r,col.b)<.012) { gl_Position=vec4(2.,2.,2.,1.); return; }
  vec4 mv=viewMatrix*vec4(p,1.); float tx=2./(projectionMatrix[1][1]*uRes.y), n=max(1.,floor(sz/tx+.5)); vec4 P=projectionMatrix*mv; vec2 s=(P.xy*.5+.5)*uRes; s=floor(s-n*.5+.5)+(position.xy*.5+.5)*n; P.xy=(s/uRes)*2.-1.; gl_Position=P; }`;
const MOTE_FS = `varying vec3 vC; void main(){ gl_FragColor=vec4(vC,0.); }`;

// ---- decal atlas: 4x2 cells, rgb = bump normal (x,z,y), a = height. 0-2 fluid splats, 3 drops, 4 scorch (soft), 5 smear along +x, 6 chipped hole, 7 fracture ----
const CELL = 128;
function decalAtlas() {
  const W = CELL * 4, H = CELL * 2, px = new Uint8Array(W * H * 4), R = new RNG(9137), f = new Float32Array(CELL * CELL), G = Array.from({ length: 289 }, () => R.next());
  const vn = (x, y) => { const i = floor(x), j = floor(y), a = x - i, b = y - j, g = (p, q) => G[(p & 15) + (q & 15) * 17], u = a * a * (3 - 2 * a), v = b * b * (3 - 2 * b); return lerp(lerp(g(i, j), g(i + 1, j), u), lerp(g(i, j + 1), g(i + 1, j + 1), u), v); };
  for (let c = 0; c < 8; c++) {
    const B = [];
    if (c < 3) { for (let i = 0; i < 7; i++) { const a = R.range(0, TAU), d = R.range(0, .3); B.push([cos(a) * d, sin(a) * d, R.range(.18, .34)]); }
      const n = R.int(5, 7); for (let i = 0; i < n; i++) { const a = i / n * TAU + R.range(-.35, .35), L = R.range(.4, .8); let r = R.range(.08, .13); for (let d = .24; d < L; d += .07) { B.push([cos(a) * d, sin(a) * d, r]); r *= .87; } B.push([cos(a) * L, sin(a) * L, R.range(.06, .12)]); } }
    else if (c === 3) for (let i = 0; i < 16; i++) { const a = R.range(0, TAU), d = sqrt(R.next()) * .85; B.push([cos(a) * d, sin(a) * d, R.range(.04, .14)]); }
    else if (c === 5) for (let i = 0; i < 26; i++) { const u = R.next(); B.push([lerp(-.8, .88, u), R.range(-.2, .2) * (1 - u * .6), lerp(.17, .045, u)]); }
    f.fill(0);
    if (c === 7) { const line = (x, y, a, L, w) => { for (let d = 0; d < L; d += .012) { a += R.range(-.13, .13); x += cos(a) * .012; y += sin(a) * .012; const ww = w * (1 - d / L) + .009, i0 = round((x * .5 + .5) * CELL), j0 = round((y * .5 + .5) * CELL); for (let j = -3; j <= 3; j++) for (let i = -3; i <= 3; i++) { const X = i0 + i, Y = j0 + j; if (X < 1 || Y < 1 || X > CELL - 2 || Y > CELL - 2) continue; const q = hypot((X / CELL) * 2 - 1 - x, (Y / CELL) * 2 - 1 - y); f[X + Y * CELL] = max(f[X + Y * CELL], clamp(1.4 - q / ww, 0, 1)); } if (w > .012 && R.chance(.035)) line(x, y, a + R.range(.5, 1) * (R.chance(.5) ? 1 : -1), (L - d) * .6, w * .6); } };
      for (let i = 0; i < 9; i++) { const a = i / 9 * TAU + R.range(-.25, .25), q = R.range(.04, .2); line(cos(a) * q, sin(a) * q, a, R.range(.4, .82), .026); } }
    else for (let j = 0; j < CELL; j++) for (let i = 0; i < CELL; i++) {
      const x = (i + .5) / CELL * 2 - 1, y = (j + .5) / CELL * 2 - 1, r = hypot(x, y), an = atan2(y, x); let v;
      if (c === 4) { const n = vn(x * 3 + 7, y * 3 + 3) * .6 + vn(x * 8, y * 8 + 5) * .4, ray = vn(an * 4 + 20, r * 1.3 + 2); v = clamp((1 - r) * 1.5 + (n - .5) * .55 + (ray - .5) * .75 * r - .12, 0, 1) * (1 - smooth(.82, 1, r)); }
      else if (c === 6) { const n = vn(cos(an) * 1.7 + 5, sin(an) * 1.7 + 5); v = clamp((.55 + n * .55 - r) * 3, 0, 1); }
      else { let s = 0; for (const b of B) { const q = ((x - b[0]) ** 2 + (y - b[1]) ** 2) / (b[2] * b[2]); if (q < 6) s += exp(-q * 1.4); } v = clamp((s - .28) * .9, 0, 1); }
      f[i + j * CELL] = max(abs(x), abs(y)) > .97 ? 0 : v;
    }
    const g = (i, j) => f[clamp(i, 0, CELL - 1) + clamp(j, 0, CELL - 1) * CELL], ox = (c % 4) * CELL, oy = (c >> 2) * CELL;
    for (let j = 0; j < CELL; j++) for (let i = 0; i < CELL; i++) { const nx = (g(i - 2, j) - g(i + 2, j)) * 1.1, nz = (g(i, j - 2) - g(i, j + 2)) * 1.1, l = 1 / hypot(nx, nz, 1), k = ((oy + j) * W + ox + i) * 4; px[k] = (nx * l * .5 + .5) * 255; px[k + 1] = (nz * l * .5 + .5) * 255; px[k + 2] = l * 255; px[k + 3] = g(i, j) * 255; }
  }
  const t = new THREE.DataTexture(px, W, H, THREE.RGBAFormat); t.minFilter = t.magFilter = THREE.LinearFilter; t.needsUpdate = true; return t;
}
function decalMaterial(tex) {
  const m = new THREE.MeshStandardMaterial({ roughness: .9, metalness: 0, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
  m.onBeforeCompile = sh => {
    sh.uniforms.tS = { value: tex }; sh.uniforms.uV = { value: CAM_V };
    // a: pos, rot | b: half x, half z, cell, dry 0..1 | c: rgb, heat | d: gloss 0..1, soft 0/1, opacity
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 a,b,c,d; uniform vec3 uV; varying vec2 vSu; varying vec4 vSc,vSd; varying vec3 vSr;')
      .replace('#include <begin_vertex>', `vec3 transformed; { float s=sin(a.w),k=cos(a.w); vec2 l=position.xz*b.xy; vec2 w=vec2(l.x*k+l.y*s,-l.x*s+l.y*k);
        transformed=a.xyz+vec3(w.x,0.,w.y)+uV*.05; vSu=(vec2(mod(b.z,4.),floor(b.z/4.))+(position.xz*.5+.5)*.98+.01)/vec2(4.,2.); vSc=c; vSd=d; vSr=vec3(s,k,b.w); }`);
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nuniform sampler2D tS; varying vec2 vSu; varying vec4 vSc,vSd; varying vec3 vSr; vec4 sp;\n' + HASH)
      .replace('#include <color_fragment>', `sp=texture2D(tS,vSu); if (vSd.y>.5) { float e=sp.a*vSd.z*(1.-vSr.z); if (e<.02) discard; diffuseColor.a=min(e*1.15,.93); diffuseColor.rgb=vSc.rgb; }
        else { float th=.05+vSr.z*.95, e=smoothstep(th,th+.09,sp.a); if (e<.02) discard; diffuseColor.a=e*vSd.z; diffuseColor.rgb=vSc.rgb*mix(.6,1.1,smoothstep(th,.75,sp.a)); }`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor=mix(.96,.32,vSd.x);')
      .replace('#include <normal_fragment_maps>', `if (vSd.y<.5) { vec2 q=sp.xy*2.-1.; vec3 nw=normalize(vec3(q.x*vSr.y+q.y*vSr.x, sp.z, -q.x*vSr.x+q.y*vSr.y)); normal=normalize((viewMatrix*vec4(nw,0.)).xyz); }`)
      .replace('#include <emissivemap_fragment>', 'if (vSc.a>0.) { vec2 hp=vSu*vec2(86.,43.); float cr=1.-abs(vn(hp)*2.-1.), h=smoothstep(.3,.95,sp.a)*vSc.a*smoothstep(.62,1.,cr*.8+vn(hp*2.7)*.35); totalEmissiveRadiance+=h>.6?vec3(2.3,.7,.1):h>.3?vec3(1.2,.2,.025):h>.1?vec3(.36,.045,.006):vec3(0.); }')
      .replace('#include <aomap_fragment>', 'reflectedLight.directSpecular=min(max(reflectedLight.directSpecular-.12,0.)*.4,vec3(.26))*vSd.x;');
  };
  m.customProgramCacheKey = () => 'fxdecal'; return m;
}

// ---- multi-variant instanced geometry: every vertex knows its variant, the others collapse to a point ----
class Variants {
  constructor() { this.P = []; this.C = []; this.V = []; this.E = []; }
  /** flat-shaded triangles of `geo`; fn(vertex) deforms, col = colour or colour multiplier, em = emissive amount / heat mask */
  add(v, geo, { col = [1, 1, 1], em = 0, pos = [0, 0, 0], rot = [0, 0, 0], scale = [1, 1, 1], fn = null, vary = .08 } = {}) {
    const g = geo.index ? geo.toNonIndexed() : geo, pa = g.attributes.position, m = new THREE.Matrix4().compose(new THREE.Vector3(...pos), new THREE.Quaternion().setFromEuler(new THREE.Euler(...rot)), new THREE.Vector3(...scale)), p = new THREE.Vector3();
    for (let i = 0; i < pa.count; i++) {
      p.fromBufferAttribute(pa, i); if (fn) fn(p); p.applyMatrix4(m); this.P.push(p.x, p.y, p.z);
      const f = (i / 3) | 0, h = sin((f >> 1) * 12.9898 + v * 78.2 + geo.id) * 43758.5453, q = 1 + vary * ((h - floor(h)) * 2 - 1), e = typeof em === 'function' ? em(p) : em; this.C.push(col[0] * q, col[1] * q, col[2] * q); this.V.push(v); this.E.push(e);
    }
    if (g !== geo) g.dispose(); geo.dispose(); return this;
  }
  build() { const g = new THREE.BufferGeometry(), F = THREE.Float32BufferAttribute; g.setAttribute('position', new F(this.P, 3)); g.setAttribute('color', new F(this.C, 3)); g.setAttribute('aVar', new F(this.V, 1)); g.setAttribute('aEm', new F(this.E, 1)); g.computeVertexNormals(); return g; }
}
/** heat = true: aEm is a mask of torn metal glowing with the instance's heat; false: aEm multiplies the vertex colour */
function variantMesh(geo, cap, matOpts, heat) {
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, ...matOpts });
  mat.onBeforeCompile = sh => {
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute float aVar,aEm; attribute vec2 iVar; varying vec2 vEm;').replace('#include <begin_vertex>', 'vec3 transformed = abs(aVar-iVar.x)<.5 ? position : vec3(0.); vEm = vec2(aEm,iVar.y);');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec2 vEm;').replace('#include <emissivemap_fragment>', heat ? 'if (vEm.y>.01) { float h=min(vEm.x,1.)*vEm.y; totalEmissiveRadiance += mix(vec3(.55,.045,.004),vec3(2.6,.85,.14),h*h)*smoothstep(.02,.25,h); }' : 'totalEmissiveRadiance += vColor.rgb*(vEm.x*(1.+vEm.y)+.07);');
  };
  mat.customProgramCacheKey = () => 'fxvar' + heat;
  const mesh = new THREE.InstancedMesh(geo, mat, cap), iv = new THREE.InstancedBufferAttribute(new Float32Array(cap * 2), 2); geo.setAttribute('iVar', iv);
  mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(cap * 3).fill(1), 3); mesh.frustumCulled = false; mesh.receiveShadow = true; mesh.count = 1;
  const all = [mesh.instanceMatrix, mesh.instanceColor, iv], ranges = all.map(a => { a.setUsage(THREE.DynamicDrawUsage); return { start: 0, count: 0 }; }), M = mesh.instanceMatrix.array;
  return { mesh, M, C: mesh.instanceColor.array, V: iv.array, n: 0, commit(n) { if (!n) { M.fill(0, 0, 16); n = 1; } mesh.count = n; all.forEach((a, i) => { ranges[i].count = n * a.itemSize; a.updateRanges.length = 0; a.updateRanges.push(ranges[i]); a.needsUpdate = true; }); } };
}
const Bx = (w, h, d, ...s) => new THREE.BoxGeometry(w, h, d, ...s), Cy = (a, b, h, n, o) => new THREE.CylinderGeometry(a, b, h, n, 1, !!o), Ic = (r, d = 0) => new THREE.IcosahedronGeometry(r, d), To = (r, t, a, b, l) => new THREE.TorusGeometry(r, t, a, b, l), H2 = PI / 2;
const lump = (k, s, a = .2) => p => { p.multiplyScalar(1 + a * (sin(p.x * 9.1 * k + s) * cos(p.z * 7.7 * k + s * 2) + sin(p.y * 8.3 * k + s * 3))); };
const DARKM = [.34, .35, .37], BARE = [1.7, 1.65, 1.5], RUSTM = [.95, .62, .42];
function debrisGeo() { // about 1 unit long; colours multiply the instance colour; em = heat mask
  const V = new Variants(), edge = p => abs(p.x) > .38 ? .9 : .12;
  V.add(0, Bx(.95, .09, .6, 4, 1, 2), { em: edge, fn: p => { p.y += .16 * p.x * p.x * 1.6 - .03; if (p.x > .4) p.z *= .62; if (p.x < -.4 && p.z > .2) p.x += .2; } }).add(0, Bx(.5, .07, .12), { pos: [-.05, .06, .12], col: BARE }).add(0, Bx(.09, .06, .09), { pos: [-.28, .08, -.18], col: DARKM }).add(0, Bx(.09, .06, .09), { pos: [.2, .08, -.18], col: DARKM }); // bent armour plate
  V.add(1, Cy(.33, .33, .16, 9), { col: BARE, em: .1 }).add(1, Cy(.15, .15, .2, 6), { col: DARKM }); for (let i = 0; i < 9; i++) { const a = i / 9 * TAU; V.add(1, Bx(.17, .15, .14), { pos: [cos(a) * .37, 0, -sin(a) * .37], rot: [0, a, 0], col: [1.35, 1.25, 1.1], em: .3 }); } // gear
  V.add(2, Cy(.13, .15, .5, 6), { pos: [-.2, 0, 0], rot: [0, 0, H2], em: .1 }).add(2, Cy(.065, .065, .46, 5), { pos: [.24, 0, 0], rot: [0, 0, H2], col: BARE, em: .4 }).add(2, Ic(.16), { pos: [-.47, 0, 0], col: DARKM }).add(2, Bx(.16, .2, .22), { pos: [.46, 0, 0], col: DARKM, em: .8 }); // hydraulic limb
  V.add(3, Cy(.11, .12, .8, 7), { pos: [.02, 0, 0], rot: [0, 0, H2], col: DARKM, em: p => p.x > .3 ? 1 : 0 }).add(3, Cy(.17, .17, .16, 7), { pos: [.44, 0, 0], rot: [0, 0, H2], col: [.6, .6, .6], em: .7 }).add(3, Bx(.3, .28, .3), { pos: [-.4, 0, 0] }); // barrel part
  V.add(4, Bx(.8, .5, .6, 2, 2, 2), { fn: lump(1.1, 1.3, .14), em: p => p.y > .2 ? .5 : .05 }).add(4, Bx(.4, .16, .66), { pos: [.14, .16, 0], col: DARKM, em: .8 }).add(4, Bx(.18, .12, .3), { pos: [-.3, .27, .05], col: BARE }); // machine block
  V.add(5, new THREE.CylinderGeometry(.5, .46, .1, 3), { scale: [1, 1, .62], em: p => p.x < -.2 ? 1 : .15 }); // shard
  V.add(6, Bx(1, .06, .2), { pos: [0, -.07, 0], em: edge }).add(6, Bx(1, .2, .06), { pos: [0, .02, -.08], em: edge, fn: p => { if (p.x > .3) p.y *= .5; } }); // girder
  V.add(7, To(.26, .055, 4, 9, 4.6), { rot: [H2, 0, 0], col: DARKM, em: .2 }).add(7, Cy(.05, .05, .5, 4), { pos: [.3, 0, .2], rot: [0, .5, H2], col: DARKM }).add(7, Bx(.12, .12, .12), { pos: [.52, 0, .32], col: BARE, em: .9 }); // cable end
  V.add(8, Cy(.2, .2, .86, 6), { rot: [0, 0, H2], vary: .15 }).add(8, Cy(.24, .24, .1, 6), { pos: [-.45, 0, 0], rot: [0, 0, H2], col: [.7, .65, .6] }); // casing
  V.add(9, Ic(.5), { fn: lump(1.3, 2.2, .22), scale: [1, .7, .85], vary: .2 }); // stone
  V.add(10, Bx(1, .1, .26), { em: p => abs(p.x) > .45 ? .2 : 0 }); for (let i = -1; i < 2; i++) V.add(10, Bx(.14, .015, .27), { pos: [i * .3, .055, 0], rot: [0, .5, 0], col: [.25, .25, .25] }); // barrier plank
  return V.build();
}
const HALF_T = [.07, .09, .15, .16, .24, .05, .1, .06, .2, .32, .055];
function wreckGeo() { // true size, resting on y = 0, low and flat; em = where it stays hot
  const V = new Variants(), hot = (x, w) => p => clamp(1 - abs(p.x - x) / w, 0, 1), Z = [0, 0, H2];
  // 0 hull chunk on its side: sloped armour, torn open at +x, ribs and engine block inside
  V.add(0, Bx(.78, .3, .66, 3, 2, 2), { pos: [-.08, .13, 0], fn: p => { if (p.y > .1) { p.x *= .74; p.z *= .76; } if (p.x > .3) p.y += .05 * sin(p.z * 14); }, em: hot(.34, .14) }).add(0, Bx(.3, .2, .46), { pos: [.32, .1, 0], col: DARKM, em: hot(.42, .22) }).add(0, Bx(.3, .06, .5), { pos: [-.12, .3, 0], col: [1.3, 1.28, 1.2] });
  for (const z of [-.2, 0, .2]) V.add(0, Bx(.3, .05, .05), { pos: [.42, .22 - abs(z) * .3, z], rot: [0, z, -.35], col: RUSTM, em: hot(.52, .2) }); V.add(0, Cy(.09, .09, .3, 7), { pos: [-.36, .14, .26], rot: [H2, 0, 0], col: DARKM }).add(0, Bx(.5, .05, .3), { pos: [-.3, .035, .42], rot: [.12, .5, .05], col: RUSTM });
  // 1 leg lying on its side
  V.add(1, Bx(.44, .2, .22), { pos: [-.3, .11, 0], rot: [0, .3, 0] }).add(1, Cy(.12, .12, .24, 8), { pos: [-.06, .12, .07], col: DARKM }).add(1, Bx(.5, .15, .17), { pos: [.2, .09, -.04], rot: [0, -.35, 0], col: [.8, .8, .8] }).add(1, Cy(.035, .035, .46, 5), { pos: [.16, .18, .09], rot: [0, .32, H2], col: BARE }).add(1, Bx(.16, .26, .36), { pos: [.5, .13, .08], rot: [0, -.35, .1], col: DARKM }).add(1, Bx(.12, .16, .16), { pos: [-.54, .1, -.08], rot: [0, .3, .2], col: DARKM, em: 1 });
  // 2 cannon
  V.add(2, Cy(.075, .085, .74, 8), { pos: [.24, .1, 0], rot: Z, col: DARKM, em: hot(.62, .24) }).add(2, Cy(.115, .115, .14, 8), { pos: [.58, .11, 0], rot: Z, col: [.5, .5, .52], em: .9 }).add(2, Bx(.42, .22, .26), { pos: [-.26, .11, 0] }).add(2, Bx(.2, .1, .34), { pos: [-.3, .2, 0], col: BARE }).add(2, Bx(.14, .16, .16), { pos: [-.52, .09, .04], rot: [0, .4, 0], col: RUSTM, em: .8 });
  // 3 broken rotor shroud of a drone
  V.add(3, To(.24, .05, 4, 11, 4.9), { pos: [0, .06, 0], rot: [H2, 0, 0], em: .15 }).add(3, Cy(.12, .15, .13, 7), { pos: [0, .08, 0], rot: [.2, 0, .1], col: DARKM, em: .5 }).add(3, Bx(.4, .04, .07), { pos: [.02, .09, 0], rot: [0, .7, .06], col: BARE });
  // 4 boss hull: a big slab with a sunken engine bay
  V.add(4, Bx(1.7, .34, 1.15, 4, 2, 3), { pos: [0, .14, 0], fn: p => { if (p.y > .1) { p.x *= .84; p.z *= .8; } if (p.x > .6) { p.y += .06 * sin(p.z * 11); p.x += .12 * sin(p.z * 17); } }, em: hot(.8, .26) }).add(4, Bx(.7, .1, .6), { pos: [.2, .33, 0], col: DARKM, em: .55 }).add(4, Bx(.5, .08, .9), { pos: [-.48, .34, 0], col: [1.3, 1.28, 1.2] });
  for (const z of [-.36, -.12, .12, .36]) V.add(4, Bx(.42, .07, .07), { pos: [.94, .26 - abs(z) * .3, z], rot: [0, z * .8, -.3], col: RUSTM, em: hot(1.12, .34) }); for (const z of [-.18, .18]) V.add(4, Cy(.09, .09, .5, 7), { pos: [.2, .39, z], rot: Z, col: [.6, .6, .6], em: .3 });
  // 5 round carapace of a support machine
  V.add(5, Cy(.3, .5, .2, 9), { pos: [0, .1, 0], scale: [1.1, 1, .9], em: hot(-.5, .16) }).add(5, Cy(.2, .24, .1, 8), { pos: [.04, .24, 0], col: DARKM, em: .7 }).add(5, Bx(.1, .06, .84), { pos: [-.16, .2, 0], col: BARE }).add(5, Cy(.08, .09, .36, 7), { pos: [.34, .17, .05], rot: [0, .3, -1.4], col: DARKM, em: .4 });
  return V.build();
}
function itemGeo() { // true size, absolute colours; em multiplies the colour
  const V = new Variants(), L = lin;
  // 0 gear, 1 plate bundle with a bolt, 2 energy cell, 3 repair kit, 4 security module
  V.add(0, Cy(.13, .13, .08, 9), { rot: [H2, 0, 0], col: L(0xa89a7c), em: .06 }).add(0, Cy(.055, .055, .1, 6), { rot: [H2, 0, 0], col: L(0x2b2c2e) }); for (let i = 0; i < 9; i++) { const a = i / 9 * TAU; V.add(0, Bx(.07, .06, .075), { pos: [cos(a) * .15, sin(a) * .15, 0], rot: [0, 0, a], col: L(0xc0a878), em: .08 }); }
  V.add(1, Bx(.3, .05, .2), { pos: [0, -.03, 0], col: L(0x7d8488) }).add(1, Bx(.2, .06, .24), { pos: [.02, .025, 0], rot: [0, .5, 0], col: L(0x9a6a44), em: .05 }).add(1, Cy(.045, .045, .12, 6), { pos: [-.04, .08, .02], col: L(0xc8b890), em: .08 }).add(1, Cy(.07, .07, .04, 6), { pos: [-.04, .14, .02], col: L(0xb09868), em: .08 });
  V.add(2, Cy(.1, .1, .2, 8), { col: L(0x7fd8ea), em: 1.5 }); for (const s of [-1, 1]) V.add(2, Cy(.125, .125, .07, 8), { pos: [0, s * .125, 0], col: L(0x5c6468) }); for (let i = 0; i < 4; i++) { const a = i * H2 + .4; V.add(2, Bx(.035, .22, .035), { pos: [cos(a) * .115, 0, sin(a) * .115], col: L(0x3a4044) }); } V.add(2, Cy(.05, .06, .05, 6), { pos: [0, .185, 0], col: L(0xc0c4c2) });
  V.add(3, Bx(.4, .26, .2), { col: L(0x9a4030), vary: .05 }).add(3, Bx(.42, .05, .22), { pos: [0, .02, 0], col: L(0x4a4c4e) }).add(3, Bx(.16, .035, .05), { pos: [0, .17, 0], col: L(0x3a3c40) }).add(3, Bx(.03, .05, .05), { pos: [-.07, .145, 0], col: L(0x3a3c40) }).add(3, Bx(.03, .05, .05), { pos: [.07, .145, 0], col: L(0x3a3c40) });
  for (const s of [1, -1]) V.add(3, Bx(.19, .062, .02), { pos: [0, -.01, .108 * s], col: L(0xf0ece0), em: .7 }).add(3, Bx(.062, .19, .02), { pos: [0, -.01, .108 * s], col: L(0xf0ece0), em: .7 }); V.add(3, Bx(.19, .02, .062), { pos: [0, .132, 0], col: L(0xf0ece0), em: .6 });
  V.add(4, Bx(.44, .3, .1), { col: L(0x8c918e), vary: .04 }).add(4, Bx(.46, .07, .115), { pos: [0, .1, 0], col: L(0xc8812c), em: .6 }).add(4, Bx(.18, .06, .08), { pos: [0, .18, 0], col: L(0x3a4044) }); for (const s of [1, -1]) V.add(4, Bx(.15, .1, .02), { pos: [-.1, -.05, .052 * s], col: L(0x9fe4ff), em: 1.4 }).add(4, Bx(.1, .035, .02), { pos: [.11, -.02, .052 * s], col: L(0x24282c) }).add(4, Bx(.1, .035, .02), { pos: [.11, -.08, .052 * s], col: L(0x24282c) });
  return V.build();
}

// ---- records ----
// particle: 0-2 pos, 3-5 vel, 6 life (> life0 = not started yet), 7 life0, 8 size, 9-11 rgb, 12 alpha / parameter, 13 kind, 14 seed, 15 gravity, 16 drag, 17 bounce, 18 streak seconds, 19 growth/s
const PS = 20, SPARK = 0, EMBER = 1, SPECK = 2, PUFF = 3, GLINT = 4, BALL = 5, FLAME = 6;
// debris: 0-2 pos, 3-5 vel, 6-8 euler, 9-11 spin, 12-14 scale, 15 variant, 16 life, 17-20 clamp rect, 21-23 rgb, 24 heat, 25 floor, 26 settled, 27 smoke trail seconds
const DS = 28;
// wreck: 0-2 pos, 3-5 vel, 6 yaw, 7 spin, 8 pitch (0 when settled), 9 scale, 10 variant, 11 age, 12 heat, 13-16 clamp rect, 17-19 rgb, 20 bounces, 21 fade 1..0, 22 leaving, 23 radius
const WS = 24;
// decal: 0 x, 1 z, 2 rot, 3 half x, 4 half z, 5 cell, 6 age (negative = delay), 7 life, 8-10 rgb, 11 heat, 12 gloss, 13 soft, 14 opacity, 15 grow seconds
const CS = 16;
// ring: 0-2 pos, 3 type, 4 radius, 5 age, 6 dur, 7 thickness, 8-10 rgb, 11 alpha, 12 seed, 13 start radius fraction
const RS = 14, MAX_RING = 40, ST_CAP = 14, BO_CAP = 26, JB_CAP = 40;

export function createFx(scene, rig) {
  const group = new THREE.Group(); group.name = 'fx'; scene.add(group);
  const atlas = decalAtlas(), uRes = { value: new THREE.Vector2(960, 540) }, uV = { value: CAM_V }, uTime = { value: 0 }, vp = new THREE.Vector4();
  const sprMat = () => new THREE.ShaderMaterial({ ...PREMULT, vertexShader: SPRITE_VS, fragmentShader: SPRITE_FS, uniforms: { uRes, uTime, uPlayer: uniforms.uPlayer } });
  const matS = sprMat(), matM = new THREE.ShaderMaterial({ ...PREMULT, vertexShader: MARK_VS, fragmentShader: MARK_FS, uniforms: { uV } }), matA = new THREE.ShaderMaterial({ ...PREMULT, side: THREE.DoubleSide, vertexShader: ARC_VS, fragmentShader: ARC_FS, uniforms: { uV } }), matD = decalMaterial(atlas);
  const SM = makeBatch(quadGeo(false), MAX_SMOKE, ['a', 'b', 'c'], matS, 9), FI = makeBatch(quadGeo(false), MAX_FIRE, ['a', 'b', 'c'], matS, 10), SP = makeBatch(quadGeo(false), MAX_SPARK, ['a', 'b', 'c'], matS, 12);
  const M = makeBatch(quadGeo(true), MAX_MARK, ['a', 'b', 'c', 'd'], matM, 3), D = makeBatch(quadGeo(true), MAX_DEC, ['a', 'b', 'c', 'd'], matD, 2); D.mesh.receiveShadow = true;
  SM.mesh.onBeforeRender = D.mesh.onBeforeRender = r => { r.getCurrentViewport(vp); uRes.value.set(vp.z, vp.w); };
  const deb = variantMesh(debrisGeo(), MAX_DEB, { roughness: .72, metalness: .15 }, true), wrk = variantMesh(wreckGeo(), MAX_WRECK, { roughness: .78, metalness: .15 }, true), item = variantMesh(itemGeo(), MAX_ITEM, { roughness: .6, metalness: .15 }, false);
  // motes
  const mg = quadGeo(false), NM = [820, 260, 210, 34], nm = NM.reduce((a, b) => a + b), mr = new Float32Array(nm * 4), mk = new Float32Array(nm); { const R = new RNG(77); let i = 0; NM.forEach((n, k) => { for (let q = 0; q < n; q++, i++) { mk[i] = k; for (let j = 0; j < 4; j++) mr[i * 4 + j] = R.next(); } }); }
  mg.setAttribute('r', new THREE.InstancedBufferAttribute(mr, 4)); mg.setAttribute('k', new THREE.InstancedBufferAttribute(mk, 1)); mg.instanceCount = nm;
  const uLp = Array.from({ length: N_LU }, () => new THREE.Vector4()), uLc = Array.from({ length: N_LU }, () => new THREE.Vector3()), MU = { uRes, uTime, uBI: { value: 0 }, uBA: { value: 1 }, uF: { value: new THREE.Vector3() }, uBp: { value: new THREE.Vector3() }, uBd: { value: new THREE.Vector3(0, -.3, 1) }, uBr: { value: new THREE.Vector3(1, 0, 0) }, uBu: { value: new THREE.Vector3(0, 1, 0) }, uAmb: { value: new THREE.Vector3() }, uLp: { value: uLp }, uLc: { value: uLc }, uReach: { value: new Array(9).fill(9) } };
  const matO = new THREE.ShaderMaterial({ ...PREMULT, vertexShader: MOTE_VS, fragmentShader: MOTE_FS, uniforms: MU }), motes = new THREE.Mesh(mg, matO); motes.frustumCulled = false; motes.renderOrder = 8; motes.matrixAutoUpdate = false;
  // blade ribbon
  const TR = 28, SUB = 4, RV = TR * SUB * 2, arcG = new THREE.BufferGeometry(), arcP = new Float32Array(RV * 3), arcU = new Float32Array(RV * 3), arcI = [];
  for (let i = 0; i < TR * SUB - 1; i++) arcI.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2);
  const aP = new THREE.BufferAttribute(arcP, 3), aU = new THREE.BufferAttribute(arcU, 3); aP.setUsage(THREE.DynamicDrawUsage); aU.setUsage(THREE.DynamicDrawUsage);
  arcG.setAttribute('position', aP); arcG.setAttribute('u', aU); arcG.setIndex(arcI); arcG.setDrawRange(0, 3); const arc = new THREE.Mesh(arcG, matA); arc.frustumCulled = false; arc.renderOrder = 11; arc.matrixAutoUpdate = false;
  group.add(D.mesh, M.mesh, deb.mesh, wrk.mesh, item.mesh, motes, SM.mesh, FI.mesh, arc, SP.mesh);

  // ---- state ----
  const P = new Float32Array(MAX_P * PS), B = new Float32Array(MAX_DEB * DS), W = new Float32Array(MAX_WRECK * WS), C = new Float32Array(MAX_DEC * CS), Q = new Float32Array(MAX_RING * RS);
  let nP = 0, nB = 0, nW = 0, nC = 0, nQ = 0, curP = 0, curQ = 0, clock = 0, frame = 0, level = null, nav = null, out0 = null, fx0 = 0, fz0 = 0, debDirty = true;
  const LT_ = new Float32Array(MAX_LIGHT * 7), out = [0, 0, 0], amb = [.1, .1, .12]; let nL = 0;
  const FL = Array.from({ length: 3 }, () => ({ x: 0, y: 0, z: 0, c: L_FIRE, i: 0, t: 0, d: 1 }));
  const beam = { on: false, x: 0, y: 0, z: 0, dx: 0, dy: 0, dz: 1, rx: 1, rz: 0, tan: 1, I: 0 };
  const trail = new Float32Array(TR * 8); let trN = 0, trHead = 0, trSeg = 0, combo = 1; // base, tip, time, segment
  const stars = Array.from({ length: ST_CAP }, () => ({ t: 1, d: .07, x: 0, y: 0, z: 0, s: 1, seed: 0, c: HOT })), muz = Array.from({ length: 10 }, () => ({ t: 1, d: .06, x: 0, y: 0, z: 0, dx: 0, dy: 0, dz: 1, s: 1, seed: 0, c: TRACER, me: false })), rings3 = Array.from({ length: 6 }, () => ({ t: 1, d: .2, x: 0, y: 0, z: 0, s: 1, c: STEEL, seed: 0 })), bolts = Array.from({ length: BO_CAP }, () => ({ t: 0, x0: 0, y0: 0, z0: 0, x1: 0, y1: 0, z1: 0, j: .2 }));
  let starI = 0, muzI = 0, r3I = 0, boltI = 0;
  const jobs = Array.from({ length: JB_CAP }, () => ({ on: false, t: 0, dur: 0, kind: 0, x: 0, y: 0, z: 0, r: 1, a: 0, acc: 0, k: '' })); // delayed and timed emitters
  let sources = [], fires = [], turretsDead = 0; const acc = { proj: 0, ember: 0, dash: 0, jet: 0, ship: 0, low: 0, rep: 0, beam: 0, idle: 0, arc: 0, dy: 0, sta: 0, dis: 0, ring: 0 };
  /** how many whole emissions of `rate` per second fall into this frame */
  const every = (k, rate, dt) => { acc[k] += rate * dt; const n = floor(acc[k]); acc[k] -= n; return n; };
  const vis = (x, z, m = 0) => abs(x - fx0 - z + fz0) < 18.5 + m * 1.4 && abs(x - fx0 + z - fz0) < 17 + m * 1.4; // roughly on screen

  // ---- light ----
  function flash(x, y, z, c, i, d, minor) {
    let s = FL[0]; for (const f of FL) if (f.t / f.d < s.t / s.d) s = f; if (minor && s.t > 0) return;
    s.x = x; s.y = y; s.z = z; s.c = c; s.i = i; s.t = s.d = d; rig.flash(x, y, z, c[0], i, d);
  }
  const addL = (x, y, z, r, g, b, i, R) => { if (nL >= MAX_LIGHT) return; const k = nL++ * 7; i *= .19; LT_[k] = x; LT_[k + 1] = y; LT_[k + 2] = z; LT_[k + 3] = r * i; LT_[k + 4] = g * i; LT_[k + 5] = b * i; LT_[k + 6] = 1 / (R * R); };
  /** the current rig lights, mirrored for the unlit particles; also feeds the mote shader */
  function gatherLights(dt) {
    nL = 0; for (const f of FL) { f.t = max(0, f.t - dt); if (f.t > 0) { const q = f.t / f.d; addL(f.x, f.y, f.z, f.c[1], f.c[2], f.c[3], f.i * q * q * .6, 7); } }
    const F = rig.fill; if (F) addL(F.position.x, F.position.y, F.position.z, F.color.r, F.color.g, F.color.b, F.intensity, F.distance || 8);
    if (rig.slots) for (const s of rig.slots) { const L = s.L, p = L.position; if (L.intensity > .3 && abs(p.x - fx0) + abs(p.z - fz0) < 24) addL(p.x, p.y, p.z, L.color.r, L.color.g, L.color.b, L.intensity, L.distance || 10); }
    if (rig.hemi) { const h = rig.hemi, k = h.intensity * .3, m = rig.moon ? rig.moon.intensity * .16 : 0; amb[0] = h.color.r * k + m * .5; amb[1] = h.color.g * k + m * .62; amb[2] = h.color.b * k + m * .8; }
    for (let i = 0, k = 0; i < N_LU; i++, k += 7) if (i < nL) { uLp[i].set(LT_[k], LT_[k + 1], LT_[k + 2], LT_[k + 6]); uLc[i].set(LT_[k + 3], LT_[k + 4], LT_[k + 5]); } else { uLp[i].w = 9; uLc[i].set(0, 0, 0); } MU.uAmb.value.set(amb[0], amb[1], amb[2]);
  }
  function updateBeam(sim) {
    const b = beam, p = sim && sim.player, m = out0; b.on = !!(p && m && m.lampL && !p.hidden && rig.beam && rig.beam.intensity > 2); MU.uBI.value = 0; if (!b.on) return;
    const s = sin(p.aim), c = cos(p.aim), dy = -1.9 + (m.tilt || 0) * 6, l = 1 / hypot(6, dy); b.x = (m.lampL.x + m.lampR.x) / 2 + s * .1; b.y = (m.lampL.y + m.lampR.y) / 2; b.z = (m.lampL.z + m.lampR.z) / 2 + c * .1; b.dx = s * 6 * l; b.dy = dy * l; b.dz = c * 6 * l; b.rx = c; b.rz = -s; b.tan = Math.tan(rig.beam.angle); b.I = rig.beam.intensity / 74;
    MU.uBI.value = min(b.I, 1.7) * .95; MU.uBA.value = b.tan; MU.uBp.value.set(b.x, b.y, b.z); MU.uBd.value.set(b.dx, b.dy, b.dz); MU.uBr.value.set(b.rx, 0, b.rz); MU.uBu.value.set(-s * b.dy, 6 * l, -c * b.dy);
    if (nav) for (let q = 0; q < 2; q++) { const i = (frame * 2 + q) % 9, a = p.aim + (i / 8 * 2 - 1) * .85, sa = sin(a), ca = cos(a); let d = .7; while (d < 13 && !nav.solidAt(b.x + sa * d, b.z + ca * d)) d += .4; MU.uReach.value[i] = d; } // where walls stop the beam: two rays per frame
  }
  /** light arriving at a point -> out rgb */
  function light(x, y, z, base = 1) {
    let r = amb[0] * base, g = amb[1] * base, b = amb[2] * base;
    for (let i = 0, k = 0; i < nL; i++, k += 7) { const dx = x - LT_[k], dy = y - LT_[k + 1], dz = z - LT_[k + 2], d2 = dx * dx + dy * dy + dz * dz, q = d2 * LT_[k + 6]; if (q >= 1) continue; const w = 1 - q * q, d = sqrt(d2), f = w * w / (max(d, .45) * (1 + .05 * d)); r += LT_[k + 3] * f; g += LT_[k + 4] * f; b += LT_[k + 5] * f; }
    if (beam.on) { const q = beam, dx = x - q.x, dy = y - q.y, dz = z - q.z, d = dx * q.dx + dy * q.dy + dz * q.dz; if (d > .4 && d < 14) { const l = (dx * q.rx + dz * q.rz) / (d * q.tan), h2 = max(0, dx * dx + dy * dy + dz * dz - d * d) / (d * d * q.tan * q.tan) - l * l, e = 1 - l * l * .8 - h2 * 1.5; if (e > 0) { const f = e * min(q.I, 1.8) * 1.5 / (1 + d * .16); r += f; g += f * .68; b += f * .38; } } }
    out[0] = r; out[1] = g; out[2] = b;
  }

  // ---- emit primitives ----
  function part(kind, x, y, z, vx, vy, vz, life, size, c, alpha, grav, drag, bounce, streak, grow, delay = 0) {
    let i; if (nP < MAX_P) i = nP++; else { i = curP; curP = (curP + 1) % MAX_P; } const k = i * PS;
    P[k] = x; P[k + 1] = y; P[k + 2] = z; P[k + 3] = vx; P[k + 4] = vy; P[k + 5] = vz; P[k + 7] = life; P[k + 6] = life + delay; P[k + 8] = size; P[k + 9] = c[0]; P[k + 10] = c[1]; P[k + 11] = c[2]; P[k + 12] = alpha; P[k + 13] = kind; P[k + 14] = rnd() * 97; P[k + 15] = grav; P[k + 16] = drag; P[k + 17] = bounce; P[k + 18] = streak; P[k + 19] = grow;
  }
  const room = (f = .7) => nP < MAX_P * f; // ambient emitters stop well before the pool is full
  const spark = (x, y, z, vx, vy, vz, c, life, size = .038, delay = 0) => part(SPARK, x, y, z, vx, vy, vz, life, size, c, 0, 11, 1.3, .4, .03, 0, delay);
  const ember = (x, y, z, vx, vy, vz, life, size = .045, delay = 0) => part(EMBER, x, y, z, vx, vy, vz, life, size, EMB, 0, -.7, 1.1, 0, 0, 0, delay);
  const speck = (x, y, z, vx, vy, vz, c, size, life = 1.1, delay = 0) => part(SPECK, x, y, z, vx, vy, vz, life, size, c, 1, 11, .4, .2, .014, 0, delay);
  const puff = (x, y, z, vx, vy, vz, c, size, life, dens, grow = .3, grav = -.12, delay = 0) => part(PUFF, x, y, z, vx, vy, vz, life, size, c, dens, grav, 2.6, 0, 0, grow, delay);
  const ball = (x, y, z, vx, vy, vz, size, life, delay = 0) => part(BALL, x, y, z, vx, vy, vz, life, size, SOOT, 0, -.6, 3.2, 0, 0, size * .55 / life, delay);
  const lick = (x, y, z, vx, vy, vz, size, life, delay = 0) => part(FLAME, x, y, z, vx, vy, vz, life, size, WHITE1, 1, -1.5, 1.2, 0, 0, 0, delay);
  const glint = (x, y, z, size, life, c, delay = 0, vy = .1) => part(GLINT, x, y, z, 0, vy, 0, life, size, c, 0, 0, 0, 0, 0, 0, delay);
  const WHITE1 = [1, 1, 1];
  function sparks(n, x, y, z, dx, dz, up, sp, spread, c, life = .45, delay = 0) { const a0 = atan2(dx, dz); for (let i = 0; i < n; i++) { const a = a0 + rr(-spread, spread), v = sp * rr(.3, 1.2), big = rnd(); spark(x, y, z, sin(a) * v, up * rr(-.1, 1.2), cos(a) * v, c, life * rr(.4, 1.3), big < .14 ? .085 : big < .45 ? .06 : .036, delay); } }
  function dust(n, x, y, z, R, sp, size, dens = .5, c = DUST) { for (let i = 0; i < n; i++) { const a = i / n * TAU + rr(-.4, .4), v = sp * rr(.5, 1.1), s = sin(a), k = cos(a); puff(x + s * R, y + rr(.05, .16), z + k * R, s * v, rr(.1, .5), k * v, c, size * rr(.7, 1.2), rr(.5, .95), dens); } }
  function chips(n, x, y, z, dx, dz, up, sp, spread, c, size = .06) { const a0 = atan2(dx, dz); for (let i = 0; i < n; i++) { const a = a0 + rr(-spread, spread), v = sp * rr(.3, 1.1); speck(x, y, z, sin(a) * v, up * rr(.2, 1.1), cos(a) * v, c, size * rr(.6, 1.5), rr(.7, 1.4)); } }
  function ring(type, x, y, z, R, dur, thick, c, alpha, from = .15) { let i; if (nQ < MAX_RING) i = nQ++; else { i = curQ; curQ = (curQ + 1) % MAX_RING; } const k = i * RS; Q[k] = x; Q[k + 1] = y; Q[k + 2] = z; Q[k + 3] = type; Q[k + 4] = R; Q[k + 5] = 0; Q[k + 6] = dur; Q[k + 7] = thick; Q[k + 8] = c[0]; Q[k + 9] = c[1]; Q[k + 10] = c[2]; Q[k + 11] = alpha; Q[k + 12] = rnd() * 50; Q[k + 13] = from; }
  function decal(x, z, hx, hz, rot, cell, c, life, { heat = 0, gloss = 0, soft = 0, op = .94, grow = .08, delay = 0 } = NO) {
    if (level) { const zn = level.zoneAt(x, z); if (!zn) return; const m = min(hx, hz) * .7; if (zn.x1 - zn.x0 > m * 2 && zn.z1 - zn.z0 > m * 2) { x = clamp(x, zn.x0 + m, zn.x1 - m); z = clamp(z, zn.z0 + m, zn.z1 - m); } }
    let i; if (nC < MAX_DEC) i = nC++; else { let best = 1e9; i = 0; for (let q = 0; q < nC; q++) { const l = (C[q * CS + 7] - C[q * CS + 6]) * (.4 + C[q * CS + 3]); if (l < best) { best = l; i = q; } } }
    const k = i * CS; C[k] = x; C[k + 1] = z; C[k + 2] = rot; C[k + 3] = hx; C[k + 4] = hz; C[k + 5] = cell; C[k + 6] = -delay; C[k + 7] = life; C[k + 8] = c[0]; C[k + 9] = c[1]; C[k + 10] = c[2]; C[k + 11] = heat; C[k + 12] = gloss; C[k + 13] = soft; C[k + 14] = op; C[k + 15] = grow;
  }
  const NO = {}, scorch = (x, z, r, heat, life = 75) => decal(x, z, r, r, rnd() * TAU, 4, CHAR, life, { heat, soft: 1, op: .95 });
  const star = (x, y, z, s, c = HOT, d = .08) => { const q = stars[starI]; starI = (starI + 1) % ST_CAP; q.x = x; q.y = y; q.z = z; q.s = s; q.c = c; q.d = d; q.t = 0; q.seed = rnd() * 6; };
  const deflect = (x, y, z, s, c = STEEL, d = .2) => { const q = rings3[r3I]; r3I = (r3I + 1) % rings3.length; q.x = x; q.y = y; q.z = z; q.s = s; q.c = c; q.d = d; q.t = 0; q.seed = rnd() * 90; };
  const muzzle = (x, y, z, dx, dy, dz, s, c, d = .06, me = false) => { const q = muz[muzI]; muzI = (muzI + 1) % muz.length; q.x = x; q.y = y; q.z = z; q.dx = dx; q.dy = dy; q.dz = dz; q.s = s; q.c = c; q.d = d; q.t = 0; q.seed = rnd() * 90; q.me = me; };
  const bolt = (x0, y0, z0, x1, y1, z1, t, j = .22) => { const q = bolts[boltI]; boltI = (boltI + 1) % BO_CAP; q.x0 = x0; q.y0 = y0; q.z0 = z0; q.x1 = x1; q.y1 = y1; q.z1 = z1; q.t = t; q.j = j; };
  function job(kind, dur, x, y, z, o = NO) { let q = jobs[0]; for (const j of jobs) if (!j.on) { q = j; break; } q.on = true; q.t = 0; q.kind = kind; q.dur = dur; q.x = x; q.y = y; q.z = z; q.r = o.r || 1; q.a = o.a || 0; q.k = o.k || ''; q.acc = 0; return q; }

  // ---- solid pieces ----
  function piece(v, x, y, z, vx, vy, vz, s, c, life, heat = 0, smoke = 0) {
    let j; if (nB < MAX_DEB) j = nB++; else { j = 0; let best = 1e9; for (let q = 0; q < nB; q++) { const l = B[q * DS + 16]; if (l < best) { best = l; j = q; } } }
    const k = j * DS, m = .14, zn = level && level.zoneAt(x, z), sh = rr(.8, 1.2); B[k] = x; B[k + 1] = y; B[k + 2] = z; B[k + 3] = vx; B[k + 4] = vy; B[k + 5] = vz;
    for (let q = 0; q < 3; q++) { B[k + 6 + q] = rnd() * TAU; B[k + 9 + q] = rr(-14, 14); B[k + 12 + q] = s * rr(.86, 1.14); }
    B[k + 15] = v; B[k + 16] = life; if (zn) { B[k + 17] = min(zn.x0 + m, x); B[k + 18] = max(zn.x1 - m, x); B[k + 19] = min(zn.z0 + m, z); B[k + 20] = max(zn.z1 - m, z); } else { B[k + 17] = x - .6; B[k + 18] = x + .6; B[k + 19] = z - .6; B[k + 20] = z + .6; }
    B[k + 21] = c[0] * sh; B[k + 22] = c[1] * sh; B[k + 23] = c[2] * sh; B[k + 24] = heat; B[k + 25] = 0; B[k + 26] = 0; B[k + 27] = smoke; debDirty = true;
  }
  function scrap(x, y, z, g, n, dx, dz, pow, scale) {
    for (let i = 0; i < n; i++) { const a = rnd() * TAU, v = pow * sqrt(rnd()), big = i < n * .2 ? 1.5 : i < n * .5 ? 1.1 : .8, vr = pick(g.vars), s = scale * big * (vr === 0 ? rr(.36, .5) : vr === 4 ? rr(.24, .34) : vr === 1 || vr === 7 ? rr(.26, .38) : vr === 5 ? rr(.2, .34) : rr(.34, .5));
      piece(vr, x + sin(a) * .2 * scale, max(.12, y + rr(-.4, .35) * scale), z + cos(a) * .2 * scale, sin(a) * v + dx * pow * rr(.2, .9), rr(1.8, 5.2) * (.75 + pow * .08), cos(a) * v + dz * pow * rr(.2, .9), s, pick(g.cols), rr(46, 62), i % 3 ? rr(.15, .5) : rr(.7, 1.1), i % 5 === 0 ? rr(.5, 1.1) : 0); }
  }
  function wreck(v, x, z, vx, vy, vz, yaw, s, c, heat = 1, r = .35) {
    let live = 0, old = -1, age = -1; for (let q = 0; q < nW; q++) { const k = q * WS; if (!W[k + 22]) { live++; const a = W[k + 11] + (W[k + 10] === 3 ? 200 : 0); if (a > age) { age = a; old = q; } } } if (live >= MAX_WRECK - 4 && old >= 0) W[old * WS + 22] = 1;
    let j = nW; if (nW < MAX_WRECK) nW++; else j = max(0, old); const k = j * WS, zn = level && level.zoneAt(x, z), m = r; W[k] = x; W[k + 1] = .45; W[k + 2] = z; W[k + 3] = vx; W[k + 4] = vy; W[k + 5] = vz; W[k + 6] = yaw; W[k + 7] = rr(-4, 4); W[k + 8] = rr(.7, 1.6) * (chance(.5) ? 1 : -1); W[k + 9] = s; W[k + 10] = v; W[k + 11] = 0; W[k + 12] = heat;
    if (zn) { W[k + 13] = min(zn.x0 + m, x); W[k + 14] = max(zn.x1 - m, x); W[k + 15] = min(zn.z0 + m, z); W[k + 16] = max(zn.z1 - m, z); } else { W[k + 13] = x - .5; W[k + 14] = x + .5; W[k + 15] = z - .5; W[k + 16] = z + .5; }
    const soot = (c[0] + c[1] + c[2]) * .14; W[k + 17] = c[0] * .24 + soot; W[k + 18] = c[1] * .24 + soot; W[k + 19] = c[2] * .24 + soot; W[k + 20] = 0; W[k + 21] = 1; W[k + 22] = 0; W[k + 23] = r;
  }
  function clearPad(x, z, r) { for (let q = 0; q < nW; q++) { const k = q * WS; if (sqrt((W[k] - x) ** 2 + (W[k + 2] - z) ** 2) < r) W[k + 22] = 1; } }
  function oil(x, z, n, R, s, dx = 0, dz = 0) { // hydraulic fluid: one spreading pool, thrown splashes and drops
    decal(x + dx * .2, z + dz * .2, s, s, rnd() * TAU, (rnd() * 3) | 0, OIL, 240, { gloss: 1, op: .95, grow: 1.6, delay: .1 });
    for (let i = 1; i < n; i++) { const a = rnd() * TAU, d = R * sqrt(rr(.08, 1)), px = x + sin(a) * d + dx * R * rr(.1, .7), pz = z + cos(a) * d + dz * R * rr(.1, .7), dir = i % 3 === 0, q = s * rr(.26, .5); decal(px, pz, dir ? q * 1.5 : q, dir ? q * .8 : q, dir ? atan2(-(pz - z), px - x) : rnd() * TAU, dir ? 5 : i % 3 === 1 ? 3 : (rnd() * 3) | 0, OIL, rr(70, 110), { gloss: 1, delay: .08 + d * .12, grow: .12 }); }
  }

  // ---- explosions ----
  /** k = size (1 = a machine blowing up, 2.3 = fuel drums) */
  function boom(x, y, z, k, { smoke = 1, light: li = 1, ground = true, mat = CHIP } = NO) {
    const n = round(5 + k * 4), up = ground ? 1.5 : .6; star(x, y + .15 * k, z, .95 * k, HOT, .075);
    for (let i = 0; i < n; i++) { const a = i / n * TAU + rr(-.5, .5), d = rr(.05, .34) * k, v = rr(.8, 2.1) * k, c = i < n * .35 ? .2 : 1; ball(x + sin(a) * d * c, max(.18, y + rr(-.1, .3) * k), z + cos(a) * d * c, sin(a) * v * c, rr(.5, up + .9) * k, cos(a) * v * c, rr(.5, .85) * (.35 + k * .42) * (c < 1 ? 1.25 : 1), rr(.38, .7) * (.75 + k * .16), i < 3 ? 0 : rr(0, .07)); }
    for (let i = 0; i < 3 + k * 3; i++) { const a = rnd() * TAU, d = rr(.05, .3) * k; puff(x + sin(a) * d, y + rr(.2, .7) * k, z + cos(a) * d, sin(a) * rr(.2, .8), rr(.6, 1.3), cos(a) * rr(.2, .8), i & 1 ? BLACK : SOOT, rr(.3, .52) * (.5 + k * .36), rr(1, 2) * (.8 + k * .12), .82 * smoke, .34, -.25, rr(.14, .42)); }
    sparks(12 + k * 11, x, y + .1, z, 0, 1, 4.6 + k * .8, 4 + k * 1.6, PI, HOT, .6); for (let i = 0; i < 5 + k * 4; i++) ember(x + rr(-.3, .3) * k, y + rr(0, .4) * k, z + rr(-.3, .3) * k, rr(-1.2, 1.2) * k, rr(.8, 2.6), rr(-1.2, 1.2) * k, rr(.8, 2.1), chance(.3) ? .07 : .045, .08);
    if (ground) { chips(7 + k * 6, x, .1, z, 0, 1, 5, 2.4 + k, PI, mat, .07); ring(5, x, .02, z, k * 1.6, .55, .5 * k, DUST, .9, .2); ring(2, x, .02, z, k * 1.25, .26, .14, HEAT, .9, .2); dust(6 + k * 3, x, 0, z, .3 * k, 2.4 * k, .3 + .06 * k, .5); }
    flash(x, y + .8 + k * .2, z, L_FIRE, (24 + 17 * k) * li, .3 + .07 * k);
  }
  const HEAT = [2.2, .8, .16], COLD_H = [.7, 1.1, 1.6];

  function killBurst(ev) {
    const g = MACH[ev.kind] || MACH.walker, dx = ev.dx || 0, dz = ev.dz || 0, x = ev.x, z = ev.z, y = g.h, boss = ev.kind === 'boss', big = boss || ev.kind === 'walker' || ev.kind === 'support', f = ev.face || 0;
    boom(x, y, z, boss ? 2.5 : big ? 1.05 : ev.kind === 'drone' ? .62 : .42, { ground: boss, smoke: big ? 1 : .7 }); scrap(x, y, z, g, g.n, dx, dz, g.pow, g.s); sparks(big ? 26 : 14, x, y, z, dx, dz, 4, 6.5, .9, WHITEHOT, .5);
    oil(x, z, g.oil, boss ? 2.8 : big ? 1.25 : .8, g.or * .5, dx, dz); if (big) scorch(x, z, boss ? 2.1 : .75, 0, 150); chips(big ? 9 : 5, x, y, z, dx, dz, 4, 4, 1.4, SOOT, .07);
    const col = pick(g.cols.slice(0, 2)), W1 = (v, a, sp, s, r) => wreck(v, x + sin(a) * .15, z + cos(a) * .15, sin(a) * sp + dx * 1.3, rr(1.5, 2.7), cos(a) * sp + dz * 1.3, rnd() * TAU, s, col, 1, r);
    if (ev.kind === 'walker') { W1(0, f + 2.6 + rr(-.4, .4), .5, 1, .45); W1(1, f + rr(1.2, 1.9), 1.6, 1, .4); W1(2, f - rr(.8, 1.8), 1.8, 1, .4); if (chance(.55)) W1(1, f - rr(2, 2.8), 1.5, .95, .4); }
    else if (ev.kind === 'support') { W1(5, f + rr(-.5, .5), .4, 1.15, .5); W1(1, f + 1.6, 1.5, .85, .4); W1(1, f - 1.7, 1.6, .8, .4); W1(0, f + 3, 1.3, .7, .35); }
    else if (ev.kind === 'drone') { if (chance(.7)) W1(3, rnd() * TAU, 1.4, .9, .25); }
    else if (boss) { W1(4, f + 2.9, .5, 1, .8); W1(0, f + 1.1, 2.4, 1.35, .55); W1(0, f - 1.2, 2.6, 1.2, .5); W1(1, f + 1.9, 2.2, 1.6, .6); W1(1, f - 1.9, 2.3, 1.6, .6); W1(2, f + .5, 2.9, 1.55, .55); W1(2, f - .5, 2.8, 1.4, .55); W1(5, f + 3.7, 2.4, 1.2, .5); }
  }
  function bossRupture(e, last) { const x = e.x + rr(-.7, .7), z = e.z + rr(-.7, .7), y = rr(.8, 2.4); boom(x, y, z, last ? 1.5 : rr(.55, .95), { ground: false, light: .8 }); scrap(x, y, z, MACH.boss, 4, 0, 0, 3.6, 1); sparks(16, x, y, z, rr(-1, 1), rr(-1, 1), 4, 6, 1.2, WHITEHOT, .55); }
  const metalOf = kind => { const g = MACH[kind]; return g ? pick(g.cols) : GM; };
  const plateBolt = h => { const ax = chance(.5), a = rnd(), b = clamp(a + rr(-.5, .5), 0, 1); if (ax) bolt(h.x0, .06, lerp(h.z0, h.z1, a), h.x1, .06, lerp(h.z0, h.z1, b), rr(.1, .22), .3); else bolt(lerp(h.x0, h.x1, a), .06, h.z0, lerp(h.x0, h.x1, b), .06, h.z1, rr(.1, .22), .3); };
  const zap = (x, y, z, r, n, life = .16) => { for (let i = 0; i < n; i++) { const a = rnd() * TAU, b = a + rr(1.6, 3.4), h = rr(-.35, .35); bolt(x + sin(a) * r, y + h, z + cos(a) * r, x + sin(b) * r * rr(.4, 1), y + rr(-.35, .45), z + cos(b) * r * rr(.4, 1), life * rr(.6, 1.2), .2); } };

  // ---- events ----
  const surf = { asphalt: lin(0x6c6c6e), concrete: DUST, metal: lin(0x7c8084) };
  const H = {
    step(e, sim) { const p = sim && sim.player, a = p ? p.face : 0, sd = e.left ? 1 : -1, x = e.x + cos(a) * .26 * sd + sin(a) * .14, z = e.z - sin(a) * .26 * sd + cos(a) * .14;
      if (e.surface === 'water') { ring(2, x, .02, z, .5, .5, .05, WATER_G, .55); for (let i = 0; i < 7; i++) speck(x, .05, z, rr(-1.3, 1.3), rr(1, 2.6), rr(-1.3, 1.3), WATER, .04, .5); return; }
      const c = surf[e.surface] || DUST; for (let i = 0; i < 5; i++) puff(x + rr(-.14, .14), .08, z + rr(-.14, .14), rr(-.9, .9), rr(.1, .35), rr(-.9, .9), c, rr(.2, .32), rr(.4, .75), .7); chips(2, x, .05, z, 0, 1, 1.6, .9, PI, c, .042); if (chance(e.surface === 'metal' ? .7 : .14)) sparks(5, x, .05, z, -sin(a), -cos(a), 1.6, 2.2, .8, STEEL, .3); },
    estep(e) { const b = e.kind === 'boss'; dust(b ? 9 : 3, e.x, 0, e.z, b ? .5 : .2, b ? 1.8 : .6, b ? .34 : .2, b ? .6 : .36); if (b) { ring(5, e.x, .02, e.z, 1.5, .4, .4, DUST, .6); chips(6, e.x, .06, e.z, 0, 1, 2.6, 1.8, PI, CHIP, .055); } },
    dash(e) { const dx = e.dx || 0, dz = e.dz || 0; dust(9, e.x, 0, e.z, .25, 1.6, .32, .6); for (let i = 0; i < 6; i++) puff(e.x - dx * .3, .12, e.z - dz * .3, -dx * rr(1, 3) + rr(-.5, .5), rr(.1, .5), -dz * rr(1, 3) + rr(-.5, .5), DUST, rr(.24, .4), rr(.4, .8), .6); sparks(12, e.x - dx * .3, .15, e.z - dz * .3, -dx, -dz, 1.6, 5, .6, HOT, .35); ring(5, e.x, .02, e.z, 1.2, .35, .3, DUST, .7); flash(e.x - dx * .5, .5, e.z - dz * .5, L_FIRE, 16, .22); },
    swing(e) { combo = e.combo || 1; trSeg++; },
    pulse(e) { const r = e.r || 3.7; ring(2, e.x, .05, e.z, r, .4, .2, [2.6, 1.75, .95], 1, .1); ring(2, e.x, .04, e.z, r * .97, .52, .09, [1.5, .8, .3], .8, .05); ring(5, e.x, .02, e.z, r, .5, .5, DUST, .5, .1); star(e.x, 1.3, e.z, 1, WHITEHOT, .1);
      for (let i = 0; i < 46; i++) { const a = rnd() * TAU, d = r * sqrt(rr(.03, 1)), front = cos(a - (e.face || 0)) > .45; if (i & 1 || front) glint(e.x + sin(a) * d, rr(.15, 1.5), e.z + cos(a) * d, rr(.14, front ? .34 : .24), rr(.12, .28), WARMW, d / r * .24); const v = r * 2.6; if (i < 34) part(SPARK, e.x + sin(a) * .5, rr(.7, 1.4), e.z + cos(a) * .5, sin(a) * v, rr(-.6, .6), cos(a) * v, rr(.14, .26), front ? .07 : .045, WARMW, 0, 0, 2.6, 0, .035, 0); } },
    disrupted(e) { zap(e.x, e.y || .8, e.z, .4, 4); for (let i = 0; i < 9; i++) spark(e.x, e.y || .8, e.z, rr(-3, 3), rr(.5, 3.6), rr(-3, 3), ELEC, rr(.2, .5)); star(e.x, e.y || .8, e.z, .5, ELEC, .08); if (e.kind !== 'drone' && e.kind !== 'bit') job(5, 1.1, e.x, .9, e.z); },
    repair(e) { job(1, e.station ? 1.1 : .7, e.x, 1, e.z, { k: 'repair' }); glint(e.x, 1.7, e.z, .4, .3, COOL); },
    shot(e, sim) {
      const dx = e.dx, dz = e.dz; let x = e.x, y = e.y, z = e.z;
      if (e.owner === 'player') { const m = out0 && out0.muzzle; if (m && abs(m.x - x) + abs(m.z - z) < 1.4) { x = m.x; y = m.y; z = m.z; } const k = e.last ? 1.25 : rr(.85, 1.05);
        muzzle(x, y, z, dx, 0, dz, .82 * k, TRACER, .062, true); flash(x + dx * .4, y + .1, z + dz * .4, L_MUZ, 15 * k, .085, true); for (let i = 0; i < 4; i++) { const a = atan2(dx, dz) + rr(-.5, .5), v = rr(4, 9); part(SPARK, x, y, z, sin(a) * v, rr(-.8, 1.6), cos(a) * v, rr(.05, .13), .045, HOT, 0, 5, 3, 0, .03, 0); }
        if (e.last || chance(.4)) puff(x + dx * .3, y + .05, z + dz * .3, dx * 1.4, .35, dz * 1.4, GREYSM, .17, rr(.4, .7), .4, .4); const a = sim && sim.player ? sim.player.aim : atan2(dx, dz), sx = cos(a), sz = -sin(a), q = rr(1.1, 1.9); piece(8, x - dx * .55 + sx * .08, y + .04, z - dz * .55 + sz * .08, sx * q - dx * rr(0, .6), rr(1.7, 2.7), sz * q - dz * rr(0, .6), .135, BRASS, rr(5, 8), .5); return; }
      if (e.kind === 'mortar') { muzzle(x, y, z, dx * .25, 1, dz * .25, 1, FOE, .09); for (let i = 0; i < 7; i++) puff(x, y, z, rr(-.7, .7) + dx * .3, rr(.6, 2), rr(-.7, .7) + dz * .3, i & 1 ? GREYSM : SOOT, rr(.24, .4), rr(.6, 1.1), .6, .5, -.1, rr(0, .06)); flash(x, y + .5, z, L_FOE, 20, .16); sparks(8, x, y, z, dx, dz, 5, 1.6, PI, HOT, .4); return; }
      if (e.kind === 'rocket') { muzzle(x, y, z, dx * .3, .95, dz * .3, 1.1, FOE, .1); for (let i = 0; i < 6; i++) puff(x, y, z, rr(-1, 1) - dx, rr(-.2, .9), rr(-1, 1) - dz, GREYSM, rr(.26, .44), rr(.6, 1.1), .6, .5); flash(x, y + .3, z, L_FOE, 22, .18); return; }
      const sh = e.kind === 'shell'; muzzle(x, y, z, dx, 0, dz, sh ? 1.05 : .62, FOE, sh ? .09 : .075); flash(x + dx * .4, y, z + dz * .4, L_FOE, sh ? 20 : 10, .12, !sh); sparks(sh ? 7 : 3, x, y, z, dx, dz, 1.2, 5, .4, HOT, .22); if (sh) for (let i = 0; i < 4; i++) puff(x, y, z, dx * rr(.6, 2) + rr(-.3, .3), rr(.1, .5), dz * rr(.6, 2) + rr(-.3, .3), GREYSM, rr(.2, .32), rr(.4, .8), .5, .4); },
    ricochet(e) { const dx = e.dx || 0, dz = e.dz || 0, metal = e.mat === 'metal', me = e.owner === 'player', k = me ? 1 : e.kind === 'shell' ? 1.7 : 1.2, x = e.x, y = e.y, z = e.z; star(x, y, z, .34 * k, me ? HOT : FOE, .06);
      if (metal) { sparks(8 * k, x, y, z, -dx, -dz, 3, 5, 1.15, HOT, .38); chips(2 * k, x, y, z, -dx, -dz, 3, 2.6, 1.2, FR, .05); if (k > 1.5) puff(x, y, z, -dx * .5, .3, -dz * .5, SOOT, .3, .7, .5); }
      else { sparks(3 * k, x, y, z, -dx, -dz, 2, 3.4, 1.1, HOT, .24); chips(5 * k, x, y, z, -dx, -dz, 3, 2.6, 1.2, CONC, .062); for (let i = 0; i < 2 * k; i++) puff(x, y, z, -dx * rr(.5, 1.6) + rr(-.4, .4), rr(.1, .5), -dz * rr(.5, 1.6) + rr(-.4, .4), DUST, rr(.18, .3) * k, rr(.4, .8), .6); }
      if (k > 1.5) flash(x - dx * .3, y, z - dz * .3, L_FOE, 13, .14, true); else flash(x - dx * .3, y, z - dz * .3, L_SPARK, 5, .08, true); },
    hit(e) { const dx = e.dx || 0, dz = e.dz || 0, bl = e.blade, hv = (e.heavy ? 1.7 : bl ? 1.25 : .72) * (e.kind === 'bit' ? .8 : 1), x = e.x, y = e.y, z = e.z, c = metalOf(e.kind);
      star(x, y, z, .6 * hv, WHITEHOT, bl ? .09 : .06); sparks(9 * hv, x - dx * .1, y, z - dz * .1, dx, dz, 3.4, 7 * hv, 1.05, WHITEHOT, .36); sparks(6 * hv, x, y + .2, z, dx, dz, 5.5, 3.6, 1.2, HOT, .6); sparks(6 * hv, x, y, z, -dx, -dz, 3.6, 3.6, 1.4, HOT, .5); chips(4 * hv, x, y, z, dx, dz, 3.4, 3.6, .9, c, .075);
      if (bl) { for (let i = 0; i < 2 * hv; i++) { const a = atan2(dx, dz) + rr(-.8, .8), v = rr(1.6, 3.6); piece(pick(SMALLV), x, y, z, sin(a) * v, rr(1.6, 3.6), cos(a) * v, rr(.18, .3), c, rr(14, 22), rr(.6, 1.1)); } if (chance(.7)) decal(x + dx * rr(.4, 1), z + dz * rr(.4, 1), .3 * hv, .17 * hv, atan2(-dz, dx), 5, OIL, 60, { gloss: 1, delay: .15 }); puff(x, y, z, dx * .6, .3, dz * .6, SOOT, .26 * hv, .6, .5); }
      flash(x - dx * .2, y + .1, z - dz * .2, L_SPARK, bl ? 13 * hv : 6, bl ? .14 : .08, !bl); },
    blocked(e) { const dx = e.dx || 0, dz = e.dz || 0, k = e.broken ? 1.5 : e.blade ? 1.1 : .75, x = e.x, y = e.y, z = e.z; deflect(x, y, z, 1.05 * k, STEEL, .22); star(x, y, z, .55 * k, STEEL, .07);
      for (let i = 0; i < 18 * k; i++) { const a = atan2(-dx, -dz) + rr(-1.45, 1.45), v = rr(3, 7) * k; part(SPARK, x, y, z, sin(a) * v, rr(-.3, .9), cos(a) * v, rr(.14, .34), chance(.4) ? .07 : .045, HOT, 0, 5, 3.4, .3, .038, 0); } flash(x - dx * .2, y, z - dz * .2, L_SPARK, 12 * k, .12); if (e.broken) chips(8, x, y, z, -dx, -dz, 3.4, 3, 1.5, GM, .08); },
    playerHit(e) { const dx = e.dx || 0, dz = e.dz || 0, x = e.x - dx * .3, z = e.z - dz * .3, k = (e.dmg || 1) > 1 ? 1.3 : 1; star(x, e.y, z, .7 * k, HOT, .09); sparks(15 * k, x, e.y, z, -dx, -dz, 3.4, 5, 1.3, HOT, .5); sparks(6 * k, x, e.y, z, dx, dz, 3, 5, .7, WHITEHOT, .3); chips(5 * k, x, e.y, z, -dx, -dz, 3.4, 3, 1.3, OL, .075); for (let i = 0; i < 4 * k; i++) puff(x, e.y, z, -dx * rr(.2, 1) + rr(-.4, .4), rr(.4, 1), -dz * rr(.2, 1) + rr(-.4, .4), SOOT, rr(.2, .34), rr(.5, 1), .62); flash(x - dx * .3, e.y + .2, z - dz * .3, L_FOE, 18, .18); },
    death(e) { boom(e.x, .9, e.z, 1, { ground: true, smoke: .8 }); oil(e.x, e.z, 6, .9, .5); job(2, 7, e.x, 1, e.z); for (let i = 0; i < 4; i++) job(3, .35 + i * .45, e.x + rr(-.4, .4), rr(.6, 1.4), e.z + rr(-.4, .4), { r: .45 }); },
    explode(e) { const r = e.r || 1.2, k = e.kind === 'drums' ? 2.1 : e.kind === 'turret' ? 1 : .9; boom(e.x, e.kind === 'turret' ? .9 : .3, e.z, k); scorch(e.x, e.z, r * (e.kind === 'drums' ? .8 : .72), 1);
      if (e.kind === 'drums') { for (let i = 0; i < 3; i++) job(3, .07 + i * .09, e.x + rr(-.8, .8), rr(.3, 1), e.z + rr(-.8, .8), { r: rr(.7, 1.1) }); scrap(e.x, .6, e.z, DRUMS, 11, 0, 0, 4.4, 1); job(2, 6, e.x, .1, e.z); } else if (e.kind === 'turret') { scrap(e.x, 1, e.z, MACH.turret, 12, 0, 0, 3.2, .9); wreck(2, e.x, e.z + .5, rr(-1, 1), 2.4, rr(1, 2), rnd() * TAU, .85, GM); } },
    slam(e) { const r = e.r || 2.5; ring(5, e.x, .02, e.z, r * 1.35, .55, .7, DUST, 1); ring(2, e.x, .03, e.z, r * 1.1, .28, .16, HEAT, .9); decal(e.x, e.z, r * .85, r * .85, rnd() * TAU, 7, CRACK, 130, { op: .9, grow: .01 }); scorch(e.x, e.z, r * .5, 0, 60); dust(18, e.x, 0, e.z, r * .45, 3.8, .46, .7); chips(34, e.x, .1, e.z, 0, 1, 6, 3.6, PI, CHIP, .095); sparks(16, e.x, .2, e.z, 0, 1, 3.6, 6, PI, HOT, .5); for (let i = 0; i < 7; i++) { const a = rnd() * TAU, v = rr(1.4, 3.6); piece(9, e.x + sin(a) * r * .4, .1, e.z + cos(a) * r * .4, sin(a) * v, rr(2.4, 4.6), cos(a) * v, rr(.13, .26), CONC, rr(20, 34)); } flash(e.x, .8, e.z, L_FIRE, 26, .26); },
    chargeHit(e) { ring(5, e.x, .02, e.z, 2.2, .45, .5, DUST, 1); dust(12, e.x, .5, e.z, .3, 3, .46, .7); chips(22, e.x, 1, e.z, 0, 1, 4, 3.6, PI, CONC, .09); sparks(26, e.x, 1.2, e.z, 0, 1, 4, 5.5, PI, HOT, .55); star(e.x, 1.2, e.z, 1.3, HOT, .1); for (let i = 0; i < 6; i++) piece(9, e.x, rr(.6, 1.6), e.z, rr(-3, 3), rr(1, 3.6), rr(-3, 3), rr(.14, .28), CONC, rr(20, 30)); flash(e.x, 1.4, e.z, L_FIRE, 24, .22); },
    charge(e) { dust(10, e.x, 0, e.z, .7, 2, .42, .65); },
    kill(e) { killBurst(e); },
    bossDie(e) { for (let i = 0; i < 4; i++) job(3, .06 + i * .13, e.x + rr(-1.1, 1.1), rr(.5, 2.4), e.z + rr(-1.1, 1.1), { r: rr(1.1, 1.7) }); ring(2, e.x, .04, e.z, 5, .5, .24, HEAT, 1, .1); ring(5, e.x, .02, e.z, 5.6, .8, 1, DUST, 1, .1); flash(e.x, 2.2, e.z, L_FIRE, 95, .7); job(2, 9, e.x, .3, e.z); scorch(e.x, e.z, 2.3, 1, 200); },
    release(e) { for (let i = 0; i < 6; i++) puff(e.x, e.y, e.z, rr(-1, 1), rr(0, .8), rr(-1, 1), GREYSM, rr(.2, .32), rr(.4, .8), .5); sparks(8, e.x, e.y, e.z, 0, 1, 2, 2.6, PI, HOT, .4); },
    ram(e) { star(e.x, e.y, e.z, .7, HOT, .08); sparks(14, e.x, e.y, e.z, 0, 1, 3, 5, PI, HOT, .4); flash(e.x, e.y, e.z, L_SPARK, 11, .12, true); },
    enemySwing(e) { if (!e.wind) dust(4, e.x, 0, e.z, .5, 1.4, .24, .4); },
    turretWarn(e) { glint(e.x, 1.35, e.z, .4, .22, RED); }, turretDie(e) { if (!turretsDead++) job(2, 5, e.x, .8, e.z); else job(2, 4, e.x, .8, e.z); },
    keySpawn(e) { ring(2, e.x, .04, e.z, 1.2, .5, .08, AMBER, .9); job(1, .5, e.x, .3, e.z, { k: 'amber' }); }, key(e) { star(e.x, 1, e.z, .7, AMBER, .1); job(1, .5, e.x, .3, e.z, { k: 'amber' }); ring(2, e.x, .04, e.z, 1.1, .4, .08, AMBER, .9); for (let i = 0; i < 6; i++) glint(e.x + rr(-.5, .5), rr(.6, 1.5), e.z + rr(-.5, .5), rr(.16, .32), .22, AMBER, i * .05, .5); },
    salvage(e) { const c = e.kind === 'cell' ? COOL : AMBER; glint(e.x, e.y + .1, e.z, .3, .2, c, 0, .6); for (let i = 0; i < 4; i++) part(EMBER, e.x + rr(-.12, .12), e.y, e.z + rr(-.12, .12), rr(-.7, .7), rr(.8, 2), rr(-.7, .7), rr(.2, .42), .045, c, 0, 0, 2, 0, .03, 0); },
    kit(e) { job(1, .5, e.x, .5, e.z, { k: 'repair' }); glint(e.x, e.y + .2, e.z, .46, .28, WHITEC, 0, .4); ring(2, e.x, .04, e.z, .9, .35, .07, COLD_H, .7); }, buy(e) { job(1, 1, e.x, .5, e.z, { k: 'repair' }); ring(2, e.x, .04, e.z, 1.1, .5, .08, AMBER, .9); for (let i = 0; i < 9; i++) glint(e.x + rr(-.5, .5), rr(.4, 1.8), e.z + rr(-.5, .5), rr(.16, .36), .24, i & 1 ? AMBER : COOL, i * .07, .4); },
    stationOn(e) { sparks(12, e.x, 1.7, e.z, 1, 1, 2, 2.6, 1.4, ELEC, .4); flash(e.x + .4, 1.6, e.z + .4, L_ELEC, 10, .2); }, supply(e) { dust(9, e.x, .1, e.z, .5, 1.1, .3, .5); for (let i = 0; i < 9; i++) glint(e.x + rr(-.5, .5), rr(.5, 1.3), e.z + rr(-.5, .5), rr(.18, .38), rr(.18, .32), i % 3 ? AMBER : COOL, .1 + i * .06, .3); sparks(8, e.x, 1, e.z, 0, 1, 2.4, 2.4, PI, STEEL, .4); },
    unlock(e) { sparks(16, e.x, 1.3, e.z, 1, 1, 2, 3.4, 1.2, ELEC, .5); sparks(9, e.x, 1.3, e.z, 1, 1, 1.4, 2.4, 1.2, STEEL, .5); star(e.x, 1.3, e.z, .5, ELEC); zap(e.x, 1.3, e.z, .3, 3); flash(e.x + .4, 1.4, e.z + .4, L_ELEC, 12, .22); },
    doorOpen(e) { dust(9, e.x, 0, e.z, .9, .8, .34, .55); for (let i = 0; i < 14; i++) speck(e.x + rr(-1.3, 1.3), rr(1.6, 2.4), e.z + rr(-1.3, 1.3), 0, rr(-.6, 0), 0, DUST, rr(.035, .065), 1.5, rr(0, .5)); },
    barricadeHit(e) { sparks(e.blade ? 12 : 5, e.x, e.y, e.z, 0, 1, 3, 3.6, PI, HOT, .4); chips(e.blade ? 11 : 4, e.x, e.y, e.z, 0, 1, 3.4, 2.6, PI, chance(.5) ? YL : CONC, .075); puff(e.x, e.y, e.z, rr(-.4, .4), .4, rr(-.4, .4), DUST, .3, .6, .55); if (e.blade) { star(e.x, e.y, e.z, .5, HOT, .08); piece(pick(BARV), e.x, e.y, e.z, rr(-1.6, 1.6), rr(1.6, 3), rr(-1.6, 1.6), rr(.24, .36), pick(BARC), 22); } },
    barricadeBreak(e) { const w = (e.w || 3) / 2, ax = e.axis === 'x', n = 22; for (let i = 0; i < n; i++) { const u = rr(-w, w) * .92, x = e.x + (ax ? u : 0), z = e.z + (ax ? 0 : u); piece(pick(BARV), x, rr(.2, 1), z, rr(-2.4, 2.4), rr(1.6, 4), rr(-2.4, 2.4), rr(.3, .62), pick(BARC), rr(40, 60)); if (i & 1) puff(x, rr(.1, .6), z, rr(-1, 1), rr(.2, .8), rr(-1, 1), DUST, rr(.34, .56), rr(.7, 1.3), .7); } sparks(22, e.x, .7, e.z, 0, 1, 4, 5, PI, HOT, .5); chips(18, e.x, .6, e.z, 0, 1, 4, 3.2, PI, CONC, .085); ring(5, e.x, .02, e.z, 2.4, .5, .6, DUST, .9); flash(e.x, 1, e.z, L_SPARK, 12, .16); },
    plateWarn(e) { for (let i = 0; i < 10; i++) spark(chance(.5) ? e.x0 : e.x1, .08, chance(.5) ? e.z0 : e.z1, rr(-1, 1), rr(.8, 2.6), rr(-1, 1), ELEC, rr(.15, .35)); },
    plateOn(e) { for (let i = 0; i < 4; i++) plateBolt(e); for (let i = 0; i < 18; i++) spark(rr(e.x0, e.x1), .1, rr(e.z0, e.z1), rr(-1.6, 1.6), rr(1.5, 4.4), rr(-1.6, 1.6), ELEC, rr(.2, .5)); flash((e.x0 + e.x1) / 2, .6, (e.z0 + e.z1) / 2, L_ELEC, 14, .18); },
    jetWarn(e) { for (let i = 0; i < 5; i++) puff(e.x + e.nx * .15, .55, e.z + e.nz * .15, e.nx * rr(1, 3), rr(.1, .5), e.nz * rr(1, 3), GREYSM, rr(.14, .24), rr(.4, .8), .5, .5); },
    jetOn(e) { for (let i = 0; i < 9; i++) ball(e.x + e.nx * rr(.2, e.len * .7), .55, e.z + e.nz * rr(.2, e.len * .7), e.nx * rr(1, 3) + rr(-.5, .5), rr(.2, 1), e.nz * rr(1, 3) + rr(-.5, .5), rr(.3, .55), rr(.25, .45), rr(0, .08)); flash(e.x + e.nx * e.len * .5, .9, e.z + e.nz * e.len * .5, L_FIRE, 34, .4); },
    zap(e) { zap(e.x, .9, e.z, .5, 6, .24); for (let i = 0; i < 14; i++) spark(e.x, .9, e.z, rr(-3, 3), rr(0, 4), rr(-3, 3), ELEC, rr(.2, .45)); flash(e.x, 1, e.z, L_ELEC, 15, .16); }, burn(e) { for (let i = 0; i < 7; i++) lick(e.x + rr(-.3, .3), rr(.3, 1.1), e.z + rr(-.3, .3), rr(-.4, .4), rr(.6, 1.5), rr(-.4, .4), rr(.28, .5), rr(.25, .5), i * .03); for (let i = 0; i < 6; i++) ember(e.x, .8, e.z, rr(-1, 1), rr(1, 2.4), rr(-1, 1), rr(.5, 1.2)); puff(e.x, 1.1, e.z, 0, .8, 0, SOOT, .3, .8, .6); },
    reinforce(e) { star(e.x, .8, e.z, 1.1, HOT, .1); ring(5, e.x, .02, e.z, 1.8, .5, .5, DUST, 1); ring(2, e.x, .03, e.z, 1.3, .25, .1, HEAT, .8); dust(12, e.x, 0, e.z, .4, 2.4, .42, .7); sparks(20, e.x, .3, e.z, 0, 1, 5, 3.6, PI, HOT, .55); scorch(e.x, e.z, .7, .8, 40); chips(8, e.x, .1, e.z, 0, 1, 4, 2.4, PI, CHIP, .07); flash(e.x, 1, e.z, L_FIRE, 24, .28); },
    beam(e) { star(e.x, 1.5, e.z, 1.2, WHITEHOT, .12); flash(e.x, 1.7, e.z, L_FOE, 24, .3); },
    shipInbound(e) { clearPad(e.x, e.z, 3); }, shipLand(e) { clearPad(e.x, e.z, 2.1); ring(5, e.x, .02, e.z, 4.6, .8, 1, WASH, .34, .3); dust(34, e.x, 0, e.z, 1.7, 4.6, .56, .8); chips(20, e.x, .05, e.z, 0, 1, 2.4, 5, PI, CHIP, .06); sparks(12, e.x, .1, e.z, 0, 1, 2, 4, PI, HOT, .4); }, shipLift(e) { ring(5, e.x, .02, e.z, 5, .9, 1.1, WASH, .34, .2); dust(26, e.x, 0, e.z, 1.2, 5, .52, .7); },
  };
  const WATER_G = WATER.map(v => v * .5), WARMW = [2.9, 2.1, 1.1], WHITEC = [2.2, 2.3, 2.2], SMALLV = [5, 0, 6, 1, 5], BARV = [10, 10, 6, 0, 9, 4], BARC = [YL, CONC, RU, GM], DRUMS = { cols: [RD, YL, FR, RU], vars: [0, 5, 0, 5, 6] };

  // ---- instance writers ----
  function spr(b, x, y, z, w, bx, by, bz, sh, r, g, bl, a) { if (b.n >= b.cap) return; const A = b.data, k = b.n++ * 12; A[k] = x; A[k + 1] = y; A[k + 2] = z; A[k + 3] = w; A[k + 4] = bx; A[k + 5] = by; A[k + 6] = bz; A[k + 7] = sh; A[k + 8] = r; A[k + 9] = g; A[k + 10] = bl; A[k + 11] = a; }
  function mark(type, x, y, z, rot, hx, hz, p, r, g, b, al, ex = 0, seed = 0) { if (M.n >= M.cap) return; const A = M.data, k = M.n++ * 16; A[k] = x; A[k + 1] = y; A[k + 2] = z; A[k + 3] = rot; A[k + 4] = hx; A[k + 5] = hz; A[k + 6] = type; A[k + 7] = p; A[k + 8] = r; A[k + 9] = g; A[k + 10] = b; A[k + 11] = al; A[k + 12] = ex; A[k + 13] = seed; A[k + 14] = A[k + 15] = 0; }
  const shadow = (x, z, r, a = .5) => mark(3, x, .015, z, 0, r, r, 0, 0, 0, 0, a), glow = (x, z, r, c, k) => mark(4, x, .02, z, 0, r, r, 0, c[0] * k, c[1] * k, c[2] * k, 1);
  const fr = v => v - floor(v);

  // ---- fires, electrics, hazards ----
  const LICKC = [1, 1, 1];
  function drawFires(dt, t) {
    for (const f of fires) { if (!vis(f.x, f.z, f.y)) continue; const lv = f.l.level == null ? 1 : f.l.level; if (lv < .05) continue; const g = clamp(.55 + lv * .5, 0, 1.25);
      for (let i = 0; i < f.n; i++) { const q = f.t[i], w = sin(t * q.sp + q.ph) * .5 + sin(t * q.sp * 1.73 + q.ph * 2.1) * .3 + sin(t * q.sp * 3.1 + q.ph) * .2, h = q.h * g * (1 + .26 * w), lx = .09 * sin(t * 2.1 + q.ph) + .05, lz = .06 * cos(t * 1.7 + q.ph * 1.3); spr(FI, f.x + q.x + lx * .5, f.y + h * .5 - .04, f.z + q.z + lz * .5, q.w * (1 - .1 * w), lx, h, lz, 6 + q.s, LICKC[0], LICKC[1], LICKC[2], clamp(q.a * (.8 + .2 * w) * min(1, lv + .25), 0, 1)); }
      if (dt <= 0) continue; f.e += dt * 7 * f.k * g; while (f.e > 1) { f.e--; if (!room()) continue; const q = f.t[(rnd() * f.n) | 0]; ember(f.x + q.x + rr(-.06, .06), f.y + q.h * rr(.3, .8), f.z + q.z + rr(-.06, .06), rr(-.35, .45), rr(.7, 1.8), rr(-.35, .35), rr(.8, 2.4), chance(.22) ? .065 : .04); }
      f.d += dt * 3.2 * f.k; while (f.d > 1) { f.d--; if (!room()) continue; const q = f.t[(rnd() * f.n) | 0]; lick(f.x + q.x, f.y + q.h * rr(.55, .8), f.z + q.z, rr(.02, .2), rr(.7, 1.3), rr(-.08, .08), rr(.13, .22), rr(.22, .4)); if (chance(.75)) puff(f.x + q.x + .05, f.y + q.h * rr(.95, 1.3), f.z + q.z, rr(.1, .3), rr(.75, 1.2), rr(-.1, .1), BLACK, rr(.16, .26), rr(1.3, 2.3), .5, .3, -.3); } }
  }
  function electrics(dt) {
    for (const s of sources) { s.t -= dt; if (s.t > 0) continue; if (!vis(s.x, s.z, s.y)) { s.t = 1; continue; }
      if (s.n <= 0) { s.n = 1 + (rnd() * 4 | 0); if (s.big) flash(s.x + s.nx * .4, s.y + .1, s.z + s.nz * .4, L_ELEC, rr(5, 11), .12, true); }
      const k = s.big ? 1 : .6; for (let i = 0; i < 13 * k; i++) { const a = atan2(s.nx, s.nz) + rr(-1.1, 1.1), v = rr(.5, 2.6); spark(s.x, s.y, s.z, sin(a) * v, rr(-.4, 2.8), cos(a) * v, i % 4 ? HOT : ELEC, rr(.4, 1), chance(.3) ? .07 : .045); } star(s.x, s.y, s.z, .42 * k, ELEC, .06); if (chance(.7)) bolt(s.x, s.y, s.z, s.x + s.nx * .2 + rr(-.25, .25), s.y + rr(-.3, .2), s.z + s.nz * .2 + rr(-.25, .25), .09, .12);
      if (--s.n > 0) s.t = rr(.04, .2); else { s.t = rr(.8, 5) * s.every; if (chance(.4)) puff(s.x, s.y, s.z, s.nx * .2, .5, s.nz * .2, GREYSM, .14, .9, .4, .3, -.2); } }
  }
  function hazards(dt, t) {
    const L = level && level.hazards; if (!L) return; const nj = dt > 0 ? every('jet', 26, dt) : 0;
    for (let i = 0; i < L.length; i++) { const h = L[i]; if (h.dead || !vis(h.x, h.z, 2)) continue; const nx = h.nx, nz = h.nz;
      if (h.kind === 'jet') {
        if (h.phase === 'warn') { const sp = fr(t * 3.7 + sin(t * 9) * .3); for (let q = 0; q < nj; q++) { if (q & 1 || sp > .5) { const v = rr(2.4, 5.4); puff(h.x + nx * .15, .55, h.z + nz * .15, nx * v + rr(-.3, .3), rr(0, .4), nz * v + rr(-.3, .3), STEAM, rr(.14, .22), rr(.35, .7), .8, .9, -.1); } else if (sp < .4) spark(h.x + nx * .2, .55, h.z + nz * .2, nx * rr(1, 4), rr(0, 1.4), nz * rr(1, 4), HOT, rr(.15, .35)); }
          if (sp < .34) { const l = .45 + sp * 2.4; spr(FI, h.x + nx * l * .5, .55, h.z + nz * l * .5, .36, nx * l, .02, nz * l, 8 + fr(i * .37), 1, 1, 1, .8); } }
        else if (h.phase === 'on') { const l = h.len * (1.02 + .05 * sin(t * 31)); for (let q = 0; q < 3; q++) { const k = q === 0 ? 1 : q === 1 ? .82 : .6, w = [.95, .62, .4][q], y = .55 + (q === 1 ? .06 : 0); spr(FI, h.x + nx * l * k * .5, y, h.z + nz * l * k * .5, w, nx * l * k, .12 * k, nz * l * k, 8 + fr(i * .31 + q * .23), 1, 1, 1, q ? 1 : .86); }
          for (let q = 0; q < nj; q++) { const u = rr(.35, 1), x = h.x + nx * h.len * u, z = h.z + nz * h.len * u; if (q % 3 === 0) lick(x, .55, z, nx * 2.4 + rr(-.3, .3), rr(.6, 1.5), nz * 2.4 + rr(-.3, .3), rr(.26, .44), rr(.16, .32)); else if (q % 3 === 1) ember(x, .6, z, nx * rr(1, 3) + rr(-.6, .6), rr(.5, 2), nz * rr(1, 3) + rr(-.6, .6), rr(.4, 1.1)); if (q === 0 && chance(.5)) puff(x, .85, z, nx * .7, .9, nz * .7, SOOT, .26, 1, .5, .4, -.3); }
          h.t && (acc.ring += dt); if (acc.ring > .24) { acc.ring = 0; flash(h.x + nx * h.len * .5, .95, h.z + nz * h.len * .5, L_FIRE, 26, .42); } }
        else if (dt > 0 && chance(dt * 2)) { ember(h.x + nx * .1, .55, h.z + nz * .1, nx * .3, .3, nz * .3, .5, .036); } }
      else if (h.kind === 'plate' && dt > 0) { if (h.phase === 'on') { if (chance(dt * 16)) plateBolt(h); if (chance(dt * 22)) spark(rr(h.x0, h.x1), .08, rr(h.z0, h.z1), rr(-1.4, 1.4), rr(1, 3.6), rr(-1.4, 1.4), ELEC, rr(.2, .5)); if (chance(dt * 5)) flash((h.x0 + h.x1) / 2, .5, (h.z0 + h.z1) / 2, L_ELEC, 7, .1, true); } else if (h.phase === 'warn' && chance(dt * 26)) spark(chance(.5) ? h.x0 : h.x1, .08, rr(h.z0, h.z1), rr(-.9, .9), rr(.8, 2.4), rr(-.9, .9), ELEC, rr(.22, .4)); }
      else if (h.kind === 'turret' && h.phase === 'warn') { const q = fr(h.t * 5); if (q < .6) spr(SP, h.x + sin(h.aim) * .7, 1.05, h.z + cos(h.aim) * .7, .22 + .16 * q, 0, 0, 0, 3, FOE[0], FOE[1] * 1.4, FOE[2], 0); } }
  }

  // ---- projectiles ----
  const offs = Array.from({ length: 8 }, () => ({ sx: 1e9, sz: 0, x: 0, y: 0, z: 0 })), ended = new Int32Array(8); let offI = 0, endI = 0, burnX = 1e9, burnZ = 0;
  function projectiles(dt, t, sim) {
    const J = sim && sim.projectiles; if (!J) return; const ns = dt > 0 ? every('proj', 46, dt) : 0;
    for (let i = 0; i < J.length; i++) { const p = J[i], v = hypot(p.vx, p.vy, p.vz) || 1, ux = p.vx / v, uy = p.vy / v, uz = p.vz / v; let x = p.x, y = p.y, z = p.z;
      if (p.owner === 'player') {
        const gone = hypot(x - p.sx, z - p.sz), k = 1 - smooth(0, 3.4, gone), dip = p.ttl - p.t; if (k > 0) for (const o of offs) if (abs(o.sx - p.sx) + abs(o.sz - p.sz) < .02) { x += o.x * k; y += o.y * k; z += o.z * k; break; }
        if (dip < .17) y = lerp(.06, y, clamp(dip / .17, 0, 1)); const l = min(.95, .18 + gone * .6), dy = dip < .17 ? -.35 : 0; spr(SP, x - ux * l * .5, y - dy * l * .5, z - uz * l * .5, .105, ux * l, dy * l, uz * l, 1, TRACER[0], TRACER[1], TRACER[2], .15); spr(SP, x - ux * .1, y - dy * .1, z - uz * .1, .06, ux * .3, dy * .3, uz * .3, 5, 3, 2.8, 2.1, .4);
        if (dip < .022 && dt > 0) { let seen = false; for (let q = 0; q < 8; q++) if (ended[q] === p.id) seen = true; if (!seen) { ended[endI] = p.id; endI = (endI + 1) & 7; if (level && level.zoneAt(x, z)) { sparks(4, x, .08, z, ux, uz, 2.4, 2.6, .8, HOT, .3); chips(4, x, .06, z, ux, uz, 3, 1.4, 1, CHIP, .05); puff(x, .1, z, ux * .3, .5, uz * .3, DUST, .22, .6, .6); decal(x, z, .11, .1, rnd() * TAU, 6, MARKC, 40, { grow: .01 }); } } } continue; }
      if (p.kind === 'mortar') { const u = clamp(p.t / p.ttl, 0, 1); spr(SP, x, y, z, .34, 0, 0, 0, 9, FOE[0], FOE[1], FOE[2], 1); shadow(x, z, .16 + .14 * u, .35 + .4 * u); if (vis(x, z)) for (let q = 0; q < ns; q++) { if (q & 1) continue; puff(x - ux * .1, y - uy * .1, z - uz * .1, rr(-.12, .12), rr(-.1, .2), rr(-.12, .12), GREYSM, rr(.11, .17), rr(.35, .7), .42, .25); if (chance(.5)) spark(x, y, z, -ux * .8 + rr(-.4, .4), rr(-.3, .3), -uz * .8 + rr(-.4, .4), FOE, rr(.15, .3)); } continue; }
      if (p.kind === 'rocket') { const L = .62; spr(SP, x, y, z, .24, ux * L, uy * L, uz * L, 12.3, FOE[0], FOE[1], FOE[2], 1); const e = .42 + .1 * sin(t * 47 + i); spr(FI, x - ux * (.26 + e * .5), y - uy * (.26 + e * .5), z - uz * (.26 + e * .5), .24, -ux * e, -uy * e, -uz * e, 6 + fr(i * .37), 1, 1, 1, .95); shadow(x, z, .2, .4); for (let q = 0; q < ns; q++) puff(x - ux * (.4 + q * .06), y - uy * .4, z - uz * (.4 + q * .06), rr(-.15, .15) - ux * .4, rr(-.1, .2) - uy * .4, rr(-.15, .15) - uz * .4, GREYSM, rr(.15, .24), rr(.45, .9), .62, .3); continue; }
      const sh = p.kind === 'shell', L = sh ? .82 : .54, w = sh ? .27 : .2; spr(SP, x - ux * L * .32, y, z - uz * L * .32, w, ux * L, 0, uz * L, 12 + fr(i * .13), FOE[0], FOE[1], FOE[2], 1);
      shadow(x - ux * .1, z - uz * .1, sh ? .24 : .17, .5); glow(x, z, sh ? .7 : .48, FOE, sh ? .2 : .13); if (sh && vis(x, z)) for (let q = 0; q < ns; q++) { if (q % 3 === 0) puff(x - ux * .5, y, z - uz * .5, rr(-.1, .1), rr(0, .2), rr(-.1, .1), GREYSM, rr(.09, .15), rr(.2, .4), .4, .3); else if (q % 3 === 1) spark(x - ux * .3, y, z - uz * .3, -ux * rr(.5, 2) + rr(-.4, .4), rr(-.3, .8), -uz * rr(.5, 2) + rr(-.4, .4), FOE, rr(.12, .26)); } }
  }

  // ---- telegraphs and everything the machines show ----
  function telegraphs(sim) {
    const T = sim && sim.telegraphs; if (!T) return; for (let i = 0; i < T.length && i < 18; i++) { const e = T[i], p = clamp(e.p, 0, 1), hot = p > .84 ? 1.55 : 1, r = lerp(.95, 1.25, p) * hot, g = lerp(.44, .13, p) * hot, b = lerp(.09, .03, p) * hot;
      if (e.kind === 'line') { const dx = e.x2 - e.x, dz = e.z2 - e.z, L = hypot(dx, dz); if (L > .3) mark(1, (e.x + e.x2) / 2, .03, (e.z + e.z2) / 2, atan2(dx, dz), (e.w || .5) / 2, L / 2, p, r, g, b, .88, 0, e.id || 0); } else mark(0, e.x, .03, e.z, 0, e.r, e.r, p, r, g, b, .88, 0, e.id || 0); }
  }
  function machineFx(dt, t, sim) {
    const E = sim && sim.enemies; if (!E) return; const nd = dt > 0 ? every('dis', 22, dt) : 0, na = dt > 0 ? every('dy', 4.6, dt) : 0, nb = dt > 0 ? every('beam', 60, dt) : 0;
    for (let i = 0; i < E.length; i++) { const e = E[i]; if (e.dead || !vis(e.x, e.z, 1)) continue; const s = sin(e.face), c = cos(e.face), st = e.state, p = e.p || 0, k = e.kind, bit = k === 'bit';
      if (k === 'walker') { if (st === 'windup') { const R = 2.55, hot = p > .8 ? 1.5 : 1; mark(6, e.x, .03, e.z, e.face, R, R, p, lerp(.95, 1.25, p) * hot, lerp(.42, .13, p) * hot, .05 * hot, .85, 1.05, e.id); } else if (st === 'aimWind') { const q = p > .74 ? 1 : fr(p * 7), a = e.aim, x = e.x + sin(a) * .8 - cos(a) * .3, z = e.z + cos(a) * .8 + sin(a) * .3; spr(SP, x, .98, z, .14 + .3 * p * q, 0, 0, 0, 3, FOE[0], FOE[1] * 1.5, FOE[2], 0); } }
      else if (k === 'drone' || bit) { const y = bit ? .4 : .85;
        if (st === 'recoil') { for (let q = 0; q < nd; q++) { if (q === 0) { zap(e.x, y, e.z, bit ? .24 : .36, 1, .1); } if (chance(.35)) spark(e.x, y, e.z, rr(-2, 2), rr(0, 2.4), rr(-2, 2), ELEC, rr(.15, .35)); } }
        else if (st === 'dart' && p < .42) { const q = p / .42; mark(1, e.x + s * 1.5, .03, e.z + c * 1.5, e.face, .26, 1.2, q, 1.15, .32, .06, .8, 0, e.id); spr(SP, e.x + s * .3, y, e.z + c * .3, .16 + .2 * q, 0, 0, 0, 3, FOE[0], FOE[1], FOE[2], 0); }
        else if (st === 'dart') { for (let q = 0; q < nd; q++) spark(e.x - s * .3, y, e.z - c * .3, -s * 2 + rr(-.7, .7), rr(-.4, .8), -c * 2 + rr(-.7, .7), HOT, .22); spr(FI, e.x - s * .55, y, e.z - c * .55, .24, -s * .6, 0, -c * .6, 6 + fr(e.id * .37), 1, 1, 1, .8); }
        else if (st === 'shootWind') { const q = p * p; spr(SP, e.x + s * .4, y, e.z + c * .4, .12 + .34 * q, 0, 0, 0, 3, FOE[0], FOE[1] * 1.6, FOE[2], 0); } }
      else if (k === 'support') { if (st === 'mortarWind' && dt > 0 && chance(dt * 26)) spark(e.x, 1.3, e.z, rr(-.8, .8), rr(1, 2.6), rr(-.8, .8), HOT, .3); }
      if (k !== 'boss' && e.maxHp > 1 && e.hp <= e.maxHp * .4 && dt > 0 && !bit) { if (chance(dt * 4) && room()) puff(e.x - s * .2, k === 'drone' ? .95 : 1.1, e.z - c * .2, rr(-.1, .2), rr(.5, .9), rr(-.1, .1), BLACK, rr(.13, .2), rr(.7, 1.2), .55, .3, -.2); if (chance(dt * 1.6)) sparks(4, e.x, k === 'drone' ? .8 : .95, e.z, rr(-1, 1), rr(-1, 1), 2, 2, 1.5, HOT, .35); }
      if (k === 'boss') bossFx(e, dt, t, na, nb); }
  }
  function bossFx(e, dt, t, na, nb) {
    const s = sin(e.face), c = cos(e.face), st = e.state, p = e.p || 0;
    if (st === 'beam' || st === 'beamWind') { const a = e.beamA, S = sin(a), K = cos(a), x0 = e.x + S * 1.42, z0 = e.z + K * 1.42;
      if (st === 'beamWind') { const q = p * p, w = .2 + .42 * q; spr(SP, x0, 1.5, z0, w * (1 + .12 * sin(t * 50)), 0, 0, 0, 9, FOE[0], FOE[1] * 1.5, FOE[2], 1); for (let i = 0; i < nb; i++) if (i & 1) { const b = rnd() * TAU, d = rr(.5, .9), h = rr(-.5, .5); part(SPARK, x0 + sin(b) * d, 1.5 + h, z0 + cos(b) * d, -sin(b) * d * 4, -h * 4, -cos(b) * d * 4, .22, .045, HOT, 0, 0, 0, 0, .04, 0); } return; }
      const D = max(1.6, e.beamLen || 8), x1 = e.x + S * D, z1 = e.z + K * D, y1 = .42, fl = 1 + .12 * sin(t * 71) + .08 * sin(t * 113), on = min(1, p * 14, (1 - p) * 12), dx = x1 - x0, dy = y1 - 1.5, dz = z1 - z0, mx = (x0 + x1) / 2, my = (1.5 + y1) / 2, mz = (z0 + z1) / 2;
      spr(FI, mx, my, mz, .52 * fl * on, dx, dy, dz, 10.31, 1, 1, 1, 1); spr(FI, mx, my, mz, .11 * fl * on, dx, dy, dz, 5, 3, 2.6, 1.7, .9); spr(FI, x0, 1.5, z0, .8 * fl * on, 0, 0, 0, 14 + fr(t * 3.1), 3, 1.3, .3, .1); spr(FI, x1, y1, z1, .95 * fl * on, 0, 0, 0, 14 + fr(t * 4.7), 3, 1.1, .25, .1); mark(4, mx, .02, mz, a, .62, D / 2, 0, 1.0, .24, .05, .55 * on); glow(x1, z1, 1.3, FOE, .5);
      for (let i = 0; i < nb; i++) { const b = a + PI + rr(-1.3, 1.3), v = rr(2, 6); spark(x1 - S * .1, y1, z1 - K * .1, sin(b) * v, rr(.6, 5), cos(b) * v, i & 1 ? WHITEHOT : HOT, rr(.2, .55), chance(.3) ? .065 : .04); if (i % 3 === 0) { const u = rnd(); ember(lerp(x0, x1, u), lerp(1.5, y1, u), lerp(z0, z1, u), rr(-.8, .8), rr(.2, 1.4), rr(-.8, .8), rr(.3, .8)); } }
      if (dt > 0) { acc.beamT = (acc.beamT || 0) + dt; const sx = x1 - S * .25, sz = z1 - K * .25, jx = sx - burnX, jz = sz - burnZ, jl = hypot(jx, jz); if (jl > .42) { const near = jl < 1.6; decal(near ? sx - jx * .5 : sx, near ? sz - jz * .5 : sz, near ? jl * .5 + .34 : .4, .3, near ? atan2(-jz, jx) : a, 4, CHAR, 45, { heat: 1, soft: 1, grow: .02 }); burnX = sx; burnZ = sz; } if (acc.beamT > .1) { acc.beamT = 0; puff(x1, .5, z1, -S * .5, 1, -K * .5, SOOT, .3, .9, .6, .4, -.3); flash(x1 - S * .5, .9, z1 - K * .5, L_FOE, 22, .2); } } return; }
    if (st === 'dying') { for (let i = 0; i < na; i++) bossRupture(e, p > .8); if (dt > 0 && chance(dt * 16)) { zap(e.x, rr(.8, 2), e.z, .9, 1, .12); lick(e.x + rr(-.6, .6), rr(.8, 1.9), e.z + rr(-.6, .6), 0, .8, 0, rr(.4, .6), .4); } return; }
    if (st === 'charge') { for (let i = 0; i < nb; i++) if (i % 3 === 0) puff(e.x - s * .9 + c * rr(-.7, .7), .15, e.z - c * .9 - s * rr(-.7, .7), -s * rr(.5, 2), rr(.3, .9), -c * rr(.5, 2), DUST, rr(.3, .5), rr(.5, 1), .7); else if (i % 3 === 1) spark(e.x + c * rr(-.6, .6), .06, e.z - s * rr(-.6, .6), -s * rr(2, 5), rr(.5, 2.4), -c * rr(2, 5), HOT, rr(.2, .5)); }
    else if (st === 'chargeWind') { for (let i = 0; i < nb; i++) if (i % 4 === 0) puff(e.x - s * 1.1, rr(.8, 1.7), e.z - c * 1.1, -s * rr(1, 3), rr(.4, 1.2), -c * rr(1, 3), GREYSM, rr(.18, .28), rr(.4, .7), .55, .6); }
    else if (st === 'stunned' && dt > 0) { if (chance(dt * 9)) zap(e.x, rr(.9, 1.9), e.z, .75, 1, .12); if (chance(dt * 14)) spark(e.x + rr(-.6, .6), rr(.8, 1.8), e.z + rr(-.6, .6), rr(-2, 2), rr(.5, 2.6), rr(-2, 2), HOT, .5); if (chance(dt * 8)) puff(e.x - s * .7 + rr(-.4, .4), 1.7, e.z - c * .7 + rr(-.4, .4), 0, .9, 0, GREYSM, .24, .9, .6, .5, -.2); }
    else if (st === 'rocketWind') { for (let q = 0; q < 2; q++) { const sd = q ? .62 : -.62; spr(SP, e.x + c * sd - s * .3, 2.35, e.z - s * sd - c * .3, .2 + .4 * p, 0, 0, 0, 3, FOE[0], FOE[1] * 1.6, FOE[2], 0); } }
    if (dt > 0 && e.maxHp > 1 && e.hp < e.maxHp * .5 && room()) { if (chance(dt * 6)) puff(e.x - s * .7 + rr(-.3, .3), 1.9, e.z - c * .7 + rr(-.3, .3), rr(0, .25), rr(.7, 1.2), 0, BLACK, rr(.2, .32), rr(1, 1.7), .6, .35, -.25); if (chance(dt * 2)) sparks(7, e.x + rr(-.7, .7), rr(.9, 1.9), e.z + rr(-.7, .7), rr(-1, 1), rr(-1, 1), 3, 3, 1.3, HOT, .5); if (chance(dt * 5)) lick(e.x - s * .6, 1.7, e.z - c * .6, .1, .8, 0, rr(.3, .5), .4); }
  }

  // ---- the pilot's machine, station, dropship, ambient sparks ----
  function playerFx(dt, t, sim) {
    const p = sim && sim.player, m = out0; if (!p || p.hidden || dt <= 0) return; const s = sin(p.face), c = cos(p.face), v = m && m.vent && abs(m.vent.x - p.x) < 3 ? m.vent : null, vx = v ? v.x : p.x - s * .35, vy = v ? v.y : 1.3, vz = v ? v.z : p.z - c * .35;
    if (p.state === 'dash') { const dx = p.dx || 0, dz = p.dz || 0, k = 1 - (p.p || 0), e = (.75 + .2 * sin(t * 61)) * (.35 + .65 * k); for (const sd of [-.17, .17]) { const x = p.x - dx * .3 + dz * sd, z = p.z - dz * .3 - dx * sd; spr(FI, x - dx * e * .5, .3, z - dz * e * .5, .3, -dx * e, -.06, -dz * e, 6 + (sd > 0 ? .3 : .7), 1, 1, 1, .95); }
      if (k > .3) spr(FI, vx - dx * e * .4, vy, vz - dz * e * .4, .26, -dx * e * .9, 0, -dz * e * .9, 6.5, 1, 1, 1, .9); const n = every('dash', 90 * k, dt); for (let i = 0; i < n; i++) { if (i & 1) puff(p.x - dx * .3 + rr(-.2, .2), .1, p.z - dz * .3 + rr(-.2, .2), -dx * rr(.4, 2.2) + rr(-.5, .5), rr(.15, .6), -dz * rr(.4, 2.2) + rr(-.5, .5), DUST, rr(.22, .38), rr(.45, .9), .6); else spark(p.x - dx * .35, .2, p.z - dz * .35, -dx * rr(1, 5) + rr(-.8, .8), rr(0, 1.8), -dz * rr(1, 5) + rr(-.8, .8), HOT, rr(.15, .4)); } }
    if (p.state === 'repair' || (p.state === 'use' && p.act && p.act.kind === 'station')) { const n = every('rep', 110, dt), a = p.face + sin(t * 5) * 1.5, x = p.x + sin(a) * .42, z = p.z + cos(a) * .42, y = .95 + .4 * sin(t * 3.1); for (let i = 0; i < n; i++) spark(x, y, z, sin(a) * rr(0, 1.6) + rr(-.9, .9), rr(-.2, 2.2), cos(a) * rr(0, 1.6) + rr(-.9, .9), i % 4 ? HOT : ELEC, rr(.3, .7), chance(.35) ? .07 : .045); if (n) spr(SP, x, y, z, .22 + .24 * rnd(), 0, 0, 0, 3, 2.4, 2.6, 2.9, 0); if (n && chance(.16)) flash(x + sin(a) * .2, y + .1, z + cos(a) * .2, L_ELEC, 6, .07, true); }
    if (p.hp > 0 && p.maxHp && p.hp <= p.maxHp * .28) { const n = every('low', 11, dt); for (let i = 0; i < n; i++) puff(vx + rr(-.06, .06), vy, vz + rr(-.06, .06), rr(-.05, .3), rr(1, 1.7), rr(-.1, .1), chance(.3) ? SOOT : LOWSM, rr(.17, .27), rr(.9, 1.6), .9, .35, -2.6); if (chance(dt * 2.4)) { sparks(6, vx, vy, vz, -s, -c, 2.2, 1.8, 1.2, HOT, .5); if (chance(.5)) zap(p.x, 1, p.z, .32, 1, .09); } if (chance(dt * 5)) lick(vx, vy - .05, vz, rr(-.1, .1), .8, 0, rr(.15, .26), .3); }
    else if (chance(dt * 3) && room(.5)) puff(vx, vy, vz, -s * .3, .5, -c * .3, GREYSM, .1, .7, .26, .3, -.1);
  }
  function worldFx(dt, t, sim) {
    if (dt <= 0) return; const L = level; if (!L) return;
    for (const q of L.props || NOL) if (q.kind === 'station' && q.active > .02 && q.use && vis(q.x, q.z, 1)) { const n = every('sta', 34 * q.active, dt), k = floor(t * 2.3) % 4, x = q.use[0] + (k & 1 ? .45 : -.45), z = q.use[1] + (k & 2 ? .35 : -.35), y = .7 + .3 * k; for (let i = 0; i < n; i++) spark(x, y, z, rr(-1.3, 1.3), rr(-.2, 2.4), rr(-1.3, 1.3), i % 4 ? HOT : ELEC, rr(.3, .7)); if (n) { spr(SP, x, y, z, .16 + rnd() * .2, 0, 0, 0, 3, 2.4, 2.6, 2.9, 0); if (chance(.2)) flash(x, y + .2, z, L_ELEC, 7, .07, true); } }
    for (const d of L.doors || NOL) if (d.opening && d.open < 1 && vis(d.x, d.z, 1) && chance(dt * 26)) { const ax = d.axis === 'x', u = rr(-1.4, 1.4); if (chance(.5)) puff(d.x + (ax ? u : 0), .1, d.z + (ax ? 0 : u), rr(-.5, .5), rr(.1, .4), rr(-.5, .5), DUST, rr(.18, .3), rr(.5, .9), .5); else speck(d.x + (ax ? u : 0), 2.3, d.z + (ax ? 0 : u), rr(-.2, .2), 0, rr(-.2, .2), DUST, rr(.03, .055), 1.2); if (chance(.2)) spark(d.x + (ax ? u : 0), .06, d.z + (ax ? 0 : u), rr(-1.4, 1.4), rr(.6, 2), rr(-1.4, 1.4), HOT, .3); }
    const S = sim && sim.ship; if (S && S.y < 15.9 && vis(S.x, S.z, S.y + 3)) { const fly = S.phase !== 'landed', cs = cos(S.yaw || 0), sn = sin(S.yaw || 0);
      const k = clamp(S.phase === 'inbound' ? S.t / 5.5 : S.t / 3.6, 0, 1), til = S.phase === 'inbound' ? -1.1 * (1 - smooth(.38, .76, k)) + .3 * smooth(.6, .78, k) * (1 - smooth(.84, .98, k)) : S.phase === 'liftoff' ? -1.05 * smooth(.18, .62, k) : 0, th = S.phase === 'inbound' ? .85 + .3 * smooth(.45, .7, k) : S.phase === 'liftoff' ? smooth(0, .12, k) * 1.2 : .7 * Math.exp(-S.t * 2.2), ct = cos(til), st = -sin(til);
      if (th > .06) for (let i = 0; i < 4; i++) { const lx = i & 1 ? 1.47 : -1.47, lz = (i & 2 ? .72 : -1.3) + st * .5, h = th * (1.35 + .16 * sin(t * 53 + i * 2)), y0 = S.y + 1.72 - ct * .5, ex = S.x + lx * cs + lz * sn, ez = S.z - lx * sn + lz * cs, ax = st * h * sn, az = st * h * cs, ay = -ct * h; spr(FI, ex + ax * .5, y0 + ay * .5, ez + az * .5, .5, ax, ay, az, 6 + fr(i * .23), 1, 1, 1, .96); spr(FI, ex + ax * .28, y0 + ay * .28, ez + az * .28, .26, ax * .56, ay * .56, az * .56, 6 + fr(i * .23 + .5), 1.15, 1.3, 1.5, 1); }
      if (fly && S.y < 8) { const k = 1 - S.y / 8, n = every('ship', 80 * k, dt); acc.idle += dt; if (acc.idle > .3) { acc.idle = 0; ring(5, S.x, .02, S.z, 4.4, .7, 1, WASH, .2 * k, .35); flash(S.x, max(.8, S.y * .5), S.z, L_FIRE, 34 * k, .42); } for (let i = 0; i < n; i++) { const a = rnd() * TAU, sa = sin(a), ca = cos(a), d = rr(.5, 2.2), v = rr(3.4, 7.5) * k; if (i % 3) puff(S.x + sa * d, rr(.06, .2), S.z + ca * d, sa * v, rr(.1, .8), ca * v, WASH, rr(.3, .56), rr(.5, 1.1), .5, .5); else if (i & 1) speck(S.x + sa * d, .1, S.z + ca * d, sa * v * 1.2, rr(.5, 2.4), ca * v * 1.2, CHIP, rr(.03, .06), 1); else ember(S.x + sa * d, rr(.1, .5), S.z + ca * d, sa * v * 1.2, rr(.4, 2), ca * v * 1.2, rr(.5, 1.2)); } }
      else if (!fly && chance(dt * 5)) puff(S.x + rr(-1.6, 1.6), .2, S.z + rr(-1, 1), rr(-.3, .3), .4, rr(-.3, .3), GREYSM, .3, 1, .4, .4); }
  }
  const NOL = [];
  function runJobs(dt, t) {
    for (const j of jobs) { if (!j.on) continue; j.t += dt; const u = j.t / j.dur;
      if (j.kind === 1) { j.acc += dt * 30 * (1 - u * .6); while (j.acc > 1) { j.acc--; if (j.k === 'amber') glint(j.x + rr(-.45, .45), rr(.2, 1.4), j.z + rr(-.45, .45), rr(.12, .26), rr(.15, .3), AMBER, 0, .8); else { const a = rnd() * TAU; if (chance(.22)) glint(j.x + sin(a) * .4, rr(.4, 1.6), j.z + cos(a) * .4, rr(.14, .28), .25, COOL, 0, .5); else spark(j.x + sin(a) * .36, rr(.5, 1.4), j.z + cos(a) * .36, sin(a) * rr(.3, 2), rr(0, 2.4), cos(a) * rr(.3, 2), chance(.2) ? ELEC : HOT, rr(.25, .6)); } } }
      else if (j.kind === 2) { j.acc += dt * 6 * (1 - u); while (j.acc > 1) { j.acc--; if (!room()) continue; puff(j.x + rr(-.25, .25), j.y + .2, j.z + rr(-.25, .25), rr(-.05, .25), rr(.7, 1.1), rr(-.1, .1), BLACK, rr(.18, .3), rr(1, 1.8), .55, .32, -.3); if (u < .7) lick(j.x + rr(-.25, .25), j.y + .1, j.z + rr(-.2, .2), 0, rr(.4, .8), 0, rr(.2, .42) * (1 - u * .6), rr(.3, .5)); } }
      else if (j.kind === 5) { if (chance(dt * 16)) zap(j.x, j.y, j.z, .5, 1, .1); }
      if (u >= 1) { j.on = false; if (j.kind === 3) boom(j.x, j.y, j.z, j.r, { ground: j.y < .5, light: .9 }); } }
  }

  // ---- pickups ----
  const _e = new THREE.Euler(), _q = new THREE.Quaternion(), _p = new THREE.Vector3(), _s = new THREE.Vector3(), _m = new THREE.Matrix4();
  const put = (V, i, x, y, z, rx, ry, rz, sx, sy, sz) => { _e.set(rx, ry, rz, 'YXZ'); _q.setFromEuler(_e); _p.set(x, y, z); _s.set(sx, sy, sz); _m.compose(_p, _q, _s); _m.toArray(V.M, i * 16); };
  function items(dt, t, sim) {
    let n = 0; const pl = sim && sim.player, K = sim && sim.pickups; if (K) for (let i = 0; i < K.length && n < MAX_ITEM; i++) { const p = K[i]; if (!vis(p.x, p.z, 1)) continue; const id = p.id || i, ph = id * 1.7, v = p.kind === 'cell' ? 2 : p.kind === 'kit' ? 3 : id % 3 === 0 ? 1 : 0, land = p.pulled ? 0 : smooth(.2, .7, p.t), bob = sin(t * 2.6 + ph) * .04 * land, y = p.y + (v === 3 ? .26 : v === 2 ? .2 : .12) * land + bob, s = v === 3 ? 1.12 : v === 2 ? 1.05 : 1.12, C0 = v === 2 ? COOL : AMBER;
      const ry = v === 3 ? PI / 4 + sin(t * 1.3 + ph) * .75 : t * (v === 0 ? 2.2 : 1.4) + ph, rx = v === 1 ? .45 : v === 2 ? .38 : v === 3 ? -.2 : -.15; put(item, n, p.x, y, p.z, rx, ry, 0, s, s, s); item.C[n * 3] = item.C[n * 3 + 1] = item.C[n * 3 + 2] = 1; item.V[n * 2] = v; item.V[n * 2 + 1] = v === 2 ? .2 + .25 * sin(t * 4 + ph) : .1; n++;
      shadow(p.x, p.z, v === 3 ? .3 : .22, .45); glow(p.x, p.z, v === 3 ? .55 : .42, v === 3 ? COOL : C0, (v === 0 || v === 1 ? .06 : .1) * land);
      if (p.pulled && pl) { let dx = p.x - pl.x, dy = y - .9, dz = p.z - pl.z; const l = min(.7, .12 + (p.sp || 4) * .06) / (hypot(dx, dy, dz) || 1); dx *= l; dy *= l; dz *= l; spr(SP, p.x + dx * .55, y + dy * .55, p.z + dz * .55, .085, -dx, -dy, -dz, 1, C0[0] * .8, C0[1] * .8, C0[2] * .8, 0); }
      const g = fr(t * .5 + ph * .37); if (g < .1 && land > .9) { const h = sin(g * 31.4); spr(SP, p.x + .05, y + .14, p.z + .05, .24 * h + .06, 0, 0, 0, 3, C0[0] * h, C0[1] * h, C0[2] * h, 0); } }
    item.commit(n); const k = level && level.key; if (k && !k.taken && vis(k.x, k.z) && dt > 0 && chance(dt * 5)) part(EMBER, k.x + rr(-.45, .45), .1, k.z + rr(-.45, .45), 0, rr(.5, .9), 0, rr(.8, 1.5), .036, AMBER, 0, 0, 0, 0, 0, 0);
  }

  // ---- simulation of the particle and debris records ----
  function stepParticles(dt, t) {
    for (let i = 0; i < nP; i++) {
      const k = i * PS; P[k + 6] -= dt; const life = P[k + 6], l0 = P[k + 7]; if (life > l0) continue; const kind = P[k + 13], sd = P[k + 14]; let dead = life <= 0;
      if (!dead && dt > 0) {
        const dr = max(0, 1 - P[k + 16] * dt), gr = P[k + 15]; P[k + 4] -= gr * dt; P[k + 3] *= dr; P[k + 4] *= dr; P[k + 5] *= dr;
        if (kind === EMBER) { if (gr < 0) { P[k + 3] += (sin(t * 2.3 + sd + P[k + 1] * 2.1) * 2.6 + .35) * dt; P[k + 5] += cos(t * 1.9 + sd * 1.7 + P[k + 1] * 2.7) * 2.6 * dt; } } else if (kind === PUFF) P[k + 3] += (sin(sd + t) * .25 + .2) * dt; if (P[k + 19]) P[k + 8] += P[k + 19] * dt;
        const ox = P[k], oz = P[k + 2]; P[k] += P[k + 3] * dt; P[k + 1] += P[k + 4] * dt; P[k + 2] += P[k + 5] * dt;
        if (gr > 0) { if (((i + frame) & 3) === 0 && P[k + 1] < 2.6 && nav && nav.solidAt(P[k], P[k + 2])) { P[k] = ox - P[k + 3] * dt; P[k + 2] = oz - P[k + 5] * dt; P[k + 3] *= -.3; P[k + 5] *= -.3; }
          const fl = .028; if (P[k + 1] < fl && P[k + 4] < 0) { P[k + 1] = fl;
            if (kind === SPARK) { P[k + 4] *= -P[k + 17]; P[k + 3] *= .62; P[k + 5] *= .62; P[k + 6] *= .72; } else if (P[k + 4] < -1.2) { P[k + 4] *= -.3; P[k + 3] *= .5; P[k + 5] *= .5; } else { P[k + 3] = P[k + 4] = P[k + 5] = P[k + 15] = 0; P[k + 6] = max(life, 1.4 + (sd % 2)); P[k + 7] = P[k + 6]; } } }
        else if (kind === PUFF && P[k + 1] < P[k + 8] * .3) P[k + 1] = P[k + 8] * .3;
      }
      if (dead) { nP--; if (i < nP) P.copyWithin(k, nP * PS, nP * PS + PS); i--; continue; }
      const u = min(1, life / l0), x = P[k], y = P[k + 1], z = P[k + 2], w = P[k + 8], r = P[k + 9], g = P[k + 10], b = P[k + 11], st = P[k + 18], vx = P[k + 3], vy = P[k + 4], vz = P[k + 5];
      if (kind <= EMBER) { const cold = b > r, h = kind === EMBER ? (.6 + .4 * sin(t * 17 + sd * 5)) * min(1, u * 2.4) : .25 + .75 * u, cg = cold ? 1 : .35 + .65 * u, cb = cold ? 1 : u * u; if (st > 0 && vx * vx + vy * vy + vz * vz > 1.2) { const q = max(st, .1 / hypot(vx, vy, vz)); spr(SP, x - vx * q * .5, y - vy * q * .5, z - vz * q * .5, w * (.45 + .55 * u), vx * q, vy * q, vz * q, 1, r * h, g * h * cg, b * h * cb, 0); } else spr(SP, x, y, z, w, 0, 0, 0, 0, r * h * .85, g * h * cg * .85, b * h * cb * .85, 0); }
      else if (kind === PUFF) { light(x, y + .15, z, .9); const f = P[k + 12] * smooth(0, .14, 1 - u) * min(1, u * 1.5), m = max(out[0], out[1], out[2]), q = m > 1.15 ? (1.15 + (m - 1.15) * .22) / m : 1; spr(SM, x, y, z, w, 0, 0, 0, 2 + sd / 97 * .99, r * out[0] * q, g * out[1] * q, b * out[2] * q, f); }
      else if (kind === GLINT) { const h = sin(u * PI); spr(SP, x, y, z, w * (.5 + .5 * h), 0, 0, 0, 3, r * h, g * h, b * h, 0); }
      else if (kind === BALL) { light(x, y, z, .9); const q = min(1, 1.1 / max(out[0], .01)); spr(FI, x, y, z, w * (.72 + .28 * smooth(0, .12, 1 - u)), 0, 0, 0, 7 + sd / 97 * .99, r * out[0] * q, g * out[1] * q, b * out[2] * q, 1 - u); }
      else if (kind === FLAME) { const h = w * (.6 + .6 * u), q = clamp(1 / max(.3, hypot(vx, vy, vz)), 0, 3) * h; spr(FI, x, y, z, w * .55 * (.4 + .6 * u), vx * q, vy * q, vz * q, 6 + sd / 97 * .99, 1, 1, 1, min(1, u * 1.6)); }
      else { light(x, y, z, 1); let s = w; if (P[k + 15] === 0) s *= min(1, u * 3); const m = max(out[0], out[1]), q = m > 1.6 ? 1.6 / m : 1, cr = r * out[0] * q, cg = g * out[1] * q, cb = b * out[2] * q; if (st > 0 && vx * vx + vy * vy + vz * vz > 5) spr(SP, x, y, z, s, vx * st, vy * st, vz * st, 5, cr, cg, cb, 1); else spr(SP, x, y, z, s, 0, 0, 0, 0, cr, cg, cb, 1); }
    }
  }
  function stepDebris(dt) {
    if (dt <= 0 && !debDirty) return; const props = level && level.props; let active = debDirty; debDirty = false;
    for (let i = 0; i < nB; i++) { const k = i * DS; B[k + 16] -= dt; if (B[k + 16] <= 0) { nB--; if (i < nB) { B.copyWithin(k, nB * DS, nB * DS + DS); B[k + 25] = -1; } i--; active = true; continue; }
      const life = B[k + 16], hot = B[k + 24], v = B[k + 15], still = B[k + 26] && hot < .015 && life > 1.1; if (still && B[k + 25] === 0) continue; active = true;
      const th = HALF_T[v] * B[k + 13]; B[k + 24] = hot * exp(-dt * .42);
      if (!B[k + 26]) {
        B[k + 4] -= 12.5 * dt; const y0 = B[k + 1]; let x = B[k] + B[k + 3] * dt, y = y0 + B[k + 4] * dt, z = B[k + 2] + B[k + 5] * dt, fl = 0;
        if (x < B[k + 17]) { x = B[k + 17]; B[k + 3] *= -.4; } else if (x > B[k + 18]) { x = B[k + 18]; B[k + 3] *= -.4; } if (z < B[k + 19]) { z = B[k + 19]; B[k + 5] *= -.4; } else if (z > B[k + 20]) { z = B[k + 20]; B[k + 5] *= -.4; }
        if (props) for (let q = 0; q < props.length; q++) { const p = props[q], b = p.bb; if (!b || p.gone || x < b.x0 - .1 || x > b.x1 + .1 || z < b.z0 - .1 || z > b.z1 + .1 || y > p.h + .5) continue; const a = x - b.x0 + .1, c = b.x1 + .1 - x, d = z - b.z0 + .1, e = b.z1 + .1 - z, m = min(a, c, d, e); if (m === a) { x = b.x0 - .1; B[k + 3] = -abs(B[k + 3]) * .4; } else if (m === c) { x = b.x1 + .1; B[k + 3] = abs(B[k + 3]) * .4; } else if (m === d) { z = b.z0 - .1; B[k + 5] = -abs(B[k + 5]) * .4; } else { z = b.z1 + .1; B[k + 5] = abs(B[k + 5]) * .4; } }
        for (let q = 0; q < 3; q++) B[k + 6 + q] += B[k + 9 + q] * dt; if (B[k + 27] > 0) { B[k + 27] -= dt; if (chance(dt * 22) && room()) { puff(x, y, z, 0, .3, 0, BLACK, rr(.12, .2), rr(.4, .8), .55, .3); if (chance(.6)) lick(x, y, z, 0, .5, 0, rr(.14, .24), .2); } }
        if (y < fl + th) { y = fl + th; if (B[k + 4] < -1.5) { const hard = B[k + 4] < -3.4; B[k + 4] *= v === 1 || v === 5 || v === 8 ? -.44 : -.27; B[k + 3] *= .62; B[k + 5] *= .62; for (let q = 9; q < 12; q++) B[k + q] *= .5; if (hard && v !== 9 && v !== 8 && chance(.45)) sparks(3, x, .05, z, B[k + 3], B[k + 5], 1.6, 1.8, 1.4, HOT, .3); }
          else { B[k + 4] = 0; const f = max(0, 1 - 9 * dt); B[k + 3] *= f; B[k + 5] *= f; B[k + 10] *= f; const w = 1 - exp(-14 * dt); let far = 0; for (let q = 6; q < 9; q += 2) { const d = round(B[k + q] / PI) * PI - B[k + q]; B[k + q] += d * w; B[k + q + 3] = 0; far += abs(d); } if (far < .03 && abs(B[k + 3]) + abs(B[k + 5]) < .05) B[k + 26] = 1; } }
        B[k] = x; B[k + 1] = y; B[k + 2] = z; }
      const sh = smooth(0, 1.1, B[k + 16]); put(deb, i, B[k], B[k + 1] - th * (1 - sh), B[k + 2], B[k + 6], B[k + 7], B[k + 8], B[k + 12] * sh, B[k + 13] * sh, B[k + 14] * sh);
      deb.C[i * 3] = B[k + 21]; deb.C[i * 3 + 1] = B[k + 22]; deb.C[i * 3 + 2] = B[k + 23]; deb.V[i * 2] = v; deb.V[i * 2 + 1] = hot; if (B[k + 26]) B[k + 25] = 0;
    } if (active) deb.commit(nB);
  }
  function debrisShadows() { for (let i = 0; i < nB && M.n < M.cap - 30; i++) { const k = i * DS, v = B[k + 15]; if (v === 8 || B[k + 14] < .2 || !vis(B[k], B[k + 2])) continue; if (v === 5) continue; const y = B[k + 1], r = B[k + 12] * .58 + .03; if (y < 1.6) mark(3, B[k], .012, B[k + 2], 0, r, r, 0, 0, 0, 0, .42 * (1 - y / 1.6) * min(1, B[k + 16])); } }
  function stepWrecks(dt) {
    for (let i = 0; i < nW; i++) { const k = i * WS, v = W[k + 10]; W[k + 11] += dt; if (W[k + 22]) { W[k + 21] -= dt * .8; if (W[k + 21] <= 0) { nW--; if (i < nW) W.copyWithin(k, nW * WS, nW * WS + WS); i--; continue; } }
      if (W[k + 20] < 3 && dt > 0) { W[k + 4] -= 12.5 * dt; W[k] = clamp(W[k] + W[k + 3] * dt, W[k + 13], W[k + 14]); W[k + 2] = clamp(W[k + 2] + W[k + 5] * dt, W[k + 15], W[k + 16]); W[k + 1] += W[k + 4] * dt; W[k + 6] += W[k + 7] * dt; if (W[k + 20]) W[k + 8] *= exp(-11 * dt); else W[k + 8] *= 1 + dt * .4;
        if (nav && W[k + 1] < .5) { const s = nav.solidAt(W[k], W[k + 2]); if (s) { W[k] -= W[k + 3] * dt * 1.5; W[k + 2] -= W[k + 5] * dt * 1.5; W[k + 3] *= -.3; W[k + 5] *= -.3; } }
        if (W[k + 1] < 0) { const hit = -W[k + 4]; W[k + 1] = 0; W[k + 3] *= .4; W[k + 5] *= .4; W[k + 7] *= .3; if (hit > 1.6) { W[k + 4] = hit * .2; W[k + 20] = max(1, W[k + 20]); const R = W[k + 23]; sparks(5 + R * 9, W[k], .08, W[k + 2], W[k + 3], W[k + 5], 2.4, 2.6, PI, HOT, .4); dust(3 + R * 5, W[k], 0, W[k + 2], R * .7, 1.2, .26 + R * .14, .55); } else { W[k + 4] = 0; W[k + 20] = abs(W[k + 8]) < .02 ? 3 : 2; W[k + 3] *= .7; W[k + 5] *= .7; if (W[k + 20] === 3) W[k + 8] = 0; } } }
      const age = W[k + 11], big = W[k + 23]; W[k + 12] *= exp(-dt * .19); if (dt > 0 && age < 11 && vis(W[k], W[k + 2], 1) && room(.6)) { if (chance(dt * 6 * big * (1.6 - age / 9))) puff(W[k] + rr(-.4, .4) * big, .3, W[k + 2] + rr(-.4, .4) * big, rr(-.05, .2), rr(.5, .9), rr(-.1, .1), chance(.7) ? BLACK : GREYSM, rr(.14, .24), rr(.9, 1.7), .5, .3, -.25); if (age < 5 && (v === 0 || v === 4 || v === 5) && chance(dt * 13 * big * (1.3 - age / 5))) lick(W[k] + rr(-.45, .45) * big, .28, W[k + 2] + rr(-.4, .4) * big, 0, rr(.4, .8), 0, rr(.18, .4), rr(.25, .5)); if (chance(dt * 1.2 * (1 - age / 11))) sparks(4, W[k], .25, W[k + 2], rr(-1, 1), rr(-1, 1), 2, 1.4, 1.4, HOT, .4); }
      const f = W[k + 21], s = W[k + 9], y = W[k + 1] + abs(sin(W[k + 8])) * .22; put(wrk, i, W[k], y - (1 - f) * .3, W[k + 2], W[k + 8] * .8, W[k + 6], W[k + 8] * .5, s, s * (.4 + .6 * f), s); wrk.C[i * 3] = W[k + 17]; wrk.C[i * 3 + 1] = W[k + 18]; wrk.C[i * 3 + 2] = W[k + 19]; wrk.V[i * 2] = v; wrk.V[i * 2 + 1] = W[k + 12] < .012 ? 0 : min(1, W[k + 12] * (.93 + .07 * sin(age * 9 + i)));
      const R = v === 4 ? 1.25 : v === 3 ? .4 : .72; if (M.n < M.cap - 40 && vis(W[k], W[k + 2])) mark(3, W[k], .01, W[k + 2], W[k + 6], R * s, R * s * .75, 0, 0, 0, 0, .55 * f);
    } wrk.commit(nW);
  }
  function stepDecals(dt) {
    const A = D.data; D.n = 0; for (let i = 0; i < nC; i++) { const k = i * CS; C[k + 6] += dt; const age = C[k + 6], L = C[k + 7]; if (age > L) { nC--; if (i < nC) C.copyWithin(k, nC * CS, nC * CS + CS); i--; continue; } if (age < 0 || !vis(C[k], C[k + 1], 1)) continue;
      const q = C[k + 15], g = q > .5 ? .3 + .7 * (1 - exp(-age / q * 2.2)) : .35 + .65 * (1 - exp(-age / max(q, .005) * 1.4)), n = D.n++ * 16; A[n] = C[k]; A[n + 1] = .004 + (i % 8) * .0007; A[n + 2] = C[k + 1]; A[n + 3] = C[k + 2]; A[n + 4] = C[k + 3] * g; A[n + 5] = C[k + 4] * g; A[n + 6] = C[k + 5]; A[n + 7] = smooth(L - 5, L, age); A[n + 8] = C[k + 8]; A[n + 9] = C[k + 9]; A[n + 10] = C[k + 10]; A[n + 11] = C[k + 11]; A[n + 12] = C[k + 12]; A[n + 13] = C[k + 13]; A[n + 14] = C[k + 14]; if (C[k + 11] > 0) C[k + 11] *= exp(-dt * .8); }
    D.commit();
  }
  function stepRings(dt) {
    for (let i = 0; i < nQ; i++) { const k = i * RS; Q[k + 5] += dt; const p = Q[k + 5] / Q[k + 6]; if (p >= 1) { nQ--; if (i < nQ) Q.copyWithin(k, nQ * RS, nQ * RS + RS); i--; continue; }
      const R = Q[k + 4] * lerp(Q[k + 13], 1, 1 - (1 - p) * (1 - p)), type = Q[k + 3]; let r = Q[k + 8], g = Q[k + 9], b = Q[k + 10]; if (type === 5) { light(Q[k], .35, Q[k + 2], 1); const m = max(out[0], out[1], out[2]), q = m > 1 ? (1 + (m - 1) * .25) / m : 1; r *= out[0] * q; g *= out[1] * q; b *= out[2] * q; } else g *= 1 - p * .4;
      mark(type, Q[k], Q[k + 1], Q[k + 2], 0, R, R, p, r, g, b, Q[k + 11], min(Q[k + 7], R * .45), Q[k + 12]); }
  }
  function drawTransients(dt) {
    for (const q of stars) { if (q.t >= q.d) continue; const u = q.t / q.d, c = q.c; spr(FI, q.x + CAM_V.x * .4, q.y + CAM_V.y * .4, q.z + CAM_V.z * .4, q.s * 1.75 * (.62 + .5 * u), 0, 0, 0, 14 + fr(q.seed), c[0], c[1], c[2], u); q.t += dt; }
    for (const q of rings3) { if (q.t >= q.d) continue; const u = q.t / q.d, c = q.c; spr(FI, q.x + CAM_V.x * .3, q.y + CAM_V.y * .3, q.z + CAM_V.z * .3, q.s * (.45 + .75 * sqrt(u)), 0, 0, 0, 13 + fr(q.seed), c[0], c[1], c[2], u); q.t += dt; }
    for (const q of muz) { if (q.t >= q.d) continue; const u = q.t / q.d, L = q.s * (.75 + .45 * u), c = q.c; let x = q.x, y = q.y, z = q.z; if (q.me && out0 && out0.muzzle && abs(out0.muzzle.x - x) < 1) { x = out0.muzzle.x; y = out0.muzzle.y; z = out0.muzzle.z; } spr(FI, x + q.dx * L * .46, y + q.dy * L * .46, z + q.dz * L * .46, L * .46, q.dx * L, q.dy * L, q.dz * L, 11 + fr(q.seed), c[0], c[1], c[2], u); spr(FI, x + CAM_V.x * .3, y + CAM_V.y * .3, z + CAM_V.z * .3, L * .8, 0, 0, 0, 14 + fr(q.seed * 1.7), c[0], c[1], c[2], u); q.t += dt; }
    const slot = (clock * 30) | 0; for (let i = 0; i < BO_CAP; i++) { const q = bolts[i]; if (q.t <= 0) continue; q.t -= dt; const dx = q.x1 - q.x0, dy = q.y1 - q.y0, dz = q.z1 - q.z0, L = hypot(dx, dy, dz), n = clamp(Math.ceil(L / .2), 3, 11), sd = slot + i * 7.3, h = (a, b) => fr(sin(sd * 12.9898 + a * 78.233 + b * 37.7) * 43758.5453) * 2 - 1; let px = q.x0, py = q.y0, pz = q.z0;
      for (let s = 1; s <= n; s++) { const u = s / n, w = s === n ? 0 : q.j * min(1, L), nx = q.x0 + dx * u + h(s, 1) * w * .6, ny = q.y0 + dy * u + abs(h(s, 2)) * w, nz = q.z0 + dz * u + h(s, 3) * w * .6, mx = (px + nx) / 2, my = (py + ny) / 2, mz = (pz + nz) / 2; spr(SP, mx, my, mz, .085, nx - px, ny - py, nz - pz, 5, .07, .2, .62, .12); spr(SP, mx, my, mz, .03, nx - px, ny - py, nz - pz, 5, 1, 1.75, 2.8, .5); if (h(s, 4) > .6) { const bx = h(s, 5) * .24, by = h(s, 6) * .15 + .05, bz = h(s, 7) * .24; spr(SP, nx + bx / 2, ny + by / 2, nz + bz / 2, .032, bx, by, bz, 5, .8, 1.3, 2.2, .2); } px = nx; py = ny; pz = nz; } }
  }
  function drawArc(dt, sim) {
    const pl = sim && sim.player, m = out0, on = pl && !pl.hidden && pl.state === 'attack' && pl.p >= .2 && pl.p <= .6 && m && m.bladeTip; if (pl && pl.state === 'attack' && pl.combo) combo = pl.combo;
    if (on && dt > 0) { const b = m.bladeBase, q = m.bladeTip, l = ((trHead + TR - 1) % TR) * 8; if (!trN || trail[l + 7] !== trSeg || abs(trail[l + 3] - q.x) + abs(trail[l + 4] - q.y) + abs(trail[l + 5] - q.z) > .02) { const k = trHead * 8; trail[k] = b.x; trail[k + 1] = b.y; trail[k + 2] = b.z; trail[k + 3] = q.x; trail[k + 4] = q.y; trail[k + 5] = q.z; trail[k + 6] = clock; trail[k + 7] = trSeg; trHead = (trHead + 1) % TR; if (trN < TR) trN++;
      acc.dash += dt * (combo === 3 ? 210 : 100); while (acc.dash >= 1) { acc.dash--; const u = rr(.7, 1), a = pl.face; part(SPARK, lerp(b.x, q.x, u), lerp(b.y, q.y, u), lerp(b.z, q.z, u), sin(a) * 1.5 + rr(-1.4, 1.4), rr(-.2, 2), cos(a) * 1.5 + rr(-1.4, 1.4), rr(.16, .45), chance(.3) ? .06 : .038, HOT, 0, 6, 2, .3, .03, 0); } } }
    const big = combo === 3, life = big ? .21 : .15, ex = big ? .16 : .07; while (trN && clock - trail[((trHead - trN + TR) % TR) * 8 + 6] > life) trN--; if (trN < 2) { arcP.fill(0, 0, 9); arcG.setDrawRange(0, 3); aP.needsUpdate = true; return; }
    let v = 0; const at = i => ((trHead - trN + i + TR) % TR) * 8;
    for (let i = 0; i < trN - 1; i++) { const a = at(max(0, i - 1)), b = at(i), c = at(i + 1), d = at(min(trN - 1, i + 2)), brk = trail[b + 7] !== trail[c + 7], a1 = trail[a + 7] !== trail[b + 7] ? b : a, d1 = trail[d + 7] !== trail[c + 7] ? c : d, end = i === trN - 2 ? SUB : SUB - 1;
      for (let s = 0; s <= end; s++) { const u = s / SUB, u2 = u * u, u3 = u2 * u, w0 = -.5 * u3 + u2 - .5 * u, w1 = 1.5 * u3 - 2.5 * u2 + 1, w2 = -1.5 * u3 + 2 * u2 + .5 * u, w3 = .5 * u3 - .5 * u2, tm = brk ? trail[b + 6] - 9 : lerp(trail[b + 6], trail[c + 6], u), age = clamp((clock - tm) / life, 0, 1), inn = .12 + .6 * age;
        for (let e = 0; e < 2; e++) { const f = e ? 1 + ex : inn, o = v * 3; for (let q = 0; q < 3; q++) { const B0 = trail[a1 + q] * w0 + trail[b + q] * w1 + trail[c + q] * w2 + trail[d1 + q] * w3, T0 = trail[a1 + 3 + q] * w0 + trail[b + 3 + q] * w1 + trail[c + 3 + q] * w2 + trail[d1 + 3 + q] * w3; arcP[o + q] = B0 + (T0 - B0) * f; } arcU[o] = e; arcU[o + 1] = age; arcU[o + 2] = big ? 1 : 0; v++; } } }
    arcG.setDrawRange(0, max(3, (v / 2 - 1) * 6)); aP.needsUpdate = aU.needsUpdate = true;
  }

  // ---- api ----
  function clear() {
    nP = nB = nW = nC = nQ = nL = 0; curP = curQ = 0; trN = trHead = 0; turretsDead = 0; for (const k in acc) acc[k] = 0; for (const f of FL) f.t = 0; for (const q of stars) q.t = q.d; for (const q of muz) q.t = q.d; for (const q of rings3) q.t = q.d; for (const q of bolts) q.t = 0; for (const j of jobs) j.on = false; for (const o of offs) o.sx = 1e9;
    for (const b of [SM, FI, SP, M, D]) { b.n = 0; b.commit(); b.n = 0; } deb.commit(0); wrk.commit(0); item.commit(0); debDirty = true; arcP.fill(0, 0, 9); arcG.setDrawRange(0, 3); aP.needsUpdate = true;
  }
  /** flames of one burning lamp: a few tongues spread over the prop that carries it */
  function makeFire(l, L, R) {
    const p = l.prop != null && L.props ? L.props.find(q => q.id === l.prop) : null, barrel = !p || p.kind === 'firebarrel', y = p ? p.h - (barrel ? .02 : .08) : l.y - .75, wide = barrel ? 0 : min(.62, p.w * .24), deep = barrel ? 0 : min(.36, p.d * .2), c = p ? cos(p.rot || 0) : 1, s = p ? sin(p.rot || 0) : 0, t = [], big = barrel ? 1 : 1.22;
    const add = (u, v, w, h, a) => t.push({ x: u * c + v * s, z: -u * s + v * c, w: w * big, h: h * big, a, ph: R.range(0, 40), sp: R.range(5.5, 9), s: R.range(0, .99) }), n = barrel ? 1 : 3;
    for (let i = 0; i < n; i++) { const u = n === 1 ? 0 : (i / (n - 1) * 2 - 1) * wide, v = n === 1 ? 0 : R.range(-deep, deep), k = i === (n >> 1) ? 1 : .74; add(u, v, .5 * k, .86 * k, .82); add(u - .1, v + .05, .3 * k, .6 * k, .95); add(u + .1, v + .06, .28 * k, .54 * k, .95); add(u + R.range(-.04, .04), v + .1, .22 * k, .38 * k, 1); }
    return { l, x: p ? p.x : l.x, y, z: p ? p.z : l.z, n: t.length, t, k: barrel ? 1 : 1.7, e: 0, d: 0 };
  }
  const api = {
    group,
    setLevel(L) {
      clear(); level = L; nav = null; sources = []; fires = []; if (!L) return; const R = new RNG((L.seed || 1) ^ 0x5f3a), src = (x, y, z, nx, nz, big, ev = 1) => sources.push({ x, y, z, nx, nz, big, every: ev, t: R.range(.4, 6), n: 0 });
      for (const l of L.lamps || []) { if (l.kind === 'fire') fires.push(makeFire(l, L, R)); else if (l.flicker > .5 && l.kind !== 'window') src(l.x, l.y + .1, l.z, .7, .7, l.kind === 'transformer', 1.2); }
      for (const p of L.props || []) if (p.kind === 'transformer') { src(p.x + R.range(-.2, .2), p.h * .86, p.z + p.d * .4, .3, 1, true, .7); src(p.x + p.w * .35, p.h * .6, p.z + p.d * .4, .6, .8, true, 1.2); }
      for (const d of L.decor || []) { if (d.kind === 'cables' && !d.wall) src(d.x + sin(d.rot) * d.s * .4, .08, d.z + cos(d.rot) * d.s * .4, sin(d.rot), cos(d.rot), R.chance(.5), 1); else if (d.kind === 'signage' && R.chance(.5)) src(d.x + (d.nx || 0) * .15 + (d.nx ? 0 : R.range(-.8, .8)), d.y + R.range(-.1, .5), d.z + (d.nz || 0) * .15 + (d.nx ? R.range(-.8, .8) : 0), d.nx || 0, d.nz || 0, true, 1.3); }
    },
    onEvent(ev, sim) { if (ev.type === 'shot' && ev.owner === 'player' && out0 && out0.muzzle) { const m = out0.muzzle, o = offs[offI]; if (abs(m.x - ev.x) + abs(m.z - ev.z) < 1.4) { offI = (offI + 1) & 7; o.sx = ev.x; o.sz = ev.z; o.x = m.x - ev.x; o.y = m.y - ev.y; o.z = m.z - ev.z; } } const f = H[ev.type]; if (f) f(ev, sim); },
    update(dt, t, sim, ctx) {
      dt = clamp(dt || 0, 0, .05); clock += dt; frame++; uTime.value = clock; out0 = ctx && ctx.mech || out0; nav = sim && sim.nav || nav; const f = ctx && ctx.focus || sim && sim.player; if (f) { fx0 = f.x; fz0 = f.z; MU.uF.value.set(fx0, 0, fz0); }
      SM.n = FI.n = SP.n = M.n = 0; gatherLights(dt); updateBeam(sim); if (dt > 0) runJobs(dt, clock);
      stepDecals(dt); stepWrecks(dt); stepDebris(dt); debrisShadows(); telegraphs(sim); machineFx(dt, clock, sim); projectiles(dt, clock, sim); items(dt, clock, sim); stepRings(dt); drawFires(dt, clock); if (dt > 0) electrics(dt); hazards(dt, clock); playerFx(dt, clock, sim); worldFx(dt, clock, sim); stepParticles(dt, clock); drawTransients(dt); drawArc(dt, sim);
      SM.commit(); FI.commit(); SP.commit(); M.commit();
    },
    clear,
    dispose() { clear(); scene.remove(group); for (const m of group.children) { m.geometry.dispose(); m.material.dispose(); if (m.isInstancedMesh) m.dispose(); } atlas.dispose(); level = nav = null; },
    get stats() { return { particles: nP, debris: nB, wrecks: nW, decals: nC, rings: nQ, smoke: SM.n, fire: FI.n, sparks: SP.n, marks: M.n, lights: nL }; },
  };
  clear(); return api;
}
