// Shared Gurgaon: loads the city pack, draws it, and answers physics questions about it.
// World: metres, +x east, +z south, +y up. (0,0) is lat 28.460, lon 77.0675. Half-extent 6100 m.
import * as THREE from '../vendor/three.js';

const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
const smooth = t => t * t * (3 - 2 * t);
export const hash = n => { const s = Math.sin(n * 127.1 + 311.7) * 43758.5453; return s - Math.floor(s); };

// Index = land-cover kind in land.png. Games pass their own to change season or mood.
export const DRY_PALETTE = ['#9f9176', '#9c9483', '#9c988e', '#76804d', '#6e7047', '#74884a', '#4e6a66', '#8d8559', '#969083', '#a99474', '#9f9176', '#827f58'];
export const LAND = { BARE: 0, HOUSING: 1, COMMERCIAL: 2, PARK: 3, WOOD: 4, GOLF: 5, WATER: 6, PITCH: 7, INDUSTRIAL: 8, CONSTRUCTION: 9, MILITARY: 11 };
export const BUILDING = { HOUSE: 0, APARTMENT: 1, OFFICE: 2, SHED: 3, MALL: 4 };
/** How a solid is painted. 0..4 match BUILDING. */
export const STYLE = { HOUSE: 0, APARTMENT: 1, OFFICE: 2, SHED: 3, MALL: 4, GATEWAY: 5, CONDO: 6, PLAIN: 7, LOUVRE: 8, CURTAIN: 9, SLATE: 10 };
const EXTRA = 6000, PHONE = typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches;
const inRing = (R, x, z) => { let c = false; for (let a = 0, b = R.length - 1; a < R.length; b = a++) if ((R[a][1] > z) !== (R[b][1] > z) && x < (R[b][0] - R[a][0]) * (z - R[a][1]) / (R[b][1] - R[a][1]) + R[a][0]) c = !c; return c; };

/** Collects plain coloured geometry into one mesh drawn with city.materials.detail. FX picks the surface: */
export const FX = { NONE: 0, LAMP: 1, KERB: 2, PAVER: 3, GRILLE: 4, GLASS: 5, LIT: 6, LEAF: 7, METAL: 8, SHOP: 9 };
export class Kit {
  constructor(ox = 0, oz = 0) { this.ox = ox; this.oz = oz; this.P = []; this.N = []; this.C = []; this.X = []; this.I = []; this.v = 0; }
  static rgb(c) { let k = Kit.cache.get(c); if (!k) { const q = new THREE.Color(c); Kit.cache.set(c, k = [q.r * 255, q.g * 255, q.b * 255]); } return k; }
  static cache = new Map();
  /** Corners in order; (ox,oy,oz) is roughly the way it faces. u runs from a to b, for striped surfaces. */
  quad(ax, ay, az, bx, by, bz, cx, cy, cz, dx, dy, dz, ox, oy, oz, col, fx = 0, u0 = 0, u1 = 1) {
    const e = cx - ax, f = cy - ay, g = cz - az, h = dx - bx, i = dy - by, j = dz - bz; let nx = f * j - g * i, ny = g * h - e * j, nz = e * i - f * h; const l = Math.hypot(nx, ny, nz) || 1, s = nx * ox + ny * oy + nz * oz < 0 ? -1 : 1; nx *= s * 127 / l; ny *= s * 127 / l; nz *= s * 127 / l;
    const { P, N, C, X, I, ox: x, oz: z } = this, v = this.v, k = typeof col === 'string' ? Kit.rgb(col) : col; P.push(ax - x, ay, az - z, bx - x, by, bz - z, cx - x, cy, cz - z, dx - x, dy, dz - z); N.push(nx, ny, nz, 0, nx, ny, nz, 0, nx, ny, nz, 0, nx, ny, nz, 0);
    for (let q = 0; q < 4; q++) C.push(k[0], k[1], k[2]); X.push(u0, fx, u1, fx, u1, fx, u0, fx); if (s < 0) I.push(v, v + 2, v + 1, v, v + 3, v + 2); else I.push(v, v + 1, v + 2, v, v + 2, v + 3); this.v += 4;
  }
  /** Box standing on y, w along (ux,uz), d across it. top < 1 narrows it upwards. */
  box(x, y, z, w, h, d, ux, uz, col, fx = 0, top = 1, under = false) {
    w /= 2; d /= 2; const q = (a, b, t) => [x + ux * w * a * t - uz * d * b * t, z + uz * w * a * t + ux * d * b * t], A = [[1, 1], [-1, 1], [-1, -1], [1, -1]], Y = y + h;
    for (let i = 0; i < 4; i++) { const a = A[i], b = A[(i + 1) % 4], p = q(...a, 1), r = q(...b, 1), P = q(...a, top), R = q(...b, top), m = a[0] + b[0], n = a[1] + b[1]; this.quad(p[0], y, p[1], r[0], y, r[1], R[0], Y, R[1], P[0], Y, P[1], ux * m - uz * n, 0, uz * m + ux * n, col, fx, 0, i & 1 ? d * 2 : w * 2); }
    for (const [t, yy, on] of [[top, Y, 1], [1, y, under]]) if (on) { const [a, b, c, e] = A.map(p => q(...p, t)); this.quad(a[0], yy, a[1], b[0], yy, b[1], c[0], yy, c[1], e[0], yy, e[1], 0, yy === Y ? 1 : -1, 0, col, fx, 0, w * 2); }
  }
  /** Straight bar between two points, square section. */
  bar(ax, ay, az, bx, by, bz, t, col, fx = 0) {
    const L = Math.hypot(bx - ax, by - ay, bz - az) || 1, dx = (bx - ax) / L, dy = (by - ay) / L, dz = (bz - az) / L; let ux = -dz, uz = dx, l = Math.hypot(ux, uz); if (l < .01) { ux = 1; uz = 0; l = 1; } ux /= l; uz /= l; const vx = -uz * dy, vy = uz * dx - ux * dz, vz = ux * dy; t /= 2;
    for (const [p, q] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const ox = (ux * p + vx * q) * t, oy = vy * q * t, oz = (uz * p + vz * q) * t, sx = (q ? ux : vx) * t, sy = (q ? 0 : vy) * t, sz = (q ? uz : vz) * t; this.quad(ax + ox - sx, ay + oy - sy, az + oz - sz, bx + ox - sx, by + oy - sy, bz + oz - sz, bx + ox + sx, by + oy + sy, bz + oz + sz, ax + ox + sx, ay + oy + sy, az + oz + sz, ox, oy, oz, col, fx, 0, L); }
  }
  cyl(x, y, z, r, h, col, n = 8, r2 = r, fx = 0, cap = true) {
    for (let i = 0; i < n; i++) { const a = i / n * 6.2832, b = (i + 1) / n * 6.2832, ca = Math.cos(a), sa = Math.sin(a), cb = Math.cos(b), sb = Math.sin(b); this.quad(x + ca * r, y, z + sa * r, x + cb * r, y, z + sb * r, x + cb * r2, y + h, z + sb * r2, x + ca * r2, y + h, z + sa * r2, ca + cb, 0, sa + sb, col, fx, i, i + 1); }
    if (cap && r2 > .02) for (let i = 1; i < n - 1; i += 2) { const p = k => { const a = (k % n) / n * 6.2832; return [x + Math.cos(a) * r2, z + Math.sin(a) * r2]; }, a = p(0), b = p(i), c = p(i + 1), d = p(Math.min(i + 2, n)); this.quad(a[0], y + h, a[1], b[0], y + h, b[1], c[0], y + h, c[1], d[0], y + h, d[1], 0, 1, 0, col, fx); }
  }
  mesh(material, shadows = true) {
    if (!this.v) return null; const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(this.P), 3)); g.setAttribute('normal', new THREE.BufferAttribute(new Int8Array(this.N), 4, true)); g.setAttribute('color', new THREE.BufferAttribute(new Uint8Array(this.C), 3, true)); g.setAttribute('fx', new THREE.BufferAttribute(new Float32Array(this.X), 2));
    g.setIndex(this.v > 65535 ? new THREE.BufferAttribute(new Uint32Array(this.I), 1) : new THREE.BufferAttribute(new Uint16Array(this.I), 1)); g.computeBoundingSphere(); const m = new THREE.Mesh(g, material); m.position.set(this.ox, 0, this.oz); m.castShadow = m.receiveShadow = shadows; return m;
  }
}

async function pixels(url, size) {
  const img = new Image(); img.src = url; await img.decode();
  const c = document.createElement('canvas'); c.width = c.height = size;
  const g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(img, 0, 0);
  const d = g.getImageData(0, 0, size, size).data, out = new Uint8Array(size * size);
  for (let i = 0; i < out.length; i++) out[i] = d[i * 4];
  return out;
}

export async function loadCity(base = new URL('../city/', import.meta.url).href, onProgress = () => {}) {
  let done = 0; const tick = p => p.then(v => (onProgress(++done / 7), v));
  const get = (n, k) => tick(fetch(base + n).then(r => { if (!r.ok) throw new Error(n + ' ' + r.status); return r[k](); }));
  const [meta, roads, terrain, bin, trees, land, cut] = await Promise.all([
    get('city.json', 'json'), get('roads.json', 'json'), get('terrain.bin', 'arrayBuffer'), get('buildings.bin', 'arrayBuffer'),
    get('trees.bin', 'arrayBuffer'), tick(pixels(base + 'land.png', 2048)), tick(pixels(base + 'cut.png', 4096))]);
  return new City(meta, roads, new Uint16Array(terrain), bin, new Int16Array(trees), land, cut);
}

export class City {
  constructor(meta, roads, terrain, bin, trees, land, cut) {
    Object.assign(this, { meta, terrain, land, cut, half: meta.half, stations: meta.stations, labels: meta.labels, waters: meta.waters, signals: meta.signals, metro: meta.metro });
    this.uniforms = { uNight: { value: 0 }, uWet: { value: 0 }, uTime: { value: 0 } };
    this.skip = new Set(); this._parseBuildings(bin); this._parseRoads(roads); this._parseTrees(trees);
  }

  // ---- coordinates
  toWorld(lat, lon) { const m = this.meta; return { x: (lon - m.origin[1]) * m.mPerDeg[0], z: -(lat - m.origin[0]) * m.mPerDeg[1] }; }
  toLatLon(x, z) { const m = this.meta; return { lat: m.origin[0] - z / m.mPerDeg[1], lon: m.origin[1] + x / m.mPerDeg[0] }; }

  // ---- terrain, triangulated exactly like the mesh
  ground(x, z) {
    const { n, cell } = this.meta.terrain, T = this.terrain;
    const fx = clamp((x + this.half) / cell, 0, n - 1.001), fz = clamp((z + this.half) / cell, 0, n - 1.001);
    const i = fx | 0, j = fz | 0, u = fx - i, v = fz - j, k = j * n + i;
    const a = T[k], b = T[k + 1], c = T[k + n], d = T[k + n + 1];
    return (u + v < 1 ? a + (b - a) * u + (c - a) * v : d + (c - d) * (1 - u) + (b - d) * (1 - v)) / 100;
  }
  landAt(x, z) { const s = 2048 / (2 * this.half); return this.land[clamp((z + this.half) * s | 0, 0, 2047) * 2048 + clamp((x + this.half) * s | 0, 0, 2047)]; }
  isCut(x, z) {
    const s = 4096 / (2 * this.half), fx = clamp((x + this.half) * s - .5, 0, 4094), fz = clamp((z + this.half) * s - .5, 0, 4094);
    const i = fx | 0, j = fz | 0, u = fx - i, v = fz - j, k = j * 4096 + i, C = this.cut;
    return (C[k] * (1 - u) + C[k + 1] * u) * (1 - v) + (C[k + 4096] * (1 - u) + C[k + 4097] * u) * v > 127;
  }

  // ---- roads
  _parseRoads(data) {
    this.roadClasses = data.classes; this.roadNames = data.names;
    this.roads = data.roads.map((r, id) => {
      const src = r.p, off = r.y, P = [], Y = [], max = r.c < 5 ? 12 : 16;
      for (let i = 0; i < src.length / 2; i++) {
        const x = src[i * 2], z = src[i * 2 + 1], y = off ? off[i] : 0;
        if (i) {
          const px = src[i * 2 - 2], pz = src[i * 2 - 1], py = off ? off[i - 1] : 0, n = Math.ceil(Math.hypot(x - px, z - pz) / max);
          for (let k = 1; k < n; k++) { P.push(px + (x - px) * k / n, pz + (z - pz) * k / n); Y.push(py + (y - py) * k / n); }
        }
        P.push(x, z); Y.push(y);
      }
      return { id, cls: data.classes[r.c], rank: r.c, width: r.w, oneway: !!r.o, name: r.n === undefined ? '' : data.names[r.n], bridge: r.b === 1, tunnel: r.b === -1, pts: new Float32Array(P), off: new Float32Array(Y), n: Y.length };
    });
    const ends = new Map(), key = (r, i) => Math.round(r.pts[i * 2] * 5) + ',' + Math.round(r.pts[i * 2 + 1] * 5); // a way that simply carries on into the next one is no junction
    for (const r of this.roads) for (const i of [0, r.n - 1]) { const k = key(r, i); let l = ends.get(k); if (!l) ends.set(k, l = []); l.push(r); }
    for (const r of this.roads) { r.len = new Float32Array(r.n); for (let i = 1; i < r.n; i++) r.len[i] = r.len[i - 1] + Math.hypot(r.pts[i * 2] - r.pts[i * 2 - 2], r.pts[i * 2 + 1] - r.pts[i * 2 - 1]);
      r.ends = [0, r.n - 1].map(i => { const l = ends.get(key(r, i)), x = r.pts[i * 2], z = r.pts[i * 2 + 1]; if (l.length === 2 && l[0] !== l[1] && Math.abs(l[0].rank % 9 - l[1].rank % 9) < 2) return -1; const w = Math.max(3, ...l.filter(o => o !== r).map(o => o.width / 2)); return r.rank < 5 && r.len[r.n - 1] > 34 && Math.abs(r.off[i]) < .3 && this.signals.some(s => Math.hypot(s[0] - x, s[1] - z) < 40) ? w + 100 : w; }); }
    const C = 40, G = Math.ceil(2 * this.half / C); this._rg = { C, G };
    const segR = [], segI = []; const count = new Uint32Array(G * G + 1), list = [];
    for (const r of this.roads) for (let i = 0; i < r.n - 1; i++) {
      const s = segR.length; segR.push(r.id); segI.push(i); const w = r.width / 2 + 1, p = r.pts, k = i * 2;
      const x0 = clamp((Math.min(p[k], p[k + 2]) - w + this.half) / C | 0, 0, G - 1), x1 = clamp((Math.max(p[k], p[k + 2]) + w + this.half) / C | 0, 0, G - 1);
      const z0 = clamp((Math.min(p[k + 1], p[k + 3]) - w + this.half) / C | 0, 0, G - 1), z1 = clamp((Math.max(p[k + 1], p[k + 3]) + w + this.half) / C | 0, 0, G - 1);
      for (let z = z0; z <= z1; z++) for (let x = x0; x <= x1; x++) { list.push(z * G + x, s); count[z * G + x + 1]++; }
    }
    for (let i = 0; i < G * G; i++) count[i + 1] += count[i];
    const items = new Uint32Array(list.length / 2), at = count.slice();
    for (let i = 0; i < list.length; i += 2) items[at[list[i]]++] = list[i + 1];
    Object.assign(this._rg, { start: count, items, segR: Uint32Array.from(segR), segI: Uint32Array.from(segI) });
  }
  _eachSeg(x, z, rad, fn) {
    const { C, G, start, items, segR, segI } = this._rg, c = v => clamp((v + this.half) / C | 0, 0, G - 1);
    for (let j = c(z - rad); j <= c(z + rad); j++) for (let i = c(x - rad); i <= c(x + rad); i++)
      for (let k = start[j * G + i]; k < start[j * G + i + 1]; k++) {
        const r = this.roads[segR[items[k]]], q = segI[items[k]], p = r.pts, ax = p[q * 2], az = p[q * 2 + 1], dx = p[q * 2 + 2] - ax, dz = p[q * 2 + 3] - az;
        const L2 = dx * dx + dz * dz || 1, t = clamp(((x - ax) * dx + (z - az) * dz) / L2, 0, 1), ex = x - ax - dx * t, ez = z - az - dz * t;
        fn(r, q, t, Math.sqrt(ex * ex + ez * ez), dx, dz, Math.sqrt(L2));
      }
  }
  /** Height of road r, segment i, fraction t, at world point x,z (the point may be off the centre line). */
  roadY(r, i, t, x, z) {
    const o = r.off[i] + (r.off[i + 1] - r.off[i]) * t, k = Math.min(1, Math.abs(o)), p = r.pts, lift = .1 + (14 - r.rank) * .006;
    if (k === 0) return this.ground(x, z) + lift;
    const cx = p[i * 2] + (p[i * 2 + 2] - p[i * 2]) * t, cz = p[i * 2 + 1] + (p[i * 2 + 3] - p[i * 2 + 1]) * t;
    return this.ground(x, z) * (1 - k) + this.ground(cx, cz) * k + o + lift;
  }
  /** What a wheel or foot at x,z rests on. yHint = current height, so flyovers and the road below both work.
   *  Returns {y, kind:'ground'|'road'|'bridge'|'under'|'slab', road, lateral, edge}. edge = metres left to the road's side. */
  surface(x, z, yHint = Infinity) {
    const cut = this.isCut(x, z), g = this.ground(x, z), lim = yHint + 1.3; let best = null, low = null;
    const put = (y, kind, road, lateral, edge) => {
      const c = { y, kind, road, lateral, edge };
      if (y <= lim && (!best || y > best.y)) best = c; if (!low || y < low.y) low = c;
    };
    if (!cut) put(g, 'ground', null, 0, 0);
    this._eachSeg(x, z, 0, (r, i, t, d) => {
      const slack = cut ? 1 : 0; if (d > r.width / 2 + slack) return;
      const o = r.off[i] + (r.off[i + 1] - r.off[i]) * t;
      put(this.roadY(r, i, t, x, z), o > .3 ? 'bridge' : o < -.3 ? 'under' : 'road', r, d, r.width / 2 - d);
      if (r.tunnel) put(g + .1, 'slab', r, d, r.width / 2 - d);
    });
    return best || low || { y: g, kind: 'ground', road: null, lateral: 0, edge: 0 };
  }
  /** Nearest road centre line. filter(road) optional. Returns {road,i,t,x,z,y,dist,dx,dz} with dx,dz a unit direction. */
  nearestRoad(x, z, max = 80, filter = null) {
    let b = null;
    this._eachSeg(x, z, max, (r, i, t, d, dx, dz, L) => { if (d < max && (!b || d < b.dist) && (!filter || filter(r))) b = { road: r, i, t, dist: d, dx: dx / L, dz: dz / L }; });
    if (b) { const p = b.road.pts, i = b.i; b.x = p[i * 2] + (p[i * 2 + 2] - p[i * 2]) * b.t; b.z = p[i * 2 + 1] + (p[i * 2 + 3] - p[i * 2 + 1]) * b.t; b.y = this.roadY(b.road, i, b.t, b.x, b.z); }
    return b;
  }

  // ---- buildings
  _parseBuildings(buf) {
    const D = new DataView(buf), n = this.meta.buildings, U = this.meta.unit;
    const B = this.b = { n, start: new Uint32Array(n + 1 + EXTRA), type: new Uint8Array(n + EXTRA), h: new Float32Array(n + EXTRA), base: new Float32Array(n + EXTRA), xz: new Float32Array(buf.byteLength / 2 + EXTRA * 16) };
    this._mapCount = n; this._solid = new Map(); this._solidIn = new Map();
    let o = 0, v = 0;
    for (let i = 0; i < n; i++) {
      const c = D.getUint8(o); B.type[i] = D.getUint8(o + 1); B.h[i] = D.getUint16(o + 2, true) / 10; o += 4; B.start[i] = v; let g = 1e9;
      for (let k = 0; k < c; k++, o += 4, v++) { const x = B.xz[v * 2] = D.getInt16(o, true) * U, z = B.xz[v * 2 + 1] = D.getInt16(o + 2, true) * U; g = Math.min(g, this.ground(x, z)); }
      B.base[i] = g;
    }
    B.start[n] = v;
    const C = 40, G = Math.ceil(2 * this.half / C); this._bg = { C, G, map: new Map() };
    for (let i = 0; i < n; i++) this._gridBuilding(i);
  }
  _gridBuilding(i) {
    const B = this.b, { C, G, map } = this._bg; let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9;
    for (let k = B.start[i]; k < B.start[i + 1]; k++) { const x = B.xz[k * 2], z = B.xz[k * 2 + 1]; x0 = Math.min(x0, x); x1 = Math.max(x1, x); z0 = Math.min(z0, z); z1 = Math.max(z1, z); }
    const f = q => clamp((q + this.half) / C | 0, 0, G - 1);
    for (let j = f(z0); j <= f(z1); j++) for (let q = f(x0); q <= f(x1); q++) { const id = j * G + q; let l = map.get(id); if (!l) map.set(id, l = []); l.push(i); }
  }
  /** Add a solid prism: it is drawn with its chunk and is part of collide(), buildingAt() and top() like any map building. Call before build().
   *  ring [[x,z],...], h; base (world y of its foot, default the ground), bottom (world y of its underside: things pass below it), type (BUILDING), style (STYLE), seed 0..1, draw, tops (one height per corner for a sloping top; h stays the highest), ghost (drawn only, left out of the collision data). Returns its id. */
  addSolid({ ring, h, base, bottom, type = 2, style = type, seed = .5, draw = true, parapet, tops, ghost = false }) {
    if (tops) { h = Math.max(...tops); parapet = 0; }
    const B = this.b, i = B.n; if (i >= B.type.length) throw new Error('no room for more solids'); let a = 0, g = 1e9, cx = 0, cz = 0;
    ring.forEach((p, k) => { const q = ring[(k + 1) % ring.length]; a += p[0] * q[1] - q[0] * p[1]; g = Math.min(g, this.ground(p[0], p[1])); cx += p[0] / ring.length; cz += p[1] / ring.length; });
    if (a <= 0) { ring = [...ring].reverse(); if (tops) tops = [...tops].reverse(); }
    let v = B.start[i]; for (const p of ring) { B.xz[v * 2] = p[0]; B.xz[v * 2 + 1] = p[1]; v++; }
    B.start[i + 1] = v; B.n = i + 1; B.type[i] = type; B.h[i] = h; B.base[i] = base ?? bottom ?? g; this._solid.set(i, { style, seed: seed * 255 | 0, draw, bottom, floats: base !== undefined || bottom !== undefined, parapet, tops }); if (!ghost) this._gridBuilding(i);
    const C = this.meta.chunk, id = ((cz + this.half) / C | 0) * 64 + ((cx + this.half) / C | 0); let l = this._solidIn.get(id); if (!l) this._solidIn.set(id, l = []); l.push(i); return i;
  }
  /** Change how a map building is drawn and how tall it is, keeping its footprint. crown: let build() put a top on it. Call before build(). */
  restyle(i, { h = this.b.h[i], type = this.b.type[i], style = type, seed = hash(i), parapet, crown = false } = {}) { this.b.h[i] = h; this.b.type[i] = type; this._solid.set(i, { style, seed: seed * 255 | 0, draw: true, floats: false, parapet, crown }); return i; }
  /** Corner list [[x,z],...] of a building. */
  ring(i) { const B = this.b, r = []; for (let k = B.start[i]; k < B.start[i + 1]; k++) r.push([B.xz[k * 2], B.xz[k * 2 + 1]]); return r; }
  _seed(i) { const s = this._solid.get(i); return s ? s.seed : hash(i) * 255 | 0; }
  /** Biggest handy rectangle on a roof: {x,z,ux,uz,l,w} with half length l along (ux,uz) and half width w, or null. */
  _roofBox(i) {
    const R = this.ring(i), n = R.length; let best = 0, ux = 1, uz = 0, a2 = 0, cx = 0, cz = 0;
    for (let k = 0; k < n; k++) { const p = R[k], q = R[(k + 1) % n], dx = q[0] - p[0], dz = q[1] - p[1], L = Math.hypot(dx, dz), c = p[0] * q[1] - q[0] * p[1]; a2 += c; cx += (p[0] + q[0]) * c; cz += (p[1] + q[1]) * c; if (L > best) { best = L; ux = dx / L; uz = dz / L; } }
    if (Math.abs(a2) < 8) return null; cx /= 3 * a2; cz /= 3 * a2;
    if (!inRing(R, cx, cz)) return null;
    const ray = (dx, dz) => { let m = 1e9; for (let k = 0; k < n; k++) { const p = R[k], q = R[(k + 1) % n], ex = q[0] - p[0], ez = q[1] - p[1], D = dx * ez - dz * ex; if (Math.abs(D) < 1e-6) continue; const t = ((p[0] - cx) * ez - (p[1] - cz) * ex) / D, u = ((p[0] - cx) * dz - (p[1] - cz) * dx) / D; if (t > 0 && u >= 0 && u <= 1 && t < m) m = t; } return m; };
    let l = Math.min(ray(ux, uz), ray(-ux, -uz)), w = Math.min(ray(-uz, ux), ray(uz, -ux));
    for (let k = 0; k < 6; k++) { if ([[1, 1], [1, -1], [-1, 1], [-1, -1]].every(([p, q]) => inRing(R, cx + ux * l * p * .97 - uz * w * q * .97, cz + uz * l * p * .97 + ux * w * q * .97))) return { x: cx, z: cz, ux, uz, l, w }; l *= .86; w *= .86; }
    return null;
  }
  /** Lift rooms, plant screens and set-back tops for the taller buildings, as solids, so a bird can sit on them. */
  _crowns() {
    const B = this.b, n = B.n, sub = (b, x, z, l, w) => [[1, 1], [1, -1], [-1, -1], [-1, 1]].map(([p, q]) => [b.x + b.ux * (x + l * p) - b.uz * (z + w * q), b.z + b.uz * (x + l * p) + b.ux * (z + w * q)]);
    for (let i = 0; i < n; i++) {
      const ty = B.type[i], H = B.h[i]; if (this.skip.has(i) || H < 24 || ty === 3 || this._solid.has(i) && !this._solid.get(i).crown) continue; const b = this._roofBox(i); if (!b || b.w < 3) continue;
      const s = this._seed(i) / 255, y = this.top(i), k = hash(i + 77), put = (ring, h, style, base = y) => this.addSolid({ ring, h, base, type: ty, style, seed: s, parapet: .5 });
      if (ty === 1) {
        if (k < .34) { put(sub(b, 0, 0, b.l * .72, b.w * .72), 3.1, 1); put(sub(b, 0, 0, Math.min(4.5, b.l * .4), Math.min(3.5, b.w * .5)), 6.6, STYLE.PLAIN); }
        else if (k < .7) { const o = b.l * .5; for (const q of b.l > 9 ? [-o, o] : [0]) put(sub(b, q, 0, Math.min(3.6, b.l * .3), Math.min(3.2, b.w * .6)), 5.2 + k * 3, STYLE.PLAIN); }
        else { put(sub(b, 0, 0, b.l * .86, b.w * .86), 3.1, 1); put(sub(b, 0, 0, b.l * .58, b.w * .6), 3.1, 1, y + 3.1); put(sub(b, 0, 0, Math.min(3.4, b.l * .3), Math.min(3, b.w * .4)), 4, STYLE.PLAIN, y + 6.2); }
      } else { put(sub(b, 0, 0, b.l * .66, b.w * .6), 3.6 + k * 1.6, STYLE.LOUVRE); if (k > .5) put(sub(b, b.l * .3, 0, Math.min(5, b.l * .25), Math.min(4, b.w * .4)), 7.5, STYLE.PLAIN); }
    }
  }
  eachBuildingNear(x, z, rad, fn) {
    const { C, G, map } = this._bg, f = q => clamp((q + this.half) / C | 0, 0, G - 1), seen = new Set();
    for (let j = f(z - rad); j <= f(z + rad); j++) for (let i = f(x - rad); i <= f(x + rad); i++) { const l = map.get(j * G + i); if (l) for (const b of l) if (!seen.has(b) && !this.skip.has(b)) { seen.add(b); fn(b); } }
  }
  /** Building id whose footprint contains x,z, or -1. Top of it: city.top(id). Raised solids (station halls, bridges) only count when you pass your height y and are above their underside. */
  buildingAt(x, z, y) {
    let hit = -1; const B = this.b;
    this.eachBuildingNear(x, z, 0, i => {
      const u = this._solid.get(i)?.bottom; if (u !== undefined && !(y > u)) return;
      let c = false; const s = B.start[i], e = B.start[i + 1], P = B.xz;
      for (let a = s, b = e - 1; a < e; b = a++) { const az = P[a * 2 + 1], bz = P[b * 2 + 1]; if ((az > z) !== (bz > z) && x < (P[b * 2] - P[a * 2]) * (z - az) / (bz - az) + P[a * 2]) c = !c; }
      if (c && (hit < 0 || this.top(i) > this.top(hit))) hit = i;
    });
    return hit;
  }
  top(i) { return this.b.base[i] + this.b.h[i]; }
  /** Push a vertical cylinder (radius r, feet at y) out of walls. Returns null or {x,z,nx,nz,depth,id}: the corrected position and wall normal. */
  collide(x, z, r, y = -1e9) {
    const B = this.b, P = B.xz; let out = null;
    for (let pass = 0; pass < 2; pass++) {
      let best = null;
      this.eachBuildingNear(x, z, r, i => {
        if (y > this.top(i)) return; if (i >= this._mapCount) { const u = this._solid.get(i).bottom; if (u !== undefined && y + 1.6 < u) return; }
        let inside = false, d2 = 1e18, px = 0, pz = 0, ex = 0, ez = 0; const s = B.start[i], e = B.start[i + 1];
        for (let a = s, b = e - 1; a < e; b = a++) {
          const ax = P[b * 2], az = P[b * 2 + 1], bx = P[a * 2], bz = P[a * 2 + 1], dx = bx - ax, dz = bz - az;
          if ((bz > z) !== (az > z) && x < (ax - bx) * (z - bz) / (az - bz) + bx) inside = !inside;
          const t = clamp(((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1), 0, 1), qx = ax + dx * t, qz = az + dz * t, q = (x - qx) ** 2 + (z - qz) ** 2;
          if (q < d2) { d2 = q; px = qx; pz = qz; const l = Math.hypot(dx, dz) || 1; ex = dz / l; ez = -dx / l; }
        }
        const d = Math.sqrt(d2); if (!inside && d >= r) return;
        const depth = inside ? r + d : r - d; if (best && best.depth >= depth) return;
        const nx = inside || d < 1e-4 ? ex : (x - px) / d, nz = inside || d < 1e-4 ? ez : (z - pz) / d;
        best = { x: px + nx * r, z: pz + nz * r, nx, nz, depth, id: i };
      });
      if (!best) break; out = best; x = best.x; z = best.z;
    }
    return out;
  }
  /** Remove map buildings whose centroid lies within rad of x,z (to put a hand-made one there). Call before build(). */
  claim(x, z, rad) {
    const B = this.b, ids = [];
    this.eachBuildingNear(x, z, rad, i => { let a = 0, b = 0, n = B.start[i + 1] - B.start[i]; for (let k = B.start[i]; k < B.start[i + 1]; k++) { a += B.xz[k * 2]; b += B.xz[k * 2 + 1]; } if (Math.hypot(a / n - x, b / n - z) < rad) ids.push(i); });
    ids.forEach(i => this.skip.add(i)); return ids;
  }
  /** Map trees minus the ones that stand on tarmac, plus the row trees that line most Gurgaon streets. */
  _parseTrees(raw) {
    const out = [], cap = this.half - 60; let last = null; const { C: Q, G, start, items, segR, segI } = this._rg, R = this.roads, H = this.half;
    const onRoad = (x, z, m) => { const c = clamp((z + H) / Q | 0, 0, G - 1) * G + clamp((x + H) / Q | 0, 0, G - 1); for (let k = start[c], e = start[c + 1]; k < e; k++) { const r = R[segR[items[k]]]; if (r.rank > 13) continue; const q = segI[items[k]], p = r.pts, ax = p[q * 2], az = p[q * 2 + 1], dx = p[q * 2 + 2] - ax, dz = p[q * 2 + 3] - az, t = clamp(((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1), 0, 1), ex = x - ax - dx * t, ez = z - az - dz * t, w = r.width / 2 + m; if (ex * ex + ez * ez < w * w && r.off[q] < 3) return true; } return false; };
    const bg = this._bg, B = this.b, walled = (x, z, m) => { const l = bg.map.get(((z + H) / 40 | 0) * bg.G + ((x + H) / 40 | 0)); if (!l) return false; for (const b of l) { let c = false; const s = B.start[b], e = B.start[b + 1], P = B.xz; for (let i = s, j = e - 1; i < e; j = i++) { const ax = P[j * 2], az = P[j * 2 + 1], bx = P[i * 2], bz = P[i * 2 + 1]; if ((bz > z) !== (az > z) && x < (ax - bx) * (z - bz) / (az - bz) + bx) c = !c; const dx = bx - ax, dz = bz - az, t = clamp(((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1), 0, 1); if ((x - ax - dx * t) ** 2 + (z - az - dz * t) ** 2 < m * m) return true; } if (c) return true; } return false; };
    const rail = new Set(), cell = (x, z) => Math.floor(x / 5) * 4096 + Math.floor(z / 5); for (const l of this.metroLines) for (let i = 1; i < l.pts.length; i++) { const a = l.pts[i - 1], b = l.pts[i]; for (let k = 0; k < 6; k++) for (const [u, v] of [[-3, -3], [3, -3], [-3, 3], [3, 3]]) rail.add(cell(a.x + (b.x - a.x) * k / 6 + u, a.z + (b.z - a.z) * k / 6 + v)); }
    for (let i = 0; i < raw.length; i += 3) { const x = raw[i] * .2, z = raw[i + 1] * .2; if (!onRoad(x, z, .5)) out.push(raw[i], raw[i + 1], rail.has(cell(x, z)) ? 3 : raw[i + 2]); } // kind 3: kept low, it stands under the metro
    for (const r of this.roads) {
      if (r.rank < 5 || r.rank > 7 || r.bridge || r.tunnel) continue; const L = r.len[r.n - 1], leafy = .25 + .65 * hash(r.id * 3 + 1); let i = 0;
      for (let d = 15, k = 0; d < L - 14; d += 10 + 9 * hash(r.id + k), k++) {
        while (i < r.n - 2 && r.len[i + 1] < d) i++; if (hash(r.id * 7 + k) > leafy || Math.abs(r.off[i]) > .1) continue; const l = r.len[i + 1] - r.len[i] || 1, t = (d - r.len[i]) / l, s = k & 1 ? 1 : -1, o = s * (r.width / 2 + 2 + hash(r.id + k * 5) * 1.1), dx = (r.pts[i * 2 + 2] - r.pts[i * 2]) / l, dz = (r.pts[i * 2 + 3] - r.pts[i * 2 + 1]) / l, x = r.pts[i * 2] + dx * l * t - dz * o, z = r.pts[i * 2 + 1] + dz * l * t + dx * o;
        if (Math.abs(x) > cap || Math.abs(z) > cap || onRoad(x, z, 1.6) || this.isCut(x, z) || walled(x, z, .7)) continue; out.push(Math.round(x * 5), Math.round(z * 5), hash(r.id + k * 11) > .3 ? 0 : 1);
      }
    }
    const T = this.trees = Int16Array.from(out); const C = this.meta.chunk, m = this._treeChunks = new Map();
    for (let i = 0; i < T.length; i += 3) { const id = ((T[i + 1] * .2 + this.half) / C | 0) * 64 + ((T[i] * .2 + this.half) / C | 0); let l = m.get(id); if (!l) m.set(id, l = []); l.push(i); }
  }

  // ---- drawing
  /** Creates this.group. Call update(camera) every frame; geometry streams in around the camera.
   *  opts: palette[12], range (building draw distance m), treeRange, treeColors[3], shadows, roadColor,
   *  detail (m: roof tanks, kerbs, medians, lamp posts, balconies; 0 = off; phones default lower), scrub (m: bushes on open ground; 0 = off),
   *  crowns (tops on tall buildings), lampGlow (street-light points at night), wires (cables between the small street poles), trains */
  build(opts = {}) {
    const o = this.opts = { palette: DRY_PALETTE, range: 3500, treeRange: PHONE ? 900 : 1500, nearTrees: PHONE ? 110 : 280, treeColors: ['#6f7a5a', '#7b7e60', '#667453'], shadows: true, roadColor: '#505152', detail: PHONE ? 200 : 360, scrub: PHONE ? 0 : 240, crowns: true, wires: true, lampGlow: true, trains: true, ...opts };
    this.group = new THREE.Group(); this.group.name = 'gurgaon'; this._chunks = new Map(); this._ticks = []; if (o.crowns) this._crowns();
    this.materials = { building: buildingMaterial(this.uniforms), road: roadMaterial(this.uniforms, o.roadColor), concrete: new THREE.MeshStandardMaterial({ color: '#a9a498', roughness: .95, side: THREE.DoubleSide }), detail: detailMaterial(this.uniforms) };
    this._ground(); this._water(); this._metro(); this._treeGeo();
    const C = this.meta.chunk, N = Math.ceil(2 * this.half / C), roadsIn = new Map();
    for (const r of this.roads) for (let i = 0; i < r.n - 1; i++) {
      const id = ((r.pts[i * 2 + 1] + this.half) / C | 0) * 64 + ((r.pts[i * 2] + this.half) / C | 0); let l = roadsIn.get(id); if (!l) roadsIn.set(id, l = []);
      const last = l[l.length - 1]; if (last && last.r === r && last.b === i) last.b = i + 1; else l.push({ r, a: i, b: i + 1 });
    }
    const first = new Map(); let idx = 0; for (const [cx, cz, , n] of this.meta.chunks) { first.set(cz * 64 + cx, [idx, n]); idx += n; }
    for (let z = 0; z < N; z++) for (let x = 0; x < N; x++) { const id = z * 64 + x; this._chunks.set(id, { id, x: (x + .5) * C - this.half, z: (z + .5) * C - this.half, b: first.get(id), solids: this._solidIn.get(id), roads: roadsIn.get(id), trees: this._treeChunks.get(id), group: null }); }
    for (const f of this._onBuild || []) f(this);
    return this.group;
  }
  /** Run fn(city) at the end of build(), with city.group and city.materials ready. Push to city._ticks there for a call each update(camera). */
  onBuild(fn) { (this._onBuild ||= []).push(fn); }
  /** Stream chunks. budget = ms of building work allowed this frame. Returns how many chunks in range are still missing. */
  update(camera, budget = 5) {
    const p = camera.position, o = this.opts, R = this.meta.chunk * .71; let missing = []; this._todo = null;
    for (const c of this._chunks.values()) {
      const d = Math.max(0, Math.hypot(c.x - p.x, c.z - p.z) - R); c.d = d;
      if (d < o.range && !c.group) missing.push(c);
      if (c.group) { c.group.visible = d < o.range; this._treeLOD(c, d); if (c.detail || d < o.detail) this._detailLOD(c, d); }
    }
    this._lampGlow(camera); for (const f of this._ticks) f(camera);
    if (missing.length) {
      missing.sort((a, b) => a.d - b.d); const t = performance.now(); let k = 0;
      do { this._chunk(missing[k++]); } while (k < missing.length && performance.now() - t < budget);
      return missing.length - k;
    }
    if (this._todo) { const c = this._todo; this._todo = null; this._detail(c); }
    return 0;
  }
  /** Build everything within rad of a point before play starts. */
  async warm(x, z, rad, onProgress = () => {}) {
    const l = [...this._chunks.values()].filter(c => !c.group && Math.hypot(c.x - x, c.z - z) < rad + 283); let t = performance.now();
    for (let i = 0; i < l.length; i++) { this._chunk(l[i]); if (performance.now() - t > 40) { onProgress(i / l.length * .8); await new Promise(r => setTimeout(r)); t = performance.now(); } }
    for (const c of this._chunks.values()) if (c.group && !c.detail && Math.hypot(c.x - x, c.z - z) < this.opts.detail + 284) { this._detail(c); if (performance.now() - t > 40) { onProgress(.9); await new Promise(r => setTimeout(r)); t = performance.now(); } }
    onProgress(1);
  }
  _chunk(c) {
    const g = c.group = new THREE.Group(); g.position.set(c.x, 0, c.z);
    if (c.b || c.solids) { const m = this._buildingMesh(c); if (m) g.add(m); }
    if (c.roads) for (const m of this._roadMesh(c)) g.add(m);
    this.group.add(g);
  }
  _buildingMesh(c) {
    const B = this.b, ids = []; let nv = 0, ni = 0; if (c.b) for (let i = c.b[0]; i < c.b[0] + c.b[1]; i++) if (!this.skip.has(i)) ids.push(i);
    if (c.solids) for (const i of c.solids) if (!this.skip.has(i) && this._solid.get(i).draw) ids.push(i);
    for (const i of ids) { const k = B.start[i + 1] - B.start[i]; nv += k * 6; ni += k * 6 + (k - 2) * 6; }
    if (!nv) return null;
    const pos = new Float32Array(nv * 3), nor = new Int8Array(nv * 4), uv = new Float32Array(nv * 2), info = new Uint8Array(nv * 4), ind = new Uint32Array(ni); let v = 0, q = 0, ty, seed, H8;
    const put = (x, y, z, nx, ny, nz, u, w, roof) => { const a = v * 3, b = v * 4; pos[a] = x; pos[a + 1] = y; pos[a + 2] = z; nor[b] = nx * 127; nor[b + 1] = ny * 127; nor[b + 2] = nz * 127; uv[v * 2] = u; uv[v * 2 + 1] = w; info[b] = ty; info[b + 1] = seed; info[b + 2] = H8; info[b + 3] = roof; v++; };
    for (const i of ids) {
      const S = this._solid.get(i), a = B.start[i], k = B.start[i + 1] - a, y0 = B.base[i], H = B.h[i], foot = S?.floats ? 0 : -2, ring = []; let along = 0;
      const T = S?.tops; let long = 0, rx = 1, rz = 0; ty = S ? S.style : B.type[i]; seed = S ? S.seed : hash(i) * 255 | 0; H8 = Math.min(255, H); const par = S?.parapet ?? (ty === 0 ? .9 : ty === 3 ? 0 : 1.2);
      for (let j = 0; j < k; j++) {
        const m = a + (j + 1) % k, x0 = B.xz[(a + j) * 2] - c.x, z0 = B.xz[(a + j) * 2 + 1] - c.z, x1 = B.xz[m * 2] - c.x, z1 = B.xz[m * 2 + 1] - c.z, L = Math.hypot(x1 - x0, z1 - z0) || 1, nx = (z1 - z0) / L, nz = -(x1 - x0) / L, A = v, Ha = T ? T[j] : H, Hb = T ? T[(j + 1) % k] : H;
        put(x0, y0 + foot, z0, nx, 0, nz, along, foot, 0); put(x0, y0 + Ha + par, z0, nx, 0, nz, along, Ha + par, 0); put(x1, y0 + Hb + par, z1, nx, 0, nz, along + L, Hb + par, 0); put(x1, y0 + foot, z1, nx, 0, nz, along + L, foot, 0);
        ind[q++] = A; ind[q++] = A + 1; ind[q++] = A + 2; ind[q++] = A; ind[q++] = A + 2; ind[q++] = A + 3; along += L; if (L > long) { long = L; rx = -nz; rz = nx; } ring.push(new THREE.Vector2(x0, z0));
      }
      const r0 = v, F = THREE.ShapeUtils.triangulateShape(ring, []); ring.forEach((p, j) => put(p.x, y0 + (T ? T[j] : H), p.y, 0, 1, 0, p.x * rx + p.y * rz, p.y * rx - p.x * rz, 255));
      for (const f of F) { ind[q++] = r0 + f[0]; ind[q++] = r0 + f[2]; ind[q++] = r0 + f[1]; }
      if (S?.bottom !== undefined) { const r1 = v; for (const p of ring) put(p.x, y0, p.y, 0, -1, 0, p.x, p.y, 200); for (const f of F) { ind[q++] = r1 + f[0]; ind[q++] = r1 + f[1]; ind[q++] = r1 + f[2]; } }
    }
    const g = new THREE.BufferGeometry(), F = (n, a, s, z) => g.setAttribute(n, new THREE.BufferAttribute(a.subarray(0, v * s), s, z)); F('position', pos, 3); F('normal', nor, 4, true); F('fuv', uv, 2); F('info', info, 4);
    g.setIndex(new THREE.BufferAttribute(ind.subarray(0, q), 1)); g.computeBoundingSphere();
    const m = new THREE.Mesh(g, this.materials.building); m.castShadow = m.receiveShadow = this.opts.shadows; c.buildings = m; return m;
  }
  _roadMesh(c) {
    const pos = [], ruv = [], rin = [], ind = [], cp = [], ci = []; let v = 0;
    const quad = (a, b, d, e) => { const k = cp.length / 3; cp.push(...a, ...b, ...d, ...e); ci.push(k, k + 1, k + 2, k, k + 2, k + 3); };
    for (const { r, a, b } of c.roads) {
      const p = r.pts, w = r.width / 2, dir = i => { const l = Math.hypot(p[i * 2 + 2] - p[i * 2], p[i * 2 + 3] - p[i * 2 + 1]) || 1; return [(p[i * 2 + 2] - p[i * 2]) / l, (p[i * 2 + 3] - p[i * 2 + 1]) / l]; };
      const total = r.len[r.n - 1], row = []; let gap = 0;
      for (let i = a; i <= b; i++) {
        const d0 = i ? dir(i - 1) : dir(0), d1 = i < r.n - 1 ? dir(i) : d0; let nx = -(d0[1] + d1[1]), nz = d0[0] + d1[0]; const l = Math.hypot(nx, nz) || 1; nx /= l; nz /= l; const k = Math.min(1.6, 1 / Math.max(.5, nx * -d1[1] + nz * d1[0]));
        const x = p[i * 2], z = p[i * 2 + 1], s = Math.min(i, r.n - 2), t = i === s ? 0 : 1, [J0, J1] = r.ends, E0 = J0 < 0 ? 999 : r.len[i] - J0 % 100, E1 = J1 < 0 ? 999 : total - r.len[i] - J1 % 100, e = Math.min(E0, E1), zeb = (E0 < E1 ? J0 : J1) >= 100 ? .25 : 0;
        const L = [x + nx * w * k, 0, z + nz * w * k], R = [x - nx * w * k, 0, z - nz * w * k]; L[1] = this.roadY(r, s, t, L[0], L[2]); R[1] = this.roadY(r, s, t, R[0], R[2]);
        pos.push(L[0] - c.x, L[1], L[2] - c.z, R[0] - c.x, R[1], R[2] - c.z); ruv.push(-w, r.len[i], w, r.len[i]); for (let q = 0; q < 2; q++) rin.push(w, r.rank + zeb, r.oneway ? 1 : 0, e);
        if (i > a) ind.push(v - 2, v, v - 1, v, v + 1, v - 1); v += 2;
        const o = r.off[i]; row.push({ L, R, o, x, z }); const q = row[row.length - 2]; if (!q) continue;
        const lo = Math.max(Math.abs(o), Math.abs(q.o)), up = (P, h) => [P[0] - c.x, P[1] + h, P[2] - c.z], at = (P, y) => [P[0] - c.x, y, P[2] - c.z];
        if (Math.min(o, q.o) > .8 || (r.bridge && lo > .3)) {
          for (const S of ['L', 'R']) quad(up(q[S], -.9), up(q[S], .85), up(row.at(-1)[S], .85), up(row.at(-1)[S], -.9));
          quad(up(q.L, -.9), up(q.R, -.9), up(R, -.9), up(L, -.9)); gap += Math.hypot(x - q.x, z - q.z);
          if (o > 3.2 && gap > 28) { gap = 0; const g0 = this.ground(x, z) - 1, y1 = L[1] - .9, W = Math.min(w * .35, 2.2), ux = d0[0], uz = d0[1], cc = [[-W, -.8], [W, -.8], [W, .8], [-W, .8]].map(([m, n]) => [x + nx * m + ux * n, 0, z + nz * m + uz * n]); if (this.surface(x, z, g0 + 2).kind === 'ground' || r.width > 8) for (let j = 0; j < 4; j++) quad(at(cc[j], g0), at(cc[j], y1), at(cc[(j + 1) % 4], y1), at(cc[(j + 1) % 4], g0)); }
        } else if (Math.min(o, q.o) < -.3) {
          for (const S of ['L', 'R']) quad(up(q[S], 0), at(q[S], this.ground(q[S][0], q[S][2]) + (r.tunnel ? .1 : .8)), at(row.at(-1)[S], this.ground(row.at(-1)[S][0], row.at(-1)[S][2]) + (r.tunnel ? .1 : .8)), up(row.at(-1)[S], 0));
          for (const S of ['L', 'R']) { // footpath that hides the ragged edge of the ground cut-out
            const sg = S === 'L' ? 1 : -1, C = row.at(-1)[S], out = P => { const X = P[0] + nx * sg * 3.2, Z = P[2] + nz * sg * 3.2; return [X - c.x, this.ground(X, Z) + .06, Z - c.z]; };
            quad(at(q[S], this.ground(q[S][0], q[S][2]) + .06), at(C, this.ground(C[0], C[2]) + .06), out(C), out(q[S]));
          }
          if (r.tunnel) { const e = 1.1, ex = S => [S[0] + (S === L || S === q.L ? nx : -nx) * e, 0, S[2] + (S === L || S === q.L ? nz : -nz) * e], T = [q.L, q.R, R, L].map(ex).map(S => at(S, this.ground(S[0], S[2]) + .08)); quad(...T); quad(...T.map(S => [S[0], S[1] - .7, S[2]])); }
        }
      }
      for (const i of [a, b]) if (i === 0 || i === r.n - 1) {
        const s = i ? r.n - 2 : 0, x = p[i * 2], z = p[i * 2 + 1], d = dir(s), sg = i ? 1 : -1, k = v, A0 = Math.atan2(d[1] * sg, d[0] * sg);
        const add = (x, z) => { pos.push(x - c.x, this.roadY(r, s, i ? 1 : 0, x, z) - .01, z - c.z); ruv.push(0, 0); rin.push(w, r.rank, 2, 0); v++; };
        add(x, z); for (let j = 0; j <= 6; j++) add(x + Math.cos(A0 - Math.PI / 2 + j * Math.PI / 6) * w, z + Math.sin(A0 - Math.PI / 2 + j * Math.PI / 6) * w); for (let j = 1; j <= 6; j++) ind.push(k, k + j + 1, k + j);
      }
    }
    const out = [], g = new THREE.BufferGeometry(), F = (n, a, s) => g.setAttribute(n, new THREE.Float32BufferAttribute(a, s));
    F('position', pos, 3); F('ruv', ruv, 2); F('rin', rin, 4); g.setIndex(ind); const nn = new Float32Array(pos.length); for (let i = 1; i < nn.length; i += 3) nn[i] = 1; g.setAttribute('normal', new THREE.BufferAttribute(nn, 3));
    const m = new THREE.Mesh(g, this.materials.road); m.receiveShadow = this.opts.shadows; out.push(m); c.roadMesh = m;
    if (cp.length) { const h = new THREE.BufferGeometry(); h.setAttribute('position', new THREE.Float32BufferAttribute(cp, 3)); h.setIndex(ci); h.computeVertexNormals(); const k = new THREE.Mesh(h, this.materials.concrete); k.castShadow = k.receiveShadow = this.opts.shadows; out.push(k); }
    return out;
  }
  _ground() {
    const { n, cell } = this.meta.terrain, H = this.half, pal = this.opts.palette.map(c => new THREE.Color(c)), S = 2048;
    const px = new Uint8Array(S * S * 4), lut = new Uint32Array(12 * 32), lb = new Uint8Array(lut.buffer), W = new Uint32Array(px.buffer), veg = [.85, .36, .3, .55, 1, .05, 0, .3, .25, .4, .8, .95]; // alpha = how much scrub grows there
    for (let k = 0; k < 12; k++) for (let v = 0; v < 32; v++) { const c = pal[k] || pal[0], q = .94 + v / 32 * .12, i = (k * 32 + v) * 4; lb[i] = Math.pow(c.r, 1 / 2.2) * 255 * q; lb[i + 1] = Math.pow(c.g, 1 / 2.2) * 255 * q; lb[i + 2] = Math.pow(c.b, 1 / 2.2) * 255 * q; lb[i + 3] = veg[k] * 255; }
    let rnd = 1; for (let i = 0; i < S * S; i++) { rnd = rnd * 1664525 + 1013904223 | 0; W[i] = lut[(this.land[i] < 12 ? this.land[i] : 0) * 32 + (rnd >>> 27)]; }
    const tc = this.opts.treeColors.map(c => { const k = new THREE.Color(c); return [Math.pow(k.r * .55, 1 / 2.2) * 255, Math.pow(k.g * .55, 1 / 2.2) * 255, Math.pow(k.b * .5, 1 / 2.2) * 255]; }), TT = this.trees; // trees tint the ground, so the city stays leafy past treeRange
    for (let i = 0; i < TT.length; i += 3) { const u = clamp((TT[i] * .2 + H) * S / (2 * H) | 0, 0, S - 2), v = clamp((TT[i + 1] * .2 + H) * S / (2 * H) | 0, 0, S - 2), k = tc[TT[i + 2]] || tc[0], o = (v * S + u) * 4; for (const [q, w] of [[o, .62], [o + 4, .28], [o + S * 4, .28]]) for (let j = 0; j < 3; j++) px[q + j] += (k[j] - px[q + j]) * w; }
    const map = new THREE.DataTexture(px, S, S); map.colorSpace = THREE.SRGBColorSpace; map.anisotropy = 8; map.magFilter = THREE.LinearFilter; map.minFilter = THREE.LinearMipmapLinearFilter; map.generateMipmaps = true; map.needsUpdate = true;
    const cut = new THREE.DataTexture(this.cut, 4096, 4096, THREE.RedFormat); cut.magFilter = cut.minFilter = THREE.LinearFilter; cut.needsUpdate = true;
    const mat = this.materials.ground = new THREE.MeshStandardMaterial({ map, roughness: 1, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 6 });
    mat.onBeforeCompile = s => {
      Object.assign(s.uniforms, this.uniforms, { uCut: { value: cut } });
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vW;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvW=position;');
      s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vW;uniform sampler2D uCut;uniform float uWet,uNight;' + NOISE + SKY)
        .replace('#include <map_fragment>', `if(texture2D(uCut,vMapUv).r>.5)discard;
          vec4 gm=texture2D(map,vMapUv);diffuseColor.rgb*=gm.rgb;
          float gp=fwidth(vW.x)+fwidth(vW.z),gf=1.-smoothstep(.15,1.2,gp),gc=1.-smoothstep(.02,.18,gp);
          float n1=vn(vW.xz*.021),n2=vn(vW.xz*.11+9.),n3=vn(vW.xz*.53+3.),n4=gf>0.?vn(vW.xz*2.7):.5;
          diffuseColor.rgb*=.72+.36*mix(n1,n2,.5);diffuseColor.rgb*=mix(1.,.86+.28*n4,gf);
          float sc=smoothstep(.60-.30*gm.a,.80-.2*gm.a,n1*.35+n2*.4+n3*.25)*gm.a; // scrub, denser where the land lies open
          diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.150,.152,.066)*(.7+.7*n4),sc*mix(.55,.8,gf*n3));
          float gr=smoothstep(.48,.72,vn(vW.xz*.007+20.)*.5+n1*.3+n2*.2)*gm.a;diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.150,.165,.066)*(.75+.5*n3),gr*.72); // rough grass in broad patches
          if(gm.a>.2){float tk=1.-smoothstep(.0,.05,abs(vn(vW.xz*.014+40.)-.5));diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.47,.38,.26),tk*.30*gm.a*(1.-sc));} // worn paths
          if(gc>0.){diffuseColor.rgb*=mix(1.,.80+.24*vn(vW.xz*6.3)+.18*vn(vW.xz*29.),gc);diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.32,.30,.27),gc*smoothstep(.80,.95,vn(vW.xz*13.+70.))*.4);}
          diffuseColor.rgb*=1.-.4*uWet;`).replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor=mix(1.,.55,uWet*vn(vW.xz*.08));').replace('#include <opaque_fragment>', PUDDLE.replace('mix(.25,1.,pd)', '.55*pd'));
    };
    const T = 61, g = new THREE.Group(); // 8x8 tiles of 61 cells = 488
    for (let tz = 0; tz < 8; tz++) for (let tx = 0; tx < 8; tx++) {
      const P = new Float32Array(62 * 62 * 3), UV = new Float32Array(62 * 62 * 2), I = []; let k = 0;
      for (let j = 0; j <= T; j++) for (let i = 0; i <= T; i++, k++) { const gx = tx * T + i, gz = tz * T + j; P.set([gx * cell - H, this.terrain[gz * n + gx] / 100, gz * cell - H], k * 3); UV.set([gx / (n - 1), gz / (n - 1)], k * 2); if (i < T && j < T) I.push(k, k + 62, k + 1, k + 1, k + 62, k + 63); }
      const q = new THREE.BufferGeometry(); q.setAttribute('position', new THREE.BufferAttribute(P, 3)); q.setAttribute('uv', new THREE.BufferAttribute(UV, 2)); q.setIndex(I); q.computeVertexNormals(); const m = new THREE.Mesh(q, mat); m.receiveShadow = this.opts.shadows; g.add(m);
    }
    this.groundGroup = g; this.group.add(g);
  }
  _water() {
    const P = [], I = [];
    for (const w of this.waters) {
      const r = []; let y = 1e9; for (let i = 0; i < w.length - 2; i += 2) { r.push(new THREE.Vector2(w[i], w[i + 1])); y = Math.min(y, this.ground(w[i], w[i + 1])); }
      if (r.length < 3) continue; if (THREE.ShapeUtils.isClockWise(r)) r.reverse(); const k = P.length / 3; for (const p of r) P.push(p.x, this.ground(p.x, p.y) + .07, p.y); for (const f of THREE.ShapeUtils.triangulateShape(r, [])) I.push(k + f[0], k + f[2], k + f[1]);
    }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setIndex(I); g.computeVertexNormals();
    this.waterMesh = new THREE.Mesh(g, this.materials.water = new THREE.MeshStandardMaterial({ color: '#4c6663', roughness: .12, metalness: .1, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -2 })); this.group.add(this.waterMesh);
  }
  /** Rail deck height above ground, metres. */
  static RAIL = 11.5;
  /** Centre lines of the elevated tracks, [{name, pts:[Vector3]}], y = rail deck. Ready before build() too. */
  get metroLines() {
    return this._lines ||= this.metro.filter(m => !m.u).map(m => {
      const p = m.p, out = []; for (let i = 0; i < p.length / 2; i++) { if (i) { const a = [p[i * 2 - 2], p[i * 2 - 1]], n = Math.ceil(Math.hypot(p[i * 2] - a[0], p[i * 2 + 1] - a[1]) / 14); for (let k = 1; k <= n; k++) out.push([a[0] + (p[i * 2] - a[0]) * k / n, a[1] + (p[i * 2 + 1] - a[1]) * k / n]); } else out.push([p[0], p[1]]); }
      const ys = out.map(q => this.ground(...q)), sm = ys.map((_, i) => { let s = 0, c = 0; for (let k = Math.max(0, i - 12); k <= Math.min(ys.length - 1, i + 12); k++) { s += ys[k]; c++; } return s / c + City.RAIL; });
      return { name: m.n, pts: out.map((q, i) => new THREE.Vector3(q[0], sm[i], q[1])) };
    });
  }
  _metro() {
    const boxes = [], add = (g, x, y, z, r = 0) => { g.rotateY(r); g.translate(x, y, z); boxes.push(g); };
    for (const { pts } of this.metroLines) {
      const out = pts.map(p => [p.x, p.z]), sm = pts.map(p => p.y); let gap = 20;
      out.forEach((q, i) => {
        if (!i) return; const a = out[i - 1], L = Math.hypot(q[0] - a[0], q[1] - a[1]), r = Math.atan2(q[0] - a[0], q[1] - a[1]), x = (q[0] + a[0]) / 2, z = (q[1] + a[1]) / 2, y = (sm[i] + sm[i - 1]) / 2;
        const pitch = Math.atan2(sm[i - 1] - sm[i], L), deck = new THREE.BoxGeometry(4.8, 1.1, L + .3); deck.rotateX(pitch); add(deck, x, y - .7, z, r);
        for (const s of [-1, 1]) { const w = new THREE.BoxGeometry(.2, 1.1, L + .3); w.translate(2.3 * s, 0, 0); w.rotateX(pitch); add(w, x, y + .2, z, r); }
        if ((gap += L) > 28) { gap = 0; const g = this.ground(...q); if (this.surface(q[0], q[1], g + 2).kind !== 'under') { const c = new THREE.CylinderGeometry(.95, .95, sm[i] - g, 10); add(c, q[0], (sm[i] + g) / 2 - 1, q[1]); add(new THREE.BoxGeometry(5, 1.2, 2), q[0], sm[i] - 1.7, q[1], r); } }
      });
    }
    if (boxes.length) { const g = THREE.mergeGeometries(boxes.map(b => { b.deleteAttribute('uv'); return b; })); const m = this.metroMesh = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ color: '#c3beb3', roughness: .9 })); m.castShadow = m.receiveShadow = this.opts.shadows; this.group.add(m); }
  }
  _treeGeo() {
    const leaf = (seed, n, w, h) => { // a clump of small leaves on a clear ground
      const c = document.createElement('canvas'); c.width = c.height = 128; const g = c.getContext('2d'); g.fillStyle = 'rgba(120,120,110,0)'; g.fillRect(0, 0, 128, 128);
      for (let i = 0; i < n; i++) { const a = hash(seed + i) * 6.283, r = Math.pow(hash(seed + i + .3), .6) * 56, v = 120 + hash(seed + i + .6) * 135 | 0; g.save(); g.translate(64 + Math.cos(a) * r, 64 + Math.sin(a) * r); g.rotate(hash(seed + i + .8) * 6.283); g.fillStyle = `rgb(${v},${v},${v * .9 | 0})`; g.beginPath(); g.ellipse(0, 0, w, h, 0, 0, 6.3); g.fill(); g.restore(); }
      const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t;
    };
    const build = (cards, trunk) => {
      const P = [], N = [], C = [], U = [], I = []; let v = 0;
      for (const [x, y, z, s, cy, dark] of cards) for (let k = 0; k < 2; k++) {
        const a = hash(x * 7 + y * 3 + z + k * 9) * 3.14 + k * 1.57, t = (hash(x + y * 5 + z * 3 + k) - .5) * 1.5, ux = Math.cos(a), uz = Math.sin(a), wx = -uz * Math.sin(t), wy = Math.cos(t), wz = ux * Math.sin(t);
        for (const [p, q] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { const X = x + (ux * p + wx * q) * s, Y = y + wy * q * s, Z = z + (uz * p + wz * q) * s, nx = X, ny = (Y - cy) * 1.1 + 1.1, nz = Z, l = Math.hypot(nx, ny, nz) || 1, d = dark * (.72 + .28 * clamp((Y - cy + 1.6) / 2.6, 0, 1)); P.push(X, Y, Z); N.push(nx / l, ny / l, nz / l); C.push(d, d, d); U.push((p + 1) / 2, (q + 1) / 2); }
        I.push(v, v + 1, v + 2, v, v + 2, v + 3); v += 4;
      }
      for (const [x0, y0, z0, r0, x1, y1, z1, r1, tone] of trunk) for (let k = 0; k < 5; k++) for (const [e, w] of [[k, 0], [k + 1, 0], [k + 1, 1], [k, 1]]) { const a = e / 5 * 6.2832, c = Math.cos(a), d = Math.sin(a), r = w ? r1 : r0; P.push((w ? x1 : x0) + c * r, w ? y1 : y0, (w ? z1 : z0) + d * r); N.push(c, .3, d); C.push(tone * 1.4, tone * 1.0, tone * 1.35); U.push(-1, -1); if (e === k && w === 1) { I.push(v, v + 2, v + 1, v, v + 3, v + 2); v += 4; } }
      const g = new THREE.BufferGeometry(), F = (n, a, s) => g.setAttribute(n, new THREE.Float32BufferAttribute(a, s)); F('position', P, 3); F('normal', N, 3); F('color', C, 3); F('uv', U, 2); g.setIndex(I); return g;
    };
    const round = [], tall = [], tuft = [];
    for (let i = 0; i < 20; i++) { const a = i * 2.4, e = 1 - 1.65 * (i + .5) / 20, r = Math.sqrt(Math.max(0, 1 - e * e)), k = .8 + hash(i) * .35; round.push([Math.cos(a) * r * 1.95 * k, 4.3 + e * 1.45 * k, Math.sin(a) * r * 1.95 * k, .95 + hash(i + 4) * .35, 4.1, 1]); }
    round.push([0, 4.1, 0, 1.5, 4.1, .62], [.6, 3.6, .3, 1.3, 4.1, .55]);
    for (let i = 0; i < 18; i++) { const a = i * 2.4 + hash(i) * 2, t = Math.pow(i / 17, .9), r = .26 * (1 - t); tall.push([Math.cos(a) * r, 1.7 + t * 6.9, Math.sin(a) * r, 1.02 * (1 - t * .72) * (.88 + hash(i + 2) * .24), 1.0 + t * 6.9, .92]); }
    for (let i = 0; i < 4; i++) tuft.push([(hash(i) - .5) * .7, .42 + hash(i + 3) * .2, (hash(i + 7) - .5) * .7, .55, -.6, 1]);
    const near = build(round, [[0, -.3, 0, .2, .05, 2.6, 0, .13, .42], [.05, 2.3, 0, .1, .9, 3.9, .4, .05, .38], [.05, 2.2, 0, .1, -.8, 3.7, -.5, .05, .38]]), col = build(tall, [[0, -.3, 0, .13, 0, 3, 0, .09, .6]]);
    const lump = detail => { // smooth lumps for the distance, 80 and 20 triangles
      const far = new THREE.IcosahedronGeometry(1, detail), p = far.attributes.position, N = far.attributes.normal, C = new Float32Array(p.count * 3), k = detail ? 1 : 1.12;
      for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i), z = p.getZ(i), q = (.78 + .42 * hash(Math.round(x * 50) + Math.round(y * 50) * 7 + Math.round(z * 50) * 13)) * k, l = Math.hypot(x, y + .5, z); p.setXYZ(i, x * q * 2.25, 3.9 + y * q * 1.75, z * q * 2.25); N.setXYZ(i, x / l, (y + .5) / l, z / l); const s = .8 * clamp(.62 + (y + 1) * .28, .5, 1.1); C.set([s, s, s * .92], i * 3); }
      far.setAttribute('color', new THREE.BufferAttribute(C, 3)); far.deleteAttribute('uv'); return far;
    };
    const cards = (map) => { const m = new THREE.MeshLambertMaterial({ map, vertexColors: true, side: THREE.DoubleSide, alphaTest: .42 }); m.onBeforeCompile = s => { Object.assign(s.uniforms, this.uniforms); s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nuniform float uWet;').replace('#include <map_fragment>', 'if(vMapUv.x<-.5){diffuseColor.a=1.;}else{\n#include <map_fragment>\n}\ndiffuseColor.rgb*=1.-.22*uWet;').replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\nnormal=normalize(vNormal);diffuseColor.rgb*=mix(vec3(.80,.90,.62),vec3(1.22),smoothstep(-.35,.35,dot(normal,normalize(vViewPosition))));'); }; return m; };
    this._tree = { near, tall: col, far: lump(1), dot: lump(0), tuft: build(tuft, []), mat: cards(leaf(3, 230, 7, 3.4)), tallMat: cards(leaf(90, 260, 8, 2.2)), tuftMat: cards(leaf(40, 150, 15, 1.6)), farMat: farLeaf(this.uniforms) };
  }
  _treeLOD(c, d) {
    if (!c.trees) return; const o = this.opts, want = d < o.nearTrees ? 3 : d < Math.min(o.treeRange, 750) ? 2 : d < o.treeRange ? 1 : 0; if (c.lod === want) return; c.lod = want;
    if (c.treeMesh) { c.group.remove(c.treeMesh); c.treeMesh.children.forEach(m => m.dispose()); c.treeMesh = null; } if (!want) return;
    const T = this.trees, M = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), pal = this._pal ||= o.treeColors.map(x => new THREE.Color(x)), col = new THREE.Color(), P = new THREE.Vector3(), S = new THREE.Vector3(), slim = i => T[i + 2] !== 3 && hash(i * .37 + 2) < (T[i + 2] === 2 ? .1 : .24), G = c.treeMesh = new THREE.Group();
    const make = (geo, mat, list, tall) => {
      if (!list.length) return; const m = new THREE.InstancedMesh(geo, mat, list.length);
      list.forEach((i, k) => { const x = T[i] * .2, z = T[i + 1] * .2, r = hash(i), s = T[i + 2] === 3 ? .75 + r * .4 : ((T[i + 2] === 1 ? .7 : 1.05) + r * .8) * .9, t = tall && slim(i); if (want < 3 && t) S.set(s * .42, s * 1.75, s * .42); else S.set(s, s * (.85 + hash(i + 5) * .4), s); M.compose(P.set(x - c.x, this.ground(x, z) - (want < 3 && t ? s * 2.4 : 0), z - c.z), q.setFromAxisAngle(up, r * 40), S); m.setMatrixAt(k, M); m.setColorAt(k, col.copy(pal[T[i + 2]] || pal[0]).multiplyScalar(.85 + hash(i + 9) * .4)); });
      m.castShadow = want === 3 && o.shadows; m.receiveShadow = false; m.computeBoundingSphere(); G.add(m);
    };
    if (want === 3) { make(this._tree.near, this._tree.mat, c.trees.filter(i => !slim(i))); make(this._tree.tall, this._tree.tallMat, c.trees.filter(slim)); } else make(want === 2 ? this._tree.far : this._tree.dot, this._tree.farMat, c.trees, true);
    c.group.add(G);
  }

  // ---- close-up dressing: one extra mesh per near chunk, dropped again when you leave
  _detailLOD(c, d) {
    const o = this.opts; if (c.detail) { if (d > o.detail * 1.25) { c.detail.children.forEach(m => m.isInstancedMesh ? m.dispose() : m.geometry.dispose()); c.group.remove(c.detail); c.detail = null; } else { if (c.scrub) c.scrub.visible = d < o.scrub; if (c.kit) c.kit.castShadow = o.shadows && d < 160; } }
    else if (c.group && (!this._todo || d < this._todo.d)) this._todo = c;
  }
  _detail(c) {
    const K = new Kit(c.x, c.z), g = c.detail = new THREE.Group(); this._roofs(c, K); if (c.roads) this._street(c, K); this._signals(c, K);
    const m = K.mesh(this.materials.detail, this.opts.shadows); c.kit = m; if (m) { m.position.set(0, 0, 0); g.add(m); } if (this.opts.scrub) { c.scrub = this._scrub(c); if (c.scrub) g.add(c.scrub); } c.group.add(g);
  }
  _roofs(c, K) {
    const B = this.b, ids = []; if (c.b) for (let i = c.b[0]; i < c.b[0] + c.b[1]; i++) if (!this.skip.has(i)) ids.push(i); if (c.solids) for (const i of c.solids) if (this._solid.get(i).draw && !this.skip.has(i)) ids.push(i);
    const bright = ['#b9b2a2', '#c4beb0', '#a8977c', '#b7ab93', '#a5a19a', '#c6c1b6'];
    for (const i of ids) {
      if (this._solid.get(i)?.tops) continue; const S = this._solid.get(i), ty = S ? S.style : B.type[i], H = B.h[i], y = this.top(i), R = this.ring(i), n = R.length, h0 = hash(i + 1), par = S?.parapet ?? (ty === 0 ? .9 : ty === 3 ? 0 : 1.2), wall = bright[h0 * 6 | 0]; let along = 0, area = 0;
      for (let k = 0; k < n; k++) {
        const p = R[k], q = R[(k + 1) % n], dx = q[0] - p[0], dz = q[1] - p[1], L = Math.hypot(dx, dz) || 1, nx = dz / L, nz = -dx / L, t = .18; area += p[0] * q[1] - q[0] * p[1];
        if (par > .3) { K.quad(p[0] - nx * t, y, p[1] - nz * t, q[0] - nx * t, y, q[1] - nz * t, q[0] - nx * t, y + par, q[1] - nz * t, p[0] - nx * t, y + par, p[1] - nz * t, -nx, 0, -nz, wall); K.quad(p[0], y + par, p[1], q[0], y + par, q[1], q[0] - nx * t, y + par, q[1] - nz * t, p[0] - nx * t, y + par, p[1] - nz * t, 0, 1, 0, wall); }
        const at = (u, o) => [p[0] + dx / L * u + nx * o, p[1] + dz / L * u + nz * o];
        if (ty === 1 && H > 12 && L > 4) { // balconies, exactly where the facade shader paints their recess
          const seed = this._seed(i) / 255, rail = seed * 5 % 1 > .5 ? '#7d8a8c' : wall, F = Math.floor(H / 3.1);
          for (let id = Math.ceil(along / 6.4 - .08); (id + .46) * 6.4 < along + L; id++) { const a = at((id + .08) * 6.4 - along, 0), b = at((id + .46) * 6.4 - along, 0), A = at((id + .08) * 6.4 - along, 1.15), E = at((id + .46) * 6.4 - along, 1.15), y0 = B.base[i];
            for (let f = 1; f < F; f++) { const lo = y0 + f * 3.1 - .12, up = y0 + f * 3.1 + 1.02; K.quad(A[0], lo, A[1], E[0], lo, E[1], E[0], up, E[1], A[0], up, A[1], nx, 0, nz, rail, rail === wall ? 0 : FX.GLASS); K.quad(a[0], lo, a[1], A[0], lo, A[1], A[0], up, A[1], a[0], up, a[1], -dx, 0, -dz, rail); K.quad(b[0], lo, b[1], E[0], lo, E[1], E[0], up, E[1], b[0], up, b[1], dx, 0, dz, rail); K.quad(a[0], lo, a[1], A[0], lo, A[1], E[0], lo, E[1], b[0], lo, b[1], 0, -1, 0, wall); K.quad(a[0], lo + .13, a[1], A[0], lo + .13, A[1], E[0], lo + .13, E[1], b[0], lo + .13, b[1], 0, 1, 0, '#8d887e'); } }
        } else if (ty === STYLE.CONDO && L > 1.5) { // long balcony slabs that wrap the tower
          const F = Math.floor(H / 3.6), y0 = B.base[i], u = R[(k + n - 1) % n], w = R[(k + 2) % n], mit = (a, b, c) => { const x1 = b[1] - a[1], z1 = a[0] - b[0], l1 = Math.hypot(x1, z1) || 1, x2 = c[1] - b[1], z2 = b[0] - c[0], l2 = Math.hypot(x2, z2) || 1; let mx = x1 / l1 + x2 / l2, mz = z1 / l1 + z2 / l2; const l = mx * mx + mz * mz; mx *= 2 / Math.max(l, 1); mz *= 2 / Math.max(l, 1); return [b[0] + mx * 1.5, b[1] + mz * 1.5]; }, a = mit(u, p, q), b = mit(p, q, w);
          for (let f = 1; f <= F; f++) { const lo = y0 + f * 3.6 - .3; K.quad(a[0], lo, a[1], b[0], lo, b[1], b[0], lo + .34, b[1], a[0], lo + .34, a[1], nx, 0, nz, '#c9bda4'); K.quad(p[0], lo, p[1], q[0], lo, q[1], b[0], lo, b[1], a[0], lo, a[1], 0, -1, 0, '#a99e88'); K.quad(p[0], lo + .34, p[1], q[0], lo + .34, q[1], b[0], lo + .34, b[1], a[0], lo + .34, a[1], 0, 1, 0, '#a99e88'); if (f < F) K.quad(a[0], lo + .34, a[1], b[0], lo + .34, b[1], b[0], lo + 1.35, b[1], a[0], lo + 1.35, a[1], nx, 0, nz, '#75858a', FX.GLASS); }
        } else if (ty === 0 && L > 5 && hash(i * 3 + k) > .55) { const f = 1 + (hash(i + k * 5) * Math.max(1, H / 3.2 - 1) | 0), m = at(L * (.2 + .6 * hash(i + k)), .22); K.box(m[0], B.base[i] + f * 3.2 - .9, m[1], .85, .6, .34, dx / L, dz / L, '#c9c9c4', 0, 1, true); } // split AC
        along += L;
      }
      if (S?.bottom !== undefined || ty === STYLE.PLAIN || ty === STYLE.LOUVRE) continue; area = Math.abs(area) / 2; const b = this._roofBox(i); if (!b) continue; const at = (u, w) => [b.x + b.ux * u - b.uz * w, b.z + b.uz * u + b.ux * w];
      if (ty === 0 || (ty === 1 && H < 24)) {
        if (b.l < 2.4 || b.w < 2) continue; const sx = h0 > .5 ? 1 : -1, sz = hash(i + 2) > .5 ? 1 : -1, m = at(sx * (b.l - 1.9), sz * Math.max(0, b.w - 1.7)); let ty0 = y;
        if (H > 5 && hash(i + 3) > .16) { K.box(m[0], y, m[1], 3, 2.5, 2.7, b.ux, b.uz, wall); K.box(m[0], y + 2.5, m[1], 3.4, .14, 3.1, b.ux, b.uz, '#9a958b'); ty0 = y + 2.64; const e = at(sx * (b.l - 1.9) - sx * 1.52, sz * Math.max(0, b.w - 1.7)); K.box(e[0], y, e[1], .06, 2, .9, b.ux, b.uz, '#4d4038'); }
        const N = 1 + (hash(i + 4) * 2.7 | 0), tc = hash(i + 6) > .16 ? '#1b1b1c' : hash(i + 7) > .5 ? '#c8c6bd' : '#2f4f77'; for (let k = 0; k < N; k++) { const q = at(sx * (b.l - 1.2 - (k % 2) * 1.4), sz * (Math.max(0, b.w - 1.1 - (k >> 1) * 1.4))); K.cyl(q[0], ty0, q[1], .56, 1.15, tc, 7, .56, 0, false); K.cyl(q[0], ty0 + 1.15, q[1], .56, .2, tc, 7, .2); }
        const x = hash(i + 8), f = at(-sx * b.l * .45, -sz * b.w * .3); if (x > .9 && b.l > 4) for (let k = 0; k < 3; k++) { const q = at(-sx * b.l * .45 + k * 1.2 - 1.2, -sz * b.w * .3); K.box(q[0], y + .5, q[1], 1.1, .06, 2, b.ux, b.uz, '#1d2a44', FX.GLASS); K.box(q[0], y, q[1], .08, .5, 1.6, b.ux, b.uz, '#8a8a86'); } else if (x > .72 && b.l > 3.6) { K.box(f[0], y, f[1], 3, 2.1, 2.4, b.ux, b.uz, x > .8 ? '#6f8794' : '#8f6a55', 0); } else if (x > .5) K.box(f[0], y, f[1], 1.2, .7, 1, b.ux, b.uz, '#a9b0ae');
      } else if (ty !== 3) {
        const N = Math.min(26, area / 130 | 0); for (let k = 0; k < N; k++) { const u = (hash(i + k * 3.1) - .5) * 1.8 * b.l, w = (hash(i + k * 5.7) - .5) * 1.8 * b.w, q = at(u, w), j = hash(i + k * 9.2); if (this.buildingAt(q[0], q[1]) !== i) continue; if (j < .3) { K.cyl(q[0], y, q[1], 1.1, 1.9, j < .2 ? '#1b1b1c' : '#b9bbb6', 8); } else K.box(q[0], y + .3, q[1], 1.8 + j * 3, 1 + j, 1.6 + j, b.ux, b.uz, j > .7 ? '#8f9290' : '#b4b3ab'); }
      }
    }
  }
  /** Right-hand gap (m) from each point of a one-way road to the opposite carriageway, 0 where there is none; r.mate is that road. */
  _median(r) {
    if (r.med) return r.med; const M = r.med = new Float32Array(r.n), p = r.pts; r.mate = new Int32Array(r.n).fill(-1); if (!r.oneway || r.rank > 4) return M;
    for (let i = 0; i < r.n; i++) { if (Math.abs(r.off[i]) > .2) continue; const s = Math.min(i, r.n - 2), L = r.len[s + 1] - r.len[s] || 1, dx = (p[s * 2 + 2] - p[s * 2]) / L, dz = (p[s * 2 + 3] - p[s * 2 + 1]) / L, x = p[i * 2], z = p[i * 2 + 1]; let best = 13;
      this._eachSeg(x, z, r.width / 2 + 24, (o, j, t, d, ex, ez, l) => { if (o === r || !o.oneway || o.rank > 4 || Math.abs(o.off[j]) > .2 || (dx * ex + dz * ez) / l > -.9) return; const q = o.pts, qx = q[j * 2] + ex * t - x, qz = q[j * 2 + 1] + ez * t - z; if (qx * -dz + qz * dx < 0 || Math.abs(qx * dx + qz * dz) > 3) return; const g = d - r.width / 2 - o.width / 2; if (g > .5 && g < best) { best = g; M[i] = g; r.mate[i] = o.id; } }); }
    return M;
  }
  _onRoad(x, z, a, b = -1, m = .5) { let hit = false; this._eachSeg(x, z, 0, (r, i, t, d) => { if (r.id !== a && r.id !== b && r.rank < 14 && d < r.width / 2 + m && r.off[i] < 3) hit = true; }); return hit; }
  _street(c, K) {
    const F = (r, i) => { const p = r.pts, d = s => { const l = Math.hypot(p[s * 2 + 2] - p[s * 2], p[s * 2 + 3] - p[s * 2 + 1]) || 1; return [(p[s * 2 + 2] - p[s * 2]) / l, (p[s * 2 + 3] - p[s * 2 + 1]) / l]; }, a = d(Math.max(0, i - 1)), b = i < r.n - 1 ? d(i) : a; let x = -(a[1] + b[1]), z = a[0] + b[0]; const l = Math.hypot(x, z) || 1; x /= l; z /= l; const k = Math.min(1.6, 1 / Math.max(.5, -x * b[1] + z * b[0])); return [p[i * 2], p[i * 2 + 1], x * k, z * k]; };
    const hedge = ['#4f5c33', '#596638', '#46532f', '#5f6b3c', '#8a3f62', '#9a5a3a'];
    for (const { r, a, b } of c.roads) {
      if (r.rank > 6 || r.tunnel) continue; const w = r.width / 2, lift = .1 + (14 - r.rank) * .006, big = r.rank < 5, med = big ? this._median(r) : null, fence = hash(r.name.length * 7 + r.rank) > .45, paint = r.rank < 2 ? '#c9b33c' : '#d0ccc0'; let P = F(r, a);
      for (let i = a; i < b; i++) {
        const Q = F(r, i + 1), l0 = r.len[i], L = r.len[i + 1] - l0, hi = Math.abs(r.off[i]) > .25 || Math.abs(r.off[i + 1]) > .25;
        const at = (t, o) => [P[0] + (Q[0] - P[0]) * t + (P[2] + (Q[2] - P[2]) * t) * o, P[1] + (Q[1] - P[1]) * t + (P[3] + (Q[3] - P[3]) * t) * o];
        const strip = (t0, t1, o0, o1, y0, y1, col, fx) => { const A = at(t0, o0), B = at(t1, o0), C = at(t1, o1), D = at(t0, o1), h = (q, y) => this.ground(q[0], q[1]) + lift + y, flat = o0 !== o1; K.quad(A[0], h(A, y0), A[1], B[0], h(B, y0), B[1], C[0], h(C, y1), C[1], D[0], h(D, y1), D[1], flat ? 0 : (P[0] - A[0]) * 1, flat ? 1 : 0, flat ? 0 : P[1] - A[1], col, fx, l0 + L * t0, l0 + L * t1); };
        if (big && !hi) {
          const n = Math.max(1, Math.round(L / 4));
          for (let j = 0; j < n; j++) {
            const t0 = j / n, t1 = (j + 1) / n, tm = (t0 + t1) / 2;
            if (r.rank < 9) for (const s of r.oneway ? [-1] : [-1, 1]) { const m = at(tm, s * (w + 1)); if (this._onRoad(m[0], m[1], r.id) || this.isCut(m[0], m[1])) continue; if (r.rank) { strip(t0, t1, s * w, s * w, -.05, .16, paint, FX.KERB); strip(t0, t1, s * w, s * (w + .28), .16, .16, paint, FX.KERB); strip(t0, t1, s * (w + .28), s * (w + 2.1), .13, .13, '#9b9284', FX.PAVER); } else { strip(t0, t1, s * (w + .4), s * (w + .4), .42, .78, '#a5a8a6', FX.METAL); if (j % 2) { const q = at(tm, s * (w + .45)); K.box(q[0], this.ground(q[0], q[1]), q[1], .12, .85, .12, 1, 0, '#8b8e8c'); } } }
            const g = Math.min(med[i], med[i + 1]); if (g > .5) { const h = g / 2, m = at(tm, w + h), mate = r.mate[i]; if (this._onRoad(m[0], m[1], r.id, mate, .2) || this.isCut(m[0], m[1])) continue;
              const k = Math.min(.28, h * .5); strip(t0, t1, w, w, -.05, .24, '#c9b33c', FX.KERB); strip(t0, t1, w, w + k, .24, .24, '#c9b33c', FX.KERB); strip(t0, t1, w + k, w + (med[i] + (med[i + 1] - med[i]) * tm) / 2 + .15, .22, .22, r.rank ? '#7d7452' : '#9a9588', r.rank ? FX.LEAF : 0);
              const v = hash(r.id * 13 + i * 7 + j); if (r.id < mate) { if (g > 1.2 && v < .8 && r.rank) { const s = Math.min(g * .42, 1.5) * (.7 + v * .5), q = at(tm, w + h + (v - .4) * Math.max(0, g - 2)); K.box(q[0], this.ground(q[0], q[1]) + lift + .15, q[1], L / n * .8, .55 + v * .7, s, (Q[0] - P[0]) / L, (Q[1] - P[1]) / L, hedge[hash(r.id + i * 3 + j) * 6 | 0], FX.LEAF, .72); } if (!r.rank) strip(t0, t1, w + h, w + h + .01, .2, 1.05, '#a9a59b', 0); else if (fence) strip(t0, t1, w + h, w + h, .3, 1.25, '#5d6d5c', FX.GRILLE); } }
          }
        } else if (big && r.off[i] > 1) { /* the bridge parapet is already there */ }
        const step = big ? 32 : 40, reach = big ? 2.2 : 1; for (let q = Math.ceil(l0 / step - .5); (q + .5) * step < l0 + L; q++) { // lamp posts, over the pools of light the road shader paints
          const t = ((q + .5) * step - l0) / L; if (r.off[i] < -.3) continue; const f = at(t, -(w + (hi ? -.15 : .75))), e = at(t, -(w + .75 - reach)); if (!hi && (this._onRoad(f[0], f[1], r.id, -1, .1) || (!big && this.buildingAt(f[0], f[1]) >= 0))) continue; const y = hi ? this.roadY(r, i, t, f[0], f[1]) : this.ground(f[0], f[1]), h = big ? (r.rank < 3 ? 10.5 : 9) : 6, D = Math.hypot(e[0] - f[0], e[1] - f[1]) || 1, ux = (e[0] - f[0]) / D, uz = (e[1] - f[1]) / D, tone = big ? '#8d918f' : '#77736a';
          K.box(f[0], y, f[1], big ? .2 : .13, h, big ? .2 : .13, ux, uz, tone, FX.METAL, .5); K.bar(f[0], y + h, f[1], e[0], y + h + .35, e[1], .08, tone); K.box(e[0], y + h + .27, e[1], .75, .13, .28, ux, uz, tone); K.box(e[0], y + h + .24, e[1], .62, .03, .22, ux, uz, big ? '#fff1d8' : '#ffd9a0', FX.LAMP, 1, true);
          if (!big && this.opts.wires) { const D = (q + 1.5) * step; let g = null; if (D < r.len[r.n - 1] - 1) { let j = i; while (r.len[j + 1] < D) j++; const l = r.len[j + 1] - r.len[j] || 1, e = (D - r.len[j]) / l, X = r.pts[j * 2 + 2] - r.pts[j * 2], Z = r.pts[j * 2 + 3] - r.pts[j * 2 + 1]; g = [r.pts[j * 2] + X * e + Z / l * (w + .75), r.pts[j * 2 + 1] + Z * e - X / l * (w + .75)]; if (Math.abs(r.off[j]) > .3 || this._onRoad(g[0], g[1], r.id, -1, .1) || this.buildingAt(g[0], g[1]) >= 0) g = null; } K.box(f[0], y + h - .55, f[1], 1.5, .1, .1, ux, uz, '#6d6a63'); if (g) { const Y = this.ground(g[0], g[1]) + h - .45; for (const o of [-.6, .1, .65]) { const A = [f[0] + ux * o, y + h - .45, f[1] + uz * o], E = [g[0] + ux * o, Y, g[1] + uz * o]; let a = A; for (let m = 1; m <= 4; m++) { const u = m / 4, b = [A[0] + (E[0] - A[0]) * u, A[1] + (E[1] - A[1]) * u - 4 * .7 * u * (1 - u), A[2] + (E[2] - A[2]) * u]; K.quad(a[0], a[1], a[2], b[0], b[1], b[2], b[0], b[1] + .035, b[2], a[0], a[1] + .035, a[2], ux, 0, uz, '#24221f'); a = b; } } } if (hash(r.id + q * 3) > .86) K.box(f[0] + ux * .1, y + 2.6, f[1] + uz * .1, 1.3, 1.1, .8, uz, -ux, '#7d8a84', FX.METAL, 1, true); }
        }
        P = Q;
      }
    }
  }
  _signals(c, K) {
    const H = this.meta.chunk / 2; for (const [x, z] of this.signals) if (Math.abs(x - c.x) < H && Math.abs(z - c.z) < H) { const n = this.nearestRoad(x, z, 25, r => r.rank < 9); if (!n) continue; const o = n.road.width / 2 + .9, lx = n.dz, lz = -n.dx, px = n.x + lx * o - n.dx * 6, pz = n.z + lz * o - n.dz * 6, y = this.ground(px, pz); K.box(px, y, pz, .18, 6, .18, 1, 0, '#c9b33c', FX.KERB); K.bar(px, y + 5.8, pz, px - lx * 4, y + 6, pz - lz * 4, .12, '#8b8e8c');
      for (const [s, h] of [[0, 3.2], [4, 5.2]]) { const qx = px - lx * s, qz = pz - lz * s; K.box(qx, y + h, qz, .34, 1.05, .3, lx, lz, '#1d1f1e'); for (const [k, col] of [[.72, '#e2412c'], [.4, '#4a3a16'], [.08, '#173a20']]) K.box(qx - n.dx * .17, y + h + k, qz - n.dz * .17, .22, .24, .06, lx, lz, col, k > .7 ? FX.LIT : 0); } }
  }
  _scrub(c) {
    const C = this.meta.chunk, L = LAND, pal = ['#7d7a4c', '#8f8455', '#69703f', '#a08e60'], M = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), P = new THREE.Vector3(), S = new THREE.Vector3(), out = [];
    for (let k = 0; k < 1700 && out.length < 760; k++) { const s = c.id * 31 + k, x = c.x + (hash(s) - .5) * C, z = c.z + (hash(s + .37) - .5) * C, l = this.landAt(x, z), p = l === L.BARE || l === L.WOOD || l === 10 || l === L.MILITARY ? .95 : l === L.PARK ? .25 : l === L.HOUSING || l === L.CONSTRUCTION ? .35 : 0; if (hash(s + .71) > p || this._onRoad(x, z, -1, -1, 2.4) || this.isCut(x, z) || this.buildingAt(x, z) >= 0) continue; out.push([x, z, s]); }
    if (!out.length) return null; const m = new THREE.InstancedMesh(this._tree.tuft, this._tree.tuftMat, out.length), col = new THREE.Color(); out.forEach(([x, z, s], k) => { const r = .28 + Math.pow(hash(s + .9), 2.4) * 1.5; m.setMatrixAt(k, M.compose(P.set(x - c.x, this.ground(x, z), z - c.z), q.setFromAxisAngle(up, s), S.set(r, r * .9, r))); m.setColorAt(k, col.set(pal[hash(s + .2) * 4 | 0])); }); m.computeBoundingSphere(); return m;
  }
  /** Street lights as points of light, made the first time it gets dark. */
  _lampGlow() {
    const n = this.uniforms.uNight.value; if (!this._glow) {
      if (!this.opts.lampGlow || n < .03) return; const P = [];
      for (const r of this.roads) { if (r.rank > 6 || r.tunnel) continue; const big = r.rank < 5, st = big ? 32 : 40, p = r.pts; let i = 0; for (let d = st / 2; d < r.len[r.n - 1]; d += st) { while (i < r.n - 2 && r.len[i + 1] < d) i++; if (r.off[i] < -.3) continue; const L = r.len[i + 1] - r.len[i] || 1, t = (d - r.len[i]) / L, dx = (p[i * 2 + 2] - p[i * 2]) / L, dz = (p[i * 2 + 3] - p[i * 2 + 1]) / L, o = r.width / 2 + (big ? -1.4 : -.2), x = p[i * 2] + dx * L * t + dz * o, z = p[i * 2 + 1] + dz * L * t - dx * o; P.push(x, this.ground(x, z) + r.off[i] + (!big ? 6.25 : r.rank < 3 ? 10.75 : 9.25), z, big ? 1 : 0); } }
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.InterleavedBufferAttribute(new THREE.InterleavedBuffer(new Float32Array(P), 4), 3, 0)); g.setAttribute('big', new THREE.InterleavedBufferAttribute(g.attributes.position.data, 1, 3));
      const m = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { uNight: this.uniforms.uNight, uFar: { value: 6000 } }, vertexShader: 'attribute float big;varying vec4 vC;uniform float uNight,uFar;void main(){vec4 q=modelViewMatrix*vec4(position,1.);gl_Position=projectionMatrix*q;float d=-q.z;gl_PointSize=clamp((big>.5?620.:330.)/d,2.,26.);vC=vec4(big>.5?vec3(1.,.86,.62):vec3(1.,.66,.34),uNight*(big>.5?.95:.6)*(1.-smoothstep(uFar*.35,uFar,d)));}', fragmentShader: 'varying vec4 vC;void main(){vec2 p=gl_PointCoord-.5;float a=1.-smoothstep(.0,.5,length(p));gl_FragColor=vec4(vC.rgb,vC.a*a*a);\n#include <colorspace_fragment>\n}' });
      this._glow = new THREE.Points(g, m); this._glow.frustumCulled = false; this._glow.renderOrder = 5; this.group.add(this._glow);
    }
    this._glow.visible = n > .03;
  }

  // ---- 2D map, for minimaps. ctx is centred by this call: world (cx,cz) lands at (px,py), rotated by heading radians (0 = north up).
  drawMap(ctx, cx, cz, px, py, scale, heading = 0, style = {}) {
    const s = { minor: 'rgba(255,255,255,.28)', major: 'rgba(255,255,255,.75)', metro: '#ffd23f', ...style }, W = ctx.canvas.width, Ht = ctx.canvas.height, R = Math.hypot(W, Ht) / 2 / scale;
    ctx.save(); ctx.translate(px, py); ctx.rotate(heading); ctx.scale(scale, scale); ctx.translate(-cx, -cz); ctx.lineCap = 'round';
    for (const big of [0, 1]) {
      const L = big ? this._mapA ||= this.roads.filter(r => r.rank < 5 || (r.rank >= 9 && r.rank < 13)) : this._mapB ||= this.roads.filter(r => r.rank >= 5 && r.rank < 9); if (!big && scale < .05) continue;
      ctx.beginPath(); for (const r of L) { const b = r.box ||= box(r); if (b[0] > cx + R || b[1] < cx - R || b[2] > cz + R || b[3] < cz - R) continue; const st = scale < .15 ? 3 : 1; ctx.moveTo(r.pts[0], r.pts[1]); for (let i = 1; i < r.n; i += st) ctx.lineTo(r.pts[i * 2], r.pts[i * 2 + 1]); ctx.lineTo(r.pts[r.n * 2 - 2], r.pts[r.n * 2 - 1]); }
      ctx.lineWidth = Math.max(big ? 9 : 5, (big ? 1.8 : .8) / scale); ctx.strokeStyle = big ? s.major : s.minor; ctx.stroke();
    }
    ctx.beginPath(); for (const m of this.metro) { ctx.moveTo(m.p[0], m.p[1]); for (let i = 2; i < m.p.length; i += 2) ctx.lineTo(m.p[i], m.p[i + 1]); } ctx.lineWidth = 1.2 / scale; ctx.setLineDash([4 / scale, 3 / scale]); ctx.strokeStyle = s.metro; ctx.stroke(); ctx.restore();
  }
}
const box = r => { let a = 1e9, b = -1e9, c = 1e9, d = -1e9; for (let i = 0; i < r.n; i++) { a = Math.min(a, r.pts[i * 2]); b = Math.max(b, r.pts[i * 2]); c = Math.min(c, r.pts[i * 2 + 1]); d = Math.max(d, r.pts[i * 2 + 1]); } return [a, b, c, d]; };

const NOISE = `
float h1(vec2 p){p=fract(p*vec2(.1031,.1030));p+=dot(p,p.yx+33.33);return fract((p.x+p.y)*p.x);}
float vn(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h1(i),h1(i+vec2(1,0)),f.x),mix(h1(i+vec2(0,1)),h1(i+vec2(1,1)),f.x),f.y);}`;

// Light of the open sky for reflections, taken from the scene's own hemisphere light so it follows the game's weather and hour.
const SKY = `
vec3 skyIn(vec3 R,vec3 s){vec3 c=mix(s*vec3(1.12,1.08,1.),s*vec3(.55,.72,.98),smoothstep(.02,.7,R.y));return mix(s*vec3(.42,.38,.32),c,smoothstep(-.10,.04,R.y));}`;
const SKYLIGHT = `
      #if NUM_HEMI_LIGHTS > 0
      vec3 sky=hemisphereLights[0].skyColor*.62;
      #else
      vec3 sky=vec3(.55,.62,.68)*(1.-.95*uNight);
      #endif`;

const PUDDLE = `if(uWet>.01){${SKYLIGHT}
      vec3 V=normalize(cameraPosition-vW);float pd=smoothstep(.42,.62,vn(vW.xz*.16)*.65+vn(vW.xz*.83)*.35),F=.03+.97*pow(1.-max(V.y,0.),5.);vec3 Rr=vec3(-V.x,V.y,-V.z);Rr.xz+=(vn(vW.xz*3.)-.5)*.05;
      outgoingLight=mix(outgoingLight,skyIn(normalize(Rr),sky)*.62,clamp(F,0.,.62)*uWet*mix(.3,1.,pd));}
      #include <opaque_fragment>`;
function roadMaterial(uniforms, color) {
  const m = new THREE.MeshStandardMaterial({ color, roughness: .92, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -2 });
  m.onBeforeCompile = s => {
    Object.assign(s.uniforms, uniforms);
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec2 ruv;attribute vec4 rin;varying vec2 vR;varying vec4 vI;varying vec3 vW;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvR=ruv;vI=rin;vW=(modelMatrix*vec4(position,1.)).xyz;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec2 vR;varying vec4 vI;varying vec3 vW;uniform float uWet,uNight;' + NOISE + SKY).replace('#include <color_fragment>', `#include <color_fragment>
      float w=vI.x,cl=floor(vI.y+.01),zb=step(.1,fract(vI.y+.01)-.01),aw=max(fwidth(vR.x),.001),al=max(fwidth(vR.y),.001),fa=1.-smoothstep(.25,1.4,aw);
      float edge=w-abs(vR.x),lw=cl<4.5?3.4:3.,mn=step(4.5,cl)*step(cl,8.5),fp=max(aw,al),dir=step(vI.z,1.5);
      float gr=1.-smoothstep(.006,.035,fp),gm=1.-smoothstep(.03,.22,fp);                                                            // stone chips, then coarser grain, each gone before it can shimmer
      if(gm>0.)diffuseColor.rgb*=1.+gm*.16*(vn(vW.xz*13.)-.5)+gr*.34*(h1(floor(vW.xz*64.))-.5);
      diffuseColor.rgb*=mix(vec3(1.),vec3(1.16,1.11,1.0),mn);
      if(dir>.5){
        float sec=floor(vR.y/64.+w),lane=floor((vR.x+w)/lw),q=abs(fract((vR.x+w)/lw)-.5)*lw,fs=1.-smoothstep(.06,.5,aw),sk=fs>0.?vn(vec2(vR.x*7.+w*9.,vR.y*.11)):.5;
        diffuseColor.rgb*=.97+.06*h1(vec2(sec,w*7.));diffuseColor.rgb*=1.+.10*(sk-.5)*fs;                                            // lengths laid in different years, wear drawn out along the lane
        diffuseColor.rgb*=1.-(1.-.5*mn)*.19*(1.-smoothstep(.12,.52,abs(q-.82)))*(.75+.5*sk)*fa;                                      // wheel tracks
        vec2 pc=vec2(lane,floor(vR.y/11.)),pr=vec2(h1(pc+w*3.1),h1(pc*1.7+5.3));float has=step(.86-.05*mn,h1(pc+vec2(w*5.,9.)));     // repairs: squared-off, with a sealed rim
        if(has>.5&&fa>0.){vec2 ph=vec2(.55+.75*pr.x,1.1+2.6*pr.y),pd=abs(vec2((fract((vR.x+w)/lw)-.5)*lw-(pr.y-.5)*.7,(fract(vR.y/11.)-.5)*11.-(pr.x-.5)*2.5))-ph;pd.x+=.05*(sk-.5);
          vec2 ps=1.-smoothstep(-.5*vec2(aw,al)-.01,.5*vec2(aw,al)+.01,pd);float in1=ps.x*ps.y,rim=smoothstep(-.09,-.03,max(pd.x,pd.y))*in1*gm;diffuseColor.rgb*=1.-(in1*(.15+.07*pr.x)+rim*.20)*fa;}
        float cs=h1(vec2(floor(vR.y/23.),lane+w));                                                                                    // cracks: one along the lane joint, short ones across it
        if(gm>0.&&cs>.45){float wb=vn(vec2(vR.y*.9,lane*7.+w))-.5+.35*(vn(vec2(vR.y*4.3,lane))-.5),cx=abs((fract((vR.x+w)/lw)-.5)*lw-1.35-wb*.34),cw=.003+.005*h1(pc+2.),br=smoothstep(.30,.62,vn(vec2(vR.y*1.6+7.,lane*5.)));
          float c1=(1.-smoothstep(cw,cw+aw+.002,cx))*min(1.,cw*4./aw)*step(cs,.86)*br,yb=(fract(vR.y/7.7)-.5)*7.7+(vn(vec2(vR.x*1.3,floor(vR.y/7.7)))-.5)*1.1+(vn(vec2(vR.x*6.5,floor(vR.y/7.7)))-.5)*.32,c2=(1.-smoothstep(.004,.006+al,abs(yb)))*min(1.,.014/al)*(1.-br*.6)*step(.55,h1(vec2(floor(vR.y/7.7),lane+3.)));
          diffuseColor.rgb*=1.-.47*max(c1,c2)*gm;}
        float ed=edge<1.6&&fa>0.?vn(vec2(vR.y*.38,step(0.,vR.x)*9.+w))*.7+.3*vn(vec2(vR.y*2.3,vR.x*3.)):.5,dw=mix(.30+.95*ed,.35+1.1*ed,mn);              // dust lies along the kerb, not in the lanes
        diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.30,.265,.21),mix(.62,.72,mn)*(1.-smoothstep(.0,dw,edge)));
        diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.30,.265,.21),mn*.20);
      }
      if(cl<4.5&&vI.z<1.5){float ln=0.,e=vI.w,on=smoothstep(.0,.6,e-1.)*(1.-zb*(1.-smoothstep(5.,5.2,e)));
        float dash=step(fract(vR.y/9.),.38);
        if(vI.z>.5){float q=abs(fract((vR.x+w)/lw+.5)-.5)*lw;ln=(1.-smoothstep(.07,.07+aw,q))*dash*step(1.6,edge);}
        else{ln=1.-smoothstep(.09,.09+aw,abs(abs(vR.x)-.16));float q=abs(fract(abs(vR.x)/lw+.5)-.5)*lw;ln=max(ln,(1.-smoothstep(.06,.06+aw,q))*dash*step(1.6,edge)*step(1.5,abs(vR.x)));}
        ln=max(ln,1.-smoothstep(.07,.07+aw,abs(edge-.45)));ln*=on;
        float z=zb*max(step(1.2,e)*step(e,4.2)*step(.5,fract(vR.x/1.1)),step(4.9,e)*step(e,5.3))*step(.5,edge)*.95;
        diffuseColor.rgb=mix(diffuseColor.rgb,vI.z>.5||z>.1?vec3(.66,.65,.61):vec3(.68,.55,.2),max(ln,z)*.8*fa*mix(.82,.45+.55*smoothstep(.22,.42,vn(vW.xz*7.)),gm));}
      float hl=0.;if(vI.z<1.5&&cl<6.5){float st=cl<4.5?32.:40.,dy=(fract(vR.y/st)-.5)*st,dx=w-1.4-vR.x;hl=exp(-dy*dy/(cl<4.5?70.:34.))*exp(-dx*dx/(cl<4.5?90.:26.));}
      diffuseColor.rgb*=1.-.45*uWet;`).replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor=mix(.92,.16+.5*vn(vW.xz*.25),uWet);')
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance+=diffuseColor.rgb*(cl<4.5?vec3(1.,.86,.62):vec3(1.,.70,.38))*hl*uNight*(1.7+uWet);')
      .replace('#include <opaque_fragment>', PUDDLE);
  };
  return m;
}

/** Tree crowns past the near ring: a lump broken up by light and dark leaves, with a ragged edge. */
function farLeaf(uniforms) {
  const m = new THREE.MeshLambertMaterial({ vertexColors: true });
  m.onBeforeCompile = s => {
    Object.assign(s.uniforms, uniforms);
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vW;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvW=(modelMatrix*instanceMatrix*vec4(position,1.)).xyz;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vW;uniform float uWet;' + NOISE).replace('#include <color_fragment>', `#include <color_fragment>
      float lf=vn(vec2(vW.x*1.9+vW.y*1.3,vW.z*1.9-vW.y*1.7)),lp=max(fwidth(vW.x),fwidth(vW.z)),e=dot(normalize(vNormal),normalize(vViewPosition));
      if(lp<1.&&e<.12+.42*lf*lf)discard;diffuseColor.rgb*=mix(1.,.62+.78*lf,1.-smoothstep(.5,2.,lp))*(1.12-.25*uWet);`);
  };
  return m;
}

/** For Kit meshes: vertex colour plus fx = (length along, FX kind). */
function detailMaterial(uniforms) {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .88, side: THREE.DoubleSide });
  m.onBeforeCompile = s => {
    Object.assign(s.uniforms, uniforms);
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec2 fx;varying vec2 vX;varying vec3 vW,vNw;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvX=fx;mat4 wm=modelMatrix;\n#ifdef USE_INSTANCING\nwm=modelMatrix*instanceMatrix;\n#endif\nvW=(wm*vec4(position,1.)).xyz;vNw=normalize(mat3(wm)*normal);');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec2 vX;varying vec3 vW,vNw;uniform float uNight,uWet;float kGl=0.;' + NOISE + SKY)
      .replace('#include <color_fragment>', `#include <color_fragment>
      float k=floor(vX.y+.5),fp=max(fwidth(vW.x)+fwidth(vW.z),fwidth(vW.y)),nr=1.-smoothstep(.05,.5,fp);
      if(k==2.){float a=fwidth(vX.x);diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.045),mix(step(.5,fract(vX.x*.5)),.5,smoothstep(.3,1.,a)));diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.33,.28,.20),.25+.35*vn(vW.xz*.9));}
      else if(k==3.){vec2 q=vW.xz*2.2;q.x+=.5*step(.5,fract(q.y*.5));vec2 f=abs(fract(q)-.5);diffuseColor.rgb*=mix(1.,.72+.28*smoothstep(.5,.44,max(f.x,f.y))+.0,nr);diffuseColor.rgb*=.72+.5*vn(vW.xz*.8);}
      else if(k==4.){float a=fwidth(vX.x);if(a<.12){if(step(.72,fract(vX.x*6.))+step(.93,fract(vX.x*.5))<.5&&fract((vW.y)*2.1)<.9)discard;}else if(h1(floor(gl_FragCoord.xy))>.38)discard;}
      else if(k==7.){diffuseColor.rgb*=mix(.9,.55+.95*vn(vec2(vW.x+vW.z,vW.y*1.3+vW.z)*9.),nr)*(.8+.4*vn(vW.xz*.6));}
      else diffuseColor.rgb*=.88+.2*vn(vW.xz*.9+vW.y*.7);
      if(k==9.)diffuseColor.rgb*=.10+.16*vn(vec2(vX.x*2.1+vW.y,vW.y*2.3));kGl=k==5.||k==9.?1.:k==6.?.6:k==8.?.18:0.;diffuseColor.rgb*=1.-.25*uWet;`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor=mix(mix(roughnessFactor,.45,uWet),.15,kGl);')
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\nfloat kk=floor(vX.y+.5);if(kk==1.)totalEmissiveRadiance+=vColor.rgb*uNight*4.;if(kk==9.){float sx=vW.x+vW.z;totalEmissiveRadiance+=vColor.rgb*uNight*(.22+.8*vn(vec2(sx*1.9,vW.y*2.4))*step(.12,fract(vW.y*1.25)));}if(kk==6.)totalEmissiveRadiance+=vColor.rgb*(.08+uNight*1.1);')
      .replace('#include <opaque_fragment>', `{${SKYLIGHT}
      vec3 V=normalize(cameraPosition-vW),N=vNw*(gl_FrontFacing?1.:-1.);float F=.16+.84*pow(1.-max(dot(V,N),0.),4.);outgoingLight+=skyIn(reflect(-V,N),sky)*F*kGl;}
      #include <opaque_fragment>`);
  };
  return m;
}

function buildingMaterial(uniforms) {
  const m = new THREE.MeshStandardMaterial({ color: '#fff', roughness: .9 });
  m.onBeforeCompile = s => {
    Object.assign(s.uniforms, uniforms);
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec2 fuv;attribute vec4 info;varying vec2 vF;varying vec4 vB;varying vec3 vW,vNw;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvF=fuv;vB=info;vW=(modelMatrix*vec4(position,1.)).xyz;vNw=normal;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
      varying vec2 vF;varying vec4 vB;varying vec3 vW,vNw;uniform float uNight,uWet;float gGlass=0.,gCoat=.1,gTilt=0.;vec3 gLit=vec3(0.),gTint=vec3(1.);${NOISE}${SKY}
      float bx(float x,float a,float b,float w){return smoothstep(a-w,a+w,x)*(1.-smoothstep(b-w,b+w,x));}
      vec3 plaster(float s){float k=floor(s*12.);return k<2.?vec3(.83,.78,.68):k<4.?vec3(.86,.84,.79):k<5.?vec3(.76,.67,.55):k<6.?vec3(.60,.42,.34):k<8.?vec3(.80,.75,.64):k<10.?vec3(.71,.70,.67):k<11.?vec3(.82,.72,.60):vec3(.88,.87,.84);}`)
      .replace('#include <color_fragment>', `#include <color_fragment>
      float ty=floor(vB.x+.5),sd=vB.y/255.,H=vB.z;vec3 col=plaster(sd);vec2 px=max(fwidth(vF),vec2(.0005));float roof=step(100.,vB.w);
      if(vB.w>180.&&vB.w<230.){col=vec3(.42,.41,.39);}
      else if(roof>.5){
        float k=fract(sd*7.3),n=vn(vW.xz*.35+sd*90.),far=smoothstep(.22,.55,max(px.x,px.y)),nr=1.-smoothstep(.02,.14,max(px.x,px.y));
        col=ty<.5?(k<.45?vec3(.60,.575,.53):k<.62?vec3(.57,.47,.41):k<.86?vec3(.68,.67,.64):vec3(.50,.49,.465)):mix(vec3(.53,.515,.485),vec3(.655,.645,.62),k);
        if(ty==3.){vec3 sh=k<.3?vec3(.40,.50,.56):k<.75?vec3(.62,.63,.62):vec3(.52,.42,.36);float u=fract(vF.y/14.);col=sh*(1.+.16*(step(.5,u)-.5));   // shed roof: pitched bays, seams, roof lights
          col*=1.-.16*step(.5,fract(vF.x*1.1))*(1.-smoothstep(.12,.5,px.x));col=mix(col,vec3(.80,.82,.80),.75*bx(fract(vF.x/9.),.42,.53,px.x/9.)*bx(u,.12,.40,px.y/14.)*step(.35,k));col*=mix(1.,.72,1.-smoothstep(.0,.03+px.y/14.,min(u,1.-u)));
          col=mix(col,vec3(.42,.30,.22),.35*smoothstep(.62,.85,vn(vec2(vF.x*.5,vF.y*.09)+sd*60.)));}
        else{float st=vn(vW.xz*.23+sd*40.)*.6+vn(vW.xz*1.1+sd*9.)*.4;col*=1.-.17*smoothstep(.36,.85,st);                                             // damp stains
          vec2 q=abs(fract(vF/(ty<.5?3.1:6.))-.5);col*=1.-.14*nr*smoothstep(.485,.497,max(q.x,q.y));if(nr>0.)col*=mix(1.,.90+.2*vn(vW.xz*9.),nr);
          vec2 g=vF/(ty<.5?6.:9.),c=floor(g);vec2 o=vec2(h1(c+sd),h1(c+3.7))*.6+.2;vec2 e=abs(fract(g)-o)*(ty<.5?6.:9.);float s0=.5+.6*h1(c+1.3),on=far*step(.62,h1(c+9.1))*(1.-smoothstep(1.4,3.6,px.x));
          if(far>0.)col=mix(col,h1(c+5.)<.45?vec3(.24):vec3(.74,.73,.70),.8*on*(1.-smoothstep(s0,s0+.3+px.x,max(e.x,e.y))));}   // far off, tanks and stair rooms are only small marks
        col*=.90+.18*n;}
      else{
        float fh=ty<.5?3.2:ty<1.5?3.1:ty<2.5?3.9:ty<5.5?(ty<4.5?4.4:4.):ty<6.5?3.6:ty<8.5?3.4:3.9,cw=ty<.5?2.9:ty<1.5?6.4:ty<2.5?1.6:ty<4.5?5.2:ty<5.5?1.5:ty<6.5?3.4:1.5;
        vec2 c=vec2(vF.x/cw,vF.y/fh),id=floor(c),f=fract(c);vec2 aw=px/vec2(cw,fh);float det=1.-smoothstep(.22,.75,max(aw.x,aw.y));float r=h1(id+sd*211.);
        vec3 glass=vec3(.10,.13,.16);float win=0.,avg=.2,fl=1.-smoothstep(.25,.9,aw.y),wf=h1(vec2(dot(floor(vNw.xz*4.+.5),vec2(3.,7.)),sd*50.));float par=step(H,vF.y),gnd=step(vF.y,fh);
        if(ty<.5){                                                            // plotted house or builder floor
          float shop=step(.86,fract(sd*17.))*gnd,front=step(.52,wf)*step(5.,H);
          float w0=bx(f.x,.27,.73,aw.x)*bx(f.y,.32,.76,aw.y)*step(.30,r);
          vec2 g=vec2(fract(vF.x/5.8),f.y);float bal=bx(g.x,.07,.93,px.x/5.8)*bx(g.y,.05,.88,aw.y),rail=bx(g.y,.05,.34,aw.y)*bal,door=bx(fract(vF.x/2.9),.18,.80,aw.x)*bx(g.y,.05,.74,aw.y)*bal;
          win=mix(w0,door*(1.-rail),front);col=mix(col,col*.50,front*bal*(1.-rail)*(1.-win)*det);col=mix(col,mix(col*.92,vec3(.42,.47,.48),step(.55,fract(sd*5.))),front*rail*det);
          col=mix(col,col*.55,(1.-front)*bx(f.x,.22,.78,aw.x)*bx(f.y,.76,.83,aw.y)*step(.30,r)*det);col=mix(col,col*.80,bx(f.y,.0,.045,aw.y)*fl);
          float gate=gnd*bx(f.x,.08,.92,aw.x)*bx(f.y,.0,.76,aw.y)*step(.40,h1(vec2(id.x,sd*77.)));col=mix(col,mix(vec3(.17,.15,.14),vec3(.34,.27,.21),step(.6,h1(vec2(id.x,sd*7.)))),gate*det);win*=1.-gnd*.999;
          if(shop>.5){float st=bx(f.x,.04,.96,aw.x);float h=h1(vec2(id.x,sd*13.));vec3 sg=h<.2?vec3(.66,.12,.10):h<.4?vec3(.12,.26,.52):h<.6?vec3(.86,.66,.12):h<.8?vec3(.10,.40,.24):vec3(.85,.84,.80);col=mix(col,mix(vec3(.40,.42,.43)*(.8+.2*step(.5,fract(vF.y*7.))),vec3(.10),step(.55,h1(vec2(id.x,sd*3.)))),st*bx(f.y,.0,.68,aw.y)*det);col=mix(col,sg*(.75+.25*step(.45,vn(vec2(vF.x*7.,vF.y*11.)))),st*bx(f.y,.71,.95,aw.y)*det);}
          avg=mix(.15,.30,front);}
        else if(ty<1.5){                                                       // apartment tower
          vec3 b=sd<.25?vec3(.80,.72,.60):sd<.45?vec3(.74,.60,.48):sd<.7?vec3(.84,.82,.77):vec3(.78,.76,.70),b2=sd<.5?vec3(.62,.46,.36):fract(sd*9.)<.5?vec3(.60,.60,.58):vec3(.70,.55,.42);
          float strip=step(.55,fract(vF.x/cw*.5+.27*step(.5,fract(sd*3.))));col=mix(b,b2,strip*.8);float bal=bx(f.x,.08,.46,aw.x);float rail=bx(f.y,.0,.33,aw.y);win=bx(f.x,.60,.86,aw.x)*bx(f.y,.28,.78,aw.y)+bal*bx(f.x,.14,.40,aw.x)*bx(f.y,.0,.72,aw.y)*(1.-rail)*.9;
          col=mix(col,b*.40,bal*(1.-rail)*(1.-win)*det);col=mix(col,mix(b*.9,vec3(.42,.49,.50),step(.5,fract(sd*5.))),bal*rail*det);col*=mix(1.,.80,bx(f.y,.0,.05,aw.y)*fl);avg=.20;col*=mix(.90,1.,det);
          col=mix(col,b*1.04,step(H-3.1,vF.y)*.7);}
        else if(ty<2.5){                                                       // office
          float k=fract(sd*9.),v=fract(sd*13.);glass=k<.4?vec3(.08,.15,.19):k<.62?vec3(.08,.16,.14):k<.82?vec3(.12,.13,.14):vec3(.07,.11,.17);gTint=k<.4?vec3(.80,.95,1.):k<.62?vec3(.78,.98,.90):k<.82?vec3(.95,.95,.94):vec3(.74,.88,1.);
          vec3 fr=fract(sd*4.)<.45?vec3(.66,.66,.64):fract(sd*4.)<.8?vec3(.78,.73,.64):vec3(.42,.43,.44);col=fr;gCoat=.34;float mul=1.-bx(f.x,.04,.96,aw.x),sp=1.-bx(f.y,.20,1.02,aw.y);
          if(v<.38){win=(1.-mul*.8*det)*mix(1.,1.-sp*.55,fl);avg=.86;}                                       // full curtain wall
          else if(v<.66){float p=bx(f.y,.36,.96,aw.y);win=p*(1.-mul*.7);avg=.58;win=mix(avg,win,fl);col*=mix(1.,.93,step(.5,fract(id.y*.5)));}   // ribbon windows
          else if(v<.86){float X=fract(vF.x/9.6);win=bx(X,.10,.90,px.x/9.6)*(1.-sp)*(1.-mul*.6);avg=.62;}      // glass between stone piers
          else{win=bx(fract(vF.x/3.2),.18,.82,px.x/3.2)*bx(f.y,.26,.84,aw.y);avg=.37;}                         // punched windows
          win=mix(avg,win,det);gTilt=.035;}
        else if(ty<3.5){col=mix(vec3(.55,.62,.66),vec3(.75,.72,.66),step(.5,sd));col*=1.-.18*step(.5,fract(vF.x*2.))*(1.-smoothstep(.2,.6,px.x*2.));avg=0.;}
        else if(ty<4.5){col=mix(col,vec3(.80,.77,.71),.6);float gl=step(.55,wf);win=mix(bx(f.x,.07,.93,aw.x)*bx(f.y,.30,.84,aw.y)*step(.5,h1(vec2(id.y,sd*31.))),bx(fract(vF.x/1.7),.04,.96,px.x/1.7)*bx(f.y,.08,.97,aw.y),gl);col=mix(col,vec3(.62,.60,.57),step(.5,fract(vF.x/10.4))*(1.-gl)*.6);avg=mix(.3,.8,gl);win=mix(win,bx(f.x,.03,.97,aw.x)*bx(f.y,.0,.74,aw.y),gnd);gCoat=mix(.12,.28,gl);}
        else if(ty<5.5){glass=vec3(.05,.17,.15);gTint=vec3(.66,1.,.90);gCoat=.40;gTilt=.02;float st=step(vF.y,9.+3.*step(.5,fract(vF.x/24.)));col=mix(vec3(.50,.55,.53),vec3(.60,.45,.36)*(.9+.2*r),st);float mul=1.-bx(f.x,.035,.965,aw.x),sp=1.-bx(f.y,.10,1.02,aw.y);win=(1.-mul*.7*det)*(1.-sp*.6*fl)*(1.-st)+st*bx(f.x,.2,.8,aw.x)*bx(f.y,.2,.8,aw.y)*.9;avg=mix(.88,.35,st);}
        else if(ty<6.5){col=mix(vec3(.80,.71,.56),vec3(.74,.63,.49),step(.5,fract(sd*5.)));float pier=step(.80,fract(vF.x/13.6));win=bx(f.x,.05,.95,aw.x)*bx(f.y,.08,.78,aw.y)*(1.-pier);col=mix(col*.80,col,pier);avg=.55*(1.-pier);gCoat=.18;}
        else if(ty<7.5){col=mix(vec3(.80,.77,.70),vec3(.70,.68,.63),fract(sd*3.));avg=0.;win=bx(fract(vF.x/4.),.4,.6,px.x/4.)*bx(f.y,.45,.75,aw.y)*.7;avg=.04;}
        else if(ty<8.5){col=vec3(.56,.57,.57)*mix(.85,.62+.5*step(.4,fract(vF.y*3.)),1.-smoothstep(.1,.35,px.y));avg=0.;}
        else{float q=fract(sd*6.);glass=ty>9.5?vec3(.10,.11,.12):q<.3?vec3(.05,.10,.16):q<.55?vec3(.06,.13,.14):q<.8?vec3(.09,.12,.15):vec3(.11,.10,.09);gTint=ty>9.5?vec3(.94,.95,.96):q<.3?vec3(.74,.90,1.):q<.55?vec3(.76,.97,.95):q<.8?vec3(.88,.95,1.):vec3(1.,.94,.86);
          col=q<.55?vec3(.64,.65,.65):vec3(.74,.70,.62);gCoat=.42;gTilt=.03;float sp=bx(f.y,q>.5?.30:.16,1.02,aw.y);win=(1.-(1.-bx(f.x,.03,.97,aw.x))*.75*det)*mix(.86,.30+.70*sp,fl);
          float bay=vF.x/(sd>.5?33.:27.),core=bx(fract(bay),.0,sd>.3?.13:.07,px.x/30.);win*=1.-core*.92;col=mix(col,vec3(.72,.67,.58),core);win*=1.-.5*step(fract(id.y/7.),.1)*fl*step(.6,q);avg=win;}
        win=mix(avg,win,det)*(1.-par);
        if(par>.5)col*=1.05;
        vec3 g=glass*(.75+.5*mix(.5,r,det));col=mix(col,g,win);gGlass=win;
        float fg=1.-smoothstep(.10,.5,px.x),grime=fg>0.?vn(vec2(vF.x*1.1+sd*70.,vF.y*.10)):0.;col*=1.-(1.-win)*fg*.20*smoothstep(.45,.9,grime)*smoothstep(H-9.,H,vF.y+3.*grime);      // rain streaks below the parapet, close up only
        {float gn=1.-smoothstep(.004,.05,max(px.x,px.y));if(gn>0.)col*=1.+(1.-win)*gn*(.10*vn(vF*vec2(5.,3.)+sd*30.)+.07*vn(vF*23.)-.085);}col*=.93+.12*vn(vW.xz*.05+vW.y*.05+sd*50.);col*=mix(.76,1.,smoothstep(-.5,3.,vF.y+(vB.z<8.&&ty>6.5?9.:0.)));
        bool wk=ty>1.5&&ty<5.5||ty>8.5;float dim=step(.30,h1(vec2(id.y,sd*19.)));
        float on=step(wk?.50:.58,h1(id*1.7+sd*91.))*(.45+.75*h1(id+7.7));if(wk)on*=dim;if(ty>3.5&&ty<4.5&&gnd>.5)on=.55+.6*h1(vec2(id.x,sd*5.));
        vec2 gc=wk?vec2(8.,1.):vec2(3.,2.),gi=floor(id/gc);float det2=1.-smoothstep(.3,1.,max(aw.x/gc.x,aw.y/gc.y));                     // far off, light by groups of rooms so towers never turn into a flat slab
        float grp=wk?step(.42,h1(gi+sd*37.))*(.25+.45*h1(gi+4.4))*dim:step(.45,h1(gi+sd*37.))*(.25+.5*h1(gi+4.4));on=mix(mix(wk?.17:.19,grp,det2),on,det);
        gLit=mix(vec3(1.,.64,.30),wk?vec3(.92,.93,.88):vec3(.80,.90,1.),step(wk?.35:.72,h1(wk?vec2(id.y+3.,sd*9.):id+3.)))*on*win*uNight*(wk?.80:1.0)*mix(1.,(.50+.55*f.y)*(.62+.62*vn(vec2(vF.x*1.3+id.y*7.,vF.y*1.9))),det);if(ty==3.||ty==8.)gLit*=0.;
        gTilt*=det;gTilt*=2.*h1(id+.5)-1.;
      }
      diffuseColor.rgb=pow(col,vec3(1.75))*.93*(1.-.28*uWet);`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor=mix(mix(.92,.6,uWet),.14,gGlass);')
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance+=gLit;')
      .replace('#include <opaque_fragment>', `if(gGlass>.01){${SKYLIGHT}
      vec3 V=normalize(cameraPosition-vW),N=normalize(vNw+vec3(gTilt,gTilt*.6,-gTilt));float F=gCoat+(1.-gCoat)*pow(1.-max(dot(V,N),0.),4.);vec3 R=reflect(-V,N);R.y=max(R.y,R.y*.25-.012);vec3 rf=skyIn(R,sky)*gTint;float wv=vn(vec2(vF.x*.045+vNw.x*4.+vB.y,vF.y*.022+R.y*3.));
      rf*=.74+.30*smoothstep(.25,.8,wv)+.26*clamp(vF.y/max(vB.z,20.),0.,1.);outgoingLight=mix(outgoingLight,rf+gLit,F*gGlass);}
      #include <opaque_fragment>`);
  };
  return m;
}
