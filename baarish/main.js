import * as THREE from '../vendor/three.js';
import { loadCity } from '../lib/city.js';
import { FloodSim, loadGrid, capable, DT } from './sim.js';
import { SITES, makeStorm, dailyStorm, rainAt } from './storms.js';
import { Sky, Streaks, AIR, rainMM } from './sky.js';
import { Water } from './water.js';
import { Rig } from './camera.js';

const phone = matchMedia('(pointer:coarse)').matches || innerWidth < 700, still = matchMedia('(prefers-reduced-motion:reduce)').matches;
const q = { phone, mirror: !phone, range: phone ? 3200 : 9000, pr: Math.min(devicePixelRatio, phone ? 1.25 : 1.5) };
const MONSOON = ['#5f6440', '#73735c', '#7b7a72', '#3f6424', '#3c5a25', '#3f6e2a', '#3c4f49', '#586a2a', '#74726a', '#6f6446', '#5f6440', '#55602f'];
const canvas = document.getElementById('c'), r = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
if (!capable(r)) throw new Error('no float targets');
r.setPixelRatio(q.pr); r.toneMapping = THREE.ACESFilmicToneMapping; r.toneMappingExposure = 1;
const scene = new THREE.Scene(), cam = new THREE.PerspectiveCamera(46, 1, 1, 26000);
const size = () => { r.setSize(innerWidth, innerHeight, false); cam.aspect = innerWidth / innerHeight; cam.fov = cam.aspect < 1 ? 60 : 46; cam.updateProjectionMatrix(); }; size(); addEventListener('resize', size);
const [city, grid] = await Promise.all([loadCity(), loadGrid()]);
try { const L = await import('../lib/landmarks.js'); L.addLandmarks(city, scene); } catch { }
scene.add(city.build({ palette: MONSOON, range: q.range, treeRange: phone ? 600 : 1800, nearTrees: phone ? 60 : 260, treeColors: ['#4c6b2b', '#56682f', '#436426'], shadows: false }));
const sky = new Sky(scene, city, q), sim = new FloodSim(r, city, grid, SITES.map(s => ({ ...s }))), water = new Water(scene, r, city, sim, q), streaks = new Streaks(scene, phone ? 1800 : 6500), rig = new Rig(cam, city, canvas);
rig.go({ x: 1200, z: -1500, d: 3800, yaw: .5, pitch: .6 }, 0);
const G = window.__game = { THREE, makeStorm, ready: false, state: 'run', city, sim, sky, water, rig, r, cam, AIR, storm: makeStorm('office'), minute: 0, speed: 0, gloom: 0, scene };
let last = performance.now(), acc = 0, pollT = 0;
G.advance = async min => { const n = Math.round(min * 60 / DT); for (let i = 0; i < n; i += 30) { const w = rainAt(G.storm, G.minute); sim.setRain(w.steady, w.clouds); sim.step(30); G.minute += .5 * DT; if (i % 600 === 0) { sim.readTotals(); await new Promise(r => setTimeout(r)); } } sim.updateView(); await sim.poll(); water.mark(sim.packed); };
await city.warm(1200, -1500, 3000);
const frame = now => {
  const dt = Math.min(.1, (now - last) / 1000); last = now; rig.update(dt);
  acc += G.speed * dt; const n = Math.min(12, Math.floor(acc)); acc -= n; const w = rainAt(G.storm, G.minute); if (n) { sim.setRain(w.steady, w.clouds); sim.step(n); G.minute += n * DT / 60; sim.updateView(); }
  if ((pollT -= dt) < 0) { pollT = .3; sim.poll().then(() => sim.packed && water.mark(sim.packed)); }
  const local = rainMM(w, cam.position.x, cam.position.z); G.gloom = Math.min(1, G.minute / 15); sky.set(G.storm.start + G.minute / 60, G.gloom); city.uniforms.uNight.value = sky.night * .75; city.uniforms.uWet.value = Math.min(1, G.minute / 12); city.uniforms.uTime && (city.uniforms.uTime.value += dt);
  sky.update(dt, cam, w, still); streaks.u.uPx.value = 2 * Math.tan(cam.fov * Math.PI / 360) / (innerHeight * q.pr); streaks.update(dt, local, sky);
  city.update(cam); water.update(cam, sky, local);
  const lv = rig.gy + .12 + (sim.packed ? sim.depthNear(rig.now.x, rig.now.z) : 0); water.mirror(cam, G.level ?? lv, [streaks.mesh]);
  r.render(scene, cam);
};
G.look = (x, z, d, yaw, pitch) => { rig.go({ x, z, d, yaw, pitch }, 0); return city.warm(x, z, Math.min(q.range, d * 2 + 800)); };
G.ready = true; r.setAnimationLoop(frame);
