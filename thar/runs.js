// Play to win: eight runs, each a real place to reach, a clock and a job to do on the way. Get caught or run late and it is lost.
// Rules only. main.js moves the car and the clock, ui.js draws the card.
const n = (b, id) => b.rows[id]?.n || 0, s = (b, id) => b.rows[id]?.s || 0;

// hour: time of day. slack: seconds added for the job itself. get(b, r) reads progress, n is what counts as done.
export const RUNS = [
  { id: 'late', name: 'Late ho gya', from: 'MG Road', to: 'Cyber Hub', hour: 9.6, slack: 75, tasks: [{ text: 'Break 3 different rules', n: 3, get: b => b.kinds }], par: 1500 },
  { id: 'red', name: 'Laal batti, kati free', from: 'Sikanderpur', to: 'Sector 56', hour: 18.1, slack: 130, tasks: [{ text: 'Jump 2 red lights', n: 2, get: b => n(b, 'red') }], par: 4000 },
  { id: 'wrong', name: 'Ulta raasta', from: 'Galleria Market', to: 'Cyber City', hour: 8.4, slack: 110, tasks: [{ text: 'Drive on the wrong side', n: 12, unit: 's', get: b => s(b, 'wrong') }], par: 5000 },
  { id: 'jam', name: 'Sadak apni sai', from: 'Sector 29', to: 'MG Road', hour: 13, slack: 120, tasks: [{ text: 'Park in the middle and block traffic', n: 6, unit: 's', get: b => s(b, 'block') }], par: 3000 },
  { id: 'reel', name: 'Reel bana le', from: 'Iffco Chowk', to: 'Cyber City', hour: 17.4, slack: 35, tasks: [{ text: 'Score 3,000 in one reel', n: 3000, get: b => b.reelBest }], par: 8000 },
  { id: 'air', name: 'Hawa mein', from: 'Ambience Mall', to: 'Aravalli Hills', hour: 7.2, slack: 70, tasks: [{ text: 'Time in the air', n: 2, unit: 's', get: b => b.airTime }], par: 3000 },
  { id: 'police', name: 'Peeche police', from: 'Udyog Vihar', to: 'Iffco Chowk', hour: 21, slack: 60, tasks: [{ text: 'Shake off the police', n: 1, get: b => b.escapes }], par: 10000 },
  { id: 'system', name: 'Full system', from: 'Hero Honda Chowk', to: 'Ambience Mall', hour: 16.7, slack: 60, tasks: [{ text: 'Shake off the police', n: 1, get: b => b.escapes }, { text: 'Score 20,000', n: 20000, get: b => Math.max(0, b.score) }], par: 40000 },
];
const PACE = [25, 19, 14, 12.5, 11, 8.5, 7.5, 6, 5, 12, 11, 10, 9, 8, 6], KEY = 'gurgaon-thar-runs';
/** Seconds a brisk but clean drive takes along a route. */
export const pathTime = P => { let t = 0; for (let i = 1; i < P.length; i++) t += (P[i].d - P[i - 1].d) / PACE[P[i].r.rank]; return t; };

export class Runs {
  /** o: { bad, game, nav, car, places, place(from, to), say, sound, done(result) } */
  constructor(o) { Object.assign(this, o); this.on = null; let q = {}; try { q = JSON.parse(localStorage.getItem(KEY)) || {}; } catch { /* private window */ } this.won = {}; for (const r of RUNS) { const v = q[r.id]; if (v && Number.isFinite(v.stars)) this.won[r.id] = { stars: Math.min(3, Math.max(1, v.stars | 0)), score: +v.score || 0 }; } }
  save() { try { localStorage.setItem(KEY, JSON.stringify(this.won)); } catch { /* not important */ } }
  get stars() { return Object.values(this.won).reduce((a, w) => a + w.stars, 0); }
  /** Three are open from the start and every win opens one more. */
  open(i) { return i < 3 + RUNS.filter(r => this.won[r.id]).length; }
  next() { const i = RUNS.findIndex((r, k) => !this.won[r.id] && this.open(k)); return i < 0 ? null : RUNS[i]; }
  async start(run) {
    const from = this.places.find(p => p.name === run.from), to = this.places.find(p => p.name === run.to); this.on = null; this.game.run = true;
    const path = await this.place(from, to); if (!path) { this.game.run = false; return false; }
    this.limit = Math.round((pathTime(path) * .9 + run.slack) / 5) * 5; this.left = this.limit; this.count = 3; this.told = 0; this.end = path.at(-1); this.length = path.length_m; this.bad.fresh(); this.bad.wait = this.bad.t + 6; this.on = run; return true;
  }
  tasks() { return this.on.tasks.map(t => { const v = t.get(this.bad); return { ...t, v: Math.min(t.n, v), ok: v >= t.n }; }); }
  get counting() { return !!this.on && this.count > 0; }
  update(dt) {
    if (!this.on) return; if (this.count > 0) { const k = Math.ceil(this.count); this.count -= dt; if (this.count <= 0) { this.say('Bhaag!', 'big'); this.sound.chime(1, 4); } else if (k !== this.shown) { this.say(String(k), 'big'); this.sound.chime(1, 1); } this.shown = this.count > 0 ? k : 0; return; }
    this.left -= dt; const ok = this.tasks().every(t => t.ok), d = Math.hypot(this.end.x - this.car.x, this.end.z - this.car.z);
    if (ok && !this.did) { this.did = true; if (d > 60) { this.say('Kaam ho gya. Ib bhaag!', 'good'); this.sound.chime(1, 3); } } if (!ok) this.did = false;
    if (d < 32) { if (ok) return this.finish(true); if (!(this.told > this.bad.t)) { this.told = this.bad.t + 12; this.say('Pahunch gya, par kaam adhoora sai.', 'plain'); } }
    if (this.left <= 10 && Math.ceil(this.left) !== this.beep) { this.beep = Math.ceil(this.left); this.sound.tick?.(1); } if (this.left <= 0) this.finish(false, 'time');
  }
  finish(win, why = '') {
    const run = this.on; if (!run) return; const score = Math.round(this.bad.score), tasks = this.tasks(), early = this.left >= this.limit * .2, stars = win ? 1 + (early ? 1 : 0) + (score >= run.par ? 1 : 0) : 0, old = this.won[run.id], slip = this.bad.report(why === 'caught');
    if (win) { this.won[run.id] = { stars: Math.max(stars, old?.stars || 0), score: Math.max(score, old?.score || 0) }; this.save(); } this.on = null; this.did = false; this.sound.chime(win ? 1 : -1, win ? 4 : 3);
    this.done({ run, win, why, score, stars, tasks, early, left: Math.max(0, this.left), limit: this.limit, used: this.limit - Math.max(0, this.left), record: win && score > (old?.score || 0), next: win ? this.next() : null, all: RUNS.every(r => this.won[r.id]), slip });
  }
  stop() { this.on = null; this.did = false; this.game.run = false; }
}
