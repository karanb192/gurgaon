// The loop: city, air, bird, camera, story, and the wiring between them.
import * as THREE from '../vendor/three.js';
import { loadCity } from '../lib/city.js';
import { Sky } from './sky.js';
import { Air } from './air.js';
import { Solids } from './solids.js';
import { Flight } from './flight.js';
import { Kite } from './bird.js';
import { Input } from './input.js';
import { Rig } from './camera.js';
import { Life } from './life.js';
import { Story, SIGHTS } from './story.js';
import { Stage } from './stage.js';
import { Sound } from './sound.js';
import { Hud, span } from './hud.js';

const $ = id => document.getElementById(id), clamp = (v, a, b) => v < a ? a : v > b ? b : v, lerp = (a, b, t) => a + (b - a) * t;
const store = { get(k, d) { try { return JSON.parse(localStorage.getItem('cheel.' + k)) ?? d; } catch { return d; } }, set(k, v) { try { localStorage.setItem('cheel.' + k, JSON.stringify(v)); } catch { /* private window: play on without saving */ } } };
const url = new URLSearchParams(location.search), coarse = matchMedia('(pointer:coarse)').matches, small = Math.min(innerWidth, innerHeight) < 560;
const Q = { high: { name: 'high', shadow: 2048, haze: .88, clouds: .62, outer: 2600, outerKeep: .3, range: 5200, tree: 1700, near: 260, dpr: 1.5, motes: 420, cars: 900, flock: 60 }, low: { name: 'low', shadow: 1024, haze: 1.2, clouds: .4, outer: 1000, outerKeep: .1, range: 2700, tree: 600, near: 80, dpr: 1.25, motes: 150, cars: 220, flock: 26 } }[(q => q === 'low' || q === 'high' ? q : coarse || small ? 'low' : 'high')(url.get('q') || store.get('q', ''))];
const STEP = 1 / 120, HOUR = 125; // seconds of play in one hour of the city's day
const STARTS = [['Cyber City', 1755, -3500, 190, 60], ['Golf Course Road', 3330, 700, 170, 195], ['The Aravallis', 4650, -350, 150, 100], ['Old Gurgaon', -3300, -500, 160, 300], ['Sohna Road', -2500, 3500, 170, 30]];

async function boot() {
  const canvas = $('view'), gl = canvas.getContext('webgl2', { antialias: true, powerPreference: 'high-performance', alpha: false }); if (!gl) throw Object.assign(new Error('no webgl2'), { nogl: true });
  const R = new THREE.WebGLRenderer({ canvas, context: gl, antialias: true }); R.toneMapping = THREE.ACESFilmicToneMapping; R.shadowMap.enabled = !!Q.shadow; R.shadowMap.type = THREE.PCFShadowMap; let dpr = Math.min(devicePixelRatio || 1, Q.dpr); R.setPixelRatio(dpr);
  const bar = p => { $('bar').style.transform = `scaleX(${p})`; }, scene = new THREE.Scene(), cam = new THREE.PerspectiveCamera(62, 1, .3, 24000), city = await loadCity(undefined, p => bar(p * .5));
  try { const L = await import('../lib/landmarks.js'); L.addLandmarks(city, scene); } catch (e) { console.info('playing without landmarks', e.message); }
  scene.add(city.build({ range: Q.range, treeRange: Q.tree, nearTrees: Q.near }));
  const air = new Air(city), solids = new Solids(city), sky = new Sky(scene, city, air, Q), f = new Flight(air, solids), input = new Input(), bird = new Kite(); scene.add(bird.group);
  const home = air.home();
  const rig = new Rig(cam, solids, city), life = new Life(scene, city, air, Q); life.first = home; const story = new Story(city, air, solids, f, store.get('save', {})), sound = new Sound();
  const S = { f, city, air, solids, sky, input, bird, rig, life, story, sound, scene, cam, R, Q, home, t: 0, paused: false, playing: false, hour: 15.6, hold: store.get('hour', 'run') }; const stage = S.stage = new Stage(scene, S, Q), hud = S.hud = new Hud(S, coarse);
  if (S.hold !== 'run') S.hour = +S.hold; input.invert = store.get('invert', false); sound.muted = store.get('mute', false); if (coarse) { document.body.classList.add('touch'); input.device = 'touch'; }
  f.put(home.x + 40, home.y + 235, home.z + 10, 2.9, 12); sky.set(S.hour); air.setHour(S.hour); sky.env(R); await city.warm(f.p.x, f.p.z, Q.name === 'high' ? 2300 : 1300, p => bar(.5 + p * .5));

  const size = () => { R.setPixelRatio(dpr); R.setSize(innerWidth, innerHeight, false); cam.aspect = innerWidth / innerHeight; if (!S.playing) { const wide = cam.aspect > 1; cam.setViewOffset(innerWidth, innerHeight, wide ? -innerWidth * .17 : 0, wide ? 0 : innerHeight * .16, innerWidth, innerHeight); } else cam.clearViewOffset(); cam.updateProjectionMatrix(); hud.size(); }; size(); addEventListener('resize', size);

  // ---- playing, pausing, looking around
  const body = document.body.classList, menu = $('menu'); const mute = m => { sound.mute(m); store.set('mute', m); $('bSound').classList.toggle('off', m); $('oSound').checked = !m; }; $('bSound').classList.toggle('off', sound.muted); $('oSound').checked = !sound.muted; $('oInvert').checked = input.invert; $('oLow').checked = Q.name === 'low';
  const play = () => { if (S.playing) return; S.playing = true; body.remove('title'); body.add('play'); input.force = null; input.clear(); rig.ease(); rig.orbit = null; size(); sound.start(); story.stay = 0; S.taught = 0; S.since = 0; canvas.focus?.(); };
  const pause = on => { if (!S.playing || S.photo) return; S.paused = on; input.clear(); if (on) { page(); if (!menu.open) menu.showModal(); store.set('save', story.save()); } else if (menu.open) menu.close(); sound.ctx?.[on ? 'suspend' : 'resume'](); };
  const page = () => { const b = story.best, n = story.seen.size; $('book').textContent = `Meals brought home: ${story.total}. Paper kites in the nest: ${story.papers}. Crows chased off: ${story.scared}. Landmarks seen: ${n} of ${SIGHTS.length}. Highest: ${Math.round(b.high)} metres. Fastest dive: ${Math.round(b.dive * 3.6)} km/h. Longest without a wingbeat: ${b.soar ? span(b.soar) : 'not yet a minute'}.`; for (const x of $('hours').children) x.classList.toggle('on', x.dataset.h === String(S.hold)); };
  const photo = on => { S.photo = on; body.toggle('photo', on); if (on) { menu.close(); rig.orbit = { yaw: Math.PI - f.heading + .7, pitch: .15, dist: 4.5, fov: 46 }; hud.hint(coarse ? 'Drag to look around. Tap to go back.' : 'Drag to look around, scroll to move. Click to go back.', 5); } else { rig.orbit = null; rig.jump = true; pause(true); } };
  menu.addEventListener('cancel', e => { e.preventDefault(); pause(false); }); menu.addEventListener('click', e => { if (e.target === menu) pause(false); }); $('fly').onclick = play; $('resume').onclick = () => pause(false); $('photo').onclick = () => photo(true); $('bPause').onclick = () => pause(true); $('bSound').onclick = () => mute(!sound.muted); $('bView').onclick = () => rig.cycle();
  $('oSound').onchange = e => mute(!e.target.checked); $('oInvert').onchange = e => { input.invert = e.target.checked; store.set('invert', input.invert); }; $('oLow').onchange = e => { store.set('q', e.target.checked ? 'low' : 'high'); store.set('save', story.save()); url.delete('q'); location.search = url; };
  $('again').onclick = e => { if (e.target.dataset.sure) { store.set('save', {}); location.reload(); } else { e.target.dataset.sure = 1; e.target.textContent = 'Really forget? Click again'; } };
  $('hours').onclick = e => { const h = e.target.dataset.h; if (!h) return; S.hold = h; store.set('hour', h); if (h !== 'run') S.hour = +h; sky.set(S.hour); air.setHour(S.hour); page(); };
  for (const [name, x, z, h, a] of STARTS) { const b = document.createElement('button'); b.textContent = name; b.onclick = () => { place(x, h, z, a); pause(false); }; $('starts').append(b); }
  const press = (code, e) => { if (code === 'pointer') return; if (S.photo) { if (code === 'Escape') photo(false); return; } if (!S.playing) { if (['Enter', 'Space', 'KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowLeft', 'ArrowRight', 'ArrowDown'].includes(code) && !$('fly').disabled) { e.preventDefault(); play(); } return; } if (code === 'KeyP' || code === 'Escape') { e.preventDefault(); pause(!S.paused); } if (code === 'KeyM') mute(!sound.muted); if (S.paused) return; if (code === 'KeyC') hud.hint({ chase: 'Following', close: 'Close behind', eye: 'Through its eyes' }[rig.cycle()], 1.5); if (code === 'KeyH') $('hud').hidden = !$('hud').hidden; };
  const st = $('stick'); input.attach(canvas, { on: press, live: () => S.playing && !S.paused, stick: (x, y, dx, dy) => { st.classList.toggle('on', x !== null); if (x === null) return; body.add('touch'); st.style.transform = `translate(${x}px,${y}px)`; st.firstChild.style.transform = `translate(${dx}px,${dy}px)`; } }); input.button($('tFlap'), 'flap'); input.button($('tDive'), 'dive');
  let drag = null; canvas.addEventListener('pointerdown', e => { if (S.photo) drag = { x: e.clientX, y: e.clientY, far: 0 }; }); addEventListener('pointermove', e => { if (!drag || !rig.orbit) return; const o = rig.orbit, dx = e.clientX - drag.x, dy = e.clientY - drag.y; o.yaw -= dx * .006; o.pitch = clamp(o.pitch + dy * .005, -1.3, 1.4); drag.far += Math.abs(dx) + Math.abs(dy); drag.x = e.clientX; drag.y = e.clientY; }); addEventListener('pointerup', () => { if (drag && drag.far < 6 && S.photo) photo(false); drag = null; }); canvas.addEventListener('wheel', e => { if (rig.orbit && S.photo) rig.orbit.dist = clamp(rig.orbit.dist * (1 + e.deltaY * .001), 1.6, 60); }, { passive: true });
  document.addEventListener('visibilitychange', () => { if (document.hidden) { pause(true); store.set('save', story.save()); } }); canvas.addEventListener('webglcontextlost', e => { e.preventDefault(); crash('The graphics card stopped responding. Reload the page to fly again.'); });

  // ---- one step of the world
  const A = { x: 0, y: 0, z: 0, bank: 0, gamma: 0, heading: 0 }, B = { ...A }, snap = o => { o.x = f.p.x; o.y = f.p.y; o.z = f.p.z; o.bank = f.bank; o.gamma = f.gamma; o.heading = f.heading; }; snap(A); snap(B);
  const place = (x, h, z, deg = 0, speed = 12) => { f.put(x, city.ground(x, z) + h, z, deg / 57.2958, speed); story.carry = null; story.mob = 0; snap(A); snap(B); rig.jump = true; };
  const C = {}; const demo = () => { air.axis(home, f.p.y - home.y, C); const dx = C.x - f.p.x, dz = C.z - f.p.z, d = Math.hypot(dx, dz), a = Math.atan2(dx, -dz), rel = Math.atan2(Math.sin(a - f.heading), Math.cos(a - f.heading)); input.force = { x: d > 75 ? clamp(rel * 1.5, -1, 1) : clamp(.62 + (d - 34) * .012, .3, .95), y: f.p.y - home.y > 330 ? -.12 : 0 }; };
  const tick = dt => { snap(A); if (!S.playing) demo(); input.update(dt); f.step(dt, input); for (const e of f.events) physical(e); story.update(dt, input); air.t += dt; S.t += dt; snap(B); };
  const physical = e => { if (e.type === 'bump') { if (S.t - (S.bumped || 0) > .2) { S.bumped = S.t; sound.bump(e.s); } } else if (e.type === 'perch') { sound.bump(3); if (S.playing && !S.perched1) { S.perched1 = true; hud.hint(`Resting brings your strength back. Take off with ${hud.words().flap}.`, 6); } } else if (e.type === 'leap') sound.flap(1); else if (e.type === 'freed') { $('veil').classList.add('on'); rig.jump = true; setTimeout(() => $('veil').classList.remove('on'), 120); } else if (e.type === 'tired' && S.playing) hud.hint('Tired. Stop flapping and glide for a while.', 4); };
  const tell = () => { for (const e of story.events) { stage.event(e); if (!S.playing) continue; const T = e.type;
    if (T === 'grab') { hud.shout(e.shout); sound.chime(0); sound.call(.3); } else if (T === 'crows') { hud.hint(S.crows1 ? 'Crows!' : 'Crows want it. Climb high, dive away, or fly straight at them fast.', S.crows1 ? 2 : 6); S.crows1 = true; sound.caw(.5); } else if (T === 'peck') sound.caw(.6); else if (T === 'drop') { hud.shout('The crows got it'); } else if (T === 'scare') { sound.caw(.5); hud.shout('Off you go, crow', 1.6); } else if (T === 'shaken') hud.hint('The crows gave up.', 2.5);
    else if (T === 'cut') { sound.twang(); hud.shout('Wo kaata!'); hud.hint('Glass-coated string cut your wing. Land anywhere to heal.', 6); } else if (T === 'snatch') { hud.shout('You stole a paper kite'); sound.chime(0); } else if (T === 'paper') { hud.shout('The nest looks better already'); sound.chime(1); }
    else if (T === 'feed') { hud.shout(`${e.food[0].toUpperCase() + e.food.slice(1)}! ${e.n < e.of ? `${e.of - e.n} more today` : ''}`); sound.chime(1); sound.chick(); setTimeout(() => sound.chick(), 260); } else if (T === 'full') hud.hint('Both chicks are full. Fly where you like until dark.', 6); else if (T === 'fledge') hud.shout('They can fly! Your young are on the wing beside you', 5); else if (T === 'nest') { sound.chick(); if (!S.nest1) { S.nest1 = true; hud.hint(`Home. Take off with ${hud.words().flap}.`, 5); } }
    else if (T === 'sight') { hud.shout(`${e.name[0].toUpperCase() + e.name.slice(1)}`, 2.6); if (e.n === e.of) hud.shout('You have seen every landmark in the city', 5); } else if (T === 'best') hud.shout(`${span(e.v)} without a wingbeat, your longest`, 4); else if (T === 'sleep') night(e);
    if (['paper', 'feed', 'sight', 'best', 'fledge'].includes(T)) store.set('save', story.save()); } story.events.length = 0; };
  const night = e => { $('veil').classList.add('on'); hud.shout(e.fed >= 3 ? 'Everyone went to bed full' : e.fed ? 'A light supper. More tomorrow' : 'Hungry chicks tonight. Be early tomorrow', 3); setTimeout(() => { story.wake(); if (S.hold === 'run') S.hour = 7.6; sky.set(S.hour); air.setHour(S.hour); sky.env(R); $('veil').classList.remove('on'); hud.shout(`Day ${story.day}`, 3); store.set('save', story.save()); }, 1900); };
  const teach = dt => { // one thing at a time, only when it is needed
    S.since += dt; const w = hud.words(), k = S.taught, p = f.p, up = f.w.y > 1.1; if (k === 0) { hud.hint(`Lean with ${w.lean}. Keep leaning to circle: the air is rising here.`, 1); S.turn = (S.turn || 0) + Math.abs(input.x) * dt; if (S.turn > 1.6) { S.taught = 1; S.y0 = p.y; S.since = 0; } }
    else if (k === 1) { if (up) hud.hint('You are being lifted. The gold tail shows how fast.', 1); else if (S.since > 3 && S.since < 12) hud.hint('Turn back to where the dust and the other kites are rising.', 1); else if (S.since > 24 && S.since < 32) hud.hint('White clouds and circling kites mark the rising air.', 1); if (p.y > S.y0 + 14 || S.since > 45) { S.taught = 2; S.since = 0; } }
    else if (k === 2) { if (S.since > 1.5) hud.hint(`${w.flap[0].toUpperCase() + w.flap.slice(1)} beats your wings when you need height, ${w.dive} folds them for speed.`, 1); if (S.since > 8) { S.taught = 3; S.since = 0; } } else if (k === 3 && S.since > 2) { if (!story.fledged && story.fed < 3 && !story.carry) hud.hint('Your chicks are hungry. Swoop on the rooftop with the yellow marker.', 7); S.taught = 4; } };

  // ---- drawing
  const pose = k => { const g = bird.group, d = Math.atan2(Math.sin(B.heading - A.heading), Math.cos(B.heading - A.heading)); g.position.set(lerp(A.x, B.x, k), lerp(A.y, B.y, k), lerp(A.z, B.z, k)); g.rotation.set(f.perched ? 0 : lerp(A.gamma, B.gamma, k) + clamp(f.cl, -.2, 1.6) * .12 - .03, -(A.heading + d * k), -lerp(A.bank, B.bank, k), 'YXZ'); };
  let last = performance.now(), acc = 0, skyT = 0, slow = 0, frames = 0;
  const frame = now => {
    const raw = now - last, dt = Math.min(.1, raw / 1000); last = now; const w = S.paused ? 0 : dt;
    if (!S.paused && !S.manual) { acc += dt; while (acc >= STEP) { tick(STEP); acc -= STEP; } if (S.playing && S.taught < 4) teach(dt); if (S.playing && S.hold === 'run') S.hour = (S.hour + dt / HOUR * (S.hour > 20 || S.hour < 5.5 ? 2.5 : story.fed >= 3 && !story.fledged ? 2 : 1)) % 24; }
    if ((skyT -= dt) < 0) { skyT = .5; sky.set(S.hour); air.setHour(S.hour); sky.env(R); Kite.light.uRim.value = sky.haze(); Kite.light.uAmb.value.x = .10 + .30 * sky.night; Kite.light.uAmb.value.y = .35 + .5 * sky.night; story.night = S.hour > 19.2 || S.hour < 5.8; } tell();
    pose(acc / STEP); bird.update(w, f, { stick: input.x, reach: Math.max(story.reach, story.carry ? .55 : 0), carry: story.carry ? 1 : 0 }); if (!S.playing) { S.spin = (S.spin || 0) + dt * .05; rig.orbit = { yaw: Math.PI - f.heading + 1.05 + Math.sin(S.spin) * .35, pitch: .10, dist: cam.aspect > 1 ? 3.6 : 4.8, fov: 48, soft: true }; }
    if (f.perched === 'nest' && !S.photo && S.playing) rig.nest(story.nest); rig.update(dt, f, bird.group, input); const h = Math.max(0, f.p.y - city.ground(f.p.x, f.p.z)); life.update(w, f, cam, sky, canvas.height); stage.update(w, cam); city.update(cam, 4); sky.update(cam, bird.group.position, h, S.t); cam.updateMatrixWorld(); if (S.playing) hud.update(dt, h, cam, S.hour); sound.update(dt, f, h, sky, life.nearest?.d); R.render(scene, cam);
    if (S.playing && !S.paused && raw < 250) { slow += raw; if (++frames === 100) { const ms = slow / 100; if (ms > 23 && dpr > .75) { dpr = Math.max(.75, dpr * .85); size(); } slow = frames = 0; } }
  };
  frame(performance.now()); $('load').hidden = true; $('fly').disabled = false; R.setAnimationLoop(frame);
  return window.__game = { ready: true, S, input, flight: f, rig, story, play, pause,
    get state() { const p = f.p, v = f.v; return { x: p.x, y: p.y, z: p.z, position: { ...p }, velocity: { ...v }, speed: Math.hypot(v.x, v.y, v.z), climb: v.y, bank: f.bank * 57.2958, height: p.y - solids.floor(p.x, p.z, p.y).y, heading: f.heading * 57.2958, strength: f.strength, perched: f.perched, lift: f.w.y, inThermal: !!f.w.t, carry: story.carry, hour: S.hour }; },
    teleport: place, press: k => input.press(k), release: k => input.release(k), hour(h) { S.hour = h; S.hold = String(h); skyT = 0; sky._eh = undefined; }, step(n = 1) { for (let i = 0; i < n; i++) tick(STEP); } };
}
const crash = s => { $('load').hidden = true; $('intro').hidden = true; const m = $('fail'); m.hidden = false; m.querySelector('p').textContent = s; };
boot().catch(e => { console.warn(e); crash(e.nogl ? 'Cheel is drawn with WebGL2, and this browser has it switched off or does not have it. Try a current Chrome, Edge, Firefox or Safari, and check that hardware acceleration is on.' : `The city did not load (${e.message}). Check the connection and reload the page.`); });
