// What there is to do: lifts, places to find, stunts, speed cameras. No drawing except the people waiting.
import { roadHere } from './autopilot.js';
import { SAY } from './badmaash.js';
const dist = (a, b) => Math.hypot(a.x - b.x, a.z - b.z), pick = (l, r = Math.random()) => l[Math.min(l.length - 1, r * l.length | 0)];

// mood: care hates bumps, rush hates delay, jump loves air, honk loves the horn, wild loves broken rules
const RIDERS = [
  { id: 'aunty', name: 'Sharma aunty', look: 'sari', tint: '#b3305a', mood: 'care', ask: 'Beta, dheere. Thaile mein achaar sai.', to: ['Sadar Bazar', 'Sector 56', 'Galleria Market', 'Palam Vihar'], ok: 'Mhare chhore te badhiya chalave sai. Woh do baar fail hua.', bad: 'Achaar seat pe aa gya, beta.' },
  { id: 'intern', name: 'Intern, late', look: 'fold', tint: '#3f7fa6', mood: 'rush', ask: 'Standup chaar minute pehle shuru ho gya, bhai.', to: ['Cyber City', 'Cyber Hub', 'Udyog Vihar', 'Golf Course Road'], ok: 'Kisi ne bera koni laga. Ib tak agenda chaal rya sai.', bad: 'Koi na. Bol dunga net koni tha.' },
  { id: 'dada', name: 'Dadaji', look: 'turban', tint: '#e2dccb', mood: 'care', ask: 'Pehle yahan sab khet the. Chaal, dikhaun.', to: ['Jharsa', 'Wazirabad', 'Chakarpur', 'Sadar Bazar'], ok: 'Woh mall? Woh bhi khet tha.', bad: 'Isse badhiya toh mhari bailgaadi thi.' },
  { id: 'kid', name: 'Chintu, 9', look: 'kid', tint: '#e39a13', mood: 'jump', ask: 'Bhaiya, ek jump. Mummy koni yahan.', to: ['Sector 29', 'Leisure Valley', 'Ambience Mall', 'Nirvana Country'], ok: 'Kati mast! Mummy ne mat bataiyo.', bad: 'Aap toh Papa ki tarah chalao so.' },
  { id: 'caterer', name: 'Wedding caterer', look: 'fold', tint: '#d8d2c2', mood: 'care', ask: 'Chaar sau logon ka paneer sai. Hil rya sai ib bhi.', to: ['Sohna Road', 'Sector 56', 'Palam Vihar', 'Golf Course Road'], ok: 'Ek bhi tukda koni gira. Shaadi mein aaiyo.', bad: 'Ib isne paneer bhurji bol denge.' },
  { id: 'broker', name: 'Property broker', look: 'fold', tint: '#8f4a86', mood: 'rush', ask: 'Sirji, raaste mein bas ek flat. Loan ki tension koni.', to: ['Nirvana Country', 'Sector 56', 'Sohna Road', 'Hero Honda Chowk'], ok: 'Park-facing sai, sirji. Park aan aala sai.', bad: 'Client gya. Rate bhi badh gya.' },
  { id: 'nri', name: 'Cousin from New Jersey', look: 'fold', tint: '#4e7f52', mood: 'wild', ask: 'Do it like in the reels, yaar. I am recording.', to: ['Cyber Hub', 'Biodiversity Park', 'Sadar Bazar', 'Golf Course Road'], ok: 'Nobody in Edison will believe this. Ghana mast!', bad: 'I came nine thousand miles. My dad drives faster, yaar.' },
  { id: 'rider', name: 'Delivery rider, flat tyre', look: 'fold', tint: '#d8552a', mood: 'rush', ask: 'Das minute bole the. Saat gye.', to: ['Galleria Market', 'Millennium City Centre', 'Sector 29', 'Iffco Chowk'], ok: 'Paanch star, bhai. Manne chaar mile.', bad: 'Order cancel. Biryani khaavega?' },
  { id: 'groom', name: 'Groom, no horse', look: 'turban', tint: '#c8472e', mood: 'honk', ask: 'Ghodi ne mana kar diya. Ib tu hi ghodi sai. Shor macha!', to: ['Sohna Road', 'Leisure Valley', 'MG Road', 'Golf Course Road'], ok: 'Ghodi te badhiya. Ghodi toh kaatti thi.', bad: 'Itni chup baraat? Log ke kahenge?' },
];
const CAMS = [['Delhi-Gurugram Expressway', 1500, -3650, 80], ['Delhi-Gurugram Expressway', -400, -1000, 80], ['Delhi-Gurugram Expressway', -3300, 2300, 80], ['Golf Course Road', 3000, 1100, 60], ['Mehrauli Gurgaon Road', 1300, -2200, 60], ['Sohna Road', -2700, 3500, 60], ['Dwarka Expressway', -5000, -4500, 80], ['Golf Course Extension Road', 1500, 5300, 60]];
const SAVE = 'gurgaon-thar-1';

export class Game {
  constructor(world, car, places, nav, say, sound) {
    Object.assign(this, { w: world, car, places, nav, say, sound }); this.waiting = []; this.ride = null; this.t = 0; this.next = 4; this.miss = new Map(); this.combo = 0; this.comboT = 0; this.drift = 0; this.driftM = 0; this.wrong = 0; this.cool = {}; let s = {}; try { s = JSON.parse(localStorage.getItem(SAVE)) || {}; } catch { /* private window */ }
    const num = v => Number.isFinite(v) ? v : 0; this.s = { money: num(s.money), found: Array.isArray(s.found) ? s.found.filter(n => places.some(p => p.name === n)) : [], air: num(s.air), drift: num(s.drift), lifts: num(s.lifts), fines: num(s.fines), km: num(s.km), top: num(s.top), best: num(s.best), slips: num(s.slips) };
    this.cams = CAMS.map(([n, x, z, lim]) => { const q = world.city.nearestRoad(x, z, 900, r => r.name === n && Math.abs(r.off[r.n >> 1]) < 1); return q && { x: q.x, z: q.z, lim, name: n === 'Delhi-Gurugram Expressway' ? 'NH 48' : n }; }).filter(Boolean);
  }
  save() { try { localStorage.setItem(SAVE, JSON.stringify(this.s)); } catch { /* not important */ } }
  _once(k, s) { if ((this.cool[k] || 0) > this.t) return false; this.cool[k] = this.t + s; return true; }
  // ---- people who want a lift
  _offer() {
    const c = this.w.city, me = this.car, all = []; c._eachSeg(me.x, me.z, 520, (r, i, t, d) => { if (d > 110 && r.rank >= 2 && r.rank <= 6 && r.length > 60 && !r.off[i] && !r.off[i + 1]) all.push(r, i); }); if (!all.length) return;
    for (let n = 0; n < 12; n++) { const k = (Math.random() * all.length / 2 | 0) * 2, r = all[k], i = all[k + 1], dx = r.pts[i * 2 + 2] - r.pts[i * 2], dz = r.pts[i * 2 + 3] - r.pts[i * 2 + 1], L = Math.hypot(dx, dz) || 1, o = -(r.width / 2 + .9), x = r.pts[i * 2] - dz / L * o, z = r.pts[i * 2 + 1] + dx / L * o; if (c.collide(x, z, .8, 0) || this.w._onRoad(x, z, r, .3) || this.waiting.some(p => dist(p, { x, z }) < 160)) continue; const used = new Set(this.waiting.map(p => p.who.id)), free = RIDERS.filter(q => !used.has(q.id) && q.id !== this.lastWho), who = pick(free); this.waiting.push({ who, x, z, y: c.surface(x, z, c.ground(x, z) + 1).y, yaw: Math.atan2(-(r.pts[i * 2] - x), -(r.pts[i * 2 + 1] - z)) }); return; }
  }
  place(name) { return this.places.find(p => p.name === name); }
  _board(p) {
    const me = this.car, opts = p.who.to.map(n => this.place(n)).filter(q => q && dist(q, me) > 700).sort((a, b) => dist(a, me) - dist(b, me)), to = pick(opts.slice(0, 3)) || this.places.filter(q => dist(q, me) > 700).sort((a, b) => dist(a, me) - dist(b, me))[0]; this.waiting.splice(this.waiting.indexOf(p), 1); const path = this.nav.set(to.x, to.z, to.name, me), m = path ? path.length_m : dist(to, me) * 1.4; if (path) { to.gx = path.at(-1).x; to.gz = path.at(-1).z; }
    this.ride = { who: p.who, to, m, t: m / 10.5 + 25, total: m / 10.5 + 25, mood: .7, pay: Math.round((60 + m * .055) / 10) * 10, line: p.who.ask, lineT: 7, age: 0 }; this.lastWho = p.who.id; this.sound.chime(1, 2);
  }
  drop(quiet) { if (!this.ride) return; this.ride = null; this.nav.clear(); this.next = this.t + 5; if (!quiet) this.say('Yahin utaar diya. Aage apne aap jaavenge.', 'plain'); }
  _feel(kind, amount) { const r = this.ride; if (!r) return; const M = { care: { hit: -.22, air: -.2, brake: -.03 }, rush: { hit: -.08, miss: .04 }, jump: { air: .3, hit: -.04, miss: .08, drift: .15 }, honk: { horn: .05, hit: -.08 }, wild: { rule: .12, hit: -.08 } }[r.who.mood], d = (M[kind] || 0) * amount; if (!d) return; r.mood = Math.max(0, Math.min(1, r.mood + d)); if (Math.abs(d) > .1 && r.age > 6 && this._once('line', 5)) { r.line = pick(d > 0 ? { jump: ['Phir se! Phir se!', 'Ek aur!'], wild: ['Got it! Ek aur, ek aur!', 'Yo toh viral sai!'], honk: ['Aur zor te!', 'Ib laag ri sai shaadi.'] }[r.who.mood] || ['Badhiya, badhiya.'] : { care: ['Arre baap re.', 'Arre, dheere!', 'Manne utaar de yahin.'], rush: ['Ladan ka time koni!'], jump: ['Aah! Phir se?'] }[r.who.mood] || ['Dhyaan te!']); r.lineT = 3.5; } }
  // ---- called by the main loop
  event(e) {
    if (e.type === 'land' && e.air > .42) {
      const a = e.air, m = Math.round(e.dist); this._feel('air', Math.min(1.5, a)); if (a > this.s.air) this.s.air = a; if (this.b) this.b.airTime += a;
      if (e.ramp?.big) this.b?.hit('ramp', 150 + 5 * Math.min(80, m), `${m} m off the flyover`); else this.b?.hit('air', 130 * Math.min(3, a), `${a.toFixed(1)} s in the air`);
      if (a > .55) this.say(e.ramp && a > .8 ? `${a.toFixed(1)} s, ${m} m hawa mein. ${pick(SAY.ramp)}` : a > 1.4 ? `${a.toFixed(1)} s hawa mein. Airport pe bata do.` : `${a.toFixed(1)} s hawa mein`, a > 1.1 && !e.ramp ? 'big' : 'good');
    }
    if (e.type === 'hit') { const p = e.power; if (p > 2.5) { this._feel('hit', Math.min(1.6, p / 6)); this.combo = 0; if (e.what !== 'cow') this.b?.crash(); } if (e.what === 'cow') { if (p > 1.2 && this._once('cow', 6)) { this.b?.cow(); this.say('Aage gaay sai. Dheere chala.', 'plain'); } } else if (p > 5 && e.body && this._once('dent', 9)) this.say(pick(['Arre bhai!', '“Tanne bera sai mera baap kaun sai?”', 'Utar ke baat karenge. Aaj koni.', 'Yo dent pehle te tha.']), 'plain'); }
    if (e.type === 'smash') { if (e.what === 'cart') { this._feel('hit', .8); if (this._once('cart', 4)) this.say('Kisi ke phal the, bhai. ₹300.', 'plain'); this.s.money = Math.max(0, this.s.money - 300); } else if (e.what === 'barricade') { this.b?.hit('barricade', 180, 'Through the barricade'); if (this._once('barr', 8)) this.say('Barricade toh bas salaah thi.', 'plain'); } else if (e.what === 'rail' && this._once('rail', 1.5)) this.b?.hit('divider', 150, 'Took the divider'); }
    if (e.type === 'hole') { this._feel('hit', .35); if (e.power > .5 && this._once('hole', 40)) this.say(pick(['Sadak mein gaddha koni. Gaddhe mein sadak sai.', 'Yo gaddha pichhle saal bhi yahin tha.', 'Suspension ne gaali di sai.', 'Isne bharan ka tender paas ho gya. 2019 mein.']), 'plain'); }
    if (e.type === 'rescue') this.say('Le bhai, sadak pe aa gya.', 'plain'); if (e.type === 'edge' && this._once('edge', 8)) this.say('Map yahin khatam. Faridabad koni.', 'plain');
  }
  horn() { this._feel('horn', 1); }
  update(dt, traffic, camFlash) {
    this.t += dt; const c = this.car, S = this.s, v = c.speed; S.km += v * dt / 1000; if (c.kmh > S.top) S.top = c.kmh;
    for (const p of this.places) if (Math.hypot(p.x - c.x, p.z - c.z) < 170 && !S.found.includes(p.name) && !this.quiet && !this.run) { S.found.push(p.name); this.say(p, 'place'); this.sound.chime(1, 4); this.save(); break; }
    // lifts
    if (this.run) { this.waiting.length = 0; } else if (!this.ride) { for (let i = this.waiting.length - 1; i >= 0; i--) if (dist(this.waiting[i], c) > 900) this.waiting.splice(i, 1); if (this.t > this.next && this.waiting.length < 3) { this.next = this.t + 1.5; this._offer(); } for (const p of this.waiting) if (dist(p, c) < 9.5 && v < 2.2) { this._board(p); break; } }
    else {
      const r = this.ride; r.t -= dt; r.lineT -= dt; r.age += dt; if (r.who.mood === 'rush') r.mood = Math.max(0, Math.min(1, r.mood - dt * (r.t < 0 ? .03 : .002))); if (r.who.mood === 'wild') r.mood = Math.max(0, r.mood - dt * .008); if (r.who.mood === 'honk') r.mood = Math.max(0, r.mood - dt * .012); if (r.who.mood === 'jump') r.mood = Math.max(0, r.mood - dt * .006);
      const gx = r.to.gx ?? r.to.x, gz = r.to.gz ?? r.to.z; r.left = Math.hypot(gx - c.x, gz - c.z); if (v < 3 && Math.min(r.left, Math.hypot(r.to.x - c.x, r.to.z - c.z)) < 30) { const late = r.t < 0, good = r.mood > .4 && !(late && r.who.mood === 'rush'), tip = Math.round(r.pay * (good ? r.mood * .8 : 0) / 10) * 10, got = r.pay + tip; S.money += got; S.lifts++; this.say({ who: r.who.name, line: good ? r.who.ok : r.who.bad, got, tip }, 'paid'); this.sound.chime(good ? 1 : -1, 3); this.ride = null; this.nav.clear(); this.next = this.t + 6; this.save(); }
    }
    // close shaves
    if (v > 11 && !this.quiet) for (const a of traffic) { const dx = a.x - c.x, dz = a.z - c.z; if (dx * dx + dz * dz > 40) { continue; } if (this.miss.get(a) > this.t) continue; const f = c.fwd(), fw = dx * f.x + dz * f.z, sd = Math.abs(dx * f.rx + dz * f.rz), gap = sd - .93 - a.wid / 2, rel = Math.hypot(c.vx - a.vx, c.vz - a.vz); if (Math.abs(fw) < a.len / 2 && gap > 0 && gap < .75 && rel > 9 && a.knock <= 0) { this.miss.set(a, this.t + 6); this.combo = this.comboT > this.t ? this.combo + 1 : 1; this.comboT = this.t + 6; this._feel('miss', 1); this.b?.hit('shave', 50 * Math.min(4, this.combo), 'Close shave' + (this.combo > 1 ? ` ×${this.combo}` : '')); if (this.combo > 1 || gap < .4) this.say(this.combo > 1 ? `Bal bal bache ×${this.combo}` : 'Bal bal bache', this.combo > 3 ? 'big' : 'good'); } }
    if (this.miss.size > 300) this.miss.clear();
    const sl = v > 7 && !c.air ? Math.abs(Math.atan2(c.vR, Math.max(.1, c.vF))) : 0; if (sl > .22 && c.vF > 4) { this.drift += dt; this.driftM += v * dt; this.driftOff = 0; } else if (this.drift > 0 && (this.driftOff = (this.driftOff || 0) + dt) > .35) { if (this.drift > .9 && this.driftM > 14) { if (this.driftM > S.drift) S.drift = this.driftM; this._feel('drift', 1); this.b?.hit('drift', Math.min(400, this.driftM * 3.2), `${this.driftM | 0} m sideways`); this.say(`${this.driftM | 0} m aada-tedha`, this.driftM > 45 ? 'big' : 'good'); } this.drift = this.driftM = 0; }
    const rd = c.road && c.road.oneway && c.road.rank < 5 && c.on !== 'ground' ? roadHere(this.w, c.x, c.z, c.y, 12, r => r === c.road) : null, f = c.fwd(); if (rd && rd.dx * f.x + rd.dz * f.z < -.6 && v > 5) { this.wrong += dt; if (!this.b?.on && this.wrong > 3.5 && this._once('wrong', 45)) this.say(pick(['Ulta chaal rya sai. Kisi ne farak koni.', 'U-turn bacha liya bhai ne.']), 'plain'); } else this.wrong = 0;
    if (!this.quiet) for (const k of this.cams) if (Math.hypot(k.x - c.x, k.z - c.z) < 32 && c.kmh > k.lim + 8 && this._once('cam' + k.x, 40)) { S.fines += 2000; camFlash(); this.sound.shutter(); this.b?.hit('cam', 280, `${Math.round(c.kmh)} past the camera`); this.say({ speed: Math.round(c.kmh), lim: k.lim, name: k.name, total: S.fines }, 'challan'); this.save(); } else if (v > 6 && c.kmh <= k.lim && Math.hypot(k.x - c.x, k.z - c.z) < 20 && (this.b?.t || 0) > 15 && this._once('ucam' + k.x, 60)) this.b.good('cam', 100, 'Limit mein? Camera bore ho gya.');
    if ((this._sv = (this._sv || 0) + dt) > 15) { this._sv = 0; this.save(); }
  }
}
