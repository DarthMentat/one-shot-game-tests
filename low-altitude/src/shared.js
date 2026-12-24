// three.js side helpers: camera constants, shared uniforms, the lit material patch. The simulation never imports this file.
import * as THREE from 'three';
export { THREE }; export * from './data.js';

// Orthographic camera, yaw 45 deg, elevation 40 deg, never turns. V = unit vector from the scene TOWARD the camera.
export const CAM_ELEV = 40 * Math.PI / 180, VIEW_H = 21.5; // world units of screen height at zoom 1
export const CAM_V = new THREE.Vector3(Math.SQRT1_2 * Math.cos(CAM_ELEV), Math.sin(CAM_ELEV), Math.SQRT1_2 * Math.cos(CAM_ELEV));

export const uniforms = {
  uPixel: { value: 1 }, // 0 = pixel filter off
  uChunk: { value: 1 }, // width of a drop or flake in pixels of the scene picture: 1, more when the pixel filter is off
  uTime: { value: 0 }, uPlayer: { value: new THREE.Vector3() }, uCutV: { value: CAM_V.clone() }, uCutR: { value: 2.7 },
  // light of all lamps as a colour map over the battlefield (render.js): xz -> rgb
  uField: { value: null }, uFieldR: { value: new THREE.Vector4(0, 0, 1, 1) },
  uSky: { value: new THREE.Color(0x6f86b4) }, uGround: { value: new THREE.Color(0x303030) }, uSun: { value: new THREE.Vector3(0, 1, 0) }, uSunC: { value: new THREE.Color(1, 1, 1) }, // for reflections in metal and glass
  uDust: { value: new THREE.Vector4(.3, .3, .3, 0) }, uRock: { value: new THREE.Color(.3, .3, .3) }, uNight: { value: 0 }, uWet: { value: 0 },
  uRefl: { value: null }, uReflM: { value: new THREE.Matrix4() }, uWaterY: { value: -99 }, // planar reflection for water
};
export const setSRGB = (c, hex) => c.set(hex); // colours given as 0xRRGGBB are sRGB; three converts them to linear

export const NOISE = `
float h31(vec3 p){ p=fract(p*.1031); p+=dot(p,p.zyx+31.32); return fract((p.x+p.y)*p.z); }
float vnoise(vec3 p){ vec3 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); return mix(mix(mix(h31(i),h31(i+vec3(1,0,0)),f.x),mix(h31(i+vec3(0,1,0)),h31(i+vec3(1,1,0)),f.x),f.y),mix(mix(h31(i+vec3(0,0,1)),h31(i+vec3(1,0,1)),f.x),mix(h31(i+vec3(0,1,1)),h31(i+vec3(1,1,1)),f.x),f.y),f.z); }`;

/** GLSL for the fragment stage: adds the lamp map and a cheap sky reflection to outgoingLight. Needs: vec3 wPos, wN (world normal), view vector toward the camera = uCutV */
export const LIGHT_PARS = `uniform sampler2D uField; uniform vec4 uFieldR; uniform vec3 uSky,uGround,uSun,uSunC,uCutV; uniform float uNight;
vec3 lampMap(vec3 w, vec3 n){ vec2 u=(w.xz+n.xz*.9-uFieldR.xy)*uFieldR.zw; vec3 f=texture2D(uField,u).rgb; f*=f*4.; return f*step(0.,min(min(u.x,u.y),min(1.-u.x,1.-u.y)))*(1.-smoothstep(3.,11.,w.y))*(.66+.34*n.y); }
vec3 skyRefl(vec3 n, float rough){ vec3 r=reflect(-uCutV,n); float h=r.y; vec3 s=mix(uGround,uSky,smoothstep(-.25-rough*.5,.3+rough*.5,h)); s+=uSunC*.22*exp(-abs(h-.06)*(9.-7.*rough))*(.5+.5*dot(normalize(r.xz+1e-4),normalize(uSun.xz+1e-4))); return s; }`;

/** Adds the lamp map + sky reflections to any built-in lit material (terrain, roads, water ...). extra: { vert, frag, color, tail, uniforms, key } GLSL inserted after begin_vertex / before main / after the base colour (diffuseColor) / before output */
export function patchLit(mat, extra = {}) {
  mat.onBeforeCompile = sh => {
    Object.assign(sh.uniforms, uniforms, extra.uniforms || {});
    sh.vertexShader = sh.vertexShader.replace('#include <common>', `#include <common>\nvarying vec3 wPos; ${extra.vpars || ''}`).replace('#include <project_vertex>', `${extra.vert || ''}\n#include <project_vertex>\n{ vec4 q=vec4(transformed,1.);
      #ifdef USE_INSTANCING
      q=instanceMatrix*q;
      #endif
      wPos=(modelMatrix*q).xyz; }`);
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec3 wPos; uniform float uTime,uWet,uWaterY; uniform vec3 uPlayer; ${LIGHT_PARS}${NOISE}${extra.frag || ''}`)
      .replace('#include <color_fragment>', `#include <color_fragment>\n${extra.color || ''}`).replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>\n${extra.rough || ''}`).replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>\n${extra.normal || ''}`)
      .replace('#include <opaque_fragment>', `{ vec3 wN=inverseTransformDirection(normalize(normal),viewMatrix); outgoingLight+=diffuseColor.rgb*lampMap(wPos,wN); outgoingLight+=mix(vec3(.04),diffuseColor.rgb,metalnessFactor)*skyRefl(wN,roughnessFactor)*(1.-roughnessFactor*.75); ${extra.tail || ''} }\n#include <opaque_fragment>`);
  };
  mat.customProgramCacheKey = () => 'lit' + (extra.key || ''); return mat;
}
