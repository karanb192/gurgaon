// Your drive home, on the real road network, with whatever the storm left standing on it.
import { N, cellOf } from './sim.js';
const KMH = [58, 50, 42, 36, 30, 24, 20, 17, 14, 34, 30, 26, 24];

export class Commute {
  constructor(city, sim) { this.city = city; this.sim = sim; }
  _build() {
    if (this.start) return; const id = new Map(), X = [], Z = [], A = [], B = [], T = [], O = [], key = (x, z) => Math.round(x * 2) * 1e5 + Math.round(z * 2), node = (x, z) => { const k = key(x, z); let i = id.get(k); if (i === undefined) { id.set(k, i = X.length); X.push(x); Z.push(z); } return i; };
    for (const r of this.city.roads) { const v = (KMH[r.rank] || 15) / 3.6; let p = node(r.pts[0], r.pts[1]); for (let i = 1; i < r.n; i++) { const x = r.pts[i * 2], z = r.pts[i * 2 + 1], q = node(x, z), t = Math.hypot(x - X[p], z - Z[p]) / v, o = Math.min(r.off[i], r.off[i - 1]); A.push(p); B.push(q); T.push(t); O.push(o); if (!r.oneway) { A.push(q); B.push(p); T.push(t); O.push(o); } p = q; } }
    // the map pack drops junction points in the middle of long roads, so tie every loose end to the road it touches
    const link = (a, b) => { const t = Math.hypot(X[a] - X[b], Z[a] - Z[b]) / 5; A.push(a, b); B.push(b, a); T.push(t, t); O.push(0, 0); };
    for (const r of this.city.roads) for (const e of [0, r.n - 1]) { const x = r.pts[e * 2], z = r.pts[e * 2 + 1], o = r.off[e], h = this.city.nearestRoad(x, z, 7, q => q !== r); if (!h || Math.abs(h.road.off[h.i] - o) > 1.5) continue; const p = h.road.pts, a = node(x, z), b = node(p[h.i * 2], p[h.i * 2 + 1]), c = node(p[h.i * 2 + 2], p[h.i * 2 + 3]); if (a !== b) link(a, b); if (a !== c && !h.road.oneway) link(a, c); else if (a !== c) { A.push(a); B.push(c); T.push(1); O.push(0); } }
    const n = X.length, st = this.start = new Uint32Array(n + 1), E = A.length, to = this.to = new Uint32Array(E), c = this.cost = new Float32Array(E), of = this.off = new Float32Array(E); for (const a of A) st[a + 1]++; for (let i = 0; i < n; i++) st[i + 1] += st[i]; const at = st.slice(); for (let e = 0; e < E; e++) { const k = at[A[e]]++; to[k] = B[e]; c[k] = T[e]; of[k] = O[e]; } this.X = X; this.Z = Z; this.n = n;
    // only junctions you can both reach and leave: map edges cut some roads into dead ends
    const hub = id.get(key(...this._hub())), back = new Uint32Array(n + 1), bt = new Uint32Array(E); for (let e = 0; e < E; e++) back[to[e] + 1]++; for (let i = 0; i < n; i++) back[i + 1] += back[i]; const bat = back.slice(); for (let i = 0; i < n; i++) for (let e = st[i]; e < st[i + 1]; e++) bt[bat[to[e]]++] = i;
    const reach = (S, L) => { const seen = new Uint8Array(n), q = [hub]; seen[hub] = 1; while (q.length) { const i = q.pop(); for (let e = S[i]; e < S[i + 1]; e++) if (!seen[L[e]]) { seen[L[e]] = 1; q.push(L[e]); } } return seen; }, f = reach(st, to), b = reach(back, bt); this.ok = f.map((v, i) => v & b[i]);
  }
  _hub() { const r = this.city.nearestRoad(0, 0, 900, q => q.rank <= 3 && !q.oneway) || this.city.nearestRoad(0, 0, 2000, q => q.rank <= 4); return [r.road.pts[r.i * 2], r.road.pts[r.i * 2 + 1]]; }
  _near(p) { let b = -1, d = 1e9; for (let i = 0; i < this.n; i++) { if (!this.ok[i]) continue; const q = Math.hypot(this.X[i] - p[0], this.Z[i] - p[1]); if (q < d) { d = q; b = i; } } return b; }
  /** Minutes from a to b. depth(x,z) in metres, or null for a dry evening. Infinity when there is no way through. */
  time(a, b, depth) {
    this._build(); const s = this._near(a), g = this._near(b), D = new Float64Array(this.n).fill(Infinity), H = [s], K = [0], tr = this.sim.trench; D[s] = 0;
    const push = (i, d) => { let k = H.length; H.push(i); K.push(d); while (k) { const p = k - 1 >> 1; if (K[p] <= d) break; H[k] = H[p]; K[k] = K[p]; k = p; } H[k] = i; K[k] = d; }, pop = () => { const i = H[0], d = K[0], li = H.pop(), ld = K.pop(), n = H.length; if (n) { let k = 0; for (;;) { let c = k * 2 + 1; if (c >= n) break; if (c + 1 < n && K[c + 1] < K[c]) c++; if (K[c] >= ld) break; H[k] = H[c]; K[k] = K[c]; k = c; } H[k] = li; K[k] = ld; } return [i, d]; };
    while (H.length) { const [i, d] = pop(); if (i === g) return d / 60 * 1.25; if (d > D[i]) continue; for (let e = this.start[i]; e < this.start[i + 1]; e++) { const j = this.to[e]; let c = this.cost[e]; if (depth && this.off[e] < .5) { const x = this.X[j], z = this.Z[j]; if (!(this.off[e] > -.4 && tr[cellOf(z) * N + cellOf(x)])) { const w = depth(x, z); if (w > .5) continue; c *= w > .3 ? 9 : w > .15 ? 4 : w > .06 ? 2 : 1.15; } } if (d + c < D[j]) { D[j] = d + c; push(j, d + c); } } }
    return Infinity;
  }
  places() {
    if (this._pl) return this._pl; const m = new Map(), half = 5900; for (const [n, x, z, , t] of this.city.labels) if ((t === 'suburb' && /^Sector \d+[A-Z]?$/.test(n) || ['DLF Cyber City', 'Sadar Bazar', 'Sirhaul', 'Ghatta', 'Udyog Vihar Phase V', 'Udyog Vihar Phase I', 'Palam Vihar', 'Sushant Lok', 'Sushant Lok I', 'Nathupur', 'Wazirabad', 'Jharsa', 'Kanhai', 'Om Nagar'].includes(n)) && Math.max(Math.abs(x), Math.abs(z)) < half && !m.has(n)) m.set(n, [x, z]);
    for (const [n, x, z] of this.city.stations) if (['Cyber City', 'M G Road', 'Sikanderpur', 'IFFCO Chowk', 'Millennium City Centre Gurugram', 'Guru Dronacharya', 'DLF Phase 1', 'DLF Phase 2'].includes(n)) m.set({ 'M G Road': 'MG Road', 'Millennium City Centre Gurugram': 'Millennium City Centre' }[n] || n, [x, z]);
    return this._pl = [...m].sort((a, b) => a[0].localeCompare(b[0], 'en', { numeric: true }));
  }
}
