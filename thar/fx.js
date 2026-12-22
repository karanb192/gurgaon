// Dust, skid marks, light glow and bits that fly off things.
import * as THREE from '../vendor/three.js';
import { Herd } from './dress.js';
import { Shape } from './models.js';

function disc(inner = .0) { const c = document.createElement('canvas'); c.width = c.height = 64; const g = c.getContext('2d'), r = g.createRadialGradient(32, 32, inner * 32, 32, 32, 32); r.addColorStop(0, 'rgba(255,255,255,1)'); r.addColorStop(.35, 'rgba(255,255,255,.42)'); r.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = r; g.fillRect(0, 0, 64, 64); return new THREE.CanvasTexture(c); }

export class Dust {
  constructor(scene, cap) {
    this.cap = cap; this.p = []; for (let i = 0; i < cap; i++) this.p.push({ life: 0 }); this.k = 0; const g = this.g = new THREE.BufferGeometry(); this.pos = new THREE.BufferAttribute(new Float32Array(cap * 3), 3); this.dat = new THREE.BufferAttribute(new Float32Array(cap * 4), 4); this.sz = new THREE.BufferAttribute(new Float32Array(cap), 1); g.setAttribute('position', this.pos); g.setAttribute('col', this.dat); g.setAttribute('size', this.sz);
    this.light = { value: new THREE.Color('#fff') }; this.m = new THREE.Points(g, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: { light: this.light, H: { value: 800 } }, vertexShader: 'attribute vec4 col;attribute float size;varying vec4 c;uniform float H;void main(){c=col;vec4 q=modelViewMatrix*vec4(position,1.);gl_Position=projectionMatrix*q;gl_PointSize=min(size*H/max(-q.z,.4),420.);c.a*=smoothstep(.6,3.5,-q.z);}', fragmentShader: 'varying vec4 c;uniform vec3 light;void main(){vec2 p=gl_PointCoord-.5;float r=length(p)*2.;float a=(1.-smoothstep(.15,1.,r))*c.a;if(a<.004)discard;gl_FragColor=vec4(c.rgb*light*(1.08-.35*gl_PointCoord.y),a);\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n}' })); this.m.frustumCulled = false; this.m.renderOrder = 6; scene.add(this.m);
  }
  add(x, y, z, vx, vy, vz, size, grow, life, r, g, b, a) { const p = this.p[this.k = (this.k + 1) % this.cap]; Object.assign(p, { x, y, z, vx, vy, vz, size, grow, life, max: life, r, g, b, a }); }
  update(dt, H) { this.m.material.uniforms.H.value = H; let n = 0; const P = this.pos.array, C = this.dat.array, S = this.sz.array; for (const p of this.p) { if (p.life <= 0) continue; p.life -= dt; const k = Math.exp(-dt * 1.7); p.vx *= k; p.vz *= k; p.vy = p.vy * k + .12 * dt; p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt; p.size += p.grow * dt; const q = Math.max(0, p.life / p.max); P[n * 3] = p.x; P[n * 3 + 1] = p.y; P[n * 3 + 2] = p.z; C[n * 4] = p.r; C[n * 4 + 1] = p.g; C[n * 4 + 2] = p.b; C[n * 4 + 3] = p.a * q * Math.min(1, (1 - q) * 9); S[n++] = p.size; } this.g.setDrawRange(0, n); this.pos.needsUpdate = this.dat.needsUpdate = this.sz.needsUpdate = true; }
}

/** Bits of dust and leaf that hang still in the air. You only see them because you are moving. */
export class Streaks {
  constructor(scene, cap = 90) {
    this.cap = cap; this.at = Array.from({ length: cap }, () => ({ x: 1e9, y: 0, z: 1e9 })); const g = this.g = new THREE.BufferGeometry(); this.p = new THREE.BufferAttribute(new Float32Array(cap * 6), 3); this.p.setUsage(THREE.DynamicDrawUsage); g.setAttribute('position', this.p);
    this.m = new THREE.LineSegments(g, new THREE.LineBasicMaterial({ color: '#fff3dc', transparent: true, opacity: 0, depthWrite: false })); this.m.frustumCulled = false; scene.add(this.m);
  }
  update(car, cam, night, calm) {
    const v = car.speed, a = calm ? 0 : clampS((v - 11) / 24), P = this.p.array; this.m.visible = a > 0; if (!a) return; this.m.material.opacity = a * (night > .5 ? .16 : .34); const ux = car.vx / v, uz = car.vz / v, L = v * .034;
    this.at.forEach((q, i) => { const dx = q.x - cam.x, dz = q.z - cam.z, fw = dx * ux + dz * uz; if (fw < 1 || fw > 75 || Math.abs(dx * -uz + dz * ux) > 17) { const f = fw < 1 && fw > -40 ? 55 + Math.random() * 18 : 4 + Math.random() * 68; let s = (Math.random() - .5) * 32; if (Math.abs(s) < 2.6) s += s < 0 ? -2.6 : 2.6; q.x = cam.x + ux * f - uz * s; q.z = cam.z + uz * f + ux * s; q.y = car.y + .25 + Math.random() ** 1.6 * 4.4; } const k = i * 6; P[k] = q.x; P[k + 1] = q.y; P[k + 2] = q.z; P[k + 3] = q.x + ux * L; P[k + 4] = q.y; P[k + 5] = q.z + uz * L; }); this.p.needsUpdate = true;
  }
}
const clampS = v => v < 0 ? 0 : v > 1 ? 1 : v;

export class Skids {
  constructor(scene, cap = 900) { this.cap = cap; this.k = 0; const g = this.g = new THREE.BufferGeometry(); this.p = new THREE.BufferAttribute(new Float32Array(cap * 12), 3); this.a = new THREE.BufferAttribute(new Float32Array(cap * 4), 1); const ix = []; for (let i = 0; i < cap; i++) ix.push(i * 4, i * 4 + 1, i * 4 + 2, i * 4 + 1, i * 4 + 3, i * 4 + 2); g.setAttribute('position', this.p); g.setAttribute('al', this.a); g.setIndex(ix); this.m = new THREE.Mesh(g, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -8, vertexShader: 'attribute float al;varying float a;void main(){a=al;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}', fragmentShader: 'varying float a;void main(){gl_FragColor=vec4(.03,.028,.025,a);}' })); this.m.frustumCulled = false; this.m.renderOrder = 2; scene.add(this.m); this.last = [null, null, null, null]; }
  mark(w, x, y, z, rx, rz, al) { const l = this.last[w]; if (al <= .02) { this.last[w] = null; return; } if (l && Math.hypot(x - l.x, z - l.z) < .22) return; const n = { x, y, z, al, a: [x - rx * .11, y + .025, z - rz * .11], b: [x + rx * .11, y + .025, z + rz * .11] }; if (l && Math.hypot(x - l.x, z - l.z) < 2.5) { const k = this.k = (this.k + 1) % this.cap; this.p.array.set([...l.a, ...l.b, ...n.a, ...n.b], k * 12); this.a.array.set([l.al, l.al, al, al], k * 4); this.p.needsUpdate = this.a.needsUpdate = true; } this.last[w] = n; }
}

export class Glow {
  constructor(scene, cap = 500) {
    this.cap = cap; const g = this.g = new THREE.BufferGeometry(); this.p = new THREE.BufferAttribute(new Float32Array(cap * 3), 3); this.c = new THREE.BufferAttribute(new Float32Array(cap * 4), 4); g.setAttribute('position', this.p); g.setAttribute('col', this.c); this.m = new THREE.Points(g, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { H: { value: 800 } }, vertexShader: 'attribute vec4 col;varying vec3 c;uniform float H;void main(){vec4 q=modelViewMatrix*vec4(position,1.);q.z+=.6;gl_Position=projectionMatrix*q;float d=max(-q.z,1.);gl_PointSize=clamp(H*(.5+.5*col.a)*.95/d,3.,150.);c=col.rgb*min(1.6,col.a)*mix(1.,.55,smoothstep(150.,500.,d));}', fragmentShader: 'varying vec3 c;void main(){float r=length(gl_PointCoord-.5)*2.;float a=pow(max(0.,1.-r),2.6)*.75+smoothstep(.22,.0,r)*.8;gl_FragColor=vec4(c*a,1.);\n#include <colorspace_fragment>\n}' })); this.m.frustumCulled = false; this.m.renderOrder = 8; scene.add(this.m);
    const q = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2); this.pools = new Herd(scene, q, new THREE.MeshBasicMaterial({ map: disc(), color: '#ffe3b0', transparent: true, opacity: .30, blending: THREE.AdditiveBlending, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -5, polygonOffsetUnits: -10 }), 80, false); this.pools.mesh.receiveShadow = false; this.pools.mesh.renderOrder = 3;
  }
  begin() { this.n = 0; this.pools.begin(); }
  put(x, y, z, r, g, b, a) { if (this.n >= this.cap) return; const k = this.n++; this.p.setXYZ(k, x, y, z); this.c.setXYZW(k, r, g, b, a); }
  pool(x, y, z, yaw, pitch, a) { this.pools.put(x, y + .14, z, yaw, null, pitch, 0, 4.6 * a, 1, 11 * a); }
  end(H) { this.m.material.uniforms.H.value = H; this.g.setDrawRange(0, this.n); this.m.visible = this.n > 0; this.p.needsUpdate = this.c.needsUpdate = true; this.pools.end(); }
}

/** The dark patch under anything with wheels: without it a car looks pasted on. */
export class Shade {
  constructor(scene) { const c = document.createElement('canvas'); c.width = c.height = 64; const g = c.getContext('2d'), im = g.createImageData(64, 64), e = t => { const q = Math.min(1, (1 - Math.abs(t)) / .38); return q * q * (3 - 2 * q); }; for (let j = 0; j < 64; j++) for (let i = 0; i < 64; i++) im.data[(j * 64 + i) * 4 + 3] = 255 * e((i - 31.5) / 32) * e((j - 31.5) / 32); g.putImageData(im, 0, 0); const mat = (o, u) => new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(c), color: '#07080a', transparent: true, opacity: o, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: u }), q = () => new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2); this.body = new Herd(scene, q(), mat(.62, -6), 140, false); this.tyre = new Herd(scene, q(), mat(.85, -8), 4, false); for (const h of [this.body, this.tyre]) { h.mesh.receiveShadow = false; h.mesh.renderOrder = 1; } }
  begin() { this.body.begin(); this.tyre.begin(); }
  put(x, y, z, yaw, pitch, roll, w, l) { this.body.put(x, y + .012, z, yaw, null, pitch, roll, w, 1, l); }
  car(c) { const W = c.wheels, f = c.fwd(), y = (W[0].y + W[1].y + W[2].y + W[3].y) / 4, up = Math.max(0, c.y - y), k = Math.max(0, 1 - up / 1.6); if (k <= 0) return; const p = Math.atan((W[0].y + W[1].y - W[2].y - W[3].y) / 2 / 2.45), r = -Math.atan((W[0].y + W[2].y - W[1].y - W[3].y) / 2 / 1.56); this.put(c.x, y, c.z, c.yaw, p, r, 2.3 * k, 4.5 * k); for (const w of W) { const h = Math.max(0, 1 - Math.max(0, c.heightAt(w.lf, w.lx) - w.y - .17) / .25); if (h > 0) this.tyre.put(c.x + f.rx * w.lx + f.x * w.lf, w.y + .014, c.z + f.rz * w.lx + f.z * w.lf, c.yaw + (w.front ? c.steer : 0), null, p, r, .46 * h, 1, .74 * h); } }
  end() { this.body.end(); this.tyre.end(); }
}

export class Debris {
  constructor(scene, mat) { this.h = new Herd(scene, new Shape().box(0, 0, 0, 1, 1, 1, '#ffffff', 1), mat, 90); this.l = []; }
  burst(x, y, z, vx, vz, cols, n, size) { for (let i = 0; i < n; i++) { if (this.l.length > 85) this.l.shift(); const a = Math.random() * 6.3, s = 1 + Math.random() * 3; this.l.push({ x: x + Math.cos(a) * .5, y: y + Math.random(), z: z + Math.sin(a) * .5, vx: vx * (.5 + Math.random() * .6) + Math.cos(a) * s, vy: 2 + Math.random() * 4, vz: vz * (.5 + Math.random() * .6) + Math.sin(a) * s, r: a, w: (Math.random() - .5) * 12, p: 0, c: cols[i % cols.length], s: size.map(q => q * (.6 + Math.random() * .8)), g: y, t: 6 }); } }
  update(dt) { this.h.begin(); for (let i = this.l.length - 1; i >= 0; i--) { const d = this.l[i]; d.t -= dt; if (d.t <= 0) { this.l.splice(i, 1); continue; } d.vy -= 9.8 * dt; d.x += d.vx * dt; d.y += d.vy * dt; d.z += d.vz * dt; d.r += d.w * dt; d.p += d.w * .7 * dt; if (d.y < d.g + .06) { d.y = d.g + .06; d.vy *= -.3; d.vx *= .6; d.vz *= .6; d.w *= .5; } const k = Math.min(1, d.t); this.h.put(d.x, d.y, d.z, d.r, d.c, d.p, 0, d.s[0] * k, d.s[1] * k, d.s[2] * k); } this.h.end(); }
}
