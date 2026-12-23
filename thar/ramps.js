// Ramps: flyovers somebody stopped building, and heaps of mud beside a sign that says no dumping.
// Fixed places. Each one stands on a straight, flat stretch with nothing overhead and room to land. No drawing here.

// x, z of the lip; compass heading you take it in; width. Wide ones are flyovers, in the lane beside the divider.
const FLYOVERS = [
  [1880.1, -4007.5, 40.6, 6], // NH 48, 500 m after the first drive begins
  [2600.6, -5446.4, 332.4, 6], [1241.2, -3233.3, 220.4, 6], [736.9, -2655.1, 40.5, 6], [-1463.1, -344.1, 40, 6], [-5107.5, 1998.8, 216.8, 6],
  [3075.9, 942.5, 162.7, 5], [3149.8, 1309.3, 343.3, 5], [1040.5, 5132.1, 68.6, 5], [-2809.4, 4138, 166, 6], [5354.5, 1495, 358.8, 6], [500.2, -2018.6, 258.2, 6], [3118.5, -1700.5, 310, 6],
];
const HEAPS = [
  [5166.1, -3920.6, 62], [4283.8, -3361.9, 73.1], [4482.3, -3581.9, 92.6], // Aravalli tracks
  [2748.1, -5264.9, 1.5], [3230.1, -4850.9, 109.7], [2710.3, 3066.1, 334.4], [381.3, 2707.3, 41.6], [4077.1, 1477.9, 26.5], [4216.9, 5293.9, 346], [-3470.5, 4225.1, 140.6], [-1986.1, -4341.6, 153.9], [-3968.2, -3461.7, 56.2],
];

export function ramps(city) {
  const make = (big, [x, z, deg, w = 4.6]) => {
    const a = deg * Math.PI / 180, ux = Math.sin(a), uz = -Math.cos(a), len = big ? 17 : 8.5, s = m => city.surface(x + ux * m, z + uz * m, city.ground(x, z) + 1.5).y, y = s(0);
    return { x, z, y, ux, uz, big, w, len, h: big ? 3.4 : 1.7, back: big ? 3 : 1.6, slope: (y - s(-len)) / len, yaw: -a };
  };
  return [...FLYOVERS.map(r => make(true, r)), ...HEAPS.map(r => make(false, r))];
}

/** Metres past the lip and metres to the right of the middle. */
export const along = (b, x, z) => { const ex = x - b.x, ez = z - b.z; return [ex * b.ux + ez * b.uz, ez * b.ux - ex * b.uz]; };

/** Height of the ramp above the road at a metres past the lip: a kicker that steepens, then rubble. */
export const profile = (b, a) => a < -b.len || a > b.back ? 0 : a <= 0 ? b.h * (1 + a / b.len) ** 1.35 : b.h * (1 - a / b.back);
export function rise(b, x, z) { const [a, s] = along(b, x, z); return Math.abs(s) > b.w / 2 ? 0 : profile(b, a); }

/** Is x,z on a ramp, its run-up or its landing? */
export function inWay(list, x, z, before = 34, after = 72, side = 1.4) { for (const b of list) { if (Math.abs(x - b.x) > 90 || Math.abs(z - b.z) > 90) continue; const [a, s] = along(b, x, z); if (a > -b.len - before && a < after && Math.abs(s) < b.w / 2 + side) return b; } return null; }
