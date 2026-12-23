// The 4x4. Four sprung wheels under a heavy body: planar motion with real tyre slip, plus heave, pitch and roll.
// It cannot end up on its roof, because nobody enjoys that. World frame as in lib/city.js; yaw 0 faces north (-z).
import { inWay } from './ramps.js';
const G = 9.81, clamp = (v, a, b) => v < a ? a : v > b ? b : v;
export const SPEC = { mass: 1700, wheelbase: 2.45, track: 1.56, cg: .78, radius: .4, halfW: .93, halfL: 1.95, k: 34000, cBump: 2300, cRebound: 3700, travel: .27, Iyaw: 2700, Ipitch: 2300, Iroll: 950, power: 128000, pull: 9800 };
const STATIC = SPEC.mass * G / 4 / SPEC.k;
const GEARS = [0, 4.6, 2.75, 1.85, 1.35, 1.02];

export class Vehicle {
  constructor(world) {
    // the car covers more ground than the dial says: a true 120 looks slow on a screen
    this.dial = .85; this.world = world; this.wheels = [[-1, 1], [1, 1], [-1, -1], [1, -1]].map(([s, e]) => ({ lx: s * SPEC.track / 2, lf: e * SPEC.wheelbase / 2, front: e > 0, comp: STATIC, load: 0, y: 0, spin: 0, slip: 0, ground: true, soft: false, lat: 0, probe: { y: 0, kind: 'road', road: null, soft: false, edge: 0 } }));
    this.input = { steer: 0, throttle: 0, brake: 0, hand: 0 }; this.events = []; this.bodies = null; this.acc = 0; this.place(0, 0, 0);
  }
  place(x, z, yaw, y) {
    const s = { ...this.world.city.surface(x, z, y ?? this.world.city.ground(x, z) + 2) }, up = this.world.rise(x, z); s.y += up; this.world.climb = up > 0; this.rampT = up ? .4 : 0; this.jump = null; Object.assign(this, { x, z, yaw, y: s.y, vx: 0, vz: 0, vy: 0, wy: 0, pitch: 0, wp: 0, roll: 0, wr: 0, steer: 0, slopeF: 0, slopeR: 0, gear: 1, rpm: 900, shift: 0, air: 0, airTop: 0, speed: 0, vF: 0, vR: 0, slip: 0, on: s.kind, road: s.road, stuck: 0, fx: 0, brakeLight: false, soft: false, launchY: s.y });
    this._deck = null; this.world.near.x = 1e9; this.world.focus(x, z); this.wheels.forEach(w => { w.y = s.y; w.comp = STATIC; }); this._settle(); this.safe = { x, z, yaw, y: this.y };
  }
  _settle() { // sit on whatever slope is here
    const f = this.fwd(), h = {}; for (const w of this.wheels) { const p = this.world.floor(this.x + f.rx * w.lx + f.x * w.lf, this.z + f.rz * w.lx + f.z * w.lf, this.y, w.probe); w.y = p ? p.y : this.y; }
    const [a, b, c, d] = this.wheels.map(w => w.y); this.y = (a + b + c + d) / 4; this.pitch = (a + b - c - d) / 2 / SPEC.wheelbase; this.roll = (a + c - b - d) / 2 / SPEC.track; return h;
  }
  /** What the speedometer says, and what every rule, camera and slip goes by. */
  get kmh() { return this.speed * 3.6 * this.dial; }
  fwd() { const s = Math.sin(this.yaw), c = Math.cos(this.yaw); return { x: -s, z: -c, rx: c, rz: -s }; }
  heightAt(lf, lx) { return this.y + lf * this.pitch - lx * this.roll; }

  update(dt) { this.acc = Math.min(this.acc + dt, .1); const h = 1 / 240; let n = 0; while (this.acc >= h) { this.step(h, n++ % 4 === 0); this.acc -= h; } }

  step(dt, hits) {
    const S = SPEC, inp = this.input, sn = Math.sin(this.yaw), cs = Math.cos(this.yaw), fx = -sn, fz = -cs, rx = cs, rz = -sn;
    let vF = this.vx * fx + this.vz * fz, vR = this.vx * rx + this.vz * rz; const v = Math.hypot(vF, vR), av = Math.abs(vF);
    if (hits) this.world.focus(this.x, this.z);

    // steering: as much lock as the tyres can use at this speed, with a little automatic counter-steer in a slide
    const mu0 = this.soft ? .95 : 1.02, lock = Math.min(.6, Math.atan(S.wheelbase * mu0 * G * .95 / Math.max(9, vF * vF)) + (this.soft ? .10 : .07));
    let want = clamp(inp.steer, -1, 1) * lock; if (vF > 5) want -= clamp(Math.atan2(vR, vF) * (this.soft ? .42 : .62), -.4, .4) * Math.min(1, (vF - 5) / 6);
    const rate = (Math.abs(want) < Math.abs(this.steer) ? 4.2 : 2.5) * (1 - Math.min(.5, av / 80)); this.steer += clamp(want - this.steer, -rate * dt, rate * dt);

    // engine and box
    let thr = clamp(inp.throttle, 0, 1), brk = clamp(inp.brake, 0, 1), rev = 0;
    if (brk > 0 && vF < 1.2 && thr < .05) { rev = brk; brk = 0; } else if (thr > 0 && vF < -1) { brk = thr; thr = 0; }
    if (this.shift > 0) this.shift -= dt;
    const wheelRpm = av / S.radius * 9.55, gr = vF < -.5 || rev ? 4.2 : GEARS[this.gear]; let rpm = Math.max(850, wheelRpm * gr * 3.55);
    if (!this.air) { if (rpm > 3900 && this.gear < 5 && vF > 0) { this.gear++; this.shift = .22; } else if (rpm < 1750 && this.gear > 1) { this.gear--; this.shift = .12; } }
    const target = this.air ? 1400 + thr * 2900 : Math.max(rpm, 850 + (thr + rev) * 900); this.rpm += (target - this.rpm) * Math.min(1, dt * 9);
    let drive = thr * Math.min(S.pull, S.power / Math.max(av, 3)) * (this.shift > 0 ? .35 : 1); if (rev) drive = -rev * Math.min(5200, 45000 / Math.max(av, 4)) * (vF < -9 ? 0 : 1);
    this.brakeLight = brk > .05 || inp.hand > .1;

    // springs
    let Fz = 0, Tp = 0, Tr = 0, FF = 0, FR = 0, Ty = 0, grounded = 0, soft = 0, slipMax = 0; const L = S.wheelbase, H = this.wheels;
    for (const w of H) {
      const px = this.x + rx * w.lx + fx * w.lf, pz = this.z + rz * w.lx + fz * w.lf, hb = this.y + w.lf * this.pitch - w.lx * this.roll;
      const p = this.world.floor(px, pz, Math.max(hb, w.y - .3), w.probe); if (p) { const lim = .16 * v * dt + .0004; w.y = w.ground && p.kind === 'bridge' && p.y - w.y > lim && p.y - w.y < .9 ? w.y + lim : p.y; } else w.y = Math.min(w.y, hb + .1); // decks meet with small steps: roll up them
      const comp = STATIC + w.y - hb, cr = clamp((comp - w.comp) / dt, -5, 5); w.comp = comp; w.ground = comp > -.02; w.soft = w.probe.soft; w.load = 0; w.slip = 0; if (!w.ground) { w.spin += (drive / 900) * dt * 6; w.spin *= 1 - dt; continue; }
      let N = S.k * Math.max(0, comp) + (cr > 0 ? S.cBump : S.cRebound) * cr; if (comp > S.travel) N += (comp - S.travel) * 150000 + Math.max(0, cr) * 5000; N = clamp(N, 0, 42000); w.load = N;
      Fz += N; Tp += N * w.lf; Tr -= N * w.lx; if (N < 1) continue; grounded++; if (w.soft) soft++;
      // tyre
      const d = w.front ? this.steer : 0, cd = Math.cos(d), sd = Math.sin(d), wF = vF + this.wy * w.lx, wR = vR - this.wy * w.lf, vl = wF * cd - wR * sd, vs = wF * sd + wR * cd;
      const hand = !w.front && inp.hand > .1, mu = (w.soft ? (w.front ? .80 : .73 - .07 * thr) : 1.06) * (w.front ? 1 : .985), Nc = Math.min(N, 11000), a = Math.atan2(vs, Math.abs(vl) + 1.4);
      let Fs = -mu * Nc * (hand ? .42 : 1) * (w.soft ? Math.sin(1.35 * Math.atan(7 * a)) : Math.sin(1.42 * Math.atan(10.5 * a)));
      let Fl = drive * (w.front ? (w.soft ? .15 : .22) : (w.soft ? .35 : .28)) - brk * mu * Nc * .92 * clamp(vl / .6, -1, 1) - (hand ? mu * Nc * .62 * clamp(vl / .6, -1, 1) : 0) - (thr + rev < .05 ? 90 : 25) * clamp(vl, -1, 1);
      const cap = mu * Nc, tot = Math.hypot(Fl, Fs); if (tot > cap) { const q = cap / tot; Fl *= q; Fs *= q; } w.slip = Math.max(0, Math.abs(vs) - .9) + (tot > cap * 1.1 && Math.abs(drive) > 100 ? 1.2 : 0) + (hand && Math.abs(vl) > 1 ? 2 : 0) + (brk > .8 && av > 7 ? 1.4 : 0); slipMax = Math.max(slipMax, w.slip);
      const lF = Fl * cd + Fs * sd, lR = -Fl * sd + Fs * cd; FF += lF; FR += lR; Ty += w.lx * lF - w.lf * lR; w.spin = hand ? w.spin * .9 : vl / S.radius;
    }
    this.soft = soft >= 2; this.slip = slipMax; this.grounded = grounded;
    let ramp = null; for (const w of H) if (w.ground && w.probe.ramp) ramp = w.probe.ramp; if (ramp) { this.rampT = .4; this.jump = { ramp, x: this.x, z: this.z }; } else if (this.rampT > 0) this.rampT -= dt; else if (grounded > 2 && !this.air) this.jump = null; this.world.climb = this.rampT > 0;

    // an anti-roll bar, so full lock at speed leans instead of tipping
    if (grounded >= 2) Tr -= clamp(this.roll - (H[0].y + H[2].y - H[1].y - H[3].y) / 2 / S.track, -.3, .3) * 24000;

    // body
    const drag = 1.25 * v + 1.1 * v * v; FF -= vF / (v || 1) * drag; FR -= vR / (v || 1) * drag;
    if (this.on === 'ground' && this.world.city.landAt(this.x, this.z) === 6) { FF -= vF * 900; FR -= vR * 900; this.wet = true; } else this.wet = false;
    if (grounded >= 3) { const sF = (H[0].y + H[1].y - H[2].y - H[3].y) / 2 / L, sR = (H[1].y + H[3].y - H[0].y - H[2].y) / 2 / S.track, k = Math.min(1, dt * 9); this.slopeF += (clamp(sF, -.7, .7) - this.slopeF) * k; this.slopeR += (clamp(sR, -.7, .7) - this.slopeR) * k; const n = Math.min(1.3, Fz / (S.mass * G)); FF -= S.mass * G * this.slopeF * n; FR -= S.mass * G * this.slopeR * n * .8; }
    vF += FF / S.mass * dt; vR += FR / S.mass * dt; this.fx = FF;
    if (grounded >= 3 && v < .5 && thr + rev < .05) { const q = 1 - Math.min(1, dt * 14); vF *= q; vR *= q; this.wy *= q; }
    this.wy += (Ty / S.Iyaw - this.wy * (grounded ? .9 + v * .018 : .25)) * dt; this.wy = clamp(this.wy, -3.4, 3.4);
    this.vy += (Fz / S.mass - G) * dt; this.vy = clamp(this.vy, -28, 12);
    this.wp += ((Tp + FF * S.cg * .9) / S.Ipitch - this.wp * .8) * dt; this.wr += ((Tr - FR * S.cg) / S.Iroll - this.wr * 1.1) * dt;
    if (!grounded) { this.wp += (clamp(this.vy / Math.max(12, v) * .55, -.25, .25) - this.pitch) * 3.2 * dt - this.wp * 2 * dt; this.wr += -this.roll * 4 * dt - this.wr * 2 * dt; }
    this.vx = fx * vF + rx * vR; this.vz = fz * vF + rz * vR; this.x += this.vx * dt; this.z += this.vz * dt; this.y += this.vy * dt; this.yaw += this.wy * dt;
    this.pitch += this.wp * dt; this.roll += this.wr * dt; if (Math.abs(this.pitch) > .75) { this.pitch = clamp(this.pitch, -.75, .75); this.wp *= .5; } if (Math.abs(this.roll) > .6) { this.roll = clamp(this.roll, -.6, .6); this.wr *= .4; }
    this.vF = vF; this.vR = vR; this.speed = v;

    // floor pan never goes through the road
    const low = (H[0].y + H[1].y + H[2].y + H[3].y) / 4; if (this.y < low - .34) { const hit = -this.vy; this.y = low - .34; if (this.vy < 0) this.vy *= -.08; if (hit > 3) this.events.push({ type: 'bottom', power: hit }); }

    if (!grounded) { if (!this.air) { this.launchY = this.y; this.airTop = this.y; } this.air += dt; this.airTop = Math.max(this.airTop, this.y); }
    else if (this.air) { if (this.air > .16) { const j = this.jump; this.events.push({ type: 'land', air: this.air, drop: this.airTop - this.y, power: Math.max(0, -this.vy), ramp: j?.ramp, dist: j ? Math.hypot(this.x - j.x, this.z - j.z) : 0 }); } this.air = 0; if (!ramp) this.jump = null; }
    if (hits) this._hits(dt * 4);
  }

  _hits(dt) {
    const W = this.world, S = SPEC, c = W.city, f = this.fwd(), s = c.surface(this.x, this.z, this.y - .6);
    if (this.air < .2 || Math.abs(s.y - this.y) < .7) { this.on = s.kind; this.road = s.road; }
    const over = this.y - c.ground(this.x, this.z), from = this.on === 'under' && over < -.9 ? 'under' : this.on === 'bridge' && over > .95 && this.y - s.y < .8 ? 'bridge' : '';
    let jam = false;
    // the middle of the car never crosses a parapet unless it is flying over it
    if (over > .95 && s.kind === 'bridge' && this.y - s.y < 2.2) this._deck = { x: this.x, z: this.z, y: s.y };
    else if (this._deck && s.y < this.y - 1.05 && this.y < this._deck.y + 1.3 && Math.hypot(this._deck.x - this.x, this._deck.z - this.z) < 5) { const D = this._deck, dx = D.x - this.x, dz = D.z - this.z, d = Math.hypot(dx, dz) || 1; this.x = D.x; this.z = D.z; this._bounce(0, dx / d, dz / d, .15, 'concrete'); }
    else if (this._deck && s.kind !== 'bridge' && this.y < s.y + 1.05) this._deck = null;
    const v2 = this.speed; if (this._rail > 0) this._rail -= dt;
    // buildings, trees, poles, pillars
    for (const lf of [1.12, 0, -1.12]) {
      const px = this.x + f.x * lf, pz = this.z + f.z * lf, h = c.collide(px, pz, S.halfW - .07, this.y + .4);
      if (h) { this.x += h.x - px; this.z += h.z - pz; this._bounce(lf, h.nx, h.nz, .12, 'wall'); if (h.depth > 1.4) jam = true; }
      for (const o of W.near.solids) {
        if (o.gone) continue; const dx = this.x + f.x * lf - o.x, dz = this.z + f.z * lf - o.z, R = S.halfW + o.r, d2 = dx * dx + dz * dz; if (d2 > R * R || this.y > o.y1 || this.y + 1.9 < o.y0) continue;
        const d = Math.sqrt(d2) || .01, nx = dx / d, nz = dz / d, vn = this.pointV(lf, nx, nz);
        if (o.kind === 'rail') { if (!(this._rail > 0) && v2 > 3) { this._rail = .7; this.events.push({ type: 'smash', what: 'rail', obj: { x: o.x, z: o.z }, power: v2, vx: this.vx, vz: this.vz }); this.vx *= .88; this.vz *= .88; } continue; }
        if (o.kind === 'barricade' || o.kind === 'cart' || (o.kind === 'lamp' && vn < -13)) { o.gone = true; if (o.ref) o.ref.gone = true; const loss = o.kind === 'barricade' ? .96 : .86; this.events.push({ type: 'smash', what: o.kind, obj: o, power: -vn, vx: this.vx, vz: this.vz }); this.vx *= loss; this.vz *= loss; continue; }
        this.x += nx * (R - d); this.z += nz * (R - d); this._bounce(lf, nx, nz, .1, o.kind);
      }
    }
    // underpass walls, ramp sides, parapets
    for (const lf of [S.halfL, -S.halfL, 0]) for (const lx of [S.halfW, -S.halfW]) {
      const px = this.x + f.x * lf + f.rx * lx, pz = this.z + f.z * lf + f.rz * lx, h = this.heightAt(lf, lx); if (!W.walled(px, pz, h, from)) continue;
      let nx = 0, nz = 0; for (let a = 0; a < 12; a++) { const ca = Math.cos(a * Math.PI / 6), sa = Math.sin(a * Math.PI / 6), q = W.walled(px + ca * .8, pz + sa * .8, h, from) ? -1 : 1; nx += ca * q; nz += sa * q; }
      let l = Math.hypot(nx, nz); if (l < .5) { nx = -(f.x * lf + f.rx * lx); nz = -(f.z * lf + f.rz * lx); l = Math.hypot(nx, nz); } nx /= l; nz /= l;
      let k = 0; while (k++ < 9 && W.walled(px + nx * k * .1, pz + nz * k * .1, h, from)); const m = Math.min(k, 9) * .1; this.x += nx * m; this.z += nz * m; if (k > 9) jam = true; this._bounce(lf, nx, nz, .1, 'concrete', lx);
    }
    // traffic and parked cars
    if (this.bodies) for (const b of this.bodies(this.x, this.z)) {
      if (Math.abs(b.y - this.y) > 2.2) continue; const bf = { x: -Math.sin(b.yaw), z: -Math.cos(b.yaw) }, m = Math.max(0, b.len / 2 - b.wid / 2), br = b.wid / 2;
      if (Math.hypot(b.x - this.x, b.z - this.z) > b.len / 2 + 2.6) continue;
      for (const lf of [1.12, -1.12, 0]) for (const q of m > .1 ? (m > 2.4 ? [m, m / 2, 0, -m / 2, -m] : [m, 0, -m]) : [0]) {
        const dx = this.x + f.x * lf - b.x - bf.x * q, dz = this.z + f.z * lf - b.z - bf.z * q, R = S.halfW - .06 + br, d2 = dx * dx + dz * dz; if (d2 > R * R) continue;
        const d = Math.sqrt(d2) || .01, nx = dx / d, nz = dz / d, pen = R - d, share = b.fixed ? 1 : b.mass / (b.mass + S.mass);
        this.x += nx * pen * share; this.z += nz * pen * share; if (!b.fixed) { b.x -= nx * pen * (1 - share); b.z -= nz * pen * (1 - share); }
        const rv = this.pointV(lf, nx, nz) - ((b.vx || 0) * nx + (b.vz || 0) * nz); if (rv >= 0) continue;
        const rn = -lf * (f.rx * nx + f.rz * nz), j = -1.18 * rv / (1 / S.mass + rn * rn / S.Iyaw + (b.fixed ? 0 : 1 / b.mass));
        this.vx += nx * j / S.mass; this.vz += nz * j / S.mass; this.wy += rn * j / S.Iyaw * .6; if (b.hit) b.hit(-nx * j / b.mass, -nz * j / b.mass, q * (bf.x * -nz + bf.z * nx) * j / (b.mass * b.len) * .5, -rv);
        this.events.push({ type: 'hit', what: b.kind, power: -rv, body: b });
      }
    }
    // edge of the map
    const E = c.half - 45; if (Math.abs(this.x) > E) { this.x = clamp(this.x, -E, E); this.vx *= -.2; this.events.push({ type: 'edge' }); } if (Math.abs(this.z) > E) { this.z = clamp(this.z, -E, E); this.vz *= -.2; this.events.push({ type: 'edge' }); }
    // last resort: wedged or fallen
    this.stuck = jam ? this.stuck + dt : Math.max(0, this.stuck - dt * 2); if (!jam && !this.air && this.grounded === 4 && this.on !== 'ground' && this.stuck === 0 && !(this.rampT > 0)) { this._safeT = (this._safeT || 0) + dt; if (this._safeT > .5) { this._safeT = 0; this.safe = { x: this.x, z: this.z, yaw: this.yaw, y: this.y }; } }
    if (this.stuck > .7 || this.y < c.ground(this.x, this.z) - 9) { const p = this.safe; this.events.push({ type: 'rescue', x: this.x, z: this.z, y: this.y }); this.place(p.x, p.z, p.yaw, p.y + .3); }
  }
  pointV(lf, nx, nz) { const f = this.fwd(); return (this.vx - f.rx * this.wy * lf) * nx + (this.vz - f.rz * this.wy * lf) * nz; }
  _bounce(lf, nx, nz, e, what, lx = 0) {
    const vn = this.pointV(lf, nx, nz); if (vn >= 0) return; const f = this.fwd(), rn = -lf * (f.rx * nx + f.rz * nz) + lx * (f.x * nx + f.z * nz), j = -(1 + e) * vn / (1 / SPEC.mass + rn * rn / SPEC.Iyaw);
    this.vx += nx * j / SPEC.mass; this.vz += nz * j / SPEC.mass; this.wy += rn * j / SPEC.Iyaw;
    const t = this.vx * -nz + this.vz * nx, fr = clamp(t, -.12 * j / SPEC.mass, .12 * j / SPEC.mass); this.vx += nz * fr; this.vz -= nx * fr;
    if (-vn > 1) this.events.push({ type: 'hit', what, power: -vn });
  }
  /** One key out of any mess: the nearest road, on the left, pointing the way it runs. */
  recover(max = 700) {
    const c = this.world.city, f = this.fwd(); let best = null;
    const L = this._last, again = L && Math.hypot(L.x - this.x, L.z - this.z) < 5; if (again) best = c.nearestRoad(this.x, this.z, 500, r => r.rank < 6 && r.width >= 6 && r.length > 60); // pressed twice in one spot: go to a proper road
    if (!best) for (const rad of [40, 120, 300, max]) { best = c.nearestRoad(this.x, this.z, rad, r => r.rank < 8 && r.width >= 5 && r.length > 25) || c.nearestRoad(this.x, this.z, rad); if (best) break; }
    if (!best) { const p = this.safe; this.place(p.x, p.z, p.yaw, p.y + .3); return; }
    const { road: r } = best; let dir = best.dx * f.x + best.dz * f.z >= 0 ? 1 : -1; if (r.oneway) dir = 1;
    const off = laneLeft(r), spots = []; for (const step of [0, 6, -6, 12, -12, 20, -20, 30, -30]) spots.push(step);
    let pick = null; for (const s of spots) { const q = along(r, best.i, best.t, s), x = q.x + -q.dz * off * dir, z = q.z + q.dx * off * dir, y = c.roadY(r, q.i, q.t, x, z); const free = d => !c.collide(x + q.dx * d, z + q.dz * d, .95, y + .3), ok = !c.collide(x, z, 1.25, y + .3) && !inWay(this.world.ramps, x, z, 16, 6) && (free(4 * dir) && free(7 * dir) || free(-4 * dir) && free(-7 * dir)) && !(this.bodies && this.bodies(x, z).some(b => Math.hypot(b.x - x, b.z - z) < 4.5)); if (ok || !pick) { pick = { x, z, y, yaw: Math.atan2(-q.dx * dir, -q.dz * dir) }; if (ok) break; } }
    this.place(pick.x, pick.z, pick.yaw, pick.y + .2); this._last = { x: this.x, z: this.z };
  }
}
const laneLeft = r => r.oneway ? 0 : -r.width / 4;
/** Walk s metres along road r from segment i, fraction t. */
export function along(r, i, t, s) {
  let d = clamp(r.cum[i] + (r.cum[i + 1] - r.cum[i]) * t + s, 0, r.length), k = 0, hi = r.n - 2; while (k < hi) { const m = (k + hi + 1) >> 1; if (r.cum[m] <= d) k = m; else hi = m - 1; }
  const L = r.cum[k + 1] - r.cum[k] || 1, u = (d - r.cum[k]) / L, dx = r.pts[k * 2 + 2] - r.pts[k * 2], dz = r.pts[k * 2 + 3] - r.pts[k * 2 + 1], l = Math.hypot(dx, dz) || 1; return { i: k, t: u, x: r.pts[k * 2] + dx * u, z: r.pts[k * 2 + 1] + dz * u, dx: dx / l, dz: dz / l };
}
