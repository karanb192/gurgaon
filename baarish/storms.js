// Weather. A storm is a pure function of its seed, so everyone who plays "today" gets the same rain.
import { CELLS } from './sim.js';

export const SITES = [
  { name: 'Hero Honda Chowk', short: 'Hero Honda', x: -5615, z: 2667 }, { name: 'Rajiv Chowk', short: 'Rajiv', x: -3280, z: 1594 }, { name: 'Subhash Chowk', short: 'Subhash', x: -2985, z: 3475 },
  { name: 'Signature Tower', short: 'Signature', x: -980, z: -1095 }, { name: 'MG Road', short: 'MG Road', x: 440, z: -1995 }, { name: 'Sikandarpur', short: 'Sikandarpur', x: 2630, z: -2480 },
  { name: 'Golf Course Road', short: 'Golf Course', x: 2690, z: -600 }, { name: 'Sector 53-54', short: 'Sec 53-54', x: 3125, z: 1160 }, { name: 'Cyber City', short: 'Cyber City', x: 2130, z: -4220 }];

export const rng = s => () => { s |= 0; s = s + 0x6D2B79F5 | 0; let t = Math.imul(s ^ s >>> 15, 1 | s); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };

// clouds: [x, z, radius m, peak mm/h, start min, end min, drift x m/min, drift z m/min]
export const KINDS = {
  office: { name: 'Six o\'clock shower', blurb: 'Short, furious, and timed for the drive home. It sits over the offices and the malls.', start: 17.75, mins: 150, steady: 9, clouds: [[1900, -3700, 2100, 110, 8, 80, 4, 8], [300, -1500, 2100, 105, 18, 90, 5, 6], [3000, 0, 1900, 95, 28, 95, -3, 6], [-3000, 1900, 1900, 80, 35, 95, 0, 0]] },
  ridge: { name: 'Ridge burst', blurb: 'It hardly rains in the city. It pours on the Aravallis, and the Aravallis send it down.', start: 15.5, mins: 210, steady: 9, clouds: [[4400, 1300, 1900, 120, 5, 95, -4, 2], [3900, 3200, 1900, 105, 20, 115, -8, 0], [4300, -1300, 1800, 95, 25, 100, -8, -2], [3800, -3300, 1700, 95, 30, 100, -8, -2]] },
  west: { name: 'Old city soak', blurb: 'Comes in from the west and stops over the lowest part of the map, where water already likes to be.', start: 6.5, mins: 180, steady: 10, clouds: [[-4600, 2300, 2100, 95, 5, 110, 6, 0], [-2300, 3300, 2100, 105, 20, 120, 5, 1], [-900, -1000, 2000, 105, 35, 115, 5, -2]] },
  night: { name: 'All-nighter', blurb: 'Never heavy. Never stops. The soil gives up around midnight.', start: 20.5, mins: 300, steady: 22, clouds: [[1500, 0, 4200, 9, 60, 250, 0, 0]] },
};
export const ORDER = ['office', 'ridge', 'west', 'night'];

export function makeStorm(kind, seed = 0) {
  const K = KINDS[kind], r = rng(seed * 7919 + kind.length * 31), j = v => seed ? (r() - .5) * 2 * v : 0, scale = 1 + j(.12);
  return { kind, seed, name: K.name, blurb: K.blurb, start: K.start, mins: K.mins, steady: K.steady * scale, clouds: K.clouds.map(c => [c[0] + j(500), c[1] + j(500), c[2] * (1 + j(.1)), c[3] * scale * (1 + j(.1)), c[4] + j(4), c[5] + j(5), c[6], c[7]]) };
}
export function dailyStorm(date = new Date()) {
  const day = Math.floor(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) / 864e5); // everyone's own calendar day
  return Object.assign(makeStorm(ORDER[Math.floor(rng(day)() * 4)], day), { daily: true, day, label: date.toLocaleDateString('en-IN', { day: 'numeric', month: 'short' }) });
}
const ramp = (t, a, b) => { const w = Math.min(14, (b - a) / 3), s = v => { v = Math.min(1, Math.max(0, v)); return v * v * (3 - 2 * v); }; return s((t - a) / w) * s((b - t) / w); };
/** Rain at minute m, in the form FloodSim.setRain takes. */
export function rainAt(storm, m) {
  const end = storm.mins - 25, clouds = storm.clouds.map(c => ({ x: c[0] + c[6] * (m - c[4]), z: c[1] + c[7] * (m - c[4]), r: c[2], mm: c[3] * ramp(m, c[4], Math.min(c[5], end)) }));
  return { steady: storm.steady * ramp(m, 0, end), clouds: clouds.slice(0, CELLS - 1) };
}
