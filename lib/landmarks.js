// Places a local would recognise, built on the real footprints. addLandmarks(city) before city.build(); nothing else to call.
// Shapes are modelled from public descriptions and are not surveyed. No tenant names, no real advertisers.
import * as THREE from '../vendor/three.js';
import { Kit, FX, STYLE, hash } from './city.js';

const clamp = (v, a, b) => v < a ? a : v > b ? b : v, TAU = Math.PI * 2;
const mid = R => { let a = 0, x = 0, z = 0; for (let i = 0, n = R.length; i < n; i++) { const p = R[i], q = R[(i + 1) % n], c = p[0] * q[1] - q[0] * p[1]; a += c; x += (p[0] + q[0]) * c; z += (p[1] + q[1]) * c; } return [x / 3 / a, z / 3 / a]; };
const grow = (R, k) => { const c = mid(R); return R.map(p => [c[0] + (p[0] - c[0]) * k, c[1] + (p[1] - c[1]) * k]); };
/** Longest direction of a footprint and its extent along (l0..l1) and across (w0..w1) that direction, about its middle. */
const axis = R => {
  let L = 0, ux = 1, uz = 0; R.forEach((p, i) => { const q = R[(i + 1) % R.length], d = Math.hypot(q[0] - p[0], q[1] - p[1]); if (d > L) { L = d; ux = (q[0] - p[0]) / d; uz = (q[1] - p[1]) / d; } });
  const [x, z] = mid(R), A = R.map(p => (p[0] - x) * ux + (p[1] - z) * uz), B = R.map(p => -(p[0] - x) * uz + (p[1] - z) * ux); let o = { x, z, ux, uz, l0: Math.min(...A), l1: Math.max(...A), w0: Math.min(...B), w1: Math.max(...B) };
  if (o.w1 - o.w0 > o.l1 - o.l0) o = { x, z, ux: -uz, uz: ux, l0: o.w0, l1: o.w1, w0: -o.l1, w1: -o.l0 }; return o;
};
const pt = (a, l, w) => [a.x + a.ux * l - a.uz * w, a.z + a.uz * l + a.ux * w];
/** Part of a ring between two cuts across its axis. */
const slice = (R, a, l0, l1) => { const cut = (P, s, lim) => { const o = []; P.forEach((p, i) => { const q = P[(i + 1) % P.length], f = v => s * ((v[0] - a.x) * a.ux + (v[1] - a.z) * a.uz - lim), A = f(p), B = f(q); if (A >= 0) o.push(p); if (A * B < 0) { const t = A / (A - B); o.push([p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t]); } }); return o; }; return cut(cut(R, 1, l0), -1, l1); };
const box = (x, z, ux, uz, w, d) => [[1, 1], [1, -1], [-1, -1], [-1, 1]].map(([p, q]) => [x + ux * p * w / 2 - uz * q * d / 2, z + uz * p * w / 2 + ux * q * d / 2]);
const oval = (a, L, W, n = 32, k = 2) => Array.from({ length: n }, (_, i) => { const t = i / n * TAU, c = Math.cos(t), s = Math.sin(t); return pt(a, L * Math.sign(c) * Math.abs(c) ** (2 / k), W * Math.sign(s) * Math.abs(s) ** (2 / k)); });

/** Geometry gathered per 800 m square, so a square out of sight costs nothing. */
class Yard {
  constructor() { this.m = new Map(); }
  at(x, z) { const k = Math.floor(x / 800) + ',' + Math.floor(z / 800); let v = this.m.get(k); if (!v) this.m.set(k, v = new Kit((Math.floor(x / 800) + .5) * 800, (Math.floor(z / 800) + .5) * 800)); return v; }
}
/** Turned shape (dome, drum, shikhara): profile [[radius, height], ...]. */
function lathe(K, x, y, z, prof, col, n = 16, fx = 0) {
  for (let j = 0; j < prof.length - 1; j++) { const [r0, y0] = prof[j], [r1, y1] = prof[j + 1]; for (let i = 0; i < n; i++) { const a = i / n * TAU, b = (i + 1) / n * TAU, ca = Math.cos(a), sa = Math.sin(a), cb = Math.cos(b), sb = Math.sin(b); K.quad(x + ca * r0, y + y0, z + sa * r0, x + cb * r0, y + y0, z + sb * r0, x + cb * r1, y + y1, z + sb * r1, x + ca * r1, y + y1, z + sa * r1, ca + cb, (r0 - r1) / (Math.abs(y1 - y0) + .01) * 2, sa + sb, col, fx, 0, 1); } }
}
const DOME = (r, h, k = 1.1) => [[r, 0], [r * k, h * .22], [r * .98, h * .48], [r * .66, h * .74], [r * .28, h * .9], [.12, h], [.1, h * 1.22]];

/** All lettering shares one texture and one mesh. */
class Signs {
  constructor(size) { this.S = size; const c = this.c = document.createElement('canvas'); c.width = c.height = size; const g = this.g = c.getContext('2d'); g.fillStyle = '#39443e'; g.fillRect(0, 0, size, size); this.k = size / 2048; this.x = this.y = this.h = 0; this.seen = new Map(); this.P = []; this.U = []; this.N = []; this.I = []; }
  /** Draw once per key, on a w x h cell. */
  cell(key, w, h, draw) {
    let r = this.seen.get(key); if (r) return r; const g = this.g, k = this.k; if (this.x + w > 2048) { this.x = 0; this.y += this.h; this.h = 0; } if (this.y + h > 2048) return null; // sheet full: that board stays away
    g.save(); g.scale(k, k); g.translate(this.x, this.y); g.beginPath(); g.rect(0, 0, w, h); g.clip(); draw(g, w, h); g.restore(); r = [(this.x + 1) / 2048, 1 - (this.y + h - 1) / 2048, (this.x + w - 1) / 2048, 1 - (this.y + 1) / 2048]; this.x += w; this.h = Math.max(this.h, h); this.seen.set(key, r); return r;
  }
  /** Board centred at x,y,z that faces (fx,fz), W by H metres. */
  put(x, y, z, fx, fz, W, H, uv) { if (!uv) return; const rx = fz * W / 2, rz = -fx * W / 2, v = this.P.length / 3; x += fx * .06; z += fz * .06; this.P.push(x - rx, y - H / 2, z - rz, x + rx, y - H / 2, z + rz, x + rx, y + H / 2, z + rz, x - rx, y + H / 2, z - rz); this.U.push(uv[0], uv[1], uv[2], uv[1], uv[2], uv[3], uv[0], uv[3]); for (let i = 0; i < 4; i++) this.N.push(fx, 0, fz); this.I.push(v, v + 1, v + 2, v, v + 2, v + 3); }
  mesh(city) {
    const t = new THREE.CanvasTexture(this.c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; const m = new THREE.MeshStandardMaterial({ map: t, emissiveMap: t, emissive: '#fff', roughness: .6 }); city._ticks.push(() => { m.emissiveIntensity = .06 + city.uniforms.uNight.value * .55; }); m.emissiveIntensity = .06;
    const g = new THREE.BufferGeometry(), F = (n, a, s) => g.setAttribute(n, new THREE.Float32BufferAttribute(a, s)); F('position', this.P, 3); F('uv', this.U, 2); F('normal', this.N, 3); g.setIndex(this.I); const q = new THREE.Mesh(g, m); q.frustumCulled = false; return q;
  }
}
const FONT = '"Arial Narrow","Roboto Condensed","Liberation Sans Narrow",Arial,"Noto Sans Devanagari",sans-serif';
const fit = (g, s, x, y, w, px, weight = 700) => { g.font = `${weight} ${px}px ${FONT}`; const m = g.measureText(s).width; if (m > w) g.font = `${weight} ${px * w / m}px ${FONT}`; g.fillText(s, x, y); };
const arrow = (g, x, y, r, dir) => { g.save(); g.translate(x, y); g.rotate({ up: 0, left: -Math.PI / 2, right: Math.PI / 2, upleft: -Math.PI / 4, upright: Math.PI / 4 }[dir]); g.beginPath(); g.moveTo(0, -r); g.lineTo(r * .72, -r * .1); g.lineTo(r * .26, -r * .1); g.lineTo(r * .26, r); g.lineTo(-r * .26, r); g.lineTo(-r * .26, -r * .1); g.lineTo(-r * .72, -r * .1); g.fill(); g.restore(); };
/** Green Indian highway board: rows of [text, small text] and one arrow. */
const guide = (S, rows, dir = 'up') => S.cell('g' + rows.join('|') + dir, 256, 128, (g, w, h) => { g.scale(256 / 340, 256 / 340); w = 340; h = 170;
  g.fillStyle = '#0c5a3a'; g.fillRect(0, 0, w, h); g.strokeStyle = '#e9ece6'; g.lineWidth = 4; g.strokeRect(7, 7, w - 14, h - 14); g.fillStyle = '#f1f3ee'; g.textBaseline = 'middle'; g.textAlign = 'left'; const n = rows.length;
  rows.forEach(([t, s], i) => { const y = h * (i + .5) / n; fit(g, t, 22, y - (s ? 11 : 0), w - 96, n > 1 ? 40 : 54); if (s) fit(g, s, 22, y + 23, w - 96, 24, 400); }); arrow(g, w - 42, h / 2, 34, dir);
});

export function addLandmarks(city) {
  const Y = new Yard(), S = new Signs(typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches ? 1024 : 2048), g0 = (x, z) => city.ground(x, z);
  const roadAt = (x, z, m = .6) => city._onRoad(x, z, -1, -1, m);
  /** The map building at or nearest to a point, also when a game has already taken it off the map. */
  const find = (x, z) => { const gone = new Set(city.skip); city.skip.clear(); const b = find0(x, z); for (const i of gone) city.skip.add(i); return b; };
  const find0 = (x, z) => { let b = city.buildingAt(x, z); if (b >= 0) return b; let d = 45; city.eachBuildingNear(x, z, 45, i => { const c = mid(city.ring(i)), q = Math.hypot(c[0] - x, c[1] - z); if (q < d) { d = q; b = i; } }); return b; };
  const take = (x, z) => { const i = find(x, z); if (i < 0) return null; const R = fitted(city.ring(i)); city.skip.add(i); return { R, a: axis(R), y: city.b.base[i], id: i }; };
  const solid = o => city.addSolid(o);
  const within = (R, x, z) => { let c = false; for (let a = 0, b = R.length - 1; a < R.length; b = a++) if ((R[a][1] > z) !== (R[b][1] > z) && x < (R[b][0] - R[a][0]) * (z - R[a][1]) / (R[b][1] - R[a][1]) + R[a][0]) c = !c; return c; };
  /** True when a lane at ground level runs into a footprint. */
  const blocks = (R, m = 1.6) => { const [x, z] = mid(R), rad = Math.max(...R.map(p => Math.hypot(p[0] - x, p[1] - z))) + 8, seen = new Set(); let hit = false; city._eachSeg(x, z, rad, (r, i) => { const k = r.id * 4096 + i; if (hit || seen.has(k) || r.rank > 13 || Math.abs(r.off[i]) > 1) return; seen.add(k); const p = r.pts, ax = p[i * 2], az = p[i * 2 + 1], dx = p[i * 2 + 2] - ax, dz = p[i * 2 + 3] - az, L = Math.hypot(dx, dz) || 1, n = Math.ceil(L / 2); for (let q = 0; q <= n && !hit; q++) for (const o of [-m, 0, m]) if (within(R, ax + dx * q / n - dz / L * o, az + dz * q / n + dx / L * o)) hit = true; }); return hit; };
  /** The footprint, drawn in until no lane runs into it. */
  const fitted = R => { for (let k = 1; k > .78; k -= .03) { const Q = grow(R, k); if (!blocks(Q)) return Q; } return R; };
  /** A solid with a sloping top: drawn in one piece, stood on and hit as slices no more than a metre or so off. */
  const raked = ({ ring, top, base, ...o }) => { solid({ ring, tops: ring.map(top), h: 1, base, ghost: true, ...o }); const a = axis(ring), n = 10; for (let k = 0; k < n; k++) { const P = slice(ring, a, a.l0 + (a.l1 - a.l0) * k / n, a.l0 + (a.l1 - a.l0) * (k + 1) / n); if (P.length > 2) solid({ ring: P, h: P.reduce((m, p) => m + top(p), 0) / P.length, base, draw: false }); } };
  const block = (x, z, r, base, h, bottom) => solid({ ring: oval({ x, z, ux: 1, uz: 0 }, r, r, 8), h, ...(bottom === undefined ? { base } : { bottom }), draw: false });
  // The map's machine-drawn footprints put small "houses" on lawns and forecourts. Near a landmark they become one-storey sheds, or go.
  const size = i => Math.abs(city.ring(i).reduce((a, p, k, R) => { const q = R[(k + 1) % R.length]; return a + p[0] * q[1] - q[0] * p[1]; }, 0)) / 2;
  const low = (x, z, r) => city.eachBuildingNear(x, z, r, i => { if (i < city._mapCount && city.b.type[i] === 0 && city.b.h[i] > 4 && !city._solid.has(i)) { const c = mid(city.ring(i)); if (Math.hypot(c[0] - x, c[1] - z) < r && size(i) < 330) city.b.h[i] = 3.8; } });
  const clear = (x, z, r) => city.eachBuildingNear(x, z, r, i => { if (i < city._mapCount && city.b.type[i] === 0 && !city._solid.has(i)) { const c = mid(city.ring(i)); if (Math.hypot(c[0] - x, c[1] - z) < r) city.skip.add(i); } });

  // ---- DLF Gateway Tower: a green glass ship at the mouth of Cyber City, granite below, stone ribs at bow and stern
  clear(2222, -4230, 45); low(2222, -4230, 90); clear(2070, -3930, 75);
  { const t = take(2222, -4230); if (t) {
    const a = { ...t.a, x: 2222.6, z: -4230.4 }; if (a.uz > 0) { a.ux *= -1; a.uz *= -1; } const K = Y.at(a.x, a.z), y = t.y; // l runs towards the bow, north
    const hull = k => { const o = []; for (const s of [1, -1]) for (let i = 0; i < 13; i++) { const u = (i / 13 * 2 - 1) * s; o.push(pt(a, u * 24 * k, s * 12.4 * k * (1 - Math.abs(u) ** 2.2))); } return o; };
    const at = p => (p[0] - a.x) * a.ux + (p[1] - a.z) * a.uz, H = hull(1), side = (s, h, dy) => H.filter(p => { const w = -(p[0] - a.x) * a.uz + (p[1] - a.z) * a.ux; return w * s >= -.01; });
    for (const [s, lift] of [[1, 0], [-1, -7]]) { const R = side(s); raked({ ring: R, top: p => 55 + lift + 9 * Math.sin(clamp((at(p) + 24) / 48, 0, 1) * 1.5), base: y, style: STYLE.GATEWAY, seed: .42 }); }
    solid({ ring: box(a.x, a.z, a.ux, a.uz, 46, 3), h: 58, base: y, style: STYLE.PLAIN, seed: .2 }); // the spine between the halves
    for (const [l, h] of [[23, 69], [-23, 57]]) solid({ ring: box(...pt(a, l, 0), a.ux, a.uz, 3.4, 5), h, base: y, style: STYLE.PLAIN, seed: .9, parapet: 0 });
    solid({ ring: fitted(hull(1.12)), h: 5.2, base: y, style: STYLE.PLAIN, seed: .9 }); K.box(...[pt(a, 0, -15)].flatMap(p => [p[0], y + 4.4, p[1]]), 14, .5, 7, a.ux, a.uz, '#b9b4a8', 0, 1, true);
    K.bar(...[pt(a, 23, 0)].flatMap(p => [p[0], y + 69, p[1], p[0], y + 80, p[1]]), .35, '#b9bbb8', FX.METAL);
  } }

  // ---- DLF Cyber City office blocks. Floors: Building 10 is G+5, G+14, G+20; Infinity 9 to 12; the others by eye.
  const strips = (x, z, H, { style = STYLE.CURTAIN, seed = .5, step = 0, link = 0 } = {}) => { // one footprint cut along its length into towers
    const t = take(x, z); if (!t) return null; const { a, R } = t, n = H.length, L = a.l1 - a.l0; let l = a.l0;
    H.forEach((h, i) => { const e = l + L / n, P = slice(R, a, l + (i && link ? link : 0), e); if (P.length > 2) { const sd = (seed + i * step) % 1; if (!blocks(P)) solid({ ring: P, h, base: t.y, style, seed: sd }); else { // a lane runs through: leave it a passage under the first floor
      solid({ ring: P, h: h - 6.5, bottom: t.y + 6.5, style, seed: sd }); for (let k = 0; k < 12; k++) { const Q = slice(P, axis(P), axis(P).l0 + (axis(P).l1 - axis(P).l0) * k / 12, axis(P).l0 + (axis(P).l1 - axis(P).l0) * (k + 1) / 12); if (Q.length > 2 && !blocks(Q, 2.2)) solid({ ring: Q, h: 6.6, base: t.y, style, seed: sd, parapet: 0 }); } } if (i && link) solid({ ring: slice(grow(R, .96), a, l - 1, l + link + 1), h: Math.min(h, H[i - 1]) * .82, base: t.y, style: STYLE.SLATE, seed }); } l = e; });
    return t;
  };
  const roofKit = (a, y, L, W, n, col = '#a9aba7') => { const K = Y.at(a.x, a.z); for (let i = 0; i < n; i++) { const p = pt(a, (hash(a.x + i) - .5) * L, (hash(a.z + i * 3) - .5) * W); K.box(p[0], y, p[1], 3 + hash(i + a.x) * 4, 1.8 + hash(i * 7) * 1.4, 3, a.ux, a.uz, i % 3 ? col : '#7f8482'); } };
  { const t = city.buildingAt(1980, -3760), R = t >= 0 ? city.ring(t) : null; if (R) { const a = axis(R), end = pt(a, a.l1, 0), curved = Math.hypot(end[0] - 2055, end[1] + 3665) < Math.hypot(pt(a, a.l0, 0)[0] - 2055, pt(a, a.l0, 0)[1] + 3665), H = curved ? [26, 62, 86] : [86, 62, 26]; strips(1980, -3760, H, { seed: .28, link: 5 }); const y = city.b.base[t]; H.forEach((h, i) => { const m = pt(a, a.l0 + (a.l1 - a.l0) * (i + .5) / 3, 0); roofKit({ ...a, x: m[0], z: m[1] }, y + h, 50, 26, 9); }); } }
  strips(2435, -3310, [78, 70, 78], { seed: .62, link: 5, step: .02 });          // Building 5, long with rounded ends
  strips(2134, -3931, [58], { seed: .12 }); strips(2118, -3868, [58], { seed: .16 }); strips(2100, -3805, [62], { seed: .2 }); // Building 8 A, B, C behind the Hub
  strips(2475, -4040, [46], { style: STYLE.SLATE, seed: .33 }); strips(2530, -3880, [52, 46], { seed: .73, link: 3 });      // Building 9 A and B
  strips(2600, -4085, [68, 74, 68], { style: STYLE.SLATE, seed: .55, link: 4 }); strips(2412, -4110, [42], { seed: .85 }); strips(2204, -4015, [48], { style: STYLE.SLATE, seed: .15 }); strips(2399, -3620, [30], { seed: .45 });
  { const t = take(2336, -3956); if (t) { // Infinity: three towers with raked roofs standing on one podium
    solid({ ring: t.R, h: 9, base: t.y, style: STYLE.MALL, seed: .9 }); const a = t.a, L = a.l1 - a.l0; [[.16, 50, 6], [.5, 44, -7], [.84, 52, 6]].forEach(([f, h, s], i) => { const c = pt(a, a.l0 + L * f, (a.w0 + a.w1) / 2 + (i === 1 ? 4 : 0)), R = box(...c, a.ux, a.uz, L * .27, 44); raked({ ring: R, base: t.y + 9, top: p => h - 3 + s * (.5 + ((p[0] - c[0]) * a.ux + (p[1] - c[1]) * a.uz) / (L * .27)), style: STYLE.CURTAIN, seed: .27 + i * .05 }); });
  } }

  // ---- Cyber Hub: two low rows of terraces, white tensile roofs over the promenade, an amphitheatre at the south end
  { const w = find(2045, -3905), ids = [w, find(2068, -3880), find(2101, -3962)]; for (const [i, h, seed] of [[ids[0], 11.5, .74], [ids[1], 8.5, .66], [ids[2], 8.5, .71]]) if (i >= 0) city.restyle(i, { h, type: 4, seed, parapet: 1 });
    const ux = .334, uz = -.9426, nx = -uz, nz = ux, A = [2046, -3846], K = Y.at(2060, -3900); // promenade axis from the south end, n points east
    const at = (l, o) => [A[0] + ux * l + nx * o, A[1] + uz * l + nz * o], cream = '#e8e3d6';
    const tent = (l, o, r, y, h) => { const c = at(l, o), g = g0(c[0], c[1]); block(c[0], c[1], r * .7, 0, h * .35, g + y); for (let i = 0; i < 4; i++) { const p = k => { const s = [[-1, -1], [1, -1], [1, 1], [-1, 1]][k % 4]; return at(l + s[0] * r, o + s[1] * r * .8); }, a = p(i), b = p(i + 1), m = (q, t) => [q[0] + (c[0] - q[0]) * t, q[1] + (c[1] - q[1]) * t], f = t => y + h * t * t * (1.3 - .3 * t); for (const [t0, t1] of [[0, .5], [.5, .8], [.8, .97]]) { const A0 = m(a, t0), B0 = m(b, t0), A1 = m(a, t1), B1 = m(b, t1); K.quad(A0[0], g + f(t0), A0[1], B0[0], g + f(t0), B0[1], B1[0], g + f(t1), B1[1], A1[0], g + f(t1), A1[1], 0, 1, 0, cream); } K.bar(a[0], g, a[1], a[0], g + y, a[1], .16, '#8d918f', FX.METAL); K.bar(a[0], g + y, a[1], c[0], g + y + h, c[1], .06, '#8d918f'); } K.bar(c[0], g + y + h * .8, c[1], c[0], g + y + h + 2, c[1], .14, '#8d918f', FX.METAL); };
    for (let i = 0; i < 10; i++) tent(16 + i * 14.6, 0, i > 3 && i < 6 ? 3.4 : 5.4, 6.2, 4);
    for (let i = 0; i < 44; i++) { const a = at(8 + i * 3.4, -4.6), b = at(8 + i * 3.4 + 1.7, 4.6), g = g0(a[0], a[1]); K.box(b[0], g + 5.2 + Math.abs(i % 6 - 3) * .16, b[1], .22, .22, .22, 1, 0, '#ffd9a0', FX.LAMP); K.box(a[0], g + 5.2 + Math.abs(i % 6 - 3) * .16, a[1], .22, .22, .22, 1, 0, '#ffd9a0', FX.LAMP); }
    for (let l = 9; l < 150; l += 14.6) { const p = at(l, 0), g = g0(p[0], p[1]); K.box(p[0], g, p[1], 1.6, .55, 1.6, ux, uz, '#8b7a66'); lathe(K, p[0], g + .5, p[1], [[.7, 0], [.95, .5], [.6, 1.1], [.05, 1.4]], '#4f5d35', 8, FX.LEAF); }
    const SH = ['#8a2f2a', '#1f4d46', '#c08a2d', '#2b3a55', '#6a3f63', '#3f5a34', '#b5633a', '#30343a'];
    for (const i of ids) if (i >= 0) { const R = city.ring(i); R.forEach((p, k) => { const q = R[(k + 1) % R.length], L = Math.hypot(q[0] - p[0], q[1] - p[1]); if (L < 6) return; const ex = (q[0] - p[0]) / L, ez = (q[1] - p[1]) / L, fx = ez, fz = -ex, n = Math.max(1, Math.round(L / 6.5)); for (let j = 0; j < n; j++) { const t = (j + .5) * L / n, x = p[0] + ex * t, z = p[1] + ez * t, y = g0(x, z), w = L / n - .7, h = hash(i + k * 13 + j * 3.1), col = SH[h * 8 | 0]; K.box(x + fx * .1, y + 3.45, z + fz * .1, w, .85, .3, ex, ez, col, h > .4 ? FX.LIT : 0, 1, true); K.quad(x - ex * w / 2 + fx * .15, y + 3.4, z - ez * w / 2 + fz * .15, x + ex * w / 2 + fx * .15, y + 3.4, z + ez * w / 2 + fz * .15, x + ex * w / 2 + fx * 1.9, y + 2.75, z + ez * w / 2 + fz * 1.9, x - ex * w / 2 + fx * 1.9, y + 2.75, z - ez * w / 2 + fz * 1.9, 0, 1, 0, h > .5 ? '#ded6c4' : col); K.box(x + fx * .12, y + .5, z + fz * .12, w * .86, 2.4, .06, ex, ez, '#ffd9a4', FX.SHOP); if (h > .3) for (const o of [-1.6, 0, 1.6]) { const X = x + ex * o + fx * 2.9, Z = z + ez * o + fz * 2.9; K.box(X, y + .7, Z, .75, .06, .75, ex, ez, '#7a5b3e', 0, 1, true); K.box(X, y, Z, .1, .7, .1, ex, ez, '#3a3a3a'); for (const s of [-.62, .62]) K.box(X + ex * s, y, Z + ez * s, .4, .5, .4, ex, ez, '#46423c'); } } }); }
    const c = at(-17, 0); for (let i = 0; i < 6; i++) for (let k = 0; k < 14; k++) { const q = Math.atan2(uz, ux) + Math.PI + (k / 14 - .5) * 2.6, r = 9 + i * 1.3, e = q + 2.6 / 14, g = g0(c[0], c[1]), P = (t, R) => [c[0] + Math.cos(t) * R, c[1] + Math.sin(t) * R], a = P(q, r), b = P(e, r), d = P(e, r + 1.3), f = P(q, r + 1.3), y = g + .35 + i * .38; K.quad(a[0], y - .5, a[1], b[0], y - .5, b[1], b[0], y, b[1], a[0], y, a[1], c[0] - a[0], 0, c[1] - a[1], '#a79f90'); K.quad(a[0], y, a[1], b[0], y, b[1], d[0], y, d[1], f[0], y, f[1], 0, 1, 0, '#c2baaa'); }
    const e = at(168, 0), g = g0(e[0], e[1]); for (const o of [-8.5, 8.5]) { const p = at(168, o); K.box(p[0], g, p[1], 1.4, 13, 1.4, ux, uz, '#c9c3b4'); } K.box(e[0], g + 11, e[1], 1.2, 2.6, 18.5, ux, uz, '#2b2f31', 0, 1, true); for (const s of [1, -1]) S.put(e[0] + ux * s * .65, g + 12.3, e[1] + uz * s * .65, ux * s, uz * s, 17, 2.3, S.cell('hub', 512, 70, (c, w, h) => { c.fillStyle = '#23282b'; c.fillRect(0, 0, w, h); c.fillStyle = '#fff3dc'; c.textAlign = 'center'; c.textBaseline = 'middle'; fit(c, 'C Y B E R   H U B', w / 2, h / 2 + 2, w - 40, 54); }));
  }

  // ---- condominium groups. The map gives the plan of each tower; heights follow the published floor counts where there are any.
  const tower = (x, z, h, o = {}) => { const i = find(x, z); if (i < 0) return -1; low(x, z, 75); if (o.style === undefined) return city.restyle(i, { h, type: 1, seed: o.seed ?? hash(i), crown: true }); city.restyle(i, { h, type: 1, ...o }); const R = city.ring(i), y = city.top(i), b = city._roofBox(i); if (b && !o.plain) crown(b, y, o.crown ?? hash(i + 5)); return i; };
  const crown = (b, y, k) => { // pergola frames, water tank rooms and arches the way the DLF 5 towers carry them
    const K = Y.at(b.x, b.z), L = b.l * .8, W = b.w * .75, at = (l, w) => [b.x + b.ux * l - b.uz * w, b.z + b.uz * l + b.ux * w], c = '#d9cfb8', sub = (l, w, s, d) => box(...at(l, w), b.ux, b.uz, s, d);
    solid({ ring: sub(0, 0, L * 1.1, W * 1.2), h: 5.4, base: y, type: 1, style: STYLE.PLAIN, seed: .3, parapet: .4 });
    if (k < .5) { for (const [p, q] of [[1, 1], [1, -1], [-1, 1], [-1, -1], [0, 1], [0, -1]]) { const a = at(p * L, q * W); K.box(a[0], y, a[1], .7, 8.6, .7, b.ux, b.uz, c); } for (const q of [1, -1]) { const a = at(-L, q * W), e = at(L, q * W); K.bar(a[0], y + 8.6, a[1], e[0], y + 8.6, e[1], .8, c); } for (let i = -4; i <= 4; i++) { const a = at(L * i / 4, W), e = at(L * i / 4, -W); K.bar(a[0], y + 8.7, a[1], e[0], y + 8.7, e[1], .45, c); } }
    else { const n = 10; for (let i = 0; i < n; i++) { const f = t => [Math.cos(t) * L, Math.sin(t) * 7], [l0, h0] = f(Math.PI * i / n), [l1, h1] = f(Math.PI * (i + 1) / n), a = at(l0, W), e = at(l1, W), d = at(l1, -W), g = at(l0, -W); K.quad(a[0], y + 3 + h0, a[1], e[0], y + 3 + h1, e[1], d[0], y + 3 + h1, d[1], g[0], y + 3 + h0, g[1], -(l0 + l1) * 0, 1, 0, '#a5674b'); } K.box(...[at(0, 0)].flatMap(p => [p[0], y + 5, p[1]]), 5, 7.5, 4, b.ux, b.uz, c); }
  };
  const C = STYLE.CONDO;
  for (const [x, z] of [[3066, 430], [3130, 340], [3230, 220]]) tower(x, z, 84, { style: C, seed: .1, crown: .2 }); tower(3300, 130, 84, { style: C, seed: .1, crown: .2 }); tower(3040, 640, 78, { style: C, seed: .1, crown: .2 }); // Magnolias
  for (const [x, z] of [[3405, 50], [3455, 165], [3530, -15]]) tower(x, z, 157, { style: C, seed: .82, crown: .1 });                                                                          // Camellias
  tower(3150, 950, 82, { style: C, seed: .5, crown: .9 });                                                                                                                                  // Aralias
  for (const [x, z] of [[3220, 1240], [3265, 1185], [3330, 1260]]) tower(x, z, 112, { style: C, seed: .4, crown: .3 });                                                                        // Belaire
  for (const [x, z] of [[3276, 1428], [3330, 1443], [3368, 1488], [3368, 1545], [3478, 1590], [3465, 1670], [3405, 1685]]) tower(x, z, 104, { style: C, seed: .7, crown: .15 });                  // Park Place
  for (const [x, z] of [[3605, 1805], [3700, 1825]]) tower(x, z, 140, { style: C, seed: .9, crown: .05 });                                                                                    // Crest
  tower(3640, 1460, 92, { style: C, seed: .55, crown: .4 }); for (const [x, z] of [[3105, 1570], [2965, 1655], [3030, 1660]]) tower(x, z, 100, { style: C, seed: .2, crown: .7 });                 // Summit, Icon
  tower(3130, 1720, 78, { style: C, seed: .6, crown: .8 }); tower(3090, 1500, 72, { style: C, seed: .3, crown: .6 }); tower(3185, 1810, 72);
  for (const [x, z, h] of [[2960, 1215, 70], [2900, 1310, 70], [2810, 1260, 66], [2700, 1115, 64], [2780, 1380, 64], [2690, 1460, 64], [2680, 1240, 62], [2720, 1240, 62], [2630, 1205, 58], [2550, 1240, 58], [2570, 1380, 60], [1690, -815, 56], [1300, -680, 38], [1330, -590, 38], [1310, -520, 38], [1240, -430, 38], [1330, -380, 38], [2090, 0, 44], [1850, -650, 44], [1890, -745, 44], [2385, -3390, 62], [2170, -3490, 58], [2130, -3440, 58], [2135, -3385, 58]]) tower(x, z, h, { seed: h === 38 ? .5 : h > 57 ? .3 : .6 });
  city.eachBuildingNear(3080, 60, 190, i => { const c = mid(city.ring(i)); if (city.b.type[i] === 4 && c[0] < 3170) city.restyle(i, { h: 62, type: 1, seed: .35, crown: true }); });

  // ---- One and Two Horizon Center: 25 and 23 floors, the second a crescent
  strips(2865, 985, [104], { style: STYLE.SLATE, seed: .5 }); { const t = take(2980, 990); if (t) solid({ ring: t.R, h: 96, base: t.y, style: STYLE.CURTAIN, seed: .4 }); }

  // ---- malls: big blank panels, a glass drum at the door, hoardings
  const ADS = [['MONSOON SALE', 'flat 50% off', '#b3281e', '#ffe9c7'], ['3 & 4 BHK', 'ready to move', '#1f4d3a', '#f3efe2'], ['IIT JEE  |  NEET', 'new batch Monday', '#1d3f7a', '#ffd84a'], ['MANGO SEASON', 'is finally here', '#e08a1c', '#fff8e6'], ['THALI  Rs 149', 'unlimited roti', '#7a2050', '#ffe6b0'], ['SPACE TO LET', 'call the guard', '#e7e2d3', '#23282b'], ['GYM + POOL', 'first month free', '#22262b', '#7fe0c0'], ['WEDDING LAWNS', '500 to 5,000 guests', '#8c1c3a', '#ffe3a3']];
  const ad = k => S.cell('ad' + (k % ADS.length), 256, 128, (g, w, h) => { const [a, b, bg, fg] = ADS[k % ADS.length]; g.fillStyle = bg; g.fillRect(0, 0, w, h); g.fillStyle = fg; g.globalAlpha = .14; g.beginPath(); g.arc(w * .9, h * .15, 80, 0, TAU); g.fill(); g.globalAlpha = 1; g.textAlign = 'center'; g.textBaseline = 'middle'; fit(g, a, w / 2, h * .42, w - 24, 46); fit(g, b, w / 2, h * .75, w - 50, 24, 400); });
  const name = (t, bg = '#efe9dc', fg = '#2a2c2e') => S.cell('n' + t + bg, 420, 60, (g, w, h) => { g.fillStyle = bg; g.fillRect(0, 0, w, h); g.fillStyle = fg; g.textAlign = 'center'; g.textBaseline = 'middle'; fit(g, t, w / 2, h / 2 + 2, w - 24, 44); });
  const front = (R, tx, tz) => { let best = null; R.forEach((p, i) => { const q = R[(i + 1) % R.length], L = Math.hypot(q[0] - p[0], q[1] - p[1]), x = (p[0] + q[0]) / 2, z = (p[1] + q[1]) / 2; let nx = (q[1] - p[1]) / L, nz = -(q[0] - p[0]) / L; const d = Math.hypot(tx - x, tz - z), f = (nx * (tx - x) + nz * (tz - z)) / d; const v = L * Math.max(0, f); if (!best || v > best.v) best = { v, x, z, nx, nz, L }; }); return best; };
  const mall = (x, z, h, title, tx, tz, seed) => {
    const i = find(x, z); if (i < 0) return; city.restyle(i, { h, type: 4, seed, parapet: 1.6 }); const R = city.ring(i), y = city.b.base[i], f = front(R, tx, tz), K = Y.at(x, z), rx = f.nz, rz = -f.nx; city.skip.delete(i); let D = clamp(f.L * .2, 5, 9); for (; D > 2.5 && blocks(oval({ x: f.x, z: f.z, ux: 1, uz: 0 }, D, D, 14)); D -= .8); clear(f.x + f.nx * 14, f.z + f.nz * 14, 26); low(x, z, 90);
    K.cyl(f.x, y, f.z, D, h + 3.5, '#6d8890', 18, D, FX.GLASS); lathe(K, f.x, y + h + 3.5, f.z, [[D, 0], [D * 1.12, .5], [D * 1.12, 1.1], [D * .5, 2.4], [.2, 2.8]], '#b9bbb6', 18, FX.METAL); for (let k = 1; k * 4.6 < h + 3; k++) lathe(K, f.x, y + k * 4.6, f.z, [[D + .05, 0], [D + .3, 0], [D + .3, .45], [D + .05, .45]], '#c6c1b6', 18);
    solid({ ring: oval({ x: f.x, z: f.z, ux: 1, uz: 0 }, D, D, 14), h: h + 3.5, base: y, draw: false }); K.box(f.x + f.nx * (D + 2.5), y + 4.4, f.z + f.nz * (D + 2.5), D * 1.7, .5, 5.5, rx, rz, '#8f9290', 0, 1, true);
    S.put(f.x + f.nx * (D + 5.4), y + 5.6, f.z + f.nz * (D + 5.4), f.nx, f.nz, D * 1.7, D * .243, name(title)); K.box(f.x + f.nx * (D + 5.2), y + 5.6 - D * .12, f.z + f.nz * (D + 5.2), D * 1.7, D * .24, .3, rx, rz, '#55585a');
    const n = Math.min(4, Math.floor((f.L / 2 - D - 1) / 11)); for (let k = 0; k < n; k++) for (const s of [1, -1]) { const o = D + 6.5 + k * 11, px = f.x + rx * o * s, pz = f.z + rz * o * s, up = y + h * .62; K.box(px + f.nx * .25, up - 2.6, pz + f.nz * .25, 9.4, 5.2, .5, rx, rz, '#4a4d4f', 0, 1, true); S.put(px + f.nx * .52, up, pz + f.nz * .52, f.nx, f.nz, 9, 4.5, ad(k * 2 + (s > 0 ? 1 : 0) + (seed * 8 | 0))); }
  };
  mall(1255, -2290, 24, 'METROPOLITAN MALL', 1250, -2190, .31); mall(1170, -2090, 26, 'CITY CENTRE', 1170, -2180, .78); mall(1440, -2110, 28, 'MEGAPOLIS MALL', 1400, -2210, .55); mall(1877, -2194, 25, 'SAHARA MALL', 1880, -2290, .9); mall(2220, -2219, 24, 'GRAND MALL', 2200, -2310, .4); mall(2128, -2190, 27, 'MEGACITY MALL', 2120, -2300, .12); mall(1453, -2293, 20, 'SENIOR MALL', 1460, -2230, .63); mall(1536, -920, 24, 'CROSS POINT', 1536, -880, .2); mall(3100, 1325, 22, 'SOUTH POINT MALL', 3180, 1300, .7); mall(-1819, -309, 34, 'GALAXY MALL', -1700, -400, .5); mall(-2382, 5427, 26, 'OMAXE MALL', -2300, 5400, .3); mall(-2778, 3888, 30, 'ILD MALL', -2700, 3900, .8); mall(-3053, 3602, 24, 'CELEBRATION MALL', -2960, 3600, .15);

  // ---- Ambience Mall: long and curved, stone and glass bays, glass drums at the gates, the hotel tower on the north end
  { const i = find(2915, -4850); if (i >= 0) { city.restyle(i, { h: 27, type: 4, style: STYLE.MALL, seed: .93, parapet: 1.8 }); const R = city.ring(i), y = city.b.base[i], K = Y.at(2900, -4850);
    for (let [x, z, r] of [[2897, -4812, 11], [2872, -4960, 12], [2900, -4700, 9], [2800, -5010, 8]]) { for (let k = 0; k < 12 && blocks(oval({ x, z, ux: 1, uz: 0 }, r, r, 14)); k++) { if (k % 3 === 2) r -= 1.2; else x += 2; } K.cyl(x, y, z, r, 31, '#6f8d96', 20, r, FX.GLASS); lathe(K, x, y + 31, z, [[r * 1.08, 0], [r * 1.08, .8], [r * .75, 3.4], [r * .3, 5], [.2, 5.4]], '#9fb0b3', 20, FX.GLASS); for (let k = 1; k < 7; k++) lathe(K, x, y + k * 4.6, z, [[r + .05, 0], [r + .35, 0], [r + .35, .5], [r + .05, .5]], '#cfc6b4', 20); solid({ ring: oval({ x, z, ux: 1, uz: 0 }, r, r, 14), h: 32, base: y, draw: false }); }
    const p = [2884, -4860], n = [-.98, -.17]; K.box(p[0] + n[0] * 3, y + 28.4, p[1] + n[1] * 3, 32, 4.8, .6, n[1], -n[0], '#efe9dc', 0, 1, true); S.put(p[0] + n[0] * 3.35, y + 30.8, p[1] + n[1] * 3.35, n[0], n[1], 31, 4.4, name('AMBIENCE MALL', '#efe9dc', '#7a5a22'));
    const T = [[2856, -4990], [2800, -5030], [2784, -5046], [2796, -5062], [2868, -5008]]; solid({ ring: T, h: 24, base: y + 27, style: STYLE.CONDO, type: 4, seed: .4, parapet: 1.4 }); } }
  for (const [x, z] of [[2780, -4911], [2743, -4848], [2666, -4764]]) { const i = find(x, z); if (i >= 0) city.restyle(i, { h: z < -4900 ? 26 : 48, type: 2, style: z < -4900 ? STYLE.LOUVRE : STYLE.CURTAIN, seed: .5 + z / 1e4, crown: z > -4900 }); }

  // ---- IFFCO Chowk side: IFFCO's round tower, Signature Towers, Kingdom of Dreams
  { const i = find(430, -1148); if (i >= 0) city.restyle(i, { h: 42, type: 2, style: STYLE.SLATE, seed: .4, crown: true }); for (const [x, z, h] of [[-927, -709, 48], [-851, -784, 58]]) { const k = find(x, z); if (k >= 0) city.restyle(k, { h, type: 2, seed: .31, crown: true }); } }
  { const K = Y.at(150, -890), pink = '#c98f6b', gold = '#b08f4c', ivory = '#e2d2b0'; for (const [x, z, h] of [[172, -875, 19], [133, -915, 15]]) { const i = find(x, z); if (i < 0) continue; city.restyle(i, { h, type: 4, style: STYLE.PLAIN, seed: .7, parapet: 1.8 }); const a = city._roofBox(i) || { ...axis(city.ring(i)), l: 20, w: 15 }, y = city.top(i);
      block(a.x, a.z, 8.6, y, 11); lathe(K, a.x, y, a.z, [[9.4, 0], [9.4, 3], ...DOME(9, 13).map(p => [p[0], p[1] + 3])], h > 16 ? gold : '#7fa6a8', 24, FX.METAL); for (const [p, q] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) { const cx = a.x + a.ux * a.l * p * .9 - a.uz * a.w * q * .85, cz = a.z + a.uz * a.l * p * .9 + a.ux * a.w * q * .85; for (let k = 0; k < 6; k++) { const t = k / 6 * TAU; K.box(cx + Math.cos(t) * 2.2, y, cz + Math.sin(t) * 2.2, .4, 4, .4, 1, 0, ivory); } block(cx, cz, 2.4, y, 7); lathe(K, cx, y + 4, cz, [[3, 0], [3, .4], ...DOME(2.6, 4).map(p => [p[0], p[1] + .4])], p > 0 ? gold : pink, 14); } } }

  // ---- temples: a tapering shikhara with a pot on top and a flag
  const mandir = (x, z, h, r) => { if (roadAt(x, z, r)) return; const K = Y.at(x, z), b = city.buildingAt(x, z), y = b >= 0 ? city.top(b) : g0(x, z), c = '#e6d9bd'; block(x, z, r * .95, y, h * .5); block(x, z, r * .5, y, h); for (let j = 0; j < 9; j++) { const f = t => r * (1 - .86 * t ** 1.7), t0 = j / 9, t1 = (j + 1) / 9; for (let q = 0; q < 2; q++) K.box(x, y + h * t0, z, f(t0) * 2 * (q ? .72 : 1), h / 9, f(t0) * 2 * (q ? 1 : .72), 1, 0, j % 2 ? c : '#dcc9a3', 0, f(t1) / f(t0)); } lathe(K, x, y + h, z, [[r * .2, 0], [r * .36, .4], [r * .3, 1], [.1, 1.3], [.06, 3.4]], '#c9a24a', 10, FX.METAL); K.quad(x, y + h + 2.4, z, x + 1.5, y + h + 2.6, z + .4, x + 1.5, y + h + 2.9, z + .4, x, y + h + 3.4, z, 0, 0, 1, '#d9641e'); };
  mandir(-3591, -2018, 17, 4.6); mandir(-3622, -2043, 12, 3.4);

  metro(city, Y, S, name, solid); signs(city, Y, S, guide, ad);
  city.landmarkSigns = S;
  for (const [i, v] of city._solid) if (v.draw && city.b.h[i] >= 68 && v.bottom === undefined) { const [x, z] = mid(city.ring(i)), y = city.top(i), K = Y.at(x, z); if (within(city.ring(i), x, z)) { K.box(x, y, z, .3, 8, .3, 1, 0, '#a8aaa7', FX.METAL, .5); K.box(x, y + 8, z, .7, .7, .7, 1, 0, '#ff2a1c', FX.LAMP); } } // aircraft warning lamps
  for (const l of city.metroLines) for (let i = 1; i < l.pts.length; i++) { const a = l.pts[i - 1], b = l.pts[i], d = Math.hypot(b.x - a.x, b.z - a.z) || 1, nx = -(b.z - a.z) / d, nz = (b.x - a.x) / d, K = Y.at(a.x, a.z), st = (o0, o1, h, c, fx) => K.quad(a.x + nx * o0, a.y + h, a.z + nz * o0, b.x + nx * o0, b.y + h, b.z + nz * o0, b.x + nx * o1, b.y + h, b.z + nz * o1, a.x + nx * o1, a.y + h, a.z + nz * o1, 0, 1, 0, c, fx, 0, d); st(-1.35, 1.35, -.1, '#7a746a'); for (const o of [-.75, .75]) st(o - .06, o + .06, .05, '#6b625b', FX.METAL); } // slab and rails
  city.onBuild(() => {
    const far = Math.min(city.opts.range, 4200), M = []; for (const K of Y.m.values()) { const m = K.mesh(city.materials.detail, city.opts.shadows); if (m) { city.group.add(m); M.push(m); } } if (S.I.length) city.group.add(S.mesh(city));
    city._ticks.push(cam => { const p = cam.position; for (const m of M) m.visible = Math.hypot(m.position.x - p.x, m.position.z - p.z) < far + 565; }); if (city.opts.trains) trains(city);
  });
}

// ---- overhead boards on NH48 and the main roads
function signs(city, Y, S, guide, ad) {
  const gantry = (q, boards, wide) => { // q from nearestRoad on a one-way road
    const r = q.road, p = r.pts, i = q.i, L = Math.hypot(p[i * 2 + 2] - p[i * 2], p[i * 2 + 3] - p[i * 2 + 1]) || 1, dx = (p[i * 2 + 2] - p[i * 2]) / L, dz = (p[i * 2 + 3] - p[i * 2 + 1]) / L, nx = -dz, nz = dx, w = r.width / 2, y = city.roadY(r, i, q.t, q.x, q.z), hi = Math.abs(r.off[i]) > .3, K = Y.at(q.x, q.z), top = y + 6.4, leg = [];
    for (const s of [-1, 1]) for (let o = w + (hi ? .1 : .55); o < w + (hi ? 1 : 5.5); o += .45) { const x = q.x + nx * o * s, z = q.z + nz * o * s; if (!hi && (city._onRoad(x, z, r.id, -1, .12) || city.isCut(x, z) || city.buildingAt(x, z) >= 0)) continue; leg.push([x, z, s * o]); break; }
    if (leg.length < (wide || w > 6 ? 2 : 1)) return false; const a = leg[0], e = leg[1] || [q.x - Math.sign(a[2]) * nx * w * .3, q.z - Math.sign(a[2]) * nz * w * .3];
    for (const [x, z] of leg) { const g = hi ? y : city.ground(x, z); K.box(x, g, z, .42, top + 2.2 - g, .42, nx, nz, '#9a9e9c', FX.METAL); if (!hi) city.addSolid({ ring: [[1, 1], [1, -1], [-1, -1], [-1, 1]].map(([u, v]) => [x + u * .3, z + v * .3]), h: top + 2 - g, draw: false }); }
    { const px = dx * .5, pz = dz * .5; city.addSolid({ ring: [[a[0] + px, a[1] + pz], [e[0] + px, e[1] + pz], [e[0] - px, e[1] - pz], [a[0] - px, a[1] - pz]], h: 2.2, bottom: top, draw: false }); }
    for (const [h, t] of [[.2, .22], [2, .22]]) for (const f of [-.35, .35]) K.bar(a[0] + dx * f, top + h, a[1] + dz * f, e[0] + dx * f, top + h, e[1] + dz * f, t, '#a4a8a5'); const W = Math.hypot(e[0] - a[0], e[1] - a[1]), n = Math.ceil(W / 2.2); for (let k = 0; k < n; k++) { const at = t => [a[0] + (e[0] - a[0]) * t, a[1] + (e[1] - a[1]) * t], b = at(k / n), c = at((k + 1) / n); K.bar(b[0], top + (k % 2 ? 2 : .2), b[1], c[0], top + (k % 2 ? .2 : 2), c[1], .1, '#a4a8a5'); }
    const span = W - 1.2, bw = Math.min(5.6, span / boards.length - .4), bh = bw / 2, mx = (a[0] + e[0]) / 2, mz = (a[1] + e[1]) / 2; boards.forEach((b, k) => { const o = (k - (boards.length - 1) / 2) * (span / boards.length), x = mx + nx * o - dx * .6, z = mz + nz * o - dz * .6; K.box(x + dx * .12, top + 1.1 - bh / 2 - .1, z + dz * .12, bw + .2, bh + .2, .14, nx, nz, '#6d7270', 0, 1, true); S.put(x, top + 1.1, z, -dx, -dz, bw, bh, b); });
    return true;
  };
  const NH = 'Delhi-Gurugram Expressway', g = (rows, d) => guide(S, rows, d), way = s => r => r.rank === 0 && r.name === NH && (r.pts[r.n * 2 - 1] - r.pts[1]) * s > 0, J = [['Jaipur', 'जयपुर  NH 48']], D = [['Delhi', 'दिल्ली  NH 48']], air = [['IGI Airport', 'Dhaula Kuan']];
  const plan = [ // [x, z, boards towards Jaipur, boards towards Delhi]
    [2560, -5400, [g([['Gurugram', 'Welcome  स्वागत']], 'up'), g([['Cyber City', 'Shankar Chowk']], 'upleft')], [g(D), g(air)]],
    [2330, -4560, [g(J), g([['Cyber City', 'MG Road']], 'left')], [g(D), g(air), g([['Ambience Island']], 'upleft')]],
    [1900, -4040, [g(J), g([['IFFCO Chowk', '3 km']]), g([['Udyog Vihar']], 'upleft')], [g(D), g([['Shankar Chowk', 'Cyber City']], 'upleft')]],
    [1240, -3270, [g(J), g([['IFFCO Chowk', 'MG Road']]), g([['Sector 18']], 'upleft')], [g(D), g([['Cyber City', '1 km']])]],
    [480, -2380, [g(J), g([['MG Road', 'Sector 29']], 'upleft')], [g(D), g(air)]],
    [-560, -1330, [g(J), g([['Signature Tower', 'Sector 30']], 'upleft')], [g(D), g([['IFFCO Chowk', 'इफको चौक']], 'upleft')]],
    [-1560, -200, [g(J), g([['Jharsa Chowk', 'Sector 31, 32']], 'upleft')], [g(D), g([['Signature Tower', 'Sector 15']], 'upleft')]],
    [-2560, 960, [g(J), g([['Rajiv Chowk', 'Sohna Road']], 'upleft')], [g(D), g([['Jharsa Chowk', 'Sector 38']], 'upleft')]],
    [-3900, 1840, [g(J), g([['Hero Honda Chowk', 'Sector 33, 34']], 'upleft')], [g(D), g([['Rajiv Chowk', 'Sohna Road']], 'upleft')]],
    [-5000, 2440, [g(J), g([['Manesar', 'मानेसर  16 km']])], [g(D), g([['Rajiv Chowk', '3 km']])]]];
  for (const [x, z, south, north] of plan) for (const [s, b] of [[1, south], [-1, north]]) for (const [ox, oz] of [[0, 0], [30, -45], [-30, 45], [60, -90], [-60, 90], [100, -140], [-100, 140]]) { const q = city.nearestRoad(x + ox, z + oz, 260, way(s)); if (q && gantry(q, b, true)) { (city.landmarkGantries ||= []).push([q.x, q.z, q.dx, q.dz]); break; } }
  // unipole hoardings beside the highway and the bigger roads, every advertiser made up
  let hung = 0; const spotsAd = city.landmarkAds = []; for (const [x, z, re] of [[2250, -4420], [1700, -3790], [1420, -3480], [900, -2850], [250, -2120], [-250, -1650], [-1150, -720], [-1800, 60], [-2300, 640], [-3300, 1600], [1500, -2150], [1950, -2240], [2850, 400], [3150, 1450], [3400, 2250]].map(p => [...p, r => r.rank < 4 && r.oneway && r.width > 9])) {
    const q = city.nearestRoad(x, z, 200, re); if (!q) continue; const nx = -q.dz, nz = q.dx, w = q.road.width / 2; let at = null; for (const s of [-1, 1]) for (let o = w + 4; o < w + 40 && !at; o += 2) { const X = q.x + nx * o * s, Z = q.z + nz * o * s; if ([[0, 0], [5, 0], [-5, 0], [0, 5], [0, -5]].every(([a, b]) => !city._onRoad(X + a, Z + b, -1, -1, .5) && city.buildingAt(X + a, Z + b) < 0 && !city.isCut(X, Z)) && !city.metroLines.some(l => l.pts.some(v => Math.hypot(v.x - X, v.z - Z) < 12))) at = [X, Z, s]; } if (!at) continue; spotsAd.push([at[0], at[1], q.dx, q.dz]);
    const [X, Z, s] = at, g = city.ground(X, Z), K = Y.at(X, Z), t = -.28 * s, fx = -q.dx * Math.cos(t) - nx * Math.sin(t) * -1, fz = -q.dz * Math.cos(t) - nz * Math.sin(t) * -1, l = Math.hypot(fx, fz), ex = fx / l, ez = fz / l; K.cyl(X, g, Z, .55, 11, '#7f8583', 10, .5, FX.METAL); K.box(X, g + 10.6, Z, 12.4, 6.4, .5, ez, -ex, '#50565a', 0, 1, true); K.box(X, g + 10.1, Z, 12.4, .12, 2.6, ez, -ex, '#6d7270', 0, 1, true);
    for (const f of [1, -1]) { S.put(X + ex * .22 * f, g + 13.8, Z + ez * .22 * f, ex * f, ez * f, 12, 6, ad(hung++)); for (const o of [-4, 0, 4]) { K.bar(X + ez * o, g + 10.2, Z - ex * o, X + ez * o + ex * 1.6 * f, g + 10.3, Z - ex * o + ez * 1.6 * f, .08, '#6d7270'); K.box(X + ez * o + ex * 1.6 * f, g + 10.3, Z - ex * o + ez * 1.6 * f, .4, .14, .3, 1, 0, '#fff1d8', FX.LAMP); } } city.addSolid({ ring: [[1, 1], [1, -1], [-1, -1], [-1, 1]].map(([u, v]) => [X + u * .5, Z + v * .5]), h: 10.5, draw: false }); city.addSolid({ ring: [[1, 1], [1, -1], [-1, -1], [-1, 1]].map(([u, v]) => [X + ez * 6.2 * u + ex * .5 * v, Z - ex * 6.2 * u + ez * .5 * v]), h: 6.4, bottom: g + 10.6, draw: false });
  }
  // main roads: the board names the localities that really lie ahead
  const spots = [], places = city.labels.filter(l => (l[4] === 'suburb' || l[4] === 'locality') && l[0].length < 15 && !/Block/.test(l[0])); let made = 0;
  for (const r of city.roads) {
    if (made > 34 || !r.oneway || r.rank < 1 || r.rank > 3 || r.tunnel || r.bridge || r.len[r.n - 1] < 160 || r.width < 7) continue; const at = r.len[r.n - 1] * .35; let i = 0; while (r.len[i + 1] < at) i++; if (Math.abs(r.off[i]) > .1) continue;
    const x = r.pts[i * 2], z = r.pts[i * 2 + 1]; if (Math.hypot(x - 1500, z + 1000) > 5200 || spots.some(p => Math.hypot(p[0] - x, p[1] - z) < 620)) continue; const L = Math.hypot(r.pts[i * 2 + 2] - x, r.pts[i * 2 + 3] - z) || 1, dx = (r.pts[i * 2 + 2] - x) / L, dz = (r.pts[i * 2 + 3] - z) / L;
    const see = places.map(l => { const ex = l[1] - x, ez = l[2] - z, d = Math.hypot(ex, ez), f = (ex * dx + ez * dz) / d; return { t: l[0], d, f, s: ex * -dz + ez * dx }; }).filter(o => o.d > 450 && o.d < 2600), ahead = see.filter(o => o.f > .93).sort((a, b) => a.d - b.d), left = see.filter(o => o.f > .1 && o.f < .6 && o.s < 0 && o.d < 1300).sort((a, b) => a.d - b.d); if (!ahead.length) continue;
    const km = d => (d / 1000).toFixed(1) + ' km', names = [...new Map(ahead.map(o => [o.t, o])).values()].slice(0, 2), B = [guide(S, names.map(o => [o.t, km(o.d)]))]; if (left.length && r.width > 9) B.unshift(guide(S, [[left[0].t, km(left[0].d)]], 'left'));
    if (gantry({ road: r, i, t: .5, x: (x + r.pts[i * 2 + 2]) / 2, z: (z + r.pts[i * 2 + 3]) / 2 }, B)) { spots.push([x, z]); made++; }
  }
}

// ---- metro: join the map's pieces of track into lines, put a station at every named stop, run trains
function chains(city) {
  if (city._chains) return city._chains; const L = city.metroLines.filter(l => l.pts.length > 1).map(l => ({ name: l.name, pts: [...l.pts], used: false })), out = [], end = (p, a) => { const n = p.length, q = a ? p[n - 1] : p[0], o = a ? p[Math.max(0, n - 3)] : p[Math.min(n - 1, 2)], d = Math.hypot(q.x - o.x, q.z - o.z) || 1; return [q, (q.x - o.x) / d, (q.z - o.z) / d]; };
  L.sort((a, b) => b.pts.length - a.pts.length);
  for (const l of L) { if (l.used) continue; l.used = true; let P = l.pts; for (let pass = 0; pass < 2; pass++) { for (;;) { const [q, dx, dz] = end(P, true); let best = null; for (const o of L) if (!o.used) for (const rev of [false, true]) { const a = rev ? o.pts.at(-1) : o.pts[0], b = rev ? o.pts.at(-2) : o.pts[1], d = Math.hypot(a.x - q.x, a.z - q.z), e = Math.hypot(b.x - a.x, b.z - a.z) || 1, f = ((b.x - a.x) * dx + (b.z - a.z) * dz) / e; if (d < 4 && f > .8 && (!best || f > best.f)) best = { o, rev, f }; } if (!best) break; best.o.used = true; P = P.concat((best.rev ? [...best.o.pts].reverse() : best.o.pts).slice(1)); } P = [...P].reverse(); } const s = new Float32Array(P.length); for (let i = 1; i < P.length; i++) s[i] = s[i - 1] + P[i].distanceTo(P[i - 1]); out.push({ name: l.name, pts: P, s, len: s.at(-1), stops: [] }); }
  return city._chains = out;
}
const on = (c, s) => { s = clamp(s, 0, c.len); let a = 0, b = c.s.length - 1; while (b - a > 1) { const m = a + b >> 1; if (c.s[m] <= s) a = m; else b = m; } const p = c.pts[a], q = c.pts[b], L = c.s[b] - c.s[a] || 1, t = (s - c.s[a]) / L; return { x: p.x + (q.x - p.x) * t, y: p.y + (q.y - p.y) * t, z: p.z + (q.z - p.z) * t, dx: (q.x - p.x) / L, dz: (q.z - p.z) / L }; };
const near = (c, x, z) => { let b = null; for (let i = 0; i < c.pts.length - 1; i++) { const p = c.pts[i], q = c.pts[i + 1], dx = q.x - p.x, dz = q.z - p.z, L2 = dx * dx + dz * dz || 1, t = clamp(((x - p.x) * dx + (z - p.z) * dz) / L2, 0, 1), d = Math.hypot(x - p.x - dx * t, z - p.z - dz * t); if (!b || d < b.d) b = { d, s: c.s[i] + (c.s[i + 1] - c.s[i]) * t, i }; } return b; };

function metro(city, Y, S, name, solid) {
  const C = chains(city), done = [], HUE = ['#2f6d8f', '#b5532d', '#3d7a58', '#7b4b8a', '#b08a2a', '#a33b4a'];
  city.stations.forEach(([title, sx, sz], idx) => {
    if (title === 'Gurgaon' || done.some(p => Math.hypot(p[0] - sx, p[1] - sz) < 130)) return; let best = null; for (const c of C) { const q = near(c, sx, sz); if (q.d < 70 && (!best || q.d < best.d)) best = { ...q, c }; } if (!best) return; done.push([sx, sz]);
    const dmrc = /Yellow/.test(best.c.name), L = dmrc ? 150 : 76, c = best.c, s0 = clamp(best.s, L / 2 + 2, Math.max(L / 2 + 2, c.len - L / 2 - 2)), o = on(c, s0), nx = -o.dz, nz = o.dx; let lo = 0, hi = 0;
    for (const l of C) { const q = near(l, o.x, o.z); if (q.d > 13) continue; const p = on(l, q.s); if (Math.abs(p.dx * o.dx + p.dz * o.dz) < .9) continue; const w = (p.x - o.x) * nx + (p.z - o.z) * nz; lo = Math.min(lo, w); hi = Math.max(hi, w); l.stops.push(q.s); }
    const half = (hi - lo) / 2 + 2.5, off = (hi + lo) / 2, PW = dmrc ? 4.6 : 3.4, K = Y.at(o.x, o.z), col = dmrc ? '#c9b33c' : HUE[idx % HUE.length], n = Math.round(L / 12.5), F = [];
    for (let i = 0; i <= n; i++) { const p = on(c, clamp(s0 - L / 2 + L * i / n, 0, c.len)), a = on(c, clamp(s0 - L / 2 + L * i / n - 6, 0, c.len)), b = on(c, clamp(s0 - L / 2 + L * i / n + 6, 0, c.len)), d = Math.hypot(b.x - a.x, b.z - a.z) || 1; F.push({ y: p.y, nx: -(b.z - a.z) / d, nz: (b.x - a.x) / d, x: p.x, z: p.z }); }
    const P = (f, w) => [f.x + f.nx * (off + w), f.z + f.nz * (off + w)]; let flyover = false; for (const f of F) for (const w of [-half - PW, 0, half + PW]) { const p = P(f, w); city._eachSeg(p[0], p[1], 0, (r, i, t, d) => { if (d < r.width / 2 + 1 && r.off[i] > .9) flyover = true; }); }
    const out0 = half + PW, out = out0, roof = dmrc ? [[out + 1.4, 4.6, 0], [out * .8, 7.0, 1], [out * .45, 8.6, 1], [0, 9.2, 1]] : [[out + .1, -1.3, 2], [out + 1.0, 1.4, 0], [out + 1.3, 3.9, 3], [out * .95, 6.5, 1], [out * .55, 8.1, 1], [0, 8.6, 1]], skin = [['#8f9596', FX.METAL], ['#c4c9c9', FX.METAL], [col, FX.METAL], ['#6f858c', FX.GLASS]];
    for (const f of F) for (const w of [-out0, -out0 / 2, 0, out0 / 2, out0]) { const p = P(f, w); city.eachBuildingNear(p[0], p[1], 6, b => { const R = city.ring(b), c0 = mid(R); if (b < city._mapCount && (city.buildingAt(p[0], p[1]) === b || Math.hypot(c0[0] - p[0], c0[1] - p[1]) < 6)) city.skip.add(b); }); }
    for (let i = 0; i < n; i++) {
      const f = F[i], g = F[i + 1], y0 = f.y, y1 = g.y, y = Math.min(y0, y1), strip = (w0, h0, w1, h1, ox, oy, k, fx = 0) => { const a = P(f, w0), b = P(g, w0), d = P(g, w1), e = P(f, w1); K.quad(a[0], y0 + h0, a[1], b[0], y1 + h0, b[1], d[0], y1 + h1, d[1], e[0], y0 + h1, e[1], f.nx * ox, oy, f.nz * ox, k, fx, 0, 12); };
      for (const s of [1, -1]) {
        strip(s * half, 1, s * out, 1, 0, 1, '#a39d92', FX.PAVER); strip(s * half, 1.02, s * (half + .5), 1.02, 0, 1, '#c9a92e'); strip(s * half, -1.2, s * half, 1, -s, 0, '#8d8a83'); strip(s * half, -1.2, s * out, -1.2, 0, -1, '#8d8a83'); if (dmrc) { strip(s * out, -1.4, s * out, 2.3, s, 0, '#cfcbc0'); strip(s * (out + .02), 1.7, s * (out + .02), 2.3, s, 0, col); }
        for (let k = 0; k < roof.length - 1; k++) { const [w0, h0] = roof[k], [w1, h1, m] = roof[k + 1], [cc, fx] = skin[dmrc ? 1 : roof[k][2]]; strip(s * w0, h0, s * w1, h1, s * (h1 - h0), Math.abs(w0 - w1) + .01, cc, fx); }
        if (dmrc) { const a = P(f, s * out), b = P(f, s * out * .45); K.box(a[0], y0 + 1, a[1], .4, 4.6, .4, f.nx, f.nz, '#a9aca9', FX.METAL); K.bar(a[0], y0 + 5.4, a[1], b[0], y0 + 8.3, b[1], .28, '#a9aca9'); }
        const lamp = P({ ...f, x: (f.x + g.x) / 2, z: (f.z + g.z) / 2 }, s * (half + PW * .5)); K.box(lamp[0], y0 + 5.6, lamp[1], .2, .08, 5, f.nx, f.nz, '#eef4ff', FX.LAMP, 1, true);
        solid({ ring: [P(f, s * half), P(g, s * half), P(g, s * out), P(f, s * out)], h: 2.2, bottom: y - 1.2, draw: false });
      }
      solid({ ring: [P(f, out), P(g, out), P(g, -out), P(f, -out)], h: 2.2, bottom: y + (dmrc ? 6.2 : 6.4), draw: false });
      if (!flyover && i >= n * .2 && i < n * .8) { solid({ ring: [P(f, out - .3), P(g, out - .3), P(g, .3 - out), P(f, .3 - out)], h: 4.5, bottom: y - 5.9, style: dmrc ? STYLE.PLAIN : STYLE.CURTAIN, seed: dmrc ? .1 : .5, type: 4, parapet: 0 }); const a = P(f, out - 1), b = P(f, 1 - out); K.bar(a[0], y0 - 6.3, a[1], b[0], y0 - 6.3, b[1], 1.1, '#b3aea3'); }
    }
    const m = F[n >> 1], face = dmrc ? 2.4 : 2.65, bw = dmrc ? 17 : 14, bh = bw / 7;
    for (const s of [1, -1]) { const p = P(m, s * (out + (dmrc ? .2 : 1.45))); K.box(p[0], m.y + (dmrc ? .38 - bh / 2 : face - bh / 2), p[1], bw + .3, bh + .2, .25, m.nz, -m.nx, '#54585a', 0, 1, true); S.put(p[0] + m.nx * s * .15, m.y + (dmrc ? .45 : face), p[1] + m.nz * s * .15, m.nx * s, m.nz * s, bw, bh, name(title.replace(/ (RMRG|Metro)? ?Station$/, '').replace('–', '-').toUpperCase(), dmrc ? '#c9b33c' : '#eef0ee', '#1c2226')); }
    if (flyover) return; // stairs: the first clear patch beyond the kerb on each side, joined by a bridge at concourse height
    for (const s of [1, -1]) for (const i of [n >> 1, (n >> 1) + 1, (n >> 1) - 1]) { const f = F[i]; if (!f) continue; let w = 0; for (let q = out + 3; q < out + 34; q += 1.5) { const ok = [[-3, -7], [3, -7], [-3, 7], [3, 7], [0, 0], [-3, 0], [3, 0]].every(([a, b]) => { const p = P(f, s * (q + a)), X = p[0] + f.nz * b, Z = p[1] - f.nx * b; return !roadHit(city, X, Z) && !city.isCut(X, Z) && city.buildingAt(X, Z) < 0; }); if (ok) { w = q; break; } } if (!w) continue;
      const p = P(f, s * w), g = city.ground(p[0], p[1]), top = f.y - 1.5; solid({ ring: box(p[0], p[1], f.nx, f.nz, 5, 13), h: top - g, style: STYLE.CURTAIN, type: 4, seed: .5, parapet: .3 }); K.box(p[0], top + .2, p[1], 5.8, .35, 13.8, f.nx, f.nz, '#a9aca9', FX.METAL); K.box(p[0] + f.nz * 7, g + 2.7, p[1] - f.nx * 7, 5.2, .7, 1.4, f.nx, f.nz, col, 0, 1, true);
      if (w - out > 3.5) { const a = P(f, s * (out - .4)), b = P(f, s * (w - 2.4)), M = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]; solid({ ring: box(M[0], M[1], f.nx, f.nz, w - out - 2, 4), h: 3.2, bottom: f.y - 5.2, style: STYLE.CURTAIN, type: 4, seed: .5, parapet: 0 }); } break; }
  });
}
const roadHit = (city, x, z) => city._onRoad(x, z, -1, -1, .8);

function trains(city) {
  const C = chains(city).filter(c => c.len > 900), mat = city.materials.detail, group = new THREE.Group(), car = (L, band) => {
    const K = new Kit(), w = 1.42, sil = '#b9bec0'; for (const s of [1, -1]) { const q = (x0, x1, y0, y1, c, fx) => K.quad(s * w, y0, x0, s * w, y0, x1, s * w, y1, x1, s * w, y1, x0, s, 0, 0, c, fx, 0, 1); q(-L / 2, L / 2, .35, 1.5, sil, FX.METAL); q(-L / 2, L / 2, 2.55, 3.3, sil, FX.METAL); q(-L / 2, L / 2, 1.28, 1.5, band); q(-L / 2, L / 2, 1.5, 2.55, '#2c3a42', FX.GLASS); for (let k = 0; k < 4; k++) { const z = (k - 1.5) * L / 4; K.quad(s * (w + .01), 1.6, z - 1.1 - .9, s * (w + .01), 1.6, z + 1.1 - .9, s * (w + .01), 2.45, z + 1.1 - .9, s * (w + .01), 2.45, z - 1.1 - .9, s, 0, 0, '#ffe9c0', FX.LIT); for (const o of [.45, 1.25]) K.box(s * w, .4, z + o + .6, .05, 2.8, .7, 1, 0, '#cdd1d2', FX.METAL); } K.quad(s * w, 3.3, -L / 2, s * w, 3.3, L / 2, s * .9, 3.75, L / 2, s * .9, 3.75, -L / 2, s, 1, 0, sil, FX.METAL); K.quad(-w, .35, s * L / 2, w, .35, s * L / 2, w, 3.3, s * L / 2, -w, 3.3, s * L / 2, 0, 0, s, band); K.quad(-w + .2, 1.6, s * (L / 2 + .03), w - .2, 1.6, s * (L / 2 + .03), w - .2, 3, s * (L / 2 + .03), -w + .2, 3, s * (L / 2 + .03), 0, 0, s, '#1b2226', FX.GLASS); for (const e of [1, -1]) K.box(e * 1, .7, s * (L / 2 + .02), .3, .2, .06, 1, 0, '#fff4d8', FX.LAMP); }
    K.quad(-.9, 3.75, -L / 2, .9, 3.75, -L / 2, .9, 3.75, L / 2, -.9, 3.75, L / 2, 0, 1, 0, '#9aa0a2', FX.METAL); K.box(0, 3.75, 0, 1.6, .35, L * .5, 1, 0, '#8a9092'); K.box(0, -.1, 0, 2.2, .5, L * .9, 1, 0, '#33373a'); return K.mesh(mat).geometry;
  };
  const kinds = [[/Yellow/, 21.8, 8, '#d9b62c'], [/Rapid/, 19.6, 3, '#1f5fa8']], runs = [];
  for (const [re, L, n, band] of kinds) { const list = C.filter(c => re.test(c.name)), R = []; for (const c of list) { const st = [...new Set(c.stops.map(s => Math.round(s)))].sort((a, b) => a - b), len = L * n, a = len / 2 + 1, b = c.len - len / 2 - 1; if (b - a < 300) continue; const S = [a, ...st.filter(s => s > a + 60 && s < b - 60), b], T = [0]; for (let i = 1; i < S.length; i++) T.push(T[i - 1] + (S[i] - S[i - 1]) / 15 + 9 + 14); const k = Math.max(1, Math.round(c.len / 2600)); for (let i = 0; i < k; i++) R.push({ c, S, T, L, n, phase: i / k * 2 * T.at(-1) }); } if (!R.length) continue; const m = new THREE.InstancedMesh(car(L - .5, band), mat, R.length * n); m.frustumCulled = false; m.castShadow = city.opts.shadows; group.add(m); runs.push([m, R]); }
  if (!runs.length) return; city.group.add(group); const M = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(0, 0, 0, 'YXZ'), P = new THREE.Vector3(), one = new THREE.Vector3(1, 1, 1);
  city._ticks.push(() => { const now = performance.now() / 1000; for (const [m, R] of runs) { R.forEach((r, k) => { const D = r.T.at(-1); let t = (now + r.phase) % (2 * D); if (t > D) t = 2 * D - t; let i = 0; while (i < r.T.length - 2 && r.T[i + 1] < t) i++; const f = clamp((t - r.T[i] - 7) / (r.T[i + 1] - r.T[i] - 14), 0, 1), s = r.S[i] + (r.S[i + 1] - r.S[i]) * f * f * (3 - 2 * f); for (let j = 0; j < r.n; j++) { const u = s + (j - (r.n - 1) / 2) * r.L, a = on(r.c, u - r.L * .35), b = on(r.c, u + r.L * .35), d = Math.hypot(b.x - a.x, b.z - a.z) || 1; e.set(-Math.atan2(b.y - a.y, d), Math.atan2(b.x - a.x, b.z - a.z), 0); m.setMatrixAt(k * r.n + j, M.compose(P.set((a.x + b.x) / 2, (a.y + b.y) / 2 + .05, (a.z + b.z) / 2), q.setFromEuler(e), one)); } }); m.instanceMatrix.needsUpdate = true; } });
}
