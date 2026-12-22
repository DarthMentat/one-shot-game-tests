// Renderer, camera, light rig, post pipeline.
import { THREE, uniforms, CAM_V, VIEW_H, clamp, damp } from './shared.js';

const FSQ = `varying vec2 vUv; void main(){ vUv=uv; gl_Position=vec4(position.xy,0.,1.); }`;
const N_SHADOW = 3, N_PLAIN = 8, N_FLASH = 3;

/** two soft-edged discs side by side with the filament and lens streaks of old floodlights */
function cookie() {
  const c = document.createElement('canvas'); c.width = c.height = 256; const g = c.getContext('2d'); g.fillStyle = '#000'; g.fillRect(0, 0, 256, 256); g.globalCompositeOperation = 'lighter';
  for (const x of [98, 158]) { const r = g.createRadialGradient(x, 128, 4, x, 128, 98); r.addColorStop(0, '#a8a49c'); r.addColorStop(.4, '#8c887e'); r.addColorStop(.72, '#5c564c'); r.addColorStop(.86, '#26221c'); r.addColorStop(1, '#000'); g.fillStyle = r; g.fillRect(0, 0, 256, 256); }
  g.globalCompositeOperation = 'multiply'; for (let i = 0; i < 9; i++) { g.strokeStyle = `rgba(150,140,130,${.12 + .1 * (i % 3)})`; g.lineWidth = 1 + i % 3; g.beginPath(); g.arc(i & 1 ? 98 : 158, 128, 24 + i * 9, i, i + 2.4); g.stroke(); }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.NoColorSpace; return t;
}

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
  const moon = new THREE.DirectionalLight(0x9db8e8, .5); moon.castShadow = true; moon.shadow.mapSize.set(2048, 2048); { const c = moon.shadow.camera; c.left = c.bottom = -19; c.right = c.top = 19; c.near = 1; c.far = 60; } moon.shadow.bias = -.0012; moon.shadow.normalBias = .05; moon.shadow.radius = 1.6; scene.add(moon, moon.target);
  const MOON = new THREE.Vector3(.8, 1.3, .22).normalize(), mR = new THREE.Vector3().crossVectors(new THREE.Vector3(0, 1, 0), MOON).normalize(), mU = new THREE.Vector3().crossVectors(MOON, mR);
  // the searchlights: one projector whose cookie holds the two overlapping lamp beams
  const beam = new THREE.SpotLight(0xffb870, 60, 17, .74, .35, 1.05); beam.castShadow = true; beam.shadow.mapSize.set(2048, 2048); beam.shadow.camera.near = .25; beam.shadow.camera.far = 18; beam.shadow.bias = -.0016; beam.shadow.normalBias = .03; beam.shadow.radius = 1.8; beam.map = cookie(); scene.add(beam, beam.target);
  // warm spill around the machine itself, so nothing next to it is ever lost
  const fill = new THREE.PointLight(0xffa45c, 8, 8, 1.2); fill.castShadow = true; fill.shadow.mapSize.set(512, 512); fill.shadow.camera.near = .15; fill.shadow.camera.far = 9; fill.shadow.bias = -.004; fill.shadow.normalBias = .04; fill.shadow.radius = 2.5; scene.add(fill);
  const slots = [];
  for (let i = 0; i < N_SHADOW + N_PLAIN; i++) {
    const L = new THREE.PointLight(0xffffff, 0, 10, 1.25); const sh = i < N_SHADOW;
    if (sh) { L.castShadow = true; L.shadow.mapSize.set(512, 512); L.shadow.camera.near = .15; L.shadow.camera.far = 13; L.shadow.bias = -.005; L.shadow.normalBias = .04; L.shadow.radius = 2.5; L.shadow.autoUpdate = false; L.shadow.needsUpdate = true; }
    scene.add(L); slots.push({ L, sh, lamp: null, k: 0 });
  }
  const flashes = []; for (let i = 0; i < N_FLASH; i++) { const L = new THREE.PointLight(0xffffff, 0, 7, 1.8); scene.add(L); flashes.push({ L, t: 0, d: 1, i: 0 }); }
  let shadowTick = 0, exposure = 1;

  const rig = {
    moonI: .5,
    hemi, moon, beam, fill, slots,
    setTheme(def) { hemi.color.set(def.amb[0]); hemi.groundColor.set(def.amb[1]); hemi.intensity = def.amb[2] * 1.45; moon.color.set(def.cold).lerp(new THREE.Color(0xb4c6ea), .7); rig.moonI = def.moon * 1.6; moon.intensity = rig.moonI; slots.forEach(s => { s.lamp = null; s.k = 0; s.L.intensity = 0; }); },
    /** searchlights: x,y,z = midpoint between the two lamps, aim = yaw, tilt = extra pitch from the walk, level = upgrade 0..4, pulse 0..1 (searchlight burst), power 0..1 */
    setMech(x, y, z, aim, tilt, roll, level, pulse, power, t) {
      const f = power * (.95 + .04 * Math.sin(t * 13.1) * Math.sin(t * 7.3) + .03 * Math.sin(t * 31.7 + Math.sin(t * 17)) + .02 * Math.random()), wide = 1 + level * .055 + pulse * .22, s = Math.sin(aim), c = Math.cos(aim);
      beam.position.set(x + s * .1, y, z + c * .1); beam.target.position.set(x + s * 6 + c * roll, y - 1.9 + tilt * 6, z + c * 6 - s * roll); beam.angle = Math.min(1.1, .78 * wide); beam.distance = 16 + level * 1.4;
      beam.intensity = 74 * f * (1 + level * .13) * (1 + pulse * 2.6); beam.color.setRGB(1, .68 + .16 * pulse, .37 + .38 * pulse);
      fill.position.set(x - s * .5, y + 1.15, z - c * .5); fill.intensity = 7.5 * f * (1 + level * .1) * (1 + pulse * 1.4); fill.distance = 7.5 + level * .6;
    },
    /** transient light (sparks, impacts, electricity) */
    flash(x, y, z, color, intensity = 20, dur = .15) { const s = flashes.reduce((a, b) => (a.t / a.d < b.t / b.d ? a : b)); s.L.position.set(x, y, z); s.L.color.set(color); s.i = intensity; s.t = s.d = dur; },
    /** assign level lamps to the fixed pool. lamp: {x,y,z,color,intensity,range,flicker 0..1,seed,shadow:bool, level:(mutable output 0..1.2 current brightness)} */
    update(dt, t, lamps, fx, fz) {
      for (const l of lamps) {
        const s = l.seed || 0; let b = 1;
        if (l.flicker > 0) {
          if (l.kind === 'fire') b = 1 - .28 * l.flicker * (.5 + .5 * Math.sin(t * 9.7 + s) * Math.sin(t * 5.3 + s * 2)) - .12 * l.flicker * Math.sin(t * 23 + s * 3);
          else { const n = Math.sin(t * 1.7 + s * 5) + Math.sin(t * 2.9 + s * 11) + Math.sin(t * .63 + s * 3); if (n > 2.35 - l.flicker) b = (Math.sin(t * 47 + s) + Math.sin(t * 31 + s * 2) > -.2 ? 1 : 1 - .75 * l.flicker); b *= 1 - .05 * Math.sin(t * 11 + s); }
        }
        l.level = b; l._d = Math.hypot(l.x - fx, l.z - fz);
      }
      const near = lamps.filter(l => l._d < 24).sort((a, b) => a._d - b._d);
      const wantS = near.filter(l => l.shadow).slice(0, N_SHADOW), sSet = new Set(wantS);
      const wantP = near.filter(l => !sSet.has(l)).slice(0, N_PLAIN), pSet = new Set(wantP);
      for (const s of slots) { const set = s.sh ? sSet : pSet; if (s.lamp && set.has(s.lamp)) { set.delete(s.lamp); s.k = Math.min(1, s.k + dt * 5); } else if (s.lamp) { s.k -= dt * 5; if (s.k <= 0) { s.k = 0; s.lamp = null; } } }
      for (const s of slots) if (!s.lamp) { const set = s.sh ? sSet : pSet; const l = set.values().next().value; if (l) { set.delete(l); s.lamp = l; s.k = l._d > 13 ? .01 : .3; s.L.position.set(l.x, l.y, l.z); s.L.color.set(l.color); s.L.distance = l.range; if (s.sh) s.L.shadow.needsUpdate = true; } }
      for (const s of slots) s.L.intensity = s.lamp ? s.lamp.intensity * s.lamp.level * s.k : 0;
      { const step = 38 / 2048 * 4, a = Math.round((fx * mR.x + fz * mR.z) / step) * step, b = Math.round((fx * mU.x + fz * mU.z) / step) * step, d = fx * MOON.x + fz * MOON.z; moon.target.position.set(0, 0, 0).addScaledVector(mR, a).addScaledVector(mU, b).addScaledVector(MOON, d); moon.position.copy(moon.target.position).addScaledVector(MOON, 30); }
      shadowTick++; if (rig.lampShadows) { const s = slots[shadowTick % N_SHADOW]; if (s.lamp) s.L.shadow.needsUpdate = true; }
      for (const f of flashes) { if (f.t > 0) { f.t = Math.max(0, f.t - dt); } f.L.intensity = f.i * (f.t / f.d) ** 2; }
    },
    lampShadows: true,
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
        c = mix(c, c*vec3(1.1,.28,.2), uHurt*smoothstep(.25,.75,length(v)));
        c *= 1.-uFade;
        gl_FragColor = vec4(c,1.);
      }` });

  // ---------- size + camera ----------
  const focus = new THREE.Vector3(); let shakeA = 0, shakeT = 0, lowW = 4, lowH = 4, texel = .03, viewH = VIEW_H, resScale = 1;
  const api = {
    THREE, renderer, scene, camera, rig, focus, canvas,
    resize() {
      const w = Math.max(64, innerWidth), h = Math.max(64, innerHeight), dpr = Math.min(devicePixelRatio || 1, 2);
      renderer.setPixelRatio(dpr); renderer.setSize(w, h, false); const H = Math.round(h * dpr);
      const target = clamp(H / 2, 460, 720) * resScale; const k = Math.max(1, H / target);
      lowH = Math.round(H / k) + 2; lowW = Math.round(w * dpr / k) + 2; // 1px gutter each side for sub-pixel scroll
      const asp = w / h; viewH = VIEW_H * (asp < 1.25 ? Math.min(1.7, 1.25 / asp) : 1);
      texel = viewH / (lowH - 2); rtScene.setSize(lowW, lowH); rtLow.setSize(lowW, lowH);
      camera.top = lowH * texel / 2; camera.bottom = -camera.top; camera.right = lowW * texel / 2; camera.left = -camera.right; camera.updateProjectionMatrix();
      matGrade.uniforms.uRes.value.set(lowW, lowH); matGrade.uniforms.uPx.value = texel; matOut.uniforms.uLow.value.set(lowW, lowH); matOut.uniforms.uScale.value = k; matOut.uniforms.uAspect.value = asp;
    },
    setResScale(s) { if (s !== resScale) { resScale = s; api.resize(); } },
    get resScale() { return resScale; },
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
