// Map camera: drag to slide, right-drag or two fingers to turn, wheel or pinch to come closer. It never drives, never flies.
import * as THREE from '../vendor/three.js';
const clamp = (v, a, b) => Math.min(b, Math.max(a, v)), ease = t => t < .5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2;

export class Rig {
  constructor(cam, city, dom) {
    this.cam = cam; this.city = city; this.dom = dom; this.now = { x: 0, z: 0, d: 4200, yaw: 0, pitch: .8, look: 0 }; this.want = { ...this.now }; this.free = true; this.onTap = () => { }; this.onHover = () => { }; this.onMove = () => { }; this.keys = new Set(); this.pts = new Map(); this.touched = 0; this.move = null; this.idle = null; this.hold = false; this.pouring = false;
    const f = (e, h, o) => dom.addEventListener(e, h, o);
    f('contextmenu', e => e.preventDefault());
    f('pointerdown', e => { dom.setPointerCapture(e.pointerId); this.pts.set(e.pointerId, { x: e.clientX, y: e.clientY, x0: e.clientX, y0: e.clientY, t: performance.now(), b: e.button, moved: false }); this.stop(); if (this.pts.size === 2) { this.pinch = this._pinch(); for (const p of this.pts.values()) p.moved = true; } if (this.hold) { const on = this.pts.size === 1 && e.button === 0 && !e.shiftKey; this.pouring = on; this.onHold(on ? e.clientX : null, e.clientY); } });
    f('pointermove', e => {
      const p = this.pts.get(e.pointerId); if (!p) { if (e.pointerType === 'mouse') this.onHover(e.clientX, e.clientY); return; } const dx = e.clientX - p.x, dy = e.clientY - p.y; p.x = e.clientX; p.y = e.clientY; if (Math.hypot(p.x - p.x0, p.y - p.y0) > 7) p.moved = true; if (this.pouring) { this.onHold(p.x, p.y); return; } if (!p.moved || !this.free) return;
      if (this.pts.size === 2) { const q = this._pinch(), o = this.pinch; this.want.d = clamp(this.want.d * o.r / q.r, 35, 13000); let da = q.a - o.a; da = Math.atan2(Math.sin(da), Math.cos(da)); this.want.yaw += da; this.want.pitch = clamp(this.want.pitch + (q.y - o.y) * .004, .08, 1.5); this.pinch = q; this.now.yaw = this.want.yaw; }
      else if (p.b === 2 || p.b === 1 || e.shiftKey) { this.want.yaw -= dx * .0045; this.want.pitch = clamp(this.want.pitch + dy * .0035, .08, 1.5); this.now.yaw = this.want.yaw; this.now.pitch = this.want.pitch; }
      else { const s = this.now.d * 2 * Math.tan(this.cam.fov * Math.PI / 360) / innerHeight, c = Math.cos(this.now.yaw), n = Math.sin(this.now.yaw), fy = dy * s / Math.max(.35, Math.sin(this.now.pitch)); this._to(this.want.x - dx * s * c - fy * n, this.want.z + dx * s * n - fy * c); this.now.x = this.want.x; this.now.z = this.want.z; }
    });
    const up = e => { const p = this.pts.get(e.pointerId); this.pts.delete(e.pointerId); if (this.pts.size < 2) for (const q of this.pts.values()) { q.x0 = q.x; q.y0 = q.y; } if (this.pouring) { this.pouring = false; this.onHold(null); return; } if (this.hold && p && this.pts.size) return; if (p && !p.moved && e.type === 'pointerup' && p.b === 0) this.onTap(e.clientX, e.clientY); };
    f('pointerup', up); f('pointercancel', up);
    f('wheel', e => { e.preventDefault(); if (!this.free) return; this.stop(); const k = Math.exp(clamp(e.deltaY * (e.deltaMode ? 30 : 1), -240, 240) * .0016), d = clamp(this.want.d * k, 35, 13000), h = this.hit(e.clientX, e.clientY); if (h && d < this.want.d) { const q = 1 - d / this.want.d; this._to(this.want.x + (h.x - this.want.x) * q, this.want.z + (h.z - this.want.z) * q); } this.want.d = d; }, { passive: false });
    addEventListener('keydown', e => { if (e.target.closest?.('input,select,textarea') || e.metaKey || e.ctrlKey) return; this.keys.add(e.code); }); addEventListener('keyup', e => this.keys.delete(e.code)); addEventListener('blur', () => this.keys.clear());
  }
  _pinch() { const [a, b] = [...this.pts.values()]; return { r: Math.max(20, Math.hypot(a.x - b.x, a.y - b.y)), a: Math.atan2(b.y - a.y, b.x - a.x), y: (a.y + b.y) / 2 }; }
  _to(x, z) { const H = this.city.half - 150; this.want.x = clamp(x, -H, H); this.want.z = clamp(z, -H, H); }
  stop() { this.move = null; this.idle = null; this.touched = performance.now(); this.onMove(); }
  /** Glide to a view. */
  go(v, secs = 2.2) { const a = { ...this.now }, b = { ...this.now, look: 0, ...v }; b.yaw = a.yaw + Math.atan2(Math.sin(b.yaw - a.yaw), Math.cos(b.yaw - a.yaw)); const far = Math.hypot(b.x - a.x, b.z - a.z); this.idle = v.spin ? { spin: v.spin } : null; if (!secs) { Object.assign(this.now, b); Object.assign(this.want, b); this.move = null; return; } this.move = { a, b, t: 0, T: secs, lift: Math.max(0, far * .55 - Math.max(a.d, b.d) * .6) }; }
  /** Where a screen point meets the terrain. */
  hit(px, py) {
    const c = this.cam, v = new THREE.Vector3(px / innerWidth * 2 - 1, -(py / innerHeight) * 2 + 1, .5).unproject(c).sub(c.position).normalize(), p = c.position; if (v.y > -.01) return null; let t = 0, y = 0;
    const g = (x, z) => this.city.ground(x, z); t = Math.max(0, (p.y - 100) / -v.y); for (let i = 0; i < 400; i++) { y = p.y + v.y * t - g(p.x + v.x * t, p.z + v.z * t); if (y < .15) break; t += Math.max(.4, y * .6); } const x = p.x + v.x * t, z = p.z + v.z * t; return Math.max(Math.abs(x), Math.abs(z)) > this.city.half + 200 ? null : { x, z };
  }
  update(dt) {
    const n = this.now, w = this.want, k = this.keys;
    if (this.move) { const m = this.move; m.t = Math.min(1, m.t + dt / m.T); const e = ease(m.t); for (const q of ['x', 'z', 'yaw', 'pitch', 'look']) n[q] = m.a[q] + (m.b[q] - m.a[q]) * e; n.d = Math.exp(Math.log(m.a.d) + (Math.log(m.b.d) - Math.log(m.a.d)) * e) + m.lift * Math.sin(Math.PI * e); Object.assign(w, n); if (m.t === 1) { this.move = null; Object.assign(w, m.b); } }
    else {
      const a = (k.has('KeyW') || k.has('ArrowUp') ? 1 : 0) - (k.has('KeyS') || k.has('ArrowDown') ? 1 : 0), b = (k.has('KeyD') || k.has('ArrowRight') ? 1 : 0) - (k.has('KeyA') || k.has('ArrowLeft') ? 1 : 0), r = (k.has('KeyQ') ? 1 : 0) - (k.has('KeyE') ? 1 : 0);
      if ((a || b || r) && this.free) { this.idle = null; this.touched = performance.now(); const s = w.d * .6 * dt, c = Math.cos(w.yaw), q = Math.sin(w.yaw); this._to(w.x + (b * c - a * q) * s, w.z + (-b * q - a * c) * s); w.yaw += r * dt * 1.3; }
      if (this.idle) w.yaw += this.idle.spin * dt;
      const f = 1 - Math.exp(-dt * 9); for (const q in n) n[q] += (w[q] - n[q]) * f;
    }
    this.place();
  }
  place() {
    const n = this.now, c = this.cam, g = this.gy = this.city.ground(n.x, n.z), h = Math.cos(n.pitch) * n.d; let x = n.x + Math.sin(n.yaw) * h, z = n.z + Math.cos(n.yaw) * h, y = g + Math.sin(n.pitch) * n.d + (n.lift || 0);
    let lo = this.city.ground(x, z) + 1.7; if (Math.max(Math.abs(x), Math.abs(z)) < this.city.half) { const b = y < lo + 330 ? this.city.buildingAt(x, z) : -1; if (b >= 0) lo = Math.max(lo, this.city.top(b) + 3); } this.push = (this.push || 0) + (Math.max(0, lo - y) - (this.push || 0)) * .2; if (y < lo - 40) this.push = lo - y;
    c.position.set(x, Math.max(y + this.push, this.city.ground(x, z) + 1.5), z); c.lookAt(n.x, g + (n.look || 0), n.z); const near = clamp(Math.min(n.d, c.position.y - g) * .05, .3, 60); if (Math.abs(near - c.near) > near * .1) { c.near = near; c.updateProjectionMatrix(); } c.updateMatrixWorld();
  }
}
