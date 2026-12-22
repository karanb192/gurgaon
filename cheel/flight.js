// The kite as a glider. Lift only ever turns the velocity, drag only ever shortens it, gravity trades height for speed,
// so the only ways to gain energy are rising air and muscle, and muscle is paid for out of `strength`.
import { RV } from './solids.js';
export const G = 9.81, D2R = Math.PI / 180;
export const K = 9.81 / (1.6 * 7.1 * 7.1), CLMAX = 1.6, CD0 = .0204, KI = .0725, TRIM = 12.2, FULL = 800, POWER = 38;
const clamp = (v, a, b) => v < a ? a : v > b ? b : v, lerp = (a, b, t) => a + (b - a) * t;
const HALF = 5980, TURN = 5480;

export class Flight {
  constructor(air, solids) {
    this.air = air; this.solids = solids; this.p = { x: 0, y: 200, z: 0 }; this.v = { x: 0, y: 0, z: -12 }; this.w = { x: 0, y: 0, z: 0 };
    this.bank = 0; this.roll = 0; this.tuck = 0; this.cl = .5; this.load = 1; this.V = 12; this.gamma = 0; this.heading = 0; // heading 0 = north (-z), growing clockwise
    this.strength = FULL; this.cap = FULL; this.flapping = 0; this.perched = null; this.stun = 0; this.weight = 0; this.t = 0; this.events = []; this.turned = 0; this.paid = 0; this.airWork = 0; this.floorT = 0; this.spent = false; this.rest = 0; this.jam = 0; this.climbT = 0; this.lx = this.ly = this.lz = this.ax = this.ay = this.az = 0; this.still = this.held = 0; this.wedgeT = -99; this.least = 1.5;
  }
  put(x, y, z, heading = this.heading, speed = TRIM) {
    Object.assign(this.p, { x, y, z }); this.heading = heading; this.v.x = Math.sin(heading) * speed; this.v.z = -Math.cos(heading) * speed; this.v.y = -.8; this.bank = this.roll = this.tuck = 0; this.perched = null; this.V = speed; this.stun = 0;
    const f = this.solids.floor(x, z, y); if (y < f.y + 1) this.p.y = f.y + 1; for (let i = 0; i < 80 && this.solids.blocked(x, this.p.y, z, .8); i++) this.p.y += 4;
  }
  energy() { const v = this.v; return .5 * (v.x * v.x + v.y * v.y + v.z * v.z) + G * this.p.y; } // per kilogram
  /** input: x -1..1 lean, y -1..1 nose (up is up), flap, dive */
  step(dt, input) {
    this.t += dt; this.events.length = 0; const { p, v } = this;
    if (this.stun > 0) this.stun -= dt; this.jam = Math.max(0, this.jam - dt * .12);
    if (this.perched) return this._perch(dt, input);
    this.air.hold?.(p.x, p.y, p.z, dt); const a = this.air.at(p.x, p.y, p.z, this.w);
    let ax = v.x - a.x, ay = v.y - a.y, az = v.z - a.z, V = Math.hypot(ax, ay, az) || .001;

    // ---- the pilot: what the bird tries to do with this stick
    let sx = input.x, sy = input.y; if (this.stun > 0) { sx = clamp(sx + Math.sin(this.t * 21) * .5, -1, 1); sy *= .4; }
    this.turned = 0; const out = Math.max(Math.abs(p.x), Math.abs(p.z)); // the map ends in haze; instinct brings the bird round
    if (out > TURN) { const want = Math.atan2(-p.x, p.z), d = Math.atan2(Math.sin(want - this.heading), Math.cos(want - this.heading)), k = clamp((out - TURN) / 160, 0, 1); if (Math.abs(d) > .5) { sx = lerp(sx, clamp(d * 1.5, -1, 1), k); this.turned = k; } }
    const T = this.tuck += clamp((input.dive ? 1 : 0) - this.tuck, -3.2 * dt, 4.5 * dt), area = 1 - .52 * T, top = 45 + 23 * clamp((V - 13) / 11, 0, 1) - 12 * T; // a slow bird circles, a fast one can carve
    const seek = this.stun <= 0 && a.t && Math.abs(sx) > .2 && T < .3 ? this._centre(a.t, Math.sign(sx)) * (1 - clamp((V - 16) / 8, 0, 1)) : 0; // opens the turn towards the core and tightens it away, as a bird does by feel
    const want = seek + Math.sign(sx) * Math.pow(Math.abs(sx), 1.25) * top * D2R, wr = 6.2 * clamp(V / 11, .5, 1.25);
    this.roll += ((want - this.bank) * wr * wr - 2 * wr * this.roll) * dt; this.roll = clamp(this.roll, -3.4, 3.4); this.bank += this.roll * dt;

    const flap = input.flap && !this.spent && this.strength > 0; this.flapping += ((flap ? 1 : 0) - this.flapping) * Math.min(1, dt * 9);
    const slow = V < TRIM ? -4.3 - (TRIM - V) * 3.4 : lerp(-4.3, .4, clamp((V - TRIM) / 9, 0, 1)); // hands off: settle into the best glide, or hold a fast skim level
    let g = slow + (flap ? 13 : 0); g += sy > 0 ? sy * 56 : sy * 58; if (T > 0) g = lerp(g, -52 + sy * 32, T);
    if (g > 0) g = Math.min(g, Math.max(-7, (V - 8.4) * (flap ? 16 : 8.5))); else if (sy > 0) g = Math.max(g, Math.min(-3, (V - 9.6) * 9));
    g = clamp(g, -84, 72) * D2R;
    const gam = Math.asin(clamp(ay / V, -1, 1)); const rate = clamp((g - gam) * 2.7, -2, 2.2), cb = Math.cos(this.bank), kv = K * area * V * V;
    let L = (G * Math.cos(gam) + V * rate) / Math.max(.34, cb); L = clamp(L, -.8 * G, 4.6 * G); const most = kv * CLMAX; this.stall = L > most ? clamp((L - most) / G, 0, 1) : 0; L = Math.min(L, most); L = Math.max(L, -kv * .5);
    const CL = L / Math.max(kv, 1e-4); this.cl += (CL - this.cl) * Math.min(1, dt * 10); this.load += (L / G - this.load) * Math.min(1, dt * 10);

    // ---- lift turns the velocity exactly, so it can never add energy
    const hx = ax / V, hy = ay / V, hz = az / V; let rx = -hz, rz = hx; const rl = Math.hypot(rx, rz); if (rl < .02) { rx = Math.cos(this.heading); rz = Math.sin(this.heading); } else { rx /= rl; rz /= rl; }
    const ux = -rz * hy, uy = rz * hx - rx * hz, uz = rx * hy, sb = Math.sin(this.bank), nx = ux * cb + rx * sb, ny = uy * cb, nz = uz * cb + rz * sb, ang = L * dt / V, ca = Math.cos(ang), sa = Math.sin(ang);
    ax = (hx * ca + nx * sa) * V; ay = (hy * ca + ny * sa) * V; az = (hz * ca + nz * sa) * V;
    // ---- drag
    const fast = 1 + Math.pow(Math.max(0, V - 22) / 15, 2), cd = CD0 * fast * (1 - .5 * T) * (1 + this.weight * .35) + KI * CL * CL * area + (this.stall ? .05 : 0), drop = Math.min(.5, K * V * cd * dt); ax *= 1 - drop; ay *= 1 - drop; az *= 1 - drop;
    const e0 = .5 * (v.x * v.x + v.y * v.y + v.z * v.z), va = .5 * V * V, vb = .5 * (ax * ax + ay * ay + az * az); v.x = ax + a.x; v.y = ay + a.y; v.z = az + a.z;
    this.airWork += .5 * (v.x * v.x + v.y * v.y + v.z * v.z) - e0 - (vb - va); // what the moving air gave or took
    // ---- muscle
    if (this.flapping > .05 && this.strength > 0 && flap) {
      const s = Math.hypot(v.x, v.y, v.z), k = clamp(1 - s / 9, 0, 1), dx = s > .1 ? v.x / s : 0, dy = (s > .1 ? v.y / s : 0) * (1 - k) + k * 1.5, dz = s > .1 ? v.z / s : 0, F = Math.min(POWER / Math.max(s, 3.2), 13.5 * k + 6) * this.flapping, b = .5 * s * s;
      v.x += dx * F * dt; v.y += dy * F * dt; v.z += dz * F * dt; const work = .5 * (v.x * v.x + v.y * v.y + v.z * v.z) - b, cost = Math.max(work, POWER * .8 * dt); this.strength -= cost; this.paid += Math.max(0, work); this.rest = 0;
      if (this.strength <= 0) { this.strength = 0; this.spent = true; this.events.push({ type: 'tired' }); }
    } else { this.rest += dt; if (this.rest > .8) this.strength = Math.min(this.cap, this.strength + FULL / 50 * dt * (a.y > .6 ? 1.6 : 1)); if (this.strength > this.cap * .18) this.spent = false; }
    // ---- jammed in a gap too narrow to fly in: beat straight up out of it, and pay for the climb
    if (this.jam > .5 && flap && this.strength > 0 && (this.climbT > 0 || this.solids.tight(p.x, p.y, p.z))) {
      const b = .5 * (v.x * v.x + v.y * v.y + v.z * v.z), q = Math.exp(-6 * dt); this.climbT += dt; v.x *= q; v.z *= q; v.y = Math.min(4.5, 1.5 + this.climbT * 6) + G * dt;
      const work = Math.max(0, .5 * (v.x * v.x + v.y * v.y + v.z * v.z) - b); this.strength -= 70 * dt; this.paid += work; this.rest = 0; this.jam = 1; if (this.climbT > .6 && !this.solids.tight(p.x, p.y, p.z)) { this.jam = 0; this.climbT = 0; }
    } else this.climbT = 0;
    // ---- gravity, with the height change taken from the mean speed so the trade is exact
    const y0 = v.y; v.y -= G * dt; const x1 = p.x + v.x * dt, y1 = p.y + (y0 + v.y) * .5 * dt, z1 = p.z + v.z * dt, py = p.y;
    this._land(x1, y1, z1, py, dt, input);
    const lim = HALF; if (Math.abs(p.x) > lim) { p.x = clamp(p.x, -lim, lim); v.x *= -.2; } if (Math.abs(p.z) > lim) { p.z = clamp(p.z, -lim, lim); v.z *= -.2; }
    if (Math.abs(p.x - this.lx) + Math.abs(p.y - this.ly) + Math.abs(p.z - this.lz) > .6) { this.lx = p.x; this.ly = p.y; this.lz = p.z; this.still = 0; } else if (!this.perched && ((this.still += dt) > 1.5)) this._unwedge();
    if (this.climbT > 4) this._unwedge();
    if (this.perched || Math.hypot(p.x - this.ax, p.y - this.ay, p.z - this.az) > 5) { this.ax = p.x; this.ay = p.y; this.az = p.z; this.held = 0; } else if ((this.held += dt) > 4) { this.held = 0; if (this.solids.tight(p.x, p.y, p.z)) this._unwedge(); }
    this.V = V; this.gamma = gam; if (Math.hypot(ax, az) > .4) this.heading = Math.atan2(ax, -az);
  }
  /** Height gained by scrambling is paid for like any other climb. */
  _owe(e) { const k = Math.min(e, this.strength); this.strength -= k; this.paid += k; this.lifted = (this.lifted || 0) + e - k; }
  _unwedge() { const p = this.p, again = this.t - this.wedgeT < 8, o = this.solids.free(p, this.least = again ? this.least * 2 : 1.5); this.wedgeT = this.t; this._owe(Math.max(0, G * (o.y - p.y))); Object.assign(p, o); this.v.x = this.v.z = 0; this.v.y = Math.min(this.v.y, 1); this.still = this.jam = this.climbT = 0; this.events.push({ type: 'freed' }); }
  _centre(t, way) { const A = this.air.axis(t, this.p.y - t.y, this._c ||= {}), dx = A.x - this.p.x, dz = A.z - this.p.z, d = Math.hypot(dx, dz); if (d < 9) return 0; const ahead = (dx * Math.sin(this.heading) - dz * Math.cos(this.heading)) / d; return -way * ahead * clamp((d - 9) / 26, 0, 1) * .42; }
  _land(x, y, z, py, dt, input) {
    const { p, v } = this, hits = this._h ||= []; hits.length = 0; const k0 = .5 * (v.x * v.x + v.y * v.y + v.z * v.z) + G * y, wasY = y;
    const floor = this.solids.move(p, x, y, z, hits);
    for (const h of hits) {
      if (h.kind === 'stop') { this.jam = Math.min(1.2, this.jam + .35); const s = Math.hypot(v.x, v.z); this._bump(s); const q = s > .1 ? 1.4 / s : 0; v.x *= -Math.min(.25, q); v.z *= -Math.min(.25, q); if (!h.up) v.y = Math.min(v.y, 0) * .5; continue; }
      const d = v.x * h.x + v.y * h.y + v.z * h.z; if (d >= 0) continue; const s = Math.hypot(v.x, v.y, v.z); v.x -= h.x * d * 1.1; v.y -= h.y * d * 1.1; v.z -= h.z * d * 1.1;
      if (h.kind === 'wall') { this.jam = Math.min(1.2, this.jam + .35); // glance off along the wall and keep some of the speed
        const tx = -h.z, tz = h.x, vt = v.x * tx + v.z * tz, keep = s * .62; let sg = Math.sign(vt) || 1; if (Math.abs(vt) < .15 * s) sg = Math.sign((Math.cos(this.heading) * tx + Math.sin(this.heading) * tz) * (this.bank || 1)) || 1;
        if (Math.abs(vt) < keep) { const y2 = v.y * .6, hv = Math.sqrt(Math.max(0, keep * keep - y2 * y2)); v.x = tx * sg * hv + h.x * .9; v.z = tz * sg * hv + h.z * .9; v.y = y2; }
      }
      const n = Math.hypot(v.x, v.y, v.z); if (n > s) { v.x *= s / n; v.y *= s / n; v.z *= s / n; } this._bump(-d);
    }
    if (floor) {
      if (v.y < 0) { if (v.y < -7) this._bump(-v.y); v.y = 0; } const s = Math.hypot(v.x, v.z), q = Math.max(0, 1 - 5 * dt / Math.max(s, .1)); v.x *= q; v.z *= q; this.floorT += dt; this.events.push({ type: 'skid', s });
      if (s < 8.2 && !(input.flap && this.strength > 0)) { this.perched = floor; this.perchT = 0; v.x = v.y = v.z = 0; this.events.push({ type: 'perch', kind: floor }); }
    } else this.floorT = 0;
    // a contact may never leave the bird with more than it brought
    const k1 = .5 * (v.x * v.x + v.y * v.y + v.z * v.z) + G * p.y; if (hits.length || floor) if (k1 > k0) { const kin = .5 * (v.x * v.x + v.y * v.y + v.z * v.z), left = kin - (k1 - k0); if (left > 0) { const q = Math.sqrt(left / kin); v.x *= q; v.y *= q; v.z *= q; } else { this._owe(-left); v.x = v.y = v.z = 0; } }
  }
  _bump(s) { if (s > 3.5) { this.events.push({ type: 'bump', s }); if (s > 9) this.stun = Math.max(this.stun, .5); } }
  _perch(dt, input) {
    const { p, v } = this; this.perchT += dt; this.strength = Math.min(this.cap, this.strength + FULL / 14 * dt); if (this.strength > this.cap * .18) this.spent = false;
    this.air.at(p.x, p.y, p.z, this.w); this.V = 0; this.bank *= 1 - 6 * dt; this.flapping *= 1 - 6 * dt; this.tuck *= 1 - 6 * dt; this.gamma = 0; this.load = 1; this.cl = .5; this.heading += input.x * 1.8 * dt;
    if (this.perchT < .35 || !(input.flap || input.dive || input.y > .5)) return;
    // leap: the clearest way out nearest to where the bird is looking
    let best = -1e9, H = this.heading; for (let i = 0; i < 24; i++) { const o = (i % 2 ? 1 : -1) * Math.ceil(i / 2) * 15 * D2R, h = this.heading + o; let d = 0; while (d < 30 && !this.solids.blocked(p.x + Math.sin(h) * (d + 1.5), p.y + 1 + d * .35, p.z - Math.cos(h) * (d + 1.5), .6)) d += 1.5; const q = d - Math.abs(o) * 5; if (q > best) { best = q; H = h; } }
    this.heading = H; if (best < 5) { this.jam = 1.2; this.strength = Math.max(0, this.strength - 6); this.paid += 6; v.x = v.z = 0; v.y = 3.4; this.perched = null; this.floorT = 0; this.flapping = 1; this.rest = 0; this.events.push({ type: 'leap' }); return; } const s = 5.5, e = .5 * (s * s + 25); if (this.strength < e) return; this.strength -= e; this.paid += e; v.x = Math.sin(H) * s; v.z = -Math.cos(H) * s; v.y = 5; this.perched = null; this.floorT = 0; this.flapping = 1; this.rest = 0; this.events.push({ type: 'leap' });
  }
}
