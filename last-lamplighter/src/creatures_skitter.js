// SKITTERERS: quick knots of darkness on many legs. All of them are one instanced mesh; body, legs and tails are posed in the vertex shader from the walked distance.
import { THREE, clamp, damp, smooth, angDiff, TAU, RNG, CAM_V } from './shared.js';
import { darkMaterial, dress, Lofter } from './creatures_kit.js';

const LEGS = 10, STRIDE = .92;
function model() {
  const L = new Lofter({ aT: 4, aE: 4 }), r = new RNG(911); // aT: kind (0 body 1 leg 2 eye 3 tail), then leg: place along, ring angle, radius; eye: size
  { const g = new THREE.IcosahedronGeometry(1, 3), p = g.attributes.position, map = new Map(); for (let i = 0; i < p.count; i++) { const k = [p.getX(i), p.getY(i), p.getZ(i)].map(v => v.toFixed(3)).join(); if (!map.has(k)) map.set(k, L.v(p.getX(i), p.getY(i), p.getZ(i), { aT: [0, 0, 0, 0] })); L.I.push(map.get(k)); } }
  const strand = (kind, e, n, seg, rad) => { const i0 = L.n; for (let k = 0; k <= n; k++) for (let i = 0; i < seg; i++) { L.v(0, 0, 0, { aT: [kind, k / n, i / seg * TAU, rad(k / n)], aE: e }); if (k < n) { const j = (i + 1) % seg, A = i0 + k * seg, B = A + seg; L.I.push(A + i, A + j, B + i, A + j, B + j, B + i); } } };
  for (let i = 0; i < LEGS; i++) { const s = i % 2 ? -1 : 1, k = i >> 1, u = k / (LEGS / 2 - 1); strand(1, [s, u, (k % 2 ^ i % 2) * .5 + r.range(-.07, .07), r.range(.85, 1.18)], 8, 5, t => .052 * (1 - t) ** .7 + .014 * (1 - t ** 6)); } // side, front..back, phase, length
  for (let i = 0; i < 4; i++) strand(3, [(i - 1.5) * .55, r.range(.7, 1.2), i * 1.9, 0], 7, 5, t => .075 * (1 - t) + .001);
  for (const [x, y, z, s] of [[.42, .62, .66, .052], [-.36, .66, .66, .058], [.1, .86, .5, .034], [-.78, .5, .4, .03], [.02, .5, .86, .03]]) { const i0 = L.n, g = new THREE.IcosahedronGeometry(1, 0), p = g.attributes.position; for (let i = 0; i < p.count; i++) { L.v(p.getX(i), p.getY(i), p.getZ(i), { aT: [2, s, 0, 0], aE: [x, y, z, r.next()] }); L.I.push(i0 + i); } }
  return L.build();
}
// iA: distance walked in strides, moving 0..1, front legs raised 0..1, dissolve; iB: seed, hiding 0..1, eyes, speed tilt
const PARS = `attribute vec4 aT, aE, iA, iB;
  vec3 kPose(vec3 p){ float r = iA.z*.72-iB.w*.16, c = cos(r), s = sin(r); p.z += .1; p = vec3(p.x, c*p.y+s*p.z, c*p.z-s*p.y); p.z -= .1; p.y += mix(.31,.1,iB.y)+iA.z*.07+iA.y*.035*sin(iA.x*12.566); return p; }
  vec3 kBody(vec3 d){ float n = cn3(d*1.5+vec3(iB.x,uTime*.6,iB.x*.7)), m = cn3(d*3.7+vec3(iB.x*2.,-uTime*.8,0.)); vec3 p = d*vec3(.235,.2,.34)*(.5+.62*n+.42*m); p *= mix(vec3(1.),vec3(1.35,.42,1.2),iB.y); return kPose(p); }
  vec3 kLeg(float t){ float s = aE.x, u = aE.y, F = max(1.-u*2.2,0.); vec3 H = kPose(vec3(s*.13,-.02,.2-.42*u));
    float a = fract(iA.x+aE.z+iB.x), A = .24*iA.y; vec2 w = a < .5 ? vec2(A-4.*A*a,0.) : vec2(-A+2.*A*smoothstep(0.,1.,a*2.-1.),.15*iA.y*sin((a-.5)*6.2832)); float sp = mix(1.,.72,iB.y);
    vec3 G = vec3(s*(.44-.1*abs(u-.5))*sp, 0., (.46-.9*u)*sp)*aE.w; G.z += w.x; G.y += w.y+.015; G.xz += (1.-iA.y)*.03*vec2(sin(uTime*2.1+u*9.+s),cos(uTime*1.7+u*7.+s*2.));
    vec3 Q = vec3(s*(.3+.05*sin(uTime*21.+s)+.16*u*4.),1.02-.6*u+.05*sin(uTime*33.+s*2.+iB.x),.52+.07*sin(uTime*26.+iB.x+s)); G = mix(G,Q,iA.z*step(.01,F)*min(1.,F*1.6));
    vec3 Kn = mix(H,G,.46)+vec3(s*.1,mix(.3,.1,iB.y)*aE.w*(1.-.35*iA.z*F),0.), C = 2.*Kn-.5*(H+G); return mix(mix(H,C,t),mix(C,G,t),t); }
  vec3 kTail(float t){ float l = .62*aE.y*(1.+.3*iA.y); vec3 H = kPose(vec3(aE.x*.2,-.04,-.2)), G = vec3(aE.x*(.42-.2*iA.y)+.1*sin(uTime*(1.3+5.*iA.y)+aE.z-t*3.)*t,.03+.07*iA.y*t,-.24-l*t); return mix(H,G,smoothstep(0.,.45,t)); }
  void creature(out vec3 p, out vec3 n){ vCr = vec3(iA.w,-1.,1.); n = vec3(0.,1.,0.);
    if (aT.x < .5) { vec3 d = position; p = kBody(d); vNp = d*.55+iB.x; vCr.x += iB.y*.25*(1.-iA.w)*smoothstep(.2,-.5,d.y);
      #ifndef CR_DEPTH
      vec3 a = normalize(cross(d,vec3(.31,.2,.93))), b = cross(d,a); n = normalize(cross(kBody(normalize(d+a*.12))-p,kBody(normalize(d+b*.12))-p));
      #endif
    } else if (aT.x > 1.5 && aT.x < 2.5) { vec3 d = normalize(aE.xyz); float bl = step(.06,fract(uTime*.31+iB.x*3.+aE.w*.05)); p = kBody(d)+d*.012+position*aT.y*vec3(1.,.25+.75*bl,1.)*step(.02,iB.z); n = position; vNp = p; vCr.y = iB.z*(.8+.2*sin(uTime*5.+aE.w*40.)); }
    else { float t = aT.y; bool l = aT.x < 1.5; p = l ? kLeg(t) : kTail(t); vec3 q = l ? kLeg(t+.04) : kTail(t+.04), T = normalize(q-p+vec3(0.,0.,.0001)), U = normalize(cross(T,vec3(.13,.2,1.))), V = cross(T,U); n = U*cos(aT.z)+V*sin(aT.z); p += n*aT.w; vNp = p*1.4+iB.x+aE.z; vCr.x += (l ? .3*t*t : .75*t*t)*(1.-iA.w); }
    p.y = max(p.y,.01); }`;

export function createSkitters(scene, shreds, max = 20) {
  const g = model(), aA = new THREE.InstancedBufferAttribute(new Float32Array(max * 4), 4), aB = new THREE.InstancedBufferAttribute(new Float32Array(max * 4), 4); aA.setUsage(THREE.DynamicDrawUsage); aB.setUsage(THREE.DynamicDrawUsage); g.setAttribute('iA', aA); g.setAttribute('iB', aB);
  const m = darkMaterial({}, { key: 'skit', cutaway: 0, rim: .15, power: 2.6, edge: [.11, .11, .12], pars: PARS, normal: 'vec3 cP, cN; creature(cP,cN); objectNormal = cN;', begin: '#ifdef CR_DEPTH\n{ vec3 cN; creature(transformed,cN); }\n#else\ntransformed = cP;\n#endif\n' });
  const mesh = dress(new THREE.InstancedMesh(g, m.mat, max), m), sph = mesh.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1); mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage); mesh.visible = false; scene.add(mesh);
  const pool = Array.from({ length: max }, () => ({ q: null })), M = new THREE.Matrix4(), Q = new THREE.Quaternion(), E = new THREE.Euler(), P = new THREE.Vector3(), S = new THREE.Vector3(), box = new THREE.Box3();
  return {
    mesh, material: m,
    update(dt, t, sim, gloom) {
      let n = 0; const man = sim.man; for (const a of pool) a.seen = false; box.makeEmpty();
      for (const p of sim.skitters) for (const q of p.list) {
        if (q.alpha <= .01 || Math.hypot(q.x - man.x, q.z - man.z) > 32 || n >= max) continue; let a = null, f = null; for (const b of pool) if (b.q === q) a = b; else if (!b.q) f ||= b; const first = !a; a ||= f; if (!a) continue;
        const st = p.state, h0 = sim.level.hAt(q.x, q.z), gy = h0 > -50 ? h0 : sim.level.bands?.[p.band]?.y ?? q.y; if (first) { a.q = q; a.f = q.face; a.y = gy; a.r = 0; a.h = st === 'hide' ? 1 : 0; a.mv = 0; a.x = q.x; a.z = q.z; a.s = (q.seed || 0) % 89 * .37; a.lean = 0; a.shed = 1; a.ey = 0; a.st = st; } a.seen = true;
        const v = dt > 0 && !first ? Math.hypot(q.x - a.x, q.z - a.z) / dt : 0; a.x = q.x; a.z = q.z; let face = q.face; if (st === 'hide') { const dx = man.x - q.x, dz = man.z - q.z, l = Math.hypot(dx, dz) || 1; face = Math.atan2(dx / l + CAM_V.x * 1.1, dz / l + CAM_V.z * 1.1); }
        const df = angDiff(a.f, face); a.f += df * (1 - Math.exp(-(st === 'hide' ? 3 : 18) * dt)); a.lean = damp(a.lean, clamp(df * 1.2, -.4, .4), 10, dt); a.y = damp(a.y, gy, 16, dt); a.mv = damp(a.mv, smooth(.2, 2.5, v), 12, dt); a.r = damp(a.r, st === 'gather' ? 1 : 0, st === 'gather' ? 6 : 14, dt); a.h = damp(a.h, st === 'hide' ? 1 : 0, st === 'hide' ? 3 : 11, dt);
        const al = clamp(q.alpha, 0, 1), tr = a.r * .014, w = .22 * a.mv * Math.sin(q.gait * 1.1 + a.s), sx = Math.cos(a.f) * w, sz = -Math.sin(a.f) * w, X = q.x + sx + tr * Math.sin(t * 61 + a.s), Z = q.z + sz + tr * Math.sin(t * 53 + a.s * 2), k = .98 + .24 * (a.s % 1);
        M.compose(P.set(X, a.y, Z), Q.setFromEuler(E.set(0, a.f + .1 * a.mv * Math.sin(q.gait * 2.2), -a.lean * a.mv)), S.setScalar(k * (st === 'gone' ? .5 + .5 * al : 1))); mesh.setMatrixAt(n, M); box.expandByPoint(P);
        a.ey = damp(a.ey, st === 'gather' ? 1.2 : st === 'rush' ? .9 : st === 'hide' ? .7 : .55, 8, dt); const dis = st === 'gone' ? 1.02 * (1 - al) : Math.max(1.02 * (1 - smooth(0, .9, al)), a.h * .3); aA.setXYZW(n, q.gait / STRIDE, a.mv, a.r, dis); aB.setXYZW(n, a.s, a.h, a.ey * smooth(.03, .28, al), a.mv); n++;
        gloom.add(X, a.y, Z, .62 + .2 * a.h, .74 + .25 * a.mv + .1 * a.h, a.f, .85 * smooth(0, .7, al), a.s, .3);
        a.shed -= dt * (st === 'gone' ? 12 * al : st === 'scatter' ? 5 : st === 'rush' ? 2.2 : st === 'gather' ? 1.5 : 0); if (a.shed < 0) { const r = shreds.r; a.shed = r.range(.6, 1.4); shreds.add(X, a.y + .25, Z, r.range(-.6, .6), r.range(.3, 1), r.range(-.6, .6), r.range(.14, .3), r.range(.5, 1.2), .25); }
      }
      for (const a of pool) if (a.q && !a.seen) a.q = null; mesh.count = n; mesh.visible = n > 0; if (n) { mesh.instanceMatrix.needsUpdate = aA.needsUpdate = aB.needsUpdate = true; box.getBoundingSphere(sph); sph.radius += 1.3; }
    },
    clear() { for (const a of pool) a.q = null; mesh.visible = false; },
  };
}
