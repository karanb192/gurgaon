// Drives a Vehicle along the road graph: the robot test, the title screen and "drive for me" all use it.
import { Route, laneOffset } from './world.js';
import { along, inWay } from './ramps.js';
const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
const CRUISE = [30, 24, 20, 17, 14, 12, 9.5, 8, 7, 15, 14, 13, 12, 11, 8];

export class Autopilot {
  constructor(world, car, rand = Math.random) { this.w = world; this.car = car; this.rand = rand; this.gain = 1; this.back = 0; this.slow = 0; }
  start(r, i, dir, place = true) {
    if (r.oneway) { dir = 1; i = Math.min(i, r.n - 2); }
    this.route = new Route(this.w, r, i, dir, opts => this._pick(opts)); if (this.route.pts.length < 3) { this.route = null; return; }
    if (place) { const p = this.aim(0, .5); this.car.place(p.x, p.z, Math.atan2(-p.dx, -p.dz), p.y + .15); } this.t = 0; return this;
  }
  startHere() {
    const c = this.car, f = c.fwd(), b = roadHere(this.w, c.x, c.z, c.y, 60, r => r.rank < 8 && r.length > 20) || roadHere(this.w, c.x, c.z, c.y, 60) || this.w.city.nearestRoad(c.x, c.z, 700); if (!b) return;
    const d = b.road.oneway || b.dx * f.x + b.dz * f.z > 0 ? 1 : -1; return this.start(b.road, d > 0 ? b.i : b.i + 1, d, false);
  }
  _pick(opts) {
    if (!opts.length) return null; const R = this.route, last = R?.pts.at(-1), prev = R?.pts.at(-2); let best = null, bs = -1e9;
    for (const o of opts) { const q = o.i + o.dir, dx = o.r.pts[q * 2] - o.r.pts[o.i * 2], dz = o.r.pts[q * 2 + 1] - o.r.pts[o.i * 2 + 1], l = Math.hypot(dx, dz) || 1; let c = 1; if (prev) { const ax = last.x - prev.x, az = last.z - prev.z, m = Math.hypot(ax, az) || 1; c = (ax * dx + az * dz) / l / m; } const s = c * 1.2 - (c < -.3 ? 4 : 0) + (o.r.rank === 8 ? -1.6 : 0) + (o.r.length < 15 && o.r.rank > 5 ? -.5 : 0) + this.rand() * 1.7 + (this.bias ? this.bias(o) : 0); if (s > bs) { bs = s; best = o; } }
    return best;
  }
  /** Point on the lane, dist metres ahead of progress. */
  aim(dist) {
    const P = this.route.pts; let k = this.route.k, u = this.route.t, left = dist;
    while (k < P.length - 2) { const L = Math.hypot(P[k + 1].x - P[k].x, P[k + 1].z - P[k].z), rest = L * (1 - u); if (left <= rest) { u += left / (L || 1); break; } left -= rest; k++; u = 0; }
    u = Math.min(1, u); const a = P[k], b = P[k + 1], dx = b.x - a.x, dz = b.z - a.z, l = Math.hypot(dx, dz) || 1, e = a.out || a, r = e.r, big = inWay(this.w.ramps.filter(b => b.big), a.x + dx * u, a.z + dz * u, 60, 12, 5), s = big && dx / l * big.ux + dz / l * big.uz > .85 ? along(big, a.x + dx * u, a.z + dz * u)[1] : 0, off = Math.min(laneOffset(r, this.lane ?? 9) * (r.rank > 4 ? .8 : 1), s ? -s - big.w / 2 - 1.5 : 99); // round a ramp, not over it
    let x = a.x + dx * u - dz / l * off, z = a.z + dz * u + dx / l * off; const i = e.dir > 0 ? e.i : e.i - 1; if (r.rank >= 5) { const h = this.w.city.collide(x, z, 1.25, 0); if (h) { x = h.x; z = h.z; } } return { x, z, dx: dx / l, dz: dz / l, r, y: this.w.city.roadY(r, clamp(i, 0, r.n - 2), e.dir > 0 ? u : 1 - u, x, z) };
  }
  drive(dt) {
    const c = this.car, R = this.route, P = R.pts; if (!P) return null; R.extend();
    for (let n = 0; n < 6 && R.k < P.length - 2; n++) { const a = P[R.k], b = P[R.k + 1], dx = b.x - a.x, dz = b.z - a.z, L2 = dx * dx + dz * dz || 1, t = ((c.x - a.x) * dx + (c.z - a.z) * dz) / L2; if (t >= 1) { R.k++; R.t = 0; } else { R.t = clamp(t, 0, 1); break; } }
    if (R.k > 60) { P.splice(0, 40); R.k -= 40; } if (R.k >= P.length - 3) return null;
    const here = this.aim(0), v = Math.max(0, c.vF), look = 5 + v * .62, a = this.aim(look), f = c.fwd(), ex = a.x - c.x, ez = a.z - c.z, fw = ex * f.x + ez * f.z, side = -(ex * f.rx + ez * f.rz);
    const ang = Math.atan2(side, Math.max(fw, .1)); let lock = Math.min(.6, Math.atan(2.45 * 9.5 / Math.max(9, v * v)) + .07), steer = clamp(Math.atan2(2 * 2.45 * Math.sin(ang), Math.hypot(ex, ez)) / lock * 1.15, -1, 1);
    // slow for bends ahead
    let want = CRUISE[here.r.rank] * this.gain; for (let d = 6; d < 12 + v * 2.6; d += 7) { const q = this.aim(d), q2 = this.aim(d + 9), turn = Math.abs(Math.atan2(q.dx * q2.dz - q.dz * q2.dx, q.dx * q2.dx + q.dz * q2.dz)); if (turn > .06) { const vb = Math.sqrt(5.2 * 11 / turn); want = Math.min(want, Math.sqrt(vb * vb + 2 * 4.2 * Math.max(0, d - 3))); } want = Math.min(want, Math.sqrt((CRUISE[q.r.rank] * this.gain) ** 2 + 2 * 4 * d)); }
    const inp = c.input; inp.hand = 0;
    if (c.speed < .7 && this.back <= 0) this.slow += dt; else this.slow = 0; if (this.slow > 1.4) { this.back = 1.3 + this.rand() * 1.8; this.slow = 0; this.flip = -this.flip || 1; }
    if (this.back > 0) { this.back -= dt; inp.throttle = 0; inp.brake = .8; inp.steer = -steer || this.flip * .5; } else { const e = want - v; inp.throttle = clamp(e * .5, 0, 1); inp.brake = e < -1.2 ? clamp(-e * .25, 0, 1) : 0; if (inp.brake && v < 1.3) inp.brake = 0; inp.steer = steer; }
    return { y: here.y, off: Math.hypot(here.x - c.x, here.z - c.z), want };
  }
}

/** Nearest road that is also at your height, so a flyover and the road below it are told apart. */
export function roadHere(world, x, z, y, max, filter) {
  let b = null; const c = world.city;
  c._eachSeg(x, z, max, (r, i, t, d, dx, dz, L) => { if (d > max || b && d - r.width * .3 >= b.score || filter && !filter(r)) return; const h = c.roadY(r, i, t, x, z); if (Math.abs(h - y) > 1.6) return; b = { road: r, i, t, dist: d, score: d - r.width * .3, dx: dx / L, dz: dz / L, y: h }; });
  return b;
}
