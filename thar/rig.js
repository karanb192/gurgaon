// The drawn 4x4 and the cameras that follow it.
import * as THREE from '../vendor/three.js';
import * as M from './models.js';
import { hero, heroWheel, PAINTS } from './hero.js';
import { SPEC } from './vehicle.js';
const clamp = (v, a, b) => v < a ? a : v > b ? b : v, wrap = a => Math.atan2(Math.sin(a), Math.cos(a));

export class Rig {
  constructor(scene, uniforms, low) {
    this.state = { value: new THREE.Vector4(0, 0, 0, .15) }; this.paint = { value: new THREE.Color(PAINTS[0][1]) }; const mat = this.mat = M.paintMaterial(uniforms, { instanced: false, gloss: .22, uniforms: { state: this.state, paint: this.paint } }), clean = { value: new THREE.Vector4(0, 0, 0, 0) };
    const g = this.g = new THREE.Group(), b = this.body = new THREE.Group(); g.rotation.order = b.rotation.order = 'YXZ'; scene.add(g); g.add(b); const add = (S, to = b, m = mat, sh = true) => { const q = new THREE.Mesh(S.geometry(), m); q.castShadow = sh; q.receiveShadow = true; to.add(q); return q; };
    const h = hero(), pane = (S, color, opacity) => { const m = add(S, b, new THREE.MeshStandardMaterial({ color, transparent: true, opacity, roughness: .05, metalness: .35, side: THREE.DoubleSide, depthWrite: false }), false); m.receiveShadow = false; m.renderOrder = 4; return m; }; add(h.body); pane(h.glass, '#9fb0b2', .07); this.tint = pane(h.tint, '#0c1113', .52);
    this.wheels = [0, 1, 2, 3].map(i => { const p = new THREE.Group(), q = new THREE.Group(); p.rotation.order = 'YXZ'; g.add(p); p.add(q); add(heroWheel(SPEC.radius), q); q.rotation.y = 0; if (i % 2 === 0) q.userData.flip = Math.PI; return { p, q, a: 0 }; });
    const who = (c, skin) => new M.Shape().merge(M.person(c)); const pm = c => M.paintMaterial(uniforms, { instanced: false, uniforms: { state: clean, paint: { value: new THREE.Color(c) } } }); this.driver = add(who({ sit: true, top: '#e8e4da', topFx: 0, shades: true, arms: 'wheel' }), b, pm('#fff')); this.driver.position.set(.36, .72, .40);
    this.seatPaint = { value: new THREE.Color('#fff') }; const sm = M.paintMaterial(uniforms, { instanced: false, uniforms: { state: clean, paint: this.seatPaint } }); this.riders = { sari: add(who({ sit: true, sari: true, legs: '#b3305a', arms: 'fold' }), b, sm), fold: add(who({ sit: true, arms: 'fold' }), b, sm), turban: add(who({ sit: true, turban: '#d2691e', legs: '#e2dccb' }), b, sm), kid: add(who({ sit: true, arms: 'wave' }), b, sm) }; for (const k in this.riders) { const r = this.riders[k]; r.position.set(-.36, .72, .40); r.visible = false; if (k === 'kid') { r.scale.setScalar(.78); r.position.y = .80; } }
    this.sw = add(M.steeringWheel(), b); this.sw.position.set(.36, 1.12, -.06); this.sw.rotation.order = 'XYZ'; this.sw.rotation.x = -.42; this._plate(b, .582, -1.915, Math.PI, .48, .110, 0); this._plate(b, .600, 2.036, 0, .48, .110, 0); this._sticker(b);
    this.shadow = null; this.lamp = new THREE.SpotLight('#ffe9c4', 0, 95, .62, .75, 1.15); this.lamp.position.set(0, 1.0, -1.7); this.lamp.target.position.set(0, -.6, -16); g.add(this.lamp, this.lamp.target); this.low = low; this.dust = .12; this.blink = 0; this.lampsOn = 0;
  }
  _tex(w, h, f) { const c = document.createElement('canvas'); c.width = w; c.height = h; f(c.getContext('2d')); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t; }
  _plate(b, y, z, ry, w, h, x) { this.pt ||= this._tex(512, 116, g => { g.fillStyle = '#f4f3ec'; g.fillRect(0, 0, 512, 116); g.strokeStyle = '#161616'; g.lineWidth = 6; g.strokeRect(5, 5, 502, 106); g.fillStyle = '#161616'; g.font = '800 78px Overpass, sans-serif'; g.textAlign = 'center'; g.fillText('HR 26 THAR', 256, 87); }); const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshStandardMaterial({ map: this.pt, roughness: .6 })); m.position.set(x, y, z + (ry ? -.02 : .005)); m.rotation.y = ry; b.add(m); }
  _sticker(b) { const t = this._tex(512, 96, g => { g.fillStyle = '#ffffff'; g.font = '600 74px Mukta, sans-serif'; g.textAlign = 'center'; g.fillText('माँ का आशीर्वाद', 256, 70); }); const m = new THREE.Mesh(new THREE.PlaneGeometry(.62, .115), new THREE.MeshStandardMaterial({ map: t, transparent: true, roughness: .8, depthWrite: false })); m.renderOrder = 5; m.position.set(0, 1.635, 1.802); m.rotation.x = -.13; b.add(m); }
  color(c) { this.paint.value.set(c); this.dust = 0; }
  seat(who) { for (const k in this.riders) this.riders[k].visible = false; if (who) { this.riders[who.look].visible = true; this.seatPaint.value.set(who.tint); } }
  update(car, dt, night) {
    const g = this.g, b = this.body; g.position.set(car.x, car.y, car.z); g.rotation.set(car.pitch, car.yaw, -car.roll); const r = SPEC.radius;
    car.wheels.forEach((w, i) => { const W = this.wheels[i], hb = car.y + w.lf * car.pitch - w.lx * car.roll, drop = clamp(w.y - hb, -.17, .20); W.p.position.set(w.lx - Math.sign(w.lx) * .012, r + drop - .015, -w.lf); W.a -= w.spin * dt; if (!Number.isFinite(W.a)) W.a = 0; W.p.rotation.y = w.front ? car.steer : 0; W.q.rotation.set(0, W.q.userData.flip || 0, 0); W.q.children[0].rotation.x = W.q.userData.flip ? -W.a : W.a; });
    this.sw.rotation.z = car.steer * 5.5; b.position.y = 0; const on = night > .28 ? 1 : 0; this.lampsOn += (on - this.lampsOn) * Math.min(1, dt * 8); this.lamp.intensity = this.lampsOn * 340; // never hidden: changing the light count would rebuild every shader at dusk
    if (car.soft && car.speed > 3) this.dust = Math.min(.95, this.dust + dt * car.speed * .0016); else this.dust = Math.min(.95, this.dust + dt * car.speed * .00003); if (car.wet && car.speed > 1) this.dust = Math.max(0, this.dust - dt * .5); this.state.value.set(car.brakeLight ? 1 : 0, this.lampsOn, 0, this.dust);
  }
}

const leafy = (l, x, z) => { for (const s of l) if (s.kind === 'tree' && Math.abs(s.x - x) < 2 && Math.abs(s.z - z) < 2) return true; return false; };

export class Cam {
  constructor(camera, city, calm) { this.calm = calm; this.c = camera; this.city = city; this.mode = 0; this.yaw = 0; this.pos = new THREE.Vector3(); this.look = new THREE.Vector3(); this.ox = this.oy = 0; this.idle = 9; this.shake = 0; this.back = false; this.fresh = true; this.t = 0; this.lift = 0; this.near = 1; }
  drag(dx, dy) { this.ox -= dx * .0055; this.oy = clamp(this.oy + dy * .004, -.45, 1.1); this.idle = 0; }
  kick(p) { this.shake = Math.min(1, this.shake + p); }
  update(car, dt, title) {
    const near = this.mode === 2 && !title ? .06 : this.far0 ??= this.c.near; if (this.c.near !== near) { this.c.near = near; this.c.updateProjectionMatrix(); } // the roof and pillars are close to the driver's eyes
    this.t += dt; this.idle += dt; const c = this.c, v = car.speed; if (this.idle > 1.8 && v > 3) { const k = Math.exp(-dt * 2.4); this.ox = wrap(this.ox) * k; this.oy *= k; } this.shake *= Math.exp(-dt * 5); const f = car.fwd(), rough = ((car.soft ? .5 : .12) * Math.min(1, v / 22) + this.shake * 3) * (this.calm ? 0 : 1), n = q => Math.sin(this.t * 31 * q) * Math.sin(this.t * 17.3 * q + 1), sx = n(1) * rough * .03, sy = n(1.31) * rough * .035;
    if (title) { // slow orbit, the car right of the words
      const a = car.yaw + Math.PI - .5 + Math.sin(this.t * .11) * .55, d = title.phone ? 8.4 : 7.0;  const px = car.x + Math.sin(a) * d, pz = car.z + Math.cos(a) * d; this.ty = (this.ty ?? car.y) + (car.y - (this.ty ?? car.y)) * Math.min(1, dt * 6); const py = Math.max(this.ty + 1.35 + Math.sin(this.t * .17) * .35, this.city.surface(px, pz, car.y + .6).y + .5); c.position.set(px, py, pz); c.up.set(0, 1, 0); c.lookAt(car.x, this.ty + (title.phone ? .1 : 1.1), car.z); this._fov(46, 1); this.fresh = false; this.yaw = car.yaw; return; }
    const vel = car.vF > 4 ? Math.atan2(-car.vx, -car.vz) : car.yaw, want = car.yaw + wrap(vel - car.yaw) * .55; if (this.fresh) this.yaw = want; this.yaw += wrap(want - this.yaw) * (1 - Math.exp(-dt * (3.2 + v * .10))); const turn = (this.back ? Math.PI : 0) + this.ox;
    if (this.mode === 2) { // behind the wheel
      const X = .36, Y = 1.50, Zf = -.21, y = car.y + Y + Zf * car.pitch - X * car.roll; c.position.set(car.x + f.rx * X + f.x * Zf, y + sy * .6, car.z + f.rz * X + f.z * Zf); c.rotation.order = 'YXZ'; const lead = clamp(car.steer * .35, -.2, .2); c.rotation.set(car.pitch * .75 - .055 - this.oy * .6 + sy * .3, car.yaw + turn + lead * Math.min(1, v / 8), -car.roll * .7); this._fov(74 + Math.min(10, v * .25), dt); this.fresh = false; return; }
    const wheel = this.mode === 3, far = this.mode === 1, d0 = wheel ? 3.7 : (far ? 10.5 : 6.9) + Math.min(1.7, v * .045) + (c.aspect < 1 ? 1.9 : 0), h0 = wheel ? .85 : (far ? 4.1 : 2.75) + this.oy * 5, a = this.yaw + turn + (wheel ? 2.5 : 0); let d = d0; const tx = car.x + (wheel ? f.rx * .7 : 0), tz = car.z + (wheel ? f.rz * .7 : 0), bx = Math.sin(a), bz = Math.cos(a);
    this.vy ??= car.y; if (this.fresh || Math.abs(this.vy - car.y) > 5) this.vy = car.y; this.vy += (car.y - this.vy) * (1 - Math.exp(-dt * (car.air ? 5 : 11))); const top = this.vy + h0;
    for (let k = 1; k <= 6; k++) { const q = d0 * k / 6, X = tx + bx * q, Z = tz + bz * q; if (this.city.collide(X, Z, .35, this.vy + 1 + (h0 - 1) * k / 6) || k > 2 && leafy(car.world.near.solids, X, Z)) { d = Math.max(1.6, q - d0 / 6); break; } } this.near += (d / d0 - this.near) * (1 - Math.exp(-dt * (d / d0 < this.near ? 14 : 2))); d = d0 * this.near;
    let px = tx + bx * d, pz = tz + bz * d, py = top + (1 - this.near) * 1.2; const s = this.city.surface(px, pz, Math.min(py, car.y + 1.2)); if (s.y + .45 > py) py = s.y + .45; if (car.on === 'under') { const slab = this.city.surface(px, pz, py + .9); if (slab.kind === 'slab' || slab.y > py - .3 && slab.y > car.y + 2) py = Math.min(py, slab.y - .75); }
    this.lift += (py - this.lift) * (this.fresh ? 1 : 1 - Math.exp(-dt * 16)); c.position.set(px + sx, this.lift + sy, pz); c.up.set(0, 1, 0); this.look.set(car.x + f.x * (wheel ? 1.4 : 1.2 + v * .05), this.vy + (wheel ? .55 : far ? 1.2 : 1.5) + car.pitch * .8, car.z + f.z * (wheel ? 1.4 : 1.2 + v * .05)); if (this.back || Math.abs(this.ox) > .5) this.look.set(car.x, this.vy + 1.2, car.z); c.lookAt(this.look); c.rotation.order = 'XYZ'; c.rotateZ(clamp(car.steer * Math.min(1, v / 16) * .05, -.035, .035)); this._fov((far ? 56 : 58) + Math.min(17, v * .42), dt); this.fresh = false;
  }
  _fov(f, dt) { const c = this.c, base = c.aspect < 1 ? f + 12 : f; c.fov += (base - c.fov) * (this.fresh ? 1 : 1 - Math.exp(-dt * 4)); c.updateProjectionMatrix(); }
}
