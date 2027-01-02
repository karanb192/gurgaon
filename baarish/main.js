import * as THREE from '../vendor/three.js';
import { loadCity } from '../lib/city.js';
import { FloodSim, loadGrid, capable, N, cellMid } from './sim.js';
import { SITES, ORDER, KINDS, makeStorm, dailyStorm, rainAt } from './storms.js';
import { TOOLS, design } from './plan.js';
import { Sky, Streaks, AIR, rainMM } from './sky.js';
import { Water } from './water.js';
import { Works } from './works.js';
import { Rig } from './camera.js';
import { Sound } from './sound.js';
import { Traffic } from './traffic.js';
import { Commute } from './commute.js';
import { card, text } from './card.js';
import { UI, $, SHUT, clock, deep } from './ui.js';

const phone = matchMedia('(pointer:coarse)').matches || innerWidth < 700, still = matchMedia('(prefers-reduced-motion:reduce)').matches, BUDGET = 50;
const q = { phone, mirror: !phone, range: phone ? 3200 : 9000, pr: Math.min(devicePixelRatio, phone ? 1.25 : 1.5) };
const MONSOON = ['#5f6440', '#73735c', '#7b7a72', '#3f6424', '#3c5a25', '#3f6e2a', '#3c4f49', '#586a2a', '#74726a', '#6f6446', '#5f6440', '#55602f'];
const VIEW = phone ? { x: 2222, z: -4205, d: 215, yaw: .5, pitch: .13, look: -34 } : { x: 2214, z: -4200, d: 185, yaw: .5, pitch: .085, look: 2 };
const OVER = phone ? { x: -900, z: 300, d: 12500, yaw: 0, pitch: 1.12 } : { x: -1250, z: 1000, d: 9300, yaw: 0, pitch: .98 }; // all nine chowks in one look
const bar = p => $('load').querySelector('i').style.setProperty('--p', p);

const canvas = $('c'), r = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
if (!capable(r)) throw new Error('no float render targets');
r.setPixelRatio(q.pr); r.toneMapping = THREE.ACESFilmicToneMapping;
const scene = new THREE.Scene(), cam = new THREE.PerspectiveCamera(46, 1, 1, 26000);
const size = () => { r.setSize(innerWidth, innerHeight, false); cam.aspect = innerWidth / innerHeight; cam.fov = cam.aspect < 1 ? 60 : 46; cam.updateProjectionMatrix(); }; size(); addEventListener('resize', size);
canvas.addEventListener('webglcontextlost', e => { e.preventDefault(); r.setAnimationLoop(null); $('load').classList.remove('off'); window.__fail('The graphics chip ran out of patience. Reload the page to start again.'); });

const [city, grid] = await Promise.all([loadCity(undefined, p => bar(p * .6)), loadGrid()]);
try { const L = await import('../lib/landmarks.js'); L.addLandmarks(city); } catch (e) { console.info('No landmarks:', e.message); }
scene.add(city.build({ palette: MONSOON, range: q.range, treeRange: phone ? 600 : 1800, nearTrees: phone ? 60 : 260, treeColors: ['#6c8742', '#77874c', '#5f7d39'], shadows: false }));
const sky = new Sky(scene, city, q), sim = new FloodSim(r, city, grid, SITES.map(s => ({ ...s }))), works = new Works(scene, city, sim, grid.drains), water = new Water(scene, r, city, sim, q), streaks = new Streaks(scene, phone ? 1800 : 6500), rig = new Rig(cam, city, canvas), traffic = new Traffic(scene, city, sim, q), commute = new Commute(city, sim), sound = new Sound();
for (const [i, s] of sim.sites.entries()) { // stand back along the underpass, so a visit looks into it
  s.y = city.ground(s.lx, s.lz); let xx = 0, xz = 0, zz = 0; for (const k of sim.siteCells[i]) { const x = cellMid(k % N) - s.lx, z = cellMid(k / N | 0) - s.lz; if (Math.hypot(x, z) > 130) continue; xx += x * x; xz += x * z; zz += z * z; } const a = .5 * Math.atan2(2 * xz, xx - zz); s.yaw = Math.atan2(Math.cos(a), Math.sin(a)) + .32; s.vx = s.lx; s.vz = s.lz;
}
const soaked = [city.materials.concrete, city.metroMesh?.material].filter(Boolean).map(m => [m, m.color.clone()]); // the engine wets streets and walls; bridges and lids are done here
sky.onThunder = d => sound.thunder(d);

const G = window.__game = { ready: false, state: 'load', THREE, city, sim, sky, water, works, rig, traffic, commute, r, cam, scene, AIR, SITES, TOOLS, design, makeStorm, sound, q,
  storm: null, list: [], base: null, last: null, speed: 1, tool: null, pts: [], pour: null, poured: 0, shutN: 0 };
const ui = G.ui = new UI(G), DRY = { steady: 0, clouds: [] };
let snap = null, snapN = -1, mapOn = 0, cap = phone ? 4 : 12, acc = 0, state = SITES.map(() => 0), live = SITES.map(() => 0), tourT = 0, chatT = 14, rain = DRY, hover = null, peakView = false;

// ---- the storm clock. Rain changes and scores are taken on fixed simulation steps, so the same plan always gets the same answer.
const mode = m => { G.state = m; ui.mode(m); };
const curveOf = s => Array.from({ length: 60 }, (_, i) => { const w = rainAt(s, i / 60 * s.mins); return SITES.reduce((a, p) => a + rainMM(w, p.x, p.z), 0) / SITES.length * .5 + Math.max(...SITES.map(p => rainMM(w, p.x, p.z))) * .5; });
function advance(n) {
  while (n > 0) { if (sim.steps % 30 === 0) { rain = G.pour !== null || G.state === 'cloud' ? cloudRain() : rainAt(G.storm, sim.steps / 60); sim.setRain(rain.steady, rain.clouds); if (sim.steps % 60 === 0) sim.log(sim.steps / 60); } const k = Math.min(n, 30 - sim.steps % 30); sim.step(k); n -= k; }
}
const cloudRain = () => ({ steady: 0, clouds: G.pour ? [{ x: G.pour.x, z: G.pour.z, r: 900, mm: 320 * G.pour.k }] : [] });
function tally() { const n = Math.min(512, G.storm.mins), L = sim.readLog(n); return L.map(a => ({ shut: a.filter(d => d > SHUT).length, peak: Math.max(...a), end: a[n - 1] })); }

function reset(list) { G.list = list; sim.setWorks(list); sim.reset(); works.draw(list); state.fill(0); live.fill(0); snap = null; snapN = -1; sim.siteDepth.forEach(s => { s.max = s.mean = s.peak = 0; }); sim.packed?.fill(0); peakView = false; ui.hush(); acc = 0; }
function begin(storm) { window.__played?.('baarish'); G.storm = storm; G.curve = curveOf(storm); G.base = G.last = null; reset([]); G.speed = 4; mode('watch'); ui.hud(storm.name, clock(storm.start), 'First, the city as it stands. Watch where the water goes; you will want to know.'); speedBtn(4); tourT = 0; rig.free = true; rig.go(OVER, 2.5); setMap(false); }
function plan() {
  mode('plan'); ui.hush(); G.speed = 0; peakView = true; sim.updateView(true); setMap(true); pick(null); const b = G.base, n = b.filter(x => x.shut).length;
  ui.hud(G.storm.name, `${n} of 9 shut`, G.last ? 'Blue shows where your last attempt left water. Same storm, new plan.' : `Blue shows how deep it got. With no help, ${n} chowks went under. You have ₹${BUDGET} crore and the same storm coming back.`); ui.rain(G.curve, -1); purse(); rig.go(OVER, 2);
}
function run() { reset(G.list); mode('run'); G.speed = 1; speedBtn(1); setMap(false); pick(null); ui.hud(G.storm.name, clock(G.storm.start), G.list.length ? 'Your works are in. You can still build in the rain, at double rates.' : 'No works at all. Bold. You can still build in the rain, at double rates.'); purse(); tourT = 6; }
const spent = () => Math.round(G.list.reduce((a, w) => a + w.cost, 0) * 10) / 10;
function purse() { if (G.state === 'cloud') return; const left = Math.round((BUDGET - spent()) * 10) / 10; ui.purse(`₹${left} cr`, G.state === 'run' ? 'left, rates doubled' : `left of ₹${BUDGET} cr`); }

const HEAD = (f, open) => open === 9 ? 'All nine chowks stayed open. Nobody will believe you.' : f >= .75 ? 'Traffic moved. People are suspicious.' : f >= .5 ? 'Half the usual disaster. That is a record.' : f >= .25 ? 'Better than last year. Nobody noticed.' : f > .03 ? 'Slightly less wet, at considerable expense.' : f >= -.03 ? 'Exactly as wet as before, but now with plaques.' : 'You have made it worse. A career in town planning awaits.';
function finish() {
  const sites = tally(); if (G.state === 'watch') { G.base = sites; plan(); return; }
  G.last = sites; const shut = sites.reduce((a, s) => a + s.shut, 0), was = G.base.reduce((a, s) => a + s.shut, 0), open = sites.filter(s => !s.shut).length, f = was ? 1 - shut / was : 0, wasOpen = G.base.filter(s => !s.shut).length;
  const R = G.result = { storm: G.storm, sites, base: G.base, shut, was, open, f, cost: spent(), head: HEAD(f, open), line: `${open} of 9 chowks stayed open, against ${wasOpen} if nobody had bothered. Shut time went from ${hm(was)} to ${hm(shut)}, for ₹${spent()} crore.` };
  ui.hush(); mode('result'); G.speed = 0; ui.result(R); drive(); setMap(false); visit(scene1(sites)); sound.tick(2);
}
// ---- the drive home
const pick2 = (() => { try { return JSON.parse(localStorage.getItem('baarish.drive')) || []; } catch { return []; } })();
function drive() {
  const box = $('r-drive'), pl = commute.places(), names = pl.map(p => p[0]), sel = (v, d) => { const s = document.createElement('select'); for (const n of names) s.append(new Option(n, n)); s.value = names.includes(v) ? v : names.includes(d) ? d : names[0]; return s; }, a = sel(pick2[0], 'Cyber City'), b = sel(pick2[1], 'Sector 56'), out = document.createElement('span'); a.setAttribute('aria-label', 'Office'); b.setAttribute('aria-label', 'Home'); box.replaceChildren('Your drive home, from ', a, ' to ', b, out);
  const go = () => { const at = n => pl.find(p => p[0] === n)[1], dry = commute.time(at(a.value), at(b.value), null), S = snap, wet = S ? commute.time(at(a.value), at(b.value), (x, z) => sim.depthNear(x, z, S.d)) : dry, m = v => hm(Math.max(1, Math.round(v))), jam = wet * (1 + .12 * snapN); out.textContent = !isFinite(dry) ? ': no road between these two on this map.' : !isFinite(wet) ? `: ${m(dry)} on a dry evening. Tonight there is no dry way through. Ask the office about dinner.` : `: ${m(dry)} on a dry evening, ${m(jam)} at the worst of it.${jam > dry * 3 ? ' You could have walked.' : ''}`; G.driveText = isFinite(dry) ? `${a.value} to ${b.value}: ${isFinite(wet) ? m(jam) + ', against ' + m(dry) + ' dry' : 'no way through, stay for dinner'}.` : ''; try { localStorage.setItem('baarish.drive', JSON.stringify([a.value, b.value])); } catch { } };
  a.onchange = b.onchange = go; go();
}
async function photo() {
  const R = G.result, w = scene1(R.sites), s = sim.sites[w], keep = { ...rig.now }, a = cam.aspect, f = cam.fov, P = r.getPixelRatio(); R.where = SITES[w].name + (R.sites[w].peak > .05 ? ', ' + deep(R.sites[w].peak) : ''); busy = true;
  r.setPixelRatio(1); r.setSize(1080, 610, false); cam.aspect = 1080 / 610; cam.fov = 46; cam.updateProjectionMatrix(); const v = vista(w); rig.go({ x: v.x, z: v.z, d: 95, yaw: v.yaw, pitch: v.pitch }, 0); rig.push = 0; rig.place(); await city.warm(v.x, v.z, 1200); G.hour = 18.9; rain = { steady: 45, clouds: [] }; for (let i = 0; i < 6; i++) city.update(cam, 30); draw(.016); G.hour = null;
  const c = document.createElement('canvas'); c.width = 1080; c.height = 610; c.getContext('2d').drawImage(r.domElement, 0, 0); r.setPixelRatio(P); cam.fov = f; cam.aspect = a; size(); rig.go(keep, 0); busy = false; return card(c, R, G.driveText);
}
const note = t => { $('r-note').textContent = t; };
$('b-share').onclick = async () => { const t = text(G.result, G.driveText); try { await navigator.clipboard.writeText(t); note('Copied. Paste it in the family group.'); } catch { note(t); } };
$('b-photo').onclick = async () => { note('Developing the picture.'); try { const b = await photo(), f = new File([b], 'baarish.png', { type: 'image/png' }); G.lastPhoto = b; if (phone && navigator.canShare?.({ files: [f] })) { await navigator.share({ files: [f] }); note(''); return; } const u = URL.createObjectURL(b), l = document.createElement('a'); l.href = u; l.download = 'baarish.png'; l.click(); setTimeout(() => URL.revokeObjectURL(u), 5000); note('Saved to your downloads.'); } catch (e) { note(e.name === 'AbortError' ? '' : 'The picture did not come out. Take a screenshot instead.'); } };
const hm = m => m < 60 ? `${m} min` : `${Math.floor(m / 60)} h ${m % 60 ? m % 60 + ' min' : ''}`.trim();

// ---- just rain
function cloud() { G.storm = { name: 'Your own cloud', start: 16.5, mins: 1e9, steady: 0, clouds: [] }; G.base = null; reset([]); G.poured = 0; mode('cloud'); G.speed = 2; G.best = +(localStorage.getItem('baarish.cloud') || 0); speedBtn(1); G.pour = null; ui.hud('Your own cloud', '', 'Press and hold anywhere to rain there. Shut all nine chowks with as little rain as you can.' + (G.best ? ` Your best is ${G.best.toLocaleString('en-IN')} pools.` : '')); setMap(false); pick('rain'); rig.go({ x: 600, z: -200, d: phone ? 9500 : 5600, yaw: .3, pitch: .72 }, 2); G.won = false; }
const pourAt = (x, y) => { if (x === null) { if (G.pour) G.pour.off = true; return; } const h = rig.hit(x, y); if (h) G.pour = { k: G.pour?.k || 0, x: h.x, z: h.z }; };
rig.onHold = pourAt;

// ---- building
function pick(t) { if (t && t === G.tool && t !== 'rain') t = null; G.tool = t; G.pts = []; ui.tool(t); works.preview(null, []); ui.tip(0, 0, ''); rig.hold = t === 'rain'; say(); sound.tick(); canvas.style.cursor = t ? 'crosshair' : 'grab'; if (t && t !== 'rain' && rig.now.d > 5200) rig.go({ d: 4600 }, .9); }
const TAP = phone ? s => s.replace('Drag to move, right-drag to turn, scroll to zoom.', 'Two fingers turn and zoom.').replace('Right-drag or two fingers to turn, scroll or pinch to zoom.', 'Two fingers turn and zoom.').replace(/\bclick\b/g, 'tap').replace(/\bClick\b/g, 'Tap') : s => s;
function say() { const t = G.tool, T = TOOLS[t]; ui.dock(TAP(!t ? G.state === 'run' ? 'Pick a tool to build during the storm.' : G.list.length ? `${G.list.length} ${G.list.length === 1 ? 'work' : 'works'} sanctioned. Add more, or let it rain.` : 'Pick a tool, then click the map. Drag to move, right-drag to turn, scroll to zoom.' : t === 'rain' ? 'Press and hold on the city to pour. Right-drag or two fingers to turn, scroll or pinch to zoom.' : `${phone && G.pts.length ? '' : T.hint} ${T.steps[G.pts.length]}`.trim())); }
const money = d => G.state === 'cloud' ? 0 : G.state === 'run' ? d.cost * 2 : d.cost;
const judge = p => { const d = design(sim, G.tool, [...G.pts, p], G.list), c = money(d); if (d.ok && G.state !== 'cloud' && spent() + c > BUDGET) return { ...d, ok: false, why: `₹${c} crore. You do not have it.` }; return d; };
function aim(x, y) { hover = [x, y]; if (!G.tool || G.tool === 'rain') return; const h = rig.hit(x, y); if (!h) return ui.tip(0, 0, ''); const p = [h.x, h.z], T = TOOLS[G.tool], ready = G.pts.length + 1 >= T.points, d = ready ? judge(p) : { ok: true }; works.preview(G.tool, [...G.pts, p], d.ok); ui.tip(x, y, ready ? d.ok ? (G.state === 'cloud' ? 'Build here' : `₹${money(d)} crore`) + (d.top > 3.2 ? `, digging ${d.top.toFixed(1)} m deep` : '') : d.why : '', !d.ok); }
function place(x, y) {
  if (!G.tool || G.tool === 'rain') return; const h = rig.hit(x, y); if (!h) return; const p = [h.x, h.z], T = TOOLS[G.tool];
  if (G.pts.length + 1 < T.points) { G.pts.push(p); say(); sound.tick(); works.preview(G.tool, G.pts, true); return; }
  const d = judge(p); if (!d.ok) { ui.dock(d.why || 'Not there.'); ui.tip(x, y, d.why, true); sound.tick(2); if (T.points === 1 || G.pts.length) return; }
  build(d);
}
function build(d) { d.work.cost = money(d); G.list = [...G.list, d.work]; sim.setWorks(G.list); works.draw(G.list); if (peakView) sim.updateView(true); G.pts = []; works.preview(null, []); purse(); say(); sound.tick(1); }
rig.onTap = (x, y) => place(x, y); rig.onHover = aim; rig.onMove = () => { tourT = 25; };

// ---- looking around
/** The spot and direction from which most open water in this underpass can be seen, past buildings and trench walls. */
function vista(i) {
  const s = sim.sites[i]; if (s.view) return s.view; const open = []; for (const k of sim.siteCells[i]) { const x = cellMid(k % N), z = cellMid(k / N | 0), g = city.ground(x, z), u = city.surface(x, z, g + 1.5); if (u.kind === 'under') open.push({ x, z, k, y: sim.bed[k * 4] + 1.2, dip: g - sim.bed[k * 4] }); }
  const rail = (city.metroLines || []).flatMap(m => m.pts || []).filter(p => Math.hypot(p.x - s.lx, p.z - s.lz) < 700), under = (x, y, z) => rail.some(p => Math.abs(p.x - x) < 9 && Math.abs(p.z - z) < 9 && Math.abs(p.y - y) < 4);
  let best = { n: -1 }; const aims = open.filter(c => c.dip > 2.2).filter((_, j, l) => j % Math.max(1, l.length / 7 | 0) === 0), pitch = .27, d = phone ? 120 : 95;
  for (const t of aims) for (let a = 0, n = city.nearestRoad(t.x, t.z, 16, r => Math.min(...r.off) < -2), axis = n ? Math.atan2(n.dx, n.dz) : s.yaw; a < 12; a++) { // along the underpass, never across it
    const yaw = axis + (a >= 6 ? Math.PI : 0) + (a % 6 - 2.5) * .2, g = city.ground(t.x, t.z), cx = t.x + Math.sin(yaw) * Math.cos(pitch) * d, cz = t.z + Math.cos(yaw) * Math.cos(pitch) * d, cy = g + Math.sin(pitch) * d; if (city.buildingAt(cx, cz) >= 0 || city.collide(cx, cz, 18, cy)) continue; let n = 0;
    for (const c of open) { const dx = c.x - cx, dz = c.z - cz, L = Math.hypot(dx, dz), f = -(dx * Math.sin(yaw) + dz * Math.cos(yaw)) / L; if (f < .82 || L > 190) continue; let ok = 1; for (let q = 1; q < 14; q++) { const w = q / 14, x = cx + dx * w, z = cz + dz * w, y = cy + (c.y - cy) * w, gr = city.ground(x, z); if (y < gr && !sim.trench[(Math.floor((z + 6100) / 12200 * N)) * N + Math.floor((x + 6100) / 12200 * N)]) { ok = 0; break; } if (under(x, y, z)) { ok = 0; break; } if (y < gr + 45) { const b = city.buildingAt(x, z); if (b >= 0 && city.top(b) > y) { ok = 0; break; } } } n += ok * Math.min(1, 80 / L) * Math.min(1, c.dip / 3); }
    if (n > best.n) best = { n, x: t.x, z: t.z, d, yaw, pitch };
  }
  return s.view = best.n > 0 ? best : { x: s.lx, z: s.lz, d: 170, yaw: s.yaw, pitch: .4 };
}
G.vista = vista;
/** The chowk whose flood photographs best: some keep their water under a lid. Weights judged by eye from all nine views. */
const SHOWS = [.4, .5, 3, .3, 1.2, .6, .5, 2.5, .6], scene1 = L => { const v = L.map((s, i) => Math.min(3, s.peak) * SHOWS[i]); return v.indexOf(Math.max(...v)); };
function visit(i, close) { const v = vista(i); tourT = 14; rig.go({ x: v.x, z: v.z, d: v.d, yaw: v.yaw, pitch: v.pitch, spin: still ? 0 : .012 }, 2.4); }
G.visit = visit; G.pick = pick;
const setMap = on => { mapOn = on ? 1 : 0; $('b-map').setAttribute('aria-pressed', !!on); };
const speedBtn = s => { for (const b of $('h-speed').children) b.setAttribute('aria-pressed', +b.dataset.s === s); };
for (const b of $('h-speed').children) b.addEventListener('click', () => { G.speed = +b.dataset.s; speedBtn(G.speed); sound.tick(); });

// ---- lines from the street
const LINES = {
  shut: ['{n} is shut. The stream it was built on has come home.', '{n} now has a deep end.', '{n} has gone under. An auto is quoting a flat rate to cross.', '{n} is closed to cars and open to ducks.', '{n} is now a lake-view property. Rents rise accordingly.', '{n}: a hatchback has been reclassified as a boat.', '{n} has filled. Someone is filming it vertically.', '{n} is under. The signal still works, for nobody.', '{n} has flooded, to the surprise of the calendar.'],
  open: ['{n} is open again. Everyone honks at once.', '{n} has drained. One slipper remains.', '{n} is passable. It smells like a decision was made.', '{n} is back. The tea stall never left.'],
  chat: ['The office group says: stuck, start without me.', 'Paper boats are now the fastest thing on MG Road.', 'Pakora demand is up in every sector.', 'The power has gone, and the inverters have taken it personally.', 'A cab has accepted your ride. It is eleven minutes away. It was eleven minutes away an hour ago.', 'Somebody has written "work from home today?" and four hundred people have liked it.', 'The basement parking has become a basement.', 'A dog is standing on a divider, looking like the only one with a plan.'],
};
const deck = {}; const line = (k, n = '') => { const d = deck[k]?.length ? deck[k] : (deck[k] = [...LINES[k]].sort(() => Math.random() - .5)); return d.pop().replace('{n}', n); };
function watchSites() { sim.siteDepth.forEach((s, i) => { const now = s.max > SHUT ? 1 : s.max < SHUT * .8 ? 0 : state[i]; if (now !== state[i]) { state[i] = now; ui.say(line(now ? 'shut' : 'open', SITES[i].name)); if (now) chatT = 9; } }); G.shutN = state.reduce((a, b) => a + b, 0); }

// ---- buttons
const wake = () => sound.start(); addEventListener('pointerdown', wake, { capture: true }); addEventListener('keydown', wake, { capture: true });
const soundBtn = () => { $('b-sound').textContent = sound.on ? 'Sound on' : 'Sound off'; $('b-sound').setAttribute('aria-pressed', sound.on); }; soundBtn();
$('b-sound').onclick = () => { sound.mute(!sound.on); soundBtn(); }; $('b-map').onclick = () => setMap(!mapOn); $('b-daily').onclick = () => begin(dailyStorm()); $('b-cloud').onclick = cloud;
$('b-pick').onclick = () => { $('storms').hidden = !$('storms').hidden; }; $('b-menu').onclick = title; $('b-next').onclick = () => { title(); $('storms').hidden = false; };
$('b-go').onclick = () => G.state === 'cloud' ? cloud() : run(); $('b-undo').onclick = () => { if (G.pts.length) { G.pts = []; works.preview(null, []); say(); return; } if (!G.list.length) return; G.list = G.list.slice(0, -1); sim.setWorks(G.list); works.draw(G.list); if (peakView) sim.updateView(true); purse(); say(); sound.tick(2); };
$('b-again').onclick = plan;
for (const k of ORDER) { const b = document.createElement('button'), s = document.createElement('span'); b.textContent = KINDS[k].name; s.textContent = KINDS[k].blurb; b.append(s); b.onclick = () => begin(makeStorm(k)); $('storms').append(b); }
addEventListener('keydown', e => { if (e.repeat || e.metaKey || e.ctrlKey) return; if (e.code === 'Escape') { if (G.pts.length) { G.pts = []; works.preview(null, []); say(); } else if (G.tool && G.tool !== 'rain') pick(G.state === 'cloud' ? 'rain' : null); } if (e.code === 'KeyM') $('b-sound').click(); if (e.code === 'KeyF') $('b-map').click(); const n = +e.key; if (n >= 1 && n <= Object.keys(ui.tools).length && ['plan', 'run', 'cloud'].includes(G.state)) pick(Object.keys(ui.tools)[n - 1]); });

const FRONT = { name: '', start: 18.35, mins: 900, steady: 20, clouds: [[2230, -4100, 1700, 330, -20, 30, 0, 0], [2230, -4100, 1900, 75, 10, 870, 0, 0]] }; // the title's own cloudburst, parked over Cyber City
function title() { G.storm = FRONT; G.curve = curveOf(G.storm); reset([]); G.tool = null; rig.hold = false; works.preview(null, []); ui.tip(0, 0, ''); mode('title'); $('storms').hidden = true; setMap(false); G.speed = 5; rig.go({ ...VIEW, spin: still ? 0 : .004 }, G.ready ? 2 : 0); }

// ---- every frame
function draw(dt) {
  const min = sim.steps / 60, plann = G.state === 'plan', w = plann || G.state === 'result' && min >= G.storm.mins && !G.hour ? DRY : rain, local = rainMM(w, cam.position.x, cam.position.z), wet = plann ? .35 : Math.min(1, min / 12);
  G.gloom = plann ? .25 : G.state === 'title' ? .9 : Math.min(1, min / 14); sky.set(G.hour ?? (plann ? 12.5 : G.storm.start + (G.state === 'cloud' ? Math.min(2.5, min / 60) : min / 60)), G.gloom); city.uniforms.uNight.value = sky.night * .8; city.uniforms.uWet.value = wet; if (city.uniforms.uTime) city.uniforms.uTime.value += dt;
  const k = 1 - .38 * wet; for (const [m, c] of soaked) m.color.copy(c).multiplyScalar(k); const h = cam.position.y - rig.gy; r.toneMappingExposure = 1 + .35 * Math.min(1, Math.max(0, (h - 300) / 2500));
  sky.gloom = G.gloom; sky.update(dt, cam, w, still); const px = 2 * Math.tan(cam.fov * Math.PI / 360) / innerHeight; streaks.u.uPx.value = px / q.pr; streaks.update(dt, local, sky); works.update(px);
  water.u.uMap.value += (Math.max(mapOn, .62 * Math.min(1, Math.max(0, (h - 130) / 1150))) - water.u.uMap.value) * Math.min(1, dt * 6);
  traffic.update(G.speed || G.state === 'result' ? dt : 0, cam, rig.now, Math.max(sky.night, wet * .5), AIR.uMisc.value.y);
  city.update(cam); water.update(cam, sky, local);
  water.mirror(cam, sim.levelNear(rig.now.x, rig.now.z), [streaks.mesh, works.lines, works.ghost]);
  r.render(scene, cam);
  return { h, local };
}
let last = performance.now(), slow = 16, poll = 0, busy = false;
function frame(now) {
  if (busy) { last = now; return; }
  const raw = now - last, dt = Math.min(.1, raw / 1000); last = now; slow += (Math.min(raw, 200) - slow) * .05; if (slow > 38) cap = Math.max(G.state === 'watch' ? 9 : G.state === 'title' ? 2 : 4, cap * .985); else if (slow < 20 || slow > 32 && slow < 34.5) cap = Math.min(phone ? 6 : 16, cap + .04); // 33 ms is a battery saver holding the screen at 30, not a struggling machine
  rig.update(dt); const st = G.state, over = G.storm.mins * 60;
  if (st !== 'plan' && st !== 'result') {
    acc += (st === 'title' ? sim.steps < 1500 ? 6 : .5 : G.speed) * (st === 'watch' ? 105 : 85) * dt; let n = Math.min(Math.floor(cap), Math.floor(acc)); acc = Math.min(acc - n, 20); n = Math.min(n, over - sim.steps);
    if (G.pour) { G.pour.k = Math.min(1, Math.max(0, G.pour.k + dt * (G.pour.off ? -1.6 : 2.2))); if (G.pour.off && !G.pour.k) G.pour = null; }
    if (n > 0) { advance(n); sim.updateView(); if (st === 'cloud') G.poured = sim.totals?.rain || 0; }
    if ((poll -= dt) < 0) { poll = .16; sim.poll().then(() => { if (sim.packed && G.state === st) { water.mark(sim.packed); if (st !== 'title') watchSites(); if (st === 'run' && G.shutN >= snapN && sim.steps > (snap?.at || 0) + 300) { snapN = G.shutN; snap = { at: sim.steps, d: sim.packed.slice() }; } } }); }
    if (sim.steps >= over && st !== 'title') finish(); else if (sim.steps >= over) reset([]);
  }
  const min = sim.steps / 60, plann = G.state === 'plan'; if (st === 'watch' && !rig.move && (tourT -= dt) < 0 && sim.steps > 1500) { tourT = 7; let b = 0; sim.siteDepth.forEach((s, i) => { if (i !== G.at && s.max > sim.siteDepth[b].max) b = i; }); G.at = b; const s = sim.sites[b]; rig.go({ x: s.lx, z: s.lz, d: 900, yaw: rig.now.yaw + .5, pitch: .5, spin: still ? 0 : .03 }, 2.6); }
  const { h, local } = draw(dt);
  if (st !== 'title' && st !== 'result') { ui.place(cam, sim.sites, plann ? G.shown || (G.last || G.base).map(s => ({ max: s.peak })) : sim.siteDepth, innerWidth, innerHeight); ui.update(dt); }
  if (st === 'watch' || st === 'run') { ui.hud(G.storm.name, clock(G.storm.start + min / 60)); ui.rain(G.curve, min / G.storm.mins); if ((chatT -= dt) < 0) { chatT = 16; if (min > 25) ui.say(line('chat')); } }
  if (st === 'cloud') { ui.hud('Your own cloud', `${G.shutN} of 9 shut`); const pools = Math.round(G.poured / 2500); ui.purse(`${pools.toLocaleString('en-IN')} pools`, 'of rain, Olympic size'); if (G.shutN === 9 && !G.won) { G.won = true; const rec = !G.best || pools < G.best; if (rec) try { localStorage.setItem('baarish.cloud', pools); } catch { } ui.hud('Your own cloud', '', `All nine shut, with ${pools.toLocaleString('en-IN')} pools of rain.${rec ? ' That is your record. The city would like a word.' : ` Your best is still ${G.best.toLocaleString('en-IN')}.`}`); sound.tick(1); } }
  sound.update(dt, local, h, Math.min(1, G.shutN / 3), sky.night);
}

// ---- hooks for tests
Object.assign(G, { begin, plan, run, finish, title, cloud, spent, build, reset, tally, setMap, rainAt,
  setRain(mm) { G.storm = { ...makeStorm('office'), name: 'Test', steady: mm, clouds: [], mins: 1e6 }; G.storm.start = 16; },
  forward(minutes) { const n = Math.round(minutes * 60); return (async () => { for (let i = 0; i < n; i += 120) { advance(Math.min(120, n - i)); if (i % 600 === 0) { sim.readTotals(); await new Promise(f => setTimeout(f)); } } sim.updateView(); await sim.poll(); if (sim.packed) water.mark(sim.packed); sim.readSites(); sim.readTotals(); })(); },
  depth: (x, z) => sim.probe(x, z).depth, look: (x, z, d, yaw = 0, pitch = .4) => { tourT = 1e9; rig.go({ x, z, d, yaw, pitch }, 0); return city.warm(x, z, Math.min(q.range, d * 2 + 900)); } });
title(); rig.update(0); await city.warm(rig.now.x, rig.now.z, phone ? 900 : 1600, p => bar(.6 + p * .4)); frame(performance.now());
$('load').classList.add('off'); G.ready = true; r.setAnimationLoop(frame);
