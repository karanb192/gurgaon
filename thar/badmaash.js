// Bhaukaal: points for bad driving, points off for good driving, and a police car that has noticed.
// The rule under the joke: swagger scores, harm never does. Crashes pay nothing and frightening a person costs you.
const clamp = (v, a, b) => v < a ? a : v > b ? b : v, pick = l => l[Math.random() * l.length | 0], TAU = Math.PI * 2;

// id: [name on the slip, toy fine]
export const OFFENCES = {
  wrong: ['Driving on the wrong side', 1500], red: ['Jumping a red light', 1000], fast: ['Overspeeding', 1500], cam: ['Smiling at a speed camera', 2000], path: ['Using the footpath as a lane', 1000], divider: ['Taking the divider', 1200], barricade: ['Barricade was only a suggestion', 800], shave: ['Squeezing through gaps', 700], horn: ['Horn, for no reason', 500], hooter: ['Hooter, without being anybody', 2000], music: ['Music for the whole sector', 500], block: ['Parked in the middle of the road', 900], drift: ['Going sideways', 800], donut: ['Doughnuts, society parking style', 1500], air: ['Leaving the ground', 700], reel: ['Making a reel while driving', 2500], tail: ['Sitting on a bumper', 800], park: ['Short cut across a park', 1200],
};
const MODS = { film: ['Full black film', 1500], plate: ['Number plate says SYSTEM', 2500], led: ['Lights visible from Jaipur', 1500] };
const RANKS = [[-1e9, 'Sharif aadmi'], [0, 'Learner’s licence'], [1000, 'Colony ka hero'], [3500, 'Sector famous'], [9000, 'Bhaiya ji'], [20000, 'Full system'], [45000, 'Not every Thar, but always this one']];
export const rankOf = s => { let r = RANKS[0][1]; for (const [n, t] of RANKS) if (s >= n) r = t; return r; };

const SAY = {
  red: ['Red light? Which red light?', 'Red means the others stop.', 'It was orange in your heart.'], wrong: ['Wrong side. It saves a U-turn.', 'You are not lost. They are in your way.', 'Now you live here.'],
  redstop: ['You stopped at a red light. The cars behind are worried about you.', 'Stopped at red. Somebody is filming this.', 'Red light respected. Check your temperature.'],
  tail: ['He can read your fuel gauge from there.', 'Any closer and you share a number plate.'], park: ['There is no road here. There is now.', 'The park had it coming. No, it did not.'],
  decent: ['No rule broken for a while. Are you feeling well?', 'Your reputation is leaking.', 'Other Thars have started to talk.', 'Careful. People will think it is a rental.', 'Calm, in lane, under the limit. Whose car is this?', 'An uncle in an Alto just nodded at you.', 'Your driving instructor is crying with joy.'],
  way: ['You let someone cross. They do not know what to do now.', 'You gave way. The Thar group has removed you.'], signal: ['You used an indicator. Now everyone knows your plans.', 'Indicator. In Gurgaon. Bold.', 'Indicators are sold separately. You found yours.'],
  person: ['That was a person. People are never points.', 'Too close to someone on foot. That is not swagger.'], emi: ['20 missed calls from the EMI people.', 'Papa: “Beta, where is the car?”', 'Mummy: “Drive slowly. And bring dahi.”', 'Society group: “Whose black Thar is this?”', 'Your cousin wants the car for one shaadi. For three days.', 'Insurance renewal is due. They have seen your reels.'],
  spotted: ['Police. They saw that. All of that.', 'Blue light in the mirror. It is not a DJ.', 'A PCR would like a word.'], lost: ['You lost them. They have your number, though.', 'Gone. They will send it by SMS.'], lostSystem: ['You lost them. They wrote down the number: SYSTEM.'],
};

export class Badmaash {
  constructor(o) { Object.assign(this, o); this.on = true; this.t = 0; this.mods = { film: false, plate: false, led: false, hooter: false }; this.nextJoke = 70; this.cool = {}; this.trail = []; this.pcr = null; this.wait = 0; this.best = 0; this.feed = []; this.fresh(); }
  /** A new run: after a slip, or the first drive. */
  fresh() { this.score = 0; this.heat = 0; this.rows = {}; this.recent = new Map(); this.runs = {}; this.rank = 1; this.papa = false; this.reel = null; this.calm = 0; this.lastBad = this.t; this.spin = 0; this.busted = 0; this.leak = null; }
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
  flow(id, rate, dt, line) { if (!this.on) return; let r = this.runs[id]; if (!r || this.t - r.t > 2) { r = this.runs[id] = { p: 0, key: id + this.t }; this.recent.set(id, this.t); (this.rows[id] ||= { n: 0, p: 0 }).n++; this.game._feel('rule', 1); if (SAY[id] && this._once('say' + id, 25)) this.say(pick(SAY[id]), 'plain'); } r.t = this.t; r.p += this._gain(id, rate * dt, 0); if (r.p > 5) this._feed(r.key, r.p, line || OFFENCES[id][0]); }
  /** Good manners. Points off, and the combo is gone. */
  good(id, pts, line) { if (!this.on) return; this.score -= pts; this.recent.clear(); this.runs = {}; const r = this.rows['-' + id] ||= { n: 0, p: 0 }; r.n++; r.p -= pts; this.heat = Math.max(0, this.heat - .25); this._feed('-' + id + this.t, -pts, { redstop: 'Stopped at red', decent: 'Decent driving', way: 'Gave way', signal: 'Used an indicator', cam: 'Under the limit' }[id]); this.say(line || pick(SAY[id]), 'plain'); this.snd.chime(-1, 2); }
  /** Someone on foot had to jump. Never a joke at their cost. */
  person() { if (!this.on || this.car.speed < 5 || !this._once('person', 3)) return; this.score -= 250; this.recent.clear(); this.runs = {}; const r = this.rows['!person'] ||= { n: 0, p: 0 }; r.n++; r.p -= 250; this._feed('!' + this.t, -250, 'Too close to a person'); this.say(pick(SAY.person), 'plain'); this.snd.chime(-1, 3); }
  /** Hitting a cow costs as much as scaring a person. No joke is made of it. */
  cow() { if (!this.on) return; this.score -= 250; this.recent.clear(); this.runs = {}; const r = this.rows['!cow'] ||= { n: 0, p: 0 }; r.n++; r.p -= 250; this._feed('!c' + this.t, -250, 'Hit a cow'); this.snd.chime(-1, 3); }
  crash() { if (!this.on || !this._once('crash', 2)) return; if (this.mult > 1 || this.recent.size) this._feed('x' + this.t, 0, 'Crash. No points, combo gone'); this.recent.clear(); this.runs = {}; }
  _feed(key, p, text) { let f = this.feed.find(q => q.key === key); if (!f) { f = { key }; this.feed.unshift(f); if (this.feed.length > 5) this.feed.pop(); } f.p = p; f.text = text; f.t = this.t; }

  // ---- things you switch on
  toggle(m) {
    if (!this.on) return; if (m === 'reel') { if (this.reel || !this._once('reel', 45)) { if (!this.reel) this.say('Phone is hot. Let it cool.', 'plain'); return; } this.reel = { t: 20, from: this.score }; (this.rows.reel ||= { n: 0, p: 0 }).n++; this.heat = Math.min(5.9, this.heat + .5); this.say('Recording. Camera on, logic off.', 'good'); return; }
    const on = this.mods[m] = !this.mods[m]; this.rig.setMods(this.mods); if (m === 'hooter') this.snd.siren(on); if (on && this._once('mod' + m, 40)) this.say({ film: 'Full black film. You cannot see out either.', plate: 'The plate now says SYSTEM. Very subtle.', led: 'Oncoming traffic can now see tomorrow.', hooter: 'Hooter on. You are nobody, loudly.' }[m], 'plain');
  }
  /** Nobody expects manners from this car. 12 s without an offence and the points drain, faster with time and with a big score.
   *  Not while parked, chased, or carrying someone who asked for a gentle ride. */
  _leak(dt, moving) {
    const idle = this.t - this.lastBad, care = this.game.ride && this.game.ride.who.mood === 'care'; if (idle < 12) { this.leak = null; return; } if (care) { this.lastBad = Math.max(this.lastBad, this.t - 11); return; } if (!moving || this.pcr || this.score <= -500) return;
    const r = this.rows['-decent'] ||= { n: 0, p: 0 }; if (!this.leak) { this.leak = { p: 0, key: '-leak' + this.t }; r.n++; this.recent.clear(); this.snd.chime(-1, 2); } if (this._once('sayleak', 16)) this.say(pick(SAY.decent), 'plain');
    const p = (8 + Math.max(0, this.score) * .006) * Math.min(3, 1 + (idle - 12) / 12) * dt; this.score -= p; r.p -= p; this.leak.p += p; this._feed(this.leak.key, -this.leak.p, 'No rule broken');
  }
  signal() { if (this.on && this._once('signal', 4)) this.good('signal', 100); }

  // ---- signals: same clock as the traffic uses
  ahead() {
    const c = this.car, f = c.fwd(), ew = Math.abs(f.x) > Math.abs(f.z); let b = null; for (const q of this.traffic.stops || []) { const dx = q[0] - c.x, dz = q[1] - c.z, fw = dx * f.x + dz * f.z, sd = Math.abs(dx * f.rx + dz * f.rz); if (sd > 13 || fw < -4 || fw > 95 || b && fw > b.d) continue; const T = ((this.traffic.t + q[0] * .1) % 26 + 26) % 26; b = { q, d: fw, red: (T < 13) === ew, left: Math.ceil(13 - T % 13) }; } return b;
  }

  // ---- every simulated frame
  update(dt, x) {
    this.t += dt; const c = this.car, v = c.speed, kmh = v * 3.6, G = this.game, f = c.fwd(); this.feed = this.feed.filter(q => this.t - q.t < 3.2); this._trail(); if (!this.on) return; this.vpeak = Math.max(v, (this.vpeak || 0) - dt * 4);
    if (this.reel) { this.reel.t -= dt; if (this.reel.t <= 0) { const got = this.score - this.reel.from, views = Math.max(41, Math.round(got * (28 + Math.random() * 30))); this.reel = null; this.heat = Math.min(5.9, this.heat + .6); this.say(got > 0 ? `${views.toLocaleString('en-IN')} views. One of them is the traffic police.` : `${views} views. “Bro just drove normally.”`, 'plain'); this.snd.chime(1, 3); } }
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
    const p = this.pcr, end = T.length - 1; let gap = (end - p.s) * 2.5; if (p.s < 0 || gap > 235) { this.say(pick(this.mods.plate ? SAY.lostSystem : SAY.lost), 'good'); this.score += 400; this._feed('lost' + this.t, 400, 'Lost the police'); this._gone(); return; }
    let want = 15 + this.level * 3.6 + (gap > 80 ? 4 : 0); if (gap < 14) want = Math.min(want, c.speed + (gap - 7.5) * .9); let block = false; const g0 = -Math.sin(p.yaw), g1 = -Math.cos(p.yaw); for (const a of this.traffic.list) { const dx = a.x - p.x, dz = a.z - p.z, fw = dx * g0 + dz * g1, sd = Math.abs(dx * -g1 + dz * g0); if (fw > 0 && fw < 40 && sd < 3 && !a.wrong) { a.rush = 1; if (!a.shift2) { a.shift2 = clamp(-1.8, -a.r.width / 2 + a.wid / 2 - a.off, 0); a.shiftT = 2; } if (fw < 9 && sd < 1.9) { block = true; if (p.stuck < 1.6) want = Math.min(want, a.v + (fw - 5.5)); } } } p.stuck = block ? p.stuck + dt : Math.max(0, p.stuck - dt * 2);
    p.v += clamp(Math.max(0, want) - p.v, -11 * dt, 5.5 * dt); if (gap < 7) p.v = 0; p.s += p.v * dt / 2.5; const i = clamp(Math.floor(p.s), 0, end - 1), u = clamp(p.s - i, 0, 1), a = T[i], b = T[i + 1] || a; p.x = a.x + (b.x - a.x) * u; p.y = a.y + (b.y - a.y) * u; p.z = a.z + (b.z - a.z) * u; const w = Math.atan2(-(b.x - a.x), -(b.z - a.z)); if (Math.hypot(b.x - a.x, b.z - a.z) > .4) p.yaw += Math.atan2(Math.sin(w - p.yaw), Math.cos(w - p.yaw)) * Math.min(1, dt * 7); p.gap = Math.hypot(p.x - c.x, p.z - c.z);
    Object.assign(p.body, { x: p.x, y: p.y, z: p.z, yaw: p.yaw, vx: -Math.sin(p.yaw) * p.v, vz: -Math.cos(p.yaw) * p.v }); this.busted = p.gap < 13 && c.speed < 3.6 ? this.busted + dt : Math.max(0, this.busted - dt); if (this.busted > 1.2) { this.busted = 0; this.onSlip(this.report(true)); }
  }

  // ---- the slip
  report(caught) {
    const rows = []; for (const id in OFFENCES) { const r = this.rows[id]; if (r && r.n) rows.push({ name: OFFENCES[id][0], n: r.n, p: Math.round(r.p), fine: OFFENCES[id][1] * Math.min(5, r.n) }); } for (const m in MODS) if (this.mods[m]) rows.push({ name: MODS[m][0], n: 1, p: 0, fine: MODS[m][1] }); rows.sort((a, b) => b.fine - a.fine); let manners = 0, mn = 0; for (const k in this.rows) if (k[0] === '-') { manners += this.rows[k].p; mn += this.rows[k].n; } const pp = this.rows['!person'], cw = this.rows['!cow'];
    return { caught, rows, score: Math.round(this.score), rank: rankOf(this.score), fine: rows.reduce((a, r) => a + r.fine, 0), manners: Math.round(manners), mn, people: pp ? pp.n : 0, cows: cw ? cw.n : 0, plate: this.mods.plate ? 'SYSTEM' : 'HR 26 THAR', papa: this.papa, best: Math.max(this.best, Math.round(this.score)), record: this.score > this.best && this.score > 0 };
  }
  /** Papa may pick up. Once per slip. */
  callPapa(r) { this.papa = r.papa = true; const ok = Math.random() < .5; r.fine = Math.round(r.fine * (ok ? .25 : 2)); r.papaSaid = ok ? '“Haan, that is my son. How much?” Fine cut to a quarter.' : 'Papa: “I do not know him.” Fine doubled.'; return r; }
  settle(r) { if (this.score > this.best) this.best = Math.round(this.score); this.pcr = null; this.snd.police(0); this.snd.siren(false); this.mods = { film: false, plate: false, led: false, hooter: false }; this.rig.setMods(this.mods); this.fresh(); this.trail.length = 0; this.wait = this.t + 12; return r.fine; }
}
