// The driveable world on top of lib/city.js: road graph, street furniture, and solid things.
// No drawing here, so the robot driver uses exactly what the player drives on.
import { LAND, hash } from '../lib/city.js';
import { ramps, rise, inWay, along } from './ramps.js';

export const CELL = 120;
const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
const vkey = (x, z) => (Math.round(x * 10) + 70000) * 140001 + Math.round(z * 10) + 70000;
export const rnd = (a, b = 0, c = 0) => hash(a * 1.31 + b * 7.17 + c * 13.7 + 0.5);

// Lane plan. India keeps left, so "lane 0" is the slow lane at the left edge of the travel direction.
export function lanes(r) { return r.oneway ? Math.max(1, Math.round((r.width - 1.6) / 3.4)) : Math.max(1, Math.round((r.width / 2 - .3) / 3.4)); }
/** Offset to the RIGHT of travel for a lane; negative = left of the centre line. */
export function laneOffset(r, lane) {
  const n = lanes(r), k = clamp(lane, 0, n - 1);
  if (r.oneway) return n === 1 ? 0 : -r.width / 2 + 1 + (r.width - 2) * (k + .5) / n;
  const half = r.width / 2; return -half + half * (k + .5) / n + (n === 1 ? .1 : 0);
}

const OLD = [[-3767, -60, 900], [-3600, -1900, 420], [1805, -1355, 420], [1983, 2908, 460], [-1797, 1714, 460], [-734, -1832, 380], [3169, -3271, 420], [341, -3047, 380], [1017, -5859, 420], [4169, 4354, 380], [-2851, 3096, 380], [-4553, 1569, 380]];

export class World {
  constructor(city) {
    this.city = city; this.cells = new Map(); this.near = { x: 1e9, z: 1e9, solids: [], bumps: [], ramps: [] }; this.climb = false; this.removed = new Set();
    this.roads = city.roads; this._deckH = {}; for (const r of city.roads) if (r.bridge) this._deckH[r.id] = r.off[0]; this._index(); this.flattened = this._flattenCulverts(); this.welded = this._weld(); this.levelled = this._level(); this.opened = this._openRoads(); this.ramps = ramps(city); for (const b of this.ramps) if (!b.big) { const n = city.nearestRoad(b.x, b.z, 4, r => r.rank === 14); if (n) n.road.closed = true; } this._seed();
  }

  // ---- graph: which roads meet at a vertex
  _index() {
    const one = new Map(), many = this.nodes = new Map();
    for (const r of this.roads) for (let i = 0; i < r.n; i++) {
      const k = vkey(r.pts[i * 2], r.pts[i * 2 + 1]), v = r.id * 65536 + i, o = one.get(k);
      if (o === undefined) one.set(k, v); else { let l = many.get(k); if (!l) many.set(k, l = [o]); l.push(v); }
    }
    for (const r of this.roads) { const L = r.cum = new Float32Array(r.n); for (let i = 1; i < r.n; i++) L[i] = L[i - 1] + Math.hypot(r.pts[i * 2] - r.pts[i * 2 - 2], r.pts[i * 2 + 1] - r.pts[i * 2 - 1]); r.length = L[r.n - 1]; }
  }
  node(r, i) { return this.nodes.get(vkey(r.pts[i * 2], r.pts[i * 2 + 1])); }
  /** Legal ways to carry on from vertex i of road r. Each is {r,i,dir}. */
  exits(r, i, dir, wrongWay = false) {
    const out = [], l = this.node(r, i), add = (q, k, d) => { if (d > 0 ? k < q.n - 1 : k > 0) if ((!q.oneway || (d > 0) !== wrongWay) && !this.shut?.has(q.id * 65536 + (d > 0 ? k : k - 1))) out.push({ r: q, i: k, dir: d }); };
    if (!l) { add(r, i, dir); return out; }
    for (const v of l) { const q = this.roads[Math.floor(v / 65536)], k = v % 65536; if (q === r) { add(q, k, dir); continue; } add(q, k, 1); add(q, k, -1); }
    return out;
  }

  // The map marks every bridge over a drain as a 6.5 m flyover. Keep the ones that cross a road or run long, put the
  // rest on the ground, then grow the approach ramps again from the real ones, the same height at every shared vertex.
  _flattenCulverts() {
    const R = this.roads, decks = R.filter(r => r.bridge && r.off[0] > 3), group = new Map(), low = []; let n = 0;
    for (const r of decks) {
      if (group.has(r)) continue; const g = { len: 0, real: false, all: [] }, q = [r]; group.set(r, g);
      while (q.length) { const a = q.pop(); g.all.push(a); g.len += a.length; for (const i of [0, a.n - 1]) for (const v of this.node(a, i) || []) { const o = R[Math.floor(v / 65536)]; if (o.bridge && o.off[0] > 3 && !group.has(o)) { group.set(o, g); q.push(o); } }
        for (let i = 0; i < a.n && !g.real; i++) this.city._eachSeg(a.pts[i * 2], a.pts[i * 2 + 1], 0, (q2, k, t, d) => { if (q2 !== a && d < q2.width / 2 && q2.off[k] < a.off[i] - 3.5 && q2.off[k + 1] < a.off[i] - 3.5) g.real = true; }); }
      if (g.len > 48) g.real = true; else if (g.len < 14) g.real = false; if (!g.real) n += g.all.length; low.push(g);
    }
    const STEP = .05, B = []; const set = (r, i, h) => { if (r.off[i] < 0 || r.off[i] >= h - .01) return; r.off[i] = h; (B[Math.ceil(h / STEP)] ||= []).push([r, i]); };
    const put = (r, i, h) => { set(r, i, h); for (const v of this.node(r, i) || []) set(R[Math.floor(v / 65536)], v % 65536, h); };
    for (const r of R) for (let i = 0; i < r.n; i++) if (r.off[i] > 0) r.off[i] = 0;
    for (const g of low) for (const r of g.all) if (g.real) { const h = r.id in this._deckH ? this._deckH[r.id] : 6.5; for (let i = 0; i < r.n; i++) put(r, i, h); } else r.bridge = false;
    for (let b = B.length - 1; b > 0; b--) for (let q = 0; q < (B[b]?.length || 0); q++) { const [r, i] = B[b][q], h = r.off[i]; if (Math.ceil(h / STEP) !== b) continue; for (const d of [1, -1]) if (i + d >= 0 && i + d < r.n) { const m = h - Math.abs(r.cum[i + d] - r.cum[i]) * .05; if (m > .05) put(r, i + d, m); } }
    return n;
  }
  _setNode(r, i, h, queue) { const l = this.node(r, i); r.off[i] = h; if (l) for (const v of l) { const q = this.roads[Math.floor(v / 65536)], k = v % 65536; if (q === r && k === i) continue; q.off[k] = h; queue.push([q, k]); } queue.push([r, i]); }
  /** Spread height changes along the roads until every slope is one a car can climb. */
  _relax(queue) {
    let guard = 6000; while (queue.length && guard--) {
      const [r, i] = queue.pop(); for (const d of [1, -1]) { let j = i, val = r.off[i]; while (j + d >= 0 && j + d < r.n) { const a = j; j += d; const lim = .078 * Math.abs(r.cum[j] - r.cum[a]) + .02, o = r.off[j]; if (Math.abs(val - o) <= lim) break; val -= Math.sign(val - o) * lim; if (this.node(r, j)) { this._setNode(r, j, val, queue); break; } r.off[j] = val; } }
    }
  }

  // Where a slip road leaves a ramp, the map lets one climb while the other drops, with both still on the same tarmac.
  // Keep them level until they have moved apart sideways, then let the height difference in at a slope a car can take.
  _weld() {
    const R = this.roads; let n = 0;
    for (const l of [...this.nodes.values()]) {
      if (l.length < 2) continue; let any = false; for (const v of l) { const r = R[Math.floor(v / 65536)], k = v % 65536; if (r.off[k] || r.off[Math.min(r.n - 1, k + 2)] || r.off[Math.max(0, k - 2)]) any = true; } if (!any) continue;
      const B = []; for (const v of l) { const r = R[Math.floor(v / 65536)], k = v % 65536; for (const d of [1, -1]) { if (k + d < 0 || k + d >= r.n) continue; const e = clamp(k + d * 3, 0, r.n - 1), x = r.pts[e * 2] - r.pts[k * 2], z = r.pts[e * 2 + 1] - r.pts[k * 2 + 1], m = Math.hypot(x, z) || 1; B.push({ r, k, d, x: x / m, z: z / m, h: r.off[e], L: Math.abs(r.cum[e] - r.cum[k]) }); } }
      for (const a of B) {
        const mates = B.filter(b => b.r !== a.r && b.x * a.x + b.z * a.z > .8 && b.h > .3 && b.h > a.h + .25); if (!mates.length) continue;
        let cur = a.r.off[a.k], j = a.k, moved = false; const queue = [];
        for (let s = 0; s < 14; s++) {
          j += a.d; if (j < 0 || j >= a.r.n) break; const x = a.r.pts[j * 2], z = a.r.pts[j * 2 + 1], step = Math.abs(a.r.cum[j] - a.r.cum[j - a.d]); let best = null;
          this.city._eachSeg(x, z, 14, (q, i, t, d, dx, dz, L) => { if (q === a.r || d > q.width / 2 + .3 || q.rank > a.r.rank + 3 && q.width < a.r.width || Math.abs(dx * a.x + dz * a.z) / (L || 1) < .7) return; const h = q.off[i] + (q.off[i + 1] - q.off[i]) * t; if (h < a.r.off[j] - .1) return; if (Math.abs(h - cur) < step * .085 + .3 && (best === null || h > best)) best = h; });
          if (best === null) break; if (Math.abs(a.r.off[j] - best) > .05) { this._setNode(a.r, j, best, queue); moved = true; } cur = best;
        }
        if (moved) { n++; this._relax(queue); }
      }
    }
    return n;
  }
  // Two surfaces that share the same strip of tarmac at slightly different heights make a wedge that throws a car. Bring the
  // lower one up until they part, and smooth the few places where the map drops a road by metres within one segment.
  _level() {
    const R = this.roads, cell = (x, z) => Math.floor(x / 60) * 4096 + Math.floor(z / 60); let n = 0;
    for (let pass = 0; pass < 5; pass++) {
      const up = new Set(); for (const r of R) for (let i = 0; i < r.n; i++) if (r.off[i]) { const x = r.pts[i * 2], z = r.pts[i * 2 + 1]; for (const p of [-14, 14]) for (const q of [-14, 14]) up.add(cell(x + p, z + q)); }
      let hit = 0; for (const a of R) for (let j = 0; j < a.n; j++) {
        if (!up.has(cell(a.pts[j * 2], a.pts[j * 2 + 1]))) continue;
        const s = Math.min(j, a.n - 2), ax = a.pts[s * 2 + 2] - a.pts[s * 2], az = a.pts[s * 2 + 3] - a.pts[s * 2 + 1], al = Math.hypot(ax, az) || 1, x = a.pts[j * 2], z = a.pts[j * 2 + 1]; let best = null;
        this.city._eachSeg(x, z, 1, (q, i, t, d, dx, dz, L) => { if (q === a || d > q.width / 2 + 1 || Math.abs(dx * ax + dz * az) / (L * al) < .7) return; const h = q.off[i] + (q.off[i + 1] - q.off[i]) * t, g = h - a.off[j]; if (g > .22 && g < 2.6 && (best === null || h > best)) best = h; });
        if (best !== null) { const Q = []; this._setNode(a, j, best, Q); this._relax(Q); hit++; }
        if (j < a.n - 1) { const L = a.cum[j + 1] - a.cum[j], d = Math.abs(a.off[j + 1] - a.off[j]); if (d > .5 && d / (L || 1) > .12) { const k = Math.abs(a.off[j]) > Math.abs(a.off[j + 1]) ? j : j + 1; this._relax([[a, k]]); hit++; } }
      }
      n += hit; if (!hit) break;
    }
    return n;
  }
  // Some footprints lie across a road, or so far into it that a car cannot pass. Take those out so every road can be driven.
  _openRoads() {
    const c = this.city, hit = new Map(), own = c._mapCount ?? Infinity, shut = this.shut = new Set(), B = c.b, G = c._bg, box = new Float32Array(B.n * 4); // boxes first: nearly every point is clear
    for (let i = 0; i < B.n; i++) { let a = 1e9, b = 1e9, e = -1e9, f = -1e9; for (let k = B.start[i]; k < B.start[i + 1]; k++) { const x = B.xz[k * 2], z = B.xz[k * 2 + 1]; if (x < a) a = x; if (x > e) e = x; if (z < b) b = z; if (z > f) f = z; } box.set([a - 1, b - 1, e + 1, f + 1], i * 4); }
    // somebody's office is worth more than a short cut: big, tall and named buildings stay, and that bit of road is closed instead
    const keep = new Set(); for (const l of c.labels) { const b = c.buildingAt(l[1], l[2]); if (b >= 0) keep.add(b); } for (let i = 0; i < B.n; i++) if (B.h[i] > 20 || (box[i * 4 + 2] - box[i * 4]) * (box[i * 4 + 3] - box[i * 4 + 1]) > 900) keep.add(i);
    const near = (x, z) => { const l = G.map.get(Math.floor((z + c.half) / G.C) * G.G + Math.floor((x + c.half) / G.C)); if (l) for (const i of l) if (x > box[i * 4] && x < box[i * 4 + 2] && z > box[i * 4 + 1] && z < box[i * 4 + 3]) return true; return false; };
    for (const r of this.roads) if (r.rank !== 14) for (let i = 0; i < r.n - 1; i++) { if (Math.max(Math.abs(r.off[i]), Math.abs(r.off[i + 1])) > 1) continue; const dx = r.pts[i * 2 + 2] - r.pts[i * 2], dz = r.pts[i * 2 + 3] - r.pts[i * 2 + 1], n = Math.ceil(Math.hypot(dx, dz) / 3.5), y = c.ground(r.pts[i * 2], r.pts[i * 2 + 1]) + .5; for (let k = 0; k < n; k++) {
        const px = r.pts[i * 2] + dx * k / n, pz = r.pts[i * 2 + 1] + dz * k / n; if (near(px, pz)) for (let q = 0; q < 4; q++) { // can a car squeeze past, a little to one side?
          const h = c.collide(px, pz, r.rank < 8 ? 1 : .05, y); if (!h || h.id >= own) break; if (r.rank < 8 && Math.hypot(h.x - px, h.z - pz) < .75) { const g = c.collide(h.x, h.z, .97, y); if (!g || g.depth < .04) break; } if (keep.has(h.id)) { shut.add(r.id * 65536 + i); break; } hit.set(h.id, 1); c.skip.add(h.id); } } }
    return hit.size;
  }

  // ---- lazily built street furniture, 120 m cells, the same every visit
  _seed() {
    const half = this.city.half, G = this.G = Math.ceil(2 * half / CELL), id = (x, z) => clamp((z + half) / CELL | 0, 0, G - 1) * G + clamp((x + half) / CELL | 0, 0, G - 1);
    this.cellId = id; this._segs = new Map();
    for (const r of this.roads) for (let i = 0; i < r.n - 1; i++) { const c = id((r.pts[i * 2] + r.pts[i * 2 + 2]) / 2, (r.pts[i * 2 + 1] + r.pts[i * 2 + 3]) / 2); let l = this._segs.get(c); if (!l) this._segs.set(c, l = []); l.push(r.id * 65536 + i); }
    const T = this.city.trees, n = T.length / 3, count = new Uint32Array(G * G + 1), at = new Uint32Array(n);
    for (let i = 0; i < n; i++) count[(at[i] = id(T[i * 3] * .2, T[i * 3 + 1] * .2)) + 1]++;
    for (let i = 0; i < G * G; i++) count[i + 1] += count[i];
    const items = new Uint32Array(n), p = count.slice(); for (let i = 0; i < n; i++) items[p[at[i]]++] = i; this._trees = { count, items };
    this._pillars = new Map();
    for (const m of this.city.metro) { // same spacing as the engine's own pillars
      if (m.u) continue; const p = m.p, out = [[p[0], p[1]]]; let gap = 20;
      for (let i = 1; i < p.length / 2; i++) { const a = [p[i * 2 - 2], p[i * 2 - 1]], k = Math.ceil(Math.hypot(p[i * 2] - a[0], p[i * 2 + 1] - a[1]) / 14); for (let j = 1; j <= k; j++) out.push([a[0] + (p[i * 2] - a[0]) * j / k, a[1] + (p[i * 2 + 1] - a[1]) * j / k]); }
      out.forEach((q, i) => { if (!i) return; if ((gap += Math.hypot(q[0] - out[i - 1][0], q[1] - out[i - 1][1])) > 28) { gap = 0; if (Math.abs(q[0]) > half || Math.abs(q[1]) > half) return; const c = id(q[0], q[1]); let l = this._pillars.get(c); if (!l) this._pillars.set(c, l = []); l.push(q); } });
    }
  }
  clear(x, z, r, y) { return !this.city.collide(x, z, r, y); }
  cell(id) {
    let c = this.cells.get(id); if (c) return c;
    c = { id, bumps: [], solids: [], parked: [], lamps: [], cows: [], stalls: [], barricades: [], boards: [], heaps: [], people: [], walkers: [], poles: [], tubes: [], dogs: [], potholes: [] }; this.cells.set(id, c);
    const city = this.city, solid = (o) => { c.solids.push(o); return o; };
    const { count, items } = this._trees; for (let k = count[id]; k < count[id + 1]; k++) { const i = items[k] * 3, x = city.trees[i] * .2, z = city.trees[i + 1] * .2, g = city.ground(x, z); solid({ kind: 'tree', x, z, r: city.trees[i + 2] === 1 ? .22 : .32, y0: g - 1, y1: g + 4 }); }
    for (const [x, z] of this._pillars.get(id) || []) { const g = city.ground(x, z); if (city.surface(x, z, g + 2).kind !== 'under') solid({ kind: 'pillar', x, z, r: 1.0, y0: g - 1, y1: g + 11 }); }
    let lastBoard = false; const own = !(city.opts && 'detail' in city.opts);
    for (const v of this._segs.get(id) || []) {
      const r = this.roads[Math.floor(v / 65536)], i = v % 65536, x0 = r.pts[i * 2], z0 = r.pts[i * 2 + 1], dx = r.pts[i * 2 + 2] - x0, dz = r.pts[i * 2 + 3] - z0, L = Math.hypot(dx, dz); if (L < 2) continue;
      const ux = dx / L, uz = dz / L, nx = -uz, nz = ux, w = r.width / 2, q = n => rnd(r.id, i, n), flat = Math.max(Math.abs(r.off[i]), Math.abs(r.off[i + 1])) < .05;
      const at = (t, side) => ({ x: x0 + dx * t + nx * side, z: z0 + dz * t + nz * side }), yaw = Math.atan2(-ux, -uz);
      const s0 = r.cum[i], s1 = r.cum[i + 1], every = (step, phase, fn) => { for (let s = Math.ceil((s0 - phase) / step) * step + phase; s < s1; s += step) fn((s - s0) / L, Math.round((s - phase) / step)); };
      const land = city.landAt(x0, z0), bz = this.bazaar(x0, z0), village = bz > .15;
      // lamp posts on the bigger roads, flyovers too
      if (own && r.rank <= 4 && !r.tunnel && r.off[i] > -.3) every(r.rank < 2 ? 38 : 34, 17, (t, k) => { const side = r.oneway ? 1 : (k & 1 ? 1 : -1), p = at(t, side * (w + (r.off[i] > .5 ? -.1 : .7))), o = r.off[i] + (r.off[i + 1] - r.off[i]) * t; if (this._onRoad(p.x, p.z, r, .2)) return; const y = o > .3 ? city.roadY(r, i, t, p.x, p.z) : city.ground(p.x, p.z); c.lamps.push({ x: p.x, y, z: p.z, yaw: Math.atan2(nx * -side, nz * -side), h: r.rank < 2 ? 10.5 : 8.2 }); if (o < .5) solid({ kind: 'lamp', x: p.x, z: p.z, r: .16, y0: y - 1, y1: y + 8 }); });
      if (!own && r.rank <= 6 && flat && !r.tunnel) { const step = r.rank < 5 ? 32 : 40; every(step, step / 2, t => { const p = at(t, -(w + .75)); if (this._onRoad(p.x, p.z, r, .1)) return; const y = city.ground(p.x, p.z); solid({ kind: 'lamp', x: p.x, z: p.z, r: .12, y0: y - 1, y1: y + 8 }); }); }
      if (r.tunnel) every(11, 5, t => { for (const q of w > 4 ? [-w * .5, w * .5] : [0]) { const p = at(t, q), y = city.ground(p.x, p.z) - .68; if (city.roadY(r, i, t, p.x, p.z) < y - 3.4) c.tubes.push({ x: p.x, y, z: p.z, yaw }); } });
      if (!own && r.rank < 5 && !r.tunnel && city._median && Math.max(Math.abs(r.off[i]), Math.abs(r.off[i + 1])) <= .25) this._dividers(c, r, i, L, w, at, solid);
      // potholes: no road in this city is without them, the highway included. They come in families, each laid flat on the slope of the road.
      if (r.rank !== 8 && r.rank !== 14 && Math.abs(r.off[i + 1] - r.off[i]) < .3) every(r.rank < 2 ? 52 : r.rank < 5 || r.rank > 8 ? 32 : 24, 9 + rnd(r.id, 5) * 14, (t, k) => {
        if (rnd(r.id, k, 65) > .56) return; const side = (rnd(r.id, k, 66) - .5) * r.width * .78, n = 1 + Math.floor(rnd(r.id, k, 69) ** 2 * 3.6);
        for (let j = 0; j < n; j++) { const R = (j ? .3 : .45) + rnd(k, r.id, 67 + j * 7) ** 2 * (j ? .5 : .95), u = clamp(t + (j ? (rnd(r.id, k, 70 + j) - .5) * 6 / L : 0), 0, 1), p = at(u, clamp(side + (j ? (rnd(r.id, k, 75 + j) - .5) * 2.6 : 0), -w + R + .2, w - R - .2)); const a = rnd(k, r.id, 68 + j) * 6, y = q => city.roadY(r, i, clamp(u + ((q[0] - p.x) * ux + (q[1] - p.z) * uz) / L, 0, 1), q[0], q[1]), Sa = Math.sin(a), Ca = Math.cos(a), dz = (y([p.x + Sa * R, p.z + Ca * R]) - y([p.x - Sa * R, p.z - Ca * R])) / (2 * R), dx = (y([p.x + Ca * R, p.z - Sa * R]) - y([p.x - Ca * R, p.z + Sa * R])) / (2 * R); c.potholes.push({ kind: 'hole', x: p.x, z: p.z, r: R, d: .035 + R * .075, y: y([p.x, p.z]), a, p: -Math.atan(dz), q: Math.atan(dx), wet: rnd(r.id, k, 90) < .15 }); }
      });
      if (!flat || r.tunnel) continue;
      const nearEnd = Math.min(s0, r.length - s1);
      // speed breakers
      if (r.rank >= 3 && r.rank <= 7 && r.length > 70 && nearEnd > 14) every(r.rank === 3 ? 420 : r.rank === 4 ? 230 : 135, 40 + q(1) * 0 + rnd(r.id, 9) * 60, (t, k) => {
        if (rnd(r.id, k, 21) > .72) return; const p = at(t, 0); c.bumps.push({ kind: 'breaker', x: p.x, z: p.z, ux, uz, w: r.width, h: .13, len: .62, y: city.roadY(r, i, t, p.x, p.z), yaw, road: r, painted: rnd(r.id, k, 22) < .6 });
        if (rnd(r.id, k, 23) < .1) c.barricades.push({ ...at(Math.min(1, t + 10 / L), w * .45), yaw, r: .9 }, { ...at(Math.max(0, t - 10 / L), -w * .45), yaw, r: .9 });
      });
      // parked cars, both sides, half on the road, as nature intended
      if ((r.rank === 6 || r.rank === 7 || r.rank === 5) && r.length > 45 && nearEnd > 9 && land !== LAND.WOOD && land !== LAND.BARE) every(7.4, 3, (t, k) => {
        for (const side of [1, -1]) { if (rnd(r.id, k, side + 40) > (r.width > 5.5 ? .34 : .14)) continue; const d = w + (r.width > 5.5 ? .55 : .9), p = at(t, side * d); if (this._onRoad(p.x, p.z, r, .9) || !this.clear(p.x, p.z, 1.15, 0)) continue; c.parked.push({ x: p.x, z: p.z, yaw: yaw + (side > 0 ? 0 : Math.PI) + (rnd(k, r.id, 5) - .5) * .12, type: rnd(r.id, k, side + 50), tint: rnd(r.id, k, side + 60), id: r.id * 1e5 + k * 2 + (side > 0 ? 1 : 0) }); }
      });
      // cows own the middle of everything
      if (r.rank >= 2 && r.rank <= 7 && nearEnd > 6) every(village ? 95 : r.rank <= 4 ? 200 : 280, 40 + rnd(r.id, 3) * (village ? 50 : 140), (t, k) => {
        if (rnd(r.id, k, 71) > .55) return; const n = 1 + Math.floor(rnd(r.id, k, 72) ** 2 * 4); for (let j = 0; j < n; j++) { const p = at(clamp(t + (rnd(r.id, k, 73 + j) - .5) * 9 / L, 0, 1), (rnd(r.id, k, 80 + j) - .5) * r.width * (j ? 1.4 : .9)); if (!this.clear(p.x, p.z, 1.2, 0)) continue; c.cows.push({ x: p.x, z: p.z, yaw: rnd(r.id, k, 90 + j) * 6.3, sit: rnd(r.id, k, 95 + j) < .45, tint: rnd(r.id, k, 99 + j) }); }
      });
      // tea stall or fruit cart on the shoulder, with its regulars
      if (r.rank >= 2 && r.rank <= 6 && nearEnd > 4) every(village ? 38 : r.rank <= 4 ? 140 : 320, 18 + rnd(r.id, 4) * (village ? 20 : 100), (t, k) => {
        if (rnd(r.id, k, 31) > .6) return; const side = rnd(r.id, k, 32) < .5 ? 1 : -1, p = at(t, side * (w + (village ? 1.35 : 2.3))); if (this._onRoad(p.x, p.z, r, 1.4) || !this.clear(p.x, p.z, 1.7, 0)) return;
        const chai = rnd(r.id, k, 33) < .55, face = Math.atan2(-nx * side, -nz * side) + Math.PI; c.stalls.push({ x: p.x, z: p.z, yaw: face, chai, id: r.id * 1e3 + k }); solid({ kind: chai ? 'stall' : 'cart', x: p.x, z: p.z, r: 1.05, y0: city.ground(p.x, p.z) - 1, y1: city.ground(p.x, p.z) + 2.4, ref: c.stalls.at(-1) });
        const n = 2 + Math.floor(rnd(r.id, k, 34) * 3); for (let j = 0; j < n; j++) { const a = j * 1.9 + rnd(r.id, k, 35), m = 1.9 + rnd(k, j, 36) * .7; const h = { x: p.x + nx * side * Math.abs(Math.cos(a)) * m * .6 + ux * Math.sin(a) * m, z: p.z + nz * side * Math.abs(Math.cos(a)) * m * .6 + uz * Math.sin(a) * m }; c.people.push({ ...h, yaw: Math.atan2(h.x - p.x, h.z - p.z), tint: rnd(r.id, k, 37 + j) }); }
      });
      if (r.rank >= 3 && r.rank <= 7 && nearEnd > 6) every(210, 70 + rnd(r.id, 6) * 100, (t, k) => { if (rnd(r.id, k, 61) > .5) return; const p = at(t, (rnd(r.id, k, 62) < .5 ? -1 : 1) * (w + .5)); c.dogs.push({ x: p.x, z: p.z, yaw: rnd(k, r.id, 63) * 6.3, tint: rnd(k, r.id, 64) }); });
      // people on foot, at the edge of the road because there is a parked car on the footpath
      if (r.rank >= 2 && r.rank <= 7 && L > 5) every(village ? 13 : r.rank <= 4 ? 75 : 48, rnd(r.id, 11) * 12, (t, k) => {
        if (rnd(r.id, k, 111) > .4 + bz * .6) return; const side = rnd(r.id, k, 112) < .5 ? -1 : 1, off = side * (w + .15 + rnd(r.id, k, 113) * (r.rank <= 4 ? 1.3 : .4)), p = at(t, off); if (!this.clear(p.x, p.z, .7, 0) || this._onRoad(p.x, p.z, r, .2)) return; c.walkers.push({ x: p.x, z: p.z, ux, uz, a: -Math.min(L * t, 14), b: Math.min(L * (1 - t), 14), s: rnd(r.id, k, 114) * 28, dir: rnd(r.id, k, 115) < .5 ? 1 : -1, v: 1.05 + rnd(r.id, k, 116) * .5, tint: rnd(r.id, k, 117), type: rnd(r.id, k, 118) });
      });
      // wires: every pole knows every other pole
      if (r.rank >= 5 && r.rank <= 7 && r.length > 40 && (village || rnd(r.id, 12) < .25)) every(27, 9, (t, k) => { const side = rnd(r.id, 13) < .5 ? 1 : -1, p = at(t, side * (w + .5)); if (this._onRoad(p.x, p.z, r, .2) || !this.clear(p.x, p.z, .25, 0)) return; const y = city.ground(p.x, p.z); c.poles.push({ x: p.x, z: p.z, y, yaw, k: r.id * 1000 + k }); solid({ kind: 'lamp', x: p.x, z: p.z, r: .14, y0: y - 1, y1: y + 7 }); });
      // hoardings. An election one goes where a driver can read it, and at the very first spot of the first drive.
      if (r.rank <= 3 && !lastBoard) every(r.rank < 2 ? 300 : 380, 90 + rnd(r.id, 7) * 120, (t, k) => {
        const side = r.oneway ? -1 : (rnd(r.id, k, 44) < .5 ? 1 : -1); for (const d of [w + 7.5, w + 11, w + 5]) { const p = at(t, side * d); if (this._onRoad(p.x, p.z, null, 5.2) || !this.clear(p.x, p.z, 5.5, 0)) continue; lastBoard = true; c.boards.push({ x: p.x, z: p.z, yaw: Math.atan2(-ux, -uz) + (side < 0 ? Math.PI : 0) + .24, text: Math.floor(rnd(r.id, k, 45) * 1e6), vote: Math.hypot(p.x - 1552, p.z + 3668) < 9 || rnd(r.id, k, 46) < .85 && this._inSight(p.x, p.z, x0 + dx * t + ux * side * 34, z0 + dz * t + uz * side * 34) }); solid({ kind: 'pole', x: p.x, z: p.z, r: .35, y0: city.ground(p.x, p.z) - 1, y1: city.ground(p.x, p.z) + 11 }); return; }
      });
      // heaps of construction rubble: officially a nuisance, unofficially a ramp
      if (r.rank >= 3 && r.rank <= 14 && nearEnd > 10) every(r.cls === 'track' ? 85 : 520, 50 + rnd(r.id, 8) * 100, (t, k) => {
        if (rnd(r.id, k, 51) > .5) return; const p = at(t, (r.cls === 'track' ? .1 : 1) * (rnd(r.id, k, 52) < .5 ? -1 : 1) * (w + 2.2)); if (r.cls !== 'track' && (this._onRoad(p.x, p.z, r, 1) || !this.clear(p.x, p.z, 4.2, 0))) return; if (!this.clear(p.x, p.z, 2.6, 0)) return;
        c.bumps.push({ kind: 'heap', x: p.x, z: p.z, ux, uz, w: 3.6, h: 1.05, len: 4.2, yaw, y: city.ground(p.x, p.z) });
      });
    }
    this._clearRamps(c);
    for (const b of c.barricades) solid({ kind: 'barricade', x: b.x, z: b.z, r: b.r, y0: city.ground(b.x, b.z) - 1, y1: city.ground(b.x, b.z) + 1.4, ref: b });
    this._piers(c, id); return c;
  }
  /** Can a driver at x1,z1 see a board at x,z, or is there a tree in the way? */
  _inSight(x, z, x1, z1) {
    const { count, items } = this._trees, T = this.city.trees, ex = x1 - x, ez = z1 - z, L2 = ex * ex + ez * ez;
    for (const id of new Set([this.cellId(x, z), this.cellId(x1, z1), this.cellId((x + x1) / 2, (z + z1) / 2)])) for (let k = count[id]; k < count[id + 1]; k++) { const i = items[k] * 3, dx = T[i] * .2 - x, dz = T[i + 1] * .2 - z, u = (dx * ex + dz * ez) / L2; if (u > -.08 && u < .85 && Math.hypot(dx - ex * u, dz - ez * u) < 4.4) return false; } return true;
  }
  /** Nothing stands on a ramp, in front of it or where you come down. Two barricades say so. */
  _clearRamps(c) {
    const R = this.ramps, x0 = (c.id % this.G + .5) * CELL - this.city.half, z0 = (Math.floor(c.id / this.G) + .5) * CELL - this.city.half; if (!R.some(b => Math.abs(b.x - x0) < 170 && Math.abs(b.z - z0) < 170)) return;
    for (const k of ['cows', 'bumps', 'barricades', 'people', 'walkers', 'dogs', 'parked', 'stalls']) c[k] = c[k].filter(o => !inWay(R, o.x, o.z)); c.potholes = c.potholes.filter(o => !inWay(R, o.x, o.z, 5, 3)); c.solids = c.solids.filter(o => !('ref' in o) || !inWay(R, o.x, o.z));
    for (const b of R) if (b.big) for (const s of [-1, 1]) { const m = -b.len - 13, q = s * (b.w / 2 - .9), x = b.x + b.ux * m - b.uz * q, z = b.z + b.uz * m + b.ux * q; if (this.cellId(x, z) === c.id) c.barricades.push({ x, z, yaw: b.yaw, r: .9 }); }
  }
  /** The engine draws a concrete divider on the highway, fences on other medians and a crash rail on the highway's edge. Make them felt:
   *  concrete stops you, the rest gives way with a bang. Same rules for where they stand as in lib/city.js. */
  _dividers(c, r, i, L, w, at, solid) {
    const city = this.city; r.len ||= r.cum; const med = city._median(r), g = Math.min(med[i], med[i + 1]), mate = r.mate[i], fence = hash(r.name.length * 7 + r.rank) > .45, put = (p, kind) => { const y = city.ground(p.x, p.z); solid({ kind, x: p.x, z: p.z, r: kind === 'divider' ? .3 : .15, y0: y - 1, y1: y + 1.1 }); };
    if (g > .5 && r.id < mate && (r.rank === 0 || fence)) { const n = Math.ceil(L / (r.rank ? 1.6 : 1)); for (let k = 0; k < n; k++) { const t = (k + .5) / n, p = at(t, w + (med[i] + (med[i + 1] - med[i]) * t) / 2); if (city._onRoad(p.x, p.z, r.id, mate, .2) || city.isCut(p.x, p.z)) continue; put(p, r.rank ? 'rail' : 'divider'); } }
    if (r.rank === 0) { const n = Math.ceil(L / 1.6); for (let k = 0; k < n; k++) { const t = (k + .5) / n, m = at(t, -(w + 1)); if (city._onRoad(m.x, m.z, r.id) || city.isCut(m.x, m.z)) continue; put(at(t, -(w + .4)), 'rail'); } }
  }
  /** 0..1: how much this spot is an old bazaar or an urban village, with everything on the street. */
  bazaar(x, z) { let b = 0; for (const [cx, cz, r] of OLD) b = Math.max(b, 1 - Math.hypot(x - cx, z - cz) / r); return Math.max(0, Math.min(1, b * 2)); }
  _onRoad(x, z, not, pad) { let hit = false; this.city._eachSeg(x, z, pad + 9, (r, i, t, d) => { if (r !== not && d < r.width / 2 + pad) hit = true; }); return hit; }
  // Flyover piers live only in the engine's concrete mesh, so read them back from it once that chunk exists.
  _piers(c, id) {
    const half = this.city.half, x0 = (id % this.G) * CELL - half, z0 = Math.floor(id / this.G) * CELL - half, chunks = this.city._chunks; if (!chunks) { c.pending = true; return; }
    const S = this.city.meta.chunk; let missing = false;
    for (const X of new Set([Math.floor((x0 + half) / S), Math.floor((x0 + CELL - 1 + half) / S)])) for (const Z of new Set([Math.floor((z0 + half) / S), Math.floor((z0 + CELL - 1 + half) / S)])) {
      const k = chunks.get(Z * 64 + X); if (!k) continue; if (!k.group) { missing = true; continue; }
      for (const p of k.piers ||= piersOf(k, this.city)) if (p.x >= x0 && p.x < x0 + CELL && p.z >= z0 && p.z < z0 + CELL && !c.solids.some(s => s.kind === 'pier' && Math.hypot(s.x - p.x, s.z - p.z) < .5)) c.solids.push({ kind: 'pier', x: p.x, z: p.z, r: p.r, y0: p.y0, y1: p.y1 });
    }
    c.pending = missing;
  }
  around(x, z, rad, fn) {
    const h = this.city.half, f = v => clamp((v + h) / CELL | 0, 0, this.G - 1);
    for (let j = f(z - rad); j <= f(z + rad); j++) for (let i = f(x - rad); i <= f(x + rad); i++) { const c = this.cell(j * this.G + i); if (c.pending) this._piers(c, c.id); fn(c); }
  }
  /** Keep a short list of solids and bumps close to the car. */
  focus(x, z) {
    const n = this.near; if (Math.hypot(x - n.x, z - n.z) < 6) return n; n.x = x; n.z = z; n.solids.length = n.bumps.length = 0; n.ramps = this.ramps.filter(b => Math.abs(b.x - x) < 45 && Math.abs(b.z - z) < 45);
    this.around(x, z, 16, c => { for (const s of c.solids) if (!s.gone && Math.abs(s.x - x) < 16 && Math.abs(s.z - z) < 16) n.solids.push(s); for (const b of c.bumps) if (Math.abs(b.x - x) < 22 && Math.abs(b.z - z) < 22) n.bumps.push(b); for (const b of c.potholes) if (Math.abs(b.x - x) < 18 && Math.abs(b.z - z) < 18) n.bumps.push(b); }); return n;
  }

  // ---- what a wheel rests on
  /** Highest surface no more than 0.55 m above h, plus speed breakers and grit. null if there is only a wall here. */
  floor(x, z, h, out) {
    out.ramp = null; const s = this.city.surface(x, z, h - .75); if (s.y > h + .8 && !(s.kind === 'ground' && s.y < h + 2.2)) return null;
    let y = s.y; const road = s.road, soft = s.kind === 'ground' || (road && road.rank === 14);
    if (soft) y += (Math.sin(x * 1.9 + z * .7) + Math.sin(z * 2.3 - x * 1.1)) * .016; else if (road && road.rank > 4) y += Math.sin(x * 1.3 + z * 1.7) * .007;
    for (const b of this.near.bumps) {
      const ex = x - b.x, ez = z - b.z; if (b.kind === 'hole') { const q = (ex * ex + ez * ez) / (b.r * b.r); if (q < 1 && road && Math.abs(b.y - s.y) < .5) y -= b.d * (1 - q); continue; } const a = ex * b.ux + ez * b.uz; if (a > b.len || a < -b.len) continue; const l = Math.abs(ex * -b.uz + ez * b.ux); if (l > b.w / 2 + .1 || Math.abs(b.y - s.y) > 1.6) continue;
      if (b.kind === 'breaker') y += b.h * (.5 + .5 * Math.cos(Math.PI * a / b.len)); else { const e = Math.min(1, (b.w / 2 + .1 - l) / .7), q = Math.abs(a) / b.len; y = Math.max(y, b.y + b.h * Math.min(1, (1 - q) * 1.25) ** 1.15 * e); }
    }
    // a ramp holds a wheel that rolled up it or came down on it. Its rubble side only holds you on the way off.
    for (const b of this.near.ramps) { const r = rise(b, x, z); if (r > 0 && Math.abs(b.y - s.y) < 2 && s.y + r < h + (this.climb ? .8 : .55) && (this.climb || along(b, x, z)[0] <= 0)) { y = Math.max(y, s.y + r); out.ramp = b; } }
    out.y = y; out.kind = s.kind; out.road = road; out.soft = soft; out.edge = s.edge; return out;
  }
  /** Top of the ramp at x,z above the road, or 0. */
  rise(x, z) { for (const b of this.ramps) if (Math.abs(b.x - x) < 25 && Math.abs(b.z - z) < 25) { const r = rise(b, x, z); if (r) return r; } return 0; }
  /** The pothole a wheel at x,z is in, or null. */
  hole(x, z) { for (const b of this.near.bumps) if (b.kind === 'hole' && (x - b.x) ** 2 + (z - b.z) ** 2 < b.r * b.r * .6) return b; return null; }
  /** Is there a retaining wall, ramp side or parapet at this point for a body whose floor is at h? */
  walled(x, z, h, from) {
    for (const b of this.near.ramps) { const r = rise(b, x, z); if (r > 0 && h > b.y - 2 && h < b.y - Math.max(0, -along(b, x, z)[0]) * b.slope + r - (this.climb ? 1.35 : .6)) return true; }
    const s = this.city.surface(x, z, h + 1.9);
    if (s.y > h + .62) { if (s.kind === 'bridge' && from !== 'under' && s.y < h + 2.6) return true; if ((s.kind === 'ground' || s.kind === 'road') && from !== 'under') return false; const own = this.city.surface(x, z, h - .7); return own.y > h + .62 || own.y < h - (from ? 1.05 : 9); }
    return from === 'bridge' && s.y < h - 1.05;
  }
}

function piersOf(chunk, city) {
  const out = [];
  try {
    for (const m of chunk.group.children) { // tall upright faces that start at ground level
      if (m.material !== city.materials.concrete) continue; const p = m.geometry.attributes.position, hit = [];
      for (let k = 0; k + 3 < p.count; k += 4) { const x = p.getX(k), z = p.getZ(k), y0 = p.getY(k), y1 = p.getY(k + 1); if (Math.abs(p.getX(k + 1) - x) + Math.abs(p.getZ(k + 1) - z) > .02 || y1 - y0 < 2.2) continue; const X = x + chunk.x, Z = z + chunk.z; if (y1 < city.ground(X, Z) + 1.8) continue; hit.push([X, Z, y0, y1]); }
      for (const [x, z, y0, y1] of hit) { const o = out.find(o => Math.hypot(o.x0 - x, o.z0 - z) < 5); if (o) { o.sx += x; o.sz += z; o.n++; } else out.push({ x0: x, z0: z, sx: x, sz: z, n: 1, y0, y1 }); }
    }
  } catch { /* the engine changed its mesh layout: piers just stop being solid */ }
  return out.map(o => ({ x: o.sx / o.n, z: o.sz / o.n, r: 1.1, y0: o.y0, y1: o.y1 }));
}

/** Follows the road graph. Used by the robot driver and by "drive for me". */
export class Route {
  constructor(world, r, i, dir, pick) { this.w = world; this.pick = pick; this.pts = []; this.segs = []; this.head = { r, i, dir }; this.k = 0; this.t = 0; this._push(); this.extend(); }
  _push() { const { r, i, dir } = this.head; this.pts.push({ x: r.pts[i * 2], z: r.pts[i * 2 + 1], r, i, dir }); }
  extend() {
    while (this.pts.length - this.k < 40 && !this.done) {
      const h = this.head, ex = this.w.exits(h.r, h.i, h.dir); const opts = ex.filter(e => { const q = e.i + e.dir, a = this.pts.at(-2); return !a || Math.hypot(e.r.pts[q * 2] - a.x, e.r.pts[q * 2 + 1] - a.z) > .5; });
      const e = this.pick(opts, h, this) || null; if (!e) { this.done = true; return; } this.pts.at(-1).out = e; this.head = { r: e.r, i: e.i + e.dir, dir: e.dir }; this._push();
    }
  }
}
