// The darkness the creatures are made of: one material family (near-black body, light only grazes its edges, noise dissolve instead of transparency, unlit eyes),
// with matching shadow materials, plus two shared pools: shreds that drift off, and pools of gloom on the ground.
import { THREE, patchMaterial, uniforms, RNG } from './shared.js';

const NOISE = `
float ch3(vec3 p){ p = fract(p*.3183099+.1); p *= 17.; return fract(p.x*p.y*p.z*(p.x+p.y+p.z)); }
float cn3(vec3 x){ vec3 i=floor(x), f=fract(x); f=f*f*(3.-2.*f); return mix(mix(mix(ch3(i),ch3(i+vec3(1,0,0)),f.x),mix(ch3(i+vec3(0,1,0)),ch3(i+vec3(1,1,0)),f.x),f.y),mix(mix(ch3(i+vec3(0,0,1)),ch3(i+vec3(1,0,1)),f.x),mix(ch3(i+vec3(0,1,1)),ch3(i+vec3(1,1,1)),f.x),f.y),f.z); }
`;
// vNp = point in noise space; vCr: x dissolve (0 solid .. 1.02 nothing left), y -1 = body, 0.. = brightness of an eye, z = shade of the surface (1 = normal)
const VARY = 'varying vec3 vNp; varying vec3 vCr;\n';
const FRAG = VARY + NOISE + `float cDis(){ float n = cn3(vNp*2.7)*.6+cn3(vNp*6.3+7.)*.4; return clamp((n-.24)/.52,0.,1.)*.86+.14*fract(52.9829189*fract(dot(floor(gl_FragCoord.xy),vec2(.06711056,.00583715)))); }\n`;
const CUT = `#include <clipping_planes_fragment>
  float cEdge = 1.; if (vCr.y > -.5) { if (vCr.y < .02) discard; } else if (vCr.x > .001) { cEdge = cDis()-vCr.x; if (cEdge < 0.) discard; }\n`;
export const EYE = new THREE.Color(.50, .67, .62);

/**
 * U: uniforms of this material. pars: attributes, uniforms, functions of the vertex shader. normal: code after beginnormal (sets objectNormal), skinNormal: after skinning of the normal, viewNormal: changes transformedNormal,
 * begin: sets `transformed`, after: after skinning. In the shadow passes CR_DEPTH is defined and only begin and after run. All of them write vNp and vCr.
 */
export function darkMaterial(U, { key, pars, normal = '', skinNormal = '', viewNormal = '', begin = '', after = '', cutaway = 1.6, rim = .16, power = 3, dark = [.011, .013, .018], edge = [.2, .2, .215] }) {
  const head = '#include <common>\n' + VARY + NOISE, mat = patchMaterial(new THREE.MeshStandardMaterial({ roughness: 1 }), { cutaway, rim: { color: 0x9db4dc, strength: rim, power } }), base = mat.onBeforeCompile;
  mat.onBeforeCompile = sh => {
    base(sh); Object.assign(sh.uniforms, U, { uTime: uniforms.uTime, uEyeC: { value: EYE }, uDark: { value: new THREE.Vector3(...dark) }, uEdge: { value: new THREE.Vector3(...edge) } });
    sh.vertexShader = sh.vertexShader.replace('#include <common>', head + 'uniform float uTime;\n' + pars).replace('#include <beginnormal_vertex>', '#include <beginnormal_vertex>\n' + normal)
      .replace('#include <skinnormal_vertex>', '#include <skinnormal_vertex>\n' + skinNormal).replace('#include <defaultnormal_vertex>', '#include <defaultnormal_vertex>\n' + viewNormal).replace('#include <begin_vertex>', '#include <begin_vertex>\n' + begin).replace('#include <skinning_vertex>', '#include <skinning_vertex>\n' + after);
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nuniform vec3 uEyeC, uDark, uEdge;\n' + FRAG).replace('#include <clipping_planes_fragment>', CUT)
      .replace('#include <color_fragment>', `#include <color_fragment>
        float cGr = pow(1.-clamp(abs(normalize(vNormal).z),0.,1.),2.2); diffuseColor.rgb = mix(uDark,uEdge,cGr)*vCr.z*(.7+.6*cn3(vNp*vec3(9.,3.,9.)));`)
      .replace('#include <opaque_fragment>', `outgoingLight += vec3(.018,.023,.032)*(1.-smoothstep(0.,.12,cEdge));
        if (vCr.y > -.5) outgoingLight = uEyeC*vCr.y*(.55+.45*clamp(normalize(vNormal).z,0.,1.));
        #include <opaque_fragment>`);
  };
  mat.customProgramCacheKey = () => 'dark_' + key + cutaway;
  const shadow = (m, n) => { m.onBeforeCompile = sh => { Object.assign(sh.uniforms, U, { uTime: uniforms.uTime }); sh.vertexShader = '#define CR_DEPTH\n' + sh.vertexShader.replace('#include <common>', head + 'uniform float uTime;\n' + pars).replace('#include <begin_vertex>', '#include <begin_vertex>\n' + begin).replace('#include <skinning_vertex>', '#include <skinning_vertex>\n' + after); sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\n' + FRAG).replace('#include <clipping_planes_fragment>', CUT); }; m.customProgramCacheKey = () => 'dark_' + key + n; return m; };
  return { mat, depth: shadow(new THREE.MeshDepthMaterial(), 'd'), dist: shadow(new THREE.MeshDistanceMaterial(), 'p') };
}
export function dress(mesh, m) { mesh.material = m.mat; mesh.customDepthMaterial = m.depth; mesh.customDistanceMaterial = m.dist; mesh.castShadow = mesh.receiveShadow = true; return mesh; }

/** Collects tubes and other pieces into one indexed geometry. Extra attributes are declared once: {name: size}. */
export class Lofter {
  constructor(attrs) { this.P = []; this.I = []; this.attrs = attrs; this.X = {}; for (const k in attrs) this.X[k] = []; }
  get n() { return this.P.length / 3; }
  v(x, y, z, extra) { this.P.push(x, y, z); for (const k in this.attrs) { const e = extra[k]; if (this.attrs[k] === 1) this.X[k].push(e ?? 0); else for (let i = 0; i < this.attrs[k]; i++) this.X[k].push(e ? e[i] : 0); } return this.n - 1; }
  /** closed tube through rings [{p:[x,y,z], u, v (half axes), ...extra}], first and last ring should be almost points. Ring axis u stays close to `side` */
  tube(rings, seg = 7, side = [1, 0, 0]) {
    const T = new THREE.Vector3(), U = new THREE.Vector3(), V = new THREE.Vector3(), S = new THREE.Vector3(...side), i0 = this.n;
    rings.forEach((r, k) => {
      const a = rings[Math.max(0, k - 1)].p, b = rings[Math.min(rings.length - 1, k + 1)].p; T.set(b[0] - a[0], b[1] - a[1], b[2] - a[2]).normalize(); U.copy(S).addScaledVector(T, -S.dot(T)).normalize(); V.crossVectors(T, U);
      for (let i = 0; i < seg; i++) { const q = i / seg * Math.PI * 2, c = Math.cos(q) * r.u, s = Math.sin(q) * (r.v ?? r.u); this.v(r.p[0] + U.x * c + V.x * s, r.p[1] + U.y * c + V.y * s, r.p[2] + U.z * c + V.z * s, r); }
      if (k) for (let i = 0; i < seg; i++) { const j = (i + 1) % seg, A = i0 + (k - 1) * seg, B = i0 + k * seg; this.I.push(A + i, A + j, B + i, A + j, B + j, B + i); }
    });
  }
  /** offset: name of an attribute that is added to the position before the normals are made */
  build(offset = null) {
    const g = new THREE.BufferGeometry(), P = new Float32Array(this.P); g.setIndex(this.I); if (offset) { const o = this.X[offset], s = this.attrs[offset]; const Q = P.slice(); for (let i = 0; i < this.n; i++) for (let k = 0; k < 3; k++) Q[i * 3 + k] += o[i * s + k]; g.setAttribute('position', new THREE.BufferAttribute(Q, 3)); } else g.setAttribute('position', new THREE.BufferAttribute(P, 3));
    g.computeVertexNormals(); g.setAttribute('position', new THREE.BufferAttribute(P, 3));
    for (const k in this.attrs) g.setAttribute(k, k === 'skinIndex' ? new THREE.BufferAttribute(new Uint16Array(this.X[k]), 4) : new THREE.Float32BufferAttribute(this.X[k], this.attrs[k])); g.computeBoundingSphere(); return g;
  }
}

// ------------------------------------------------------------ shreds
const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _p = new THREE.Vector3(), _s = new THREE.Vector3();
export function createShreds(scene, max = 260) {
  const L = new Lofter({ aS: 1 }); L.tube([[-.5, .01, 0], [-.3, .13, .05], [-.05, .2, .1], [.2, .12, .06], [.36, .15, -.02], [.6, .01, -.12]].map(([y, u, z], i) => ({ p: [i % 2 ? .04 : -.03, y, z], u, v: .035, aS: y })), 5);
  const g = L.build(), aD = new THREE.InstancedBufferAttribute(new Float32Array(max * 2), 2); aD.setUsage(THREE.DynamicDrawUsage); g.setAttribute('aD', aD);
  const m = darkMaterial({}, { key: 'shred', cutaway: 1.2, rim: .13, pars: 'attribute vec2 aD; attribute float aS;', begin: 'transformed.x += .16*sin(aS*5.+uTime*2.6+aD.y*40.); transformed.z += .12*sin(aS*4.+uTime*1.9+aD.y*70.); vNp = position*1.4+aD.y*37.; vCr = vec3(aD.x,-1.,.8);' });
  const mesh = dress(new THREE.InstancedMesh(g, m.mat, max), m); mesh.castShadow = false; mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage); mesh.frustumCulled = false; mesh.visible = false; scene.add(mesh);
  const F = 14, D = new Float32Array(max * F), r = new RNG(77); let n = 0; // x y z vx vy vz life dur size rx ry spin seed lift
  return {
    mesh, r,
    add(x, y, z, vx, vy, vz, size, dur, lift = .5) { if (n >= max) return; const o = n++ * F; D[o] = x; D[o + 1] = y; D[o + 2] = z; D[o + 3] = vx; D[o + 4] = vy; D[o + 5] = vz; D[o + 6] = 0; D[o + 7] = dur; D[o + 8] = size; D[o + 9] = r.range(-.7, .7); D[o + 10] = r.range(0, 6.28); D[o + 11] = r.range(-1.6, 1.6); D[o + 12] = r.next(); D[o + 13] = lift; },
    update(dt, t) {
      for (let i = 0; i < n; i++) {
        let o = i * F; D[o + 6] += dt; if (D[o + 6] >= D[o + 7]) { n--; if (i < n) D.copyWithin(o, n * F, n * F + F); i--; continue; }
        const k = D[o + 6] / D[o + 7], f = Math.exp(-1.5 * dt), s = D[o + 12] * 40; D[o + 3] *= f; D[o + 5] *= f; D[o + 4] += (D[o + 13] - D[o + 4]) * (1 - f); D[o] += (D[o + 3] + .35 * Math.sin(t * 1.7 + s)) * dt; D[o + 1] += D[o + 4] * dt; D[o + 2] += (D[o + 5] + .35 * Math.cos(t * 1.4 + s * 1.3)) * dt; D[o + 9] += dt * .5 * Math.sin(t + s); D[o + 10] += D[o + 11] * dt;
        const q = D[o + 8] * Math.min(1, D[o + 6] * 7) * (1 - .55 * k); _m.compose(_p.set(D[o], D[o + 1], D[o + 2]), _q.setFromEuler(_e.set(D[o + 9], D[o + 10], D[o + 9] * .6)), _s.setScalar(q)); mesh.setMatrixAt(i, _m); aD.array[i * 2] = Math.max(0, k * 1.35 - .33); aD.array[i * 2 + 1] = D[o + 12];
      }
      mesh.count = n; mesh.visible = n > 0; if (n) { mesh.instanceMatrix.needsUpdate = true; aD.needsUpdate = true; }
    },
    clear() { n = 0; mesh.visible = false; },
  };
}

// ------------------------------------------------------------ gloom: ground that lost its light (multiplies what is below)
export function createGloom(scene, max = 32) {
  const g = new THREE.PlaneGeometry(2, 2).rotateX(-Math.PI / 2), aG = new THREE.InstancedBufferAttribute(new Float32Array(max * 3), 3); aG.setUsage(THREE.DynamicDrawUsage); g.setAttribute('aG', aG);
  const m = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4, blending: THREE.CustomBlending, blendEquation: THREE.AddEquation, blendSrc: THREE.ZeroFactor, blendDst: THREE.SrcColorFactor, uniforms: { uTime: uniforms.uTime },
    vertexShader: 'attribute vec3 aG; varying vec3 vG; varying vec2 vP; void main(){ vG=aG; vP=position.xz; gl_Position=projectionMatrix*modelViewMatrix*instanceMatrix*vec4(position,1.); }',
    fragmentShader: NOISE + 'uniform float uTime; varying vec3 vG; varying vec2 vP; void main(){ float r=length(vP); vec2 a=vP/max(r,.001); float n=cn3(vec3(a*2.2+vG.y,uTime*.16))*.36+cn3(vec3(vP*5.+vG.y,uTime*.2))*.2; float m=vG.x*(1.-smoothstep(vG.z,1.,r+n)); gl_FragColor=vec4(1.-m*vec3(1.,.97,.92),1.); }' });
  const mesh = new THREE.InstancedMesh(g, m, max); mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage); mesh.frustumCulled = false; mesh.visible = false; mesh.renderOrder = 1; scene.add(mesh); let n = 0;
  return {
    mesh, begin() { n = 0; },
    /** hard 0..1: how sharp the edge is */
    add(x, y, z, rx, rz, rot, k, seed, hard = 0) { if (n >= max || k < .01) return; _m.compose(_p.set(x, y + .045, z), _q.setFromEuler(_e.set(0, rot, 0)), _s.set(rx, 1, rz)); mesh.setMatrixAt(n, _m); aG.array[n * 3] = k; aG.array[n * 3 + 1] = seed; aG.array[n * 3 + 2] = hard; n++; },
    end() { mesh.count = n; mesh.visible = n > 0; if (n) { mesh.instanceMatrix.needsUpdate = true; aG.needsUpdate = true; } },
  };
}
