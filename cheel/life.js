// Everything else that moves: kites circling in the lift, pigeons, crows, dust in the thermals, traffic on the roads.
import * as THREE from '../vendor/three.js';
import { hash } from '../lib/city.js';
const clamp = (v, a, b) => v < a ? a : v > b ? b : v, lerp = (a, b, t) => a + (b - a) * t;

/** A small flat bird, facing -z. wing, chord, tail in metres; fork cuts the tail; tips spread the wing ends. */
function birdGeo({ span = .75, chord = .26, body = .34, tail = .26, fork = .08, tips = 4, col = '#3a2a20', under = '#8b7355', head = '#7c6a55' }) {
  const P = [], C = [], k = new THREE.Color(col), u = new THREE.Color(under), h = new THREE.Color(head), t = (a, b, c, q = k) => { P.push(...a, ...b, ...c); for (let i = 0; i < 3; i++) C.push(q.r, q.g, q.b); };
  const mix = k.clone().lerp(u, .55);
  for (const s of [1, -1]) {
    const S = [.04 * s, .02, -chord * .45], T = [.04 * s, .02, chord * .5], E = [span * .5 * s, .05, -chord * .62], F = [span * .52 * s, .04, chord * .42]; t(S, E, T, mix); t(E, F, T, mix);
    for (let i = 0; i < tips; i++) { const a = i / tips, b = (i + .8) / tips, w = lerp(1, .80, a), y = .05 + .05 * (1 - a), z = -chord * .55 + a * chord * 1.05; t([span * .5 * s, .05, lerp(-chord * .62, chord * .42, a)], [span * w * s, y, z], [span * .52 * s, .045, lerp(-chord * .62, chord * .42, b)], k); }
    t([.02 * s, .01, body * .42], [(.03 + tail * .42) * s, .01, body * .42 + tail], [0, .01, body * .42 + tail - fork], mix);
  }
  const ring = [[0, .055], [.045, 0], [0, -.05], [-.045, 0]], z0 = -body * .5, z1 = body * .55; for (let i = 0; i < 4; i++) { const a = ring[i], b = ring[(i + 1) % 4]; t([a[0], a[1], -body * .08], [b[0], b[1], -body * .08], [0, .015, z1], i > 0 && i < 3 ? u : k); t([a[0], a[1], -body * .08], [0, .02, z0 - .05], [b[0], b[1], -body * .08], h); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(C, 3)); g.computeVertexNormals(); return g;
}
function birdMat(time) {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .9, side: THREE.DoubleSide });
  m.onBeforeCompile = s => { s.uniforms.uT = time; s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec3 aF;uniform float uT;').replace('#include <begin_vertex>', '#include <begin_vertex>\nfloat wx=abs(position.x),wa=sin(uT*aF.y+aF.x-wx*1.4)*aF.z;transformed.y+=wx*wa;transformed.x*=1.-.18*abs(wa);'); };
  return m;
}
export class Flock { // n instanced birds that anything can pose
  constructor(scene, geo, mat, n, size = 1) { this.n = n; this.size = size; geo = geo.clone(); this.aF = new THREE.InstancedBufferAttribute(new Float32Array(n * 3), 3); this.aF.setUsage(THREE.DynamicDrawUsage); geo.setAttribute('aF', this.aF); const m = this.mesh = new THREE.InstancedMesh(geo, mat, n); m.frustumCulled = false; m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); scene.add(m); this.M = new THREE.Matrix4(); this.q = new THREE.Quaternion(); this.e = new THREE.Euler(0, 0, 0, 'YXZ'); this.p = new THREE.Vector3(); this.s = new THREE.Vector3(); for (let i = 0; i < n; i++) { this.hide(i); this.beat(i, i * 2.4, 0, 0); } }
  set(i, x, y, z, heading, pitch, bank, size = this.size) { this.e.set(pitch, -heading, -bank); this.q.setFromEuler(this.e); this.mesh.setMatrixAt(i, this.M.compose(this.p.set(x, y, z), this.q, this.s.setScalar(size))); }
  beat(i, phase, freq, amp) { this.aF.setXYZ(i, phase, freq, amp); this.dirty = true; }
  hide(i) { this.mesh.setMatrixAt(i, this.M.makeScale(0, 0, 0)); }
  flush() { this.mesh.instanceMatrix.needsUpdate = true; if (this.dirty) { this.aF.needsUpdate = true; this.dirty = false; } }
}
const CARS = ['#e9e8e4', '#e9e8e4', '#d9d9d6', '#b9bcbe', '#8d9194', '#3c4044', '#23262a', '#7d1f22', '#24406b', '#6e4a30', '#c9b48a'];

export class Life {
  constructor(scene, city, air, Q) {
    this.city = city; this.air = air; this.scene = scene; this.Q = Q; this.time = { value: 0 }; this.mat = birdMat(this.time);
    this.kiteGeo = birdGeo({ col: '#2b1f18', under: '#5f4a38' }); this.crowGeo = birdGeo({ span: .5, chord: .24, body: .36, tail: .16, fork: -.04, tips: 3, col: '#15161a', under: '#24262c', head: '#0e0f12' }); this.pigeonGeo = birdGeo({ span: .36, chord: .17, body: .26, tail: .11, fork: -.02, tips: 1, col: '#6d7480', under: '#a7adb5', head: '#3c4a50' });
    this.kites = new Flock(scene, this.kiteGeo, this.mat, Q.flock, 2.5); this.who = []; for (let i = 0; i < Q.flock; i++) this.who.push({ t: null, r: 22 + hash(i) * 26, a: hash(i + 9) * 6.28, h: hash(i + 4), sp: 9 + hash(i + 2) * 3, x: 0, y: -999, z: 0 });
    this.pigeons = new Flock(scene, this.pigeonGeo, this.mat, Q.flock, 1.25); this.flocks = [0, 1].map(k => ({ x: 0, z: 0, y: 0, a: k * 3, r: 60, ok: false }));
    this._motes(); this._columns(); this._cars();
  }
  _motes() { // dust, leaves and the odd polythene bag: the only way to see air
    const n = this.nm = this.Q.motes, P = this.mp = new Float32Array(n * 3), K = new Float32Array(n * 2); this.mv = new Float32Array(n * 3); for (let i = 0; i < n; i++) { P[i * 3 + 1] = -9999; K[i * 2] = hash(i + .2); K[i * 2 + 1] = 0; } this.mk = K;
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(P, 3).setUsage(THREE.DynamicDrawUsage)); g.setAttribute('aK', new THREE.BufferAttribute(K, 2).setUsage(THREE.DynamicDrawUsage));
    const m = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, toneMapped: false, uniforms: { uT: this.time, uS: this.ms = { value: 600 }, uC: this.mc = { value: new THREE.Color('#fff0d0') } },
      vertexShader: 'attribute vec2 aK;varying vec2 k;varying float d;uniform float uS,uT;void main(){k=aK;vec4 v=modelViewMatrix*vec4(position,1.);d=-v.z;gl_Position=projectionMatrix*v;gl_PointSize=clamp(uS*(k.x>.94?.34:k.x>.72?.13:.055)/max(d,.5),1.4,26.);}',
      fragmentShader: 'varying vec2 k;varying float d;uniform vec3 uC;uniform float uT;void main(){vec2 p=gl_PointCoord-.5;float a=uT*(1.5+k.x*4.)+k.x*90.,c=cos(a),s=sin(a);p=mat2(c,-s,s,c)*p;vec3 col=uC;float o=smoothstep(.5,.15,length(p));if(k.x>.94){p.y*=1.4;o=smoothstep(.5,.40,length(p)+.10*sin(atan(p.y,p.x)*3.+a));col=mix(uC,k.x>.97?vec3(1.):vec3(.95,.45,.6),.6);}else if(k.x>.72){p.y*=2.4+1.5*sin(a*1.3);o=smoothstep(.5,.38,length(p));col=uC*vec3(.62,.5,.26);}gl_FragColor=vec4(col,o*k.y*smoothstep(.8,3.5,d)*smoothstep(95.,45.,d)*(k.x>.72?.9:.75));}' });
    this.motes = new THREE.Points(g, m); this.motes.frustumCulled = false; this.motes.renderOrder = 6; this.scene.add(this.motes); this.mi = 0;
  }
  _columns() { // the whole body of a thermal seen from afar: chaff turning slowly upwards
    const per = this.cn = this.Q.name === 'high' ? 150 : 70, n = per * 8, S = new Float32Array(n * 3), g = this.cg = new THREE.BufferGeometry(); for (let i = 0; i < n; i++) S.set([hash(i), hash(i + .31), hash(i + .67)], i * 3); g.setAttribute('position', new THREE.BufferAttribute(S, 3)); g.setAttribute('aT', new THREE.BufferAttribute(new Float32Array(n * 4), 4)); g.setAttribute('aQ', new THREE.BufferAttribute(new Float32Array(n * 2), 2)); const W = this.air.wind;
    this.col = new THREE.Points(g, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, toneMapped: false, uniforms: { uT: this.time, uS: this.ms, uC: this.mc, uW: { value: new THREE.Vector2(W.x, W.z).multiplyScalar(.3 / 2.23) } },
      vertexShader: 'attribute vec4 aT;attribute vec2 aQ;uniform float uT,uS;uniform vec2 uW;varying float a,k,r;void main(){float q=abs(aQ.y),h=fract(position.x+uT*q/aT.w*1.5)*aT.w,w=position.y*6.283+uT*(.16+.12*position.z)*sign(aQ.y)*2.2,R=(16.+44.*sqrt(position.z))*(.75+.35*h/aT.w);vec3 c=aT.xyz+vec3(uW.x*h+cos(w)*R,h,uW.y*h+sin(w)*R);vec4 v=viewMatrix*vec4(c,1.);float d=-v.z;k=position.z;r=position.y;a=aQ.x*smoothstep(0.,.05,h/aT.w)*smoothstep(1.,.72,h/aT.w)*smoothstep(35.,110.,d)*smoothstep(1900.,700.,d);gl_Position=projectionMatrix*v;gl_PointSize=clamp(uS*(.7+.9*fract(position.y*7.))/max(d,1.),2.2,11.)*step(.01,a);}',
      fragmentShader: 'varying float a,k,r;uniform vec3 uC;void main(){float l=length(gl_PointCoord-.5);bool leaf=fract(r*13.)>.55;gl_FragColor=vec4(leaf?uC*vec3(.42,.31,.20):uC,a*(leaf?.75:.85)*smoothstep(.5,.2,l));}' })); this.col.frustumCulled = false; this.col.renderOrder = 6; this.scene.add(this.col);
    const pg = this.pg = new THREE.InstancedBufferGeometry(), m = 14; pg.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3)); pg.setIndex([0, 1, 2, 0, 2, 3]); pg.setAttribute('aT', new THREE.InstancedBufferAttribute(new Float32Array(8 * m * 4), 4)); pg.setAttribute('aQ', new THREE.InstancedBufferAttribute(new Float32Array(8 * m * 3), 3)); pg.instanceCount = 8 * m; this.pm = m;
    this.dust = new THREE.Mesh(pg, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, toneMapped: false, uniforms: { uT: this.time, uC: this.dc = { value: new THREE.Color('#e9c58c') }, uW: this.col.material.uniforms.uW },
      vertexShader: 'attribute vec4 aT;attribute vec3 aQ;uniform float uT;uniform vec2 uW;varying vec2 q;varying float a,s;void main(){q=position.xy;s=aQ.z*40.;float h=fract(aQ.z+uT*aQ.y/aT.w)*aT.w,w=s+uT*.2,R=16.+20.*h/aT.w;vec3 c=aT.xyz+vec3(uW.x*h+cos(w)*R*.5,h+12.,uW.y*h+sin(w)*R*.5);vec4 v=viewMatrix*vec4(c,1.);float d=-v.z;v.xy+=position.xy*vec2(34.+30.*h/aT.w,46.);a=aQ.x*smoothstep(0.,.06,h/aT.w)*smoothstep(1.,.6,h/aT.w)*smoothstep(70.,240.,d)*smoothstep(2600.,900.,d);gl_Position=projectionMatrix*v;}',
      fragmentShader: 'varying vec2 q;varying float a,s;uniform vec3 uC;uniform float uT;void main(){vec2 p=q+.22*vec2(sin(q.y*4.+s+uT*.5),cos(q.x*3.+s));gl_FragColor=vec4(uC,a*.17*smoothstep(1.,.05,length(p)));}' })); this.dust.frustumCulled = false; this.dust.renderOrder = 5.5; this.scene.add(this.dust);
  }
  _colset(near) { const A = this.cg.attributes.aT, Q = this.cg.attributes.aQ, per = this.cn; for (let j = 0; j < 8; j++) { const t = near[j], s = t ? clamp(this.air.life(t) * this.air.power, 0, 1) : 0; for (let i = 0; i < per; i++) { const k = j * per + i; if (t) { A.setXYZW(k, t.x, t.y, t.z, t.top * .92); Q.setXY(k, s * .8, t.W * t.spin); } else Q.setXY(k, 0, 1); } } A.needsUpdate = Q.needsUpdate = true; const T = this.pg.attributes.aT, U = this.pg.attributes.aQ, m = this.pm; for (let j = 0; j < 8; j++) { const t = near[j], s = t ? clamp(this.air.life(t) * this.air.power, 0, 1) : 0; for (let i = 0; i < m; i++) { if (t) T.setXYZW(j * m + i, t.x, t.y, t.z, t.top * .9); U.setXYZ(j * m + i, s * (t ? clamp(t.W / 4, .5, 1.1) : 0), t ? t.W : 1, (i + hash(i + j) * .6) / m); } } T.needsUpdate = U.needsUpdate = true; }
  _cars() {
    const c = this.city, box = (w, h, l, x, y, z, col, em = 0) => { const g = new THREE.BoxGeometry(w, h, l).translate(x, y, z).toNonIndexed(), n = g.attributes.position.count, C = new Float32Array(n * 3), E = new Float32Array(n), k = new THREE.Color(col); for (let i = 0; i < n; i++) { C.set([k.r, k.g, k.b], i * 3); E[i] = em; } g.setAttribute('color', new THREE.BufferAttribute(C, 3)); g.setAttribute('aE', new THREE.BufferAttribute(E, 1)); g.deleteAttribute('uv'); return g; };
    const lamps = (w, l, y) => [box(w * .8, .16, .06, 0, y, -l / 2 - .02, '#fff3d0', 1), box(w * .8, .14, .06, 0, y, l / 2 + .02, '#ff2010', .8)];
    const kinds = [ // [geometry, share, length]
      [[box(1.75, .72, 4.1, 0, .72, 0, '#ffffff'), box(1.5, .56, 2.1, 0, 1.33, .15, '#1b2126'), box(1.42, .06, 1.7, 0, 1.63, .15, '#ffffff'), ...lamps(1.75, 4.1, .75)], .62],
      [[box(1.3, .8, 2.5, 0, .8, 0, '#1f7a3e'), box(1.28, .5, 1.7, 0, 1.4, .2, '#23282a'), box(1.32, .12, 2.1, 0, 1.75, .1, '#f0c419'), ...lamps(1.2, 2.5, .7)], .2],
      [[box(2.4, 2.5, 9.6, 0, 1.75, 0, '#ffffff'), box(2.44, .8, 8.6, 0, 2.1, 0, '#1b2126'), ...lamps(2.3, 9.6, .9)], .08], [[box(2.3, 2.2, 5.2, 0, 1.9, 1, '#ffffff'), box(2.2, 1.9, 1.9, 0, 1.4, -2.7, '#d8862a'), ...lamps(2.2, 7.3, .8)], .1]];
    const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .5, metalness: .1 }); mat.onBeforeCompile = s => { s.uniforms.uNight = c.uniforms.uNight; s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute float aE;varying float vE;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvE=aE;'); s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vE;uniform float uNight;').replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance+=vColor.rgb*vE*(.05+uNight*5.);'); };
    this.cars = []; this.carMesh = kinds.map(([gs, share], k) => { const n = Math.round(this.Q.cars * share), m = new THREE.InstancedMesh(THREE.mergeGeometries(gs), mat, n); m.frustumCulled = false; m.castShadow = !!this.Q.shadow && this.Q.name === 'high'; for (let i = 0; i < n; i++) { this.cars.push({ m, i, k, r: null, s: 0, v: 0, dir: 1, lane: 0, x: 1e9, z: 0 }); m.setColorAt(i, new THREE.Color(k === 0 ? CARS[hash(i * 3 + 1) * CARS.length | 0] : k === 2 ? ['#d23b2a', '#2f7d4a', '#e8e4da', '#3a6ea5'][i % 4] : k === 3 ? ['#d9c9a4', '#a5452e', '#5a7d8c'][i % 3] : '#ffffff')); } this.scene.add(m); return m; });
    this.main = c.roads.filter(r => r.rank < 7 && r.n > 3); this.rl = new Map(); this.cell = new Map(); for (const r of this.main) { let L = 0; const a = new Float32Array(r.n); for (let i = 1; i < r.n; i++) a[i] = L += Math.hypot(r.pts[i * 2] - r.pts[i * 2 - 2], r.pts[i * 2 + 1] - r.pts[i * 2 - 1]); this.rl.set(r, a); for (let i = 0; i < r.n; i += 5) { const k = Math.floor(r.pts[i * 2] / 250) * 1000 + Math.floor(r.pts[i * 2 + 1] / 250); let l = this.cell.get(k); if (!l) this.cell.set(k, l = []); for (let w = Math.max(1, 5 - r.rank); w > 0; w--) l.push([r, i]); } }
    this.cM = new THREE.Matrix4(); this.cS = 1;
  }
  _spawn(c, px, pz, R) { const k = this.cS++; const a = hash(k) * 6.283, d = R * Math.sqrt(hash(k + .5)), l = this.cell.get(Math.floor((px + Math.cos(a) * d) / 250) * 1000 + Math.floor((pz + Math.sin(a) * d) / 250)); if (!l) return; const [r, i] = l[hash(k + .7) * l.length | 0], w = r.width, lanes = Math.max(1, Math.floor((r.oneway ? w : w / 2) / 3.3)), n = hash(k + .3) * lanes | 0; c.r = r; c.s = this.rl.get(r)[i]; c.dir = r.oneway || hash(k + .9) > .5 ? 1 : -1; c.lane = r.oneway ? w / 2 - (n + .5) * (w / lanes) : -(n + .5) * (w / 2 / lanes); c.v = (r.rank < 2 ? 17 : r.rank < 4 ? 11 : 8) * (.7 + .5 * hash(k + .1)) * (c.k ? .8 : 1); c.seg = i; }
  _traffic(dt, cam) {
    const px = cam.position.x, pz = cam.position.z, R = Math.min(this.Q.range * .35, 700 + Math.max(0, cam.position.y) * 1.2), M = this.cM; for (const m of this.carMesh) m.instanceMatrix.needsUpdate = true; let q = 0;
    for (const c of this.cars) {
      if (!c.r || Math.hypot(c.x - px, c.z - pz) > R * 1.25) { c.x = 1e9; if (q++ < 60) this._spawn(c, px, pz, R); if (!c.r) { c.m.setMatrixAt(c.i, M.makeScale(0, 0, 0)); continue; } }
      const r = c.r, a = this.rl.get(r), L = a[r.n - 1]; c.s += c.v * dt * c.dir; if (c.s >= L || c.s <= 0) { c.r = null; continue; } let i = clamp(c.seg, 0, r.n - 2); while (i < r.n - 2 && a[i + 1] < c.s) i++; while (i > 0 && a[i] > c.s) i--; c.seg = i;
      const p = r.pts, t = (c.s - a[i]) / (a[i + 1] - a[i] || 1), x0 = p[i * 2], z0 = p[i * 2 + 1], dx = p[i * 2 + 2] - x0, dz = p[i * 2 + 3] - z0, l = Math.hypot(dx, dz) || 1, ux = dx / l * c.dir, uz = dz / l * c.dir, off = c.lane, x = x0 + dx * t - uz * off, z = z0 + dz * t + ux * off, o = r.off[i] + (r.off[i + 1] - r.off[i]) * t; c.x = x; c.z = z; if (r.tunnel) { c.m.setMatrixAt(c.i, M.makeScale(0, 0, 0)); continue; }
      const y = this.city.roadY(r, i, t, x, z), sl = (r.off[i + 1] - r.off[i]) / l * c.dir; M.set(-uz, 0, -ux, x, 0, 1, sl * -1, y, ux, 0, -uz, z, 0, 0, 0, 1); c.m.setMatrixAt(c.i, M);
    }
  }
  _kettles(dt, f) { // other kites are the signpost: where they turn, the air is going up
    const T = this.air.thermals, t = this.time.value; if ((this.kn = (this.kn || 0) - dt) < 0) { this.kn = 1.5; const near = T.map(x => [Math.hypot(x.x - f.p.x, x.z - f.p.z) - (x === this.first ? 1500 : 0), x]).filter(q => q[0] < 3200 && !q[1].small && this.air.life(q[1]) > .4 && this.air.power * q[1].W > 1.4).sort((a, b) => a[0] - b[0]).slice(0, 12).map(q => q[1]); this.live = near; this._colset(near); let k = 0; const used = new Map(); for (const w of this.who) if (w.t && near.includes(w.t)) used.set(w.t, (used.get(w.t) || 0) + 1); else w.t = null; for (const w of this.who) if (!w.t && near.length) { for (let i = 0; i < near.length; i++) { const x = near[(k + i) % near.length], cap = x === near[0] ? 11 : x === near[1] ? 8 : 3 + hash(x.seed * 99) * 3; if ((used.get(x) || 0) < cap) { w.t = x; used.set(x, (used.get(x) || 0) + 1); w.h = clamp((f.p.y - x.y) / x.top + (hash(t + k * 3.3) - .42) * .5, .14, .8); k++; break; } } } }
    let best = null, bd = 1e9; const A = this._A ||= {}; this.who.forEach((w, i) => {
      if (!w.t) { this.kites.hide(i); w.y = -999; return; } const L = this.air.life(w.t); w.h += dt * (.0045 * L - (w.h > .8 ? .02 : 0)) * (w.t.W / 4); if (w.h > .84) w.h = .15; if (Math.abs(w.h * w.t.top + w.t.y - f.p.y) > 330) w.h = clamp((f.p.y - w.t.y) / w.t.top - .2 * hash(i), .12, .8); w.a += dt * w.sp / w.r * w.t.spin; const h = w.h * w.t.top; this.air.axis(w.t, h, A); const x = A.x + Math.cos(w.a) * w.r, z = A.z + Math.sin(w.a) * w.r, y = w.t.y + h; w.x = x; w.y = y; w.z = z; w.hd = w.a + (w.t.spin > 0 ? Math.PI : 0); w.bk = .5 * w.t.spin; const d = Math.hypot(x - f.p.x, y - f.p.y, z - f.p.z); if (d < bd) { bd = d; best = i; } this.kites.set(i, x, y, z, w.hd, .02, w.bk);
    }); this.nearest = best === null ? null : { ...this.who[best], i: best, d: bd }; this.kites.flush();
  }
  _pigeons(dt, f) {
    const t = this.time.value, per = this.pigeons.n / 2 | 0; this.flocks.forEach((k, j) => { if (!k.ok || Math.hypot(k.x - f.p.x, k.z - f.p.z) > 700) { const s = this.cS++, a = hash(s) * 6.28, d = 200 + hash(s + .4) * 350; k.x = f.p.x + Math.cos(a) * d; k.z = f.p.z + Math.sin(a) * d; k.y = this.city.ground(k.x, k.z) + 38 + hash(s + .6) * 50; k.ok = true; } k.a += dt * .22 * (j ? 1 : -1);
      const cx = k.x + Math.cos(k.a) * 70, cz = k.z + Math.sin(k.a * 1.3) * 70, near = Math.hypot(cx - f.p.x, k.y - f.p.y, cz - f.p.z); k.fear = clamp((k.fear || 0) + dt * (near < 45 ? 3 : -.35), 0, 1);
      for (let i = 0; i < per; i++) { const s = i * 7.7 + j * 100, w = t * (.9 + hash(s) * .25) * (j ? 1 : -1) + i * .35, r = 16 + hash(s + 1) * 9 + k.fear * 26, x = cx + Math.cos(w) * r + Math.sin(t * .7 + s) * 3, z = cz + Math.sin(w) * r, y = k.y + Math.sin(w * .5 + s) * 5 + hash(s + 2) * 8 + k.fear * 10 * Math.sin(s), n = j * per + i; this.pigeons.set(n, x, y, z, w + (j ? Math.PI : 0), 0, (j ? 1 : -1) * .5); if (this._pb !== true) this.pigeons.beat(n, s, 26, .75); } }); this._pb = true; this.pigeons.flush();
  }
  update(dt, f, cam, sky, H) {
    this.time.value += dt; this._traffic(dt, cam); this._kettles(dt, f); this._pigeons(dt, f);
    const P = this.mp, K = this.mk, V = this.mv, n = this.nm, o = this._o ||= {}, R = 46, sp = Math.hypot(f.v.x, f.v.z) || 1, C = this.mc.value; this.ms.value = H; const lum = 1 - sky.night * .75; C.setRGB(1 * lum, .93 * lum, .78 * lum); const hz = sky.haze(); this.dc.value.setRGB(hz.x * .95, hz.y * .85, hz.z * .68); let quota = Math.ceil(n * dt * 1.4);
    for (let i = 0; i < n; i++) {
      const k = i * 3, dx = P[k] - f.p.x, dy = P[k + 1] - f.p.y, dz = P[k + 2] - f.p.z, far = dx * dx + dy * dy + dz * dz > R * R * 1.7;
      if (far) { K[i * 2 + 1] = 0; if (quota-- > 0) { const s = this.cS++, a = hash(s) * 6.283, r = R * Math.sqrt(hash(s + .3)), ah = 14 * clamp(sp / 12, 0, 1.6); P[k] = f.p.x + Math.cos(a) * r + f.v.x / sp * ah; P[k + 1] = f.p.y + (hash(s + .6) - .5) * 44; P[k + 2] = f.p.z + Math.sin(a) * r + f.v.z / sp * ah; V[k] = V[k + 1] = V[k + 2] = 0; } else P[k + 1] = -9999; continue; }
      if ((i + this.mi) % 3 === 0) { this.air.at(P[k], P[k + 1], P[k + 2], o); V[k] = o.x; V[k + 1] = o.y; V[k + 2] = o.z; const want = clamp(.05 + Math.max(0, o.y) * .34, 0, 1) * (K[i * 2] > .72 ? clamp(o.y * .6 + (o.h < 25 ? .4 : 0), 0, 1) : 1); K[i * 2 + 1] += (want - K[i * 2 + 1]) * .22; }
      const w = this.time.value * (1 + K[i * 2]) + i; P[k] += (V[k] + Math.sin(w * 1.3) * .5) * dt; P[k + 1] += (V[k + 1] + Math.sin(w * 1.9) * .4) * dt; P[k + 2] += (V[k + 2] + Math.cos(w * 1.1) * .5) * dt;
    }
    this.mi++; this.motes.geometry.attributes.position.needsUpdate = true; this.motes.geometry.attributes.aK.needsUpdate = true;
  }
}
