// HOLLOWS: huge slow heaps of darkness over an important place. One mesh each with shared geometry; heap, folds, tendrils and eyes live in the vertex shader.
// Light works on them from its own side: that flank sinks in, frays and is dragged away first.
import { THREE, clamp, damp, smooth, TAU, RNG } from './shared.js';
import { darkMaterial, dress, Lofter } from './creatures_kit.js';

const TEND = 15;
function model() {
  const L = new Lofter({ aT: 4, aE: 4 }), r = new RNG(5021), nu = 72, nv = 26; // aT: kind 0 heap, 1 tendril (place along, ring angle), 2 eye (lens x, y, dome)
  for (let j = 0; j <= nv; j++) for (let i = 0; i < nu; i++) { const v = Math.sin((j / nv) ** 1.15 * Math.PI / 2 * .995), c = Math.sqrt(1 - v * v), a = i / nu * TAU; L.v(Math.sin(a) * c, v, Math.cos(a) * c, { aT: [0, 0, 0, 0] }); if (j < nv) { const A = j * nu + i, B = j * nu + (i + 1) % nu; L.I.push(A, B, A + nu, B, B + nu, A + nu); } }
  for (let k = 0; k < TEND; k++) { const i0 = L.n, n = 16, seg = 6, e = [k / TEND * TAU + r.range(-.17, .17), r.range(.45, 1.05), r.range(.12, .23), k]; for (let j = 0; j <= n; j++) for (let i = 0; i < seg; i++) { L.v(0, 0, 0, { aT: [1, j / n, i / seg * TAU, r.next() < .4 ? 1 : 0], aE: e }); if (j < n) { const A = i0 + j * seg, m = (i + 1) % seg; L.I.push(A + i, A + seg + i, A + m, A + m, A + seg + i, A + seg + m); } } }
  // eyes look toward the camera's side; [azimuth from the camera, height, size]
  for (const [a, y, s] of [[.1, .52, .15], [-.3, .5, .14], [.55, .34, .12], [-.8, .36, .12], [.42, .68, .09], [1.05, .5, .1], [-1.15, .55, .09], [-.12, .28, .1], [-.5, .72, .08]]) { const i0 = L.n, c = Math.sqrt(1 - y * y), d = [Math.sin(a + Math.PI / 4) * c, y, Math.cos(a + Math.PI / 4) * c], ph = r.next(), e = [s, ph, r.range(-.35, .35), 0]; L.v(...d, { aT: [2, 0, 0, 1], aE: e }); for (let q = 1; q <= 3; q++) for (let i = 0; i < 14; i++) { const b = i / 14 * TAU, k = q / 3; L.v(...d, { aT: [2, Math.cos(b) * k, Math.sin(b) * k * (1 - .35 * Math.abs(Math.cos(b)) ** 3), 1 - k * k], aE: e }); const m = (i + 1) % 14; if (q === 1) L.I.push(i0, i0 + 1 + i, i0 + 1 + m); else { const A = i0 + 1 + (q - 2) * 14, B = A + 14; L.I.push(A + i, B + i, A + m, A + m, B + i, B + m); } } }
  return L.build();
}
// uA: k (size left), light on it 0..1, radius, height; uB: seed, dissolve, someone near 0..1, fear (shiver); uL: direction the light comes from (xz), how far it has crept away
const PARS = `attribute vec4 aT, aE; uniform vec4 uA, uB; uniform vec3 uL;
  float hK(float s){ return smoothstep(0.,1.,uA.x*1.95-.475*(1.+s)-uA.y*.3*max(s+.15,0.)); }
  float gFold;
  vec2 hOff(){ return -uL.xy*uL.z; }
  vec3 hShape(vec3 d){ float l = length(d.xz), v = clamp(d.y,-.15,1.), c = sqrt(max(0.,1.-v*v)); vec2 a = d.xz/max(l,.001); float s = dot(a,uL.xy)*c, k = hK(s), T = uTime;
    float n1 = cn3(d*1.35+vec3(uB.x,-T*.05,uB.x*1.7)), n2 = cn3(d*2.6+vec3(uB.x*2.1,T*.06,5.)), w = atan(a.x,a.y);
    // rolls of darkness that slide down slowly, and heavy drapes near the ground
    float ph = v*12.+n1*10.+n2*3.5+T*.24, f = .5+.5*sin(ph+.55*sin(ph)), g = (.5+.5*sin(w*6.+n1*9.+v*2.5+sin(T*.17+uB.x)*.7))*(1.-v)*(1.-v); f = f*sqrt(f)*(1.-.75*smoothstep(.72,1.,v)); float f2 = .5+.5*sin(v*27.+n1*15.+n2*12.+w*2.+T*.3); gFold = mix(f,g,.4*(1.-v))*.7+.3*f2;
    float rad = c*(.55+.46*n1+.14*n2)+.2*exp(-v*v*30.)+c*(.17*f+.13*g+.05*f2); rad *= 1.+.018*sin(T*.6+v*3.)+.02*uB.w*sin(T*23.+w*5.);
    float y = pow(max(v,0.),.86)*(.68+.46*n1+.1*n2+.09*f+.025*f2+.02*sin(T*.6)); y = d.y < 0. ? d.y*.4 : y;
    vec3 p = vec3(a.x*rad*uA.z, y*uA.w, a.y*rad*uA.z); p.xz *= mix(.1,1.,k); p.y *= mix(.05,1.,k)*mix(.22,1.,smoothstep(0.,.85,uA.x)); p.xz += hOff()*(1.-.35*v); return p; }
  vec3 hTend(float t){ float a = aE.x+(.42*sin(uTime*.23+aE.w*1.7+t*2.6)+.16*sin(uTime*.51+aE.w*3.1-t*6.))*t; vec2 d = vec2(sin(a),cos(a)); float s = dot(d,uL.xy), k = hK(s), away = (1.-uA.x)*max(-s,0.);
    float r = uA.z*(.88*mix(.08,1.,k)+t*aE.y*smoothstep(0.,.45,uA.x)*(1.05*k+.5*away)*(.9+.1*sin(uTime*.37+aE.w*2.3))), up = step(.62,fract(aE.w*.618)); vec3 p = vec3(d.x*r,0.,d.y*r); p.y = aE.z*(1.-t)*.6+.02+k*(.1*sin(t*9.-uTime*.8+aE.w)*(1.-t)*t+up*t*t*t*(.5+.25*sin(uTime*.6+aE.w))); p.xz += hOff(); return p; }
  void creature(out vec3 p, out vec3 n){ vCr = vec3(uB.y,-1.,1.); n = vec3(0.,1.,0.);
    if (aT.x < .5) { vec3 d = position; p = hShape(d); float fd = gFold, k = hK(dot(d.xz,uL.xy)); vNp = d*uA.z*.62+vec3(uB.x,uTime*.03,0.); vCr.x += (1.-uB.y)*((1.-smoothstep(0.,.1,d.y))*.4+(1.-k)*.62*smoothstep(1.,.9,uA.x)+uA.y*.35*max(dot(d.xz,uL.xy)-.1,0.)); vCr.z = .45+.95*fd;
      #ifndef CR_DEPTH
      vec3 a = normalize(cross(d,vec3(.31,.2,.93))), b = cross(d,a); n = normalize(cross(hShape(normalize(d+a*.05))-p,hShape(normalize(d+b*.05))-p));
      #endif
    } else if (aT.x < 1.5) { float t = aT.y; p = hTend(t); vec3 q = hTend(t+.04), T = normalize(q-p+vec3(0.,.00001,0.)), U = normalize(cross(T,vec3(0.02,1.,0.01))), V = cross(U,T); n = U*cos(aT.z)+V*sin(aT.z); p += n*aE.z*pow(max(1.-t,0.),.75)*vec3(1.15,.8,1.15)*(.9+.35*sin(t*14.-uTime*.9+aE.w))*mix(.25,1.,uA.x); vNp = p*.9+aE.w; vCr.x += (1.-uB.y)*.4*t*t*t; p.y = max(p.y,.012); }
    else { vec3 d = position; p = hShape(d); vec3 a = normalize(cross(d,vec3(.31,.2,.93))), b = cross(d,a), N = normalize(cross(hShape(normalize(d+a*.14))-p,hShape(normalize(d+b*.14))-p)+.0001); N = normalize(N*.6+d*.25+vec3(.5,.55,.5)); float k = hK(dot(d.xz,uL.xy));
      float o = sin(uTime*(.23+.12*aE.y)+aE.y*40.)+.5*sin(uTime*.61+aE.y*17.); o = smoothstep(-.35+.5*(1.-uB.z)-.6*uB.z,.75-.5*uB.z,o)*(1.-.75*uB.w)*step(.55,k)*step(.03,fract(uTime*.11+aE.y));
      vec3 X = normalize(cross(vec3(0.,1.,0.),N)), Y = cross(N,X); float ca = cos(aE.z), sa = sin(aE.z); vec2 e = vec2(aT.y,aT.z*(.06+.62*o)-.12*(1.-o)); e = vec2(e.x*ca-e.y*sa,e.x*sa+e.y*ca)*aE.x*(uA.z*.42)*step(.04,o); p += N*(.05+.05*aT.w)+X*e.x+Y*e.y; n = N; vNp = p; vCr.y = (.12+.85*aT.w*aT.w)*(.35+.65*o)*(.45+.3*uB.z)*(1.-uB.y); }
  }`;

export function createHollows(scene, shreds, max = 3) {
  const geo = model(), pool = []; const BEGIN = { normal: 'vec3 cP, cN; creature(cP,cN); objectNormal = cN;', begin: '#ifdef CR_DEPTH\n{ vec3 cN; creature(transformed,cN); }\n#else\ntransformed = cP;\n#endif\n' };
  for (let i = 0; i < max; i++) {
    const U = { uA: { value: new THREE.Vector4(1, 0, 2, 3) }, uB: { value: new THREE.Vector4(0, 1.02, 0, 0) }, uL: { value: new THREE.Vector3(1, 0, 0) } }, m = darkMaterial(U, { key: 'hollow', pars: PARS, rim: .14, power: 2.4, edge: [.095, .095, .105], ...BEGIN }), mesh = dress(new THREE.Mesh(geo, m.mat), m);
    mesh.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 1.2, 0), 7); mesh.visible = false; scene.add(mesh); pool.push({ h: null, U, mesh, k: 0, k1: 0, lx: 1, lz: 0, gx: 1, gz: 0, look: 0, tail: 0, y: 0, shed: 0, lit: 0, near: 0 });
  }
  /** where the light on it comes from: the brightest side in the light field */
  function light(a, h, sim) {
    const F = sim.level.field; let x = 0, z = 0; if (h.L) { x = h.L[0]; z = h.L[1]; } else if (F?.at) { const X = h.x0 ?? h.x, Z = h.z0 ?? h.z; for (let i = 0; i < 12; i++) { const q = i / 12 * TAU, s = Math.sin(q), c = Math.cos(q); for (let r = h.r * .8; r < 7; r += 1.7) { const v = F.at(X + s * r, Z + c * r); x += s * v; z += c * v; } } }
    const l = Math.hypot(x, z); if (l > .05) { a.gx = x / l; a.gz = z / l; } else { const dx = sim.man.x - h.x, dz = sim.man.z - h.z, q = Math.hypot(dx, dz) || 1; a.gx = dx / q; a.gz = dz / q; }
  }
  return {
    pool,
    update(dt, t, sim, gloom) {
      const m = sim.man, list = sim.level.hollows; for (const a of pool) if (a.h && !list.includes(a.h)) { a.h = null; a.mesh.visible = false; }
      for (const h of list) {
        const d = Math.hypot(h.x - m.x, h.z - m.z); let a = null, f = null; for (const q of pool) if (q.h === h) a = q; else if (!q.h) f ||= q; if (d > 40 || h.k <= 0 && !a) { if (a) { a.h = null; a.mesh.visible = false; } continue; } const first = !a; a ||= f; if (!a) continue;
        if (first) { a.h = h; const g = sim.level.hAt(h.x, h.z); a.y = g > -50 ? g : sim.level.bands?.[h.band]?.y ?? h.y ?? 0; a.k = h.k; a.tail = 0; a.look = 0; a.lit = 0; a.near = 0; light(a, h, sim); a.lx = a.gx; a.lz = a.gz; a.s = (h.seed || h.id || 1) % 53 * .73; }
        a.look -= dt; if (a.look < 0) { a.look = .3; light(a, h, sim); } a.lx = damp(a.lx, a.gx, 2, dt); a.lz = damp(a.lz, a.gz, 2, dt); const ll = Math.hypot(a.lx, a.lz) || 1;
        a.k = damp(a.k, h.k, 10, dt); const out = h.k <= .001 && h.state !== 'block'; a.tail = out ? Math.min(1, a.tail + dt / 1.3) : Math.max(0, a.tail - dt * 2); a.lit = damp(a.lit, clamp((h.lit || 0) / .34, 0, 1), 3, dt); a.near = damp(a.near, d < h.r + 5 ? 1 : 0, 1.5, dt);
        if (out && a.tail >= 1) { a.h = null; a.mesh.visible = false; continue; } const shr = h.state === 'shrink' || out, k = Math.max(a.k, .16 * (1 - a.tail)); a.fear = damp(a.fear || 0, shr ? 1 : 0, 4, dt);
        a.U.uA.value.set(k, a.lit, h.r, 1.1 + h.r * .98); a.U.uB.value.set(a.s, h.state === 'block' && h.k < .5 ? 1.02 * (1 - smooth(0, .5, h.k)) : a.tail * 1.02, a.near, a.fear); const e = 1 - a.k; a.U.uL.value.set(a.lx / ll, a.lz / ll, (.9 * e * e + .35 * e) * h.r * (h.state === 'block' ? .4 : 1) + a.tail * 2.2);
        a.mesh.position.set(h.x, a.y, h.z); a.mesh.visible = true; const o = a.U.uL.value; gloom.add(h.x - o.x * o.z, a.y, h.z - o.y * o.z, h.r * (.8 + 1.05 * k), h.r * (.8 + 1.05 * k), 0, .8 * smooth(0, .4, k) * (1 - a.tail), a.s, .12);
        a.shed -= dt * (shr ? 15 * (1 - a.tail) : .8 + 5 * a.lit); let n = 0; while (a.shed < 0 && n++ < 3) { const r = shreds.r, q = Math.atan2(o.x, o.y) + r.range(-1.5, 1.5) * (shr || a.lit > .2 ? 1 : 2), c = h.r * r.range(.5, 1.05) * Math.max(.4, k), v = shr ? r.range(1.2, 3.2) : .3; a.shed += r.range(.6, 1.4); shreds.add(h.x - o.x * o.z + Math.sin(q) * c, a.y + r.range(.2, 2.6) * Math.max(.25, k), h.z - o.y * o.z + Math.cos(q) * c, -o.x * v, r.range(0, .7), -o.y * v, r.range(.3, .8), r.range(.9, 2.2), shr ? .1 : .45); }
      }
    },
    clear() { for (const a of pool) { a.h = null; a.mesh.visible = false; } },
  };
}
