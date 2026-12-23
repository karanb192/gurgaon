// Draws the street furniture world.js scatters: cows, parked cars, tea stalls, breakers, hoardings. Instanced, near the car only.
import * as THREE from '../vendor/three.js';
import * as M from './models.js';
import { CELL, rnd } from './world.js';
import { profile } from './ramps.js';

const CARS = ['#d8d6cf', '#b9bcbd', '#8f9497', '#2a2d31', '#d8d6cf', '#7d1d20', '#2f4468', '#c9c3b2', '#5a3a2c', '#e6e3da'], COWS = ['#ece6d8', '#e5dccb', '#c9b596', '#8a6f55', '#6a5240', '#d8cbb4'], DOGS = ['#b08a5a', '#8c6a44', '#cbb490', '#3a302a'], CLOTH = ['#c8472e', '#3f7fa6', '#d9a62e', '#4e7f52', '#8f4a86', '#d8d2c2', '#5b6b8c', '#b3305a', '#e2dccb'];
const pick = (a, r) => a[Math.min(a.length - 1, r * a.length | 0)];

/** Growable instanced mesh with paint colour and a state vec4. */
export class Herd {
  constructor(scene, shape, mat, cap, shadow = true) {
    const g = shape.isBufferGeometry ? shape : shape.geometry(); this.mesh = new THREE.InstancedMesh(g, mat, cap); this.cap = cap; this.n = 0; this.mesh.frustumCulled = false; this.mesh.castShadow = shadow; this.mesh.receiveShadow = true;
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage); this.mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(cap * 3).fill(1), 3); this.state = new THREE.InstancedBufferAttribute(new Float32Array(cap * 4), 4); g.setAttribute('state', this.state); this.mesh.count = 0; scene.add(this.mesh);
  }
  begin() { this.n = 0; }
  put(x, y, z, yaw, col, pitch = 0, roll = 0, sx = 1, sy = sx, sz = sx, st) {
    if (this.n >= this.cap) return -1; const k = this.n++; E.set(pitch, yaw, roll, 'YXZ'); Q.setFromEuler(E); X.compose(P.set(x, y, z), Q, S.set(sx, sy, sz)); X.toArray(this.mesh.instanceMatrix.array, k * 16);
    if (col) { C.set(col); this.mesh.instanceColor.setXYZ(k, C.r, C.g, C.b); } if (st) this.state.setXYZW(k, st[0], st[1], st[2], st[3]); return k;
  }
  end() { this.mesh.count = this.n; this.mesh.visible = this.n > 0; this.mesh.instanceMatrix.needsUpdate = this.mesh.instanceColor.needsUpdate = this.state.needsUpdate = true; }
}
const E = new THREE.Euler(), Q = new THREE.Quaternion(), X = new THREE.Matrix4(), P = new THREE.Vector3(), S = new THREE.Vector3(), C = new THREE.Color();

/** How far someone at x,z has to step sideways to be clear of the car, or null. This is what makes a close shave only ever close. */
function aside(car, x, z) { const f = car.fwd(), dx = x - car.x, dz = z - car.z, a = dx * f.x + dz * f.z; if (Math.abs(a) > 2.6) return null; const s = dx * f.rx + dz * f.rz, m = 1.45 - Math.abs(s); return m > 0 ? { x: f.rx * m * (s < 0 ? -1 : 1), z: f.rz * m * (s < 0 ? -1 : 1) } : null; }
export class Dress {
  constructor(scene, world, mat, models, o, far) {
    const pm = M.paintMaterial(o.uniforms, { walk: true });
    this.w = world; this.o = o; this.range = o.range; const H = (s, n, sh) => new Herd(scene, s, mat, n, sh); const k = o.density;
    this.h = { hatch: H(models.hatch.shape, 160 * k), sedan: H(models.sedan.shape, 160 * k), suv: H(models.suv.shape, 120 * k), auto: H(models.auto.shape, 50), hatchF: H(far.hatch.shape, 160 * k), sedanF: H(far.sedan.shape, 160 * k), suvF: H(far.suv.shape, 120 * k), autoF: H(far.auto.shape, 50), scooter: H(M.parkedBike(), 90 * k), cow: H(M.cow(false), 90), cowSit: H(M.cow(true), 60), head: H(M.cowHead(), 150), chai: H(M.stall(true), 40), cart: H(M.stall(false), 40), a: new Herd(scene, M.person({ legs: '#d9d2c0' }), pm, 170), b: new Herd(scene, M.person({}), pm, 170), c: new Herd(scene, M.person({ sari: true }), pm, 130), pole: H(M.pole(), 170), tube: H(new M.Shape().box(0, 0, 0, .34, .09, 2.6, '#fff3da', M.FX.HEAD).box(0, .05, 0, .5, .05, 2.8, '#6d7476'), 150, false), dog: H(M.dog(), 60), bar: H(M.barricade(), 30), brk: H(M.breaker(true), 80, false), brk2: H(M.breaker(false), 80, false), heap: H(M.heap(), 60), hole: H(M.pothole(), 700, false), holeWet: H(M.pothole(true), 160, false), lamp: H(M.lampPost(), 260 * k), frame: H(M.boardFrame(), 30) }; this.moving = new Set(['head', 'dog', 'a', 'b', 'c', 'cow', 'cowSit'].map(k => this.h[k])); this.wires = new THREE.LineSegments(new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(new Float32Array(9000 * 3), 3)), new THREE.LineBasicMaterial({ color: '#17171a', transparent: true, opacity: .8 })); this.wires.frustumCulled = false; scene.add(this.wires); this.walkers = [];
    this.boards = boardMesh(scene, o.boards); this.signs = rampMeshes(scene, world.ramps, mat); this.cows = []; this.parkedNear = []; this.people = []; this.dogs = []; this.at = { x: 1e9, z: 1e9 }; this.todo = []; this.ownLamps = !('detail' in world.city.opts); this.t = 0; this.dirty = true;
  }
  /** Build a few missing cells per frame, nearest first, then refill the instances when the car has moved on. */
  update(x, z, dt, budget = 2.5) {
    this.t += dt; if (Math.hypot(x - this.at.x, z - this.at.z) > 30) { this.at = { x, z }; const W = this.w, h = W.city.half, f = v => Math.max(0, Math.min(W.G - 1, (v + h) / CELL | 0)), R = this.range; this.list = []; for (let j = f(z - R); j <= f(z + R); j++) for (let i = f(x - R); i <= f(x + R); i++) { const cx = (i + .5) * CELL - h, cz = (j + .5) * CELL - h, d = Math.hypot(cx - x, cz - z); if (d < R + 60) this.list.push([d, j * W.G + i]); } this.list.sort((a, b) => a[0] - b[0]); this.todo = this.list.filter(l => !W.cells.has(l[1])); this.dirty = true; }
    const t0 = performance.now(); while (this.todo.length && performance.now() - t0 < budget) { this.w.cell(this.todo.shift()[1]); this.dirty = true; }
    if (this.dirty && (!this.todo.length || this.t - (this.last || 0) > .4)) { this.last = this.t; this.dirty = false; this._fill(); }
  }
  warm(x, z) { this.update(x, z, 0, 1e9); }
  _fill() {
    const h = this.h, H = Object.values(h), city = this.w.city; for (const k of H) if (!this.moving.has(k)) k.begin(); this.boards.begin(); this.cows.length = this.people.length = this.dogs.length = this.walkers.length = this.parkedNear.length = 0; const poles = [];
    for (const [d, id] of this.list) {
      const c = this.w.cells.get(id); if (!c) continue;
      if (d < 330) for (const p of c.parked) { const t = p.type, y = city.surface(p.x, p.z, city.ground(p.x, p.z) + 1).y, fr = Math.hypot(p.x - this.at.x, p.z - this.at.z) > this.o.near + 30 ? 'F' : '', k = t < .72 ? h[(t < .3 ? 'hatch' : t < .5 ? 'sedan' : t < .66 ? 'suv' : 'auto') + fr] : h.scooter; if (this.parkedNear.length < 60 && !fr) this.parkedNear.push(p); p.len = k === h.scooter ? 1.8 : 4; p.y = y; if (k === h.scooter) { const f = [-Math.sin(p.yaw), -Math.cos(p.yaw)]; for (let i = 0; i < 3; i++) k.put(p.x + f[0] * (i * .85 - .85), y, p.z + f[1] * (i * .85 - .85), p.yaw, pick(CARS, rnd(p.id, i)), .14, 0, 1, 1, 1, [0, 0, 0, .3]); } else k.put(p.x, y, p.z, p.yaw, pick(CARS, p.tint), 0, 0, 1, 1, 1, [0, 0, 0, .15 + rnd(p.id, 3) * .6]); }
      for (const b of c.barricades) if (!b.gone) h.bar.put(b.x, city.surface(b.x, b.z, city.ground(b.x, b.z) + 1).y, b.z, b.yaw);
      for (const s of c.stalls) if (!s.gone) h[s.chai ? 'chai' : 'cart'].put(s.x, city.ground(s.x, s.z), s.z, s.yaw);
      for (const b of c.bumps) b.kind === 'heap' ? h.heap.put(b.x, b.y, b.z, b.yaw) : h[b.painted ? 'brk' : 'brk2'].put(b.x, b.y, b.z, b.yaw, null, 0, 0, b.w, 1, 1);
      for (const q of c.potholes) if (d < 240) (q.wet ? h.holeWet : h.hole).put(q.x, q.y, q.z, q.a, null, q.p, q.q, q.r, 1, q.r * .8);
      for (const q of c.tubes) h.tube.put(q.x, q.y, q.z, q.yaw, null, 0, 0, 1, 1, 1, [0, 1.8, 0, 0]);
      if (this.ownLamps) for (const l of c.lamps) h.lamp.put(l.x, l.y, l.z, l.yaw, null, 0, 0, 1.6, l.h, 6, [0, 1, 0, 0]);
      for (const b of c.boards) { h.frame.put(b.x, city.ground(b.x, b.z), b.z, b.yaw); this.boards.put(b, city.ground(b.x, b.z)); }
      if (d < 300) { this.cows.push(...c.cows); this.people.push(...c.people); this.dogs.push(...c.dogs); this.walkers.push(...c.walkers); }
      if (d < 260) for (const p of c.poles) { h.pole.put(p.x, p.y, p.z, p.yaw); poles.push(p); }
    }
    for (const k of H) if (!this.moving.has(k)) k.end(); this.boards.end(); this._wire(poles);
  }
  _wire(poles) {
    const by = new Map(poles.map(p => [p.k, p])), A = this.wires.geometry.attributes.position, max = A.count; let n = 0; for (const p of poles) { const q = by.get(p.k + 1); if (!q || Math.hypot(p.x - q.x, p.z - q.z) > 45) continue; const c = Math.cos(p.yaw), s = -Math.sin(p.yaw); for (const [o, y, sag] of [[-.6, 6.75, .7], [0, 6.75, .9], [.6, 6.75, .6], [-.35, 6.22, 1.3], [.3, 6.22, 1.0]]) for (let i = 0; i < 6; i++) { if (n + 2 > max) break; for (const t of [i / 6, (i + 1) / 6]) A.setXYZ(n++, p.x + (q.x - p.x) * t + c * o, p.y + (q.y - p.y) * t + y - sag * 4 * t * (1 - t), p.z + (q.z - p.z) * t + s * o); } } this.wires.geometry.setDrawRange(0, n); A.needsUpdate = true;
  }
  /** Things that breathe. car = {x,z,y,speed}, horn = seconds since the horn last sounded. */
  live(car, dt, horn, on) {
    const h = this.h, city = this.w.city, t = this.t; for (const k of this.moving) k.begin();
    for (const c of this.cows) {
      c.gy ??= city.surface(c.x, c.z, city.ground(c.x, c.z) + 1).y; const dx = car.x - c.x, dz = car.z - c.z, d = Math.hypot(dx, dz); c.fed ??= 0; c.look ??= 0; let want = Math.sin(t * .23 + c.tint * 40) * .5, nod = Math.sin(t * .9 + c.tint * 20) * .08 + (c.sit ? 0 : .22);
      if (d < 26) { want = Math.atan2(-dx, -dz) - c.yaw; want = Math.atan2(Math.sin(want), Math.cos(want)); want = Math.max(-1.25, Math.min(1.25, want)); nod = -.04; }
      if (horn < .15 && d < 22 && !c.sit && t > (c.next || 0)) { c.next = t + 1; c.asked = (c.asked || 0) + 1; on('cow', c); if (c.asked >= 3) { c.walk = 3.2; c.asked = 0; c.dir = c.yaw; } }
      if (c.walk > 0) { c.walk -= dt; const nx = c.x - Math.sin(c.yaw) * .75 * dt, nz = c.z - Math.cos(c.yaw) * .75 * dt; if (!city.collide(nx, nz, 1, 0)) { c.x = nx; c.z = nz; c.gy = city.surface(nx, nz, c.gy + 1).y; } }
      c.look += (want - c.look) * Math.min(1, dt * 2.4); const col = pick(COWS, c.tint), s = .94 + c.tint * .14, bob = c.walk > 0 ? Math.sin(t * 7) * .025 : 0; (c.sit ? h.cowSit : h.cow).put(c.x, c.gy + bob, c.z, c.yaw, col, 0, bob, s); const f = -.80 * s, hy = (c.sit ? .74 : 1.38) * s; h.head.put(c.x + Math.sin(c.yaw) * f, c.gy + hy + bob, c.z + Math.cos(c.yaw) * f, c.yaw + c.look, col, -nod, 0, s);
    }
    this.people.forEach((p, i) => {
      p.gy ??= city.surface(p.x, p.z, city.ground(p.x, p.z) + 1).y; p.hx ??= p.x; p.hz ??= p.z; const d = Math.hypot(car.x - p.x, car.z - p.z); let yaw = p.yaw, hop = 0;
      if (d < 4.6 && car.speed > 1.5) { const k = 5.5 * dt / (d || 1); const nx = p.x - (car.x - p.x) * k, nz = p.z - (car.z - p.z) * k; p.x = nx; p.z = nz; const q = aside(car, p.x, p.z); if (q) { p.x += q.x; p.z += q.z; } hop = Math.abs(Math.sin(t * 14)) * .16; yaw = Math.atan2(car.x - p.x, car.z - p.z); if (!p.shout) { p.shout = 1; on('person', p); } } else if (d > 14) { p.x += (p.hx - p.x) * dt * .6; p.z += (p.hz - p.z) * dt * .6; p.shout = 0; }
      h['abc'[i % 3]].put(p.x, p.gy + hop, p.z, yaw + Math.sin(t * .5 + i) * .12, pick(CLOTH, p.tint), 0, 0, .93 + (i * 7 % 5) * .03, undefined, undefined, [0, 0, 0, 0]);
    });
    for (const g of this.dogs) {
      g.gy ??= city.surface(g.x, g.z, city.ground(g.x, g.z) + 1).y; g.hx ??= g.x; g.hz ??= g.z; const dx = car.x - g.x, dz = car.z - g.z, d = Math.hypot(dx, dz); let run = 0;
      if (d < 16 && car.speed > 3 && !(g.tired > 0)) { g.chase = 5; if (!g.bark) { g.bark = 1; on('dog', g); } } if (g.chase > 0) { g.chase -= dt; if (g.chase <= 0) { g.tired = 12; g.bark = 0; } const v = 7.5, side = d < 3.2 ? -1 : d < 4.2 ? 0 : 1; g.x += dx / (d || 1) * v * dt * side; g.z += dz / (d || 1) * v * dt * side; g.yaw = Math.atan2(-dx, -dz); run = 1; g.gy = city.surface(g.x, g.z, g.gy + 1).y; g.woof = (g.woof || 0) - dt; if (g.woof < 0) { g.woof = .35 + Math.random() * .5; on('dog', g); } }
      else if (g.tired > 0) { g.tired -= dt; const hx = g.hx - g.x, hz = g.hz - g.z, l = Math.hypot(hx, hz); if (l > 1) { g.x += hx / l * 1.6 * dt; g.z += hz / l * 1.6 * dt; g.yaw = Math.atan2(-hx, -hz); run = .4; g.gy = city.surface(g.x, g.z, g.gy + 1).y; } } h.dog.put(g.x, g.gy + Math.abs(Math.sin(t * 13)) * .12 * run, g.z, g.yaw, pick(DOGS, g.tint), Math.sin(t * 13) * .16 * run);
    }
    for (const p of this.walkers) {
      if (Math.abs(p.x - car.x) > 190 || Math.abs(p.z - car.z) > 190) continue; p.s += p.v * p.dir * dt; if (p.s > p.b) { p.s = p.b; p.dir = -1; } else if (p.s < p.a) { p.s = p.a; p.dir = 1; } p.dx ??= 0; p.dz ??= 0; let x = p.x + p.ux * p.s + p.dx, z = p.z + p.uz * p.s + p.dz; const ex = x - car.x, ez = z - car.z, d = Math.hypot(ex, ez); let yaw = Math.atan2(-p.ux * p.dir, -p.uz * p.dir), run = 1;
      if (d < 5.2 && car.speed > 1.2) { const k = Math.min(1, 6.5 * dt / (d || 1)); p.dx += ex * k; p.dz += ez * k; x += ex * k; z += ez * k; const q = aside(car, x, z); if (q) { p.dx += q.x; p.dz += q.z; x += q.x; z += q.z; } run = 2; yaw = Math.atan2(-ex, -ez); if (!p.shout) { p.shout = 1; on('person', p); } } else if (d > 11) { p.dx -= p.dx * dt * .7; p.dz -= p.dz * dt * .7; p.shout = 0; } if (p.gt === undefined || (p.gt -= dt) < 0) { p.gt = .3; p.gy = city.surface(x, z, (p.gy ?? city.ground(x, z)) + 1).y; }
      p.ph = (p.ph || p.tint * 9) + dt * p.v * run * 5; const k = p.type < .3 ? 'c' : p.type < .55 ? 'a' : 'b'; h[k].put(x, p.gy + Math.abs(Math.cos(p.ph)) * .035, z, yaw, pick(CLOTH, p.tint), 0, 0, .92 + p.tint * .12, undefined, undefined, [k === 'c' ? .25 : Math.min(1, .75 * run), p.ph, 0, 0]);
    }
    for (const k of this.moving) k.end();
  }
  /** Solid things for the car to bump into, close by only. */
  bodies(x, z, out) {
    for (const c of this.cows) if (Math.abs(c.x - x) < 8 && Math.abs(c.z - z) < 8) { const b = c.body ||= { kind: 'cow', len: 1.9, wid: .8, mass: 9e5, fixed: true, vx: 0, vz: 0, cow: c }; b.x = c.x; b.z = c.z; b.y = c.gy ?? this.w.city.ground(c.x, c.z); b.yaw = c.yaw; out.push(b); }
    this.w.around(x, z, 8, c => { for (const p of c.parked) if (Math.abs(p.x - x) < 8 && Math.abs(p.z - z) < 8) { const b = p.body ||= { kind: 'parked', x: p.x, z: p.z, yaw: p.yaw, len: p.type >= .72 ? 2.3 : 4, wid: p.type >= .72 ? .9 : 1.65, mass: 2500, fixed: true, y: this.w.city.ground(p.x, p.z), vx: 0, vz: 0 }; out.push(b); } });
  }
}

// ---- hoardings. All invented; any likeness to a real launch in Sector 107 is the market's fault.
const ADS = [
  ['#0f3d5c', '#ffd23f', 'READY TO MOVE IN', 'since 2009', 'Skyline Something Heights, Sector 107'], ['#b3231d', '#fff6e0', 'MOMOS', 'Steam or fried. No third option.', 'Next left, then ask anyone'],
  ['#f2c230', '#1b1b1b', '5 MINUTES FROM EVERYTHING*', '', '*measured at 4 am'], ['#1d6b46', '#ffffff', 'आगे गड्ढा है', 'उसके बाद सड़क है', 'Pothole ahead. Road after that.'],
  ['#e8e2d2', '#1d3557', '3 BHK FROM ₹4.9 CR', 'Parking from ₹4.9 cr', 'Lift included on select floors'], ['#5a2a6b', '#ffe08a', 'GYM', 'First month free. Nobody has seen month two.', ''],
  ['#ffffff', '#c2271f', 'THIS HOARDING', 'is available', 'It has been available since March'], ['#14213d', '#fca311', 'COACHING', 'for people who coach coaches', 'Batch 14 starts Monday'],
  ['#c65f1a', '#fff3d6', 'धीरे चलें', 'घर पर चाय ठंडी नहीं होगी', 'Drive slowly. The chai can wait.'], ['#2a7f86', '#ffffff', 'WATER TANKER', 'in 10 minutes. Or tomorrow.', 'Sweet water, strong opinions'],
  ['#efe6cf', '#6b2d1a', 'LOST IN SECTOR 56?', 'So is your driver.', 'Ask at the paan shop'], ['#202a25', '#a8e05f', 'START-UP OFFICE', 'Bean bags. One meeting room.', 'It is always booked'],
  // election season. The candidates, the parties and the symbols are all invented: no real name, colour or symbol goes in here.
  ['#5b2c83', '#ffe9a8', 'VOTE: JUGAADU BHAIYA', 'Sadak pakki. Vaada kaccha.', 'Chunav chinh: spare tyre', 'tyre'], ['#5b2c83', '#ffffff', 'BIJLI. PAANI. PARKING.', 'Koi ek chun lo.', 'Chunav chinh: spare tyre', 'tyre'],
  ['#6b3a1e', '#ffe2b0', 'KAL KARENGE JI', 'Aaj ka kaam kal. Kal ka, parson.', 'Chunav chinh: speed breaker', 'breaker'], ['#5b2c83', '#ffe9a8', 'HAPPY BIRTHDAY BHAIYA JI', 'From 9 people you have never met', '', 'crowd'],
];
const ROWS = Math.ceil(ADS.length / 2), VOTES = 4; // the last four are the election ones
/** A politician who does not exist: moustache, dark glasses, white kurta. */
function neta(g, x, y, r, i = 0) {
  const skin = ['#a8714a', '#8d5a38', '#bd8259'][i % 3], hair = i % 4 === 2 ? '#d9d6cf' : '#1d1714'; g.save(); g.translate(x, y); g.scale(r, r); g.fillStyle = '#f4f1e8'; g.beginPath(); g.moveTo(-1.5, 2.6); g.quadraticCurveTo(-1.45, 1.05, -.45, .92); g.lineTo(.45, .92); g.quadraticCurveTo(1.45, 1.05, 1.5, 2.6); g.fill(); g.fillStyle = '#3d3a44'; g.beginPath(); g.moveTo(-1.5, 2.6); g.quadraticCurveTo(-1.45, 1.05, -.5, .95); g.lineTo(-.12, 2.6); g.moveTo(1.5, 2.6); g.quadraticCurveTo(1.45, 1.05, .5, .95); g.lineTo(.12, 2.6); g.fill();
  g.fillStyle = skin; g.fillRect(-.3, .5, .6, .6); g.beginPath(); g.ellipse(0, 0, .74, .92, 0, 0, 7); g.fill(); for (const s of [-1, 1]) { g.beginPath(); g.ellipse(s * .75, .05, .12, .2, 0, 0, 7); g.fill(); } g.fillStyle = hair; g.beginPath(); g.ellipse(0, -.42, .8, .58, 0, Math.PI, 0); g.quadraticCurveTo(.5, -.62, 0, -.55); g.quadraticCurveTo(-.5, -.62, -.8, -.42); g.fill();
  g.fillStyle = '#121214'; for (const s of [-1, 1]) { g.beginPath(); g.ellipse(s * .3, -.08, .26, .19, 0, 0, 7); g.fill(); } g.fillRect(-.7, -.14, 1.4, .07); g.fillStyle = hair; g.beginPath(); g.moveTo(0, .3); g.quadraticCurveTo(.3, .2, .56, .42); g.quadraticCurveTo(.25, .5, 0, .42); g.quadraticCurveTo(-.25, .5, -.56, .42); g.quadraticCurveTo(-.3, .2, 0, .3); g.fill(); g.strokeStyle = '#5d2b22'; g.lineWidth = .06; g.beginPath(); g.arc(0, .42, .26, .35, Math.PI - .35); g.stroke(); g.restore();
}
/** Right third of an election board: the face and the symbol. */
function poster(g, x, y, kind, fg) {
  if (kind === 'crowd') { for (let i = 0; i < 9; i++) { g.fillStyle = fg; g.globalAlpha = .9; g.beginPath(); g.arc(x + 74 + i * 82, y + 366, 40, 0, 7); g.fill(); g.globalAlpha = 1; g.save(); g.beginPath(); g.arc(x + 74 + i * 82, y + 366, 36, 0, 7); g.clip(); neta(g, x + 74 + i * 82, y + 360, 24, i + 1); g.restore(); } neta(g, x + 880, y + 190, 112, 0); return; }
  neta(g, x + 868, y + 176, 112, kind === 'breaker' ? 2 : 0); const X = x + 690, Y = y + 356; g.fillStyle = '#ffffff'; g.beginPath(); g.arc(X, Y, 66, 0, 7); g.fill();
  if (kind === 'tyre') { for (const [r, c] of [[54, '#17181a'], [34, '#b9bcbd'], [28, '#5b6063'], [9, '#d8dadb']]) { g.fillStyle = c; g.beginPath(); g.arc(X, Y, r, 0, 7); g.fill(); } g.strokeStyle = '#d8dadb'; g.lineWidth = 8; for (let k = 0; k < 5; k++) { g.beginPath(); g.moveTo(X, Y); g.lineTo(X + Math.sin(k * 1.257) * 28, Y - Math.cos(k * 1.257) * 28); g.stroke(); } }
  else { g.save(); g.beginPath(); g.arc(X, Y, 62, 0, 7); g.clip(); g.fillStyle = '#8b8f90'; g.fillRect(X - 66, Y + 20, 132, 50); g.beginPath(); g.ellipse(X, Y + 22, 48, 34, 0, Math.PI, 0); g.clip(); for (let k = -4; k < 5; k++) { g.fillStyle = k % 2 ? '#f2b81c' : '#17181a'; g.fillRect(X + k * 13 - 6, Y - 20, 13, 44); } g.restore(); }
}
/** The ramps and the notices beside them. They never move, so they are filled once. */
function rampMeshes(scene, list, mat) {
  for (const big of [true, false]) {
    const l = list.filter(b => b.big === big), b = l[0], herd = new Herd(scene, M.ramp(b, a => profile(b, a)), mat, l.length); herd.begin(); for (const r of l) herd.put(r.x, r.y, r.z, r.yaw, null, Math.atan(r.slope), 0, r.w / b.w, 1, 1, [0, 1, 0, 0]); herd.end();
    const cv = document.createElement('canvas'); cv.width = 640; cv.height = 400; const g = cv.getContext('2d'), [bg, fg, T] = big ? ['#f2b81c', '#1b1a17', ['काम प्रगति पर है', 'FLYOVER', 'Opening soon since 2016']] : ['#f3efe2', '#b3231d', ['मलबा डालना मना है', 'NO DUMPING', 'Dumping here since 2009']]; g.fillStyle = bg; g.fillRect(0, 0, 640, 400); g.strokeStyle = fg; g.lineWidth = 12; g.strokeRect(14, 14, 612, 372); g.fillStyle = fg; g.textAlign = 'center'; T.forEach((t, i) => { let px = [76, 104, 46][i]; g.font = `800 ${px}px Overpass, Mukta, sans-serif`; px *= Math.min(1, 560 / g.measureText(t).width); g.font = `800 ${px}px Overpass, Mukta, sans-serif`; g.fillText(t, 320, [116, 240, 336][i]); });
    const map = new THREE.CanvasTexture(cv); map.colorSpace = THREE.SRGBColorSpace; map.anisotropy = 8; const pl = new THREE.PlaneGeometry(2.5, 1.56).translate(b.w / 2 + 1.65, 2.42, b.len + .67), sign = new Herd(scene, pl, new THREE.MeshStandardMaterial({ map, roughness: .7, side: THREE.DoubleSide }), l.length, false); sign.begin(); for (const r of l) sign.put(r.x, r.y, r.z, r.yaw, null, Math.atan(r.slope), 0, r.w / b.w, 1, 1); sign.end();
  }
}
function boardMesh(scene, size = 1) {
  const W = 1024 * size, Hh = 448 * size, cv = document.createElement('canvas'); cv.width = W * 2; cv.height = Hh * ROWS; const g = cv.getContext('2d'); g.scale(size, size);
  ADS.forEach(([bg, fg, a, b, c, art], i) => {
    const x = (i % 2) * 1024, y = (i >> 1) * 448; g.fillStyle = bg; g.fillRect(x, y, 1024, 448); g.save(); g.beginPath(); g.rect(x, y, 1024, 448); g.clip(); g.fillStyle = fg; g.globalAlpha = .13; if (i % 3 === 0) { for (let k = 0; k < 9; k++) g.fillRect(x + 560 + k * 54, y + 448 - 90 - (k * 137 % 230), 44, 400); } else if (i % 3 === 1) { g.beginPath(); g.arc(x + 900, y + 60, 270, 0, 7); g.fill(); } else for (let k = 0; k < 7; k++) { g.beginPath(); g.moveTo(x + 420 + k * 120, y + 448); g.lineTo(x + 560 + k * 120, y); g.lineTo(x + 600 + k * 120, y); g.lineTo(x + 460 + k * 120, y + 448); g.fill(); } g.globalAlpha = 1;
    const room = art ? 660 : 924, fit = (t, px, w) => { g.font = `${w} ${px}px Overpass, Mukta, sans-serif`; const m = g.measureText(t).width; if (m > room) g.font = `${w} ${px * room / m}px Overpass, Mukta, sans-serif`; }; if (art) poster(g, x, y, art, fg); g.fillStyle = fg; g.textBaseline = 'alphabetic'; fit(a, 132, 850); g.fillText(a, x + 50, y + (b ? 190 : 230)); if (b) { fit(b, 62, 600); g.fillText(b, x + 52, y + 280); } if (c) { g.globalAlpha = .85; fit(c, art ? 34 : 38, 500); g.fillText(c, x + 52, y + 395); } g.globalAlpha = 1; g.restore();
    g.fillStyle = 'rgba(90,70,40,.10)'; for (let k = 0; k < 30; k++) g.fillRect(x + (k * 173 % 1024), y + (k * 71 % 300), 3 + k % 4, 60 + k * 9 % 120);
  });
  const map = new THREE.CanvasTexture(cv); map.colorSpace = THREE.SRGBColorSpace; map.anisotropy = 8; const mat = new THREE.MeshStandardMaterial({ map, roughness: .7, emissive: '#ffffff', emissiveMap: map, emissiveIntensity: 0 }), geo = new THREE.BufferGeometry(), cap = 30, p = new Float32Array(cap * 12), n = new Float32Array(cap * 12), u = new Float32Array(cap * 8), ix = []; for (let i = 0; i < cap; i++) ix.push(i * 4, i * 4 + 1, i * 4 + 2, i * 4, i * 4 + 2, i * 4 + 3);
  geo.setAttribute('position', new THREE.BufferAttribute(p, 3)); geo.setAttribute('normal', new THREE.BufferAttribute(n, 3)); geo.setAttribute('uv', new THREE.BufferAttribute(u, 2)); geo.setIndex(ix); const m = new THREE.Mesh(geo, mat); m.frustumCulled = false; scene.add(m); let k = 0;
  return { mat, begin() { k = 0; }, put(b, y) { if (k >= cap) return; const c = Math.cos(b.yaw), s = Math.sin(b.yaw), i = b.vote ? ADS.length - VOTES + b.text % VOTES : b.text % (ADS.length - VOTES), U = (i % 2) / 2, V = 1 - (i >> 1) / ROWS; [[4.5, 5.0, 0, 0], [-4.5, 5.0, 1, 0], [-4.5, 9.0, 1, 1], [4.5, 9.0, 0, 1]].forEach(([lx, ly, a, v], q) => { const z = .02; p.set([b.x + lx * c + z * s, y + ly, b.z - lx * s + z * c], (k * 4 + q) * 3); n.set([-s, 0, -c], (k * 4 + q) * 3); u.set([U + a * .5, V - (1 - v) / ROWS], (k * 4 + q) * 2); }); k++; }, end() { geo.setDrawRange(0, k * 6); for (const a of ['position', 'normal', 'uv']) geo.attributes[a].needsUpdate = true; } };
}
