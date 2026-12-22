// The air over the city: wind, thermals off hot ground, lift where wind meets the ridge and the towers.
import { LAND, BUILDING, hash } from '../lib/city.js';

const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
const sm = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const HEAT = { [LAND.BARE]: .62, [LAND.HOUSING]: .5, [LAND.COMMERCIAL]: 1, [LAND.PARK]: 0, [LAND.WOOD]: -.1, [LAND.GOLF]: -.1, [LAND.WATER]: -.5, [LAND.PITCH]: .2, [LAND.INDUSTRIAL]: .95, [LAND.CONSTRUCTION]: .9, [LAND.MILITARY]: .3 };
const CELL = 100, SG = 25;

export class Air {
  constructor(city) {
    this.city = city; this.half = city.half; this.wind = { x: 2.1, z: .75 }; this.power = 1; this.t = 0;
    this._heat(); this._place(); this._shape();
  }
  /** Thermals follow the sun: best after noon, gentle in the evening, kept alive at night by the heat in the concrete. */
  setHour(h) { this.power = .62 + .42 * sm(7, 11.5, h) * (1 - sm(15.5, 19.8, h)); }
  _heat() {
    const N = this.N = Math.ceil(2 * this.half / CELL), H = new Float32Array(N * N), c = this.city, B = c.b;
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
      let s = 0; for (let k = 0; k < 9; k++) s += HEAT[c.landAt((i + (k % 3 + .5) / 3) * CELL - this.half, (j + ((k / 3 | 0) + .5) / 3) * CELL - this.half)] ?? .5; H[j * N + i] = s / 9;
    }
    const at = (x, z) => clamp((z + this.half) / CELL | 0, 0, N - 1) * N + clamp((x + this.half) / CELL | 0, 0, N - 1);
    for (let i = 0; i < B.n; i++) { // big roofs and glass drink the most sun
      const t = B.type[i]; if (t !== BUILDING.OFFICE && t !== BUILDING.MALL && t !== BUILDING.SHED) continue;
      let a = 0; const s = B.start[i], e = B.start[i + 1]; for (let k = s, q = e - 1; k < e; q = k++) a += B.xz[q * 2] * B.xz[k * 2 + 1] - B.xz[k * 2] * B.xz[q * 2 + 1];
      H[at(B.xz[s * 2], B.xz[s * 2 + 1])] += Math.min(.6, Math.abs(a) / 2 / 5000 * .7);
    }
    for (const r of c.roads) if (r.rank < 3) for (let i = 0; i < r.n; i += 3) H[at(r.pts[i * 2], r.pts[i * 2 + 1])] += .07 * (3 - r.rank);
    const O = this.heat = new Float32Array(N * N);
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) { let s = 0, w = 0; for (let b = -1; b <= 1; b++) for (let a = -1; a <= 1; a++) { const x = i + a, z = j + b; if (x < 0 || z < 0 || x >= N || z >= N) continue; const k = a || b ? .5 : 1.4; s += H[z * N + x] * k; w += k; } O[j * N + i] = s / w; }
  }
  /** 0 = cool park or water, 1 and over = glass, tin and tarmac. */
  heatAt(x, z) {
    const N = this.N, fx = clamp((x + this.half) / CELL - .5, 0, N - 1.001), fz = clamp((z + this.half) / CELL - .5, 0, N - 1.001), i = fx | 0, j = fz | 0, u = fx - i, v = fz - j, H = this.heat, k = j * N + i;
    return (H[k] * (1 - u) + H[k + 1] * u) * (1 - v) + (H[k + N] * (1 - u) + H[k + N + 1] * u) * v;
  }
  _place() {
    const N = this.N, list = []; this.thermals = [];
    for (let k = 0; k < N * N; k++) { const x = (k % N + .5) * CELL - this.half, z = ((k / N | 0) + .5) * CELL - this.half; if (this.heat[k] > .42 && Math.abs(x) < 5250 && Math.abs(z) < 5250) list.push([this.heat[k] + hash(k) * .22, x, z, k]); }
    list.sort((a, b) => b[0] - a[0]);
    for (const [q, x, z, k] of list) {
      const gap = 980 - 380 * clamp(q, 0, 1.2);
      if (this.thermals.some(t => Math.hypot(t.x - x, t.z - z) < gap)) continue;
      this.add(x + (hash(k + 3) - .5) * 70, z + (hash(k + 5) - .5) * 70, 2.7 + 1.9 * clamp((q - .4) / .9, 0, 1), k);
    }
    const G = this.tg = new Map(); this.TG = 400; for (const t of this.thermals) this._index(t); return G;
  }
  add(x, z, W, k = 1) {
    const t = { x, z, y: this.city.ground(x, z), W, R: 44 + hash(k + 7) * 22, period: 330 + hash(k + 11) * 240, phase: hash(k + 13), top: 600 + hash(k + 17) * 230, spin: hash(k + 19) > .5 ? 1 : -1, seed: hash(k + 23), steady: false };
    this.thermals.push(t); if (this.tg) this._index(t); return t;
  }
  /** The one thermal that never sleeps, over the start and the nest. */
  home() { const h = this.thermals.find(t => t.steady && !t.small); if (h) return h; const x = 1905, z = -3560; this.thermals = this.thermals.filter(t => Math.hypot(t.x - x, t.z - z) > 620); this.tg.clear(); for (const t of this.thermals) this._index(t); const t = this.add(x, z, 4.4, 5); t.steady = true; return t; }
  /** Warm air over a rooftop kitchen: small and low, just enough to climb back out of the streets. */
  plume(x, z, y) { const t = this.add(x, z, 3.3, 3); Object.assign(t, { y, R: 42, top: 260, steady: true, small: true, on: .3 }); return t; }
  _index(t) { const C = this.TG, f = v => Math.floor((v + this.half) / C); for (let j = f(t.z - 200); j <= f(t.z + 480); j++) for (let i = f(t.x - 200); i <= f(t.x + 480); i++) { const id = j * 256 + i; let l = this.tg.get(id); if (!l) this.tg.set(id, l = []); l.push(t); } }
  near(x, z) { return this.tg.get(Math.floor((z + this.half) / this.TG) * 256 + Math.floor((x + this.half) / this.TG)) || []; }
  /** How awake a thermal is now, 0..1. Each one breathes: it builds, holds for minutes, then lets go. */
  life(t, now = this.t) { if (t.small) return t.on; if (t.steady) return 1; const p = (((now / t.period + t.phase) % 1) + 1) % 1; return sm(0, .12, p) * (1 - sm(.8, .93, p)); }
  /** A thermal does not give up on a bird that is on its way to it or inside it: its clock waits. */
  hold(x, y, z, dt) { for (const t of this.near(x, z)) { if (t.steady || y - t.y > t.top * .9) continue; const p = (((this.t / t.period + t.phase) % 1) + 1) % 1; if (p < .55 || p > .82) continue; const A = this.axis(t, Math.max(0, y - t.y), this._b ||= {}); if (Math.hypot(A.x - x, A.z - z) < 320) t.phase -= dt / t.period; } }
  /** Centre of a thermal at height h above its base: it leans with the wind. */
  axis(t, h, out = {}) { const l = Math.min(h, 900) * .3 / 2.23; out.x = t.x + this.wind.x * l; out.z = t.z + this.wind.z * l; return out; }
  _shape() { // terrain plus smeared building heights: the surface the wind has to climb over
    const N = this.S = Math.ceil(2 * this.half / SG) + 1, A = new Float32Array(N * N), c = this.city, B = c.b;
    for (let i = 0; i < B.n; i++) {
      if (B.h[i] < 14 || c.skip.has(i)) continue; let x = 0, z = 0; const s = B.start[i], n = B.start[i + 1] - s; for (let k = s; k < s + n; k++) { x += B.xz[k * 2]; z += B.xz[k * 2 + 1]; }
      const a = Math.round((x / n + this.half) / SG), b = Math.round((z / n + this.half) / SG); if (a > 0 && b > 0 && a < N && b < N) A[b * N + a] = Math.max(A[b * N + a], B.h[i]);
    }
    const blur = (S, D) => { for (let j = 1; j < N - 1; j++) for (let i = 1; i < N - 1; i++) { const k = j * N + i; D[k] = (S[k] * 4 + (S[k - 1] + S[k + 1] + S[k - N] + S[k + N]) * 2 + S[k - 1 - N] + S[k + 1 - N] + S[k - 1 + N] + S[k + 1 + N]) / 16; } };
    const T = new Float32Array(N * N); blur(A, T); const gnd = new Float32Array(N * N), g2 = new Float32Array(N * N), hill = this.hill = new Float32Array(N * N), wall = this.wall = new Float32Array(N * N); this.rise = T;
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) gnd[j * N + i] = c.ground(i * SG - this.half, j * SG - this.half);
    for (let q = 0; q < 3; q++) { blur(gnd, g2); blur(g2, gnd); }
    const U = Math.hypot(this.wind.x, this.wind.z), ux = this.wind.x / U, uz = this.wind.z / U;
    for (let j = 3; j < N - 3; j++) for (let i = 3; i < N - 3; i++) {
      const k = j * N + i, s = F => ((F[k + 2] - F[k - 2]) * ux + (F[k + 2 * N] - F[k - 2 * N]) * uz) / (4 * SG);
      hill[k] = clamp(s(gnd) * 30, -.9, 2.9); wall[k] = clamp(s(T) * 9, -.9, 2.6); // vertical metres per second; stronger than nature, or nobody would find it
    }
  }
  _bi(F, x, z) { const N = this.S, fx = clamp((x + this.half) / SG, 0, N - 1.001), fz = clamp((z + this.half) / SG, 0, N - 1.001), i = fx | 0, j = fz | 0, u = fx - i, v = fz - j, k = j * N + i; return (F[k] * (1 - u) + F[k + 1] * u) * (1 - v) + (F[k + N] * (1 - u) + F[k + N + 1] * u) * v; }

  /** Air velocity at a point. out: {x,y,z} plus therm, ridge (parts of y) and t (the thermal you are in, or null). */
  at(x, y, z, out = {}) {
    const g = this.city.ground(x, z), h = Math.max(0, y - g), P = this.power, A = this._a ||= {};
    const u = .35 + .65 * sm(0, 90, h); let wx = this.wind.x * u, wz = this.wind.z * u, up = 0; out.t = null; let best = .12;
    for (const t of this.near(x, z)) {
      const H = y - t.y; if (H < 0 || H > t.top * 1.1) continue; const L = this.life(t); if (L < .02) continue;
      this.axis(t, H, A); const dx = x - A.x, dz = z - A.z, R = t.R * (.8 + .5 * sm(0, 350, H)), d2 = (dx * dx + dz * dz) / (R * R); if (d2 > 9) continue;
      const e = Math.exp(-d2), f = H / (H + 16) * (1 - sm(t.top * .72, t.top, H)) * L * P;
      up += t.W * f * (e * 1.12 - .16 * Math.exp(-(Math.sqrt(d2) - 1.75) * (Math.sqrt(d2) - 1.75) * 3)); // a soft core inside a ring of sink
      const k = 1 - .8 * e * f; wx *= k; wz *= k;
      const pull = 1.1 * e * L * (1 - sm(40, 260, H)) / R; wx -= dx * pull; wz -= dz * pull; // air is drawn in at the foot
      if (e * f > best) { best = e * f; out.t = t; }
    }
    out.therm = up;
    const rise = this._bi(this.rise, x, z), hill = this._bi(this.hill, x, z), wall = this._bi(this.wall, x, z);
    const r = hill * Math.exp(-Math.max(0, h - 40) / 150) * sm(0, 14, h) + wall * Math.exp(-Math.max(0, h - rise * 1.1) / 32) * sm(0, 22, h);
    out.ridge = r; const cool = clamp(.45 - this.heatAt(x, z), 0, .5);
    const quiet = Math.exp(-h / 600); out.x = wx; out.z = wz; out.y = up + r - (.16 + cool * .7) * sm(2, 40, h) * quiet; out.h = h; return out;
  }
}
