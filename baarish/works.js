// What the player's money looks like: dug drains, ponds, earth walls, pumps and soft ground, plus the preview while placing.
import * as THREE from '../vendor/three.js';
import { HALF, DX, N, cellOf } from './sim.js';
import { TOOLS } from './plan.js';
import { AIR, AIR_GLSL } from './sky.js';

const S = 2048, SC = S / (2 * HALF), BLUE = '#2f8fe0', COL = { pump: '#ffd21f', nallah: '#5cc4ff', johad: '#4fd0c0', bund: '#e0a458', soak: '#8fdc5a', hump: '#ffb03a' };

export class Works {
  constructor(scene, city, sim, drains) {
    this.city = city; this.sim = sim; this.scene = scene; this.list = []; this.g = (x, z) => city.ground(x, z);
    this.sdf = new Uint8Array(S * S); this.tex = new THREE.DataTexture(this.sdf, S, S, THREE.RedFormat); this.tex.magFilter = this.tex.minFilter = THREE.LinearFilter;
    const m = city.materials.ground, old = m.onBeforeCompile, tex = this.tex; // open the ground where something is dug
    m.onBeforeCompile = function (s, r) { old.call(this, s, r); s.uniforms.uDig = { value: tex }; s.vertexShader = s.vertexShader.replace('void main() {', 'varying vec2 vDig;\nvoid main() {').replace('#include <project_vertex>', `#include <project_vertex>\nvDig=(modelMatrix*vec4(transformed,1.)).xz/${2 * HALF}.+.5;`); s.fragmentShader = s.fragmentShader.replace('void main() {', 'varying vec2 vDig;uniform sampler2D uDig;\nvoid main() {\nif(texture2D(uDig,vDig).r>.5)discard;'); };
    m.needsUpdate = true;
    const M = (color, o = {}) => new THREE.MeshStandardMaterial({ color, roughness: .9, side: THREE.DoubleSide, ...o });
    this.mat = { concrete: M('#9a958a'), mud: M('#4f4636'), earth: M('#75603f'), grass: M('#4f7a2c', { polygonOffset: true, polygonOffsetFactor: 0, polygonOffsetUnits: -1 }), stone: M('#a08a68'), pipe: M('#2f72b8', { roughness: .4 }), house: M('#d9b52c'), roof: M('#2c68a8'), black: M('#1c1e1f'), yellow: M('#f0be1a') };
    this.drainPts = drains.map(d => this._dense(d, 10)); this.fixed = new THREE.Group(); scene.add(this.fixed); for (const p of this.drainPts) this._trough(this.fixed, p, 3.2, k => this.sim.bed0[k * 4]);
    this.group = new THREE.Group(); scene.add(this.group); this.lines = new THREE.Group(); scene.add(this.lines); this.ghost = new THREE.Group(); scene.add(this.ghost);
    this.uPx = { value: .001 }; this.draw([]);
  }
  _dense(p, step) { const o = [p[0]]; for (let i = 1; i < p.length; i++) { const a = p[i - 1], b = p[i], n = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / step)); for (let k = 1; k <= n; k++) o.push([a[0] + (b[0] - a[0]) * k / n, a[1] + (b[1] - a[1]) * k / n]); } return o; }
  _k(p) { return cellOf(p[1]) * N + cellOf(p[0]); }
  _stamp(a, b, r) {
    const pad = r + 10, i0 = Math.max(0, Math.floor((Math.min(a[0], b[0]) - pad + HALF) * SC)), i1 = Math.min(S - 1, Math.ceil((Math.max(a[0], b[0]) + pad + HALF) * SC)), j0 = Math.max(0, Math.floor((Math.min(a[1], b[1]) - pad + HALF) * SC)), j1 = Math.min(S - 1, Math.ceil((Math.max(a[1], b[1]) + pad + HALF) * SC)), dx = b[0] - a[0], dz = b[1] - a[1], L = dx * dx + dz * dz || 1;
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) { const x = (i + .5) / SC - HALF, z = (j + .5) / SC - HALF, t = Math.min(1, Math.max(0, ((x - a[0]) * dx + (z - a[1]) * dz) / L)), d = Math.hypot(x - a[0] - dx * t, z - a[1] - dz * t), v = Math.min(255, Math.max(0, 128 + (r - d) * 13)); if (v > this.sdf[j * S + i]) this.sdf[j * S + i] = v; }
  }
  _mesh(to, pos, ind, mat) { if (!ind.length) return; const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(ind); g.computeVertexNormals(); const m = new THREE.Mesh(g, mat); to.add(m); return m; }
  /** Extrude a cross-section along a line. sec(p, i) returns [[side metres, y], ...] */
  _sweep(to, pts, sec, mat) {
    const pos = [], ind = []; let n = 0, v = 0; pts.forEach((p, i) => { const a = pts[Math.max(0, i - 1)], b = pts[Math.min(pts.length - 1, i + 1)], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, nx = -(b[1] - a[1]) / l, nz = (b[0] - a[0]) / l, s = sec(p, i, nx, nz); n = s.length; for (const [d, y] of s) pos.push(p[0] + nx * d, y, p[1] + nz * d); if (i) for (let k = 0; k < n - 1; k++) { const q = v + k; ind.push(q - n, q, q + 1, q - n, q + 1, q - n + 1); } v += n; }); return this._mesh(to, pos, ind, mat);
  }
  _trough(to, pts, r, floor, under) {
    const g = this.g, side = (p, nx, nz, d) => g(p[0] + nx * d, p[1] + nz * d), y = pts.map(p => floor(this._k(p)));
    this._sweep(to, pts, (p, i, nx, nz) => [[-r - .4, side(p, nx, nz, -r) + .3], [-r, side(p, nx, nz, -r) + .3], [-r * .8, y[i]], [r * .8, y[i]], [r, side(p, nx, nz, r) + .3], [r + .4, side(p, nx, nz, r) + .3]], this.mat.concrete);
    for (const s of [-1, 1]) this._sweep(to, pts, (p, i, nx, nz) => [[s * (r + .4), side(p, nx, nz, s * r) + .3], [s * (r + 1.6), side(p, nx, nz, s * (r + 1.6)) - .1]], this.mat.earth);
  }
  _ring(to, a, r0, y0, r1, y1, mat) { const pos = [], ind = [], n = 56; for (let i = 0; i <= n; i++) { const t = i / n * Math.PI * 2, c = Math.cos(t), s = Math.sin(t), P = (r, y) => pos.push(a[0] + c * r, typeof y === 'function' ? y(a[0] + c * r, a[1] + s * r) : y, a[1] + s * r); P(r0, y0); P(r1, y1); if (i) ind.push(i * 2 - 2, i * 2 - 1, i * 2, i * 2, i * 2 - 1, i * 2 + 1); } return this._mesh(to, pos, ind, mat); }
  _line(to, pts, color, w = 3, dash = 0) { // a ribbon that never gets thinner than w pixels, so works stay visible from the sky
    const pos = [], sd = [], along = [], ind = []; let L = 0; pts.forEach((p, i) => { const a = pts[Math.max(0, i - 1)], b = pts[Math.min(pts.length - 1, i + 1)], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, nx = -(b[1] - a[1]) / l, nz = (b[0] - a[0]) / l, y = (p[2] ?? this.g(p[0], p[1])) + 2.5; if (i) L += Math.hypot(p[0] - pts[i - 1][0], p[1] - pts[i - 1][1]); for (const s of [-1, 1]) { pos.push(p[0], y, p[1]); sd.push(nx * s, nz * s); along.push(L); } if (i) { const v = i * 2; ind.push(v - 2, v, v - 1, v, v + 1, v - 1); } });
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('sd', new THREE.Float32BufferAttribute(sd, 2)); g.setAttribute('al', new THREE.Float32BufferAttribute(along, 1)); g.setIndex(ind);
    const m = new THREE.Mesh(g, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, depthTest: false, side: THREE.DoubleSide, toneMapped: false, fog: false, uniforms: { ...AIR, uPx: this.uPx, uC: { value: new THREE.Color().setStyle(color, THREE.LinearSRGBColorSpace) }, uW: { value: w }, uD: { value: dash }, uNear: { value: to === this.ghost ? 0 : 1 } },
      vertexShader: 'attribute vec2 sd;attribute float al;uniform float uPx,uW;varying float vD,vL;void main(){vec3 p=position;float d=distance(cameraPosition,p);p.xz+=sd*max(.4,d*uPx*uW*.5);vD=d;vL=al;gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);}',
      fragmentShader: `varying float vD,vL;uniform vec3 uC;uniform float uD,uNear;${AIR_GLSL}void main(){if(uD>0.&&fract(vL/uD-uT*1.4)>.55)discard;gl_FragColor=vec4(uC,mix(.95,.92*smoothstep(250.,900.,vD),uNear));}` })); m.frustumCulled = false; m.renderOrder = 9; to.add(m); return m;
  }
  _circle(a, r) { const p = []; for (let i = 0; i <= 48; i++) { const t = i / 48 * Math.PI * 2; p.push([a[0] + Math.cos(t) * r, a[1] + Math.sin(t) * r]); } return p; }
  _clear(g) { for (const c of [...g.children]) { g.remove(c); c.geometry?.dispose(); if (c.material?.isShaderMaterial) c.material.dispose(); } }
  draw(list) {
    this.list = list; this._clear(this.group); this._clear(this.lines); this.sdf.fill(0); const T = this.group, g = this.g, m = this.mat;
    for (const p of this.drainPts) for (let i = 1; i < p.length; i++) this._stamp(p[i - 1], p[i], 3.2);
    for (const w of list) {
      if (w.type === 'nallah') { const y = new Map(w.cells.map(c => [c.k, c.y])), pts = this._dense([w.a, w.b], 8); let last = w.cells[0].y; this._trough(T, pts, 5, k => last = y.get(k) ?? last); for (let i = 1; i < pts.length; i++) if (!this.sim.trench[this._k(pts[i])]) this._stamp(pts[i - 1], pts[i], 5); this._line(this.lines, pts, COL.nallah, 4); }
      if (w.type === 'johad') { this._stamp(w.a, w.a, w.r); const f = w.floor; let r = w.r; this._ring(T, w.a, r + 7, (x, z) => g(x, z) - .1, r + 1.5, (x, z) => g(x, z) + 1.1, m.earth); this._ring(T, w.a, r + 1.5, (x, z) => g(x, z) + 1.1, r, (x, z) => g(x, z) + .5, m.stone); const n = 5; for (let i = 0; i < n; i++) { const q = i / n, q1 = (i + 1) / n, y = (x, z) => { const s = g(w.a[0] + (x - w.a[0]) / Math.hypot(x - w.a[0], z - w.a[1]) * w.r, w.a[1] + (z - w.a[1]) / Math.hypot(x - w.a[0], z - w.a[1]) * w.r) + .5; return s + (f - s) * q; }, yb = (x, z) => { const s = g(w.a[0] + (x - w.a[0]) / Math.hypot(x - w.a[0], z - w.a[1]) * w.r, w.a[1] + (z - w.a[1]) / Math.hypot(x - w.a[0], z - w.a[1]) * w.r) + .5; return s + (f - s) * q1; }; this._ring(T, w.a, r, y, r - .1, yb, m.stone); this._ring(T, w.a, r - .1, yb, r - 3.4, yb, m.stone); r -= 3.4; } this._ring(T, w.a, r, f, .1, f, m.mud); this._line(this.lines, this._circle(w.a, w.r), COL.johad, 4); }
      if (w.type === 'bund') { const pts = this._dense([w.a, w.b], 8); this._sweep(T, pts, (p, i, nx, nz) => { const c = Math.max(w.crest, g(p[0], p[1]) + .1), h = c - g(p[0], p[1]), s = 1.6 + h * 1.7; return [[-s, g(p[0] - nx * s, p[1] - nz * s) - .2], [-1.6, c], [1.6, c], [s, g(p[0] + nx * s, p[1] + nz * s) - .2]]; }, m.earth); this._line(this.lines, pts, COL.bund, 5); }
      if (w.type === 'soak') { const pos = [], ind = [], n = 26, h = w.r * 2 / n, id = new Map(); let v = 0; const at = (i, j) => { const q = i * 99 + j; if (id.has(q)) return id.get(q); const x = w.a[0] - w.r + i * h, z = w.a[1] - w.r + j * h; pos.push(x, g(x, z) + .07, z); id.set(q, v); return v++; }; for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) if (Math.hypot((i + .5) * h - w.r, (j + .5) * h - w.r) < w.r) { const a = at(i, j), b = at(i + 1, j), c = at(i, j + 1), d = at(i + 1, j + 1); ind.push(a, c, b, b, c, d); } this._mesh(T, pos, ind, m.grass); this._line(this.lines, this._circle(w.a, w.r), COL.soak, 4); }
      if (w.type === 'hump') { // painted kerb along every edge where street meets trench
        const tr = this.sim.trench, spots = [[], []]; for (const { k } of w.cells) for (const [d, dx, dz] of [[1, 1, 0], [-1, -1, 0], [N, 0, 1], [-N, 0, -1]]) if (!tr[k + d]) { const x = (k % N + .5) * DX - HALF + dx * DX * .62, z = ((k / N | 0) + .5) * DX - HALF + dz * DX * .62; for (let i = 0; i < 4; i++) { const t = (i - 1.5) * 3; spots[i & 1].push([x + dz * t, z + dx * t, dx ? Math.PI / 2 : 0]); } }
        spots.forEach((l, c) => { const im = new THREE.InstancedMesh(new THREE.CylinderGeometry(.55, .75, 3.05, 6, 1).rotateZ(Math.PI / 2), c ? m.black : m.yellow, l.length), M4 = new THREE.Matrix4(), Q = new THREE.Quaternion(), U = new THREE.Vector3(0, 1, 0), O = new THREE.Vector3(1, 1, 1); l.forEach(([x, z, a], i) => im.setMatrixAt(i, M4.compose(new THREE.Vector3(x, g(x, z) + .35, z), Q.setFromAxisAngle(U, a), O))); im.computeBoundingSphere(); T.add(im); }); this._line(this.lines, this._circle(w.a, 70), COL.hump, 4);
      }
      if (w.type === 'pump') {
        const [ax, az] = w.a, [bx, bz] = w.b, L = Math.hypot(bx - ax, bz - az), ux = (bx - ax) / L, uz = (bz - az) / L, off = Math.min(L * .4, 16), hx = ax + ux * off, hz = az + uz * off, hy = g(hx, hz); const box = (x, y, z, sx, sy, sz, mt) => { const b = new THREE.Mesh(new THREE.BoxGeometry(sx, sy, sz), mt); b.position.set(x, y, z); b.rotation.y = Math.atan2(ux, uz); T.add(b); return b; };
        box(hx, hy + 2, hz, 5, 4, 7, m.house); box(hx, hy + 4.2, hz, 6, .4, 8, m.roof);
        const c = []; c.push(new THREE.Vector3(ax, this.sim.bed0[this._k(w.a) * 4] + .8, az), new THREE.Vector3(ax + ux * 5, hy + 1.6, az + uz * 5)); const n = Math.max(3, Math.ceil(L / 25)); for (let i = 1; i <= n; i++) { const t = off / L + (1 - off / L) * i / n, x = ax + (bx - ax) * t, z = az + (bz - az) * t; c.push(new THREE.Vector3(x, g(x, z) + 1.3, z)); }
        T.add(new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(c, false, 'catmullrom', .2), n * 6, .55, 7), m.pipe)); box(bx, g(bx, bz) + .9, bz, 4, 2, 1, m.concrete); this._line(this.lines, this._dense([w.a, w.b], 20), COL.pump, 4, 60);
      }
    }
    this.tex.needsUpdate = true;
  }
  /** Preview while placing. pts: points so far plus the pointer. */
  preview(type, pts, ok) {
    this._clear(this.ghost); if (!type || !pts.length) return; const T = TOOLS[type], c = ok ? COL[type] : '#ff5a3c', last = pts[pts.length - 1];
    if (T.points === 1) this._line(this.ghost, this._circle(last, T.r), c, 5); else { this._line(this.ghost, this._circle(pts[0], 14), c, 5); if (pts[1]) { this._line(this.ghost, this._dense([pts[0], pts[1]], 12), c, 5, type === 'pump' ? 50 : 0); this._line(this.ghost, this._circle(pts[1], 14), c, 5); } }
  }
  update(px, busy) { this.uPx.value = px; }
}
