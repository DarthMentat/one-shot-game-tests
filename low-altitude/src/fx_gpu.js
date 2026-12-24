// GPU side of the effects: instanced batches, shaders, small generated textures and the geometry of debris, missiles, bombs and pickups. The logic is in fx.js.
import { THREE, uniforms, CAM_V, TAU, RNG, clamp, patchLit } from './shared.js';

const { sin, cos, floor, hypot, abs, PI, min, max } = Math;
export const lin = hex => { const c = new THREE.Color(hex); return [c.r, c.g, c.b]; };
export const RIGHT = new THREE.Vector3(1, 0, -1).normalize(), UP = new THREE.Vector3().crossVectors(CAM_V, RIGHT).normalize();
export const N_LU = 8; // lights that shine on smoke

// ---------------------------------------------------------------- batches
/** One interleaved dynamic instance buffer (n vec4 per instance). `n` instances are written per frame and only those are uploaded. Never empty (one degenerate instance), so that every shader is compiled at the start */
export function makeBatch(geo, cap, names, mat, order) {
  const stride = names.length * 4, data = new Float32Array(cap * stride), buf = new THREE.InstancedInterleavedBuffer(data, stride, 1); buf.setUsage(THREE.DynamicDrawUsage); names.forEach((n, i) => geo.setAttribute(n, new THREE.InterleavedBufferAttribute(buf, 4, i * 4)));
  geo.instanceCount = 1; const mesh = new THREE.Mesh(geo, mat); mesh.frustumCulled = false; mesh.renderOrder = order; mesh.matrixAutoUpdate = false; const range = { start: 0, count: 0 };
  return { mesh, data, stride, cap, n: 0, commit() { let n = this.n; if (!n) { data.fill(0, 0, stride); n = 1; } geo.instanceCount = n; range.count = n * stride; buf.updateRanges.length = 0; buf.updateRanges.push(range); buf.needsUpdate = true; } };
}
export function quadGeo() { const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3)); g.setIndex([0, 1, 2, 0, 2, 3]); return g; }
/** flat grid -1..1 in xz, n x n cells: ground marks bend with the terrain */
export function gridGeo(n) { const g = new THREE.InstancedBufferGeometry(), P = [], I = []; for (let j = 0; j <= n; j++) for (let i = 0; i <= n; i++) P.push(i / n * 2 - 1, 0, j / n * 2 - 1); for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const a = i + j * (n + 1), b = a + 1, c = a + n + 1, d = c + 1; I.push(a, c, d, a, d, b); } g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setIndex(I); return g; }
export const PREMULT = { transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendEquation: THREE.AddEquation, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor };

// ---------------------------------------------------------------- the noise tile: r = billows (round lumps with sharp creases), gb = their slope, a = smooth fine noise
export function noiseTile() {
  const N = 128, R = new RNG(4711), h = new Float32Array(N * N), f = new Float32Array(N * N), px = new Uint8Array(N * N * 4);
  const cells = (g, w) => { const P = []; for (let i = 0; i < g * g; i++) P.push(R.next(), R.next()); for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { const u = x / N * g, v = y / N * g, i = floor(u), j = floor(v); let d = 9; for (let b = -1; b < 2; b++) for (let a = -1; a < 2; a++) { const k = ((i + a + g) % g + ((j + b + g) % g) * g) * 2, dx = i + a + P[k] - u, dy = j + b + P[k + 1] - v; d = min(d, dx * dx + dy * dy); } h[x + y * N] += w * max(0, 1 - d * 1.15); } };
  cells(5, .62); cells(11, .26); cells(23, .12);
  const val = (g, w) => { const P = Array.from({ length: g * g }, () => R.next()); for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { const u = x / N * g, v = y / N * g, i = floor(u), j = floor(v), a = u - i, b = v - j, s = a * a * (3 - 2 * a), t = b * b * (3 - 2 * b), q = (p, r) => P[(p % g) + (r % g) * g]; f[x + y * N] += w * ((q(i, j) * (1 - s) + q(i + 1, j) * s) * (1 - t) + (q(i, j + 1) * (1 - s) + q(i + 1, j + 1) * s) * t); } }; val(8, .5); val(16, .3); val(32, .2);
  const at = (x, y) => h[((x + N) % N) + ((y + N) % N) * N];
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { const k = (x + y * N) * 4, gx = (at(x - 2, y) - at(x + 2, y)) * 1.5, gy = (at(x, y - 2) - at(x, y + 2)) * 1.5; px[k] = clamp(at(x, y), 0, 1) * 255; px[k + 1] = clamp(gx * .5 + .5, 0, 1) * 255; px[k + 2] = clamp(gy * .5 + .5, 0, 1) * 255; px[k + 3] = clamp((f[x + y * N] - .5) * 1.5 + .5, 0, 1) * 255; }
  const t = new THREE.DataTexture(px, N, N, THREE.RGBAFormat); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.minFilter = t.magFilter = THREE.LinearFilter; t.needsUpdate = true; return t;
}

// ---------------------------------------------------------------- shared GLSL
const HASH = `float h11(float p){ p=fract(p*.1031); p*=p+33.33; p*=p+p; return fract(p); } float h21(vec2 p){ vec3 q=fract(vec3(p.xyx)*.1031); q+=dot(q,q.yzx+33.33); return fract((q.x+q.y)*q.z); }`;
// 4x4 ordered dither that sticks to the world (uGrid = camera position in pixels); st = x in n dithered steps. Both do nothing while the pixel filter is off
const BAYER = `uniform vec2 uGrid; uniform float uPixel; float bay(){ if (uPixel<.5) return .5; vec2 p=mod(floor(gl_FragCoord.xy)+uGrid,4.), a=mod(p,2.), b=floor(p*.5); float x=a.x==a.y?(a.x>.5?1.:0.):(a.y>.5?3.:2.), y=b.x==b.y?(b.x>.5?1.:0.):(b.y>.5?3.:2.); return (x*4.+y+.5)/16.; }
float st(float x,float n,float b){ return uPixel<.5?x:floor(x*n+b)/n; }`;
/** ground height from the level's grid (two triangles per cell like the terrain itself) */
const HEIGHT = `uniform highp sampler2D uH; float hg(ivec2 i){ return texelFetch(uH,clamp(i,ivec2(0),ivec2(280)),0).r; }
 float hAt(vec2 w){ vec2 g=w+140., q=floor(g), f=g-q; ivec2 i=ivec2(q); float a=hg(i), d=hg(i+ivec2(1,1)); if (f.x>f.y) { float b=hg(i+ivec2(1,0)); return a+(b-a)*f.x+(d-b)*f.y; } float c=hg(i+ivec2(0,1)); return a+(c-a)*f.y+(d-c)*f.x; }`;
const AMB = `uniform vec3 uSky,uGround,uSun,uSunC; uniform sampler2D uField; uniform vec4 uFieldR;
 vec3 lampAt(vec3 w){ vec2 u=(w.xz-uFieldR.xy)*uFieldR.zw; if (min(min(u.x,u.y),min(1.-u.x,1.-u.y))<0.) return vec3(0.); vec3 f=texture2D(uField,u).rgb; return f*f*4.*(1.-smoothstep(3.,11.,w.y)); }`;
const RAMP = `vec3 ramp(float f){ return f<.1?vec3(.42,.05,.012):f<.24?vec3(1.15,.21,.03):f<.42?vec3(2.1,.58,.075):f<.64?vec3(2.8,1.22,.22):f<.88?vec3(3.2,2.1,.7):vec3(3.5,3.1,2.1); }`;

// ---------------------------------------------------------------- sprites
// a: pos, size | b: xyz, shape + seed fraction | c: rgb, alpha / parameter
//  puff  2: b = temperature, erosion, turn; c = albedo, density              flame 6: b = axis (base to tip), c = tint, strength        ribbon 5: b = axis, c = lit colour, alpha
//  jet   8: engine exhaust, b = axis (nozzle to tail), c = tint, strength
//  square 0, streak 1 (bright at the +axis end), glint 3, orb with dark outline 9, beam 10, muzzle flash 11 (alpha = age), enemy round 12, aiming line 13, star flash 14 (alpha = age), own round 15, shock ring facing the camera 16 (alpha = age)
export const SPRITE_VS = `attribute vec4 a,b,c; uniform vec2 uRes; uniform vec3 uPlayer,uCutV; varying vec2 vQ,vPx; varying vec4 vC; varying vec3 vB,vLd,vLc,vAm; varying float vS,vSeed,vFade; ${AMB}
 uniform vec4 uLp[${N_LU}]; uniform vec3 uLc[${N_LU}];
 void main(){ vC=c; vB=b.xyz; vS=floor(b.w+.001); vSeed=fract(b.w)*97.; vFade=1.; vPx=vec2(1.); vLd=vec3(0.,1.,0.); vLc=vAm=vec3(0.); vec2 q=position.xy; vQ=q; if (a.w<=0.) { gl_Position=vec4(2.,2.,2.,1.); return; }
  vec4 mv=viewMatrix*vec4(a.xyz,1.); float tx=2./(projectionMatrix[1][1]*uRes.y);
  if (vS<.5 || (vS>2.5 && vS<3.5)) {
    mv.z+=.2; float n=max(1.,floor(a.w/tx+.5)); if (vS>2.5) n=floor(n*.5)*2.+1.; vPx=vec2(n); vec4 p=projectionMatrix*mv; vec2 s=(p.xy*.5+.5)*uRes; s=floor(s-n*.5+.5)+(q*.5+.5)*n; p.xy=(s/uRes)*2.-1.; gl_Position=p;
  } else if (vS>1.5 && vS<2.5) {
    vec4 pv=viewMatrix*vec4(uPlayer,1.); if (mv.z>pv.z-a.w*.5-.4) vFade=mix(.3,1.,smoothstep(.6,1.9,length(mv.xy-pv.xy)-a.w*.3));
    vec3 li=vec3(0.), dir=vec3(0.,.05,0.); for (int i=0;i<${N_LU};i++) { vec3 d=uLp[i].xyz-a.xyz; float d2=dot(d,d), w=d2*uLp[i].w; if (w<1.) { float l=sqrt(d2)+.3, f=(1.-w*w)*(1.-w*w)/(l*(.6+.3*l)); vec3 k=uLc[i]*f; li+=k; dir+=d/l*(k.x+k.y+k.z); } } vLc=li; vLd=normalize(dir); vAm=lampAt(a.xyz);
    mv.z+=.12+a.w*.42; mv.xy+=q*a.w*.5; vPx=vec2(a.w/tx); gl_Position=projectionMatrix*mv;
  } else if ((vS>8.5 && vS<9.5) || (vS>13.5 && vS<14.5) || vS>15.5) { mv.z+=.35+a.w*.3; mv.xy+=q*max(a.w*.5,tx*2.); vPx=vec2(a.w/tx); gl_Position=projectionMatrix*mv; }
  else {
    mv.z+=(vS>5.5 && vS<8.5)?.3:vS<5.5?.05:.4; vec2 ax=(viewMatrix*vec4(b.xyz,0.)).xy; float L=length(ax), w=max(a.w,tx*1.15); vec2 d=L>1e-4?ax/L:vec2(1.,0.); L=max(L,w);
    mv.xy+=d*q.x*L*.5+vec2(-d.y,d.x)*q.y*w*.5; vPx=vec2(L,w)/tx; gl_Position=projectionMatrix*mv; } }`;
export const SPRITE_FS = `varying vec2 vQ,vPx; varying vec4 vC; varying vec3 vB,vLd,vLc,vAm; varying float vS,vSeed,vFade; uniform float uTime; uniform sampler2D tN; uniform vec3 uCutV,uR,uU,uSky,uGround,uSun,uSunC; ${HASH}${BAYER}${RAMP}
 float vn(vec2 p){ return texture2D(tN,p*.125).a; }
 void main(){ float u=vQ.x*.5+.5, ay=abs(vQ.y); int S=int(vS+.5); vec4 o=vC;
  if (S==2) {
    float r=length(vQ); if (r>1.) discard; float s=sin(vB.z), k=cos(vB.z), T=vB.x; vec2 uv=mat2(k,s,-s,k)*vQ*.3+vec2(vSeed*.137,vSeed*.071); vec4 t=texture2D(tN,uv); float bl=clamp((t.r-.72)*1.35+.5,0.,1.), nz=sqrt(1.-r*r), lo=clamp((texture2D(tN,uv*.55+.37).r-.72)*1.35+.5,0.,1.), body=1.-r*1.12+(bl-.5)*.7+(lo-.5)*.95-vB.y*1.25; if (body<.05) discard;
    float bd=bay(), f=T+mix(bl-.5,.42-bl,smoothstep(.75,.3,T))*1.05+(nz-.7)*.5+(bd-.5)*.09;
    vec2 g=(t.gb*2.-1.)*mat2(k,s,-s,k); vec3 n=normalize(vec3(vQ*.95+g*.75,nz*.8+.2)), wn=uR*n.x+uU*n.y+uCutV*n.z;
    vec3 L=mix(uGround,uSky,.5+.5*wn.y)*.95+uSunC*.85*max(0.,dot(wn,uSun)*.75+.25)+vAm*.8*(.65-.35*wn.y)+vLc*max(0.,dot(wn,vLd)*.7+.3); L*=.5+.7*bl; float lm=max(max(L.r,L.g),max(L.b,1e-3)), q=sqrt(lm)*6.; q=(floor(q+bd*.8+.1)+.2)/6.; L*=q*q/lm;
    if (f>0.) { o=vec4(ramp(f),.97); } else { vec3 c=vC.rgb*L+vec3(.5,.06,.01)*max(0.,1.+f*6.); float al=min(vC.a*1.12,.94)*vFade*floor(clamp(body*3.4,0.,1.)*2.+bd)*.5; if (al<.06) discard; o=vec4(c*al,al); } }
  else if (S==0) { }
  else if (S==1) { if (ay>max(.35+.65*u,1.6/vPx.y)) discard; o*=u*u*.92+.08; }
  else if (S==3) { vec2 px=abs(floor((vQ*.5+.5)*vPx)-floor(vPx*.5)); if (min(px.x,px.y)>.5) discard; float k=1.-(px.x+px.y)/(vPx.x*.5+.5); o*=k*k; }
  else if (S==5) { float al=vC.a*(1.-ay*ay); al=st(al,3.,bay()); if (al<.1) discard; o=vec4(vC.rgb*al,al); }
  else if (S==6) { float w=smoothstep(-.14,.2,u)*pow(1.-u,.7)*1.05, y=vQ.y+(vn(vec2(u*2.1-uTime*2.5,vSeed))-.5)*1.5*u; float n=vn(vec2(y*2.2+vSeed,u*2.7-uTime*3.6))*.6+vn(vec2(y*4.6-vSeed,u*5.5-uTime*6.))*.4, f=(1.-abs(y)/max(w,.02))*1.0+(n-.5)*1.5-u*.42-(1.-vC.a)*.95+.02; if (f<0. || w<=0.) discard; o=vec4(ramp(f*.95+(bay()-.5)*.08)*vC.rgb,f<.1?.7:.94); }
  else if (S==8) { float w=pow(max(0.,1.-u),.62)*(.72+.28*smoothstep(0.,.14,u)), y=ay/max(w,.02), n=vn(vec2(u*7.-uTime*22.,vQ.y*2.+vSeed)), di=.5+.5*cos(u*26.-1.2), f=(1.-y)*1.15+(n-.5)*.7-u*.62+vC.a*.42-.3+di*.22*(1.-u)*step(.8,vC.a); if (f<0.) discard; f+=(bay()-.5)*.1; vec3 c=f>.72?mix(vC.rgb*2.4,vec3(3.4,3.4,3.3),.72):f>.46?vC.rgb*2.6+.25:f>.2?vC.rgb*1.35:vC.rgb*.5; float al=f>.46?.95:f>.2?.62:.3; o=vec4(c*al,al*.75); }
  else if (S==9) { float R=vPx.x*.5, r=length(vQ)*R; if (r>R) discard; float ol=max(1.3,R*.17); o=r>R-ol?vec4(.02,.008,.006,.9):vec4(r<R*.36?vec3(3.4,2.5,1.2):r<R*.62?vC.rgb:vC.rgb*vec3(.6,.34,.4),1.); }
  else if (S==10) { float n=vn(vec2(vQ.x*vPx.x*.03-uTime*19.,vSeed)), hw=vPx.y*.5, y=ay*(1.+.35*n); float f=1.-y; if (f<.03) discard; vec3 c=f>.66?vec3(3.5,3.3,2.8):f>.4?mix(vC.rgb,vec3(3.3,2.6,1.6),.35):f>.18?vC.rgb*.8:vC.rgb*.28; float al=f>.4?1.:f>.18?.8:.4; al*=vC.a; o=vec4(c*al,al); }
  else if (S==11) { float g=vC.a, w=smoothstep(-.08,.16,u)*pow(1.-u,1.05)*1.05, n=vn(vec2(vQ.y*3.+vSeed,u*5.-vSeed)), f=(1.-ay/max(w,.02))*1.25+(n-.5)*1.3-u*.2-g*.9+.12; if (f<0.) discard; o=vec4(f>.62?vec3(3.5,3.2,2.6):f>.3?mix(vC.rgb,vec3(3.),.2):vC.rgb*.45,.92); }
  else if (S==12) { vec2 P=vQ*vPx*.5; float hw=vPx.y*.5, hl=vPx.x*.5, t=clamp((P.x+hl)/(2.*hl-hw),0.,1.), rad=mix(.18,1.,t*t*(3.-2.*t))*hw, d=length(vec2(max(P.x-(hl-hw),0.),P.y)); if (d>rad) discard;
    float ol=max(1.25,hw*.2), q=d/rad+(1.-t)*.85; vec3 c=q<.34?vec3(3.4,2.5,1.2):q<.66?vC.rgb:vC.rgb*vec3(.62,.32,.4); float al=t<.5?t/.5:1.; if (al<bay()) discard; o=d>rad-ol?vec4(.025,.008,.006,.92):vec4(c*(.4+.6*t),1.); }
  else if (S==13) { float px=floor(u*vPx.x), da=step(fract((px-uTime*46.)/9.),.55); o=vec4(vC.rgb*(da*.75+.25),.25)*vC.a; }
  else if (S==14) { float g=vC.a, r=length(vQ), ia=(atan(vQ.y,vQ.x)/6.28318+.5)*8.+fract(vSeed), id=floor(ia+.5), da=(ia-id)*.7854, L=(.36+.64*pow(h21(vec2(mod(id,8.),floor(vSeed*9.))),2.))*(1.+g*.15); float f=max(1.-r*cos(da)/L-abs(r*sin(da))/(.085*(1.-g*.6)),1.-r/(.44*(1.-g*.5))+(vn(vQ*3.+vSeed)-.5)*.5); if (f<0.) discard; o=vec4(f>.42?vec3(3.6,3.4,2.8):f>.16?mix(vC.rgb,vec3(3.4,2.9,1.9),.5):vC.rgb*.85,.94); }
  else if (S==15) { float w=mix(.25,1.,smoothstep(0.,.8,u)); if (ay>w) discard; float q=ay/w+(1.-u)*.55; float al=smoothstep(0.,.45,u); if (al<bay()) discard; o=vec4(q<.55?vec3(3.2,3.4,3.5):q<.95?vec3(1.1,1.9,3.1):vec3(.14,.4,1.1),.95); }
  else if (S==16) { float r=length(vQ), g=vC.a, w=.034*(1.-g)+.008, q=abs(r-.95); if (q>w || vn(vec2(atan(vQ.y,vQ.x)*2.6+vSeed,g*2.))<.22+g*.75) discard; float al=.6*(1.-g); o=vec4(vC.rgb*al,al*.35); }
  gl_FragColor=o; }`;

// ---------------------------------------------------------------- marks on the ground and on the water (blended). a: pos, turn | b: half x, half z, type, p (progress 0..1 or phase) | c: rgb, alpha | d: extra, seed, conform to terrain 0/1, -
// 0 glowing shock ring  1 ring of rolling dust  2 ring of foam  3 bomb reticle  4 landing marker  5 patch of foam  6 soft pool of light (additive)  7 thin ripples  8 beacon ring  9 white water edge along +z
const MARK_POS = `vec2 l=position.xz*b.xy; float s=sin(a.w),k=cos(a.w); vec2 w=vec2(l.x*k+l.y*s,-l.x*s+l.y*k)+a.xz; vec3 p=vec3(w.x,a.y,w.y); if (d.z>.5) p.y=hAt(w)+a.y;`;
export const MARK_VS = `attribute vec4 a,b,c,d; uniform vec3 uCutV; varying vec2 vL,vW; varying vec4 vB,vC,vD; varying vec3 vP; ${HEIGHT} void main(){ ${MARK_POS} vP=p; p+=uCutV*(d.z>.5?.24:.06); vL=l; vW=w; vB=b; vC=c; vD=d; gl_Position=a.w>90.?vec4(2.,2.,2.,1.):projectionMatrix*viewMatrix*vec4(p,1.); }`;
export const MARK_FS = `varying vec2 vL,vW; varying vec4 vB,vC,vD; varying vec3 vP; uniform sampler2D tN; uniform float uTime; ${HASH}${BAYER}${AMB}
 void main(){ int T=int(vB.z+.5); float p=vB.w, r=length(vL), R=vB.x, al=0., bd=bay(); vec3 col=vC.rgb; vec4 n=texture2D(tN,vW*.16+vD.y*.13), n2=texture2D(tN,vW*.45-vD.y*.07);
  if (T==0) { float w=vD.x*(1.-p*.7), q=abs(r-(R-w)); al=step(q,w)*step(p*.55+.24+bd*.12,n2.a*.6+n.a*.4+.14*(1.-q/w))*vC.a*(1.-p)*(q<w*.45?1.:.55); gl_FragColor=vec4(col*al,al*.35); return; }
  if (T==1) { float w=vD.x, q=1.-abs(r-(R-w))/w; if (q<0.) discard; float f=q*(.35+n.r)*(1.-p)*vC.a*1.3; f=min(f*(.4+1.2*n2.r),1.); al=st(f,6.,bd*.9)*6./7.; if (al<.1) discard; vec3 L=mix(uGround,uSky,.85)+uSunC*.75+lampAt(vP)*.8; gl_FragColor=vec4(col*L*(.7+.5*n.r)*al,al); return; }
  if (T==2 || T==5 || T==7 || T==9) { float f; n.r=clamp((n.r-.72)*1.4+.5,0.,1.); n2.r=clamp((n2.r-.72)*1.4+.5,0.,1.);
    if (T==2) { float w=vD.x, q=1.-abs(r-(R-w))/w; if (q<0.) discard; f=q*1.2-p*1.05-(1.-n2.r)*.7-(1.-n.a)*.75+.42; }
    else if (T==5) { float q=1.-length(vL/vB.xy); if (q<0.) discard; f=q*1.5-p*1.1-(1.-n2.r)*1.05-(1.-n.r)*.4+.32; }
    else if (T==9) { float x=abs(vL.x)/vB.x, z=abs(vL.y)/vB.y; f=(1.-x)*1.2*(1.-z*z)-p*1.1-(1.-n2.r)*.8+.3; }
    else { float q=min(abs(r-R+.06),abs(r-R*.62)); f=step(q,.045)*(.9-p)*step(.25,n.a); }
    float a0=vC.a*(f>.3?.85:f>.12?.55:.28); if (f<.02 || a0<bd*.3) discard; vec3 L=mix(uGround,uSky,.9)*.95+uSunC*.5+lampAt(vP)*.8; a0=st(a0,4.,bd); if (a0<.1) discard; a0=min(a0,.86); gl_FragColor=vec4(col*L*(.42+.85*n2.r)*a0,a0); return; }
  if (T==3) { float an=atan(vL.y,vL.x)+p, d1=step(abs(r-R+.06),.045)*step(fract(an*16./6.28318),.62), tk=step(abs(r-R+.32),.14)*step(abs(fract(an*4./6.28318)-.5),.012*R), ce=step(r,.32)*max(step(abs(vL.x),.04),step(abs(vL.y),.04)), in1=step(abs(r-R*vD.x),.03)*step(fract(-an*24./6.28318),.4); al=max(max(d1,tk),max(ce,in1*.8))*vC.a; float sh=step(abs(r-R+.06),.1)*.35*vC.a; if (al<.01) { if (sh<.01) discard; gl_FragColor=vec4(0.,0.,0.,sh); return; } gl_FragColor=vec4(col*al,al*.8); return; }
  if (T==4) { float an=atan(vL.y,vL.x), g1=step(abs(r-R+.08),.06)*step(fract((an+p)*12./6.28318),.66), g2=step(abs(r-R*.62),.04)*step(fract((an-p*1.6)*20./6.28318),.35), H=max(step(abs(abs(vL.x)-R*.17),R*.028)*step(abs(vL.y),R*.24),step(abs(vL.y),R*.028)*step(abs(vL.x),R*.17)), sw=step(fract((an+p*2.)/6.28318),.12)*step(r,R*.9)*step(R*.66,r)*.35; al=max(max(g1,g2*.7),max(H*.75,sw))*vC.a; if (al<.01) discard; gl_FragColor=vec4(col*al,al*.5); return; }
  if (T==6) { float q=1.-length(vL/vB.xy); if (q<=0.) discard; q=st(q*q,8.,bd); gl_FragColor=vec4(col*q*vC.a,0.); return; }
  if (T==8) { float q=abs(r-R*p); if (q>.05) discard; al=(1.-p)*vC.a; gl_FragColor=vec4(col*al,al*.4); return; }
  discard; }`;

// ---------------------------------------------------------------- lasting traces: a: pos, turn | b: half x, half z, type, age 0..1 (fade) | c: colour of the churned earth, heat | d: opacity, seed, grow, -
// 0 scorch  1 crater with a rim  2 furrow along z  3 pock mark
export const DECAL_VS = `attribute vec4 a,b,c,d; uniform vec3 uCutV; varying vec2 vL; varying vec4 vB,vC,vD; varying vec3 vP; varying vec2 vR; ${HEIGHT} void main(){ vec2 l=position.xz*b.xy*d.z; float s=sin(a.w),k=cos(a.w); vec2 w=vec2(l.x*k+l.y*s,-l.x*s+l.y*k)+a.xz; vec3 p=vec3(w.x,hAt(w)+.02,w.y); vP=p; vR=vec2(s,k); vL=position.xz; vB=b; vC=c; vD=d; gl_Position=b.x<=0.?vec4(2.,2.,2.,1.):projectionMatrix*viewMatrix*vec4(p+uCutV*.17,1.); }`;
export const DECAL_FS = `varying vec2 vL,vR; varying vec4 vB,vC,vD; varying vec3 vP; uniform sampler2D tN; uniform float uTime; ${HASH}${BAYER}${AMB}
 void main(){ int T=int(vB.z+.5); float r=length(vL), an=atan(vL.y,vL.x), bd=bay(), sd=vD.y; vec4 n=texture2D(tN,vL*.21*max(1.,vB.x*.5)+sd*.31), m=texture2D(tN,vL*.6*max(1.,vB.x*.5)-sd*.17); float ray=texture2D(tN,vec2(an*.32+sd*.2,r*.12+sd)).a, ray2=texture2D(tN,vec2(an*.95-sd*.3,r*.05+sd)).a; vec3 col=vec3(.016,.0135,.012); float al=0., hot=0.;
  vec3 L=mix(uGround,uSky,.9)*.9+uSunC*.7+lampAt(vP);
  if (T==0 || T==1) { float e=.92-r+(ray-.5)*.75*r+(ray2-.5)*.42*r+(n.a-.5)*.3; al=smoothstep(0.,.55,e)*.95*(.75+.35*n.a); hot=smoothstep(.45,.95,e)*smoothstep(.52,.8,(1.-abs(m.a*2.-1.))*.7+n.a*.4);
    if (T==1) { float rr=r+(n.a-.5)*.2, x=rr/.46, bowl=smoothstep(1.,.82,x), rim=smoothstep(.72,1.,x)*smoothstep(1.5,1.05,x); vec2 dr=r>.001?vL/r:vec2(0.); vec2 wd=vec2(dr.x*vR.y+dr.y*vR.x,-dr.x*vR.x+dr.y*vR.y); vec2 su=normalize(uSun.xz); float sl=(bowl>.5?-1.:1.)*(x<1.05?1.:-1.); float li=.55+.6*dot(wd,su)*(x<1.02?-1.:1.); vec3 ea=vC.rgb*(.55+.7*m.r); vec3 c2=ea*L*max(li,.08)*(bowl>.5?.42+.35*x*x:1.); float k=max(bowl,rim*step(.35,m.r+rim*.4)); al=max(al,k*.96); col=mix(col,c2,k); hot*=1.-k*.8; } }
  else if (T==2) { float x=abs(vL.x)+(n.a-.5)*.5, z=vL.y, e=1.-x-smoothstep(.55,1.,abs(z))*.8+(m.a-.5)*.3; al=smoothstep(.05,.4,e); float rim=smoothstep(.12,.3,e)*smoothstep(.62,.4,e); vec2 su=normalize(uSun.xz); float side=sign(vL.x)*(vR.y*su.x-vR.x*su.y); col=mix(col,vC.rgb*L*(.75+.5*side),rim*.9); hot=smoothstep(.5,.9,e)*step(.6,m.a); }
  else { al=smoothstep(.1,.3,.95-r+(n.a-.5)*.7); col=mix(vC.rgb*L*.5,col,smoothstep(.8,.3,r)); }
  al*=vD.x*(1.-vB.w); al=st(al,5.,bd); if (al<.05) discard; vec3 e=vec3(0.); float h=hot*vC.a*(.8+.2*sin(uTime*3.+m.a*30.)); e=h>.62?vec3(2.6,.95,.16):h>.36?vec3(1.5,.32,.04):h>.16?vec3(.5,.07,.01):e; gl_FragColor=vec4(col*al+e*al,al); }`;

// ---------------------------------------------------------------- energy shields: a sphere made of separate hexagons. a: centre, radius | b: strength, breaking 0..1, time since the hit, kind (0 field, 1 around the fighter) | c: hit point, - | d: colour, seed
export function hexSphere(detail) {
  const g = new THREE.IcosahedronGeometry(1, detail), p = g.attributes.position, map = new Map(), V = [], F = [], key = (x, y, z) => `${Math.round(x * 900)},${Math.round(y * 900)},${Math.round(z * 900)}`;
  for (let i = 0; i < p.count; i += 3) { const t = [], c = [0, 0, 0]; for (let k = 0; k < 3; k++) { const v = [p.getX(i + k), p.getY(i + k), p.getZ(i + k)], q = key(...v); let id = map.get(q); if (id === undefined) { id = V.length; map.set(q, id); V.push({ v, r: [] }); } t.push(id); for (let a = 0; a < 3; a++) c[a] += v[a]; } const l = hypot(...c), f = F.length; F.push(c.map(x => x / l)); for (const id of t) V[id].r.push(f); }
  const P = [], C = [], R = new RNG(5), n = new THREE.Vector3(), x = new THREE.Vector3(), y = new THREE.Vector3(), q = new THREE.Vector3();
  for (const { v, r } of V) { n.set(...v); x.set(.3, .8, -.5).cross(n).normalize(); y.crossVectors(n, x); const s = r.map(i => { q.set(...F[i]); return [Math.atan2(q.dot(y), q.dot(x)), F[i]]; }).sort((a, b) => a[0] - b[0]), h = R.next(); for (let i = 0; i < s.length; i++) { const a = s[i][1], b = s[(i + 1) % s.length][1]; P.push(...v, 0, ...a, 1, ...b, 1); for (let k = 0; k < 3; k++) C.push(...v, h); } }
  const o = new THREE.InstancedBufferGeometry(); o.setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array(P.length / 4 * 3), 3)); o.setAttribute('p', new THREE.Float32BufferAttribute(P, 4)); o.setAttribute('q', new THREE.Float32BufferAttribute(C, 4)); g.dispose(); return o;
}
export const HEX_VS = `attribute vec4 p,q,a,b,c,d; varying float vE,vR,vF,vH,vHit; varying vec3 vW,vN; varying vec4 vB,vD; uniform vec3 uCutV; uniform float uTime;
 void main(){ float br=b.y, r=a.w; vec3 ce=q.xyz, n=ce; vE=p.w; vR=q.w; vB=b; vD=d; float t=clamp(br*1.5-q.w*.5,0.,1.); vec3 l=mix(p.xyz,ce,t*.65)*r; l+=ce*r*t*(.12+.5*fract(q.w*7.3)); l.y-=t*t*r*(.5+.7*fract(q.w*3.1)); vF=1.-t;
  vec3 w=a.xyz+l; vW=w; vN=n; float dh=length(ce-normalize(c.xyz-a.xyz+vec3(0.,1e-4,0.)))*r; vHit=dh; vH=b.z; gl_Position=(a.w<=0.||(b.w<.5&&w.y<a.y-r*.5&&br<=0.))?vec4(2.,2.,2.,1.):projectionMatrix*viewMatrix*vec4(w,1.); }`;
export const HEX_FS = `varying float vE,vR,vF,vH,vHit; varying vec3 vW,vN; varying vec4 vB,vD; uniform vec3 uCutV; uniform float uTime; ${BAYER}
 void main(){ float w=fwidth(vE), line=step(1.-w*.85,vE), nv=dot(normalize(vN),uCutV), fr=1.-abs(nv), back=nv<0.?1.:0., k=vB.x; bool ship=vB.w>.5; float hit=0.; if (vH<1.2) { float ra=vH*(ship?4.5:11.), fa=exp(-vH*(ship?5.:3.2)); hit=(exp(-pow((vHit-ra)/(ship?.45:1.1),2.))+exp(-vHit*(ship?1.5:.75))*exp(-vH*7.)*1.6)*fa; }
  float fl=.75+.25*sin(uTime*(1.3+vR*2.)+vR*40.), pulse=smoothstep(.93,1.,sin(uTime*.55-vW.y*.42+vR*1.1)); float al,fi;
  if (ship) { al=line*(hit*1.1+.16*k*fr*exp(-vH*3.)); fi=hit*.26*(.3+.7*vR)+fr*fr*fr*.05*k; } else { al=line*k*(back>.5?.1:.2+.22*fr)*fl+line*hit; fi=k*(fr*fr*fr*.13+pulse*.09*(1.-back))+hit*.5*(.35+.65*vR); }
  if (vB.y>0.) { al=line*.8*vF; fi=.2*vF*(.2+.8*vR); } float s=al+fi; s=st(s,9.,bay()*.95); if (s<=.02) discard; vec3 c=mix(vD.rgb,vec3(2.2,2.6,2.8),clamp(hit*1.1+(vB.y>0.?.12*vF:0.),0.,1.)); gl_FragColor=vec4(c*s,s*.22); }`;

// ---------------------------------------------------------------- shafts of light: a: start, length | b: direction, seed | c: colour, strength | d: radius at the start, at the end, kind (0 searchlight, 1 upright column), -
export function shaftGeo() { const g = new THREE.InstancedBufferGeometry(), P = [], I = [], n = 20; for (let j = 0; j < 5; j++) for (let i = 0; i <= n; i++) { const a = i / n * TAU; P.push(cos(a), sin(a), j / 4); } for (let j = 0; j < 4; j++) for (let i = 0; i < n; i++) { const a = i + j * (n + 1), c = a + n + 1; I.push(a, a + 1, c, c, a + 1, c + 1); } g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setIndex(I); return g; }
export const SHAFT_VS = `attribute vec4 a,b,c,d; varying float vU,vF,vK; varying vec3 vC,vW; uniform vec3 uCutV; void main(){ vec3 z=b.xyz, x=normalize(cross(abs(z.y)>.95?vec3(1.,0.,0.):vec3(0.,1.,0.),z)), y=cross(z,x); float u=position.z, r=mix(d.x,d.y,u); vec3 n=x*position.x+y*position.y, w=a.xyz+z*a.w*u+n*r; vU=u; vK=d.z; vC=c.rgb*c.a; vW=w; vec3 sn=normalize(n-z*(d.y-d.x)/max(a.w,.01)); vec3 pv=normalize(uCutV-z*dot(uCutV,z)+1e-4); vF=dot(sn,uCutV)/max(.35,length(uCutV-z*dot(uCutV,z))); gl_Position=a.w<=0.?vec4(2.,2.,2.,1.):projectionMatrix*viewMatrix*vec4(w,1.); }`;
export const SHAFT_FS = `varying float vU,vF,vK; varying vec3 vC,vW; uniform float uTime; uniform sampler2D tN; ${BAYER} void main(){ float f=clamp(vF,0.,1.), n=texture2D(tN,vec2(vW.x-vW.z,vW.y*1.6)*.05+vec2(uTime*.012,uTime*.008)).a, k; if (vK<.5) k=f*f*(1.35-f*.35)*pow(1.-vU,1.25)*(.55+.9*n)*smoothstep(0.,.02,vU); else k=(.25+.75*pow(1.-f,2.))*pow(1.-vU,1.8)*(.7+.3*step(.5,fract(vU*5.-uTime*.35)));
  k=st(k,12.,bay()); if (k<=0.) discard; gl_FragColor=vec4(vC*k,0.); }`;

// ---------------------------------------------------------------- weather, entirely in the vertex shader. r: 4 random numbers; k: class
// uKind 1 desert  2 snow  3 heavy rain  4 light rain  5 open sea  6 port  7 terminus. Positions wrap around the view, anchored to the world
export const SKY_VS = `attribute vec4 r; attribute float k; uniform vec2 uRes,uWind; uniform float uChunk,uTime,uKind,uWaterY; uniform vec3 uF,uBox; varying vec4 vC; varying vec2 vQ,vPx; varying float vM; ${AMB}${HEIGHT}
 void main(){ vQ=position.xy; vPx=vec2(1.); vM=0.; float t=uTime, tx=2./(projectionMatrix[1][1]*uRes.y); int K=int(uKind+.5); vec3 v=vec3(0.), sz=vec3(0.); vec4 c=vec4(0.); float H=uBox.y, gl=0.; bool grd=k>.5; vec3 wv=vec3(uWind.x,0.,uWind.y);
  vec3 dr=vec3(sin(t*.31*(1.+r.w)+r.w*40.),sin(t*.23+r.x*50.),cos(t*.27*(1.+r.y)+r.z*60.));
  vec3 L=mix(uGround,uSky,.8)+uSunC*.8; float len=0., px=1.; vec3 ax=vec3(0.);
  if (K==1) { if (grd) { v=wv*(5.+3.5*r.w); gl=1.; len=.5+1.3*r.x; c=vec4(.62,.44,.29,.5); ax=wv; } else { v=wv*(2.+2.*r.w)+vec3(0.,.12,0.); c=vec4(.75,.56,.38,.75); } }
  else if (K==2) { if (grd) { v=wv*(4.+3.*r.w); gl=1.; len=.4+1.1*r.x; c=vec4(.86,.92,1.,.5); ax=wv; } else { v=wv*(.9+.5*r.w)+vec3(0.,-1.1-.8*r.y,0.); px=r.w>.72?2.:1.; c=vec4(.95,.98,1.,.9); } }
  else if (K==3 || K==4) { if (grd) gl=2.; else { v=wv*3.+vec3(0.,-25.-5.*r.w,0.); len=K==3?.62:.45; ax=v; c=vec4(.62,.7,.8,K==3?.34:.3); } }
  else if (K==5) { if (grd) { v=wv*(5.5+4.*r.w); gl=3.; len=.35+.9*r.x; ax=wv; c=vec4(.75,.85,.92,.5); } else { v=wv*(4.+2.*r.w)+vec3(0.,-.5,0.); c=vec4(.7,.8,.88,.6); } }
  else if (K==6) { v=wv*.5+vec3(0.,.1-.15*r.w,0.); c=vec4(1.,.9,.75,1.); }
  else if (K==7) { v=wv*.25+vec3(0.,.28+.3*r.w,0.); c=vec4(.4,.75,1.2,1.); }
  float per=.22+.2*r.w, cy=0., ph=0.; vec3 R=r.xyz; if (gl>1.5 && gl<2.5) { cy=floor(t/per+r.w*9.); ph=fract(t/per+r.w*9.); R.xy=fract(R.xy+vec2(sin(cy*12.9898+r.z*78.)*43.758,sin(cy*39.346+r.z*11.)*23.421)); }
  vec3 A=vec3(.70711,0.,-.70711), B=vec3(.70711,0.,.70711); vec3 base=v*t+dr*(gl>0.?.25:.5); float va=dot(base,A), vb=dot(base,B), fa=dot(uF,A), fb=dot(uF,B); float pa=mod(R.x*uBox.x+va-fa,uBox.x)-uBox.x*.5+fa, pb=mod(R.y*uBox.z+vb-fb,uBox.z)-uBox.z*.5+fb; vec3 p=A*pa+B*pb;
  float g=hAt(p.xz); bool wet=uWaterY>-50.&&g<uWaterY; float gy=wet?uWaterY:g; float fade=1.;
  if (gl>.5) { p.y=gy+(gl>1.5&&gl<2.5?.03:.08+.5*R.z*R.z); if (gl<1.5&&wet) fade=0.; if (gl>2.5&&!wet) fade=0.; if (gl!=2.) fade*=smoothstep(.35,.75,.5+.5*sin(dot(p.xz,vec2(.23,-.31))+t*.6)*sin(dot(p.xz,vec2(-.11,.17))+t*.37)+.18*sin(r.w*30.)); }
  else { p.y=uF.y-4.+mod(R.z*H+base.y-uF.y+4.,H); if (p.y<gy) fade=0.; fade*=smoothstep(uF.y-4.+H,uF.y-6.+H,p.y); }
  vec3 lm=lampAt(p); vec3 col=c.rgb*(L*.62+lm*1.2);
  if (K==6) { float em=step(.86,r.w), tw=.5+.5*sin(t*(1.+3.*r.x)+r.y*90.); col=em>.5?vec3(2.4,.7,.12)*tw:vec3(1.,.8,.55)*min(lm*1.6,vec3(1.6))*tw; c.a=em>.5?.9*tw:min(1.,lm.r*2.5)*tw; if (em>.5) px=r.x>.6?2.:1.; }
  if (K==7) { float tw=pow(.5+.5*sin(t*(.8+2.*r.x)+r.y*90.),3.); col=vec3(.5,1.15,2.1)*tw; px=r.x>.75?2.:1.; c.a=.6*tw; }
  if (gl==2.) { c.a=(1.-ph)*.75; col=vec3(.7,.78,.86)*(L*.9+lm*1.3); }
  float al=c.a*fade; vC=vec4(col*al,al); if (al<.03) { gl_Position=vec4(2.,2.,2.,1.); return; }
  if (len>0.) { vec4 mv=viewMatrix*vec4(p,1.); mv.z+=.2; vec2 q=(viewMatrix*vec4(normalize(ax),0.)).xy*len; float l=length(q); vec2 d=q/max(l,1e-4); mv.xy+=q*vQ.x*.5+vec2(-d.y,d.x)*vQ.y*tx*.56*uChunk; vM=1.; vPx=vec2(l/tx,1.); gl_Position=projectionMatrix*mv; return; }
  if (gl==2.) { px=ph<.35?3.:5.; vM=2.; vPx=vec2(px); }
  px*=uChunk; vec4 P=projectionMatrix*viewMatrix*vec4(p+vec3(.1),1.); vec2 s=(P.xy*.5+.5)*uRes; s=floor(s-px*.5+.5)+(vQ*.5+.5)*px; P.xy=(s/uRes)*2.-1.; gl_Position=P; }`;
export const SKY_FS = `varying vec4 vC; varying vec2 vQ,vPx; varying float vM; ${BAYER} void main(){ if (vM>1.5) { vec2 p=floor((vQ*.5+.5)*vPx), c=abs(p-floor(vPx*.5)); if (vPx.x<4.? (c.x>.5||p.y>1.5) : (c.y>.5+step(c.x,.5)*0.||c.x<1.5)) discard; } if (vM>.5&&vM<1.5) { float u=1.-abs(vQ.x); if (min(1.,u*1.8)<bay()) discard; } gl_FragColor=vC; }`;
export const skyGeo = (nAir, nGround) => { const g = quadGeo(), n = nAir + nGround, r = new Float32Array(n * 4), k = new Float32Array(n), R = new RNG(77); for (let i = 0; i < n; i++) { k[i] = i % Math.round(n / nGround) === 0 ? 1 : 0; for (let j = 0; j < 4; j++) r[i * 4 + j] = R.next(); } g.setAttribute('r', new THREE.InstancedBufferAttribute(r, 4)); g.setAttribute('k', new THREE.InstancedBufferAttribute(k, 1)); g.instanceCount = n; return g; };

// ---------------------------------------------------------------- small solid things: every vertex knows its variant, the others collapse to a point
class Variants {
  constructor() { this.P = []; this.C = []; this.V = []; this.E = []; }
  /** flat-shaded triangles; col = colour (or factor of the instance colour), em = emission (items) or how hot torn metal is there (debris) */
  add(v, geo, { col = [1, 1, 1], em = 0, pos = [0, 0, 0], rot = [0, 0, 0], scale = [1, 1, 1], fn = null, vary = .08 } = {}) {
    const g = geo.index ? geo.toNonIndexed() : geo, pa = g.attributes.position, m = new THREE.Matrix4().compose(new THREE.Vector3(...pos), new THREE.Quaternion().setFromEuler(new THREE.Euler(...rot)), new THREE.Vector3(...scale)), p = new THREE.Vector3();
    for (let i = 0; i < pa.count; i++) { p.fromBufferAttribute(pa, i); if (fn) fn(p); p.applyMatrix4(m); this.P.push(p.x, p.y, p.z); const h = sin((i / 6 | 0) * 12.9898 + v * 78.2 + this.V.length * .001) * 43758.5453, q = 1 + vary * ((h - floor(h)) * 2 - 1); this.C.push(col[0] * q, col[1] * q, col[2] * q); this.V.push(v); this.E.push(typeof em === 'function' ? em(p) : em); }
    if (g !== geo) g.dispose(); geo.dispose(); return this;
  }
  build() { const g = new THREE.BufferGeometry(), F = THREE.Float32BufferAttribute; g.setAttribute('position', new F(this.P, 3)); g.setAttribute('color', new F(this.C, 3)); g.setAttribute('aVE', new F(this.V.flatMap((v, i) => [v, this.E[i]]), 2)); g.computeVertexNormals(); return g; }
}
/** instanced mesh of all variants. iV = variant, glow */
function variantMesh(geo, cap, opts, heat) {
  const mat = patchLit(new THREE.MeshStandardMaterial({ vertexColors: true, ...opts }), { key: 'fxvar' + heat, vpars: 'attribute vec2 aVE,iV; varying vec2 vEm;', vert: 'if (abs(aVE.x-iV.x)>.5) transformed=vec3(0.); vEm=vec2(aVE.y,iV.y);', frag: 'varying vec2 vEm;', tail: heat ? '{ float h=min(vEm.x,1.)*vEm.y; if (h>.02) outgoingLight+=mix(vec3(.4,.03,.004),vec3(2.7,.95,.16),h*h)*smoothstep(.02,.3,h); }' : 'outgoingLight+=diffuseColor.rgb*vEm.x*(vEm.y*3.2);' });
  const depth = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking }); depth.onBeforeCompile = sh => { sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute vec2 aVE,iV;').replace('#include <begin_vertex>', 'vec3 transformed=abs(aVE.x-iV.x)<.5?position:vec3(0.);'); }; depth.customProgramCacheKey = () => 'fxvard';
  const mesh = new THREE.InstancedMesh(geo, mat, cap), iv = new THREE.InstancedBufferAttribute(new Float32Array(cap * 2), 2); geo.setAttribute('iV', iv); mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(cap * 3).fill(1), 3); mesh.frustumCulled = false; mesh.receiveShadow = mesh.castShadow = true; mesh.customDepthMaterial = depth; mesh.count = 1; mesh.matrixAutoUpdate = false;
  const all = [mesh.instanceMatrix, mesh.instanceColor, iv], ranges = all.map(a => { a.setUsage(THREE.DynamicDrawUsage); return { start: 0, count: 0 }; }), M = mesh.instanceMatrix.array;
  return { mesh, M, C: mesh.instanceColor.array, V: iv.array, cap, n: 0, commit() { let n = this.n; if (!n) { M.fill(0, 0, 16); n = 1; } mesh.count = n; all.forEach((a, i) => { ranges[i].count = n * a.itemSize; a.updateRanges.length = 0; a.updateRanges.push(ranges[i]); a.needsUpdate = true; }); } };
}
const Bx = (w, h, d, ...s) => new THREE.BoxGeometry(w, h, d, ...s), Cy = (a, b, h, n) => new THREE.CylinderGeometry(a, b, h, n, 1), Ic = r => new THREE.IcosahedronGeometry(r, 0), H2 = PI / 2, Z = [H2, 0, 0];
const lump = (s, a) => p => { p.multiplyScalar(1 + a * (sin(p.x * 9.1 + s) * cos(p.z * 7.7 + s * 2) + sin(p.y * 8.3 + s * 3))); };
/** debris, about 1 unit long. 0 bent armour plate, 1 shard, 2 girder, 3 machine block, 4 pipe, 5 wheel, 6 lump of concrete, 7 slab with bars, 8 skin panel with ribs */
export const DEB_HALF = [.08, .06, .1, .2, .14, .14, .3, .12, .06];
export function debrisMesh(cap) {
  const V = new Variants(), edge = p => abs(p.x) > .38 ? .95 : .1, DK = [.36, .37, .4], BR = [1.6, 1.55, 1.45];
  V.add(0, Bx(.95, .1, .62, 3, 1, 1), { em: edge, fn: p => { p.y += .3 * p.x * p.x - .04; if (p.x > .4) p.z *= .6; if (p.x < -.4 && p.z > .2) p.x += .22; } }).add(0, Bx(.42, .08, .14), { pos: [-.05, .06, .1], col: BR });
  V.add(1, new THREE.CylinderGeometry(.5, .44, .1, 3), { scale: [1, 1, .6], em: p => p.x < -.2 ? 1 : .15 });
  V.add(2, Bx(1, .07, .24), { pos: [0, -.08, 0], em: edge }).add(2, Bx(1, .2, .07), { pos: [0, .03, -.08], em: edge, fn: p => { if (p.x > .3) p.y *= .4; } });
  V.add(3, Bx(.8, .5, .6), { fn: lump(1.3, .14), em: p => p.y > .2 ? .5 : .05 }).add(3, Bx(.42, .2, .7), { pos: [.12, .18, 0], col: DK, em: .85 }).add(3, Cy(.12, .12, .3, 6), { pos: [-.3, .3, .05], col: BR });
  V.add(4, Cy(.14, .14, 1, 6), { rot: [0, 0, H2], em: edge }).add(4, Cy(.2, .2, .1, 6), { pos: [-.4, 0, 0], rot: [0, 0, H2], col: DK });
  V.add(5, Cy(.4, .4, .26, 8), { col: [.5, .5, .5] }).add(5, Cy(.2, .2, .3, 6), { col: BR });
  V.add(6, Ic(.5), { fn: lump(2.2, .24), scale: [1, .7, .85], vary: .18 });
  V.add(7, Bx(.9, .2, .66, 2, 1, 1), { fn: p => { p.x += .12 * sin(p.z * 9 + p.y * 7); }, vary: .14 }).add(7, Bx(.5, .03, .03), { pos: [.55, .02, .14], rot: [0, .2, .3], col: [.45, .3, .22] }).add(7, Bx(.46, .03, .03), { pos: [.54, .02, -.16], rot: [0, -.3, -.2], col: [.45, .3, .22] });
  V.add(8, Bx(1, .05, .7, 2, 1, 1), { em: edge, fn: p => { p.y += p.x > .1 ? .12 * p.z : 0; if (p.x > .4) p.z *= .7; } }); for (const x of [-.3, .05]) V.add(8, Bx(.06, .12, .66), { pos: [x, -.06, 0], col: DK });
  return variantMesh(V.build(), cap, { roughness: .75, metalness: .2 }, true);
}
/** missiles, bombs, decoys, pickups in true size, nose +z. 0 own missile, 1 SAM, 2 swarm missile, 3 torpedo, 4 bomb, 5 decoy, 6..9 pickups (repair, missiles, credits, module) */
export const ITEM = { player: 0, sam: 1, swarm: 2, torpedo: 3, bomb: 4, decoy: 5, repair: 6, missiles: 7, credits: 8, module: 9 };
export function itemMesh(cap) {
  const V = new Variants(), L = lin;
  const missile = (v, r, l, body, nose, fin, band) => { V.add(v, Cy(r, r, l * .74, 7), { rot: Z, pos: [0, 0, -l * .1], col: body, em: .06 }).add(v, new THREE.ConeGeometry(r, l * .24, 7), { rot: Z, pos: [0, 0, l * .39], col: nose, em: .12 }).add(v, Cy(r * 1.12, r * 1.12, l * .1, 7), { rot: Z, pos: [0, 0, l * .12], col: band, em: .2 }); V.add(v, Bx(r * 5.4, r * .4, l * .2), { pos: [0, 0, -l * .36], rot: [0, 0, .785], col: fin }).add(v, Bx(r * 5.4, r * .4, l * .2), { pos: [0, 0, -l * .36], rot: [0, 0, -.785], col: fin }).add(v, Bx(r * 3.8, r * .4, l * .12), { pos: [0, 0, l * .02], col: fin }); };
  missile(0, .065, .82, L(0xc4ccd0), L(0x4f6070), L(0x5d7082), L(0xd9762c)); missile(1, .085, 1.0, L(0x7b7462), L(0x9c3b26), L(0x3b3d3a), L(0x9c3b26)); missile(2, .055, .52, L(0x5a5648), L(0xb04a2c), L(0x34352f), L(0xb04a2c)); missile(3, .11, 1.35, L(0x3e444a), L(0x9c3b26), L(0x2b2e32), L(0x8c6a2c));
  V.add(4, Cy(.15, .15, .4, 8), { rot: Z, col: L(0x8f999e) }).add(4, new THREE.ConeGeometry(.15, .2, 8), { rot: Z, pos: [0, 0, .3], col: L(0x4f6070) }).add(4, Cy(.17, .17, .08, 8), { rot: Z, pos: [0, 0, .08], col: L(0xff9a48), em: 1.3 }).add(4, Bx(.46, .04, .16), { pos: [0, 0, -.24], col: L(0x3d4852) }).add(4, Bx(.04, .46, .16), { pos: [0, 0, -.24], col: L(0x3d4852) });
  V.add(5, Cy(.05, .05, .16, 6), { rot: Z, col: L(0xfff0d0), em: 3 });
  const crate = (v, col, band) => { V.add(v, Bx(.62, .42, .46), { col, vary: .05 }); for (const s of [-1, 1]) { V.add(v, Bx(.09, .5, .54), { pos: [s * .24, 0, 0], col: L(0x3a4048) }); V.add(v, Bx(.2, .06, .5), { pos: [0, s * .2, 0], col: L(0x59626a) }); } V.add(v, Bx(.66, .07, .5), { pos: [0, .02, 0], col: band, em: 1.6 }); };
  crate(6, L(0xb4bbb8), L(0x6fe6a0)); for (const s of [1, -1]) V.add(6, Bx(.3, .08, .02), { pos: [0, -.02, .26 * s], col: L(0x9ff5c4), em: 1.6 }).add(6, Bx(.08, .26, .02), { pos: [0, 0, .262 * s], col: L(0x9ff5c4), em: 1.6 }); V.add(6, Bx(.3, .03, .1), { pos: [0, .24, 0], col: L(0x9ff5c4), em: 1.6 }).add(6, Bx(.1, .032, .3), { pos: [0, .24, 0], col: L(0x9ff5c4), em: 1.6 });
  crate(7, L(0x5c6a76), L(0xff9a48)); for (const s of [-1, 1]) V.add(7, Cy(.06, .06, .5, 6), { rot: Z, pos: [s * .1, .27, 0], col: L(0xc4ccd0) }).add(7, new THREE.ConeGeometry(.06, .14, 6), { rot: Z, pos: [s * .1, .27, .32], col: L(0xd9762c), em: .5 });
  crate(8, L(0x8a7a52), L(0xffc868)); V.add(8, Cy(.13, .13, .06, 6), { pos: [0, .25, 0], col: L(0xffd070), em: 1.2 });
  crate(9, L(0x4a5a72), L(0x7cc6ff)); V.add(9, Ic(.15), { pos: [0, .32, 0], col: L(0x9cd8ff), em: 1.8 });
  return variantMesh(V.build(), cap, { roughness: .55, metalness: .15 }, false);
}

/** uniforms common to all effect shaders */
export function fxUniforms(tN) {
  const u = {}; for (const k of ['uChunk', 'uPixel', 'uTime', 'uPlayer', 'uCutV', 'uField', 'uFieldR', 'uSky', 'uGround', 'uSun', 'uSunC', 'uWaterY']) u[k] = uniforms[k];
  const h = new THREE.DataTexture(new Float32Array(281 * 281), 281, 281, THREE.RedFormat, THREE.FloatType); h.needsUpdate = true;
  return Object.assign(u, { tN: { value: tN }, uRes: { value: new THREE.Vector2(960, 540) }, uGrid: { value: new THREE.Vector2() }, uR: { value: RIGHT }, uU: { value: UP }, uH: { value: h }, uLp: { value: Array.from({ length: N_LU }, () => new THREE.Vector4(0, 0, 0, 9)) }, uLc: { value: Array.from({ length: N_LU }, () => new THREE.Vector3()) }, uF: { value: new THREE.Vector3() }, uBox: { value: new THREE.Vector3(46, 14, 44) }, uKind: { value: 0 }, uWind: { value: new THREE.Vector2(1, 0) } });
}
