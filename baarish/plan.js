// What the player can build, what it costs, and which grid cells it touches. No drawing here.
import { N, DX, HALF, cellOf, cellMid } from './sim.js';

// toy: only offered in free rain. In the four storms neither ever earned its price, and a tool that never pays is a trap.
export const TOOLS = {
  pump: { name: 'Pump', cost: 6, points: 2, q: 5, reach: 900, hint: 'Lifts water out and puts it somewhere else. Somewhere else has opinions.', steps: ['Click where the water collects.', 'Now click where it should go.'] },
  nallah: { name: 'Nallah', toy: true, cost: 1, points: 2, reach: 1800, hint: 'An open drain. Water only runs downhill, so draw it downhill. Digging against the slope costs extra.', steps: ['Click the high end.', 'Now click the low end.'] },
  johad: { name: 'Johad', cost: 8, points: 1, r: 110, deep: 7, hint: 'A pond, like the ones that used to be here. Needs open land.', steps: ['Click open land the water already passes through.'] },
  hump: { name: 'Speed breaker', cost: 4, points: 1, r: 60, lip: .35, hint: 'Raises the mouth of an underpass by 35 cm. The one thing this city has always known how to build.', steps: ['Click an underpass.'] },
  bund: { name: 'Bund', toy: true, cost: 1.2, points: 2, reach: 600, high: 5, hint: 'An earth wall. Put it across a stream, not along it.', steps: ['Click one end.', 'Now click the other end.'] },
  soak: { name: 'Soak park', cost: 3, points: 1, r: 250, hint: 'Dig up the tiles and let the soil drink, road edges included. Good early in a storm, full later.', steps: ['Click anywhere that is not solid buildings.'] },
};

const line = (a, b, fn) => { const L = Math.hypot(b[0] - a[0], b[1] - a[1]), n = Math.max(1, Math.ceil(L / 3)); let p = null; for (let t = 0; t <= n; t++) { const x = a[0] + (b[0] - a[0]) * t / n, z = a[1] + (b[1] - a[1]) * t / n, i = cellOf(x), j = cellOf(z); if (p && p[0] === i && p[1] === j) continue; if (p && p[0] !== i && p[1] !== j) fn(p[1] * N + i, t / n); fn(j * N + i, t / n); p = [i, j]; } };
const disc = (a, r, fn) => { for (let j = cellOf(a[1] - r); j <= cellOf(a[1] + r); j++) for (let i = cellOf(a[0] - r); i <= cellOf(a[0] + r); i++) if (Math.hypot(cellMid(i) - a[0], cellMid(j) - a[1]) < r) fn(j * N + i); };

/** Returns {ok, why, cost, work}. cost in crore. */
export function design(sim, type, pts, existing = []) {
  const T = TOOLS[type], [a, b] = pts, cells = [], no = (why, cost = 0) => ({ ok: false, why, cost }), G = sim.ground;
  for (const p of pts) if (Math.max(Math.abs(p[0]), Math.abs(p[1])) > HALF - 60) return no('Too close to the edge of the map.');
  if (T.points === 2) {
    if (!b) return no('');
    const L = Math.hypot(b[0] - a[0], b[1] - a[1]); if (L < 30) return no('Too short.'); if (L > T.reach) return no(`Too long. The limit is ${T.reach} m.`);
    if (type === 'pump') {
      if (existing.filter(w => w.type === 'pump').length > 11) return no('No more pumps.');
      const near = sim.sumps.filter(q => Math.hypot(q.x - a[0], q.z - a[1]) < 90).sort((p, q) => Math.hypot(p.x - a[0], p.z - a[1]) - Math.hypot(q.x - a[0], q.z - a[1]))[0], taken = new Set(existing.flatMap(w => w.sumps || []));
      const sumps = near ? sim.sumps.filter(q => q.tube === near.tube && Math.hypot(q.x - a[0], q.z - a[1]) < 420).map(q => q.k) : [cellOf(a[1]) * N + cellOf(a[0])]; if (sumps.every(k => taken.has(k))) return no('There is already a pump here.');
      const o = cellOf(b[1]) * N + cellOf(b[0]); if (sim.trench[o]) return no('Pumping one underpass into another is a tradition, not a plan.');
      return { ok: true, cost: T.cost, work: { type, a, b, q: T.q, sumps, out: sumps.map((_, i) => o + (i % 3) + (i / 3 | 0) * N) } };
    }
    if (type === 'nallah') {
      let inv = 1e9, dig = 0, n = 0, top = 0, under = false; // starting in an underpass makes it a deep covered drain
      line(a, b, k => { const g = G[k]; if (sim.trench[k]) { inv = Math.min(inv, sim.bed0[k * 4]); under = true; cells.push({ k, y: sim.bed0[k * 4], g }); return; } inv = Math.min(inv, g - 2); dig += g - inv; top = Math.max(top, g - inv); n++; cells.push({ k, y: inv, g }); });
      const deep = dig / Math.max(1, n), cost = Math.max(1, Math.round(L / 100 * T.cost * (1 + Math.max(0, deep - 2.6) * .4) * 2) / 2);
      if (top > 9) return no('That would be a tunnel. Try a route that goes downhill.', cost);
      return { ok: true, cost, top, work: { type, a, b, cells, under } };
    }
    let lo = 1e9, bad = 0; line(a, b, k => { lo = Math.min(lo, G[k]); if (sim.trench[k]) bad++; });
    if (bad) return no('A wall inside an underpass is just a closed underpass.');
    const crest = lo + T.high; let dam = 0; line(a, b, k => { if (crest > G[k] + .1) { cells.push({ k, y: crest }); dam++; } });
    return { ok: true, cost: Math.max(1, Math.round(L / 100 * T.cost * 2) / 2), work: { type, a, b, cells, crest } };
  }
  if (type === 'hump') {
    let best = null; for (let j = cellOf(a[1] - 90); j <= cellOf(a[1] + 90); j++) for (let i = cellOf(a[0] - 90); i <= cellOf(a[0] + 90); i++) { const k = j * N + i, d = Math.hypot(cellMid(i) - a[0], cellMid(j) - a[1]); if (sim.trench[k] && (!best || d < best.d)) best = { d, k }; }
    if (!best) return no('Speed breakers go at the mouth of an underpass. There is none here.'); const t = sim.tube[best.k]; if (existing.some(w => w.tube === t)) return no('Two speed breakers in a row? Tempting, but no.');
    const X = cellMid(best.k % N), Z = cellMid(best.k / N | 0); for (let k = 0; k < N * N; k++) if (sim.tube[k] === t) cells.push({ k }); return { ok: true, cost: T.cost, work: { type, a: [X, Z], cells, tube: t, lip: T.lip } };
  }
  let lo = 1e9, hi = -1e9, n = 0, built = 0, tr = 0, wet = 0, road = 0; disc(a, T.r, k => { lo = Math.min(lo, G[k]); hi = Math.max(hi, G[k]); n++; built += 1 - sim.bed0[k * 4 + 1]; tr += sim.trench[k]; road += sim.flag[k * 4 + 1] / 255; });
  if (type === 'johad') {
    if (tr) return no('There is an underpass here.');
    if (built / n > .025) return no('Somebody lives here. A johad needs open land.'); if (road / n > .05) return no('There is a main road here.'); if (hi - lo > 18) return no('Too steep for a pond.');
    if (existing.some(w => w.type === 'johad' && Math.hypot(w.a[0] - a[0], w.a[1] - a[1]) < T.r * 2)) return no('There is already a johad here.');
    disc(a, T.r, k => cells.push({ k, y: lo - T.deep })); return { ok: true, cost: T.cost, work: { type, a, r: T.r, cells, floor: lo - T.deep } };
  }
  if (built / n > .55) return no('This is all buildings. There is nothing to dig up.');
  if (existing.some(w => w.type === 'soak' && Math.hypot(w.a[0] - a[0], w.a[1] - a[1]) < T.r * 1.5)) return no('Already soaking here.');
  disc(a, T.r, k => { if (!sim.trench[k]) cells.push({ k }); }); return { ok: true, cost: T.cost, work: { type, a, r: T.r, cells } };
}
