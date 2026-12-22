// A camera on a long soft arm: it trails the bird, leans a little with it, and never goes inside a wall.
import * as THREE from '../vendor/three.js';
const clamp = (v, a, b) => v < a ? a : v > b ? b : v, V3 = THREE.Vector3;
const still = typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion:reduce)').matches;
export const VIEWS = ['chase', 'close', 'eye'];

export class Rig {
  constructor(cam, solids, city) { this.cam = cam; this.solids = solids; this.city = city; this.view = 'chase'; this.jump = true; this.dir = new V3(0, 0, -1); this.pos = new V3(); this.look = new V3(); this.reach = 1; this.roll = 0; this.fov = 62; this.orbit = null; this.shake = 0; this.t = 0; }
  cycle() { this.view = VIEWS[(VIEWS.indexOf(this.view) + 1) % VIEWS.length]; return this.view; }
  /** Glide from wherever the camera is now to where it should be, instead of cutting. */
  ease(t = 1.4) { this.from = { p: this.cam.position.clone(), q: this.cam.quaternion.clone(), t: 0, T: t }; }
  nest(n) { this.home = n; }
  update(dt, f, bird, input) {
    if (f.perched !== 'nest') { if (this.home) { this.home = null; this.ease(.9); this.jump = true; } } else if (this.home && !this.atNest) { this.ease(1.1); } this.atNest = f.perched === 'nest' && !!this.home;
    if (this.atNest && !this.orbit) { const n = this.home, a = this._na = (this._na ?? f.heading + 1.75) + dt * .04, c = this.cam, d = 4.6; this.want ||= new V3(); this.want.set(n.x + Math.sin(a) * d, n.y + 1.7, n.z - Math.cos(a) * d); c.position.copy(this.want); c.up.set(0, 1, 0); c.lookAt(n.x, n.y + .35, n.z); this._lens(48, 1); bird.visible = true; } else { this._na = undefined; this._follow(dt, f, bird, input); }
    const o = this.from; if (o) { o.t += dt / o.T; if (o.t >= 1) this.from = null; else { const k = o.t * o.t * (3 - 2 * o.t); this.cam.position.lerpVectors(o.p, this.cam.position, k); this.cam.quaternion.slerpQuaternions(o.q, this.cam.quaternion, k); } }
  }
  _follow(dt, f, bird, input) {
    const c = this.cam, k = r => this.jump ? 1 : 1 - Math.exp(-dt * r), p = bird.position, eye = this.view === 'eye'; this.t += dt; bird.visible = true; const portrait = c.aspect < .8;
    if (this.orbit) { // looking around while paused, and test shots
      const o = this.orbit, ce = Math.cos(o.pitch), q = this.want ||= new V3(); q.set(p.x + Math.sin(o.yaw) * ce * o.dist, p.y + Math.sin(o.pitch) * o.dist, p.z + Math.cos(o.yaw) * ce * o.dist); this._clear(p, q, dt, true); c.position.copy(q); c.up.set(0, 1, 0); c.lookAt(p.x, p.y + (o.lift || 0), p.z); this._lens(o.fov || 50, 1); this.jump = true; return;
    }
    const s = Math.hypot(f.v.x, f.v.y, f.v.z), d = this._d ||= new V3(); if (f.perched || s < 2) d.set(Math.sin(f.heading), -.12, -Math.cos(f.heading)); else d.set(f.v.x / s, clamp(f.v.y / s, -.86, .7), f.v.z / s).normalize();
    this.dir.lerp(d, k(f.perched ? 1.6 : 4.2)); if (this.dir.lengthSq() < .02) this.dir.copy(d); this.dir.normalize();
    const fast = clamp((s - 14) / 26, 0, 1), D = this.dir, flat = Math.hypot(D.x, D.z) || .01, rx = -D.z / flat, rz = D.x / flat;
    const dist = (eye ? 0 : this.view === 'close' ? 3.3 : 5.7 - fast * .3) * (portrait ? 1.25 : 1), up = eye ? .34 : this.view === 'close' ? .75 : 1.75, q = this.want ||= new V3();
    if (eye) { q.set(p.x + D.x * .3, p.y + .32, p.z + D.z * .3); } else { const lift = up + (this.view === 'close' ? .3 : 1.3) * clamp(-D.y * 1.5, 0, 1), sy = D.y / 1, hx = -D.x * sy, hz = -D.z * sy; q.set(p.x - D.x * dist + hx * lift, p.y - D.y * dist + flat * flat * lift + (1 - flat * flat) * .2, p.z - D.z * dist + hz * lift); this._clear(p, q, dt); } // lifted square to the flight path, so a dive shows the bird's back
    c.position.copy(q); if (f.stun > 0 || fast > .55) { const a = (still ? 0 : 1) * (Math.max(0, f.stun) * .10 + Math.max(0, fast - .55) * .035); c.position.x += Math.sin(this.t * 61) * a; c.position.y += Math.sin(this.t * 73 + 1) * a; }
    const turn = clamp(f.bank * .9, -1, 1), a = this.lead = (this.lead || 0) + (turn - (this.lead || 0)) * k(2.6), L = this._l ||= new V3(); L.set(p.x + D.x * 16 + rx * a * 4.2, p.y + D.y * 16 + (eye ? 0 : portrait ? .2 : 1.0), p.z + D.z * 16 + rz * a * 4.2); this.look.copy(L);
    this.roll += ((still ? 0 : f.bank * (eye ? .7 : .3)) - this.roll) * k(4); const u = c.up; u.set(rx * Math.sin(this.roll), Math.cos(this.roll), rz * Math.sin(this.roll)); c.lookAt(L); bird.visible = !eye;
    this._lens((eye ? 74 : 60) + (still ? 0 : fast * 17) + (portrait ? 12 : 0), k(3)); this.jump = false;
  }
  _lens(v, k) { const c = this.cam; this.fov += (v - this.fov) * k; if (Math.abs(c.fov - this.fov) > .02) { c.fov = this.fov; c.updateProjectionMatrix(); } }
  _clear(p, q, dt, now) { // walk from the bird to the camera and stop short of anything solid
    const n = 9, S = this.solids; let ok = 1; const dx = q.x - p.x, dy = q.y - p.y, dz = q.z - p.z; for (let i = 1; i <= n; i++) { const t = i / n; if (S.blocked(p.x + dx * t, p.y + dy * t, p.z + dz * t, .5)) { ok = (i - 1) / n; break; } }
    this.reach = now ? ok : ok < this.reach ? this.reach + (ok - this.reach) * (1 - Math.exp(-dt * 22)) : this.reach + (ok - this.reach) * (1 - Math.exp(-dt * 2.4)); const r = Math.max(.12, Math.min(this.reach, ok + .06)); q.set(p.x + dx * r, p.y + dy * r + (1 - r) * .5, p.z + dz * r);
  }
}
