// Shared constants + helpers. No side effects. Everything else imports from here.
import * as THREE from 'three';
import { LEVELS, PROPS } from './data.js';
export { THREE, LEVELS, PROPS };
export * from './data.js';

// Camera: orthographic, yaw 45deg, elevation 40deg. V = unit vector from scene TOWARD the camera.
export const CAM_ELEV = 40 * Math.PI / 180;
export const VIEW_H = 18.5; // world units of screen height (a person is 2.7 tall, a storey 3.3)
export const CAM_V = new THREE.Vector3(Math.SQRT1_2 * Math.cos(CAM_ELEV), Math.sin(CAM_ELEV), Math.SQRT1_2 * Math.cos(CAM_ELEV));

export const CUT_Y = 1.3;
export const uniforms = {
  uTime: { value: 0 },
  uPlayer: { value: new THREE.Vector3() },   // middle of the lamplighter (feet + CUT_Y), world space
  uCutV: { value: CAM_V.clone() },
  uCutR: { value: 3.4 },
  // light of the restored lamps as a map (light.js, written by render.js): r = everything (soft bounce), g = lamps that have no real light at the moment
  uField: { value: null }, uFieldR: { value: new THREE.Vector4(0, 0, 1, 1) }, uFieldC: { value: new THREE.Color(0xffb060) }, uFieldK: { value: new THREE.Vector2(.1, 1) },
};

/**
 * Patches a built-in lit material. EVERY lit material must go through here: it also adds the light map of the district (warm light of all burning street lamps).
 *  cutaway: fragments standing between the camera and the lamplighter are cut away. true = the full radius uCutR (buildings, everything tall);
 *           a number = that radius in world units (props, vehicles, people: about 1.8, just enough to keep him visible behind them)
 *  rim:     {color:0xRRGGBB, strength:0..2, power:2..4} faint view-dependent rim (use on characters)
 *  flash:   uniform {value:0..1} -> lerps output to white (hit flash)
 */
export function patchMaterial(mat, { cutaway = false, rim = null, flash = null } = {}) {
  if (cutaway) mat.side = THREE.DoubleSide;
  mat.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, { uPlayer: uniforms.uPlayer, uCutV: uniforms.uCutV, uCutR: uniforms.uCutR, uField: uniforms.uField, uFieldR: uniforms.uFieldR, uFieldC: uniforms.uFieldC, uFieldK: uniforms.uFieldK });
    if (rim) { sh.uniforms.uRimC = { value: new THREE.Color(rim.color) }; sh.uniforms.uRimS = { value: new THREE.Vector2(rim.strength ?? .6, rim.power ?? 2.5) }; }
    if (flash) sh.uniforms.uFlash = flash;
    {
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vCutW;')
        .replace('#include <project_vertex>', `#include <project_vertex>
          { vec4 cw = vec4(transformed,1.);
          #ifdef USE_INSTANCING
            cw = instanceMatrix*cw;
          #endif
          vCutW = (modelMatrix*cw).xyz; }`);
    }
    let f = sh.fragmentShader.replace('#include <common>', `#include <common>
      uniform vec3 uPlayer; uniform vec3 uCutV; uniform float uCutR;
      ${typeof cutaway === 'number' ? `#define CUT_R ${cutaway.toFixed(2)}\n#define CUT_N .25` : '#define CUT_R uCutR\n#define CUT_N .5'}
      varying vec3 vCutW; uniform sampler2D uField; uniform vec4 uFieldR; uniform vec3 uFieldC; uniform vec2 uFieldK;
      ${rim ? 'uniform vec3 uRimC; uniform vec2 uRimS;' : ''}
      ${flash ? 'uniform float uFlash;' : ''}`);
    if (cutaway) {
      f = f.replace('#include <clipping_planes_fragment>', `#include <clipping_planes_fragment>
        { vec3 d = vCutW-uPlayer; float al = dot(d,uCutV); float pr = length(d-al*uCutV);
          float h = vCutW.y-(uPlayer.y-${CUT_Y.toFixed(2)});
          float n = fract(52.9829189*fract(dot(floor(gl_FragCoord.xy),vec2(.06711056,.00583715))));
          vec3 g = normalize(cross(dFdx(vCutW),dFdy(vCutW))); if (dot(g,uCutV)<0.) g = -g; // a face can only hide him if he is behind its plane: walls he stands in front of stay whole
          if (al>.5 && h>.3 && dot(d.xz,normalize(uCutV.xz)) > -.15 && dot(d,g) > .06 && pr < CUT_R - n*CUT_N) discard; }`)
      .replace('#include <opaque_fragment>', `if (!gl_FrontFacing) outgoingLight = vec3(.012,.015,.02);
        #include <opaque_fragment>`);
    }
    let tail = `{ vec3 wn = inverseTransformDirection(normalize(normal),viewMatrix); vec2 fuv = (vCutW.xz+wn.xz*.75-uFieldR.xy)*uFieldR.zw; vec2 fl = texture2D(uField,fuv).rg*2.; fl *= step(0.,min(min(fuv.x,fuv.y),min(1.-fuv.x,1.-fuv.y)))*(1.-smoothstep(3.6,10.,vCutW.y)); outgoingLight += diffuseColor.rgb*uFieldC*dot(fl,uFieldK)*(.68+.32*wn.y); }\n`;
    if (rim) tail += `{ float fr = pow(clamp(1.-dot(normalize(vNormal),normalize(vViewPosition)*0.+vec3(0.,0.,1.)),0.,1.),uRimS.y); outgoingLight += uRimC*fr*uRimS.x*(.55+.45*normalize(vNormal).y); }\n`;
    if (flash) tail += `outgoingLight = mix(outgoingLight, vec3(2.6)*(.16+.84*pow(clamp(dot(normalize(vNormal),vec3(.28,.74,.61)),0.,1.),1.6)), clamp(uFlash,0.,1.));\n`;
    if (tail) f = f.replace('#include <opaque_fragment>', tail + '#include <opaque_fragment>');
    sh.fragmentShader = f;
  };
  mat.customProgramCacheKey = () => `p${cutaway === true ? 1 : cutaway || 0}_${rim ? 1 : 0}${flash ? 1 : 0}`;
  return mat;
}

const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _p = new THREE.Vector3(), _s = new THREE.Vector3(), _c = new THREE.Color();
/** thin dark inverted hull around a skinned character, so it separates from busy ground. Child of the mesh: shares its skeleton and visibility. */
export function addOutline(mesh, width = .03, color = 0x040507) {
  const m = new THREE.MeshBasicMaterial({ color, side: THREE.BackSide });
  m.onBeforeCompile = sh => { sh.vertexShader = sh.vertexShader.replace('#include <begin_vertex>', `vec3 transformed = position + normal*${width.toFixed(4)};`); };
  m.customProgramCacheKey = () => 'outline' + width;
  const o = new THREE.SkinnedMesh(mesh.geometry, m); o.bindMode = 'detached'; o.bind(mesh.skeleton, new THREE.Matrix4()); o.boundingSphere = mesh.boundingSphere; mesh.add(o); return o;
}

/**
 * GeoBuilder: accumulate coloured primitives into ONE BufferGeometry (position, normal, color, uv).
 * UVs are world-planar (box-projected, 1 uv unit = `uvScale` metres) so tiling textures never stretch.
 * add(geometry, {color, pos:[x,y,z], rot:[x,y,z], scale:[x,y,z], shade}) ; helpers box/cyl/cone/sphere/torus.
 */
export class GeoBuilder {
  constructor(uvScale = 4) { this.P = []; this.N = []; this.C = []; this.U = []; this.uvScale = uvScale; }
  add(geo, { color = 0xffffff, pos = [0, 0, 0], rot = [0, 0, 0], scale = [1, 1, 1], shade = 0, topColor = null } = {}, matrix = null) {
    const g = geo.index ? geo.toNonIndexed() : geo;
    _e.set(rot[0], rot[1], rot[2]); _q.setFromEuler(_e); _p.fromArray(pos); _s.fromArray(scale);
    _m.compose(_p, _q, _s); if (matrix) _m.premultiply(matrix);
    const nm = new THREE.Matrix3().getNormalMatrix(_m);
    const pa = g.attributes.position, na = g.attributes.normal; const v = new THREE.Vector3(), n = new THREE.Vector3();
    _c.set(color); const r = _c.r, gg = _c.g, b = _c.b; let tr = r, tg = gg, tb = b; if (topColor != null) { _c.set(topColor); tr = _c.r; tg = _c.g; tb = _c.b; }
    for (let i = 0; i < pa.count; i++) {
      v.fromBufferAttribute(pa, i).applyMatrix4(_m); n.fromBufferAttribute(na, i).applyMatrix3(nm).normalize();
      this.P.push(v.x, v.y, v.z); this.N.push(n.x, n.y, n.z);
      const top = n.y > .7, k = 1 - shade * (n.y < -.3 ? 1 : 0);
      this.C.push((top ? tr : r) * k, (top ? tg : gg) * k, (top ? tb : b) * k);
      const ax = Math.abs(n.x), ay = Math.abs(n.y), az = Math.abs(n.z), s = 1 / this.uvScale;
      if (ay >= ax && ay >= az) this.U.push(v.x * s, v.z * s); else if (ax >= az) this.U.push(v.z * s, v.y * s); else this.U.push(v.x * s, v.y * s);
    }
    return this;
  }
  box(w, h, d, o, m) { return this.add(new THREE.BoxGeometry(w, h, d), o, m); }
  cyl(rt, rb, h, seg, o, m) { return this.add(new THREE.CylinderGeometry(rt, rb, h, seg), o, m); }
  cone(r, h, seg, o, m) { return this.add(new THREE.ConeGeometry(r, h, seg), o, m); }
  sphere(r, ws, hs, o, m) { return this.add(new THREE.SphereGeometry(r, ws, hs), o, m); }
  ico(r, det, o, m) { return this.add(new THREE.IcosahedronGeometry(r, det), o, m); }
  torus(r, t, rs, ts, o, m) { return this.add(new THREE.TorusGeometry(r, t, rs, ts), o, m); }
  get empty() { return this.P.length === 0; }
  build() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.P, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(this.N, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.C, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(this.U, 2));
    g.computeBoundingSphere(); g.computeBoundingBox(); return g;
  }
}
