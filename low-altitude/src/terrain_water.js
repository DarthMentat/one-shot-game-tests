// The water: a flat plane that shows the mirrored scene, the lit bottom in shallow places, waves, foam, rain; and a small GPU ripple simulation around the camera for wakes, rotor wash and hulls.
import { THREE, patchLit, uniforms, clamp } from './shared.js';
import { COMMON } from './terrain_glsl.js';

const FRAG = `${COMMON}
uniform sampler2D tW2,tH,tD,uRefl; uniform mat4 uReflM; uniform vec4 uDR,uSea; uniform vec3 uDeep,uShal,uBg; // uDR: centre xz, 1/size, texel | uSea: swell, small waves, foam, murkiness
float gT=0., gFoam=0., gDep=0.; vec2 gW=vec2(0.);
vec2 swell(vec2 p,out float h){ float t=uTime; p+=(vec2(texture2D(tN,p/97.+t*.0015).r,texture2D(tN,p.yx/83.).r)-.5)*6.; vec2 g=vec2(0.); h=0.;
  vec2 d=vec2(.86,.51); float k=.62,a=1.; for(int i=0;i<5;i++){ float ph=dot(p,d)*k-t*sqrt(k)*1.5+float(i)*1.7; float s=sin(ph); h+=a*s; g+=d*a*cos(ph)*(1.+.5*s); d=vec2(d.x*.79-d.y*.61,d.x*.61+d.y*.79)*(i==1?vec2(1.,-1.):vec2(1.)); k*=1.62; a*=.66; } return g; }
// wind waves: short trains with narrow crests, bent and broken by slow noise
vec2 chop(vec2 p,float am){ float t=uTime; vec4 n=texture2D(tN,p/23.+t*.003), m=texture2D(tN,r1(p)/9.-t*.006); vec2 q=p+(vec2(n.r,texture2D(tN,p.yx/27.+.3).r)-.5)*2.2+(m.r-.5)*.35, g=vec2(0.), d=vec2(.86,.51); float k=2.1,a=.5; for(int i=0;i<6;i++){ float fi=float(i), ph=dot(q,d)*k-t*sqrt(k)*1.7+fi*2.4, s=sin(ph), e=exp(s*1.3-1.3), w=smoothstep(.22,.62,texture2D(tN,p/(17.-fi*1.5)+fi*.17+t*.005).r); g+=d*a*e*cos(ph)*(.25+w); d=i-(i/2)*2==0?vec2(d.x*.45-d.y*.893,d.x*.893+d.y*.45):vec2(d.x*.74+d.y*.673,-d.x*.673+d.y*.74); k*=1.38; a*=.86; } return g*am; }
vec3 waterColor(){
  vec2 p=wPos.xz, uv=(p+140.5)/281.; float t=uTime; gDep=max(0.,uWaterY-texture2D(tH,uv).r); float sd=texture2D(tW2,uv).a*12.-4.; if(max(abs(p.x),abs(p.y))>139.5) gDep=max(gDep,2.);
  vec2 bias=vec2(0.); float C=texture2D(tN,p/43.+t*.004).r, paw=smoothstep(.3,.72,C), calm=smoothstep(.0,1.6,sd);
  float am=uSea.y*mix(.35,1.1,paw)*mix(.5,1.,calm); vec2 g=chop(p,am*.62)+texture2D(tG,r1(p)/6.3-vec2(t*.017,-t*.022)).yx*vec2(.12,-.12)*am; float h=0.; if(uSea.x>0.){ vec2 s=swell(p,h); g+=s*.14*uSea.x*mix(.35,1.,calm); }
  vec2 du=(p-uDR.xy)*uDR.z+.5; vec2 ed=smoothstep(0.,.06,du)*smoothstep(0.,.06,1.-du); float dk=ed.x*ed.y, df=0.; if(dk>0.){ float x=uDR.w; vec4 m=texture2D(tD,du); float l=texture2D(tD,du-vec2(x,0.)).r, r=texture2D(tD,du+vec2(x,0.)).r, u=texture2D(tD,du-vec2(0.,x)).r, d=texture2D(tD,du+vec2(0.,x)).r; g+=clamp(vec2(r-l,d-u)*2.6,-1.1,1.1)*dk; df=m.b*dk; }
  if(uWet>.9) g+=rings(p)*.22; gW=g;
  // foam: broken line along shores and hulls, a second one running in, crests at sea, wakes
  vec4 A=texture2D(tN,p/7.+g*.02), B=texture2D(tN,r1(p)/2.9-t*.006+g*.03); float lace=smoothstep(.42,.05,B.b)*.75+.45*B.a, n=A.r*.6+B.r*.4;
  float pulse=.5+.5*sin(t*.8+A.r*9.+C*14.); float sh=smoothstep(.42+.2*pulse,.04,sd+(n-.5)*.5)*(.45+.55*lace); float run=fract(t*.06+C*2.), r0=mix(1.9,.2,run); sh=max(sh,smoothstep(.13,.02,abs(sd-r0+(n-.5)*1.1))*sin(run*3.14)*lace*.75*smoothstep(.45,.6,C));
  float cap=uSea.x>0.?smoothstep(1.05,2.1,h+(n-.5)*1.7)*smoothstep(.35,.6,A.r)*lace*uSea.x:0.;
  gFoam=clamp(sh*uSea.z+cap*.8+smoothstep(.1,.95,df*(.35+1.1*lace))*1.05,0.,1.);
  gT=exp(-gDep*uSea.w)*(1.-gFoam*.9); vec3 c=mix(uShal,uDeep,smoothstep(0.,1.6,gDep*uSea.w*.55)); c*=1.+(uSea.x>0.?.22*clamp(h,-1.,1.5):0.)+.25*(C-.5); c*=1.-gT*.8; vec3 fc=vec3(.50,.52,.52)*(.75+.35*B.a); c=mix(c,fc,gFoam);
  gN=normalize(vec3(-g.x,1.,-g.y)); gR=mix(.17,.85,gFoam); gFade=mix(.35,1.,edgeFade(wPos)); if(uFar>.5) gFade=1.; return c; }
`;
const TAIL = `{ vec3 R=vec3(.70710678,0.,-.70710678), U=vec3(-.70710678,0.,-.70710678); float nr=dot(wN,R), nu=dot(wN,U); vec4 q=uReflM*vec4(wPos,1.); vec2 u=q.xy/q.w+vec2(nr*.055,nu*.12)*clamp(gDep*1.4,.25,1.); vec3 m=vec3(0.); float sk=0.; for(int i=0;i<3;i++){ vec3 s=texture2D(uRefl,clamp(u+vec2(0.,(float(i)-1.)*.0045*(1.+3.*abs(nu))),.002,.998)).rgb; float b=1.-smoothstep(.0002,.0011,abs(s.r-uBg.r)+abs(s.g-uBg.g)+abs(s.b-uBg.b)); m+=s*(1.-b); sk+=b; } m/=3.; sk/=3.;
  vec3 r=reflect(-uCutV,wN); float el=clamp(r.y,0.,1.); vec3 sky=mix(uSky*.8+uSunC*.06,uSky*.2,smoothstep(.12,.88,el+.05*nr)); sky+=uSunC*.06*pow(max(0.,dot(normalize(r.xz+1e-4),normalize(uSun.xz))),3.)*(1.-el);
  float fr=.17+.83*pow(1.-max(dot(wN,uCutV),0.),3.); vec3 re=(min(m,vec3(6.))+sky*sk)*fr*(1.-gFoam*.85);
  float lit=clamp(dot(reflectedLight.directDiffuse,vec3(1.))/max(1e-4,dot(diffuseColor.rgb*uSunC,vec3(1.))*.796*max(uSun.y,.1)),0.,1.); vec2 sg=normalize(uSun.xz); float gl=dot(gW,-sg)+.1*(texture2D(tN,wPos.xz/1.7+uTime*.05).a-.5); outgoingLight+=uSunC*smoothstep(.34,.6,gl)*.22*lit*(1.-gFoam);
  outgoingLight+=re+lampMap(wPos,vec3(0.,1.,0.))*(.012+.10*smoothstep(.12,.4,abs(nu)+abs(nr)*.5))*(1.-gFoam); outgoingLight*=gFade; diffuseColor.a=gT*gFade; }`;

const DN = 512, DS = 64, STEP = 1 / 60, MAX = 128;
export function createWater(R, tx) {
  const U = { ...tx, tW2: { value: null }, tH: { value: null }, tD: { value: null }, uDR: { value: new THREE.Vector4(0, 0, 1 / DS, 1 / DN) }, uSea: { value: new THREE.Vector4() }, uDeep: { value: new THREE.Color() }, uShal: { value: new THREE.Color() }, uBg: { value: R.scene.background || new THREE.Color(0) } };
  const mat = patchLit(new THREE.MeshStandardMaterial({ color: 0xffffff, transparent: true, depthWrite: true, blending: THREE.CustomBlending, blendEquation: THREE.AddEquation, blendSrc: THREE.OneFactor, blendDst: THREE.SrcAlphaFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor }), { key: 'water', uniforms: U, frag: FRAG, color: 'diffuseColor.rgb=waterColor();', rough: 'roughnessFactor=gR;', normal: 'normal=normalize((viewMatrix*vec4(gN,0.)).xyz);', tail: TAIL });
  const geo = new THREE.PlaneGeometry(900, 900); geo.rotateX(-Math.PI / 2); const mesh = new THREE.Mesh(geo, mat); mesh.receiveShadow = true; mesh.renderOrder = -10;

  // ripple simulation: r = height, g = height one step ago, b = foam. The window follows the camera in whole texels
  const mk = () => new THREE.WebGLRenderTarget(DN, DN, { type: THREE.HalfFloatType, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, depthBuffer: false, generateMipmaps: false }); let A = mk(), B = mk();
  const cam = new THREE.Camera(), s1 = new THREE.Scene(), s2 = new THREE.Scene(), VS = 'varying vec2 v; void main(){ v=uv; gl_Position=vec4(position.xy,0.,1.); }';
  const step = new THREE.ShaderMaterial({ depthTest: false, depthWrite: false, uniforms: { t: { value: null }, o: { value: new THREE.Vector2() }, k: { value: 1 }, run: { value: 1 } }, vertexShader: VS, fragmentShader: `varying vec2 v; uniform sampler2D t; uniform vec2 o; uniform float k,run; void main(){ vec2 u=v+o; const float x=1./${DN}.; vec4 c=texture2D(t,u); vec2 e=step(vec2(0.),u)*step(u,vec2(1.)); if(e.x*e.y<.5||k<.5){ gl_FragColor=vec4(0.); return; } if(run<.5){ gl_FragColor=c; return; }
    vec4 l=texture2D(t,u-vec2(x,0.)), r=texture2D(t,u+vec2(x,0.)), d=texture2D(t,u-vec2(0.,x)), w=texture2D(t,u+vec2(0.,x)); float lap=l.r+r.r+d.r+w.r-4.*c.r; float h=c.r+(c.r-c.g)*.992+lap*.17; h*=.9955; float f=mix(c.b,(l.b+r.b+d.b+w.b)*.25,.05)*.9925; gl_FragColor=vec4(clamp(h,-1.,1.),c.r,min(f,1.6),1.); }` });
  const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), step); quad.frustumCulled = false; s1.add(quad);
  // stamps: centre, half size, direction, height push, foam, hull flag
  const ig = new THREE.InstancedBufferGeometry(); ig.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3)); ig.setIndex([0, 1, 2, 0, 2, 3]); const ia = new THREE.InstancedBufferAttribute(new Float32Array(MAX * 4), 4), ib = new THREE.InstancedBufferAttribute(new Float32Array(MAX * 4), 4), ic = new THREE.InstancedBufferAttribute(new Float32Array(MAX), 1); for (const a of [ia, ib, ic]) a.setUsage(THREE.DynamicDrawUsage); ig.setAttribute('a', ia); ig.setAttribute('b', ib); ig.setAttribute('c', ic); ig.instanceCount = 0;
  const stamp = new THREE.ShaderMaterial({ depthTest: false, depthWrite: false, transparent: true, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, uniforms: { r: { value: U.uDR.value } }, vertexShader: 'attribute vec4 a,b; attribute float c; uniform vec4 r; varying vec2 q; varying vec4 vb; varying float vc; varying vec2 sz; void main(){ q=position.xy; vb=b; vc=c; sz=a.zw; vec2 l=q*a.zw, d=b.xy, p=a.xy+vec2(d.y,-d.x)*l.x+d*l.y; gl_Position=vec4((p-r.xy)*r.z*2.,0.,1.); }',
    fragmentShader: 'varying vec2 q,sz; varying vec4 vb; varying float vc; void main(){ if(vc>.5){ vec2 l=abs(q)*sz; vec2 h=sz-.5; float n=q.y>0.?pow(q.y,3.):0.; h.x*=1.-.75*n; float d=length(max(l-h,0.))+min(max(l.x-h.x,l.y-h.y),0.); float f=smoothstep(.42,.05,abs(d-.02)); gl_FragColor=vec4(0.,0.,f*vb.w,0.); } else { float d=1.-dot(q,q); if(d<=0.) discard; d*=d; gl_FragColor=vec4(vb.z*d,0.,vb.w*d,0.); } }' });
  const sm = new THREE.Mesh(ig, stamp); sm.frustumCulled = false; s2.add(sm);
  let n = 0, cx = 0, cz = 0, acc = 0, fresh = true, active = 0;
  const put = (x, z, hx, hz, dx, dz, h, f, hull) => { if (n >= MAX || Math.abs(x - cx) > DS * .6 || Math.abs(z - cz) > DS * .6) return; const i = n * 4, p = ia.array, q = ib.array; p[i] = x; p[i + 1] = z; p[i + 2] = hx; p[i + 3] = hz; q[i] = dx; q[i + 1] = dz; q[i + 2] = h; q[i + 3] = f; ic.array[n++] = hull; active = 12; };
  let wet = null, wy = 0;
  return {
    mesh,
    set(L, P, maps) {
      wet = L; wy = L.waterY; mesh.position.y = wy; U.tW2.value = maps.tW2; U.tH.value = maps.tH; U.uDeep.value.set(L.def.water).multiplyScalar(1.75); U.uShal.value.set(P.shallow).multiplyScalar(.55); const sea = L.def.theme === 'sea'; U.uSea.value.set(sea ? 1 : L.def.theme === 'port' ? .22 : 0, sea ? 1.25 : L.def.theme === 'desert' || L.def.theme === 'snow' ? .6 : .85, P.foam, P.murk); fresh = true; n = 0; active = 0; acc = 0;
    },
    clear() { wet = null; n = 0; },
    disturb(x, z, s = 1, r = 1) { if (!wet || wet.h(x, z) > wy) return; r = Math.max(.3, r); put(x, z, r, r, 0, 1, -.05 * s, .022 * s, 0); },
    wake(x, z, dx, dz, s = 1) { if (!wet || wet.h(x, z) > wy) return; const l = Math.hypot(dx, dz) || 1; dx /= l; dz /= l; const w = .28 + .3 * s; put(x, z, w, w * 1.7, dx, dz, -.055 * s, .11 * s, 0); },
    update(dt, sim) {
      if (!wet) return; const T = DS / DN, nx = Math.round(R.focus.x / T) * T, nz = Math.round(R.focus.z / T) * T; let ox = (nx - cx) / DS, oz = (nz - cz) / DS; const moved = ox || oz; cx = nx; cz = nz; U.uDR.value.x = cx; U.uDR.value.y = cz;
      if (sim && sim.units && dt > 0) for (const e of sim.units) { const c = e.cat; if (!c || c.group !== 'NAVAL' || e.sunk) continue; const r = c.d * .5 + 2; if (Math.abs(e.x - cx) > DS / 2 + r || Math.abs(e.z - cz) > DS / 2 + r) continue; const h = c.hulls[0], s = Math.sin(e.yaw), k = Math.cos(e.yaw); put(e.x + h[2] * s, e.z + h[2] * k, h[3] + .5, h[5] + .5, s, k, 0, dt * (.35 + .75 * clamp(Math.abs(e.speed || 0) / 2, 0, 1)), 1); }
      if (!active && !fresh) { n = 0; return; } active = Math.max(0, active - dt);
      acc = Math.min(acc + dt, STEP * 3); let runs = Math.floor(acc / STEP); acc -= runs * STEP; const r = R.renderer, old = r.getRenderTarget(), ac = r.autoClear; r.autoClear = false; step.uniforms.k.value = fresh ? 0 : 1; if (!runs) { if (moved || fresh) { step.uniforms.run.value = 0; runs = 1; } } else step.uniforms.run.value = 1;
      for (let i = 0; i < runs; i++) { step.uniforms.t.value = A.texture; step.uniforms.o.value.set(ox, oz); ox = oz = 0; r.setRenderTarget(B); r.render(s1, cam); step.uniforms.k.value = 1; const q = A; A = B; B = q; }
      if (n) { ig.instanceCount = n; for (const a of [ia, ib, ic]) { a.clearUpdateRanges(); a.addUpdateRange(0, n * a.itemSize); a.needsUpdate = true; } r.setRenderTarget(A); r.render(s2, cam); n = 0; }
      U.tD.value = A.texture; r.autoClear = ac; r.setRenderTarget(old); fresh = false;
    },
  };
}
