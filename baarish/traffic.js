// Evening traffic. Cars follow the real main roads, queue behind each other, and stop when the road turns into a river.
import * as THREE from '../vendor/three.js';
import { N, cellOf } from './sim.js';
import { rng } from './storms.js';

const SPEED = [17, 15, 13, 11, 9.5], PAINT = ['#e9e9e6', '#e9e9e6', '#d8d9da', '#aeb3b6', '#6f757a', '#2b2f33', '#8e1f1c', '#27466b', '#cfc7b4'];
const part = (w, h, l, x, y, z, c) => { const g = new THREE.BoxGeometry(w, h, l).translate(x, y, z), n = g.attributes.position.count, a = new Float32Array(n * 3); for (let i = 0; i < n; i++) a.set(c, i * 3); g.setAttribute('color', new THREE.BufferAttribute(a, 3)); g.deleteAttribute('uv'); return g; };
const W = [1, 1, 1], K = [.05, .06, .07], GL = [.10, .13, .16];
const taper = (g, k) => { const p = g.attributes.position; let hi = -1e9; for (let i = 0; i < p.count; i++) hi = Math.max(hi, p.getY(i)); for (let i = 0; i < p.count; i++) if (p.getY(i) > hi - .01) { p.setX(i, p.getX(i) * .86); p.setZ(i, p.getZ(i) * k); } g.computeVertexNormals(); return g; };
const CAR = () => THREE.mergeGeometries([part(1.72, .62, 4.0, 0, .66, 0, W), taper(part(1.6, .58, 2.4, 0, 1.24, -.25, GL), .72), part(1.32, .05, 1.6, 0, 1.55, -.2, W), ...[[-.8, 1.25], [.8, 1.25], [-.8, -1.25], [.8, -1.25]].map(([x, z]) => part(.2, .62, .62, x, .32, z, K))]);
const AUTO = () => THREE.mergeGeometries([part(1.25, .55, 2.3, 0, .62, 0, [.05, .30, .12]), part(1.2, .62, 1.7, 0, 1.2, -.2, [.06, .08, .08]), part(1.34, .16, 2.1, 0, 1.6, -.15, [.86, .62, .05]), part(.16, .45, .45, 0, .24, 1.05, K), part(.16, .45, .45, -.55, .24, -.8, K), part(.16, .45, .45, .55, .24, -.8, K)]);
const LAMP = () => { const w = [1, .93, .75], r = [1, .08, .04]; return THREE.mergeGeometries([part(.34, .2, .1, -.6, .72, 2.02, w), part(.34, .2, .1, .6, .72, 2.02, w), part(.3, .2, .1, -.62, .8, -2.02, r), part(.3, .2, .1, .62, .8, -2.02, r)]); };

export class Traffic {
  constructor(scene, city, sim, q) {
    this.city = city; this.sim = sim; const R = rng(77), roads = city.roads.filter(r => r.rank <= 4 && !r.tunnel || r.rank <= 4 && r.tunnel), gap = q.phone ? 210 : 72; this.rings = []; this.cars = [];
    for (const r of roads) { const len = this._len(r), L = len[r.n - 1]; if (L < 90) continue; const lanes = Math.max(1, Math.min(4, Math.round(r.width / (r.oneway ? 3.6 : 7)))); for (const dir of r.oneway ? [1] : [1, -1]) for (let l = 0; l < lanes; l++) { const n = Math.floor(L / gap / lanes * 1.5 + R() * .9); if (!n) continue; const ring = { r, len, L, dir, off: r.oneway ? (l + .5) * r.width / lanes - r.width / 2 : -(l + .5) * r.width / 2 / lanes, cars: [] }; for (let i = 0; i < n; i++) { const c = { s: L * (i + R() * .7) / n, v: 0, i: 0, auto: R() < .13, k: .8 + R() * .4, col: new THREE.Color(PAINT[R() * PAINT.length | 0]), wet: 0, ph: R() * 6 }; ring.cars.push(c); this.cars.push(c); } this.rings.push(ring); } }
    const max = this.max = q.phone ? 260 : 1500, mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .35, metalness: .1 }), mk = (g, m, n) => { const x = new THREE.InstancedMesh(g, m, n); x.frustumCulled = false; x.count = 0; x.instanceMatrix.setUsage(THREE.DynamicDrawUsage); scene.add(x); return x; };
    this.car = mk(CAR(), mat, max); this.car.setColorAt(0, new THREE.Color()); this.auto = mk(AUTO(), mat, max >> 2); this.lamp = mk(LAMP(), new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false }), max); this.range = q.phone ? 700 : 1700; this.stuck = 0; this.M = new THREE.Matrix4(); this.Q = new THREE.Quaternion(); this.E = new THREE.Euler(0, 0, 0, 'YXZ'); this.P = new THREE.Vector3(); this.O = new THREE.Vector3(1, 1, 1);
  }
  _len(r) { const l = new Float32Array(r.n), p = r.pts; for (let i = 1; i < r.n; i++) l[i] = l[i - 1] + Math.hypot(p[i * 2] - p[i * 2 - 2], p[i * 2 + 1] - p[i * 2 - 1]); return l; }
  /** Water on the road surface here, or 0 when the road passes over it. */
  _depth(r, i, x, z) { const o = r.off[i]; if (o > .5) return 0; const k = cellOf(z) * N + cellOf(x); if (this.sim.trench[k] && o > -.4) return 0; return this.sim.depthNear(x, z); }
  update(dt, cam, focus, night, time) {
    const p = cam.position, sim = this.sim, near = this.range, S = Math.min(dt, .05); let nc = 0, na = 0, nl = 0, stuck = 0; const show = p.y - this.city.ground(p.x, p.z) < near;
    for (const g of this.rings) {
      const r = g.r, P = r.pts, mx = P[0], mz = P[1]; if (Math.hypot(mx - focus.x, mz - focus.z) > near + g.L) continue; const n = g.cars.length, vmax = SPEED[r.rank] || 9;
      for (let j = 0; j < n; j++) {
        const c = g.cars[j]; let i = c.i; const s = g.dir > 0 ? c.s : g.L - c.s; while (i < r.n - 2 && g.len[i + 1] < s) i++; while (i > 0 && g.len[i] > s) i--; c.i = i; const a = i * 2, sl = g.len[i + 1] - g.len[i] || 1, t = (s - g.len[i]) / sl, dx = (P[a + 2] - P[a]) / sl, dz = (P[a + 3] - P[a + 1]) / sl, x = P[a] + dx * sl * t + -dz * g.off, z = P[a + 1] + dz * sl * t + dx * g.off;
        const fx = x + dx * g.dir * 16, fz = z + dz * g.dir * 16, i2 = Math.min(r.n - 1, Math.max(0, i + g.dir)), here = this._depth(r, i, x, z), ahead = this._depth(r, i2, fx, fz); let want = vmax * c.k; const nxt = g.cars[(j + 1) % n], d = n > 1 ? (nxt.s - c.s + g.L) % g.L : 99; if (d < 6.5) want = 0; else if (d < 22) want *= (d - 6.5) / 15.5; if (ahead > .3) want = 0; else if (ahead > .1) want *= .3; if (here > .3) want = 0; if (!want) stuck++;
        c.v += (want - c.v) * Math.min(1, S * (want < c.v ? 2.6 : .8)); c.s += c.v * S; if (c.s >= g.L) c.s -= g.L; c.wet += ((here > .42 ? 1 : 0) - c.wet) * Math.min(1, S * 1.5);
        if (!show) continue; const cd = Math.hypot(x - p.x, z - p.z); if (cd > near) continue; let y = this.city.roadY(r, i, t, x, z) + .02; const fl = c.wet; if (fl > .01) y += Math.max(0, here - .5) * fl + Math.sin(time * 1.7 + c.ph) * .06 * fl;
        const slope = Math.atan2((r.off[i + 1] - r.off[i]) * g.dir, sl); this.E.set(-slope + fl * .05 * Math.sin(time * .9 + c.ph), Math.atan2(dx * g.dir, dz * g.dir) + fl * .35 * Math.sin(c.ph * 7), fl * .07 * Math.sin(time * 1.2 + c.ph * 3)); this.M.compose(this.P.set(x, y, z), this.Q.setFromEuler(this.E), this.O);
        if (c.auto) { if (na < this.auto.instanceMatrix.count) this.auto.setMatrixAt(na++, this.M); } else if (nc < this.max) { this.car.setMatrixAt(nc, this.M); this.car.setColorAt(nc++, c.col); }
        if (night > .12 && nl < this.max && (fl < .5 || Math.sin(time * 6 + c.ph) > 0)) this.lamp.setMatrixAt(nl++, this.M);
      }
    }
    this.stuck = stuck; for (const [m, n] of [[this.car, nc], [this.auto, na], [this.lamp, nl]]) { m.count = n; m.visible = n > 0; if (n) m.instanceMatrix.needsUpdate = true; } if (nc) this.car.instanceColor.needsUpdate = true;
  }
}
