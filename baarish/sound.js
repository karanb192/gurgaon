// Rain, thunder and frogs, all made here. Silent until the first tap.
export class Sound {
  constructor() { this.on = true; this.ctx = null; try { this.on = localStorage.getItem('baarish.sound') !== 'off'; } catch { } this.frogT = 3; }
  start() {
    if (this.ctx) { if (this.ctx.state === 'suspended') this.ctx.resume(); return; } const C = window.AudioContext || window.webkitAudioContext; if (!C) return; const c = this.ctx = new C(), out = this.out = c.createGain(); out.gain.value = this.on ? .9 : 0; const lim = c.createDynamicsCompressor(); out.connect(lim); lim.connect(c.destination);
    const n = c.sampleRate * 4, b = this.noise = c.createBuffer(2, n, c.sampleRate); for (let ch = 0; ch < 2; ch++) { const d = b.getChannelData(ch); let p = 0; for (let i = 0; i < n; i++) { const w = Math.random() * 2 - 1; p = .97 * p + .03 * w; d[i] = w * .5 + p * 3; } for (let i = 0; i < 4000; i++) { const k = i / 4000; d[i] = d[i] * k + d[n - 4000 + i] * (1 - k); } }
    const bed = (type, f, q) => { const s = c.createBufferSource(), l = c.createBiquadFilter(), g = c.createGain(); s.buffer = b; s.loop = true; s.loopEnd = 3.9; l.type = type; l.frequency.value = f; l.Q.value = q; g.gain.value = 0; s.connect(l); l.connect(g); g.connect(out); s.start(0, Math.random() * 3); return { g: g.gain, f: l.frequency }; };
    this.hiss = bed('highpass', 2600, .3); this.body = bed('bandpass', 720, .35); this.low = bed('lowpass', 170, .4);
  }
  mute(on) { this.on = on; try { localStorage.setItem('baarish.sound', on ? 'on' : 'off'); } catch { } if (this.ctx) this.out.gain.setTargetAtTime(on ? .9 : 0, this.ctx.currentTime, .05); }
  /** mm/h here, metres above ground, depth of water under the gaze */
  update(dt, mm, h, wet, night) {
    if (!this.ctx) return; const t = this.ctx.currentTime, r = Math.min(1, Math.sqrt(mm / 110)), far = 1 / (1 + h / 900), set = (p, v) => p.setTargetAtTime(v, t, .25);
    set(this.hiss.g, r * .10 * far); set(this.body.g, r * .20 * (.4 + .6 * far)); set(this.low.g, r * .34); set(this.hiss.f, 2100 + 2500 * far);
    if (mm < 4 && wet > .3 && h < 700 && (this.frogT -= dt) < 0) { this.frogT = .5 + Math.random() * 3; this.frog(); }
  }
  frog() { const c = this.ctx, t = c.currentTime, o = c.createOscillator(), g = c.createGain(), p = c.createStereoPanner(), f = 130 + Math.random() * 190; o.type = 'sawtooth'; o.frequency.value = f; const b = c.createBiquadFilter(); b.type = 'bandpass'; b.frequency.value = f * 6; b.Q.value = 5; p.pan.value = Math.random() * 1.6 - .8; g.gain.value = 0; const n = 2 + Math.random() * 3 | 0; for (let i = 0; i < n; i++) { const s = t + i * .19; for (let k = 0; k < 5; k++) { g.gain.setValueAtTime(.05, s + k * .024); g.gain.linearRampToValueAtTime(.004, s + k * .024 + .02); } g.gain.setValueAtTime(0, s + .13); } o.connect(b); b.connect(g); g.connect(p); p.connect(this.out); o.start(t); o.stop(t + n * .19 + .1); }
  thunder(dist) {
    if (!this.ctx) return; const c = this.ctx, t = c.currentTime + Math.min(5, dist / 900), near = Math.max(.15, 1 - dist / 5200), s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain(); s.buffer = this.noise; s.playbackRate.value = .5 + Math.random() * .2; s.loop = true; f.type = 'lowpass'; f.frequency.setValueAtTime(300 + 2600 * near * near, t); f.frequency.exponentialRampToValueAtTime(70, t + 3.2); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(.9 * near, t + .03); let k = t + .1; for (let i = 0; i < 6; i++) { g.gain.linearRampToValueAtTime((.2 + Math.random() * .6) * near * Math.exp(-i * .4), k); k += .18 + Math.random() * .4; } g.gain.exponentialRampToValueAtTime(.001, k + 1.6); s.connect(f); f.connect(g); g.connect(this.out); s.start(t, Math.random() * 3); s.stop(k + 1.8);
  }
  tick(kind = 0) { if (!this.ctx) return; const c = this.ctx, t = c.currentTime, o = c.createOscillator(), g = c.createGain(); o.type = 'triangle'; o.frequency.setValueAtTime(kind === 2 ? 130 : kind ? 330 : 520, t); o.frequency.exponentialRampToValueAtTime(kind === 2 ? 90 : kind ? 190 : 430, t + .09); g.gain.setValueAtTime(kind === 1 ? .25 : .1, t); g.gain.exponentialRampToValueAtTime(.001, t + .14); o.connect(g); g.connect(this.out); o.start(t); o.stop(t + .16); }
}
