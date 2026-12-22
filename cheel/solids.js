// What a bird can hit: ground, roofs, walls, flyover decks, tunnel roofs, the metro viaduct and its pillars.
// Rule that keeps the bird out of trouble: a step is only taken into free space, so the last place is always a safe one.
const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
const C = 40, key = (x, z) => (Math.floor(z / C) + 512) * 1024 + Math.floor(x / C) + 512;
export const RV = .5, RH = 1.05; // body radius up and down, wing room at the sides

export class Solids {
  constructor(city) {
    this.city = city; this.rail = new Map(); this.posts = new Map(); this.perches = [];
    const put = (m, x0, z0, x1, z1, r, o) => { for (let j = Math.floor((Math.min(z0, z1) - r) / C); j <= Math.floor((Math.max(z0, z1) + r) / C); j++) for (let i = Math.floor((Math.min(x0, x1) - r) / C); i <= Math.floor((Math.max(x0, x1) + r) / C); i++) { const k = (j + 512) * 1024 + i + 512; let l = m.get(k); if (!l) m.set(k, l = []); l.push(o); } };
    for (const line of city.metroLines) {
      const p = line.pts; let gap = 20;
      for (let i = 1; i < p.length; i++) {
        const a = p[i - 1], b = p[i], L = Math.hypot(b.x - a.x, b.z - a.z); put(this.rail, a.x, a.z, b.x, b.z, 4, { ax: a.x, ay: a.y, az: a.z, dx: b.x - a.x, dy: b.y - a.y, dz: b.z - a.z, L2: L * L || 1 });
        if ((gap += L) > 28) { gap = 0; const g = city.ground(b.x, b.z); if (city.surface(b.x, b.z, g + 2).kind !== 'under') put(this.posts, b.x, b.z, b.x, b.z, 3, { x: b.x, z: b.z, r: .95, top: b.y - 1.1 }); }
      }
    }
    this._piers(put);
  }
  _piers(put) { // the same walk city.js makes when it stands pillars under flyovers
    const c = this.city, CH = c.meta.chunk, runs = new Map(), id = (x, z) => ((z + c.half) / CH | 0) * 64 + ((x + c.half) / CH | 0);
    for (const r of c.roads) for (let i = 0; i < r.n - 1; i++) { const k = id(r.pts[i * 2], r.pts[i * 2 + 1]); let l = runs.get(k); if (!l) runs.set(k, l = []); const q = l[l.length - 1]; if (q && q.r === r && q.b === i) q.b = i + 1; else l.push({ r, a: i, b: i + 1 }); }
    for (const l of runs.values()) for (const { r, a, b } of l) {
      const p = r.pts; let gap = 0;
      for (let i = a + 1; i <= b; i++) {
        const o = r.off[i], q = r.off[i - 1], lo = Math.max(Math.abs(o), Math.abs(q)); if (!(Math.min(o, q) > .8 || (r.bridge && lo > .3))) continue;
        const x = p[i * 2], z = p[i * 2 + 1], L = Math.hypot(x - p[i * 2 - 2], z - p[i * 2 - 1]) || 1; gap += L; if (!(o > 3.2 && gap > 28)) continue; gap = 0;
        if (c.surface(x, z, c.ground(x, z) + 1).kind !== 'ground' && r.width <= 8) continue;
        const ux = (x - p[i * 2 - 2]) / L, uz = (z - p[i * 2 - 1]) / L, W = Math.min(r.width / 2 * .35, 2.2);
        put(this.posts, x, z, x, z, 4, { x, z, box: 1, ux, uz, w: W, l: .8, top: c.ground(x, z) + o });
      }
    }
  }
  /** The column of earth and road at a point. One answer for every height, so a wall never comes and goes with the bird's own height.
   *  g = top of the soil, low = the sunken road when the soil is dug away (else null), slab = the lid over a tunnel, decks = roads in the air. */
  column(x, z) {
    const c = this.city, o = this._col ||= { decks: [] }, cut = c.isCut(x, z); o.g = c.ground(x, z); o.top = o.g; o.low = null; o.slab = false; o.decks.length = 0; o.road = false;
    c._eachSeg(x, z, 0, (r, i, t, d) => {
      if (d > r.width / 2 + (cut ? 1 : 0)) return; const f = r.off[i] + (r.off[i + 1] - r.off[i]) * t; if (f < -.3 && !cut && !r.tunnel) return; const y = c.roadY(r, i, t, x, z);
      if (r.tunnel) o.slab = true; if (f < -.3) o.low = o.low === null ? y : Math.max(o.low, y); else if (f > .3) o.decks.push(y); else { o.top = Math.max(o.top, y); o.road = true; }
    });
    return o;
  }
  /** Highest thing to stand on at or just under this height. Returns {y, kind, id}. */
  floor(x, z, feet) {
    const o = this.column(x, z); let y = o.top, kind = o.road ? 'road' : 'ground', id = -1;
    if (o.low !== null) { if (o.slab && feet > o.g - .3) { y = o.g + .1; kind = 'road'; } else { y = o.low; kind = 'under'; } }
    for (const d of o.decks) if (d > y && d < feet + .5) { y = d; kind = 'bridge'; }
    const b = this.city.buildingAt(x, z, feet + .5); if (b >= 0) { const t = this.city.top(b); if (feet > t - .5 && t > y) { y = t; kind = 'roof'; id = b; } }
    for (const q of this.rail.get(key(x, z)) || []) { const t = clamp(((x - q.ax) * q.dx + (z - q.az) * q.dz) / q.L2, 0, 1), d = Math.hypot(x - q.ax - q.dx * t, z - q.az - q.dz * t), top = q.ay + q.dy * t + .75; if (d < 2.4 && feet > top - .5 && top > y) { y = top; kind = 'rail'; } }
    for (const q of this.perches) if (feet > q.y - .5 && q.y > y && Math.hypot(x - q.x, z - q.z) < q.r) { y = q.y; kind = q.kind; }
    return { y, kind, id };
  }
  /** Flat slabs near a point, each with a top, an underside and a way out sideways. */
  _slabs(x, z, fn) {
    const city = this.city;
    city._eachSeg(x, z, 1.2, (r, i, t, d, dx, dz, L) => {
      if (d > r.width / 2 + .6) return; const o = r.off[i] + (r.off[i + 1] - r.off[i]) * t, bridge = o > .8 || (r.bridge && o > .3); if (!bridge && !r.tunnel) return;
      let nx = -dz / L, nz = dx / L; if ((x - r.pts[i * 2]) * nx + (z - r.pts[i * 2 + 1]) * nz < 0) { nx = -nx; nz = -nz; }
      if (bridge) { const y = city.roadY(r, i, t, x, z), lo = y - .9; fn(lo - city.ground(x, z) < 1.7 ? lo - 3 : lo, y, r.width / 2 - d, nx, nz); } // a gap too low for a bird is filled in
      if (r.tunnel) { const g = city.ground(x, z); fn(g - .62, g + .1, r.width / 2 - d, nx, nz); }
    });
    for (const q of this.rail.get(key(x, z)) || []) {
      const t = clamp(((x - q.ax) * q.dx + (z - q.az) * q.dz) / q.L2, 0, 1), ex = x - q.ax - q.dx * t, ez = z - q.az - q.dz * t, d = Math.hypot(ex, ez); if (d > 3) continue;
      const y = q.ay + q.dy * t, l = Math.sqrt(q.L2); let nx = -q.dz / l, nz = q.dx / l; if (ex * nx + ez * nz < 0) { nx = -nx; nz = -nz; } fn(y - 1.25, y + .75, 2.4 - d, nx, nz);
    }
  }
  _post(q, x, z, r) { // null or {depth,nx,nz}
    if (!q.box) { const dx = x - q.x, dz = z - q.z, d = Math.hypot(dx, dz) || .01; return d < q.r + r ? { depth: q.r + r - d, nx: dx / d, nz: dz / d } : null; }
    const rx = x - q.x, rz = z - q.z, a = -rx * q.uz + rz * q.ux, b = rx * q.ux + rz * q.uz, pa = q.w + r - Math.abs(a), pb = q.l + r - Math.abs(b); if (pa <= 0 || pb <= 0) return null;
    return pa < pb ? { depth: pa, nx: -q.uz * Math.sign(a), nz: q.ux * Math.sign(a) } : { depth: pb, nx: q.ux * Math.sign(b), nz: q.uz * Math.sign(b) };
  }
  /** Is a small body at this point inside something? Used to refuse a step, and by the tests. */
  blocked(x, y, z, r = .35) {
    const c = this.city, b = c.buildingAt(x, z, y + r); if (b >= 0 && y - r < c.top(b) - .02 && y > c.b.base[b] - 3) return 'building';
    let hit = null; this._slabs(x, z, (lo, hi, side) => { if (side > -.05 && y + r > lo + .02 && y - r < hi - .02) hit = 'deck'; }); if (hit) return hit;
    for (const q of this.posts.get(key(x, z)) || []) if (y - r < q.top && this._post(q, x, z, .1)) return 'post';
    const s = this.column(x, z); if (y - r < (s.low !== null ? s.low : s.g) - .06) return 'ground';
    return null;
  }
  /** No room to turn here: something solid within a few wingspans on three or more sides. */
  tight(x, y, z) { let n = 0; for (let i = 0; i < 8; i++) { const a = i * Math.PI / 4, s = Math.sin(a), c = Math.cos(a); if (this.blocked(x + s * 2.5, y - .3, z + c * 2.5, .5) || this.blocked(x + s * 5.5, y - .3, z + c * 5.5, .5)) n++; } return n > 2; }
  /** The nearest open spot around a point, for the rare case where a body is wedged. */
  free(p, least = 0) {
    let spare = null; for (let r = 0; r < 40; r += r < 8 ? 1 : 3) for (const h of r > 8 ? [0, 4, 9] : [0, 1.5, 4, 9, 16, 26, 40, 65, 100]) for (let i = 0; i < (r ? 12 : 1); i++) {
      const a = i * Math.PI / 6, x = p.x + Math.sin(a) * r, z = p.z + Math.cos(a) * r, y = p.y + h; if (r + h < least || this.blocked(x, y, z, .6)) continue; spare ||= { x, y, z }; if (!this.tight(x, y, z)) return { x, y, z };
    } return spare || { x: p.x, y: p.y + 30, z: p.z };
  }
  /** Move a body from p to (x,y,z). Mutates p; hits get {nx,ny,nz} normals. Returns the floor it touched, or null. */
  move(p, x, y, z, hits) {
    const c = this.city; let floor = null;
    let w = c.collide(x, z, RH, y - RV + .45); const far = w => w && Math.hypot(w.x - x, w.z - z) > 1.7; // where footprints overlap, the engine can answer with the far side of the block
    if (far(w)) { w = c.collide(x, z, .45, y - RV + .45); if (far(w)) w = null; }
    if (w) { x = w.x; z = w.z; hits.push({ x: w.nx, y: 0, z: w.nz, kind: 'wall' }); }
    for (const q of this.posts.get(key(x, z)) || []) if (y - RV < q.top) { const k = this._post(q, x, z, .7); if (k) { x += k.nx * k.depth; z += k.nz * k.depth; hits.push({ x: k.nx, y: 0, z: k.nz, kind: 'wall' }); } }
    this._slabs(x, z, (lo, hi, side, nx, nz) => {
      const inn = side + .6; if (inn <= 0) return; const up = hi + RV - y, dn = y - (lo - RV); if (up <= 0 || dn <= 0) return;
      if (up <= dn && up < inn + .25) { y = hi + RV; floor = 'deck'; } else if (dn < inn + .25) { y = lo - RV; hits.push({ x: 0, y: -1, z: 0, kind: 'roof' }); }
      else { x += nx * inn; z += nz * inn; hits.push({ x: nx, y: 0, z: nz, kind: 'wall' }); }
    });
    const f = this.floor(x, z, y - RV);
    if (y < f.y + RV) { if (f.y + RV - y < 1.1) { y = f.y + RV; floor = f.kind; } else { const up = !this.blocked(p.x, y, p.z) && !this.blocked(p.x, (y + p.y) / 2, p.z, .1); if (up) p.y = y; hits.push({ x: 0, y: 0, z: 0, kind: 'stop', up }); return null; } }
    if (this.blocked(x, y, z) || this.blocked((x + p.x) / 2, (y + p.y) / 2, (z + p.z) / 2, .1)) {
      if (y > p.y && !this.blocked(x, p.y, z) && !this.blocked((x + p.x) / 2, p.y, (z + p.z) / 2, .1)) { p.x = x; p.z = z; hits.push({ x: 0, y: -1, z: 0, kind: 'roof' }); return floor; } // a ceiling: slide along under it
      const up = !this.blocked(p.x, y, p.z) && !this.blocked(p.x, (y + p.y) / 2, p.z, .1); if (up) p.y = y; hits.push({ x: 0, y: 0, z: 0, kind: 'stop', up }); return null; }
    p.x = x; p.y = y; p.z = z; return floor;
  }
}
