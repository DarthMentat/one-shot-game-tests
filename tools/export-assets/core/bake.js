// Runs the games' own materials for two unusual purposes: to read back where their vertex shaders put every vertex, and to paint what their
// fragment shaders calculate (colour, roughness, metalness, normal, glow) into a texture laid out on a fresh UV unwrap.
import * as THREE from 'three';

export const renderer = new THREE.WebGLRenderer({ canvas: document.createElement('canvas'), antialias: false }); renderer.autoClear = false; renderer.toneMapping = THREE.NoToneMapping; renderer.shadowMap.enabled = false; renderer.sortObjects = false;
for (const e of ['EXT_color_buffer_float', 'EXT_float_blend', 'OES_texture_float_linear']) renderer.getContext().getExtension(e);
renderer.debug.checkShaderErrors = true;
const scene = new THREE.Scene(), cam = new THREE.Camera(), U = { uXM: { value: 0 }, uXS: { value: new THREE.Vector2() }, uXJ: { value: new THREE.Vector2() } };
scene.matrixWorldAutoUpdate = false; cam.matrixWorldAutoUpdate = false;
/** output channels of the wrapped materials */
export const COLOR = 1, SURFACE = 2, NORMAL = 3, GLOW = 4, EVAL_POS = 10, EVAL_NRM = 11;

const HEAD_V = '\nattribute vec2 aXuv; attribute vec4 aXtan; uniform int uXM; uniform vec2 uXS, uXJ; varying vec3 vXe, vXn, vXt; varying float vXw;\n#define XBAKE\n', wrapped = new WeakMap(), saved = ['side', 'blending', 'blendSrc', 'blendDst', 'blendEquation', 'blendSrcAlpha', 'blendDstAlpha', 'blendEquationAlpha', 'depthTest', 'depthWrite', 'alphaTest', 'fog', 'polygonOffset', 'forceSinglePass', 'premultipliedAlpha', 'toneMapped', 'wireframe'];
const insertEnd = (src, code) => { const i = src.lastIndexOf('}'); return src.slice(0, i) + code + '\n}' + src.slice(i + 1); };
/** textures seen in the uniforms of wrapped materials: Map texture -> { uniform, material } */
export const seenTextures = new Map();
const see = (v, uniform, material) => { if (!v) return; if (v.isTexture) { if (!v.isRenderTargetTexture && !seenTextures.has(v)) seenTextures.set(v, { uniform, material }); } else if (Array.isArray(v)) v.forEach((w, i) => see(w, uniform + i, material)); };

/** makes a game material answer to the output modes; glow: 'all' = everything it shows without any light, minus fill light that depends on the colour, seen from the front; 'emissive' = only totalEmissiveRadiance */
export function wrap(mat, { glow = 'all', fragment = null, vertex = null } = {}) {
  if (wrapped.has(mat)) return wrapped.get(mat); const keep = {}; for (const k of saved) keep[k] = mat[k]; const own = mat.onBeforeCompile, key = mat.customProgramCacheKey, info = { mat, keep, own, key, sh: null, lit: !!(mat.isMeshStandardMaterial || mat.isMeshLambertMaterial || mat.isMeshPhongMaterial), basic: !!mat.isMeshBasicMaterial, raw: !!mat.isShaderMaterial };
  for (const k of ['map', 'normalMap', 'roughnessMap', 'metalnessMap', 'emissiveMap', 'aoMap', 'bumpMap', 'alphaMap']) see(mat[k], k, mat.name || mat.type);
  Object.assign(mat, { side: THREE.DoubleSide, blending: THREE.CustomBlending, blendEquation: THREE.AddEquation, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, blendEquationAlpha: null, blendSrcAlpha: null, blendDstAlpha: null, depthTest: false, depthWrite: false, alphaTest: 0, fog: false, polygonOffset: false, forceSinglePass: true, premultipliedAlpha: false, toneMapped: false });
  mat.onBeforeCompile = (sh, r) => {
    own.call(mat, sh, r); info.sh = sh; Object.assign(sh.uniforms, U); for (const k in sh.uniforms) see(sh.uniforms[k]?.value, k, info.key.call(mat).slice(0, 40));
    if (sh.uniforms.uRimS) sh.uniforms.uRimS = { value: new THREE.Vector2(0, 2) }; if (sh.uniforms.uFlash) sh.uniforms.uFlash = { value: 0 };
    let v = sh.vertexShader, f = sh.fragmentShader; if (vertex) v = vertex(v); if (fragment) f = fragment(f);
    v = v.replace('#include <common>', '#include <common>' + HEAD_V); if (!v.includes('uXM')) v = HEAD_V + v;
    const skinned = v.includes('#include <skinning_vertex>'); if (skinned) v = v.replace('#include <skinning_vertex>', 'vXe = transformed;\n#include <skinning_vertex>');
    v = insertEnd(v, `
      #ifndef USE_SKINNING
        ${/\btransformed\b|begin_vertex/.test(v) ? 'vXe = transformed;' : 'vXe = position;'}
      #endif
      vec3 xt = aXtan.xyz;
      #ifdef USE_INSTANCING
        xt = mat3(instanceMatrix)*xt;
      #endif
      #ifdef USE_BATCHING
        xt = mat3(batchingMatrix)*xt;
      #endif
      vXw = aXtan.w; vXt = (modelMatrix*vec4(xt,0.)).xyz;
      ${info.lit || info.basic && v.includes('#include <defaultnormal_vertex>') ? (info.basic ? '#if defined ( USE_ENVMAP ) || defined ( USE_SKINNING )\nvXn = transformedNormal;\n#else\nvXn = normalMatrix*normal;\n#endif' : 'vXn = transformedNormal;') : 'vXn = normalMatrix*normal;'}
      if (uXM == ${EVAL_NRM}) vXe = vXn;
      if (uXM >= 10) { vec2 xp = vec2(float(gl_VertexID % int(uXS.x)), float(gl_VertexID/int(uXS.x))); gl_Position = vec4((xp+.5)/uXS*2.-1.,0.,1.); gl_PointSize = 1.; }
      else gl_Position = vec4(aXuv*2.-1.+uXJ,0.,1.);`);
    f = f.replace(/\bgl_FrontFacing\b/g, 'true').replace(/\bdiscard\b\s*;/g, '{ xCut = 0.; }'); f = f.replace('#include <common>', '#include <common>\nuniform int uXM; varying vec3 vXe, vXn, vXt; varying float vXw; float xCut = 1.;'); if (!f.includes('uXM')) f = 'uniform int uXM; varying vec3 vXe, vXn, vXt; varying float vXw; float xCut = 1.;\n' + f;
    // a chart may lie mirrored in the picture: then the derivatives run backwards (faceDirection tells the bump code) but the normal must not turn round
    if (info.lit) f = f.replace('#include <normal_fragment_begin>', THREE.ShaderChunk.normal_fragment_begin.replace('normal *= faceDirection;', '').replace('normalize( cross( fdx, fdy ) )', 'normalize( cross( fdx, fdy ) )*faceDirection'));
    if (info.lit) { f = f.replace(/\bvNormal\b/g, 'xVN').replace('#include <common>', '#include <common>\nvec3 xVN;').replace('#include <aomap_fragment>', `#include <aomap_fragment>\nif (uXM == ${GLOW}) diffuseColor.rgb = vec3(0.);`); }
    f = f.replace(/void\s+main\s*\(\s*(void)?\s*\)\s*\{/, 'void main() {\nif (uXM >= 10) { gl_FragColor = vec4(vXe,1.); return; }\n' + (info.lit ? `xVN = uXM == ${GLOW} ? vec3(0.,.3,.954) : vNormal;\n` : ''));
    const flat = 'normalize(vXn)', out = info.lit ? { c: 'diffuseColor.rgb', a: mat.transparent || keep.alphaTest > 0 ? 'diffuseColor.a' : '1.', r: mat.isMeshStandardMaterial ? 'roughnessFactor' : '.95', m: mat.isMeshStandardMaterial ? 'metalnessFactor' : '0.', n: 'normal', g: glow === 'all' ? 'outgoingLight' : 'totalEmissiveRadiance' }
      : info.basic ? { c: 'vec3(0.)', a: mat.transparent || keep.alphaTest > 0 ? 'diffuseColor.a' : '1.', r: '1.', m: '0.', n: flat, g: 'diffuseColor.rgb' } : { c: 'vec3(0.)', a: mat.transparent ? 'gl_FragColor.a' : '1.', r: '1.', m: '0.', n: flat, g: 'gl_FragColor.rgb' };
    f = insertEnd(f, `
      { vec3 xo = vec3(0.); if (uXM == ${COLOR}) xo = ${out.c}; else if (uXM == ${SURFACE}) xo = vec3(${out.a}*xCut, ${out.r}, ${out.m}); else if (uXM == ${GLOW}) xo = ${out.g};
        else { vec3 N = normalize(vXn), T = normalize(vXt), B = cross(N,T)*sign(vXw); xo = inverse(mat3(T,B,N))*normalize(${out.n}); }
        if (any(isnan(xo)) || any(isinf(xo))) xo = vec3(0.); gl_FragColor = vec4(xo,1.); }`);
    sh.vertexShader = v; sh.fragmentShader = f;
  };
  mat.customProgramCacheKey = () => 'x|' + glow + '|' + mat.transparent + keep.alphaTest + '|' + (keep.type || '') + key.call(mat); mat.needsUpdate = true; wrapped.set(mat, info); return info;
}
/** gives a material back to the game */
export function unwrap(mat) { const i = wrapped.get(mat); if (!i) return; Object.assign(mat, i.keep); mat.onBeforeCompile = i.own; mat.customProgramCacheKey = i.key; mat.needsUpdate = true; wrapped.delete(mat); }
export const sideOf = mat => wrapped.get(mat)?.keep.side ?? mat.side;
export const keptOf = mat => wrapped.get(mat)?.keep ?? mat;

const EYE = new THREE.Matrix4(), idSkel = n => { const b = Array.from({ length: n }, () => { const q = new THREE.Bone(); q.matrixAutoUpdate = q.matrixWorldAutoUpdate = false; return q; }); return new THREE.Skeleton(b, b.map(() => new THREE.Matrix4())); };
/** an attribute for one instance only */
const oneInstance = (a, i) => { const s = a.itemSize, c = a.isInterleavedBufferAttribute, q = new Float32Array(s); for (let k = 0; k < s; k++) q[k] = c ? a.data.array[Math.floor(i / (a.data.meshPerAttribute || 1)) * a.data.stride + a.offset + k] : a.array[i * s + k]; const r = new THREE.InstancedBufferAttribute(a.array && !c ? new a.array.constructor(q) : q, s, a.normalized); r.gpuType = a.gpuType; return r; };
/** a copy of a part of a game mesh (see collect in model.js) with other vertices, drawn by the game's own material. geo: attributes already picked */
function stand(part, geo, points) {
  const { mesh, instance, mat } = part; let o;
  if (mesh.isSkinnedMesh) { o = new THREE.SkinnedMesh(geo, mat); o.bindMode = 'detached'; o.bind(idSkel(mesh.skeleton.bones.length), new THREE.Matrix4()); o.matrixWorld.copy(mesh.matrixWorld); if (part.bindPose) o.matrixWorld.identity(); }
  else if (mesh.isInstancedMesh) { for (const k in mesh.geometry.attributes) if (mesh.geometry.attributes[k].isInstancedBufferAttribute || mesh.geometry.attributes[k].data?.isInstancedInterleavedBuffer) geo.setAttribute(k, oneInstance(mesh.geometry.attributes[k], instance)); o = new THREE.InstancedMesh(geo, mat, 1); if (!points && part.im) _m.copy(part.im); else mesh.getMatrixAt(instance, _m); o.setMatrixAt(0, _m); if (mesh.instanceColor) o.instanceColor = oneInstance(mesh.instanceColor, instance); o.matrixWorld.copy(mesh.matrixWorld); }
  else if (mesh.isBatchedMesh) { const n = geo.attributes.position.count; o = new THREE.BatchedMesh(1, n, geo.index ? geo.index.count : 0, mat); o.sortObjects = false; o.perObjectFrustumCulled = false; const g = o.addGeometry(geo), i = o.addInstance(g); if (!points && part.im) _m.copy(part.im); else mesh.getMatrixAt(instance, _m); o.setMatrixAt(i, _m); if (mesh._colorsTexture) { o.setColorAt(i, new THREE.Color(1, 1, 1)); const d = o._colorsTexture.image.data, s = mesh._colorsTexture.image.data; for (let k = 0; k < 4; k++) d[k] = s[instance * 4 + k]; o._colorsTexture.needsUpdate = true; } o.matrixWorld.copy(mesh.matrixWorld); }
  else { o = new THREE.Mesh(geo, mat); o.matrixWorld.copy(mesh.matrixWorld); }
  if (!points && part.wm && !part.bindPose) o.matrixWorld.copy(part.wm); o.matrixAutoUpdate = o.matrixWorldAutoUpdate = false; o.frustumCulled = false; if (points) { o.isMesh = false; o.isPoints = true; } o.onBeforeRender = mesh.onBeforeRender; o.userData = mesh.userData; return o;
}
const _m = new THREE.Matrix4();
const freeStand = o => { if (o.isInstancedMesh || o.isBatchedMesh) o.dispose(); if (o.isSkinnedMesh) o.skeleton.dispose(); };
const draw = (o, rt, mode) => { U.uXM.value = mode; scene.children.length = 0; scene.children.push(o); o.parent = scene; renderer.setRenderTarget(rt); renderer.render(scene, cam); o.parent = null; scene.children.length = 0; };

let evRT = null; const EW = 1024;
/** where the vertex shader puts the vertices of a part: { pos, nrm } in the part's own space (skinned: in bind space). soup = geometry without index */
export function evaluate(part, soup, wantNormals = true) {
  const n = soup.attributes.position.count, h = Math.ceil(n / EW); if (!evRT || evRT.height < h) { evRT?.dispose(); evRT = new THREE.WebGLRenderTarget(EW, Math.max(64, h), { type: THREE.FloatType, format: THREE.RGBAFormat, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, depthBuffer: false, generateMipmaps: false }); }
  U.uXS.value.set(EW, evRT.height); U.uXJ.value.set(0, 0); const o = stand(part, soup.clone(), true), buf = new Float32Array(EW * h * 4), read = (mode, dst) => { renderer.setRenderTarget(evRT); renderer.setClearColor(0, 0); renderer.clear(); draw(o, evRT, mode); renderer.readRenderTargetPixels(evRT, 0, 0, EW, h, buf); for (let i = 0; i < n; i++) for (let k = 0; k < 3; k++) dst[i * 3 + k] = buf[i * 4 + k]; return dst; };
  const pos = read(EVAL_POS, new Float32Array(n * 3)); let nrm = null; if (wantNormals) { nrm = read(EVAL_NRM, new Float32Array(n * 3)); const m = new THREE.Matrix3().setFromMatrix4(partMatrix(part, _m2)).transpose(), v = new THREE.Vector3(); for (let i = 0; i < n; i++) { v.fromArray(nrm, i * 3).applyMatrix3(m); const l = v.length(); if (l > 1e-12) v.multiplyScalar(1 / l); else v.set(0, 1, 0); v.toArray(nrm, i * 3); } }
  o.geometry.dispose(); freeStand(o); return { pos, nrm };
}
const _m2 = new THREE.Matrix4(), _m3 = new THREE.Matrix4();
/** world matrix of a part */
export const partMatrix = (part, out = new THREE.Matrix4()) => { const { mesh, instance } = part; if (mesh.isSkinnedMesh && part.bindPose) return out.identity(); if (instance == null) return out.copy(mesh.matrixWorld); mesh.getMatrixAt(instance, _m3); return out.multiplyMatrices(mesh.matrixWorld, _m3); };

/** geometry without index, for one part: only the vertices this part uses, plus the per-triangle order. Cached by the caller. */
export function soupOf(part) {
  const { mesh, instance } = part, g = mesh.geometry; let first = 0, count, index = g.index; if (mesh.isBatchedMesh) { const r = mesh.getGeometryRangeAt(mesh.getGeometryIdAt(instance)); first = r.start; count = r.count; } else { const N = index ? index.count : g.attributes.position.count; first = Math.max(0, g.drawRange.start); count = Math.min(N, first + g.drawRange.count) - first; if (part.group) { first = part.group.start; count = Math.min(count, part.group.count); } }
  const ids = new Uint32Array(count); for (let i = 0; i < count; i++) ids[i] = index ? index.getX(first + i) : first + i; return pick(g, ids);
}
/** new geometry whose vertex i is vertex ids[i] of g */
export function pick(g, ids) {
  const r = new THREE.BufferGeometry(); for (const k in g.attributes) { const a = g.attributes[k]; if (a.isInstancedBufferAttribute || a.data?.isInstancedInterleavedBuffer) continue; const s = a.itemSize, il = a.isInterleavedBufferAttribute, src = il ? a.data.array : a.array, st = il ? a.data.stride : s, of = il ? a.offset : 0, d = new src.constructor(ids.length * s); for (let i = 0; i < ids.length; i++) { const q = ids[i] * st + of; for (let j = 0; j < s; j++) d[i * s + j] = src[q + j]; } const b = new THREE.BufferAttribute(d, s, a.normalized); if (a.gpuType) b.gpuType = a.gpuType; r.setAttribute(k, b); } return r;
}

const RTS = new Map(), J4 = [[-.25, -.125], [.125, -.25], [.25, .125], [-.125, .25]];
/** paints one channel of a list of { part, geo } (geo has aXuv, aXtan) into a W x H picture, four samples per pixel; returns Float32Array RGBA, a = covered samples */
export function paint(list, W, H, mode) {
  const key = W + 'x' + H; let rt = RTS.get(key); if (!rt) { for (const r of RTS.values()) r.dispose(); RTS.clear(); rt = new THREE.WebGLRenderTarget(W, H, { type: THREE.FloatType, format: THREE.RGBAFormat, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, depthBuffer: false, generateMipmaps: false }); RTS.set(key, rt); }
  renderer.setRenderTarget(rt); renderer.setClearColor(0, 0); renderer.clear(); U.uXS.value.set(W, H);
  for (const { part, geo } of list) { const o = stand(part, geo.clone(), false); for (const [x, y] of J4) { U.uXJ.value.set(x * 2 / W, y * 2 / H); draw(o, rt, mode); } o.geometry.dispose(); freeStand(o); }
  const out = new Float32Array(W * H * 4); renderer.readRenderTargetPixels(rt, 0, 0, W, H, out); for (let i = 0; i < out.length; i += 4) { const a = out[i + 3]; if (a > 0) { out[i] /= a; out[i + 1] /= a; out[i + 2] /= a; } } return out;
}
export const freePaint = () => { for (const r of RTS.values()) r.dispose(); RTS.clear(); };
