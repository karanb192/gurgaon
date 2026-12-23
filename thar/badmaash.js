// Bhaukaal: points for bad driving, points off for good driving, and a police car that has noticed.
// Swagger scores: a close shave with someone on foot pays, because they always jump clear (dress.js sees to it). Crashes pay nothing. A cow costs you.
const clamp = (v, a, b) => v < a ? a : v > b ? b : v, pick = l => l[Math.random() * l.length | 0], TAU = Math.PI * 2;

// id: [name on the slip, toy fine]
export const OFFENCES = {
  wrong: ['Driving on the wrong side', 1500], red: ['Jumping a red light', 1000], fast: ['Overspeeding', 1500], cam: ['Smiling at a speed camera', 2000], path: ['Using the footpath as a lane', 1000], divider: ['Taking the divider', 1200], barricade: ['Barricade was only a suggestion', 800], shave: ['Squeezing through gaps', 700], person: ['Making people jump', 1000], horn: ['Horn, for no reason', 500], hooter: ['Hooter, without being anybody', 2000], music: ['Music for the whole sector', 500], block: ['Parked in the middle of the road', 900], drift: ['Going sideways', 800], donut: ['Doughnuts, society parking style', 1500], air: ['Leaving the ground', 700], ramp: ['Flying off an unfinished flyover', 2500], gaali: ['Gaali, out of the window', 500], reel: ['Making a reel while driving', 2500], tail: ['Sitting on a bumper', 800], park: ['Short cut across a park', 1200],
};
const MODS = { film: ['Full black film', 1500], plate: ['Number plate says SYSTEM', 2500], led: ['Lights visible from Jaipur', 1500] };
const RANKS = [[-1e9, 'Sharif aadmi'], [0, 'Learner’s licence'], [1000, 'Colony ka hero'], [3500, 'Sector mein charcha'], [9000, 'Bhaiya ji'], [20000, 'Full system'], [45000, 'Sab te bada bhaukaal']];
export const rankOf = s => { let r = RANKS[0][1]; for (const [n, t] of RANKS) if (s >= n) r = t; return r; };

// Haryanvi in Roman letters, kept close enough to Hindi that anyone from Gurgaon follows it.
export const SAY = {
  red: ['Red light? Kunsi red light?', 'Laal batti toh sajawat khatir sai.', 'Rukna doosron ka kaam sai.'], wrong: ['Ulta chaal rya sai, poore confidence te.', 'Tu galat koni. Baaki sab ulte aa re sain.', 'U-turn bacha liya bhai ne.'],
  redstop: ['Red pe ruk gya? Tabiyat theek sai?', 'Peeche aale ghabra gye. Thar ruk kyun gyi?', 'Itna shareef kad te ho gya?'],
  tail: ['Itna paas? Uska fuel meter bhi dikh rya sai.', 'Thoda aur paas, phir number plate bhi ek.'], park: ['Yahan sadak koni thi. Ib sai.', 'Park tha bhai. Tha.'],
  decent: ['Ghani der te koi rule koni toda.', 'Izzat ghat ri sai, bhai.', 'Doosri Thar aale baat banaan lag gye.', 'Log sochenge gaadi kiraye ki sai.', 'Speed limit mein? Yo Thar sai ya auto?', 'Alto aale tau ne sir hila diya. Khush sai.', 'Driving sikhaan aala khushi te ro rya sai.'],
  way: ['Rasta de diya? Thar group te nikaal diya tanne.', 'Usne samajh koni aaya. Thar ruk gyi!'], signal: ['Indicator? Gurgaon mein? Ghana dler sai.', 'Indicator de diya. Ib sabne bera sai tu kit jaavega.', 'Yo button kaam bhi karya kare sai?'],
  person: ['Side ho le, tau! Thar aari sai.', 'Paidal? Is zamane mein?', 'Zebra crossing? Woh toh design sai.', 'Bach gya! Reflex badhiya sain.', 'Tau ne aaj ki kasrat kar li.', 'Gaali toh padi. Sunayi koni di.'], emi: ['EMI aalon ki 20 missed call.', 'Papa: “Gaadi kit sai?”', 'Mummy: “Dheere chala. Aur dahi leta aaiye.”', 'Society group: “Yo Thar kiski sai?”', 'Cousin ne gaadi chahiye. Ek shaadi, teen din.', 'Insurance aalon ne teri reel dekh li.'],
  // every gaali is bleeped before anybody can hear it
  gaali: ['Abe dhakkan! Teri toh [beep]!', 'Baawli booch! Gaadi chala rya sai ya hal?', 'Oye tinde! Licence mele te liya tha ke?', 'Ullu ke [beep]! Side ho le!', '[beep] [beep] [beep]! Baaki ghar ja ke.', 'Abe lauki! Sadak tere phoophe ki sai?', 'Tau bhi tez chalave sai, [beep]!', 'Chaal nikal, [beep] ke [beep]!'],
  back: ['“Tu utar. Phir batau.”', '“Mhara phoopha police mein sai!”', '“Pehle gaadi toh dho le!”', '“Tera number likh liya!”', '“Teri kisht baaki sai, bhai.”', '“Itna gussa? BP check kara le.”'], quiet: ['Koi sune koni rya. Par mann halka ho gya.', 'Khaali sadak ne gaali? Tabiyat theek sai?'], copgaali: ['Police ne gaali? Ib toh gya tu.', 'Unne sab sun liya. Challan lamba hovega.'],
  ramp: ['Flyover adhoora tha. Tanne poora kar diya.', 'Thar koni, helicopter sai.', 'Suspension ne resign kar diya.', 'Neeche aale ne photo kheench li.', 'Airport pe bata do.'],
  spotted: ['Police aagi. Sab dekh liya unne.', 'Peeche neeli batti sai. DJ koni.', 'Bhaag le bhai, police aagi.'], lost: ['Nikal gya! Par number likh liya unne.', 'Gaayab! Ib challan SMS pe aavega.'], lostSystem: ['Nikal gya! Unne number likhya: SYSTEM.'],
};

export class Badmaash {
  constructor(o) { Object.assign(this, o); this.on = true; this.t = 0; this.mods = { film: false, plate: false, led: false, hooter: false }; this.nextJoke = 70; this.cool = {}; this.trail = []; this.pcr = null; this.wait = 0; this.best = 0; this.feed = []; this.fresh(); }
  /** A new run: after a slip, or the first drive. */
  fresh() { this.score = 0; this.heat = 0; this.rows = {}; this.recent = new Map(); this.runs = {}; this.rank = 1; this.papa = false; this.reel = null; this.calm = 0; this.lastBad = this.t; this.spin = 0; this.busted = 0; this.leak = null; this.escapes = 0; this.reelBest = 0; this.airTime = 0; }
  /** How many different offences this run has seen. */
  get kinds() { let k = 0; for (const id in this.rows) if (OFFENCES[id] && this.rows[id].n) k++; return k; }
  _once(k, s) { if ((this.cool[k] || 0) > this.t) return false; this.cool[k] = this.t + s; return true; }
  get mult() { let n = 0; for (const [k, t] of this.recent) if (this.t - t < 10) n++; else this.recent.delete(k); return clamp(n, 1, 5); }
  get level() { return Math.min(5, Math.floor(this.heat)); }
  _style() { const m = this.mods; return (1 + (m.film ? .25 : 0) + (m.plate ? .25 : 0) + (m.led ? .25 : 0)) * (this.reel ? 2 : 1); }
  _gain(id, raw, count) {
    this.recent.set(id, this.t); this.lastBad = this.t; this.calm = 0; const p = raw * this.mult * this._style(), r = this.rows[id] ||= { n: 0, p: 0 }; r.p += p; r.n += count; this.score += p; this.heat = Math.min(5.9, this.heat + raw / 750 * (1 + (this.mods.plate ? .3 : 0) + (this.mods.film ? .2 : 0)));
    let k = 1; RANKS.forEach(([n], i) => { if (this.score >= n) k = i; }); if (k > this.rank) { this.rank = k; if (k > 1) { this.say(RANKS[k][1], 'big'); this.snd.chime(1, 4); } } return p;
  }
  /** One offence, once. */
  hit(id, raw, line) { if (!this.on) return; const p = this._gain(id, raw, 1); this.game._feel('rule', 1); this._feed(id + this.t, p, line || OFFENCES[id][0]); this.snd.tick?.(this.mult); }
  /** An offence that keeps going: one line in the feed that counts up. */
  flow(id, rate, dt, line) { if (!this.on) return; let r = this.runs[id]; if (!r || this.t - r.t > 2) { r = this.runs[id] = { p: 0, key: id + this.t }; this.recent.set(id, this.t); (this.rows[id] ||= { n: 0, p: 0 }).n++; this.game._feel('rule', 1); if (SAY[id] && this._once('say' + id, 25)) this.say(pick(SAY[id]), 'plain'); } r.t = this.t; const w = this.rows[id]; w.s = (w.s || 0) + dt; r.p += this._gain(id, rate * dt, 0); if (r.p > 5) this._feed(r.key, r.p, line || OFFENCES[id][0]); }
  /** Good manners. Points off, and the combo is gone. */
  good(id, pts, line) { if (!this.on) return; this.score -= pts; this.recent.clear(); this.runs = {}; const r = this.rows['-' + id] ||= { n: 0, p: 0 }; r.n++; r.p -= pts; this.heat = Math.max(0, this.heat - .25); this._feed('-' + id + this.t, -pts, { redstop: 'Stopped at red', decent: 'Decent driving', way: 'Gave way', signal: 'Used an indicator', cam: 'Under the limit' }[id]); this.say(line || pick(SAY[id]), 'plain'); this.snd.chime(-1, 2); }
  /** Someone on foot jumped clear. The faster the pass, the better it pays. */
  person() { if (!this.on || this.car.speed < 5 || !this._once('person', 1.5)) return; this.hit('person', 60 + Math.min(33, this.car.speed) * 7, 'Close shave'); if (this._once('sayperson', 9)) this.say(pick(SAY.person), 'plain'); }
  /** Hitting a cow costs 250. No joke is made of it. */
  cow() { if (!this.on) return; this.score -= 250; this.recent.clear(); this.runs = {}; const r = this.rows['!cow'] ||= { n: 0, p: 0 }; r.n++; r.p -= 250; this._feed('!c' + this.t, -250, 'Hit a cow'); this.snd.chime(-1, 3); }
  crash() { if (!this.on || !this._once('crash', 2)) return; if (this.mult > 1 || this.recent.size) this._feed('x' + this.t, 0, 'Crash. No points, combo gone'); this.recent.clear(); this.runs = {}; }
  _feed(key, p, text) { let f = this.feed.find(q => q.key === key); if (!f) { f = { key }; this.feed.unshift(f); if (this.feed.length > 5) this.feed.pop(); } f.p = p; f.text = text; f.t = this.t; }

  // ---- things you switch on
  toggle(m) {
    if (!this.on) return; if (m === 'reel') { if (this.reel || !this._once('reel', 45)) { if (!this.reel) this.say('Phone garam ho gya. Thoda ruk.', 'plain'); return; } this.reel = { t: 20, from: this.score }; (this.rows.reel ||= { n: 0, p: 0 }).n++; this.heat = Math.min(5.9, this.heat + .5); this.say('Recording chalu. Dimaag band.', 'good'); return; }
    const on = this.mods[m] = !this.mods[m]; this.rig.setMods(this.mods); if (m === 'hooter') this.snd.siren(on); if (on && this._once('mod' + m, 40)) this.say({ film: 'Kaali film. Ib tanne bhi kuch koni dikhta.', plate: 'Plate pe SYSTEM. Kisi ne shak koni hoga.', led: 'Saamne aale ne kal tak dikh gya.', hooter: 'Hooter chalu. VIP koni, par awaaz poori.' }[m], 'plain');
  }
  /** Nobody expects manners from this car. 12 s without an offence and the points drain, faster with time and with a big score.
   *  Not while parked, chased, or carrying someone who asked for a gentle ride. */
  _leak(dt, moving) {
    const idle = this.t - this.lastBad, care = this.game.ride && this.game.ride.who.mood === 'care'; if (idle < 12) { this.leak = null; return; } if (care) { this.lastBad = Math.max(this.lastBad, this.t - 11); return; } if (!moving || this.pcr || this.score <= -500) return;
    const r = this.rows['-decent'] ||= { n: 0, p: 0 }; if (!this.leak) { this.leak = { p: 0, key: '-leak' + this.t }; r.n++; this.recent.clear(); this.snd.chime(-1, 2); } if (this._once('sayleak', 16)) this.say(pick(SAY.decent), 'plain');
    const p = (8 + Math.max(0, this.score) * .006) * Math.min(3, 1 + (idle - 12) / 12) * dt; this.score -= p; r.p -= p; this.leak.p += p; this._feed(this.leak.key, -this.leak.p, 'No rule broken');
  }
  signal() { if (this.on && this._once('signal', 4)) this.good('signal', 100); }
  /** Lean out and say it. It pays by how many drivers hear it, and somebody always has a reply. Aimed at drivers only. */
  gaali() {
    if (!this._once('gaali', 1.7)) return; const c = this.car, near = this.traffic.list.filter(a => Math.hypot(a.x - c.x, a.z - c.z) < 32), cop = this.pcr && this.pcr.gap < 45, line = pick(SAY.gaali.filter(l => l !== this.lastGaali)); this.lastGaali = line; this.say(line, 'good'); this.snd.gaali(line.split('[beep]').length - 1);
    if (near.length || cop) { this.hit('gaali', 35 * Math.min(4, near.length) + (cop ? 150 : 0), cop ? 'Gaali to the police' : near.length > 1 ? `Gaali heard by ${near.length}` : 'Gaali'); if (cop && this.on) this.heat = Math.min(5.9, this.heat + .6); } for (const a of near.slice(0, 2)) { a.honk = .7 + Math.random(); a.angry = 2; }
    this.reply = { t: 1.6, l: pick(cop ? SAY.copgaali : near.length ? SAY.back : SAY.quiet) };
  }

  // ---- signals: same clock as the traffic uses
  ahead() {
    const c = this.car, f = c.fwd(), ew = Math.abs(f.x) > Math.abs(f.z); let b = null; for (const q of this.traffic.stops || []) { const dx = q[0] - c.x, dz = q[1] - c.z, fw = dx * f.x + dz * f.z, sd = Math.abs(dx * f.rx + dz * f.rz); if (sd > 13 || fw < -4 || fw > 95 || b && fw > b.d) continue; const T = ((this.traffic.t + q[0] * .1) % 26 + 26) % 26; b = { q, d: fw, red: (T < 13) === ew, left: Math.ceil(13 - T % 13) }; } return b;
  }

  // ---- every simulated frame
  update(dt, x) {
    this.t += dt; if (this.reply && (this.reply.t -= dt) < 0) { this.say(this.reply.l, 'plain'); this.reply = null; } const c = this.car, v = c.speed, kmh = c.kmh, G = this.game, f = c.fwd(); this.feed = this.feed.filter(q => this.t - q.t < 3.2); this._trail(); if (!this.on) return; this.vpeak = Math.max(v, (this.vpeak || 0) - dt * 4);
    if (this.reel) { this.reel.t -= dt; this.reelBest = Math.max(this.reelBest, this.score - this.reel.from); if (this.reel.t <= 0) { const got = this.score - this.reel.from, views = Math.max(41, Math.round(got * (28 + Math.random() * 30))); this.reel = null; this.heat = Math.min(5.9, this.heat + .6); this.say(got > 0 ? `${views.toLocaleString('en-IN')} views. Ek traffic police ka bhi sai.` : `${views} views. “Bhai ne toh auto ki tarah chalayi.”`, 'plain'); this.snd.chime(1, 3); } }
    // continuous offences
    const road = c.road, moving = v > 4; if (G.wrong > 1) this.flow('wrong', 45, dt); if (kmh > 98 && c.on !== 'ground') this.flow('fast', 16 + (kmh - 98) * .5, dt); if (this.mods.hooter && moving) { this.flow('hooter', 16, dt); if ((this.hootT = (this.hootT || 0) - dt) < 0) { this.hootT = .7; this.traffic.horn(c); } } if (x.beat && moving) this.flow('music', 5, dt); if (x.horn) { this.hornT = (this.hornT || 0) + dt; if (this.hornT > 1.2) this.flow('horn', 14, dt); } else this.hornT = 0;
    if ((this.pathT = (this.pathT || 0) - dt) < 0) { this.pathT = .2; this.onPath = this.onGreen = false; if (c.on === 'ground' && v > 5.5) { const n = this.world.city.nearestRoad(c.x, c.z, 16, r => r.rank <= 6 && r.rank !== 8); this.onPath = !!n && n.dist < n.road.width / 2 + 4.5; this.onGreen = !this.onPath && [3, 5, 7].includes(this.world.city.landAt(c.x, c.z)); } } if (this.onPath) this.flow('path', 30, dt); else if (this.onGreen) this.flow('park', 25, dt);
    let tail = false; if (v > 8.3) for (const a of this.traffic.list) { if (a.d > 14 || a.wrong || a.v < 5) continue; const dx = a.x - c.x, dz = a.z - c.z, fw = dx * f.x + dz * f.z - (a.len + 4.1) / 2; if (fw > 0 && fw < 5 && Math.abs(dx * f.rx + dz * f.rz) < 1.6) { tail = true; break; } } this.tailT = tail ? (this.tailT || 0) + dt : 0; if (this.tailT > 1.2) this.flow('tail', 18, dt);
    const sig = this.sig = this.ahead(); let jam = 0; if (v < .5 && road && c.on !== 'ground' && !(sig && sig.red && sig.d < 40)) for (const a of this.traffic.list) if (a.d < 26 && a.v < .8 && !a.wrong) jam++; this.jamT = jam > 1 ? (this.jamT || 0) + dt : 0; if (this.jamT > 2.5) this.flow('block', 12 + jam * 5, dt, `Parked in the middle. ${jam} waiting`);
    // doughnuts
    const dy = Math.atan2(Math.sin(c.yaw - (this.yaw0 ?? c.yaw)), Math.cos(c.yaw - (this.yaw0 ?? c.yaw))); this.yaw0 = c.yaw; const slide = Math.abs(Math.atan2(c.vR, Math.max(.1, Math.abs(c.vF)))) > .16 && v > 2.5; if (slide) { this.spin += dy; this.spinOff = 0; } else if ((this.spinOff = (this.spinOff || 0) + dt) > .8) this.spin = 0; if (Math.abs(this.spin) > TAU) { this.spin = 0; this.hit('donut', 260, 'Doughnut'); }
    // signals
    if (sig) { const id = 's' + sig.q[0]; if (this.sigId === id && this.sigD > 9 && sig.d <= 9 && v > 4 && sig.red && this._once(id, 8)) { this.hit('red', 220, 'Jumped a red light'); if (this._once('sayred', 12)) this.say(pick(SAY.red), 'plain'); } this.sigId = id; this.sigD = sig.d; if (sig.red && v < .6 && sig.d > 7 && sig.d < 36) { this.redT = (this.redT || 0) + dt; if (this.redT > 1.8 && this._once('stop' + id, 40)) this.good('redstop', 200); } else this.redT = 0; } else this.sigId = null;
    // manners
    this._leak(dt, moving);
    if (v < .8 && this.vpeak > 5 && this._once('look', .3)) { const near = (px, pz) => { const dx = px - c.x, dz = pz - c.z, fw = dx * f.x + dz * f.z; return fw > 2 && fw < 10 && Math.abs(dx * f.rx + dz * f.rz) < 2.4; }; if ((this.dress.walkers.some(p => near(p.x + p.ux * p.s + (p.dx || 0), p.z + p.uz * p.s + (p.dz || 0)))) && this._once('way', 20)) { this.vpeak = 0; this.good('way', 150); } }
    if (this.t - this.lastBad > 9) this.heat = Math.max(0, this.heat - dt * (this.pcr ? .02 : .06)); if (this.t > this.nextJoke && v > 3 && !this.pcr) { this.nextJoke = this.t + 95 + Math.random() * 70; this.say(pick(SAY.emi), 'plain'); }
    this._police(dt);
  }

  // ---- the police car drives the exact line you drove, so it never cuts through a wall
  _trail() { const c = this.car, T = this.trail, l = T.at(-1), d = l ? Math.hypot(c.x - l.x, c.z - l.z) : 9; if (d > 14 && l) { T.length = 0; if (this.pcr) this._gone(); } if (d > 2.4) { T.push({ x: c.x, y: c.wheels ? (c.wheels[0].y + c.wheels[3].y) / 2 : c.y, z: c.z, yaw: Math.atan2(-c.vx, -c.vz) }); if (T.length > 460) { T.shift(); if (this.pcr) this.pcr.s--; } } }
  _gone() { this.pcr = null; this.snd.police(0); this.wait = this.t + 14; this.heat = Math.max(0, this.heat - 2); }
  _police(dt) {
    const T = this.trail, c = this.car; if (!this.pcr) { if (this.level >= 1 && this.t > this.wait && T.length > 50 && c.speed > 4) { this.pcr = { s: T.length - 48, v: 16, x: 0, y: 0, z: 0, yaw: 0, stuck: 0, body: { kind: 'pcr', len: 4.4, wid: 1.8, mass: 1900, vx: 0, vz: 0 } }; this.busted = 0; this.say(pick(SAY.spotted), 'good'); } return; }
    const p = this.pcr, end = T.length - 1; let gap = (end - p.s) * 2.5; if (p.s < 0 || gap > 235) { this.say(pick(this.mods.plate ? SAY.lostSystem : SAY.lost), 'good'); this.score += 400; this.escapes++; this._feed('lost' + this.t, 400, 'Lost the police'); this._gone(); return; }
    let want = 15 + this.level * 3.6 + (gap > 80 ? 4 : 0); if (gap < 14) want = Math.min(want, c.speed + (gap - 7.5) * .9); let block = false; const g0 = -Math.sin(p.yaw), g1 = -Math.cos(p.yaw); for (const a of this.traffic.list) { const dx = a.x - p.x, dz = a.z - p.z, fw = dx * g0 + dz * g1, sd = Math.abs(dx * -g1 + dz * g0); if (fw > 0 && fw < 40 && sd < 3 && !a.wrong) { a.rush = 1; if (!a.shift2) { a.shift2 = clamp(-1.8, -a.r.width / 2 + a.wid / 2 - a.off, 0); a.shiftT = 2; } if (fw < 9 && sd < 1.9) { block = true; if (p.stuck < 1.6) want = Math.min(want, a.v + (fw - 5.5)); } } } p.stuck = block ? p.stuck + dt : Math.max(0, p.stuck - dt * 2);
    p.v += clamp(Math.max(0, want) - p.v, -11 * dt, 5.5 * dt); if (gap < 7) p.v = 0; p.s += p.v * dt / 2.5; const i = clamp(Math.floor(p.s), 0, end - 1), u = clamp(p.s - i, 0, 1), a = T[i], b = T[i + 1] || a; p.x = a.x + (b.x - a.x) * u; p.y = a.y + (b.y - a.y) * u; p.z = a.z + (b.z - a.z) * u; const w = Math.atan2(-(b.x - a.x), -(b.z - a.z)); if (Math.hypot(b.x - a.x, b.z - a.z) > .4) p.yaw += Math.atan2(Math.sin(w - p.yaw), Math.cos(w - p.yaw)) * Math.min(1, dt * 7); p.gap = Math.hypot(p.x - c.x, p.z - c.z);
    Object.assign(p.body, { x: p.x, y: p.y, z: p.z, yaw: p.yaw, vx: -Math.sin(p.yaw) * p.v, vz: -Math.cos(p.yaw) * p.v }); this.busted = p.gap < 13 && c.speed < 3.6 ? this.busted + dt : Math.max(0, this.busted - dt); if (this.busted > 1.2) { this.busted = 0; this.onSlip(this.report(true)); }
  }

  // ---- the slip
  report(caught) {
    const rows = [], score = Math.round(this.score), add = (name, n, p, fine = 0) => rows.push({ name, n, p: Math.round(p), fine }), R = this.rows; for (const id in OFFENCES) if (R[id]?.n) add(OFFENCES[id][0], R[id].n, R[id].p, OFFENCES[id][1] * R[id].n); for (const m in MODS) if (this.mods[m]) add(MODS[m][0], 1, 0, MODS[m][1]); rows.sort((a, b) => b.p - a.p || b.fine - a.fine);
    if (this.escapes) add('Lost the police', this.escapes, this.escapes * 400); if (R['-decent']) add('Behaved for too long', R['-decent'].n, R['-decent'].p); let good = 0, gn = 0; for (const k in R) if (k[0] === '-' && k !== '-decent') { good += R[k].p; gn += R[k].n; } if (gn) add('Good manners', gn, good); if (R['!cow']) add('Hit a cow', R['!cow'].n, R['!cow'].p);
    if (rows.length) { const off = score - rows.reduce((a, r) => a + r.p, 0), big = rows.reduce((a, r) => Math.abs(r.p) > Math.abs(a.p) ? r : a); if (Math.abs(off) < 30) big.p += off; } // rounding, so the column adds up to the score
    return { caught, rows, score, rank: rankOf(this.score), fine: rows.reduce((a, r) => a + r.fine, 0), plate: this.mods.plate ? 'SYSTEM' : 'HR 26 THAR', papa: this.papa, record: this.score > this.best && this.score > 0, best: Math.max(this.best, score) };
  }
  /** Papa may pick up. Once per slip. */
  callPapa(r) { this.papa = r.papa = true; const ok = Math.random() < .5; r.fine = Math.round(r.fine * (ok ? .25 : 2)); r.papaSaid = ok ? 'Papa: “Haan, mhara hi sai. Kitne ka?” Fine cut to a quarter.' : 'Papa: “Kaun? Main koni jaanta.” Fine doubled.'; return r; }
  settle(r) { if (this.score > this.best) this.best = Math.round(this.score); this.pcr = null; this.snd.police(0); this.snd.siren(false); this.mods = { film: false, plate: false, led: false, hooter: false }; this.rig.setMods(this.mods); this.fresh(); this.trail.length = 0; this.wait = this.t + 12; return r.fine; }
}
