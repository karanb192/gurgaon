// One stick for every device: lean, nose, flap, dive. Up on the stick is up in the air.
const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
const LEAN = { KeyD: 1, ArrowRight: 1, KeyA: -1, ArrowLeft: -1 }, NOSE = { KeyW: 1, ArrowUp: 1, KeyS: -1, ArrowDown: -1 };
const FLAP = ['Space'], DIVE = ['ShiftLeft', 'ShiftRight', 'KeyJ'];

export class Input {
  constructor() {
    this.x = 0; this.y = 0; this.flap = false; this.dive = false; this.keys = new Set(); this.mouse = { x: 0, y: 0, on: false, flap: false, dive: false }; this.touch = { x: 0, y: 0, on: false, flap: false, dive: false };
    this.device = 'keys'; this.invert = false; this.force = null; this.kx = 0; this.ky = 0;
  }
  press(code) { this.keys.add(code); if (code in LEAN || code in NOSE || FLAP.includes(code) || DIVE.includes(code)) { this.device = 'keys'; this.mouse.on = false; } }
  release(code) { this.keys.delete(code); }
  clear() { this.keys.clear(); this.mouse.flap = this.mouse.dive = this.touch.flap = this.touch.dive = this.touch.on = false; }
  /** Called once per physics step. Keys are eased so a tap is a nudge and a hold is a full lean. */
  update(dt) {
    let kx = 0, ky = 0; for (const k of this.keys) { kx += LEAN[k] || 0; ky += NOSE[k] || 0; } kx = clamp(kx, -1, 1); ky = clamp(ky, -1, 1);
    const to = (v, t, up, down) => { const r = (t === 0 || t * v < 0 ? down : up) * dt; return v + clamp(t - v, -r, r); };
    this.kx = to(this.kx, kx, 3.2, 6); this.ky = to(this.ky, ky, 3.4, 5.5);
    let x = this.kx, y = this.ky, flap = FLAP.some(k => this.keys.has(k)), dive = DIVE.some(k => this.keys.has(k)); const m = this.mouse, t = this.touch;
    if (m.on) { x += m.x; y += m.y; flap ||= m.flap; dive ||= m.dive; } if (t.on) { x += t.x; y += t.y; } flap ||= t.flap; dive ||= t.dive;
    const g = typeof navigator !== 'undefined' && navigator.getGamepads ? this._pad() : null; if (g) { x += g.x; y += g.y; flap ||= g.flap; dive ||= g.dive; }
    if (this.invert) y = -y; this.x = clamp(x, -1, 1); this.y = clamp(y, -1, 1); this.flap = flap; this.dive = dive;
    if (this.force) Object.assign(this, { x: 0, y: 0, flap: false, dive: false }, this.force); return this;
  }
  _pad() {
    if ((this._pn = (this._pn || 0) + 1) % 2 && this._pg !== undefined) return this._pg; let o = null;
    for (const p of navigator.getGamepads()) if (p && p.connected && p.axes.length > 1) { const d = v => Math.abs(v) < .12 ? 0 : (v - Math.sign(v) * .12) / .88; o = { x: d(p.axes[0]), y: -d(p.axes[1]), flap: !!(p.buttons[0]?.pressed || p.buttons[7]?.value > .3), dive: !!(p.buttons[1]?.pressed || p.buttons[6]?.value > .3) }; if (o.x || o.y || o.flap || o.dive) { this.device = 'pad'; this.mouse.on = false; } break; }
    return this._pg = o;
  }
  /** Wire up the page. on(action) gets clicks on keys that are not flying keys. */
  attach(el, { on = () => {}, live = () => true, stick } = {}) {
    addEventListener('keydown', e => { if (e.metaKey || e.ctrlKey || e.altKey) return; if (!e.repeat) { on(e.code, e); if (live()) this.press(e.code); } if (live() && (e.code === 'Space' || e.code.startsWith('Arrow'))) e.preventDefault(); });
    addEventListener('keyup', e => this.release(e.code)); addEventListener('blur', () => this.clear());
    const M = this.mouse, aim = e => { const r = Math.min(innerWidth, innerHeight) * .46, dz = v => Math.abs(v) < .05 ? 0 : (v - Math.sign(v) * .05) / .95; M.px = e.clientX; M.py = e.clientY; M.x = clamp(dz((e.clientX - innerWidth / 2) / (r * 1.25)), -1, 1); M.y = clamp(dz(-(e.clientY - innerHeight / 2) / r), -1, 1); };
    el.addEventListener('pointermove', e => { if (e.pointerType !== 'mouse') return; aim(e); if (live() && (Math.abs(e.movementX) + Math.abs(e.movementY) > 1)) { M.on = true; this.device = 'mouse'; } });
    el.addEventListener('pointerdown', e => { if (e.pointerType !== 'mouse') return; on('pointer', e); if (!live()) return; aim(e); M.on = true; this.device = 'mouse'; if (e.button === 0) M.flap = true; if (e.button === 2) M.dive = true; });
    addEventListener('pointerup', e => { if (e.pointerType === 'mouse') { if (e.button === 0) M.flap = false; if (e.button === 2) M.dive = false; } }); el.addEventListener('contextmenu', e => e.preventDefault());
    // touch: a stick appears under the first thumb, anywhere that is not a button
    let id = null, ox = 0, oy = 0; const T = this.touch, R = 58;
    el.addEventListener('pointerdown', e => { if (e.pointerType === 'mouse') return; on('pointer', e); if (!live() || id !== null) return; id = e.pointerId; ox = e.clientX; oy = e.clientY; T.on = true; T.x = T.y = 0; this.device = 'touch'; stick?.(ox, oy, 0, 0); e.preventDefault(); });
    addEventListener('pointermove', e => { if (e.pointerId !== id) return; let dx = e.clientX - ox, dy = e.clientY - oy; const l = Math.hypot(dx, dy); if (l > R) { ox += dx * (1 - R / l); oy += dy * (1 - R / l); dx *= R / l; dy *= R / l; } T.x = dx / R; T.y = -dy / R; stick?.(ox, oy, dx, dy); });
    const up = e => { if (e.pointerId !== id) return; id = null; T.on = false; T.x = T.y = 0; stick?.(null); }; addEventListener('pointerup', up); addEventListener('pointercancel', up);
  }
  button(el, name) { const T = this.touch, set = v => e => { e.preventDefault(); e.stopPropagation(); T[name] = v; this.device = 'touch'; el.classList.toggle('on', v); }; el.addEventListener('pointerdown', e => { set(true)(e); try { el.setPointerCapture(e.pointerId); } catch {} }); for (const n of ['pointerup', 'pointercancel', 'lostpointercapture']) el.addEventListener(n, set(false)); }
}
