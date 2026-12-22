// The loop: city, air, bird, camera, and the wiring between them.
import * as THREE from '../vendor/three.js';
import { loadCity } from '../lib/city.js';
import { Sky, HZ } from './sky.js';
import { Air } from './air.js';
import { Solids } from './solids.js';
import { Flight, G } from './flight.js';
import { Kite } from './bird.js';
import { Input } from './input.js';
import { Rig } from './camera.js';
import { Life } from './life.js';

const $ = id => document.getElementById(id), clamp = (v, a, b) => v < a ? a : v > b ? b : v, lerp = (a, b, t) => a + (b - a) * t;
const url = new URLSearchParams(location.search), touch = matchMedia('(pointer:coarse)').matches, small = Math.min(innerWidth, innerHeight) < 560;
const tier = url.get('q') || (touch || small ? 'low' : 'high');
const Q = { high: { name: 'high', shadow: 2048, haze: 1, clouds: .62, outer: 2600, outerKeep: .3, range: 5200, tree: 1700, near: 260, dpr: 1.5, motes: 420, cars: 520, flock: 60 }, low: { name: 'low', shadow: 1024, haze: 1.35, clouds: .4, outer: 1000, outerKeep: .1, range: 2900, tree: 650, near: 90, dpr: 1.25, motes: 160, cars: 180, flock: 30 } }[tier] || {};
const STEP = 1 / 120;

async function boot() {
  const canvas = $('view'), gl = canvas.getContext('webgl2', { antialias: true, powerPreference: 'high-performance', alpha: false });
  if (!gl) throw Object.assign(new Error('no webgl2'), { nogl: true });
  const R = new THREE.WebGLRenderer({ canvas, context: gl, antialias: true }); R.toneMapping = THREE.ACESFilmicToneMapping; R.shadowMap.enabled = !!Q.shadow; R.shadowMap.type = THREE.PCFShadowMap;
  let dpr = Math.min(devicePixelRatio || 1, Q.dpr); R.setPixelRatio(dpr);
  const bar = p => { $('bar').style.transform = `scaleX(${p})`; };
  const scene = new THREE.Scene(), cam = new THREE.PerspectiveCamera(62, 1, .3, 24000);
  const city = await loadCity(undefined, p => bar(p * .5));
  try { const L = await import('../lib/landmarks.js'); L.addLandmarks(city, scene); } catch (e) { console.info('no landmarks yet'); }
  scene.add(city.build({ range: Q.range, treeRange: Q.tree, nearTrees: Q.near }));
  const air = new Air(city), solids = new Solids(city), sky = new Sky(scene, city, air, Q), f = new Flight(air, solids), input = new Input(), bird = new Kite(); scene.add(bird.group);
  const rig = new Rig(cam, solids, city), life = new Life(scene, city, air, Q);
  const S = { f, city, air, solids, sky, input, bird, rig, life, scene, cam, R, Q, t: 0, paused: false, playing: false, hour: 15.6 };
  const home = air.add(1905, -3560, 4.4, 5); home.steady = true; S.home = life.first = home;
  f.put(home.x - 150, city.ground(home.x, home.z) + 190, home.z + 60, Math.atan2(150, 60), 12.5);
  sky.set(S.hour); sky.env(R);
  await city.warm(f.p.x, f.p.z, Q.name === 'high' ? 2200 : 1300, p => bar(.5 + p * .5));

  const size = () => { R.setSize(innerWidth, innerHeight, false); cam.aspect = innerWidth / innerHeight; cam.updateProjectionMatrix(); }; size(); addEventListener('resize', size);
  input.attach(canvas, { live: () => S.playing && !S.paused });

  const A = { x: 0, y: 0, z: 0, bank: 0, gamma: 0, heading: 0, cl: .5 }, B = { ...A }, snap = o => { o.x = f.p.x; o.y = f.p.y; o.z = f.p.z; o.bank = f.bank; o.gamma = f.gamma; o.heading = f.heading; o.cl = f.cl; }; snap(A); snap(B);
  const tick = dt => { snap(A); input.update(dt); f.step(dt, input); air.t += dt; S.t += dt; snap(B); };
  const pose = k => { const g = bird.group, d = Math.atan2(Math.sin(B.heading - A.heading), Math.cos(B.heading - A.heading)); g.position.set(lerp(A.x, B.x, k), lerp(A.y, B.y, k), lerp(A.z, B.z, k)); g.rotation.set(lerp(A.gamma, B.gamma, k) + clamp(f.cl, -.2, 1.6) * .12 - .03, -(A.heading + d * k), -lerp(A.bank, B.bank, k), 'YXZ'); };
  let last = performance.now(), acc = 0;
  const frame = now => {
    const dt = Math.min(.1, (now - last) / 1000); last = now;
    if (!S.paused) { acc += dt; while (acc >= STEP) { tick(STEP); acc -= STEP; } }
    pose(acc / STEP); bird.update(S.paused ? 0 : dt, f, { stick: input.x }); rig.update(dt, f, bird.group, input, S);
    life.update(S.paused ? 0 : dt, f, cam, sky, canvas.height);
    city.update(cam, 4); sky.update(cam, bird.group.position, Math.max(0, bird.group.position.y - city.ground(f.p.x, f.p.z)), S.t); R.render(scene, cam);
  };
  R.setAnimationLoop(frame);
  const G0 = window.__game = { ready: true, S, input, flight: f, rig,
    get state() { const p = f.p; return { x: p.x, y: p.y, z: p.z, vx: f.v.x, vy: f.v.y, vz: f.v.z, speed: Math.hypot(f.v.x, f.v.y, f.v.z), bank: f.bank * 57.2958, height: p.y - solids.floor(p.x, p.z, p.y).y, ground: city.ground(p.x, p.z), heading: f.heading * 57.2958, strength: f.strength, perched: f.perched, air: { ...f.w, t: undefined }, therm: !!f.w.t }; },
    teleport(x, h, z, heading = 0, speed = 12) { f.put(x, city.ground(x, z) + h, z, heading / 57.2958, speed); snap(A); snap(B); rig.jump = true; }, hour(h) { S.hour = h; sky.set(h); sky.env(R); },
    step(n) { for (let i = 0; i < n; i++) tick(STEP); } , play() { S.playing = true; } };
  $('load').hidden = true; return G0;
}
boot().catch(e => { console.warn(e); $('load').hidden = true; const m = $('fail'); m.hidden = false; m.querySelector('p').textContent = e.nogl ? 'Cheel needs WebGL2, and this browser has it switched off or does not support it. Try a current Chrome, Edge, Firefox or Safari, and check that hardware acceleration is on.' : 'The city did not load (' + e.message + '). Check the connection and reload the page.'; });
