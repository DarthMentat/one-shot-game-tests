// Renderer, camera, light rig, reflection pass, post pipeline. Sun or moon with a sharp shadow map; the nearest lamps get real lights (a few with shadows), all others shine through a colour map over the battlefield; engines, fires and explosions share a small pool of moving lights.
import { THREE, uniforms, CAM_V, VIEW_H, HALF, clamp, damp, smooth } from './shared.js';
import { LAMPS } from './data.js';

const FSQ = `varying vec2 vUv; void main(){ vUv=uv; gl_Position=vec4(position.xy,0.,1.); }`;
const N_SHADOW = 3, N_PLAIN = 8, N_DYN = 7, N_SPOT = 2, FN = 280, SUN_BOX = 66;

export function createRender(canvas) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance', stencil: false });
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFShadowMap; renderer.shadowMap.autoUpdate = false;
  renderer.toneMapping = THREE.NoToneMapping; renderer.outputColorSpace = THREE.LinearSRGBColorSpace; renderer.info.autoReset = false;
  const scene = new THREE.Scene(); scene.background = new THREE.Color(0x05070b);
  const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 1, 180);
  const right = new THREE.Vector3(1, 0, -1).normalize(), up = new THREE.Vector3().crossVectors(CAM_V, right).normalize();

  // ---------- lights ----------
  const hemi = new THREE.HemisphereLight(0x6d86ad, 0x20242e, .6); scene.add(hemi);
  const sun = new THREE.DirectionalLight(0xffffff, 1); sun.castShadow = true; sun.shadow.mapSize.set(4096, 4096); { const c = sun.shadow.camera; c.left = c.bottom = -SUN_BOX / 2; c.right = c.top = SUN_BOX / 2; c.near = 1; c.far = 130; } sun.shadow.bias = -.0008; sun.shadow.normalBias = .035; sun.shadow.radius = 1.4; scene.add(sun, sun.target);
  const S = new THREE.Vector3(0, 1, 0), sR = new THREE.Vector3(1, 0, 0), sU = new THREE.Vector3(), Y = new THREE.Vector3(0, 1, 0), aim = () => { S.normalize(); sR.crossVectors(Y, S).normalize(); sU.crossVectors(S, sR); uniforms.uSun.value.copy(S); };
  const slots = [];
  for (let i = 0; i < N_SHADOW + N_PLAIN; i++) { const L = new THREE.PointLight(0xffffff, 0, 10, 1.3), sh = i < N_SHADOW; if (sh) { L.castShadow = true; L.shadow.mapSize.set(512, 512); L.shadow.camera.near = .2; L.shadow.camera.far = 14; L.shadow.bias = -.005; L.shadow.normalBias = .05; L.shadow.radius = 2; L.shadow.autoUpdate = false; } scene.add(L); slots.push({ L, sh, lamp: null, k: 0 }); }
  const dyns = []; for (let i = 0; i < N_DYN; i++) { const L = new THREE.PointLight(0xffffff, 0, 10, 1.4); scene.add(L); dyns.push(L); }
  const spots = []; for (let i = 0; i < N_SPOT; i++) { const L = new THREE.SpotLight(0xffffff, 0, 34, .16, .45, .6); if (!i) { L.castShadow = true; L.shadow.mapSize.set(1024, 1024); L.shadow.camera.near = .6; L.shadow.bias = -.003; L.shadow.normalBias = .05; } scene.add(L, L.target); spots.push(L); }
  // the lamp map: FN x FN texels over the battlefield, rgb = sqrt(light / 4)
  const fW = new Float32Array(FN * FN * 3), fData = new Uint8Array(FN * FN * 4), fTex = new THREE.DataTexture(fData, FN, FN, THREE.RGBAFormat); fTex.minFilter = fTex.magFilter = THREE.LinearFilter; uniforms.uField.value = fTex; uniforms.uFieldR.value.set(-FN / 2, -FN / 2, 1 / FN, 1 / FN); let fDirty = null;
  const addLamp = (l, w) => { const R = l.range * 1.05, i0 = Math.max(0, Math.floor(l.x - R + FN / 2)), i1 = Math.min(FN - 1, Math.ceil(l.x + R + FN / 2)), j0 = Math.max(0, Math.floor(l.z - R + FN / 2)), j1 = Math.min(FN - 1, Math.ceil(l.z + R + FN / 2)), h = l.h ?? 2.5, k = w * l.i * .3;
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) { const dx = i + .5 - FN / 2 - l.x, dz = j + .5 - FN / 2 - l.z, d2 = dx * dx + dz * dz + h * h, d = Math.sqrt(d2), f = Math.max(0, 1 - (d / l.range) ** 4), q = k * f * f / Math.pow(d, 1.3) * (h / d * .8 + .2), o = (i + j * FN) * 3; fW[o] += l.c.r * q; fW[o + 1] += l.c.g * q; fW[o + 2] += l.c.b * q; }
    if (!fDirty) fDirty = [i0, i1, j0, j1]; else { fDirty[0] = Math.min(fDirty[0], i0); fDirty[1] = Math.max(fDirty[1], i1); fDirty[2] = Math.min(fDirty[2], j0); fDirty[3] = Math.max(fDirty[3], j1); } };
  const flushField = () => { if (!fDirty) return; const [a, b, c, d] = fDirty; for (let j = c; j <= d; j++) for (let i = a; i <= b; i++) { const o = (i + j * FN) * 3, q = (i + j * FN) * 4; for (let k = 0; k < 3; k++) { const v = fW[o + k]; fData[q + k] = v <= 0 ? 0 : Math.min(255, Math.sqrt(v * .25) * 255); } fData[q + 3] = 255; } fTex.needsUpdate = true; fDirty = null; };
  let shadowTick = 0, exposure = 1, lamps = [], sunI = 1, hemiI = 1;

  const rig = {
    hemi, sun, sunDir: S, dyn: [], beams: [], lampShadows: 1,
    /** LEVELS entry -> sun, sky, exposure */
    setTheme(d) {
      S.set(...d.sun.dir); aim(); sun.color.set(d.sun.color); sun.intensity = sunI = d.sun.i; hemi.color.set(d.sky); hemi.groundColor.set(d.bounce); hemi.intensity = hemiI = d.hemi * 1.5; exposure = d.exposure; uniforms.uSky.value.set(d.sky).multiplyScalar(d.hemi * .6); uniforms.uGround.value.set(d.bounce).multiplyScalar(.6); uniforms.uSunC.value.set(d.sun.color).multiplyScalar(d.sun.i * .4); uniforms.uNight.value = d.night; uniforms.uWet.value = d.wet;
      const c = new THREE.Color(d.dust[0]); uniforms.uDust.value.set(c.r, c.g, c.b, d.dust[1]);
    },
    /** 0..1: blends toward morning light (the last flight home) */
    setDawn(k, d) { if (k <= 0) return; const a = smooth(0, 1, k); sun.color.set(d.sun.color).lerp(new THREE.Color(0xffc890), a); sun.intensity = sunI + (3.2 - sunI) * a; hemi.intensity = hemiI * (1 + .5 * a); uniforms.uNight.value = d.night * (1 - .8 * a); },
    /** lamps: {x,y,z, kind (LAMPS), on: 0..1 (read every frame), seed, h (height over the ground)}. All lamps of the battlefield; may be extended later with addLamps */
    setLamps(list) { fW.fill(0); fData.fill(0); fDirty = [0, FN - 1, 0, FN - 1]; lamps = []; for (const s of slots) { s.lamp = null; s.k = 0; s.L.intensity = 0; } rig.addLamps(list); },
    addLamps(list) { for (const l of list) { const D = LAMPS[l.kind]; l.c = new THREE.Color(l.color ?? D.color); l.i = l.i ?? D.i; l.range = l.range ?? D.range; l.D = D; l._w = 0; l._s = 0; l.seed = l.seed ?? (l.x * 7.3 + l.z * 3.1); lamps.push(l); } },
    get lamps() { return lamps; },
    /** every frame. rig.dyn = [{x,y,z,color,i,range}] moving lights wanted this frame (the strongest near the focus win); rig.beams = [{x,y,z,dx,dy,dz,color,i,angle}] searchlights */
    update(dt, t, F, night = 1) {
      for (const l of lamps) { const D = l.D; let b = l.on ?? 1; if (b > 0) { if (D.flicker) b *= .74 + .16 * Math.sin(t * 11 + l.seed) * Math.sin(t * 6.1 + l.seed * 2) + .1 * Math.sin(t * 27 + l.seed * 3); else if (D.blink) b *= D.blink > 1 ? .15 + .85 * Math.max(0, Math.sin(t * 5 + l.seed)) : (t * .8 + l.seed) % 1 < .45 ? 1 : .06; else if (D.pulse) b *= .84 + .16 * Math.sin(t * 2.4 + l.seed); } l.level = b * (.3 + .7 * night); l._d = Math.hypot(l.x - F.x, l.z - F.z) - l.i * .12; }
      const near = lamps.filter(l => l._d < 25 && (l.on ?? 1) > .02).sort((a, b) => a._d - b._d), wantS = new Set(near.filter(l => !l.D.blink && l.i > 10).slice(0, N_SHADOW)), wantP = new Set(near.filter(l => !wantS.has(l)).slice(0, N_PLAIN));
      for (const l of lamps) l._s = 0;
      for (const s of slots) { const set = s.sh ? wantS : wantP; if (s.lamp && set.has(s.lamp)) { set.delete(s.lamp); s.k = Math.min(1, s.k + dt * 3); } else if (s.lamp) { s.k -= dt * 4; if (s.k <= 0) { s.k = 0; s.lamp = null; } } }
      for (const s of slots) { if (!s.lamp) { const set = s.sh ? wantS : wantP, l = set.values().next().value; if (l) { set.delete(l); s.lamp = l; s.k = .01; s.fresh = s.sh; } } const l = s.lamp; if (!l) { s.L.intensity = 0; continue; } l._s = Math.max(l._s, s.k); s.L.position.set(l.x, l.y, l.z); s.L.color.copy(l.c); s.L.distance = l.range; s.L.intensity = l.i * l.level * s.k; if (s.fresh) { s.L.shadow.needsUpdate = true; s.fresh = false; } }
      for (const l of lamps) { const w = (l.on ?? 1) * (.22 + .78 * (1 - l._s)); if (Math.abs(w - l._w) > .06 || (w !== l._w && (w === 0 || l._s === 1 || l._s === 0))) { addLamp(l, w - l._w); l._w = w; } } flushField();
      for (let i = 0; i < rig.lampShadows; i++) { const s = slots[shadowTick++ % N_SHADOW]; if (s.lamp) s.L.shadow.needsUpdate = true; }
      const D = rig.dyn; for (const q of D) q._p = q.i / (6 + Math.hypot(q.x - F.x, q.z - F.z)); D.sort((a, b) => b._p - a._p); for (let i = 0; i < N_DYN; i++) { const L = dyns[i], q = D[i]; if (!q) { L.intensity = 0; continue; } L.position.set(q.x, q.y, q.z); L.color.set(q.color); L.intensity = q.i; L.distance = q.range; } D.length = 0;
      const B = rig.beams; for (const q of B) q._p = Math.hypot(q.x + q.dx * 6 - F.x, q.z + q.dz * 6 - F.z); B.sort((a, b) => a._p - b._p); for (let i = 0; i < N_SPOT; i++) { const L = spots[i], q = B[i]; if (!q || q._p > 40) { L.intensity = 0; continue; } L.position.set(q.x, q.y, q.z); L.target.position.set(q.x + q.dx * 10, q.y + q.dy * 10, q.z + q.dz * 10); L.color.set(q.color ?? 0xdfeaff); L.intensity = q.i ?? 60; L.angle = q.angle ?? .15; } B.length = 0;
      { const step = SUN_BOX / 4096 * 4, a = Math.round(F.dot(sR) / step) * step, b = Math.round(F.dot(sU) / step) * step, d = F.dot(S); sun.target.position.set(0, 0, 0).addScaledVector(sR, a).addScaledVector(sU, b).addScaledVector(S, d); sun.position.copy(sun.target.position).addScaledVector(S, 62); }
    },
  };

  // ---------- reflection of the scene in water (one plane) ----------
  const rtRefl = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, generateMipmaps: false }), rCam = new THREE.OrthographicCamera(); uniforms.uRefl.value = rtRefl.texture;
  const bias = new THREE.Matrix4().set(.5, 0, 0, .5, 0, .5, 0, .5, 0, 0, .5, .5, 0, 0, 0, 1), plane = new THREE.Plane(), cp = new THREE.Vector4(), q4 = new THREE.Vector4(), hideInRefl = [];
  function reflect(wy) {
    rCam.left = camera.left; rCam.right = camera.right; rCam.top = camera.top; rCam.bottom = camera.bottom; rCam.near = camera.near; rCam.far = camera.far; rCam.updateProjectionMatrix();
    rCam.position.set(camera.position.x, 2 * wy - camera.position.y, camera.position.z); rCam.up.set(0, 1, 0); rCam.lookAt(rCam.position.x - CAM_V.x, rCam.position.y + CAM_V.y, rCam.position.z - CAM_V.z); rCam.updateMatrixWorld(); rCam.matrixWorldInverse.copy(rCam.matrixWorld).invert();
    plane.setFromNormalAndCoplanarPoint(Y, new THREE.Vector3(0, wy + .02, 0)); plane.applyMatrix4(rCam.matrixWorldInverse); cp.set(plane.normal.x, plane.normal.y, plane.normal.z, plane.constant);
    const p = rCam.projectionMatrix, e = p.elements; q4.set(Math.sign(cp.x), Math.sign(cp.y), 1, 1).applyMatrix4(p.clone().invert()); cp.multiplyScalar(2 / cp.dot(q4)); e[2] = cp.x - e[3]; e[6] = cp.y - e[7]; e[10] = cp.z - e[11]; e[14] = cp.w - e[15]; // oblique near plane: nothing below the water
    uniforms.uReflM.value.copy(bias).multiply(rCam.projectionMatrix).multiply(rCam.matrixWorldInverse);
    for (const o of hideInRefl) { o._v = o.visible; o.visible = false; } renderer.setRenderTarget(rtRefl); renderer.render(scene, rCam); for (const o of hideInRefl) o.visible = o._v;
  }

  // ---------- post ----------
  const mkRT = (type, depth) => { const rt = new THREE.WebGLRenderTarget(4, 4, { type, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, depthBuffer: depth, generateMipmaps: false }); if (depth) { rt.depthTexture = new THREE.DepthTexture(4, 4, THREE.UnsignedIntType); rt.depthTexture.minFilter = rt.depthTexture.magFilter = THREE.NearestFilter; } return rt; };
  const rtScene = mkRT(THREE.HalfFloatType, true), rtLow = mkRT(THREE.UnsignedByteType, false); rtLow.texture.minFilter = rtLow.texture.magFilter = THREE.LinearFilter;
  const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2)), qScene = new THREE.Scene(), qCam = new THREE.Camera(); quad.frustumCulled = false; qScene.add(quad);
  const matGrade = new THREE.ShaderMaterial({
    depthTest: false, depthWrite: false, vertexShader: FSQ,
    uniforms: { tC: { value: rtScene.texture }, tD: { value: rtScene.depthTexture }, uRes: { value: new THREE.Vector2() }, uPx: { value: .03 }, uRange: { value: 179 }, uExp: { value: 1 }, uSat: { value: 1 } },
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
    uniforms: { tC: { value: rtLow.texture }, uLow: { value: new THREE.Vector2() }, uScale: { value: 2 }, uSub: { value: new THREE.Vector2() }, uGrid: { value: new THREE.Vector2() }, uT: { value: 0 }, uFade: { value: 0 }, uHurt: { value: 0 }, uFocus: { value: .5 }, uAspect: { value: 1.7 }, uPixel: { value: 1 } },
    fragmentShader: `varying vec2 vUv; uniform sampler2D tC; uniform vec2 uLow,uSub,uGrid; uniform float uScale,uT,uFade,uHurt,uFocus,uAspect,uPixel;
      float bayer(vec2 p){ p=mod(floor(p),8.); float r=0.,m=32.; for(int i=0;i<3;i++){ vec2 q=mod(p,2.); r+=m*(q.x==q.y? (q.x>.5?1.:0.) : (q.y>.5?3.:2.)); p=floor(p*.5); m*=.25; } return (r+.5)/64.*1.0; }
      vec4 tap(vec2 p){ vec2 t=p-.5,i=floor(t),f=fract(t); f=clamp((f-.5)*uScale+.5,0.,1.); return texture2D(tC,(i+f+.5)/uLow); }
      float hash(vec2 p){ vec3 q=fract(vec3(p.xyx)*.1031); q+=dot(q,q.yzx+33.33); return fract((q.x+q.y)*q.z); }
      void main(){
        vec2 p = vUv*(uLow-2.)+1.+uSub; vec4 s = tap(p); vec3 c=s.rgb;
        float e = max(smoothstep(.36,.54,vUv.y-uFocus), smoothstep(.36,.54,uFocus-vUv.y));   // sharp band, soft top/bottom edges only
        float coc = e*(uLow.y/540.)*6.5;
        if (coc>.4){ vec3 a=c; float w=1.; for(int i=0;i<18;i++){ float an=float(i)*2.39996, r=sqrt((float(i)+.5)/18.)*coc; vec4 q=texture2D(tC,(p+vec2(cos(an),sin(an))*r)/uLow); float k=1.-smoothstep(.02,.06,abs(q.a-s.a)); k=max(k,.12); a+=q.rgb*k; w+=k; } c=a/w; }
        float B = bayer(floor(p)+uGrid)-.5;
        const float LV=30.; if (uPixel>.5) c = floor(c*LV + .5 + B*.85)/LV;
        vec2 v=(vUv-.5)*vec2(min(uAspect,1.9)/1.6,1.); c *= 1.-.62*smoothstep(.3,.86,length(v));
        c += (hash(floor(vUv*uLow*uScale*.5)+fract(uT)*91.7)-.5)*.022;
        c = mix(c, vec3(dot(c,vec3(.3,.5,.2)))*vec3(.42,.5,.66), uHurt*smoothstep(.25,.75,length(v)));
        c *= 1.-uFade;
        gl_FragColor = vec4(c,1.);
      }` });

  // ---------- size + camera ----------
  const pv = new THREE.Vector3(), focus = new THREE.Vector3(); let shakeA = 0, shakeT = 0, lowW = 4, lowH = 4, texel = .03, viewH = VIEW_H, resScale = 1, zoom = 1, asp = 1.7, pixel = true;
  const frameCam = () => { viewH = VIEW_H * zoom * (asp < 1.25 ? Math.min(1.7, 1.25 / asp) : 1); texel = viewH / (lowH - 2); camera.top = lowH * texel / 2; camera.bottom = -camera.top; camera.right = lowW * texel / 2; camera.left = -camera.right; camera.updateProjectionMatrix(); matGrade.uniforms.uPx.value = texel; };
  const api = {
    THREE, renderer, scene, camera, rig, focus, canvas, reflections: true, waterY: null, hideInRefl, // waterY: height of the reflecting plane (null = no water); hideInRefl: objects the mirror image leaves out (the water itself, sprites)
    /** half size of the visible area in world units (for culling) */
    half() { return { w: camera.right, h: camera.top }; },
    resize() {
      const w = Math.max(64, innerWidth), h = Math.max(64, innerHeight), dpr = Math.min(devicePixelRatio || 1, 2);
      renderer.setPixelRatio(dpr); renderer.setSize(w, h, false); const H = Math.round(h * dpr);
      uniforms.uChunk.value = pixel ? 1 : Math.max(1, H / clamp(H / 2, 460, 720) * .75); const target = (pixel ? clamp(H / 2, 460, 720) : H) * resScale; const k = Math.max(1, H / target);
      lowH = Math.round(H / k) + 2; lowW = Math.round(w * dpr / k) + 2; // 1px gutter each side for sub-pixel scroll
      asp = w / h; rtScene.setSize(lowW, lowH); rtLow.setSize(lowW, lowH); rtRefl.setSize(Math.ceil(lowW * .6), Math.ceil(lowH * .6));
      frameCam(); matGrade.uniforms.uRes.value.set(lowW, lowH); matOut.uniforms.uLow.value.set(lowW, lowH); matOut.uniforms.uScale.value = pixel ? k : 1; matOut.uniforms.uAspect.value = asp;
    },
    setResScale(s) { if (s !== resScale) { resScale = s; api.resize(); } },
    get resScale() { return resScale; },
    /** true = chunky pixels and dither, false = full resolution, smoothed edges, no dither (what the game starts with) */
    set pixel(v) { if (v === pixel) return; pixel = v; matOut.uniforms.uPixel.value = uniforms.uPixel.value = v ? 1 : 0; rtScene.samples = v ? 0 : 4; rtScene.dispose(); api.resize(); }, get pixel() { return pixel; },
    /** 1 = normal, more = the camera pulls back */
    set zoom(v) { if (Math.abs(v - zoom) > 1e-4) { zoom = v; frameCam(); } }, get zoom() { return zoom; },
    shake(a) { shakeA = Math.min(.5, Math.max(shakeA, a)); },
    set fade(v) { matOut.uniforms.uFade.value = clamp(v, 0, 1); }, set hurt(v) { matOut.uniforms.uHurt.value = clamp(v, 0, 1); },
    set band(v) { matOut.uniforms.uFocus.value = clamp(v, .34, .66); }, set exposure(v) { exposure = v; }, get texel() { return texel; }, right, up,
    /** world -> CSS px */
    project(x, y, z, out = { x: 0, y: 0 }) { const v = pv.set(x, y, z).project(camera); out.x = (v.x * .5 + .5) * innerWidth; out.y = (-v.y * .5 + .5) * innerHeight; return out; },
    render(dt, t) {
      uniforms.uTime.value = t; shakeT += dt; shakeA = damp(shakeA, 0, 9, dt);
      let r = focus.dot(right) + shakeA * Math.sin(shakeT * 71) * .8, u = focus.dot(up) + shakeA * Math.sin(shakeT * 59 + 1.3) * .8, v = focus.dot(CAM_V);
      const ri = pixel ? Math.round(r / texel) : r / texel, ui = pixel ? Math.round(u / texel) : u / texel;
      matOut.uniforms.uSub.value.set(clamp(r / texel - ri, -.5, .5), clamp(u / texel - ui, -.5, .5)); matOut.uniforms.uGrid.value.set(((ri % 8) + 8) % 8, ((ui % 8) + 8) % 8);
      camera.position.set(0, 0, 0).addScaledVector(right, ri * texel).addScaledVector(up, ui * texel).addScaledVector(CAM_V, v + 85);
      camera.lookAt(camera.position.x - CAM_V.x, camera.position.y - CAM_V.y, camera.position.z - CAM_V.z); camera.updateMatrixWorld();
      matGrade.uniforms.uExp.value = exposure; matOut.uniforms.uT.value = t % 10;
      renderer.info.reset();
      renderer.shadowMap.needsUpdate = true; if (api.reflections && api.waterY != null) reflect(api.waterY);
      renderer.setRenderTarget(rtScene); renderer.render(scene, camera);
      quad.material = matGrade; renderer.setRenderTarget(rtLow); renderer.render(qScene, qCam);
      quad.material = matOut; renderer.setRenderTarget(null); renderer.render(qScene, qCam);
    },
  };
  api.resize(); return api;
}
