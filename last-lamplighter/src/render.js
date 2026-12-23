// Renderer, camera, light rig, post pipeline. The lantern owns a shadow-casting light, the nearest lamps share the others, and every other burning lamp keeps shining through the light map (uField).
import { THREE, uniforms, CAM_V, VIEW_H, clamp, damp, lerp, smooth, angDiff } from './shared.js';

const FSQ = `varying vec2 vUv; void main(){ vUv=uv; gl_Position=vec4(position.xy,0.,1.); }`;
const N_SHADOW = 4, N_PLAIN = 9, N_FLASH = 2, N_SPOT = 2;

export function createRender(canvas) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance', stencil: false });
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.toneMapping = THREE.NoToneMapping; renderer.outputColorSpace = THREE.LinearSRGBColorSpace;
  renderer.shadowMap.autoUpdate = true; renderer.autoClear = true; renderer.info.autoReset = false;
  const scene = new THREE.Scene(); scene.background = new THREE.Color(0x05070b);
  const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 1, 120);
  camera.up.set(0, 1, 0);
  const right = new THREE.Vector3(1, 0, -1).normalize(), up = new THREE.Vector3().crossVectors(CAM_V, right).normalize();

  // ---------- lights ----------
  const hemi = new THREE.HemisphereLight(0x6d86ad, 0x20242e, .6); scene.add(hemi);
  const moon = new THREE.DirectionalLight(0x9db8e8, .5); moon.castShadow = true; moon.shadow.mapSize.set(3072, 3072); { const c = moon.shadow.camera; c.left = c.bottom = -27; c.right = c.top = 27; c.near = 1; c.far = 95; } moon.shadow.bias = -.0012; moon.shadow.normalBias = .05; moon.shadow.radius = 1.6; scene.add(moon, moon.target);
  const MOON0 = new THREE.Vector3(.8, 1.3, .22).normalize(), MOON = MOON0.clone(), mR = new THREE.Vector3(), mU = new THREE.Vector3(), Y = new THREE.Vector3(0, 1, 0), aim = () => { mR.crossVectors(Y, MOON).normalize(); mU.crossVectors(MOON, mR); }; aim();
  const NIGHT = { sky: new THREE.Color(), ground: new THREE.Color(), moon: new THREE.Color(), hemi: 1 }, DAWN = [new THREE.Color(0x7c86c0), new THREE.Color(0xa49cc4), new THREE.Color(0xa6bbe0)], DGROUND = new THREE.Color(0x565266), SUN = [new THREE.Color(0xff6238), new THREE.Color(0xffa066), new THREE.Color(0xffcf98)], tc = new THREE.Color(), tv = new THREE.Vector3();
  const slots = [];
  for (let i = 0; i < N_SHADOW + N_PLAIN; i++) {
    const L = new THREE.PointLight(0xffffff, 0, 10, 1.25); const sh = i < N_SHADOW;
    if (sh) { L.castShadow = true; L.shadow.mapSize.set(512, 512); L.shadow.camera.near = .15; L.shadow.camera.far = 13; L.shadow.bias = -.005; L.shadow.normalBias = .04; L.shadow.radius = 2.5; L.shadow.autoUpdate = false; L.shadow.needsUpdate = true; }
    scene.add(L); slots.push({ L, sh, lamp: null, k: 0 });
  }
  const spots = []; for (let i = 0; i < N_SPOT; i++) { const L = new THREE.SpotLight(0xffffff, 0, 20, .4, .5, 1); if (i === 0) { L.castShadow = true; L.shadow.mapSize.set(1024, 1024); L.shadow.camera.near = .4; L.shadow.bias = -.003; L.shadow.normalBias = .04; } scene.add(L, L.target); spots.push({ L, lamp: null, k: 0 }); }
  // the light map
  let fTex = null, fData = null, fW = null, field = null, fVer = -1, fDirty = false; const blank = new THREE.DataTexture(new Uint8Array(4), 1, 1, THREE.RGFormat); blank.needsUpdate = true; uniforms.uField.value = blank;
  const addW = (l, k) => { const s = field.spot(l, l.beam ? l.beam.side : 0); for (let j = 0; j < s.n; j++) { const gj = s.j0 + j; if (gj < 0 || gj >= field.nz) continue; for (let i = 0; i < s.n; i++) { const q = s.v[i + j * s.n], gi = s.i0 + i; if (q && gi >= 0 && gi < field.nx) fW[gi + gj * field.nx] += q * k; } } fDirty = true; };
  const flashes = []; for (let i = 0; i < N_FLASH; i++) { const L = new THREE.PointLight(0xffffff, 0, 7, 1.8); scene.add(L); flashes.push({ L, t: 0, d: 1, i: 0 }); }
  let shadowTick = 0, exposure = 1;

  const rig = {
    moonI: .5, dawn: 0, pale: 1,
    hemi, moon, slots, spots,
    setTheme(def) { hemi.color.set(def.amb[0]); hemi.groundColor.set(def.amb[1]); hemi.intensity = def.amb[2] * 2.65; moon.color.set(def.cold).lerp(new THREE.Color(0xb4c6ea), .7); rig.moonI = def.moon * 1.7 + .38; moon.intensity = rig.moonI; slots.forEach(s => { s.lamp = null; s.k = 0; s.L.intensity = 0; }); spots.forEach(s => { s.lamp = null; s.k = 0; s.L.intensity = 0; }); NIGHT.sky.copy(hemi.color); NIGHT.ground.copy(hemi.groundColor); NIGHT.moon.copy(moon.color); NIGHT.hemi = hemi.intensity; NIGHT.lamp = def.lamp; uniforms.uFieldC.value.set(def.lamp); MOON.copy(MOON0); aim(); rig._d = -1; },
    /** the light field of the district (light.js): what is safe is also what looks lit */
    setField(f, lamps = []) { for (const l of lamps) l._w = 0; field = f; fTex?.dispose(); if (!f) { uniforms.uField.value = blank; return; } fData = new Uint8Array(f.nx * f.nz * 2); fW = new Float32Array(f.nx * f.nz); fTex = new THREE.DataTexture(fData, f.nx, f.nz, THREE.RGFormat); fTex.minFilter = fTex.magFilter = THREE.LinearFilter; fTex.unpackAlignment = 1; uniforms.uField.value = fTex; uniforms.uFieldR.value.set(f.x0, f.z0, 1 / (f.nx * .5), 1 / (f.nz * .5)); fVer = -1; fDirty = true; },
    /** sunrise: k 0 = night .. 1 = morning. The sun comes up over the open side of the summit (screen left), W = mirrored district */
    setDawn(k, W) {
      if (k === rig._d) return; rig._d = k; rig.dawn = k; rig.pale = 1 - .6 * smooth(.6, 1, k); uniforms.uFieldC.value.set(NIGHT.lamp).multiplyScalar(rig.pale); /* lamplight gives way to daylight */ const a = smooth(0, .45, k), b = smooth(.4, 1, k), s = smooth(.3, .8, k); tc.copy(DAWN[0]).lerp(DAWN[1], b).lerp(DAWN[2], smooth(.8, 1, k) * .6); hemi.color.copy(NIGHT.sky).lerp(tc, a); hemi.groundColor.copy(NIGHT.ground).lerp(DGROUND, b); hemi.intensity = lerp(NIGHT.hemi, 2.1, b);
      const down = smooth(.12, .3, k); if (k < .3) { moon.color.copy(NIGHT.moon); moon.intensity = rig.moonI * (1 - down); MOON.copy(MOON0); } else { tv.set(W ? .5 : -.84, lerp(.2, 1.02, s), W ? -.84 : .5).normalize(); MOON.copy(tv); moon.color.copy(SUN[0]).lerp(SUN[1], smooth(.3, .65, k)).lerp(SUN[2], smooth(.65, 1, k)); moon.intensity = 6.4 * smooth(.3, .7, k); } aim();
    },
    /** transient light (sparks, impacts, electricity) */
    flash(x, y, z, color, intensity = 20, dur = .15) { const s = flashes.reduce((a, b) => (a.t / a.d < b.t / b.d ? a : b)); s.L.position.set(x, y, z); s.L.color.set(color); s.i = intensity; s.t = s.d = dur; },
    /** assign level lamps to the fixed pool. lamp: {x,y,z,color,intensity,range,flicker 0..1,seed,shadow:bool, on 0..1, level:(mutable output 0..1.2 current brightness)}. Lamps may move and change color/intensity: every value is read each frame */
    /** lamp.main = the lantern (own light, shadows every frame). lamp.dir {x,y,z} = a beam (spot light, angle .4 unless given); level lamps with .beam become one here */
    update(dt, t, lamps, fx, fz) {
      const pale = rig.pale;
      for (const l of lamps) {
        const s = l.seed || 0; let b = 1;
        if (l.flicker > 0) {
          if (l.kind === 'fire' || l.kind === 'stove') b = 1 - .28 * l.flicker * (.5 + .5 * Math.sin(t * 9.7 + s) * Math.sin(t * 5.3 + s * 2)) - .12 * l.flicker * Math.sin(t * 23 + s * 3);
          else { const n = Math.sin(t * 1.7 + s * 5) + Math.sin(t * 2.9 + s * 11) + Math.sin(t * .63 + s * 3); if (n > 2.35 - l.flicker) b = (Math.sin(t * 47 + s) + Math.sin(t * 31 + s * 2) > -.2 ? 1 : 1 - .75 * l.flicker); b *= 1 - .05 * Math.sin(t * 11 + s); }
        }
        l.level = b * (l.on ?? 1) * (l.main ? 1 : pale); l._d = Math.hypot(l.x - fx, l.z - fz);
      }
      for (const l of lamps) if (l.beam) { const D = l.beam.dirs, q = smooth(0, 1, (l.turnT ?? 9) / .9), a = D[l.beam.side], b = D[1 - l.beam.side], w = b + angDiff(b, a) * q; l.dir ||= { x: 0, y: -.32, z: 0 }; l.dir.x = Math.sin(w); l.dir.z = Math.cos(w); }
      const beams = lamps.filter(l => l.dir && l._d < 34 && l.level > .02).sort((a, b) => a._d - b._d).slice(0, N_SPOT); for (const s of spots) { if (s.lamp && !beams.includes(s.lamp)) { s.k -= dt * 5; if (s.k <= 0) s.lamp = null; } if (!s.lamp) { const l = beams.find(l => !spots.some(o => o.lamp === l)); if (l) { s.lamp = l; s.k = 0; } } const l = s.lamp; if (!l) { s.L.intensity = 0; continue; } s.k = Math.min(1, s.k + dt * 5); s.L.position.set(l.x, l.y, l.z); s.L.target.position.set(l.x + l.dir.x * 8, l.y + l.dir.y * 8, l.z + l.dir.z * 8); s.L.color.set(l.color); s.L.angle = l.angle || .42; s.L.penumbra = l.penumbra ?? .5; s.L.distance = l.reach || l.range * 1.7; s.L.intensity = (l.beamI || l.intensity * 3) * l.level * s.k; }
      const main = lamps.find(l => l.main), near = lamps.filter(l => l._d < 31 && l.level > .02 && l !== main && !l.beam && !l.beamOnly).sort((a, b) => a._d - b._d);
      const wantS = near.filter(l => l.shadow).slice(0, N_SHADOW - 1), sSet = new Set(wantS);
      const wantP = near.filter(l => !sSet.has(l)).slice(0, N_PLAIN), pSet = new Set(wantP);
      { const s = slots[0]; if (s.lamp !== main) { s.lamp = main || null; s.k = 1; } if (main) s.fresh = true; }
      for (const s of slots) { if (s === slots[0]) continue; const set = s.sh ? sSet : pSet; if (s.lamp && set.has(s.lamp)) { set.delete(s.lamp); s.k = Math.min(1, s.k + dt * 5); } else if (s.lamp) { s.k -= dt * 5; if (s.k <= 0) { s.k = 0; s.lamp = null; } } }
      for (const s of slots) if (!s.lamp && s !== slots[0]) { const set = s.sh ? sSet : pSet; const l = set.values().next().value; if (l) { set.delete(l); s.lamp = l; s.k = l.id != null || l._d > 13 ? .01 : .3; if (s.sh) s.fresh = true; } }
      for (const s of slots) { const l = s.lamp; if (!l) { s.L.intensity = 0; continue; } s.L.position.set(l.x, l.y, l.z); s.L.color.set(l.color); s.L.distance = l.range; s.L.intensity = l.intensity * l.level * s.k; if (s.fresh) { s.L.shadow.needsUpdate = true; s.fresh = false; } }
      { const step = 54 / 3072 * 4, a = Math.round((fx * mR.x + fz * mR.z) / step) * step, b = Math.round((fx * mU.x + fz * mU.z) / step) * step, d = fx * MOON.x + fz * MOON.z; moon.target.position.set(0, 0, 0).addScaledVector(mR, a).addScaledVector(mU, b).addScaledVector(MOON, d); moon.position.copy(moon.target.position).addScaledVector(MOON, 45); }
      for (let i = 0; i < rig.lampShadows; i++) { const s = slots[1 + shadowTick++ % (N_SHADOW - 1)]; if (s.lamp) s.L.shadow.needsUpdate = true; }
      if (field) { // lamps without a real light shine through the map
        for (const s of slots) if (s.lamp) s.lamp._s = s.k; for (const l of lamps) { if (l.id == null || !l.power) { l._s = 0; continue; } const w = l.beam ? 0 : (l.on ?? 1) * (1 - (l._s || 0)), h = l._w || 0; l._s = 0; if (Math.abs(w - h) > .04 || w !== h && (w === 0 || w === 1)) { addW(l, w - h); l._w = w; } }
        if (fDirty || fVer !== field.version) { fVer = field.version; fDirty = false; const S = field.S; for (let i = 0, j = 0; i < S.length; i++) { const a = S[i] * 127.5, b = fW[i] * 127.5; fData[j++] = a > 255 ? 255 : a < 0 ? 0 : a; fData[j++] = b > 255 ? 255 : b < 0 ? 0 : b; } fTex.needsUpdate = true; } }
      for (const f of flashes) { if (f.t > 0) { f.t = Math.max(0, f.t - dt); } f.L.intensity = f.i * (f.t / f.d) ** 2; }
    },
    lampShadows: 1, // cube shadow refreshes per frame besides the lantern
  };

  // ---------- post ----------
  const mkRT = (type, depth) => { const rt = new THREE.WebGLRenderTarget(4, 4, { type, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, depthBuffer: depth, generateMipmaps: false }); if (depth) { rt.depthTexture = new THREE.DepthTexture(4, 4, THREE.UnsignedIntType); rt.depthTexture.minFilter = rt.depthTexture.magFilter = THREE.NearestFilter; } return rt; };
  const rtScene = mkRT(THREE.HalfFloatType, true), rtLow = mkRT(THREE.UnsignedByteType, false); rtLow.texture.minFilter = rtLow.texture.magFilter = THREE.LinearFilter;
  const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2)), qScene = new THREE.Scene(), qCam = new THREE.Camera(); quad.frustumCulled = false; qScene.add(quad);
  const matGrade = new THREE.ShaderMaterial({
    depthTest: false, depthWrite: false, vertexShader: FSQ,
    uniforms: { tC: { value: rtScene.texture }, tD: { value: rtScene.depthTexture }, uRes: { value: new THREE.Vector2() }, uPx: { value: .03 }, uRange: { value: 119 }, uExp: { value: 1 }, uSat: { value: 1 } },
    fragmentShader: `varying vec2 vUv; uniform sampler2D tC,tD; uniform vec2 uRes; uniform float uPx,uRange,uExp,uSat;
      float D(vec2 o){ return texture2D(tD,(gl_FragCoord.xy+o)/uRes).x*uRange; }
      vec3 aces(vec3 x){ return clamp((x*(2.51*x+.03))/(x*(2.43*x+.59)+.14),0.,1.); }
      void main(){
        vec3 c = texture2D(tC,gl_FragCoord.xy/uRes).rgb;
        float d = D(vec2(0.)); 
        if (d < uRange*.995) {
          float l=D(vec2(-1,0)), r=D(vec2(1,0)), u=D(vec2(0,1)), b=D(vec2(0,-1));
          vec2 g = vec2(abs(l-d)<abs(r-d)? d-l : r-d, abs(b-d)<abs(u-d)? d-b : u-d);
          vec3 n = normalize(vec3(g/uPx,1.)); // view space, +z toward camera (depth grows away)
          float ao=0.; float rot = fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))))*6.2832;
          for(int i=0;i<10;i++){ float a=rot+float(i)*2.39996, rr=.12+.62*sqrt((float(i)+.5)/10.); vec2 o=vec2(cos(a),sin(a))*rr; float dd=D(floor(o/uPx+.5)); vec3 v=vec3(o,d-dd); float q=dot(v,v); ao+=max(0.,dot(v,n)-.03)/(q+.08)*step(q,1.6); }
          ao = clamp(1.-ao*.085,0.,1.); c *= mix(1.,ao,.8);
          float sil = max(max(l-d,r-d),max(u-d,b-d)); float inn = max(max(d-l,d-r),max(d-u,d-b));
          c *= 1.-.38*smoothstep(.35,.9,inn);           // dark contact line behind silhouettes
          c *= 1.+.22*smoothstep(.3,.8,sil)*step(sil,60.); // faint lit silhouette edge
        }
        c *= uExp;
        float L = dot(c,vec3(.2126,.7152,.0722));
        c = mix(c, vec3(L)*vec3(.80,.95,1.22), .42*(1.-smoothstep(.0,.16,L)));  // shadows: desaturated blue-grey
        c = mix(vec3(L), c, uSat);
        c = aces(c*.92);
        c = pow(c, vec3(1./2.2));
        c = mix(c, c*c*(3.-2.*c), .28);
        gl_FragColor = vec4(c, clamp(d/uRange,0.,1.));
      }` });
  const matOut = new THREE.ShaderMaterial({
    depthTest: false, depthWrite: false, vertexShader: FSQ,
    uniforms: { tC: { value: rtLow.texture }, uLow: { value: new THREE.Vector2() }, uScale: { value: 2 }, uSub: { value: new THREE.Vector2() }, uGrid: { value: new THREE.Vector2() }, uT: { value: 0 }, uFade: { value: 0 }, uHurt: { value: 0 }, uFocus: { value: .5 }, uAspect: { value: 1.7 } },
    fragmentShader: `varying vec2 vUv; uniform sampler2D tC; uniform vec2 uLow,uSub,uGrid; uniform float uScale,uT,uFade,uHurt,uFocus,uAspect;
      float bayer(vec2 p){ p=mod(floor(p),8.); float r=0.,m=32.; for(int i=0;i<3;i++){ vec2 q=mod(p,2.); r+=m*(q.x==q.y? (q.x>.5?1.:0.) : (q.y>.5?3.:2.)); p=floor(p*.5); m*=.25; } return (r+.5)/64.*1.0; }
      vec4 tap(vec2 p){ vec2 t=p-.5,i=floor(t),f=fract(t); f=clamp((f-.5)*uScale+.5,0.,1.); return texture2D(tC,(i+f+.5)/uLow); }
      float hash(vec2 p){ vec3 q=fract(vec3(p.xyx)*.1031); q+=dot(q,q.yzx+33.33); return fract((q.x+q.y)*q.z); }
      void main(){
        vec2 p = vUv*(uLow-2.)+1.+uSub; vec4 s = tap(p); vec3 c=s.rgb;
        float e = max(smoothstep(.36,.54,vUv.y-uFocus), smoothstep(.36,.54,uFocus-vUv.y));   // sharp band, soft top/bottom edges only
        float coc = e*(uLow.y/540.)*6.5;
        if (coc>.4){ vec3 a=c; float w=1.; for(int i=0;i<18;i++){ float an=float(i)*2.39996, r=sqrt((float(i)+.5)/18.)*coc; vec4 q=texture2D(tC,(p+vec2(cos(an),sin(an))*r)/uLow); float k=1.-smoothstep(.02,.06,abs(q.a-s.a)); k=max(k,.12); a+=q.rgb*k; w+=k; } c=a/w; }
        float B = bayer(floor(p)+uGrid)-.5;
        const float LV=30.; c = floor(c*LV + .5 + B*.85)/LV;
        vec2 v=(vUv-.5)*vec2(min(uAspect,1.9)/1.6,1.); c *= 1.-.62*smoothstep(.3,.86,length(v));
        c += (hash(floor(vUv*uLow*uScale*.5)+fract(uT)*91.7)-.5)*.022;
        c = mix(c, vec3(dot(c,vec3(.3,.5,.2)))*vec3(.42,.5,.66), uHurt*smoothstep(.25,.75,length(v)));
        c *= 1.-uFade;
        gl_FragColor = vec4(c,1.);
      }` });

  // ---------- size + camera ----------
  const focus = new THREE.Vector3(); let shakeA = 0, shakeT = 0, lowW = 4, lowH = 4, texel = .03, viewH = VIEW_H, resScale = 1, zoom = 1, asp = 1.7;
  const frameCam = () => { viewH = VIEW_H * zoom * (asp < 1.25 ? Math.min(1.7, 1.25 / asp) : 1); texel = viewH / (lowH - 2); camera.top = lowH * texel / 2; camera.bottom = -camera.top; camera.right = lowW * texel / 2; camera.left = -camera.right; camera.updateProjectionMatrix(); matGrade.uniforms.uPx.value = texel; };
  const api = {
    THREE, renderer, scene, camera, rig, focus, canvas,
    resize() {
      const w = Math.max(64, innerWidth), h = Math.max(64, innerHeight), dpr = Math.min(devicePixelRatio || 1, 2);
      renderer.setPixelRatio(dpr); renderer.setSize(w, h, false); const H = Math.round(h * dpr);
      const target = clamp(H / 2, 460, 720) * resScale; const k = Math.max(1, H / target);
      lowH = Math.round(H / k) + 2; lowW = Math.round(w * dpr / k) + 2; // 1px gutter each side for sub-pixel scroll
      asp = w / h; rtScene.setSize(lowW, lowH); rtLow.setSize(lowW, lowH);
      frameCam(); matGrade.uniforms.uRes.value.set(lowW, lowH); matOut.uniforms.uLow.value.set(lowW, lowH); matOut.uniforms.uScale.value = k; matOut.uniforms.uAspect.value = asp;
    },
    setResScale(s) { if (s !== resScale) { resScale = s; api.resize(); } },
    get resScale() { return resScale; },
    /** 1 = normal, more = the camera pulls back */
    set zoom(v) { if (Math.abs(v - zoom) > 1e-4) { zoom = v; frameCam(); } }, get zoom() { return zoom; },
    shake(a) { shakeA = Math.min(.5, Math.max(shakeA, a)); },
    set fade(v) { matOut.uniforms.uFade.value = clamp(v, 0, 1); }, set hurt(v) { matOut.uniforms.uHurt.value = clamp(v, 0, 1); },
    set band(v) { matOut.uniforms.uFocus.value = clamp(v, .34, .66); }, set exposure(v) { exposure = v; }, get texel() { return texel; }, right, up,
    /** world -> CSS px */
    project(x, y, z, out = { x: 0, y: 0 }) { const v = new THREE.Vector3(x, y, z).project(camera); out.x = (v.x * .5 + .5) * innerWidth; out.y = (-v.y * .5 + .5) * innerHeight; return out; },
    render(dt, t) {
      uniforms.uTime.value = t; shakeT += dt; shakeA = damp(shakeA, 0, 9, dt);
      let r = focus.dot(right) + shakeA * Math.sin(shakeT * 71) * .8, u = focus.dot(up) + shakeA * Math.sin(shakeT * 59 + 1.3) * .8, v = focus.dot(CAM_V);
      const ri = Math.round(r / texel), ui = Math.round(u / texel);
      matOut.uniforms.uSub.value.set(clamp(r / texel - ri, -.5, .5), clamp(u / texel - ui, -.5, .5)); matOut.uniforms.uGrid.value.set(((ri % 8) + 8) % 8, ((ui % 8) + 8) % 8);
      camera.position.set(0, 0, 0).addScaledVector(right, ri * texel).addScaledVector(up, ui * texel).addScaledVector(CAM_V, v + 55);
      camera.lookAt(camera.position.x - CAM_V.x, camera.position.y - CAM_V.y, camera.position.z - CAM_V.z); camera.updateMatrixWorld();
      matGrade.uniforms.uExp.value = exposure; matOut.uniforms.uT.value = t % 10;
      renderer.info.reset();
      renderer.setRenderTarget(rtScene); renderer.render(scene, camera);
      quad.material = matGrade; renderer.setRenderTarget(rtLow); renderer.render(qScene, qCam);
      quad.material = matOut; renderer.setRenderTarget(null); renderer.render(qScene, qCam);
    },
  };
  api.resize(); return api;
}
