// A kite's day: two chicks in a nest over Cyber City, food on the rooftops, crows, and glass-coated string.
// Rules only, nothing drawn here, so the robot can play it too.
import { hash } from '../lib/city.js';
import { G, FULL } from './flight.js';
const clamp = (v, a, b) => v < a ? a : v > b ? b : v, D3 = (a, b) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
export const FOOD = [['samosa', 'Hey! That was my samosa!'], ['fish pakora', 'The fish! It took the fish!'], ['seekh kebab', 'Arre, cheel! Not the kebab!'], ['jalebi', 'My jalebi! Come back!'], ['chicken tikka', 'Who left the tikka uncovered?'], ['paneer pakora', 'Mummy, the cheel took my pakora!'], ['aloo paratha', 'Oye! That paratha had butter on it!'], ['momos', 'My momos! And the chutney!']];
export const SIGHTS = [['Cyber Hub', 2066, -3859], ['Gateway Tower', 2223, -4230], ['Ambience Mall', 2866, -4889], ['the MG Road malls', 1490, -2220], ['IFFCO Chowk', 482, -1366], ['Leisure Valley', -114, -1063], ['Signature Tower Chowk', -924, -737], ['Millennium City Centre', 505, 73], ['the golf course', 3809, 469], ['Golf Course Road', 3175, 1477], ['Sikanderpur station', 2496, -2358], ['Sadar Bazar', -3767, -115], ['Kingdom of Dreams', 118, -896], ['the Biodiversity Park', 2438, 3114], ['the old railway station', -5400, -3223], ['Udyog Vihar', 1296, -4460], ['Galleria Market', 1405, -793], ['Hong Kong Bazaar', 2254, 4330], ['the Aravalli ridge', 4820, 1000]];
export const PATANG = ['#e0246e', '#f2b01e', '#1e9a5a', '#1590c6', '#f4efe2', '#7b3fb0', '#ee5a24', '#111111'];
const DAILY = 3;
// Places of worship on the map: no rooftop food within 300 m of one.
const QUIET = [[-5278, -746], [-5002, -1915], [-3888, 1611], [-3853, 1490], [-3624, -2037], [-3591, -2018], [-3483, -120], [-3167, -6095], [-2630, -1525], [-2314, 2309], [-1878, 531], [-1188, -5350], [-973, 654], [-907, -5075], [-889, 626], [-678, 4886], [-471, 2112], [-281, 479], [-264, 3562], [-119, 3666], [421, -3156], [1090, -2606], [1096, -2578], [2143, 700], [2535, -3673], [2548, -2028], [2875, -2593], [3300, 3893], [3571, -3804], [3978, -5853], [4056, 3689], [4910, -5427], [4975, -2324], [5323, -5439], [5507, -5216]];

export class Story {
  constructor(city, air, solids, f, save = {}) {
    Object.assign(this, { city, air, solids, f }); this.events = []; this.t = 0; this.carry = null; this.day = save.day || 1; this.fed = 0; this.total = save.total || 0; this.papers = save.papers || 0; this.seen = new Set(save.seen || []); this.fledged = !!save.fledged; this.best = { high: 0, soar: 0, dive: 0, ...save.best };
    this.soar = 0; this.combo = 0; this.near = null; this.sore = 0; this.scared = save.scared || 0; this.cool = 0; this.stay = 0; this.hurt = 0; this.night = false; this.reach = 0; this.nestD = 999; this.nearD = 1e9;
    this._nest(); this._food(); this._patangs(); this._crows(); this.sight = null;
  }
  save() { return { day: this.day, total: this.total, papers: this.papers, seen: [...this.seen], fledged: this.fledged, best: this.best, scared: this.scared }; }
  say(type, o = {}) { this.events.push({ type, ...o }); }
  _nest() { // on a phone mast on the tallest roof by Cyber Hub: high, windy, and a short glide from the first thermal
    const c = this.city, B = c.b; let best = null, bs = -1e9; c.eachBuildingNear(2010, -3700, 420, i => { const s = B.start[i], n = B.start[i + 1] - s; let x = 0, z = 0; for (let k = s; k < s + n; k++) { x += B.xz[k * 2] / n; z += B.xz[k * 2 + 1] / n; } if (c.buildingAt(x, z) !== i) return; const q = Math.min(B.h[i], 82) - Math.hypot(x - 2060, z + 3680) * .06; if (q > bs) { bs = q; best = { x, z, i }; } });
    const y = best ? c.top(best.i) : c.ground(2010, -3700); best ||= { x: 2010, z: -3700 }; this.nest = { x: best.x, z: best.z, roof: y, y: y + 11, r: 1.5 }; this.solids.perches.push({ x: best.x, z: best.z, y: y + 11, r: 1.5, kind: 'nest' });
  }
  _roof(x, z, R, min, max, area) { // a flat roof big enough for a party
    const c = this.city, B = c.b; let best = null, bs = 0; c.eachBuildingNear(x, z, R, i => {
      const h = B.h[i]; if (h < min || h > max || c._solid?.has(i)) return; const s = B.start[i], n = B.start[i + 1] - s; let ax = 0, az = 0, a = 0; for (let k = 0; k < n; k++) { const p = (s + k) * 2, q = (s + (k + 1) % n) * 2; ax += B.xz[p] / n; az += B.xz[p + 1] / n; a += (B.xz[p] * B.xz[q + 1] - B.xz[q] * B.xz[p + 1]) / 2; } a = Math.abs(a); if (a < area || a > 2600) return;
      let ok = true; for (let k = 0; k < 8 && ok; k++) { const t = k * Math.PI / 4; if (c.buildingAt(ax + Math.cos(t) * 4.2, az + Math.sin(t) * 4.2) !== i) ok = false; } if (!ok) return;
      let open = 0; for (let k = 0; k < 8; k++) { const t = k * Math.PI / 4; let q = true; for (const d of [12, 22, 34]) if (this.solids.blocked(ax + Math.cos(t) * d, c.top(i) + 2 + d * .18, az + Math.sin(t) * d, .5)) q = false; if (q) open++; } if (open < 5) return; const q = open + Math.min(a, 700) / 400 + hash(i) * 2 - Math.hypot(ax - x, az - z) / R; if (q > bs) { bs = q; best = { x: ax, z: az, y: c.top(i), i }; }
    }); return best;
  }
  _food() {
    this.food = []; const put = (x, z, R = 190) => { if (this.food.some(o => Math.hypot(o.x - x, o.z - z) < 420)) return; const r = this._roof(x, z, R, 5, 24, 130); if (!r || QUIET.some(q => Math.hypot(q[0] - r.x, q[1] - r.z) < 300) || this.food.some(o => Math.hypot(o.x - r.x, o.z - r.z) < 330)) return; const k = this.food.length; this.food.push({ x: r.x, y: r.y + .95, z: r.z, kind: k % FOOD.length, ready: 0, a: hash(k + 40) * 6.28, id: k, plume: this.air.plume(r.x, r.z, r.y) }); };
    for (const [x, z] of [[1760, -3340], [1560, -3150], [2010, -2800], [2520, -3300], [1500, -2650], [2260, -1900], [1560, -1450], [3200, -3300]]) put(x, z, 260); for (let k = 0; k < 400 && this.food.length < 46; k++) put((hash(k * 2.1) - .5) * 10200, (hash(k * 3.7 + 9) - .5) * 10200);
  }
  _patangs() {
    this.patangs = []; const W = this.air.wind, wl = Math.hypot(W.x, W.z), add = (x, z) => { const r = this._roof(x, z, 120, 5, 22, 60); if (!r || this.patangs.some(p => Math.hypot(p.x - r.x, p.z - r.z) < 45)) return; const k = this.patangs.length, L = 34 + hash(k + 60) * 46, H = 26 + hash(k + 70) * 48, a = Math.atan2(W.z, W.x) + (hash(k + 80) - .5) * .9; this.patangs.push({ x: r.x, y: r.y + 1.4, z: r.z, dx: Math.cos(a) * L, dz: Math.sin(a) * L, H, col: k % PATANG.length, ph: hash(k) * 60, state: 'fly', t: 0, kx: 0, ky: 0, kz: 0, id: k }); };
    const hubs = [[1650, -3050], [2650, -3000]]; for (let k = 0; k < 90 && hubs.length < 15; k++) { const x = (hash(k + 500) - .5) * 10000, z = (hash(k + 700) - .5) * 10000; if (this.city.landAt(x, z) === 1 && !hubs.some(h => Math.hypot(h[0] - x, h[1] - z) < 1300)) hubs.push([x, z]); }
    for (const [x, z] of hubs) for (let k = 0; k < 9; k++) add(x + (hash(k + x) - .5) * 420, z + (hash(k + z + 3) - .5) * 420); for (const p of this.patangs) this._fly(p, 0);
  }
  _fly(p, t) { const w = t + p.ph; if (p.state === 'fly') { p.kx = p.x + p.dx + Math.sin(w * .7) * 5 + Math.sin(w * 2.3) * 1.2; p.kz = p.z + p.dz + Math.cos(w * .55) * 5; p.ky = p.y + p.H + Math.sin(w * .9) * 3.5; p.lean = Math.cos(w * .7) * .5; } }
  /** Where the string of a paper kite is, u from 0 at the roof to 1 at the paper. */
  string(p, u, o) { const s = u * (1 - u) * 4; o.x = p.x + (p.kx - p.x) * u; o.z = p.z + (p.kz - p.z) * u; o.y = p.y + (p.ky - p.y) * u - s * p.H * .11; return o; }
  _crows() { this.crows = Array.from({ length: 6 }, (_, i) => ({ i, x: 0, y: -99, z: 0, vx: 0, vy: 0, vz: 0, mode: 'home', t: hash(i) * 9, hd: 0, bk: 0, home: null, hit: 0 })); this.mob = 0; }
  update(dt, input) {
    const f = this.f, p = f.p; this.t += dt; this.cool -= dt; this.hurt -= dt; const g = this.city.ground(p.x, p.z), h = p.y - g; f.weight = this.carry ? this.carry.what === 'food' ? .5 : .25 : 0;
    // records, for those who only want to fly
    if (f.perched || f.flapping > .3) { if (this.soar > 60 && this.soar > this.best.soar) { this.best.soar = this.soar; this.say('best', { what: 'soar', v: this.soar }); } this.soar = 0; } else this.soar += dt;
    if (h > this.best.high) { this.best.high = h; } const down = -f.v.y; if (down > 6 && f.V > this.best.dive) this.best.dive = f.V;
    if (f.perched) { f.cap = Math.min(FULL, f.cap + FULL / 11 * dt); } else f.cap = Math.min(FULL, f.cap + FULL / 240 * dt);
    if ((this._sn = (this._sn || 0) + 1) % 30 === 0) { for (let i = 0; i < SIGHTS.length; i++) if (!this.seen.has(i) && Math.hypot(SIGHTS[i][1] - p.x, SIGHTS[i][2] - p.z) < 190 && h < 260) { this.seen.add(i); this.say('sight', { name: SIGHTS[i][0], n: this.seen.size, of: SIGHTS.length }); } }
    this._eat(dt, h); this._home(dt); this._strings(dt); this._mob(dt, h);
  }
  _eat(dt) {
    const f = this.f, p = f.p; let best = null, bd = 1e9; this.reach = 0;
    for (const o of this.food) { o.plume.on = this.carry || o.ready > this.t ? 1 : .2; if (o.ready > this.t) continue; // the kitchen's hot air should help you leave, not blow you off the plate
      const d = Math.hypot(o.x - p.x, o.z - p.z); if (d < bd) { bd = d; best = o; } } this.near = best; this.nearD = bd; if (!best || this.carry) return;
    const dy = p.y - best.y; if (bd < 26 && dy < 14 && dy > -4) this.reach = clamp(1.4 - bd / 22, 0, 1);
    if (bd < 4.4 && dy > -1.5 && dy < 5.2) { this.carry = { what: 'food', kind: best.kind }; best.ready = this.t + 100; this.say('grab', { food: FOOD[best.kind][0], shout: FOOD[best.kind][1], at: best }); this._rouse(best); if (f.perched) { f.perched = null; f.v.y = 5; } }
  }
  _home(dt) {
    const f = this.f, p = f.p, N = this.nest, d = Math.hypot(N.x - p.x, N.z - p.z), dy = p.y - N.y; this.nestD = Math.hypot(d, dy); if (f.perched !== 'nest') { this.stay = 0; if (this.nestD > 16) this.armed = true; }
    const want = this.carry || (this.night && f.V < 16); if (this.armed && !f.perched && ((want && this.nestD < 6.5) || (this.nestD < 3.4 && f.V < 13))) { this.armed = false; f.perched = 'nest'; f.perchT = 0; f.v.x = f.v.y = f.v.z = 0; this.from = { x: p.x, y: p.y, z: p.z, t: 0 }; this.say('nest'); }
    if (f.perched === 'nest') {
      if (this.from) { const o = this.from; o.t += dt * 1.8; const k = Math.min(1, o.t), e = k * k * (3 - 2 * k), a = f.heading; p.x = o.x + (N.x + .95 * Math.sin(a + 2.6) - o.x) * e; p.z = o.z + (N.z - .95 * Math.cos(a + 2.6) - o.z) * e; p.y = o.y + (N.y + .5 - o.y) * e + Math.sin(k * Math.PI) * .9; if (k >= 1) this.from = null; }
      this.stay += dt; if (this.carry && this.stay > .8) {
        const c = this.carry; this.carry = null; if (c.what === 'patang') { this.papers++; this.say('paper', { n: this.papers }); }
        else { this.fed++; this.total++; this.mob = 0; this.say('feed', { n: this.fed, of: DAILY, food: FOOD[c.kind][0] }); if (this.fed === DAILY) this.say('full', { day: this.day }); if (this.total >= DAILY * 3 && !this.fledged) { this.fledged = true; this.say('fledge'); } }
      }
      if (this.night && this.stay > 2.4 && !this.slept) { this.slept = true; this.say('sleep', { day: this.day, fed: this.fed }); }
    }
  }
  /** Morning: called once the sleep fade is dark. */
  wake() { this.day++; this.fed = 0; this.slept = false; this.night = false; this.f.cap = this.f.strength = FULL; for (const o of this.food) o.ready = 0; this.say('morning', { day: this.day }); }
  _strings(dt) {
    const f = this.f, p = f.p, o = this._o ||= {};
    for (const k of this.patangs) {
      if (k.state === 'gone') { if ((k.t -= dt) < 0) { k.state = 'fly'; k.col = (k.col + 3) % PATANG.length; } continue; }
      const d = Math.hypot(k.x + k.dx * .5 - p.x, k.z + k.dz * .5 - p.z); if (d > 900) continue;
      if (k.state === 'loose') { k.t -= dt; k.kx += this.air.wind.x * 1.6 * dt + Math.sin(this.t * 2 + k.ph) * dt * 2; k.kz += this.air.wind.z * 1.6 * dt; k.ky -= dt * (1.3 + Math.sin(this.t * 3 + k.ph)); k.lean = Math.sin(this.t * 2.4 + k.ph); if (k.t < 0 || k.ky < this.city.ground(k.kx, k.kz) + 1) { k.state = 'gone'; k.t = 45; continue; } } else this._fly(k, this.t);
      if (d > 120 || f.perched) continue;
      if (!this.carry && Math.hypot(k.kx - p.x, k.ky - p.y, k.kz - p.z) < 3.1) { k.state = 'gone'; k.t = 60; this.carry = { what: 'patang', col: k.col }; this.say('snatch', { col: k.col }); continue; }
      if (k.state !== 'fly' || this.hurt > 0 || p.y < k.y - 1 || p.y > k.ky + 1) continue; let ax = k.x, ay = k.y, az = k.z, hit = false;
      for (let i = 1; i <= 10 && !hit; i++) { this.string(k, i / 10, o); const dx = o.x - ax, dy = o.y - ay, dz = o.z - az, u = clamp(((p.x - ax) * dx + (p.y - ay) * dy + (p.z - az) * dz) / (dx * dx + dy * dy + dz * dz), 0, 1); hit = Math.hypot(ax + dx * u - p.x, ay + dy * u - p.y, az + dz * u - p.z) < .95; ax = o.x; ay = o.y; az = o.z; }
      if (hit) { k.state = 'loose'; k.t = 25; this.hurt = 4; f.cap = Math.max(230, f.cap * .55); f.strength = Math.min(f.strength, f.cap); f.stun = .9; this.say('cut'); }
    }
  }
  _rouse(o) { this.mob = 30; this.pecks = 0; this.sore = this.t + 3; const f = this.f; for (const c of this.crows) { const a = c.i * 1.05 + this.t; c.mode = 'chase'; c.t = .6 + c.i * .55; c.x = o.x + Math.cos(a) * (26 + c.i * 7); c.z = o.z + Math.sin(a) * (26 + c.i * 7); c.y = o.y + 6 + c.i * 2; c.vx = f.v.x * .4; c.vz = f.v.z * .4; c.vy = 1; } this.say('crows'); }
  _mob(dt, h) {
    const f = this.f, p = f.p; if (this.mob > 0) { this.mob -= dt; if (!this.carry || this.carry.what !== 'food' || f.perched === 'nest') this.mob = 0; if (this.mob <= 0) { this.mob = 0; for (const c of this.crows) if (c.mode === 'chase') { c.mode = 'flee'; c.t = 6; } if (this.carry) this.say('shaken'); } }
    const N = this.near; let close = 0;
    for (const c of this.crows) {
      let tx, ty, tz, top = 9; const d = Math.hypot(p.x - c.x, p.y - c.y, p.z - c.z);
      if (c.mode === 'home') { // idling round the nearest meal
        if (!N) continue; if (c.home !== N) { if (d > 130 || c.home === null) { c.home = N; c.x = N.x + Math.cos(c.i) * 20; c.z = N.z + Math.sin(c.i) * 20; c.y = N.y + 9; } else if (c.home && this.nearD < 500) c.home = N; } const H = c.home || N, w = this.t * .5 + c.i * 1.05, r = 15 + 5 * Math.sin(this.t * .2 + c.i * 2); tx = H.x + Math.cos(w) * r; tz = H.z + Math.sin(w) * r; ty = H.y + 9 + 3 * Math.sin(this.t * .4 + c.i); top = 8.5;
      } else if (c.mode === 'chase') { c.t -= dt; const q = c.t > 0 ? 1 : 0, a = c.i * 1.9 + this.t * .9; tx = p.x + f.v.x * .35 + Math.cos(a) * (q * 14 + 1); tz = p.z + f.v.z * .35 + Math.sin(a) * (q * 14 + 1); ty = p.y + 1.2 + q * 5 + Math.sin(this.t * 2 + c.i); top = 12.8; if (h > 190) top = 8; if (d > 170) { c.mode = 'flee'; c.t = 5; } if (d < 40) close++; }
      else { c.t -= dt; const l = Math.hypot(c.x - p.x, c.z - p.z) || 1; tx = c.x + (c.x - p.x) / l * 40; tz = c.z + (c.z - p.z) / l * 40; ty = this.city.ground(c.x, c.z) + 25; top = 12; if (c.t < 0) { c.mode = 'home'; c.home = N; } }
      const ex = tx - c.x, ey = ty - c.y, ez = tz - c.z, l = Math.hypot(ex, ey, ez) || 1, v = Math.min(top, l * 1.4), k = 1 - Math.exp(-dt * 2.6); c.vx += (ex / l * v - c.vx) * k; c.vy += (clamp(ey / l * v, -9, 5.5) - c.vy) * k; c.vz += (ez / l * v - c.vz) * k; c.x += c.vx * dt; c.y += c.vy * dt; c.z += c.vz * dt;
      const fl = this.city.ground(c.x, c.z) + 3; if (c.y < fl) c.y = fl; if (this.solids.city.buildingAt(c.x, c.z) >= 0) { const T = this.city.top(this.city.buildingAt(c.x, c.z)) + 2; if (c.y < T && T - c.y < 60) c.y += Math.min(T - c.y, 14 * dt); }
      const hd = Math.atan2(c.vx, -c.vz); c.bk = clamp(Math.atan2(Math.sin(hd - c.hd), Math.cos(hd - c.hd)) / dt * .25, -.9, .9) * .2 + c.bk * .8; c.hd = hd; c.d = d;
      if (d < 2.4 && c.mode !== 'flee' && !f.perched) { // a diving kite wins, a slow one gets pecked
        const rel = Math.hypot(f.v.x - c.vx, f.v.y - c.vy, f.v.z - c.vz); if (f.V > 19 && rel > 9) { c.mode = 'flee'; c.t = 9; this.scared++; this.say('scare', { n: this.scared, at: c }); } else if (c.mode === 'chase' && c.t <= 0 && this.t > this.sore) { c.t = 4; this.sore = this.t + 3.2; f.roll += (c.i % 2 ? 1 : -1) * 1.6; f.strength = Math.max(0, f.strength - 22); this.pecks++; this.say('peck', { n: this.pecks }); if (this.pecks >= 6 && this.carry) { this.carry = null; this.mob = 0; this.say('drop'); for (const q of this.crows) { q.mode = 'flee'; q.t = 5; } } }
      }
    }
    if (this.mob > 0 && !close && this.mob < 24) { this.mob = 0; this.say('shaken'); for (const c of this.crows) if (c.mode === 'chase') { c.mode = 'flee'; c.t = 3; } }
  }
}
