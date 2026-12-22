// Everything on the page that is not water: the board, the tarpaulin, the depth staffs, the result.
import * as THREE from '../vendor/three.js';
import { TOOLS } from './plan.js';
import { SITES } from './storms.js';

export const $ = id => document.getElementById(id);
export const SHUT = .5, SLOW = .2, FULL = 3; // metres: cars stop, cars crawl, top of the staff
const ICON = {
  rain: '<path d="M7 15a5 5 0 1 1 1-9.900A7 7 0 0 1 21 8a4 4 0 0 1 0 7"/><path d="M9 19l-2 5M15 18l-2 6M21 19l-2 5"/>',
  pump: '<path d="M4 23V12h9v11zM13 15h6a4 4 0 0 1 4 4v5M8.500 12V6h6"/><path d="M21 27h4"/>', nallah: '<path d="M3 7h4l3 14h8l3-14h4"/><path d="M9 14c2-1.500 3 1.500 5 0s3 1.500 5 0"/>',
  johad: '<ellipse cx="14" cy="14" rx="11" ry="7.500"/><path d="M8 13c2-1.500 4 1.500 6 0s4 1.500 6 0"/>', hump: '<path d="M2 20h5c3 0 3-8 7-8s4 8 7 8h5"/><path d="M12 15l1.500-2M16 16l1-2.500"/>', bund: '<path d="M2 22L9 9h10l7 13z"/><path d="M9 16h2M15 13h2M16 18h2"/>',
  soak: '<path d="M14 25V12M14 17c-6 0-8-3-8-8 5 0 8 3 8 8zM14 14c0-5 3-7 8-7 0 5-3 7-8 7z"/>',
};
export const clock = h => { h = (h % 24 + 24) % 24; let m = Math.floor(h * 60 + .01) % 60, H = Math.floor(h + .0002); return `${(H + 11) % 12 + 1}:${String(m).padStart(2, '0')} ${H < 12 ? 'am' : 'pm'}`; };
export const deep = d => d < .05 ? 'dry' : d < 1 ? Math.round(d * 100) + ' cm' : d.toFixed(1) + ' m';
const el = (t, c, x) => { const e = document.createElement(t); if (c) e.className = c; if (x !== undefined) e.textContent = x; return e; };

export class UI {
  constructor(g) {
    this.g = g; this.v = new THREE.Vector3(); this.staffs = SITES.map((s, i) => { const e = el('button', 'staff'); e.tabIndex = -1; e.append(el('i'), el('b')); e.addEventListener('click', () => g.visit(i)); $('staffs').append(e); return e; });
    this.tools = {}; this.tickQ = []; this.tickT = 0;
  }
  mode(m) { document.body.dataset.mode = m; $('result').hidden = m !== 'result'; $('dock').querySelector('#b-undo').hidden = m !== 'plan' && m !== 'cloud'; const go = $('b-go'); go.hidden = m === 'run'; go.textContent = m === 'cloud' ? 'Dry it out' : 'Let it rain'; this.buildTools(m); }
  buildTools(m) {
    const box = $('tools'), free = m === 'cloud', dbl = m === 'run'; box.replaceChildren(); this.tools = {};
    for (const [k, t] of [...(free ? [['rain', { name: 'Rain' }]] : []), ...Object.entries(TOOLS).filter(([, t]) => free || !t.toy)]) { const b = el('button'); b.innerHTML = `<svg viewBox="0 0 28 28" aria-hidden="true">${ICON[k]}</svg><span></span><small></small>`; b.children[1].textContent = t.name; b.children[2].textContent = k === 'rain' ? 'press and hold' : free ? 'free' : `₹${t.cost * (dbl ? 2 : 1)} cr${k === 'nallah' || k === 'bund' ? ' per 100 m' : ''}`; b.setAttribute('aria-pressed', 'false'); b.addEventListener('click', () => this.g.pick(k)); this.tools[k] = b; box.append(b); }
  }
  tool(k) { for (const [n, b] of Object.entries(this.tools)) b.setAttribute('aria-pressed', n === k); }
  dock(t) { if ($('d-say').textContent !== t) $('d-say').textContent = t; }
  purse(left, note) { $('p-left').textContent = left; $('p-note').textContent = note; }
  hud(name, time, say) { $('h-name').textContent = name; $('h-clock').textContent = time; if (say !== undefined) $('h-say').textContent = say; }
  /** the storm as bars, with a needle for now */
  rain(curve, at) {
    const c = $('h-rain'), g = c.getContext('2d'), W = c.width, H = c.height, n = curve.length, max = Math.max(60, ...curve); g.clearRect(0, 0, W, H); const w = W / n;
    curve.forEach((v, i) => { const h = Math.max(2, v / max * (H - 4)); g.fillStyle = i / n < at ? '#1d5f9f' : 'rgba(23,25,26,.38)'; g.fillRect(i * w + .5, H - h, w - 1.5, h); }); if (at >= 0) { g.fillStyle = '#17191a'; g.fillRect(Math.min(W - 3, at * W - 1.5), 0, 3, H); }
  }
  staff(e, d, peak, name, o = {}) {
    e.style.setProperty('--d', Math.min(100, d / FULL * 100)); const s = d > SHUT ? 'shut' : d > SLOW ? 'slow' : ''; e.classList.toggle('shut', s === 'shut'); e.classList.toggle('slow', s === 'slow'); const b = e.lastElementChild, t = name + '|' + (o.sub ?? (d > .05 ? deep(d) : '')); if (e._t !== t) { e._t = t; b.replaceChildren(name); const [, sub] = t.split('|'); if (sub) b.append(el('span', '', sub)); }
  }
  place(cam, sites, depth, W, H) {
    const used = []; SITES.map((s, i) => { const v = this.v.set(sites[i].lx, sites[i].y + 1, sites[i].lz), d = v.distanceTo(cam.position); v.project(cam); return { i, d, x: (v.x + 1) / 2 * W, y: (1 - v.y) / 2 * H, on: v.z < 1 && Math.abs(v.x) < 1.05 && v.y > -1.05 && v.y < 1.25 && (d < 2600 || cam.position.y - sites[i].y > 350) }; }).sort((a, b) => a.d - b.d).forEach(p => {
      const e = this.staffs[p.i]; e.style.visibility = p.on ? '' : 'hidden'; if (!p.on) return; const far = p.d > 2600 || W < 760; e.classList.toggle('far', far); let y = p.y; for (let k = 0; k < 6; k++) { const hit = used.find(u => Math.abs(u.x - p.x) < (far ? 92 : 150) && Math.abs(u.y - y) < (far ? 26 : 104)); if (!hit) break; y = hit.y - (far ? 27 : 106); } used.push({ x: p.x, y }); e.style.transform = `translate(${p.x.toFixed(1)}px,${y.toFixed(1)}px)`; e.style.zIndex = 900 - Math.round(p.d / 20); this.staff(e, depth[p.i].max, 0, far ? SITES[p.i].short : SITES[p.i].name);
    });
  }
  say(t, hold = 4.2) { this.tickQ.push([t, hold]); if (this.tickQ.length > 2) this.tickQ.shift(); }
  hush() { this.tickQ.length = 0; this.tickT = 0; $('tick').classList.remove('on'); }
  update(dt) { if ((this.tickT -= dt) < 0) { const q = this.tickQ.shift(); if (q) { $('tick').textContent = q[0]; $('tick').classList.add('on'); this.tickT = q[1]; } else if (this.tickT < -.1) $('tick').classList.remove('on'); } }
  tip(x, y, t, bad) { const c = $('cursor'); c.hidden = !t; if (!t) return; c.textContent = t; c.className = bad ? 'no' : ''; c.style.transform = `translate(${Math.min(innerWidth - 280, x + 16)}px,${Math.min(innerHeight - 70, y + 18)}px)`; }
  result(R) {
    $('r-head').textContent = R.head; $('r-line').textContent = R.line; $('r-note').textContent = ''; $('r-staffs').replaceChildren(...SITES.map((s, i) => { const e = el('button', 'staff'); e.append(el('i'), el('b')); const x = R.sites[i]; this.staff(e, x.peak, 0, s.short, { sub: x.shut ? `shut ${x.shut} min` : x.peak > SLOW ? 'slow, but open' : 'open' }); e.classList.toggle('shut', x.shut > 0); if (R.base) { const u = el('u'); u.style.setProperty('--p', Math.min(100, R.base[i].peak / FULL * 100)); u.title = 'High-water mark if you had done nothing'; e.firstElementChild.append(u); } e.addEventListener('click', () => this.g.visit(i, true)); return e; }));
  }
}
