// Shared Gurgaon: loads the city pack, draws it, and answers physics questions about it.
// World: metres, +x east, +z south, +y up. (0,0) is lat 28.460, lon 77.0675. Half-extent 6100 m.
import * as THREE from '../vendor/three.js';

const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
const smooth = t => t * t * (3 - 2 * t);
export const hash = n => { const s = Math.sin(n * 127.1 + 311.7) * 43758.5453; return s - Math.floor(s); };

// Index = land-cover kind in land.png. Games pass their own to change season or mood.
export const DRY_PALETTE = ['#b7a27c', '#b3a78f', '#a9a498', '#7f8f4c', '#6f7a43', '#7d9b4a', '#4e6a66', '#9c8f5a', '#a39a8c', '#c0a57c', '#b7a27c', '#8f8d5c'];
export const LAND = { BARE: 0, HOUSING: 1, COMMERCIAL: 2, PARK: 3, WOOD: 4, GOLF: 5, WATER: 6, PITCH: 7, INDUSTRIAL: 8, CONSTRUCTION: 9, MILITARY: 11 };
export const BUILDING = { HOUSE: 0, APARTMENT: 1, OFFICE: 2, SHED: 3, MALL: 4 };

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
    const B = this.b = { n, start: new Uint32Array(n + 1), type: new Uint8Array(n), h: new Float32Array(n), base: new Float32Array(n), xz: new Float32Array(buf.byteLength / 2) };
    let o = 0, v = 0;
    for (let i = 0; i < n; i++) {
      const c = D.getUint8(o); B.type[i] = D.getUint8(o + 1); B.h[i] = D.getUint16(o + 2, true) / 10; o += 4; B.start[i] = v; let g = 1e9;
      for (let k = 0; k < c; k++, o += 4, v++) { const x = B.xz[v * 2] = D.getInt16(o, true) * U, z = B.xz[v * 2 + 1] = D.getInt16(o + 2, true) * U; g = Math.min(g, this.ground(x, z)); }
      B.base[i] = g;
    }
    B.start[n] = v;
    const C = 40, G = Math.ceil(2 * this.half / C), cells = this._bg = { C, G, map: new Map() };
    for (let i = 0; i < n; i++) {
      let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9;
      for (let k = B.start[i]; k < B.start[i + 1]; k++) { const x = B.xz[k * 2], z = B.xz[k * 2 + 1]; x0 = Math.min(x0, x); x1 = Math.max(x1, x); z0 = Math.min(z0, z); z1 = Math.max(z1, z); }
      const f = q => (q + this.half) / C | 0;
      for (let j = f(z0); j <= f(z1); j++) for (let q = f(x0); q <= f(x1); q++) { const id = j * G + q; let l = cells.map.get(id); if (!l) cells.map.set(id, l = []); l.push(i); }
    }
  }
  eachBuildingNear(x, z, rad, fn) {
    const { C, G, map } = this._bg, f = q => clamp((q + this.half) / C | 0, 0, G - 1), seen = new Set();
    for (let j = f(z - rad); j <= f(z + rad); j++) for (let i = f(x - rad); i <= f(x + rad); i++) { const l = map.get(j * G + i); if (l) for (const b of l) if (!seen.has(b) && !this.skip.has(b)) { seen.add(b); fn(b); } }
  }
  /** Building id whose footprint contains x,z, or -1. Top of it: city.top(id). */
  buildingAt(x, z) {
    let hit = -1; const B = this.b;
    this.eachBuildingNear(x, z, 0, i => {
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
        if (y > this.top(i)) return;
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
  _parseTrees(T) {
    this.trees = T; const C = this.meta.chunk, m = this._treeChunks = new Map();
    for (let i = 0; i < T.length; i += 3) { const id = ((T[i + 1] * .2 + this.half) / C | 0) * 64 + ((T[i] * .2 + this.half) / C | 0); let l = m.get(id); if (!l) m.set(id, l = []); l.push(i); }
  }

  // ---- drawing
  /** Creates this.group. Call update(camera) every frame; geometry streams in around the camera.
   *  opts: palette[12], range (building draw distance m), treeRange, treeColors[3], shadows, roadColor */
  build(opts = {}) {
    const o = this.opts = { palette: DRY_PALETTE, range: 3500, treeRange: 1500, nearTrees: 350, treeColors: ['#5f7a35', '#6d7440', '#55752f'], shadows: true, roadColor: '#4b4a49', ...opts };
    this.group = new THREE.Group(); this.group.name = 'gurgaon'; this._chunks = new Map(); this._queue = [];
    this.materials = { building: buildingMaterial(this.uniforms), road: roadMaterial(this.uniforms, o.roadColor), concrete: new THREE.MeshStandardMaterial({ color: '#b9b4aa', roughness: .95, side: THREE.DoubleSide }) };
    this._ground(); this._water(); this._metro(); this._treeGeo();
    const C = this.meta.chunk, N = Math.ceil(2 * this.half / C), roadsIn = new Map();
    for (const r of this.roads) for (let i = 0; i < r.n - 1; i++) {
      const id = ((r.pts[i * 2 + 1] + this.half) / C | 0) * 64 + ((r.pts[i * 2] + this.half) / C | 0); let l = roadsIn.get(id); if (!l) roadsIn.set(id, l = []);
      const last = l[l.length - 1]; if (last && last.r === r && last.b === i) last.b = i + 1; else l.push({ r, a: i, b: i + 1 });
    }
    const first = new Map(); let idx = 0; for (const [cx, cz, , n] of this.meta.chunks) { first.set(cz * 64 + cx, [idx, n]); idx += n; }
    for (let z = 0; z < N; z++) for (let x = 0; x < N; x++) { const id = z * 64 + x; this._chunks.set(id, { id, x: (x + .5) * C - this.half, z: (z + .5) * C - this.half, b: first.get(id), roads: roadsIn.get(id), trees: this._treeChunks.get(id), group: null }); }
    return this.group;
  }
  /** Stream chunks. budget = ms of building work allowed this frame. Returns how many chunks in range are still missing. */
  update(camera, budget = 5) {
    const p = camera.position, o = this.opts, R = this.meta.chunk * .71; let missing = [];
    for (const c of this._chunks.values()) {
      const d = Math.max(0, Math.hypot(c.x - p.x, c.z - p.z) - R); c.d = d;
      if (d < o.range && !c.group) missing.push(c);
      if (c.group) { c.group.visible = d < o.range; this._treeLOD(c, d); }
    }
    if (missing.length) {
      missing.sort((a, b) => a.d - b.d); const t = performance.now(); let k = 0;
      do { this._chunk(missing[k++]); } while (k < missing.length && performance.now() - t < budget);
      return missing.length - k;
    }
    return 0;
  }
  /** Build everything within rad of a point before play starts. */
  async warm(x, z, rad, onProgress = () => {}) {
    const l = [...this._chunks.values()].filter(c => !c.group && Math.hypot(c.x - x, c.z - z) < rad + 283); let t = performance.now();
    for (let i = 0; i < l.length; i++) { this._chunk(l[i]); if (performance.now() - t > 40) { onProgress(i / l.length); await new Promise(r => setTimeout(r)); t = performance.now(); } }
    onProgress(1);
  }
  _chunk(c) {
    const g = c.group = new THREE.Group(); g.position.set(c.x, 0, c.z);
    if (c.b) { const m = this._buildingMesh(c); if (m) g.add(m); }
    if (c.roads) for (const m of this._roadMesh(c)) g.add(m);
    this.group.add(g);
  }
  _buildingMesh(c) {
    const B = this.b, [s, n] = c.b; let nv = 0, ni = 0;
    for (let i = s; i < s + n; i++) if (!this.skip.has(i)) { const k = B.start[i + 1] - B.start[i]; nv += k * 5; ni += k * 6 + (k - 2) * 3; }
    if (!nv) return null;
    const pos = new Float32Array(nv * 3), nor = new Int8Array(nv * 4), uv = new Float32Array(nv * 2), info = new Uint8Array(nv * 4), ind = new Uint32Array(ni); let v = 0, q = 0;
    const put = (x, y, z, nx, ny, nz, u, w, ty, seed, h, roof) => { pos.set([x - c.x, y, z - c.z], v * 3); nor.set([nx * 127, ny * 127, nz * 127, 0], v * 4); uv.set([u, w], v * 2); info.set([ty, seed, Math.min(255, h), roof], v * 4); return v++; };
    for (let i = s; i < s + n; i++) {
      if (this.skip.has(i)) continue; const a = B.start[i], k = B.start[i + 1] - a, y0 = B.base[i], H = B.h[i], ty = B.type[i], seed = hash(i) * 255 | 0, ring = []; let along = 0;
      for (let j = 0; j < k; j++) {
        const x0 = B.xz[(a + j) * 2], z0 = B.xz[(a + j) * 2 + 1], m = a + (j + 1) % k, x1 = B.xz[m * 2], z1 = B.xz[m * 2 + 1], L = Math.hypot(x1 - x0, z1 - z0) || 1, nx = (z1 - z0) / L, nz = -(x1 - x0) / L;
        const A = put(x0, y0 - 2, z0, nx, 0, nz, along, -2, ty, seed, H, 0), Bv = put(x0, y0 + H, z0, nx, 0, nz, along, H, ty, seed, H, 0), D = put(x1, y0 + H, z1, nx, 0, nz, along + L, H, ty, seed, H, 0), E = put(x1, y0 - 2, z1, nx, 0, nz, along + L, -2, ty, seed, H, 0);
        ind.set([A, Bv, D, A, D, E], q); q += 6; along += L; ring.push(new THREE.Vector2(x0 - c.x, z0 - c.z));
      }
      const r0 = v; for (const p of ring) put(p.x + c.x, y0 + H, p.y + c.z, 0, 1, 0, p.x, p.y, ty, seed, H, 255);
      for (const f of THREE.ShapeUtils.triangulateShape(ring, [])) { ind.set([r0 + f[0], r0 + f[2], r0 + f[1]], q); q += 3; }
    }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.BufferAttribute(nor, 4, true)); g.setAttribute('fuv', new THREE.BufferAttribute(uv, 2)); g.setAttribute('info', new THREE.BufferAttribute(info, 4));
    g.setIndex(new THREE.BufferAttribute(ind.subarray(0, q), 1)); g.computeBoundingSphere();
    const m = new THREE.Mesh(g, this.materials.building); m.castShadow = m.receiveShadow = this.opts.shadows; c.buildings = m; return m;
  }
  _roadMesh(c) {
    const pos = [], ruv = [], rin = [], ind = [], cp = [], ci = []; let v = 0;
    const quad = (a, b, d, e) => { const k = cp.length / 3; cp.push(...a, ...b, ...d, ...e); ci.push(k, k + 1, k + 2, k, k + 2, k + 3); };
    for (const { r, a, b } of c.roads) {
      const p = r.pts, w = r.width / 2, dir = i => { const l = Math.hypot(p[i * 2 + 2] - p[i * 2], p[i * 2 + 3] - p[i * 2 + 1]) || 1; return [(p[i * 2 + 2] - p[i * 2]) / l, (p[i * 2 + 3] - p[i * 2 + 1]) / l]; };
      if (!r.len) { r.len = new Float32Array(r.n); for (let i = 1; i < r.n; i++) r.len[i] = r.len[i - 1] + Math.hypot(p[i * 2] - p[i * 2 - 2], p[i * 2 + 1] - p[i * 2 - 1]); }
      const total = r.len[r.n - 1], row = []; let gap = 0;
      for (let i = a; i <= b; i++) {
        const d0 = i ? dir(i - 1) : dir(0), d1 = i < r.n - 1 ? dir(i) : d0; let nx = -(d0[1] + d1[1]), nz = d0[0] + d1[0]; const l = Math.hypot(nx, nz) || 1; nx /= l; nz /= l; const k = Math.min(1.6, 1 / Math.max(.5, nx * -d1[1] + nz * d1[0]));
        const x = p[i * 2], z = p[i * 2 + 1], s = Math.min(i, r.n - 2), t = i === s ? 0 : 1, e = Math.min(r.len[i], total - r.len[i]);
        const L = [x + nx * w * k, 0, z + nz * w * k], R = [x - nx * w * k, 0, z - nz * w * k]; L[1] = this.roadY(r, s, t, L[0], L[2]); R[1] = this.roadY(r, s, t, R[0], R[2]);
        pos.push(L[0] - c.x, L[1], L[2] - c.z, R[0] - c.x, R[1], R[2] - c.z); ruv.push(-w, r.len[i], w, r.len[i]); for (let q = 0; q < 2; q++) rin.push(w, r.rank, r.oneway ? 1 : 0, e);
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
    const cv = document.createElement('canvas'); cv.width = cv.height = S; const x = cv.getContext('2d'), im = x.createImageData(S, S);
    for (let i = 0; i < S * S; i++) { const c = pal[this.land[i]] || pal[0], q = .93 + hash(i) * .14; im.data[i * 4] = Math.pow(c.r, 1 / 2.2) * 255 * q; im.data[i * 4 + 1] = Math.pow(c.g, 1 / 2.2) * 255 * q; im.data[i * 4 + 2] = Math.pow(c.b, 1 / 2.2) * 255 * q; im.data[i * 4 + 3] = 255; }
    x.putImageData(im, 0, 0); const map = new THREE.CanvasTexture(cv); map.colorSpace = THREE.SRGBColorSpace; map.anisotropy = 8; map.flipY = false;
    const cut = new THREE.DataTexture(this.cut, 4096, 4096, THREE.RedFormat); cut.magFilter = cut.minFilter = THREE.LinearFilter; cut.needsUpdate = true;
    const mat = this.materials.ground = new THREE.MeshStandardMaterial({ map, roughness: 1, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 6 });
    mat.onBeforeCompile = s => {
      Object.assign(s.uniforms, this.uniforms, { uCut: { value: cut } });
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vW;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvW=position;');
      s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vW;uniform sampler2D uCut;uniform float uWet;' + NOISE)
        .replace('#include <map_fragment>', `if(texture2D(uCut,vMapUv).r>.5)discard;
          #include <map_fragment>
          float gf=1.-smoothstep(.15,1.2,fwidth(vW.x)+fwidth(vW.z));
          diffuseColor.rgb*=.8+.4*vn(vW.xz*.045)*vn(vW.xz*.31+9.)*1.6;diffuseColor.rgb*=mix(1.,.82+.36*vn(vW.xz*2.7),gf);
          diffuseColor.rgb*=1.-.4*uWet;`).replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor=mix(1.,.55,uWet*vn(vW.xz*.08));');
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
  _metro() {
    const boxes = [], add = (g, x, y, z, r = 0) => { g.rotateY(r); g.translate(x, y, z); boxes.push(g); };
    this.metroLines = this.metro.filter(m => !m.u).map(m => {
      const p = m.p, out = []; for (let i = 0; i < p.length / 2; i++) { if (i) { const a = [p[i * 2 - 2], p[i * 2 - 1]], n = Math.ceil(Math.hypot(p[i * 2] - a[0], p[i * 2 + 1] - a[1]) / 14); for (let k = 1; k <= n; k++) out.push([a[0] + (p[i * 2] - a[0]) * k / n, a[1] + (p[i * 2 + 1] - a[1]) * k / n]); } else out.push([p[0], p[1]]); }
      const ys = out.map(q => this.ground(...q)), sm = ys.map((_, i) => { let s = 0, c = 0; for (let k = Math.max(0, i - 12); k <= Math.min(ys.length - 1, i + 12); k++) { s += ys[k]; c++; } return s / c + City.RAIL; }); let gap = 20;
      out.forEach((q, i) => {
        if (!i) return; const a = out[i - 1], L = Math.hypot(q[0] - a[0], q[1] - a[1]), r = Math.atan2(q[0] - a[0], q[1] - a[1]), x = (q[0] + a[0]) / 2, z = (q[1] + a[1]) / 2, y = (sm[i] + sm[i - 1]) / 2;
        const pitch = Math.atan2(sm[i - 1] - sm[i], L), deck = new THREE.BoxGeometry(4.8, 1.1, L + .3); deck.rotateX(pitch); add(deck, x, y - .7, z, r);
        for (const s of [-1, 1]) { const w = new THREE.BoxGeometry(.2, 1.1, L + .3); w.translate(2.3 * s, 0, 0); w.rotateX(pitch); add(w, x, y + .2, z, r); }
        if ((gap += L) > 28) { gap = 0; const g = this.ground(...q); if (this.surface(q[0], q[1], g + 2).kind !== 'under') { const c = new THREE.CylinderGeometry(.95, .95, sm[i] - g, 10); add(c, q[0], (sm[i] + g) / 2 - 1, q[1]); add(new THREE.BoxGeometry(5, 1.2, 2), q[0], sm[i] - 1.7, q[1], r); } }
      });
      return { name: m.n, pts: out.map((q, i) => new THREE.Vector3(q[0], sm[i], q[1])) };
    });
    if (boxes.length) { const g = THREE.mergeGeometries(boxes.map(b => { b.deleteAttribute('uv'); return b; })); const m = this.metroMesh = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ color: '#c3beb3', roughness: .9 })); m.castShadow = m.receiveShadow = this.opts.shadows; this.group.add(m); }
  }
  _treeGeo() {
    const paint = (g, f) => { const p = g.attributes.position, c = new Float32Array(p.count * 3); for (let i = 0; i < p.count; i++) { const k = f(p.getY(i)); c.set(k, i * 3); } g.setAttribute('color', new THREE.BufferAttribute(c, 3)); g.deleteAttribute('uv'); return g.index ? g.toNonIndexed() : g; };
    const blob = (r, x, y, z, d) => { const g = new THREE.IcosahedronGeometry(r, d); const p = g.attributes.position; for (let i = 0; i < p.count; i++) { const q = .82 + .3 * hash(Math.round(p.getX(i) * 50) + Math.round(p.getY(i) * 50) * 7 + Math.round(p.getZ(i) * 50) * 13); p.setXYZ(i, p.getX(i) * q, p.getY(i) * q * .8, p.getZ(i) * q); } g.translate(x, y, z); g.computeVertexNormals(); return paint(g, Y => { const s = clamp(.55 + (Y - y + r) / (2 * r) * .6, .5, 1.15); return [s, s, s]; }); };
    const trunk = paint(new THREE.CylinderGeometry(.13, .2, 2.6, 5).translate(0, 1.3, 0), () => [.9, .55, .5]);
    const near = THREE.mergeGeometries([trunk, blob(1.7, 0, 3.9, 0, 1), blob(1.25, 1.2, 3.3, .5, 1), blob(1.2, -1, 3.4, -.7, 1), blob(1.0, .1, 3.2, 1.3, 1)]), far = blob(2, 0, 3.5, 0, 0);
    this._tree = { near, far, mat: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, flatShading: false }) };
  }
  _treeLOD(c, d) {
    if (!c.trees) return; const o = this.opts, want = d < o.nearTrees ? 2 : d < o.treeRange ? 1 : 0; if (c.lod === want) return; c.lod = want;
    if (c.treeMesh) { c.group.remove(c.treeMesh); c.treeMesh.dispose(); c.treeMesh = null; } if (!want) return;
    const m = new THREE.InstancedMesh(want === 2 ? this._tree.near : this._tree.far, this._tree.mat, c.trees.length), M = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), pal = this._pal ||= o.treeColors.map(x => new THREE.Color(x)), col = new THREE.Color();
    c.trees.forEach((i, k) => { const T = this.trees, x = T[i] * .2, z = T[i + 1] * .2, r = hash(i), s = (T[i + 2] === 1 ? .7 : 1.1) + r * .9; M.compose(new THREE.Vector3(x - c.x, this.ground(x, z), z - c.z), q.setFromAxisAngle(up, r * 40), new THREE.Vector3(s, s * (.85 + hash(i + 5) * .5), s)); m.setMatrixAt(k, M); m.setColorAt(k, col.copy(pal[T[i + 2]] || pal[0]).multiplyScalar(.8 + hash(i + 9) * .45)); });
    m.castShadow = want === 2 && o.shadows; m.computeBoundingSphere(); c.treeMesh = m; c.group.add(m);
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

function roadMaterial(uniforms, color) {
  const m = new THREE.MeshStandardMaterial({ color, roughness: .92, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -2 });
  m.onBeforeCompile = s => {
    Object.assign(s.uniforms, uniforms);
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec2 ruv;attribute vec4 rin;varying vec2 vR;varying vec4 vI;varying vec3 vW;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvR=ruv;vI=rin;vW=(modelMatrix*vec4(position,1.)).xyz;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec2 vR;varying vec4 vI;varying vec3 vW;uniform float uWet;' + NOISE).replace('#include <color_fragment>', `#include <color_fragment>
      float w=vI.x,cl=vI.y,aw=max(fwidth(vR.x),.001),fa=1.-smoothstep(.25,1.4,aw);
      diffuseColor.rgb*=mix(.92,.72+.56*vn(vW.xz*.35)*(.6+.8*vn(vW.xz*6.)),.75);
      if(cl>4.5&&cl<9.)diffuseColor.rgb*=vec3(1.22,1.17,1.06);
      float edge=w-abs(vR.x);diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.42,.35,.25),(1.-smoothstep(.0,.9,edge))*.65*step(vI.z,1.5));
      if(cl<4.5&&vI.z<1.5&&vI.w>9.){float ln=0.;float lw=3.4;
        float dash=step(fract(vR.y/9.),.38);
        if(vI.z>.5){float q=abs(fract((vR.x+w)/lw+.5)-.5)*lw;ln=(1.-smoothstep(.07,.07+aw,q))*dash*step(1.6,edge);}
        else{ln=1.-smoothstep(.09,.09+aw,abs(abs(vR.x)-.16));float q=abs(fract(abs(vR.x)/lw+.5)-.5)*lw;ln=max(ln,(1.-smoothstep(.06,.06+aw,q))*dash*step(1.6,edge)*step(1.5,abs(vR.x)));}
        ln=max(ln,1.-smoothstep(.07,.07+aw,abs(edge-.45)));
        diffuseColor.rgb=mix(diffuseColor.rgb,vI.z>.5?vec3(.78):vec3(.8,.66,.24),ln*.75*fa*(.55+.45*vn(vW.xz*1.7)));}
      diffuseColor.rgb*=1.-.45*uWet;`).replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor=mix(.92,.16+.5*vn(vW.xz*.25),uWet);');
  };
  return m;
}

function buildingMaterial(uniforms) {
  const m = new THREE.MeshStandardMaterial({ color: '#fff', roughness: .9 });
  m.onBeforeCompile = s => {
    Object.assign(s.uniforms, uniforms);
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec2 fuv;attribute vec4 info;varying vec2 vF;varying vec4 vB;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvF=fuv;vB=info;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
      varying vec2 vF;varying vec4 vB;uniform float uNight,uWet;float gGlass=0.;vec3 gLit=vec3(0.);${NOISE}
      float bx(float x,float a,float b,float w){return smoothstep(a-w,a+w,x)*(1.-smoothstep(b-w,b+w,x));}
      vec3 plaster(float s){float k=floor(s*8.);return k<1.?vec3(.83,.78,.68):k<2.?vec3(.88,.86,.81):k<3.?vec3(.74,.62,.49):k<4.?vec3(.62,.36,.27):k<5.?vec3(.80,.74,.60):k<6.?vec3(.70,.69,.66):k<7.?vec3(.86,.72,.58):vec3(.90,.89,.86);}`)
      .replace('#include <color_fragment>', `#include <color_fragment>
      float ty=floor(vB.x+.5),sd=vB.y/255.,H=vB.z;vec3 col=plaster(sd);vec2 px=fwidth(vF);float roof=step(128.,vB.w);
      if(roof>.5){col=mix(vec3(.62,.58,.52),vec3(.74,.71,.66),fract(sd*7.3));if(ty>2.5&&ty<3.5)col=mix(vec3(.42,.52,.58),vec3(.66,.67,.66),step(.4,fract(sd*3.)));col*=.78+.4*vn(vF*.35+sd*90.);}
      else{
        float fh=ty<.5?3.2:ty<1.5?3.1:ty<2.5?3.9:4.4,cw=ty<.5?2.9:ty<1.5?6.4:ty<2.5?1.6:5.2;
        vec2 c=vec2(vF.x/cw,vF.y/fh),id=floor(c),f=fract(c);vec2 aw=px/vec2(cw,fh);float det=1.-smoothstep(.22,.75,max(aw.x,aw.y));float r=h1(id+sd*211.);
        vec3 glass=vec3(.10,.13,.16);float win=0.;float top=step(H-fh*.35,vF.y);float gnd=step(vF.y,fh);
        if(ty<.5){win=bx(f.x,.24,.74,aw.x)*bx(f.y,.30,.76,aw.y)*step(.22,r);float band=bx(f.y,.0,.07,aw.y);col=mix(col,col*.74,band*det);col=mix(col,vec3(.16,.14,.13),gnd*bx(f.x,.10,.90,aw.x)*bx(f.y,.0,.74,aw.y)*step(.45,h1(vec2(id.x,sd*77.)))*det);}
        else if(ty<1.5){vec3 b=mix(vec3(.80,.72,.60),mix(vec3(.72,.56,.44),vec3(.86,.85,.81),step(.6,sd)),step(.3,sd));col=b;float bal=bx(f.x,.08,.46,aw.x);float rail=bx(f.y,.04,.36,aw.y);win=bx(f.x,.60,.86,aw.x)*bx(f.y,.28,.78,aw.y);col=mix(col,b*.38,bal*(1.-bx(f.y,.0,.06,aw.y))*det);col=mix(col,mix(b*.9,vec3(.35,.45,.48),step(.5,fract(sd*5.))),bal*rail*det);col*=mix(1.,.82,bx(f.y,.0,.05,aw.y)*det);col*=mix(1.,.86,step(.5,fract(id.x*.5))*.6);}
        else if(ty<2.5){float k=fract(sd*9.);glass=k<.35?vec3(.10,.19,.25):k<.6?vec3(.13,.22,.21):k<.8?vec3(.22,.19,.15):vec3(.16,.17,.20);float mul=1.-bx(f.x,.05,.95,aw.x);float sp=1.-bx(f.y,.22,1.02,aw.y);col=mix(vec3(.62,.62,.60),vec3(.34,.35,.36),step(.5,fract(sd*4.)));win=(1.-mul)*(1.-sp);if(fract(sd*13.)>.62){win*=bx(fract(vF.x/9.6),.12,1.02,px.x/9.6);col=vec3(.80,.77,.71);}win=mix(win,.72,1.-det);gGlass=win;}
        else if(ty<3.5){col=mix(vec3(.55,.62,.66),vec3(.75,.72,.66),step(.5,sd));col*=1.-.18*step(.5,fract(vF.x*2.))*(1.-smoothstep(.2,.6,px.x*2.));win=0.;}
        else{col=mix(col,vec3(.82,.80,.76),.6);win=bx(f.x,.07,.93,aw.x)*bx(f.y,.30,.84,aw.y)*step(.4,h1(vec2(id.y,sd*31.)));}
        float cover=ty<.5?.20:ty<1.5?.13:.3;if(ty<1.5||ty>2.5)win=mix(cover*step(ty,4.5)*(ty>2.5&&ty<3.5?0.:1.),win,det);
        vec3 g=glass*(.7+.7*r);col=mix(col,g,win*(1.-top*.8));gGlass=max(gGlass,win*.6);
        col*=.86+.22*vn(vec2(vF.x*.22,vF.y*.07)+sd*50.);col*=mix(.72,1.,smoothstep(-.5,3.5,vF.y));
        float on=step(ty<2.5&&ty>1.5?.42:.55,h1(id*1.7+sd*91.));gLit=mix(vec3(1.,.68,.34),vec3(.82,.92,1.),step(.72,h1(id+3.))*(ty>1.5?1.:.35))*mix(.30,on,det)*win*uNight*1.15;
      }
      diffuseColor.rgb=pow(col,vec3(1.7))*1.02*(1.-.28*uWet);`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor=mix(mix(.92,.6,uWet),.12,gGlass);')
      .replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\nmetalnessFactor=gGlass*.55;')
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance+=gLit;');
  };
  return m;
}
