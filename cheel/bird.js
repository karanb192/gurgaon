// The black kite, built feather by feather. Three arm bones a side carry about 120 feathers each; twelve more make the tail.
// Every frame the feathers are laid again from the pose, so spreading, folding, twisting and bending all come from the flight.
import * as THREE from '../vendor/three.js';
import { hash } from '../lib/city.js';

const clamp = (v, a, b) => v < a ? a : v > b ? b : v, lerp = (a, b, t) => a + (b - a) * t, D = Math.PI / 180;
const VS = [0, .2, .4, .54, .67, .79, .89, .96, 1], NV = VS.length, NU = 3;
const SHAPE = { // half-width along the feather
  finger: [.5, .86, 1, .97, .70, .60, .52, .36, .06], broad: [.5, .82, 1, 1, 1, .97, .84, .56, .12], covert: [.7, .95, 1, 1, .98, .9, .72, .46, .1], tail: [.45, .72, .9, .97, 1, 1, .95, .74, .3] };
const C = s => new THREE.Color(s);

export class Kite {
  constructor({ young = false, scale = 1.55 } = {}) {
    this.group = new THREE.Group(); this.root = new THREE.Group(); this.root.scale.setScalar(scale); this.group.add(this.root); this.young = young;
    this.ph = 0; this.pose = { ext: 1, exL: 1, exR: 1, sho: .1, elb: 0, wri: 0, flex: .1, fan: 1, spread: .5, ttw: 0, tp: 0, tw: 0, legs: 0, perch: 0, hr: 0, hy: 0, hp: 0 };
    this._feathers(); this._body(); this._bits(); this.update(1 / 60, { V: 12, bank: 0, roll: 0, cl: .5, load: 1, flapping: 0, tuck: 0, gamma: -.07, perched: null, w: { x: 0, y: 0, z: 0 } }, {});
  }
  _mat() {
    if (Kite.mat) return Kite.mat;
    const m = Kite.mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .78, side: THREE.DoubleSide });
    m.onBeforeCompile = s => {
      Object.assign(s.uniforms, Kite.light);
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 fx;varying vec4 vX;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvX=fx;');
      s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
        varying vec4 vX;uniform vec3 uRim;uniform vec2 uAmb;float q1(vec2 p){p=fract(p*vec2(.1031,.1030));p+=dot(p,p.yx+33.33);return fract((p.x+p.y)*p.x);}float qn(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(q1(i),q1(i+vec2(1,0)),f.x),mix(q1(i+vec2(0,1)),q1(i+vec2(1,1)),f.x),f.y);}`)
        .replace('#include <color_fragment>', `#include <color_fragment>
        float ty=floor(vX.z+.5),u=vX.x,v=vX.y,sd=vX.w;
        if(ty<4.5){float au=abs(u),fw=fwidth(u)+.001,near=1.-smoothstep(.1,.5,fw);
          float barb=sin((au*2.2-v*9.)*46.+sd*20.)*.5+.5;diffuseColor.rgb*=1.-.13*barb*near;
          if(ty<1.5||ty>3.5){float b=smoothstep(.15,.75,sin(v*(ty>3.5?52.:40.)+sd*2.+au*1.2));diffuseColor.rgb*=1.-.36*b*(ty>3.5?1.:smoothstep(.95,.35,v));diffuseColor.rgb*=mix(1.,.62,smoothstep(.8,1.,v));}
          else{diffuseColor.rgb*=mix(.58,1.,smoothstep(.15,.62,v));diffuseColor.rgb*=1.-.35*(1.-smoothstep(.0,.34,au))*step(ty,2.5);diffuseColor.rgb=mix(diffuseColor.rgb,diffuseColor.rgb*1.7+.03,smoothstep(.80,.97,max(v,au*.96))*.6);}
          float sh=1.-smoothstep(.03,.03+fw*1.2+.02,au);diffuseColor.rgb=mix(diffuseColor.rgb,diffuseColor.rgb*(ty<1.5?1.7:.5)+.012,sh*.7*step(v,.96));
          diffuseColor.rgb*=1.-.22*smoothstep(.75,1.,au);
        }else{float k=qn(vec2(u*26.+sd,v*15.))*.6+qn(vec2(u*60.,v*34.))*.4;float st=smoothstep(.45,.8,qn(vec2(u*44.,v*7.)));diffuseColor.rgb*=.74+.5*k;diffuseColor.rgb*=1.-.42*st;}`)
        .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        #if NUM_DIR_LIGHTS>0
        if(vX.z<4.6){float bl=max(dot(-normal,directionalLights[0].direction),0.);totalEmissiveRadiance+=pow(diffuseColor.rgb,vec3(.72))*vec3(1.,.62,.34)*directionalLights[0].color*bl*.105*smoothstep(.1,.7,vX.y);}
        #endif
        {float rim=1.-abs(dot(normal,normalize(vViewPosition)));totalEmissiveRadiance+=diffuseColor.rgb*uAmb.x+mix(uRim,vec3(1.),.15)*rim*rim*rim*uAmb.y*(.35+diffuseColor.rgb);}`);
    };
    return m;
  }
  _feathers() {
    const F = this.F = [], y = this.young ? 1.25 : 1;
    const add = o => F.push(Object.assign({ row: 0, tint: '#2b1f18', w: .026, len: .2, lift: 0, type: 0, shape: 'broad' }, o));
    for (const s of [1, -1]) {
      for (let i = 0; i < 10; i++) { const t = i / 9, finger = i > 3; add({ s, bone: 2, at: .04 + .96 * t, t, kind: 'P', len: [.232, .246, .263, .284, .312, .338, .354, .352, .325, .268][i], w: finger ? .0265 : .028, shape: finger ? 'finger' : 'broad', type: 0, tint: i < 5 ? '#4e3b2c' : '#241a15', lift: -.0006 * i }); }
      for (let i = 0; i < 12; i++) { const t = i / 11; add({ s, bone: 1, at: 1 - t * .97, t, kind: 'S', len: .226 - .02 * t, w: .029, type: 1, tint: '#33261d', lift: .0005 * i }); }
      for (let i = 0; i < 5; i++) { const t = i / 4; add({ s, bone: 0, at: .95 - t * .85, t, kind: 'T', len: .222 - .055 * t, w: .037, type: 1, tint: '#3d2d22', lift: .0075 + .0012 * i }); }
      const rows = [[24, .46, .021, '#54402f', .0052, 0], [22, .305, .021, '#8a6d4e', .0095, .012], [20, .19, .019, '#5c4433', .0125, .026], [20, .13, .017, '#4c382a', .0135, .040]];
      rows.forEach(([n, len, w, tint, lift, fwd], r) => { for (let i = 0; i < n; i++) { const t = i / (n - 1); add({ s, kind: 'C', row: r, t, k: len, w, tint: hash(i + r * 30) > .5 ? tint : '#' + C(tint).multiplyScalar(.86).getHexString(), lift, fwd, type: 2, shape: 'covert', len: .1 }); } });
      const low = [[22, .5, .022, '#7c6349', -.0045, 0], [20, .28, .021, '#6a4c36', -.0085, .014], [18, .17, .02, '#5c402e', -.0115, .03]];
      low.forEach(([n, len, w, tint, lift, fwd], r) => { for (let i = 0; i < n; i++) { const t = i / (n - 1); add({ s, kind: 'C', row: r, t, k: len, w, tint: r === 0 && t > .62 ? '#b9a78c' : tint, lift, fwd, type: 3, shape: 'covert', len: .1 }); } });
    }
    for (let i = 0; i < 12; i++) { const q = (i - 5.5) / 5.5; add({ s: 0, kind: 'R', q, len: .238 + .062 * Math.pow(Math.abs(q), 1.5), w: .0265, type: 4, shape: 'tail', tint: Math.abs(q) > .9 ? '#4f3a2a' : '#6f5239', lift: -.0012 * Math.abs(i - 5.5) }); }
    for (let i = 0; i < 9; i++) { const q = (i - 4) / 4; add({ s: 0, kind: 'U', q, len: .1, w: .02, type: 2, shape: 'covert', tint: '#5a4331', lift: .004 }); }
    const n = F.length, nv = n * NV * NU, col = new Float32Array(nv * 3), fx = new Float32Array(nv * 4), idx = new Uint16Array(n * (NV - 1) * (NU - 1) * 6); let k = 0, v = 0;
    F.forEach((f, i) => { const c = C(f.tint).multiplyScalar(y * (.9 + .2 * hash(i))); for (let a = 0; a < NV; a++) for (let b = 0; b < NU; b++, v++) { col.set([c.r, c.g, c.b], v * 3); fx.set([b - 1, VS[a], f.type, hash(i + 3)], v * 4); if (a < NV - 1 && b < NU - 1) { idx.set([v, v + 1, v + NU, v + 1, v + NU + 1, v + NU], k); k += 6; } } });
    const g = this.fg = new THREE.BufferGeometry(); this.fp = new Float32Array(nv * 3); this.fn = new Float32Array(nv * 3); g.setAttribute('position', new THREE.BufferAttribute(this.fp, 3).setUsage(THREE.DynamicDrawUsage)); g.setAttribute('normal', new THREE.BufferAttribute(this.fn, 3).setUsage(THREE.DynamicDrawUsage)); g.setAttribute('color', new THREE.BufferAttribute(col, 3)); g.setAttribute('fx', new THREE.BufferAttribute(fx, 4)); g.setIndex(new THREE.BufferAttribute(idx, 1));
    const m = this.fm = new THREE.Mesh(g, this._mat()); m.frustumCulled = false; m.castShadow = true; m.receiveShadow = false; this.root.add(m);
  }
  _body() {
    const S = [[-.268, .017, .008, .009], [-.258, .021, .018, .019], [-.236, .028, .029, .029], [-.205, .031, .0345, .034], [-.172, .024, .036, .036], [-.135, .013, .044, .044], [-.09, .004, .057, .055], [-.035, -.004, .066, .064], [.03, -.007, .064, .06], [.09, -.003, .052, .047], [.145, .004, .038, .032], [.195, .009, .026, .019], [.235, .011, .012, .009]];
    const N = 30, M = 16, at = u => { const x = u * (S.length - 1), i = Math.min(S.length - 2, x | 0), f = x - i, p = S[Math.max(0, i - 1)], a = S[i], b = S[i + 1], q = S[Math.min(S.length - 1, i + 2)]; return a.map((_, k) => .5 * (2 * a[k] + (b[k] - p[k]) * f + (2 * p[k] - 5 * a[k] + 4 * b[k] - q[k]) * f * f + (3 * a[k] - p[k] - 3 * b[k] + q[k]) * f * f * f)); };
    const R = this.rings = []; for (let i = 0; i <= N; i++) R.push(at(i / N)); this.BM = M; const arm = this.AN = 14, AM = 10, nv = (N + 1) * (M + 1) + 2 * (arm + 1) * (AM + 1); this.AM = AM;
    const col = new Float32Array(nv * 3), fx = new Float32Array(nv * 4), I = []; let v = 0; const head = C('#a48d72'), back = C('#4d3a2b'), belly = C('#76553a'), ear = C('#3a2a20'), vent = C('#8a6242'), c = new THREE.Color();
    for (let i = 0; i <= N; i++) for (let j = 0; j <= M; j++, v++) { const a = j / M * Math.PI * 2, up = Math.cos(a), z = R[i][0]; c.copy(up > .1 ? back : belly); if (up <= .1 && z > .1) c.lerp(vent, .6); const h = clamp((-.12 - z) / .06, 0, 1); c.lerp(head, h * (up > -.4 ? .85 : 1)); const e = Math.exp(-((z + .197) ** 2) / .0005 - ((Math.abs(a > Math.PI ? 2 * Math.PI - a : a) - 1.35) ** 2) / .12); c.lerp(ear, e * .85); if (this.young) c.multiplyScalar(1.2); col.set([c.r, c.g, c.b], v * 3); fx.set([j / M, z * 4, 5, 1], v * 4); if (i < N && j < M) I.push(v, v + M + 1, v + 1, v + 1, v + M + 1, v + M + 2); }
    for (const s of [1, -1]) for (let i = 0; i <= arm; i++) for (let j = 0; j <= AM; j++, v++) { c.set(j / AM < .5 ? '#4c382a' : '#5c402e'); col.set([c.r, c.g, c.b], v * 3); fx.set([j / AM * .5, i / arm * 2, 5, 2], v * 4); if (i < arm && j < AM) I.push(...(s > 0 ? [v, v + 1, v + AM + 1, v + 1, v + AM + 2, v + AM + 1] : [v, v + AM + 1, v + 1, v + 1, v + AM + 1, v + AM + 2])); }
    const g = this.bg = new THREE.BufferGeometry(); this.bp = new Float32Array(nv * 3); g.setAttribute('position', new THREE.BufferAttribute(this.bp, 3).setUsage(THREE.DynamicDrawUsage)); g.setAttribute('color', new THREE.BufferAttribute(col, 3)); g.setAttribute('fx', new THREE.BufferAttribute(fx, 4)); g.setIndex(I); g.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(nv * 3), 3).setUsage(THREE.DynamicDrawUsage));
    const m = new THREE.Mesh(g, this._mat()); m.frustumCulled = false; m.castShadow = true; this.root.add(m); this.bn = N;
  }
  _bits() {
    const h = this.head = new THREE.Group(); this.root.add(h); const std = (c, r = .5) => new THREE.MeshStandardMaterial({ color: c, roughness: r }), dark = std('#1b1613', .32), yel = std('#d9a53a', .5);
    // hooked bill: a short loft that curves down
    const P = [], I = [], n = 9, m = 9; for (let i = 0; i <= n; i++) { const t = i / n, r = .0135 * Math.pow(1 - t, .62) + .0006, z = -.258 - .036 * Math.sin(t * 1.5), y = .0185 - .021 * t * t; for (let j = 0; j <= m; j++) { const a = j / m * 6.2832; P.push(Math.sin(a) * r * .72, y + Math.cos(a) * r, z + (1 - t) * 0); if (i < n && j < m) { const k = i * (m + 1) + j; I.push(k, k + 1, k + m + 1, k + 1, k + m + 2, k + m + 1); } } }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setIndex(I); g.computeVertexNormals(); dark.side = THREE.DoubleSide; h.add(new THREE.Mesh(g, dark));
    const cere = new THREE.Mesh(new THREE.SphereGeometry(.0132, 10, 8), yel); cere.scale.set(.86, .92, .8); cere.position.set(0, .0205, -.257); h.add(cere);
    for (const s of [1, -1]) { const e = new THREE.Mesh(new THREE.SphereGeometry(.0068, 10, 8), std('#3b2413', .12)), p = new THREE.Mesh(new THREE.SphereGeometry(.0044, 8, 6), std('#050403', .05)), b = new THREE.Mesh(new THREE.SphereGeometry(.0085, 8, 6), std('#4b392b', .8)); e.position.set(s * .0262, .0355, -.2335); p.position.set(s * .0295, .036, -.2352); b.scale.set(.5, .32, 1.5); b.position.set(s * .0268, .0425, -.233); b.rotation.x = .22; h.add(e, p, b); }
    this.legs = [1, -1].map(s => { const L = new THREE.Group(); L.position.set(s * .026, -.045, .07); const sh = new THREE.Mesh(new THREE.CylinderGeometry(.019, .009, .06, 7).translate(0, -.03, 0), std('#6b4a33', .9)), t = new THREE.Mesh(new THREE.CylinderGeometry(.0052, .0052, .06, 6).translate(0, -.085, 0), yel); L.add(sh, t); for (let i = 0; i < 4; i++) { const a = i === 3 ? Math.PI : (i - 1) * .55, toe = new THREE.Mesh(new THREE.CylinderGeometry(.0044, .003, .036, 5).translate(0, -.018, 0), yel), cl = new THREE.Mesh(new THREE.ConeGeometry(.0032, .015, 5).translate(0, -.0075, 0), dark); cl.position.y = -.036; cl.rotation.x = .7; toe.add(cl); toe.position.y = -.114; toe.rotation.set(1.1, 0, 0); const T = new THREE.Group(); T.rotation.y = a + Math.PI; toe.rotation.x = -1.15; T.add(toe); L.add(T); } this.root.add(L); return L; });
    this.hold = new THREE.Group(); this.hold.position.set(0, -.17, .1); this.root.add(this.hold);
  }
  /** f = the Flight (or anything with the same fields); extra: {x: stick, look, food} */
  update(dt, f, { stick = 0, reach = 0, carry = 0, calm = 0 } = {}) {
    const P = this.pose, k = r => 1 - Math.exp(-dt * r), V = f.V, go = (n, v, r) => P[n] += (v - P[n]) * k(r); this.t = (this.t || 0) + dt; const t = this.t, sit = f.perched ? 1 : 0;
    const slow = 1 - clamp((V - 8.5) / 6, 0, 1), fast = clamp((V - 14) / 16, 0, 1), beat = f.flapping * (1 - sit), n1 = Math.sin(t * 2.3) * .5 + Math.sin(t * 3.9 + 1) * .3 + Math.sin(t * 7.1 + 2) * .2, n2 = Math.sin(t * 1.9 + 4) * .5 + Math.sin(t * 4.7) * .3 + Math.sin(t * 8.3) * .2, gust = clamp(Math.abs(f.w.y) * .09, 0, .3) + (f.stun > 0 ? .8 : 0);
    this.ph += dt * Math.PI * 2 * (2.5 + .9 * slow) * (beat > .04 ? 1 : 0); if (beat <= .04) this.ph = 0; const ph = this.ph, dn = Math.cos(ph), sw = Math.sin(ph);
    let ext = lerp(lerp(1, .74, fast), .34, f.tuck); if (sit) ext = 0; ext *= 1 - beat * .22 * clamp(dn, 0, 1); // folds on the way up
    const rc = clamp(f.roll * .5, -1, 1), hold = clamp(f.bank * .5, -.5, .5);
    go('ext', ext, sit ? 5 : 9); go('exL', 1 + clamp(rc * .13 + hold * .07 + n1 * gust * .1, -.2, .12), 9); go('exR', 1 + clamp(-rc * .13 - hold * .07 + n2 * gust * .1, -.2, .12), 9);
    go('sho', sit ? -.25 : lerp(.13, .06, fast) + clamp(f.load - 1, -1, 2.5) * .06 + slow * .05, 8); go('elb', sit ? 0 : -.10 - .05 * fast, 8); go('wri', sit ? 0 : -.06 + clamp(f.load - 1, -.5, 2) * .05, 8);
    go('flex', sit ? 0 : .06 + .085 * clamp(f.load, -.5, 3) * (1 - .6 * f.tuck) + .05 * slow, 10); go('fan', sit ? 0 : lerp(lerp(.45, 1, slow), .15, Math.max(fast, f.tuck)), 5); go('tw', rc * .16, 11);
    go('spread', sit ? .02 : clamp(lerp(.42, 1, slow) - fast * .32 + Math.abs(rc) * .2 - f.tuck * .6 + beat * .2, .04, 1), 5); go('ttw', sit ? 0 : clamp(rc * .95 + f.bank * .30 + stick * .28 + n1 * .10 * (1 - f.tuck), -1, 1), 7); go('tp', sit ? .25 : clamp((f.cl - .55) * .22 + n2 * .04 + beat * dn * .06, -.2, .35), 7);
    go('legs', Math.max(reach, sit), 8); go('perch', sit, 5); go('hr', sit ? 0 : clamp(f.bank * .78, -.95, .95), 7); go('hy', sit ? Math.sin(t * .5) * (Math.sin(t * .23) > 0 ? .9 : .35) : clamp(stick * .32 + f.bank * .22, -.6, .6), 4); go('hp', sit ? .82 : clamp(-f.gamma * .35, -.35, .35) - .05 + reach * -.5, 5);
    const bob = beat * -sw * .028; this.root.position.y = bob; this.root.rotation.x = P.perch * .84 + (sit ? 0 : beat * dn * .03);
    this._lay(beat, dn, sw, gust, n1, n2, slow);
    const L = P.legs; this.legs.forEach((l, i) => { l.rotation.x = lerp(1.35, -.35 - P.perch * .62, L); l.position.y = -.045 + .02 * (1 - L); l.scale.setScalar(lerp(.8, 1, L)); }); this.hold.visible = carry > 0; this.hold.position.set(0, lerp(-.055, -.155, L), lerp(.17, .09, L));
  }
  _lay(beat, dn, sw, gust, n1, n2, slow) {
    const P = this.pose, FP = this.fp, FN = this.fn, W = this._W ||= [{}, {}], bones = [[78, 46, 21], [-64, -40, -17], [82, 66, 15]], len = [.13, .18, .108];
    const at3 = (a, e) => e < .4 ? lerp(a[0], a[1], e / .4) : lerp(a[1], a[2], (e - .4) / .6);
    for (let q = 0; q < 2; q++) {
      const s = q ? -1 : 1, w = W[q], e = w.e = clamp(P.ext * (q ? P.exL : P.exR), 0, 1.04), A = [0, 1, 2].map(b => at3(bones[b], e) * D);
      const up = beat * sw, lag = beat * Math.sin(this.ph - .75), lag2 = beat * Math.sin(this.ph - 1.35), g = gust * (q ? n1 : n2) * .22, E = [P.sho + up * .56 - s * P.tw * .5 + g * .5, 0, 0]; E[1] = E[0] + P.elb + lag * .20; E[2] = E[1] + P.wri + lag2 * .34 + g;
      const J = w.J = [[.045, .022, -.082]]; for (let b = 0; b < 3; b++) { const o = J[b], c = Math.cos(E[b]); J.push([o[0] + Math.cos(A[b]) * c * len[b], o[1] + Math.sin(E[b]) * len[b], o[2] + Math.sin(A[b]) * c * len[b]]); }
      w.A = A; w.E = E; w.tw = [.05, .05 - s * P.tw * .5, .02 - s * P.tw - beat * dn * -.30]; w.flex = P.flex + beat * (dn < 0 ? -dn * .20 : -dn * .10) + g * .4; // dn<0 is the downstroke: tips bend up
    }
    let v = 0; const fan = P.fan, open = clamp(P.ext, 0, 1);
    const TT = P.ttw * .72, ct = Math.cos(TT), st = Math.sin(TT);
    for (const f of this.F) {
      let bx, by, bz, a, el, nx, ny, L = f.len, flex = 0, s = f.s || 1, roll = 0;
      if (f.s) {
        const w = W[f.s > 0 ? 0 : 1], J = w.J; let b = f.bone, at = f.at, k = f.kind, t = f.t, tw;
        if (k === 'C') { // coverts sit on whichever flight feathers are below them
          const u = t; if (u < .2) { b = 0; at = .15 + u / .2 * .85; a = lerp(104, 97, u / .2); L = .2 * f.k; } else if (u < .66) { b = 1; at = (u - .2) / .46; a = lerp(97, 84, at); L = .215 * f.k; } else { b = 2; at = (u - .66) / .34; a = lerp(80, 34 - 12 * fan, at); L = lerp(.23, .27, at) * f.k; }
          a = lerp(a, 88, (1 - open) * .8); if (f.type === 3) roll = -.05;
        } else if (k === 'P') { const o = 14 + (84 - 14) * Math.pow(1 - t, 1.12 - .16 * fan) + (1 - fan) * 10 * t, sh = lerp(90, 68, t); a = open > .4 ? lerp(sh, o, (open - .4) / .6) : lerp(90, sh, open / .4); flex = w.flex * lerp(.35, 1.45, t * t); roll = .10 + .10 * fan * t; }
        else if (k === 'S') { a = lerp(84, 97, t); a = lerp(90, a, open); flex = w.flex * .3; roll = .08; } else { a = lerp(98, 106, t); a = lerp(91, a, open); flex = .02; roll = .04; }
        a *= D; const p = J[b], q = J[b + 1]; bx = lerp(p[0], q[0], at); by = lerp(p[1], q[1], at); bz = lerp(p[2], q[2], at); tw = lerp(w.tw[Math.max(0, b - (at < .5 ? 1 : 0))], w.tw[Math.min(2, b + (at > .5 ? 1 : 0))], b ? Math.abs(at - .5) : 0) || w.tw[b]; tw = w.tw[b];
        const eb = w.E[b]; el = eb * Math.cos(a) - tw * Math.sin(a) - .02; nx = -Math.sin(eb); ny = Math.cos(eb);
        const lift = f.lift * (k === 'C' ? 1 : 1) + (k === 'P' ? .0016 * t * 9 * .5 : 0); bx += nx * lift; by += ny * lift; if (f.fwd) { bz -= f.fwd * (b === 2 ? Math.max(.25, 1 - at) : 1) * lerp(.5, 1, open); if (b === 2) bx += f.fwd * at * .4; }
      } else if (f.kind === 'R') {
        const sp = lerp(4, 33, P.spread) * D, h = f.q * sp; bx = f.q * lerp(.010, .017, P.spread); by = .010 + f.lift * 1.4 - .010 * Math.abs(f.q) * P.spread; bz = .182; a = Math.PI / 2 - h; el = -P.tp - Math.abs(f.q) * .10 * P.spread; nx = 0; ny = 1; flex = .05 + .05 * P.spread * Math.abs(f.q); roll = -f.q * .22 * P.spread - .02;
      } else { bx = f.q * .02; by = .016 - .006 * f.q * f.q; bz = .165; a = Math.PI / 2 - f.q * .3 * P.spread; el = -.05 - P.tp; nx = 0; ny = 1; }
      const ce = Math.cos(el), dx = Math.cos(a) * ce, dy = Math.sin(el), dz = Math.sin(a) * ce; let d = nx * dx + ny * dy; let ux = nx - dx * d, uy = ny - dy * d, uz = -dz * d, l = 1 / Math.hypot(ux, uy, uz); ux *= l; uy *= l; uz *= l;
      let cx = uy * dz - uz * dy, cy = uz * dx - ux * dz, cz = ux * dy - uy * dx; const cr = Math.cos(roll), sr = Math.sin(roll), qx = cx * cr + ux * sr, qy = cy * cr + uy * sr, qz = cz * cr + uz * sr; ux = ux * cr - cx * sr; uy = uy * cr - cy * sr; uz = uz * cr - cz * sr; cx = qx; cy = qy; cz = qz;
      const S = SHAPE[f.shape], flip = f.s ? s : 1, tail = !f.s && f.kind === 'R', ns = f.type === 3 ? -1 : 1;
      for (let i = 0; i < NV; i++) {
        const T = VS[i], r = L * T, bend = flex * L * T * T - .018 * L * Math.sin(T * 3.1), hw = f.w * S[i], sl = 2 * flex * T; let mx = bx + dx * r + ux * bend, my = by + dy * r + uy * bend, mz = bz + dz * r + uz * bend; const fork = tail && f.q ? .014 * T * T * Math.sign(f.q) * 0 : 0;
        for (let j = -1; j <= 1; j++, v += 3) {
          let x = mx + cx * hw * j, y = my + cy * hw * j - uy * hw * .12 * j * j, z = mz + cz * hw * j + fork; let ax = ux + cx * j * .3 - dx * sl, ay = uy + cy * j * .3 - dy * sl, az = uz + cz * j * .3 - dz * sl;
          if (!f.s) { const y0 = y - .010; const X = x * ct - y0 * st, Y = x * st + y0 * ct; x = X; y = Y + .010; const aX = ax * ct - ay * st; ay = ax * st + ay * ct; ax = aX; }
          FP[v] = x * flip; FP[v + 1] = y; FP[v + 2] = z; FN[v] = ax * flip * ns; FN[v + 1] = ay * ns; FN[v + 2] = az * ns;
        }
      }
    }
    this.fg.attributes.position.needsUpdate = this.fg.attributes.normal.needsUpdate = true;
    // ---- body and head: the head stays level while the body banks
    const B = this.bp, M = this.BM, hr = P.hr, hy = P.hy, hp = P.hp; let o = 0; const turn = (x, y, z, k) => { y -= .016; z += .15; const cr = Math.cos(hr * k), sr = Math.sin(hr * k), cp = Math.cos(hp * k), sp = Math.sin(hp * k), cy = Math.cos(hy * k), sy = Math.sin(hy * k); let X = x * cr - y * sr, Y = x * sr + y * cr, Z = z; const y2 = Y * cp + Z * sp, z2 = -Y * sp + Z * cp; Y = y2; Z = z2; const x3 = X * cy - Z * sy, z3 = X * sy + Z * cy; return [x3, Y + .016, z3 - .15]; };
    for (const r of this.rings) { const k = clamp((-.10 - r[0]) / .07, 0, 1), kk = k * k * (3 - 2 * k); for (let j = 0; j <= M; j++) { const a = j / M * 6.28318, x = Math.sin(a) * r[2], y = r[1] + Math.cos(a) * r[3]; const p = kk ? turn(x, y, r[0], kk) : [x, y, r[0]]; B[o++] = p[0]; B[o++] = p[1]; B[o++] = p[2]; } }
    for (let q = 0; q < 2; q++) { const J = W[q].J, w = W[q], s = q ? -1 : 1; for (let i = 0; i <= this.AN; i++) { const u = i / this.AN, inner = u < .72, t = inner ? u / .72 : (u - .72) / .28; let lx, ly, lz, tx, ty, tz, th; if (inner) { const S = J[0], E = J[1], K = J[2]; lx = lerp(S[0], K[0], t); ly = lerp(S[1], K[1], t); lz = lerp(S[2], K[2], t) - .030 - .010 * Math.sin(t * 3.14) - .012 * (1 - t); const f = t < .42 ? t / .42 : (t - .42) / .58, a = t < .42 ? S : E, b = t < .42 ? E : K; tx = lerp(a[0], b[0], f); ty = lerp(a[1], b[1], f); tz = lerp(a[2], b[2], f) + .018; th = lerp(.018, .0105, t); } else { const K = J[2], H = J[3]; const k = t; lx = lerp(K[0], H[0], k); ly = lerp(K[1], H[1], k); lz = lerp(K[2], H[2], k) - .030 * (1 - k) - .004; tx = lx; ty = ly; tz = lerp(K[2], H[2], k) + .014 * (1 - k * .7); th = .0105 * (1 - k * .75); }
        for (let j = 0; j <= this.AM; j++) { const a = j / this.AM * 6.28318, c = .5 - .5 * Math.cos(a - Math.PI * 0), y = Math.sin(a) * th * (1 - .45 * c); B[o++] = lerp(lx, tx, c) * s; B[o++] = lerp(ly, ty, c) + y; B[o++] = lerp(lz, tz, c); } } }
    this.bg.attributes.position.needsUpdate = true; this.bg.computeVertexNormals();
    this.head.position.set(0, 0, 0); const h = this.head; h.matrixAutoUpdate = false; const O = turn(0, 0, 0, 1), X = turn(1, 0, 0, 1), Y = turn(0, 1, 0, 1), Z = turn(0, 0, 1, 1); h.matrix.set(X[0] - O[0], Y[0] - O[0], Z[0] - O[0], O[0], X[1] - O[1], Y[1] - O[1], Z[1] - O[1], O[1], X[2] - O[2], Y[2] - O[2], Z[2] - O[2], O[2], 0, 0, 0, 1); h.matrixWorldNeedsUpdate = true;
  }
}
/** Light the feathers get from the open sky, so the bird never turns into a black cut-out against the city at dusk. */
Kite.light = { uRim: { value: { x: .8, y: .8, z: .8 } }, uAmb: { value: { x: .1, y: .3 } } };
