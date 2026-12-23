// Everyone else on the road. Each vehicle chases a point that runs along the real road graph, keeps its distance (mostly),
// squeezes past what it cannot wait for, and now and then comes at you on the wrong side.
import * as THREE from '../vendor/three.js';
import { laneOffset, lanes } from './world.js';
import { Herd } from './dress.js';
import { along, inWay } from './ramps.js';

const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
const CRUISE = [20, 17, 12, 11, 10, 8, 7, 5.5, 5, 11.5, 10.5, 9.5, 9, 8, 5];
const KIND = { // speed factor, acceleration, nerve (how readily it squeezes past)
  hatch: { v: 1, a: 2.2, n: .4 }, sedan: { v: 1.08, a: 2.4, n: .4 }, suv: { v: 1.18, a: 2.7, n: .7 }, auto: { v: .72, a: 1.5, n: .9 }, erick: { v: .42, a: .9, n: .5 }, bus: { v: .82, a: 1.1, n: .5 }, truck: { v: .72, a: .8, n: .2 }, tempo: { v: .82, a: 1.5, n: .5 }, scooter: { v: .8, a: 2.2, n: 1 }, bike: { v: .98, a: 3, n: 1 }, rider: { v: 1.08, a: 3.2, n: 1.2 }, milk: { v: .85, a: 2, n: .9 }, tractor: { v: .38, a: .7, n: .1 },
};
const MIX = {
  fast: { sedan: 22, suv: 22, hatch: 20, truck: 11, bus: 6, tempo: 7, bike: 8, rider: 5, auto: 3 },
  main: { hatch: 19, sedan: 14, suv: 14, auto: 17, scooter: 9, bike: 9, rider: 8, erick: 4, bus: 4, tempo: 5, truck: 2, milk: 2 },
  lane: { scooter: 18, bike: 13, rider: 12, auto: 14, hatch: 14, erick: 9, suv: 7, sedan: 5, tempo: 5, milk: 4, tractor: 1.5 },
  dirt: { tractor: 1.5, bike: 3, milk: 2, scooter: 1 },
};
const TINT = { hatch: ['#d8d6cf', '#c2c6c8', '#8c1f22', '#8f9497', '#2f4468', '#e6e3da', '#c26a2a'], sedan: ['#d8d6cf', '#25282c', '#8f9497', '#5a3a2c', '#e6e3da'], suv: ['#e0ded7', '#1d1f22', '#3a4148', '#7d1d20', '#e0ded7', '#8b8f91'], erick: ['#1f8a57', '#c2271f', '#2a62a8', '#1f8a57'], bus: ['#e9e6da', '#d8dfe2', '#c23a2b'], truck: ['#d9761b', '#c2571b', '#d99a1b', '#a8391f'], tempo: ['#e6e3da', '#d8d6cf', '#c9a227'], tractor: ['#b3231d', '#2a62a8', '#1d6b46'], scooter: ['#e6e3da', '#7d1d20', '#5b6b8c', '#d9a62e'], bike: ['#1b1c1e', '#7d1d20', '#24436b'], rider: ['#1b1c1e'], milk: ['#1b1c1e', '#7d1d20'], auto: ['#ffffff'] };
const STOP = { x: 0, z: 0, wid: 0, len: 0, stop: true };
const pickW = (m, r) => { let s = 0; for (const k in m) s += m[k]; r *= s; for (const k in m) if ((r -= m[k]) <= 0) return k; return Object.keys(m)[0]; };

const small2 = k => KIND[k].n >= .9;

export class Traffic {
  constructor(scene, world, mat, models, o, far = null) {
    this.near = o.near || 45; this.w = world; this.models = models; this.max = o.max; this.range = o.range; this.list = []; this.cands = []; this.ct = 0; this.busy = 1; this.t = 0; this.on = o.on || (() => {}); this.rand = o.rand || Math.random; this.wrongs = 1;
    if (scene) { this.h = {}; for (const k in models) this.h[k] = new Herd(scene, models[k].shape, mat, k in { hatch: 1, sedan: 1, suv: 1, auto: 1, bike: 1, scooter: 1, rider: 1 } ? 40 : 18); if (far) { this.hf = {}; for (const k in far) this.hf[k] = new Herd(scene, far[k].shape, mat, k in { bus: 1, truck: 1, tractor: 1 } ? 20 : 46); } this.backs = [0, 1, 2].map(i => truckBack(scene, i)); }
  }
  clear() { this.list.length = 0; this.cands.length = 0; this.ct = 0; }
  _candidates(x, z) {
    const R = this.range, out = this.cands, f = this.f || { x: 0, z: -1 }; out.length = 0; let sum = 0; this.w.city._eachSeg(x, z, R, (r, i, t, d) => { if (r.rank === 8 || r.closed || r.length < 25 || this.w.shut.has(r.id * 65536 + i) || d > R || i % 2) return; const w = [9, 6, 5, 4, 3, 1.4, 1.1, .8, 0, 3, 3, 2, 2, 2, .06][r.rank]; if (!w) return; const px = r.pts[i * 2] - x, pz = r.pts[i * 2 + 1] - z, fw = px * f.x + pz * f.z, sd = Math.abs(px * f.z - pz * f.x), line = sd < 26 + Math.abs(fw) * .12, g = (line ? (fw > 0 ? 7 : 3) : 1) * w; sum += g; out.push(sum, r, i, d); }); this.sum = sum; this.density = Math.min(1, sum / 900); this.stops = this.w.city.signals.filter(q => Math.hypot(q[0] - x, q[1] - z) < R);
  }
  spawn(x, z, near, cam) {
    const L = this.cands, n = L.length / 4; if (!n) return; const q = this.rand() * this.sum; let a = 0, b = n - 1; while (a < b) { const m = a + b >> 1; if (L[m * 4] < q) a = m + 1; else b = m; } const r = L[a * 4 + 1], i = L[a * 4 + 2], px = r.pts[i * 2], pz = r.pts[i * 2 + 1], d = Math.hypot(px - x, pz - z);
    const kind = pickW(r.rank < 2 || r.rank === 9 || r.rank === 10 ? MIX.fast : r.rank === 14 ? MIX.dirt : r.rank < 5 || r.rank > 9 ? MIX.main : MIX.lane, this.rand()), K = KIND[kind], small = K.n >= .9; if (d < near) return; if (cam && d < (small ? 125 : 160)) { const f = cam.f, dx = px - cam.x, dz = pz - cam.z, l = Math.hypot(dx, dz) || 1; if ((dx * f.x + dz * f.z) / l > .45) return; }
    let dir = r.oneway ? 1 : this.rand() < .5 ? 1 : -1; const wrong = r.oneway && r.rank < 9 && r.width > 6 && small && this.rand() < .16 * this.wrongs; if (wrong) dir = -1;
    return this.add(kind, r, i, dir, wrong);
  }
  add(kind, r, i, dir, wrong = false) {
    const M = this.models[kind], K = KIND[kind], T = TINT[kind]; if (dir > 0) i = Math.min(i, r.n - 2); else i = Math.max(i, 1); const big = M.wid > 2, n = lanes(r), lane = big ? 0 : this.rand() * n | 0;
    const a = { kind, K, len: M.len, wid: M.wid, mass: M.mass, r, i, dir, u: 0, lane, wrong, off: 0, shift: 0, shiftT: 0, v: CRUISE[r.rank] * K.v * .7, vmax: .86 + this.rand() * .3, x: 0, z: 0, y: 0, yaw: 0, pitch: 0, roll: 0, vx: 0, vz: 0, brake: 0, tint: T[this.rand() * T.length | 0], dust: this.rand() * .6 + (kind === 'truck' || kind === 'tractor' ? .2 : 0), still: 0, honk: 2 + this.rand() * 14, knock: 0, spin: 0, seed: this.rand(), jump: wrong || small2(kind) && this.rand() < .45, back: this.rand() * 3 | 0, turn: 0 };
    a.off = this._off(a); const p = this._point(a); for (const b of this.list) if (Math.hypot(b.x - p.x, b.z - p.z) < (b.len + a.len) / 2 + 3) return; if (r.rank >= 5 && this.w.city.collide(p.x, p.z, a.wid / 2, 0) || inWay(this.w.ramps, p.x, p.z, 8, 5, .4)) return;
    a.x = p.x; a.z = p.z; a.yaw = Math.atan2(-p.dx, -p.dz); a.y = this.w.city.roadY(r, clamp(dir > 0 ? i : i - 1, 0, r.n - 2), dir > 0 ? 0 : 1, a.x, a.z); a.hit = (ix, iz, w, pow) => { if (pow < 1.2) return; a.knock = Math.min(2.6, .5 + pow * .16); a.kx = (a.kx || 0) + ix + a.vx * .6; a.kz = (a.kz || 0) + iz + a.vz * .6; a.spin = clamp(a.spin + w, -4, 4); a.v = 0; a.angry = 3; }; this._step(a, a.len * .5 + 2); this.list.push(a); return a;
  }
  _off(a) { const r = a.r; if (a.wrong) return r.width / 2 - 1; let o = laneOffset(r, a.lane); if (a.wid < 1 && r.width > 5) o -= Math.min(.7, r.width * .06); return o; }
  _point(a) { const p = a.r.pts, j = a.i + a.dir, x0 = p[a.i * 2], z0 = p[a.i * 2 + 1], dx = p[j * 2] - x0, dz = p[j * 2 + 1] - z0, L = Math.hypot(dx, dz) || 1, o = clamp(a.off + a.shift, -a.r.width / 2 + a.wid / 2 - .3, a.r.width / 2 - a.wid / 2 + .3); return { x: x0 + dx * a.u - dz / L * o, z: z0 + dz * a.u + dx / L * o, dx: dx / L, dz: dz / L, L }; }
  /** Move the carrot m metres on along the road graph. */
  _step(a, m) {
    for (let n = 0; n < 12 && m > 0; n++) {
      const p = a.r.pts, j = a.i + a.dir, L = Math.hypot(p[j * 2] - p[a.i * 2], p[j * 2 + 1] - p[a.i * 2 + 1]) || .01, rest = L * (1 - a.u); if (m < rest) { a.u += m / L; return true; } m -= rest;
      const ex = this.w.exits(a.r, j, a.dir, a.wrong && a.r.oneway); let best = null, bs = -1e9; const dx = (p[j * 2] - p[a.i * 2]) / L, dz = (p[j * 2 + 1] - p[a.i * 2 + 1]) / L;
      for (const e of ex) { if (e.r.closed || e.r.rank === 8 && a.r.rank !== 8) continue; const q = e.r.pts, k = e.i + e.dir, ex2 = q[k * 2] - q[e.i * 2], ez2 = q[k * 2 + 1] - q[e.i * 2 + 1], l = Math.hypot(ex2, ez2) || 1, c = (dx * ex2 + dz * ez2) / l; if (c < -.5) continue; const s = c * 1.4 - Math.max(0, e.r.rank % 9 - a.r.rank % 9) * .12 + (e.r === a.r ? .25 : 0) + this.rand() * .9 - (e.r.length < 25 && e.r.rank > 4 ? .8 : 0); if (s > bs) { bs = s; best = e; a.turn = Math.abs(dx * ez2 - dz * ex2) / l > .5 ? Math.sign(dx * ez2 - dz * ex2) : 0; } }
      if (!best) { a.end = true; return false; } if (best.r !== a.r) { a.r = best.r; if (a.wrong && !a.r.oneway) a.wrong = false; a.lane = Math.min(a.lane, lanes(a.r) - 1); a.want = this._off(a); } a.i = best.i; a.dir = best.dir; a.u = 0;
    }
    return true;
  }
  /** car: the player's Vehicle. blocks: cows. cam: {x,z,f} hides spawning. */
  update(dt, car, blocks, cam, instant) {
    this.t += dt; const W = this.w.city, L = this.list, R = this.range; this.ct -= dt; if (this.ct <= 0 || !this.cands.length) { this.ct = 1.6; if (car.fwd) { const f = car.fwd(); this.f = car.vF < -3 ? { x: -f.x, z: -f.z } : f; } this._candidates(car.x, car.z); }
    const want = Math.round(this.max * this.busy * (.07 + .93 * this.density)); if (instant) for (let i = 0; i < 400 && L.length < want; i++) this.spawn(car.x, car.z, 24); else for (let i = 0; i < 6 && L.length < want; i++) this.spawn(car.x, car.z, 80, cam);
    const ramps = this.w.ramps.filter(b => Math.hypot(b.x - car.x, b.z - car.z) < R + 150), solid = ramps.map(b => ({ x: b.x - b.ux * b.len / 2, z: b.z - b.uz * b.len / 2, y: b.y, len: b.len + b.back, wid: b.w }));
    const me = { x: car.x, z: car.z, y: car.y, vx: car.vx, vz: car.vz, len: 4.1, wid: 1.9, me: true };
    for (let q = L.length - 1; q >= 0; q--) {
      const a = L[q], d = Math.hypot(a.x - car.x, a.z - car.z); a.d = d; let gone = d > R + 40 || a.end || Math.max(Math.abs(a.x), Math.abs(a.z)) > W.half - 30; if (a.still > 25 && d > 60) gone = true; if (cam && d > 105 && (a.x - cam.x) * cam.f.x + (a.z - cam.z) * cam.f.z < -90) gone = true; if (gone && a.end && d < 120 && cam) { a.end = false; a.dir *= -1; a.i = clamp(a.i, a.dir > 0 ? 0 : 1, a.dir > 0 ? a.r.n - 2 : a.r.n - 1); if (a.r.oneway) a.wrong = !a.wrong; gone = false; a.u = 0; a.off = this._off(a); } if (gone) { L[q] = L.at(-1); L.pop(); continue; }
      const f0 = -Math.sin(a.yaw), f1 = -Math.cos(a.yaw);
      if (a.knock > 0) { // shoved: slide, spin, then remember where it was going
        a.knock -= dt; a.x += a.kx * dt; a.z += a.kz * dt; a.yaw += a.spin * dt; const k = Math.exp(-dt * 2.2); a.kx *= k; a.kz *= k; a.spin *= k; a.vx = a.kx; a.vz = a.kz; const h = W.collide(a.x, a.z, a.wid / 2, a.y + .5); if (h) { a.x = h.x; a.z = h.z; } a.brake = 1; a.roll += (clamp(a.spin * .06, -.2, .2) - a.roll) * dt * 6; this._height(a, dt, W); if (a.knock <= 0) { a.kx = a.kz = a.spin = 0; } continue;
      }
      // who is in the way?
      let gap = 1e9, lead = null, lv = 0; const see = 8 + a.v * 2.4, look = b => { const dx = b.x - a.x, dz = b.z - a.z; if (dx > see || dx < -see || dz > see || dz < -see) return; const fw = dx * f0 + dz * f1; if (fw < 0) return; if (Math.abs((b.y ?? a.y) - a.y) > 2.6) return; const sd = Math.abs(dx * -f1 + dz * f0); if (sd > (a.wid + b.wid) / 2 + .22 + (b.me ? .2 : 0)) return; const g = fw - (a.len + b.len) / 2; if (g < gap) { gap = g; lead = b; lv = (b.vx || 0) * f0 + (b.vz || 0) * f1; } };
      for (const b of L) if (b !== a) look(b); look(me); for (const b of blocks) look(b); for (const b of solid) look(b);
      // a ramp ahead: merge out of its lane in good time, to whichever side the rest of the road is on
      for (const b of ramps) {
        const [m, s] = along(b, a.x, a.z); if (m < -b.len - 135 || m > b.back + 135 || Math.abs(s) > 16 || Math.abs(a.y - b.y) > 1.5) continue; const c = f0 * b.ux + f1 * b.uz, to = c > 0 ? -b.len - m : m - b.back; let side = s > 0 ? 1 : -1;
        if (c * a.dir > .85 && to > -b.len - b.back - a.len) { const P = a.r.pts, i = a.i * 2, j = i + a.dir * 2, g = Math.sign(c), mid = along(b, P[i] + (P[j] - P[i]) * a.u, P[i + 1] + (P[j + 1] - P[i + 1]) * a.u)[1]; side = mid > 0 ? 1 : -1; const over = (b.w + a.wid) / 2 + .45 - s * side; if (over > -.3) { a.shift2 = clamp(a.shift + Math.max(0, over) * side * g, -a.r.width, a.r.width); a.shiftT = .5; } }
        if (m > -b.len - a.len / 2 && m < b.back + a.len / 2) { const deep = (b.w + a.wid) / 2 + .35 - s * side; if (deep > 0) { const k = Math.min(deep, dt * 5) * side; a.x -= b.uz * k; a.z += b.ux * k; } } // nobody drives through it, whichever way they came
      }
      if (this.stops && !a.jump) for (const q of this.stops) { const dx = q[0] - a.x, dz = q[1] - a.z, l = Math.hypot(dx, dz); if (l > see + 14 || l < 9) continue; const c = (dx * f0 + dz * f1) / l; if (c < .86) continue; const ew = Math.abs(f0) > Math.abs(f1), red = ((this.t + q[0] * .1) % 26 < 13) === ew; if (!red) continue; const g = l * c - 13 - a.len / 2; if (g > -3 && g < gap) { gap = Math.max(.3, g); lead = STOP; lv = 0; } }
      let vt = CRUISE[a.r.rank] * a.K.v * a.vmax; if (a.wrong) vt *= .62; const pt = this._point(a), hx = pt.x - a.x, hz = pt.z - a.z, want = Math.atan2(-hx, -hz), err = Math.atan2(Math.sin(want - a.yaw), Math.cos(want - a.yaw)); vt *= clamp(1.25 - Math.abs(err) * 1.5, .25, 1); if (a.rush > 0) { a.rush -= dt; vt *= 1.25; }
      let acc = a.K.a * (1 - (a.v / Math.max(vt, .5)) ** 3); if (lead) { const s0 = lead.me && !a.angry ? 2.2 : 1.6, dv = a.v - lv, need = s0 + Math.max(0, a.v * (1.1 - a.K.n * .35) + a.v * dv / (2 * Math.sqrt(a.K.a * 3.2))); acc -= a.K.a * (need / Math.max(gap, .4)) ** 2; if (gap < .5 && dv > 0) acc = -9; }
      acc = clamp(acc, -8.5, a.K.a); a.brake += ((acc < -.9 || a.v < .3 ? 1 : 0) - a.brake) * Math.min(1, dt * 9); a.v = Math.max(0, a.v + acc * dt);
      // go round: try the other side of whatever is slower
      a.shiftT -= dt; if (lead && !lead.stop && gap < 6 + a.v * 1.4 && lv < vt * .7 && a.shiftT < 0) { const sd = (lead.x - a.x) * -f1 + (lead.z - a.z) * f0, need = (a.wid + lead.wid) / 2 + .55, half = a.r.width / 2 - a.wid / 2 + (a.K.n > .8 ? .8 : .2); let best = 0, bc = 1e9; for (const s of [1, -1]) { const o = a.off + a.shift + sd + s * need; if (Math.abs(o) > half) continue; if (!this._free(a, sd + s * need, f0, f1, me)) continue; const c = Math.abs(o - a.off) + (s < 0 ? .7 : 0) + (o > 0 && !a.r.oneway ? 1.2 : 0); if (c < bc) { bc = c; best = o - a.off; } } if (bc < 1e8 && this.rand() < a.K.n + .25) { a.shift2 = best; a.shiftT = 2 + this.rand() * 2; } else a.shiftT = .5; } else if (a.shiftT < -1.2 && a.shift2) a.shift2 = 0;
      if (a.want !== undefined) { a.off += (a.want - a.off) * Math.min(1, dt * 1.2); } a.shift += clamp((a.shift2 || 0) - a.shift, -dt * 2.2, dt * 2.2) * (a.v > .4 || gap < 4 ? 1 : 0);
      a.still = a.v < .3 ? a.still + dt : 0; if (a.still > 5 && lead && !lead.me && !lead.stop && d > 25) a.v = 1.2; // someone always finds a gap
      // chase the carrot
      const reach = a.len * .5 + 2 + a.v * .45, dist = Math.hypot(hx, hz); if (dist < reach) this._step(a, reach - dist); const rate = clamp((a.v + .6) / (a.len * .62), 0, 2.6); a.yaw += clamp(err * 3.2, -rate, rate) * dt * Math.min(1, a.v * 1.5);
      const n0 = -Math.sin(a.yaw), n1 = -Math.cos(a.yaw); a.vx = n0 * a.v; a.vz = n1 * a.v; a.x += a.vx * dt; a.z += a.vz * dt; const lean = clamp(err * a.v * (a.wid < 1 ? -.05 : .012), -.4, .4); a.roll += (lean - a.roll) * dt * 5; this._height(a, dt, W);
      // horn: the national indicator
      a.honk -= dt; if (a.angry > 0) a.angry -= dt; if (d < 70) { if (lead && lead.me && a.v < 2.5 && a.honk < 9) { a.honk = 9 + this.rand() * 5; this.on('honk', a, 1); } else if (a.honk < 0) { a.honk = (lead ? 5 : 14) + this.rand() * 16; this.on('honk', a, 0); } if (a.angry > 2.5) { a.angry = 2.4; this.on('honk', a, 1); } if (a.wrong && d < 45 && !a.flashed) { a.flashed = 1; this.on('wrong', a); } }
    }
  }
  _free(a, side, f0, f1, me) { const chk = b => { const dx = b.x - a.x, dz = b.z - a.z, fw = dx * f0 + dz * f1, sd = dx * -f1 + dz * f0; return fw > -a.len - 1 && fw < 9 + a.v && Math.abs(sd - side) < (a.wid + b.wid) / 2 + .2; }; for (const b of this.list) if (b !== a && Math.abs(b.x - a.x) < 30 && Math.abs(b.z - a.z) < 30 && chk(b)) return false; return !chk(me); }
  _height(a, dt, W) { const s = W.surface(a.x, a.z, a.y - .5), g = s.y; if (Math.abs(g - a.y) < 2.2) { const y0 = a.y; a.y += (g - a.y) * Math.min(1, dt * 14); const sp = Math.max(a.v, 1.5) * dt + 1e-5, p = clamp((a.y - y0) / sp, -.35, .35); a.pitch += (p - a.pitch) * Math.min(1, dt * 5); } else a.y += (g - a.y) * Math.min(1, dt * 3); }
  /** The player leaned on the horn: people ahead shuffle over, a few reply. */
  horn(car) { const f = car.fwd(); for (const a of this.list) { const dx = a.x - car.x, dz = a.z - car.z, fw = dx * f.x + dz * f.z, sd = Math.abs(dx * f.rx + dz * f.rz); if (fw > 0 && fw < 34 && sd < 3.4) { a.rush = 2.5; if (!a.shift2 && !a.wrong) { a.shift2 = clamp(-1.7, -a.r.width / 2 + a.wid / 2 - a.off, 0); a.shiftT = 2.5; } if (this.rand() < .3) this.on('honk', a, 0); } } }
  bodies(x, z, out) { for (const a of this.list) if (Math.abs(a.x - x) < 12 && Math.abs(a.z - z) < 12) out.push(a); }
  draw(night, glow, cam, shade) {
    const H = this.h, F = this.hf || H; for (const k in H) { H[k].begin(); F[k].begin(); } for (const b of this.backs) b.begin(); const blink = this.t * 1.6 % 1 < .5 ? 1 : 0;
    for (const a of this.list) {
      const h = (Math.abs(a.x - cam.x) + Math.abs(a.z - cam.z) < this.near * 1.3 ? H : F)[a.kind], c = a.tint, lamps = night > .25 || a.wrong ? 1 : 0; h.put(a.x, a.y, a.z, a.yaw, c, a.pitch, -a.roll, 1, 1, 1, [a.brake, lamps, blink && (a.turn || a.wrong) ? 1 : 0, a.dust]);
      if (shade && Math.abs(a.x - cam.x) + Math.abs(a.z - cam.z) < 130) shade.put(a.x, a.y, a.z, a.yaw, a.pitch, 0, a.wid * 1.25, a.len * 1.1, .8);
      if (a.kind === 'truck') { const s = Math.sin(a.yaw), k = Math.cos(a.yaw), z = 4.205; this.backs[a.back].put(a.x + s * z, a.y + 1.92 - a.pitch * z, a.z + k * z, a.yaw, null, a.pitch, -a.roll); }
      if (glow && lamps) { const f0 = -Math.sin(a.yaw), f1 = -Math.cos(a.yaw), r0 = -f1, r1 = f0, dx = cam.x - a.x, dz = cam.z - a.z, l = Math.hypot(dx, dz) || 1, face = (dx * f0 + dz * f1) / l, two = a.wid > 1.4 ? a.wid * .34 : 0, hy = a.len > 7 ? 1 : .8, n = Math.max(night, a.wrong ? .5 : 0); if (face > .05) for (const s of two ? [1, -1] : [0]) glow.put(a.x + f0 * a.len * .5 + r0 * s * two, a.y + hy, a.z + f1 * a.len * .5 + r1 * s * two, 1, .9, .7, 1.5 * face ** 1.5 * n); else for (const s of two ? [1, -1] : [0]) glow.put(a.x - f0 * a.len * .5 + r0 * s * two * 1.2, a.y + hy, a.z - f1 * a.len * .5 + r1 * s * two * 1.2, 1, .10, .05, (.35 + a.brake * .8) * n); if (l < 150) glow.pool(a.x + f0 * (a.len * .5 + 5), a.y, a.z + f1 * (a.len * .5 + 5), a.yaw, a.pitch, (two ? 1 : .6) * night); }
    }
    for (const k in H) { H[k].end(); F[k].end(); } for (const b of this.backs) b.end();
  }
}

/** Painted tailboards. */
function truckBack(scene, i) {
  const cv = document.createElement('canvas'); cv.width = 1024; cv.height = 600; const g = cv.getContext('2d'), [bg, a, b, c] = [['#d99a1b', 'HORN OK PLEASE', 'जगह मिलने पर साइड दी जाएगी', 'USE DIPPER AT NIGHT'], ['#1f5fa0', 'BLOW HORN', 'फिर मिलेंगे', 'KEEP DISTANCE'], ['#1d7a4a', 'HORN OK PLEASE', 'ओके, बाय बाय', 'धीरे चलोगे तो बार बार मिलोगे']][i];
  g.fillStyle = bg; g.fillRect(0, 0, 1024, 600); g.strokeStyle = '#f7e7c0'; g.lineWidth = 12; g.strokeRect(22, 22, 980, 556); g.strokeStyle = '#b3231d'; g.lineWidth = 8; g.strokeRect(42, 42, 940, 516);
  for (const x of [130, 894]) for (const y of [300]) { for (let k = 0; k < 10; k++) { g.save(); g.translate(x, y); g.rotate(k * .628); g.fillStyle = k % 2 ? '#f1c622' : '#c2271f'; g.beginPath(); g.ellipse(0, -46, 17, 40, 0, 0, 7); g.fill(); g.restore(); } g.fillStyle = '#ffffff'; g.beginPath(); g.arc(x, y, 20, 0, 7); g.fill(); }
  const T = (t, y, px, col, w = 620) => { g.textAlign = 'center'; g.font = `800 ${px}px Overpass, Mukta, sans-serif`; const m = g.measureText(t).width; if (m > w) g.font = `800 ${px * w / m}px Overpass, Mukta, sans-serif`; g.lineWidth = 12; g.strokeStyle = '#2a1408'; g.strokeText(t, 512, y); g.fillStyle = col; g.fillText(t, 512, y); }; T(a, 180, 110, '#ffffff', 880); T(b, 330, 76, '#ffe06a', 560); T(c, 490, 70, '#ffffff', 820);
  const map = new THREE.CanvasTexture(cv); map.colorSpace = THREE.SRGBColorSpace; map.anisotropy = 4; const geo = new THREE.PlaneGeometry(2.24, 1.3); return new Herd(scene, geo, new THREE.MeshStandardMaterial({ map, roughness: .7 }), 18, false);
}
