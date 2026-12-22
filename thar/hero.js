// The player's car: a three-door hard-top 4x4, proportions measured from photographs of the 2026 car. No maker's name or badge anywhere.
// Forward is -z, right is +x, tyres on y = 0. Painted parts take the paint colour; the hard top, arches, mirrors and bumpers stay black.
import * as THREE from '../vendor/three.js';
import { Shape, FX } from './models.js';
const { PLAIN, PAINT, HEAD, TAIL, GLASS, BLINK, CHROME, DRL } = FX;

/** The eight factory colours. The first is the default. Values are picked for how they read in the game's light. */
export const PAINTS = [['Stealth Black', '#08090b'], ['Everest White', '#e9ebec'], ['Tango Red', '#a30d18'], ['Battleship Grey', '#50607b'], ['Deep Forest', '#34372a'], ['Galaxy Grey', '#45464d'], ['Artemis Silver', '#2b3040'], ['Jeans Blue', '#294463']];

const P = '#ffffff', TRIM = '#141517', SOFT = '#1b1c1f', GAP = '#020203', CLAD = '#4d5053', TYRE = '#131314', ALLOY = '#c3c7ca', LEATHER = '#1d1b1b';

/** Closed outline with rounded corners. Points are [x, y] or [x, y, radius]. */
function outline(pts, r, C = THREE.Shape) {
  const s = new C(), n = pts.length;
  for (let i = 0; i < n; i++) {
    const a = pts[(i + n - 1) % n], b = pts[i], c = pts[(i + 1) % n], la = Math.hypot(a[0] - b[0], a[1] - b[1]), lc = Math.hypot(c[0] - b[0], c[1] - b[1]), q = Math.min(b[2] ?? r, la * .48, lc * .48);
    const p0 = [b[0] + (a[0] - b[0]) / la * q, b[1] + (a[1] - b[1]) / la * q], p1 = [b[0] + (c[0] - b[0]) / lc * q, b[1] + (c[1] - b[1]) / lc * q];
    if (i) s.lineTo(...p0); else s.moveTo(...p0); if (q > .001) s.quadraticCurveTo(b[0], b[1], ...p1);
  }
  s.closePath(); return s;
}
const extrude = (pts, holes, r, depth, bevel) => { const s = outline(pts, r); for (const h of holes) s.holes.push(outline(h, r, THREE.Path)); return new THREE.ExtrudeGeometry(s, { depth: depth - bevel * 2, bevelEnabled: bevel > 0, bevelSize: bevel, bevelThickness: bevel, bevelOffset: -bevel, bevelSegments: 2, curveSegments: 5 }).translate(0, 0, -depth / 2 + bevel); };
const bend = (g, f) => { const p = g.attributes.position; for (let i = 0; i < p.count; i++) p.setXYZ(i, ...f(p.getX(i), p.getY(i), p.getZ(i))); return g; };
/** Plate facing sideways: points are [z, y]. x is the middle of its thickness. */
const flank = (S, x, t, pts, color, fx, { holes = [], r = .02, bevel = .008, f } = {}) => { const flip = l => l.map(q => [-q[0], q[1], q[2]]); let g = extrude(flip(pts), holes.map(flip), r, t, bevel).rotateY(Math.PI / 2).translate(x, 0, 0); if (f) g = bend(g, f); return S.add(g, color, fx, 34); };
/** Plate facing front or back: points are [x, y]. */
const front = (S, z, t, pts, color, fx, { holes = [], r = .02, bevel = .008, f } = {}) => { let g = extrude(pts, holes, r, t, bevel).translate(0, 0, z); if (f) g = bend(g, f); return S.add(g, color, fx, 34); };
const both = pts => [...pts, ...pts.slice().reverse().map(q => [-q[0], q[1], q[2]])];

const BELT = 1.235, lean = (x, y, z) => [x - Math.sign(x) * Math.max(0, y - BELT) * .21, y, z];
const screen = (x, y, z) => [x, y, z + (y - BELT) * .53], rear = (x, y, z) => [x, y, z - Math.max(0, y - BELT) * .13];

export function hero() {
  const body = new Shape(), glass = new Shape(), tint = new Shape(), B = body;

  // ---- lower body: one slab each side, wheel arch cut out, door lines drawn on it
  for (const s of [-1, 1]) {
    flank(B, s * .750, .07, [[-.50, .46], [-.50, 1.075], [-.43, BELT], [1.845, BELT + .01, .04], [1.90, .98], [1.90, .72], [1.655, .72], [1.615, .80], [1.52, .88], [1.38, .935], [1.10, .935], [.96, .88], [.85, .79], [.75, .64], [.69, .46]], P, PAINT, { bevel: .014 });
    const line = (a, b) => { const l = Math.hypot(b[0] - a[0], b[1] - a[1]), k = Math.atan2(b[0] - a[0], b[1] - a[1]); B.box(s * .7845, (a[1] + b[1]) / 2, (a[0] + b[0]) / 2, .004, l, .009, GAP, PLAIN, [k, 0, 0]); };
    line([-.385, BELT], [-.385, .55]); line([-.385, .55], [-.35, .515]); line([-.35, .515], [.555, .53]); line([.555, .53], [.59, .57]); line([.59, .57], [.59, BELT]);
    // front wing: painted top and cheek, set back from the black arch
    flank(B, s * .705, .16, [[-1.655, .74], [-1.645, .95, .05], [-1.55, 1.025, .06], [-1.35, 1.05], [-.49, 1.075], [-.49, .46], [-.64, .46], [-.72, .66], [-.83, .80], [-.96, .89], [-1.08, .925], [-1.38, .925], [-1.50, .88], [-1.58, .74]], P, PAINT, { bevel: .014 });
    // arches: broad, black, squared shoulders
    flank(B, s * .855, .15, [[-1.715, .73], [-1.70, .90, .06], [-1.60, .985, .06], [-1.42, 1.018], [-1.00, 1.018, .08], [-.85, .94, .08], [-.735, .78], [-.615, .455], [-.70, .455], [-.79, .70], [-.89, .84], [-1.02, .915, .06], [-1.40, .915, .06], [-1.53, .86], [-1.60, .73]], SOFT, PLAIN, { bevel: .022 });
    flank(B, s * .850, .15, [[.615, .47], [.735, .75], [.86, .925], [1.00, 1.03, .06], [1.17, 1.068, .06], [1.33, 1.055, .06], [1.50, .975, .06], [1.64, .85], [1.72, .74], [1.63, .74], [1.55, .825], [1.42, .905, .06], [1.27, .945], [1.13, .94], [1.00, .895, .06], [.88, .79], [.785, .65], [.705, .47]], SOFT, PLAIN, { bevel: .022 });
    // black liners, so no paint shows inside the arches
    const liner = l => flank(B, s * .695, .20, [...l, ...l.slice().reverse().map(([z, y]) => [z + (l[0][0] + l.at(-1)[0] > 0 ? 1.225 - z : -1.225 - z) * .045, y - .022])], GAP, PLAIN, { r: 0, bevel: 0 });
    liner([[-1.59, .73], [-1.505, .888], [-1.385, .932], [-1.075, .932], [-.952, .896], [-.822, .806], [-.712, .664], [-.630, .45]]); liner([[.682, .45], [.742, .644], [.843, .796], [.956, .887], [1.10, .942], [1.38, .942], [1.525, .886], [1.622, .803], [1.665, .72]]);
    B.box(s * .55, .74, 1.24, .08, .50, 1.10, GAP); B.box(s * .60, .74, -1.10, .03, .50, .92, GAP);
    // sill step
    B.soft(s * .80, .415, .02, .19, .085, 1.42, .025, SOFT); B.box(s * .82, .461, .02, .11, .008, 1.30, '#2a2b2e');
    // hinges, handle, side repeater
    for (const y of [1.01, .715]) B.soft(s * .789, y, -.325, .022, .062, .105, .01, P, PAINT); B.soft(s * .792, 1.02, .40, .012, .085, .185, .005, GAP); B.soft(s * .806, 1.03, .40, .026, .036, .165, .01, SOFT);
    B.soft(s * .928, .985, -1.23, .012, .026, .115, .004, '#ff7a1a', BLINK);
  }
  flank(B, -.788, .012, [[1.52, .985], [1.52, 1.135], [1.70, 1.135], [1.70, .985]], P, PAINT, { r: .02, bevel: .004 }); // fuel lid
  B.box(0, .47, .10, 1.42, .08, 3.40, '#101113'); B.box(0, .36, .05, .74, .16, 2.9, '#0c0d0e');

  // ---- nose: slotted painted face, round lamps, bonnet with a raised centre
  const face = both([[.44, .70], [.605, .82], [.648, .95], [.622, 1.045], [.53, 1.092]]), slot = (x, lo = 0) => { const w = .054, a = [x - w, .755 + (x < 0 ? lo : 0)], b = [x + w, .755 + (x > 0 ? lo : 0)]; return [a, b, [x + w, 1.025], [x - w, 1.025]]; };
  front(B, -1.625, .085, face, P, PAINT, { r: .05, bevel: .005, holes: [-.268, -.134, 0, .134, .268].map(x => slot(x, Math.abs(x) > .2 ? .045 : 0).map(q => [...q, .018])) });
  B.box(0, .89, -1.575, .70, .34, .02, '#050506'); for (let i = 0; i < 9; i++) B.box(0, .765 + i * .031, -1.592, .66, .006, .012, '#26282b'); for (let i = -11; i <= 11; i++) B.box(i * .029, .89, -1.592, .005, .28, .012, '#202225');
  B.box(0, .80, -1.03, 1.18, .52, 1.10, '#0b0c0d'); B.box(0, .735, -1.66, 1.62, .10, .10, '#0b0c0d');
  const hood = (z, w, y, k) => ({ z, p: [[w, y - (z < -1.5 ? .028 : .15)], [w + .006, y - .012], [w - .045, y + .022], [k + .07, y + .032], [k, y + .056]] });
  B.loft([hood(-1.655, .585, 1.035, .36), hood(-1.625, .615, 1.068, .375), hood(-1.52, .632, 1.092, .38), hood(-1.20, .665, 1.130, .39), hood(-.85, .700, 1.160, .41), hood(-.515, .728, 1.178, .43)], P, PAINT, 26);
  B.box(0, 1.075, -1.658, .52, .010, .012, GAP);
  B.soft(0, 1.19, -.485, 1.40, .07, .11, .02, SOFT); for (const s of [-1, 1]) { B.soft(s * .618, 1.065, -1.545, .045, .07, .085, .014, SOFT); B.bar([s * .30 - .24, 1.255, -.515], [s * .30 + .17, 1.305, -.485], .009, '#060607'); B.bar([s * .30 + .17, 1.245, -.52], [s * .30 + .02, 1.29, -.495], .008, '#060607'); }
  for (const s of [-1, 1]) {
    const x = s * .487, y = .948; B.cyl(x, y, -1.672, .118, .124, .035, '#0b0c0d', PLAIN, [Math.PI / 2, 0, 0], 30); B.cyl(x, y, -1.688, .100, .100, .02, '#1c2126', GLASS, [Math.PI / 2, 0, 0], 30);
    for (const q of [0, Math.PI]) B.add(new THREE.TorusGeometry(.092, .0105, 6, 26, Math.PI * .84).rotateZ(q + Math.PI * .08).translate(x, y, -1.700), '#f4f8ff', DRL, 80);
    B.soft(x, y + .018, -1.700, .095, .050, .012, .005, '#eef2f4', HEAD); B.soft(x, y - .036, -1.700, .085, .024, .012, .005, '#9aa3a8', HEAD); B.box(x, y - .008, -1.703, .12, .008, .012, '#0b0c0d');
    // wing face: running light above, black cladding with two fog lamps below
    B.soft(s * .725, .955, -1.655, .135, .070, .03, .012, '#08090a'); B.soft(s * .725, .957, -1.672, .088, .020, .012, .005, '#f4f8ff', DRL); B.soft(s * .765, .815, -1.700, .315, .150, .10, .022, SOFT); B.soft(s * .755, .820, -1.752, .165, .062, .012, .005, '#060607'); for (const q of [-.040, .040]) B.soft(s * .755 + q, .820, -1.760, .046, .040, .012, .005, '#e9eef0', HEAD);
  }

  // ---- front bumper: black beam, grey face plates, two hook pads
  B.soft(0, .575, -1.80, 1.34, .27, .20, .035, SOFT); front(B, -1.905, .03, both([[.53, .505], [.575, .53], [.575, .635], [.53, .655]]), CLAD, PLAIN, { r: .02 });
  for (const s of [-1, 1]) { B.soft(s * .765, .575, -1.765, .37, .27, .20, .035, SOFT, PLAIN, [0, -s * .16, 0]); B.soft(s * .735, .580, -1.872, .235, .135, .03, .012, CLAD, PLAIN, [0, -s * .12, 0]); B.soft(s * .400, .578, -1.922, .130, .195, .035, .016, '#0d0e0f'); B.ring(s * .40, .445, -1.86, .036, .012, '#0b0b0c', PLAIN, [0, Math.PI / 2, 0], 12); }
  B.soft(0, .582, -1.923, .50, .125, .014, .005, '#0c0d0e'); B.box(0, .43, -1.70, 1.2, .05, .20, '#0d0e0f');

  // ---- cabin: painted screen frame and door frames, black hard top behind the door
  const pane = [[-.655, 1.275], [.655, 1.275], [.590, 1.690], [-.590, 1.690]];
  front(B, -.455, .055, [[-.745, 1.215], [.745, 1.215], [.655, 1.750, .05], [-.655, 1.750, .05]], P, PAINT, { holes: [pane], r: .03, f: screen });
  front(B, -.468, .012, pane, '#050506', PLAIN, { holes: [[[-.612, 1.315], [.612, 1.315], [.556, 1.665], [-.556, 1.665]]], r: .03, bevel: .002, f: screen });
  front(B, -.422, .008, [[-.735, 1.22], [.735, 1.22], [.65, 1.742], [-.65, 1.742]], SOFT, PLAIN, { holes: [pane], r: .03, bevel: 0, f: screen });
  const quad = (S, a, c) => S.quad(...a, c, GLASS);
  quad(glass, [[-.65, 1.28, -.434], [.65, 1.28, -.434], [.585, 1.69, -.217], [-.585, 1.69, -.217]], '#8fa3a8');
  for (const s of [-1, 1]) {
    const f = lean, win = [[-.225, 1.262], [.505, 1.262], [.505, 1.682], [-.045, 1.670]], quarter = [[.885, 1.335], [1.630, 1.335], [1.600, 1.712], [.790, 1.706]];
    flank(B, s * .752, .058, [[-.44, 1.215], [-.175, 1.742], [.655, 1.765], [.655, 1.60], [.800, 1.215]], P, PAINT, { holes: [win], r: .022, f });
    flank(B, s * .719, .010, [[-.44, 1.215], [-.175, 1.735], [.655, 1.758], [.800, 1.215]], SOFT, PLAIN, { holes: [win], r: .022, bevel: 0, f }); // black lining, or the paint shows through the windscreen
    B.box(s * .775, 1.247, .14, .02, .022, .73, '#0a0b0c'); // window rubber
    flank(B, s * .756, .062, [[.660, 1.60], [.660, 1.772], [1.765, 1.790, .07], [1.852, 1.245], [.806, 1.245]], SOFT, PLAIN, { holes: [quarter], r: .05, f });
    const X = y => s * (.752 - Math.max(0, y - BELT) * .21), wall = (S, l, c) => quad(S, l.map(q => [X(q[1]), q[1], q[0]]), c);
    wall(tint, win, '#0b0f11'); wall(tint, quarter, '#070a0b'); B.box(s * .775, 1.50, .632, .012, .50, .010, GAP, PLAIN, [0, 0, s * .206]);
    // mirror
    B.bar([s * .775, 1.215, -.285], [s * .905, 1.235, -.300], .028, SOFT, PLAIN, 8); B.soft(s * .940, 1.325, -.300, .185, .215, .120, .035, SOFT); B.box(s * .945, 1.330, -.238, .145, .165, .006, '#9fabb0', CHROME);
    B.soft(s * .55, .86, .62, .03, .62, 2.1, .01, '#121314'); B.soft(s * .690, .88, .60, .045, .66, 2.20, .015, '#17181a'); // inner trim
  }
  B.loft([[-.205, .640, 1.722, .010], [-.180, .655, 1.735, .022], [-.05, .660, 1.752, .034], [.30, .662, 1.768, .042], [.640, .664, 1.776, .044]].map(([z, w, y, h]) => ({ z, p: [[w - .02, y - .03], [w, y], [w - .035, y + h * .72], [w - .20, y + h]] })), SOFT, PLAIN, 30);
  B.loft([[.655, .668, 1.778, .046], [1.10, .668, 1.782, .048], [1.55, .666, 1.780, .046], [1.72, .660, 1.768, .040], [1.785, .645, 1.745, .024]].map(([z, w, y, h]) => ({ z, p: [[w - .02, y - .035], [w, y], [w - .035, y + h * .72], [w - .20, y + h]] })), SOFT, PLAIN, 30);

  // ---- tail: painted door with the spare on it, black surround for the glass, framed lamps
  front(B, 1.872, .06, both([[.765, .72], [.775, BELT]]), P, PAINT, { r: .02 });
  const back = [[-.575, 1.300], [.575, 1.300], [.520, 1.690], [-.520, 1.690]]; front(B, 1.842, .06, [[-.765, BELT + .005], [.765, BELT + .005], [.640, 1.775, .06], [-.640, 1.775, .06]], SOFT, PLAIN, { holes: [back], r: .035, f: rear });
  quad(tint, [[.575, 1.30, 1.834], [-.575, 1.30, 1.834], [-.520, 1.69, 1.783], [.520, 1.69, 1.783]], '#070a0b'); for (const s of [-1, 1]) { B.soft(s * .36, 1.695, 1.820, .062, .085, .035, .01, '#0d0e0f'); B.box(s * .590, .99, 1.9035, .008, .48, .004, GAP); }
  B.box(0, 1.238, 1.895, 1.18, .008, .02, GAP); B.soft(-.475, 1.02, 1.912, .046, .185, .035, .012, '#0b0c0d');
  for (const s of [-1, 1]) {
    const x = s * .690, y = .985, z = 1.915; B.soft(x, y, 1.900, .168, .268, .055, .02, '#0a0b0c'); for (const [a, b, w, h] of [[0, .118, .160, .020], [0, -.118, .160, .020], [-.071, 0, .018, .245], [.071, 0, .018, .245]]) B.soft(x + a, y + b, z + .012, w, h, .022, .006, '#d0121a', TAIL);
    B.soft(s * .781, y, 1.885, .016, .235, .040, .005, '#d0121a', TAIL); B.box(x, y + .060, z + .012, .110, .050, .008, '#cfd4d6', CHROME); B.box(x, y, z + .012, .110, .034, .008, '#e08a1c', BLINK); B.box(x, y - .058, z + .012, .110, .046, .008, '#cfd4d6', CHROME);
    B.soft(s * .735, .605, 1.920, .390, .290, .225, .035, SOFT, PLAIN, [0, s * .10, 0]); B.soft(s * .815, .650, 2.028, .042, .125, .012, .005, '#b80f16', TAIL);
  }
  B.soft(0, .575, 1.920, 1.12, .210, .20, .03, SOFT); front(B, 2.018, .03, both([[.40, .520], [.53, .560], [.53, .665], [.45, .690]]), CLAD, PLAIN, { r: .02 }); B.soft(0, .600, 2.030, .50, .125, .014, .005, '#0c0d0e');
  B.cyl(.10, 1.08, 1.93, .10, .10, .10, '#101112', PLAIN, [Math.PI / 2, 0, 0], 14); B.merge(heroWheel(.392), .10, 1.085, 2.015, -Math.PI / 2);

  // ---- inside
  B.soft(0, 1.09, -.25, 1.34, .24, .26, .05, '#17181a'); B.soft(.36, 1.185, -.135, .30, .095, .05, .02, '#0b0c0d'); B.box(.36, 1.185, -.108, .25, .07, .004, '#173442', GLASS); B.soft(0, 1.17, -.125, .26, .15, .03, .012, '#0a1a20', GLASS); B.soft(0, .68, .28, .2, .24, .74, .04, '#17181a'); B.bar([.02, .80, .16], [.03, .93, .13], .014, '#8f9497', CHROME); B.ball(.03, .94, .13, .032, .032, .032, '#0b0c0d');
  for (const s of [-1, 1]) { B.soft(s * .36, .72, .40, .50, .15, .50, .05, LEATHER); B.soft(s * .36, 1.04, .67, .47, .58, .13, .05, LEATHER, PLAIN, [-.16, 0, 0]); B.soft(s * .36, 1.42, .73, .25, .16, .09, .035, LEATHER, PLAIN, [-.16, 0, 0]); B.soft(s * .27, 1.33, 1.56, .24, .15, .08, .03, LEATHER); }
  B.soft(0, .74, 1.28, 1.0, .13, .42, .04, LEATHER); B.soft(0, 1.02, 1.52, 1.0, .44, .11, .04, LEATHER, PLAIN, [-.12, 0, 0]); B.box(0, 1.655, -.190, .17, .045, .015, '#0b0c0d');
  // whip aerial, and lemon with chillies under the bumper
  B.bar([-.80, .99, -.555], [-.80, 1.31, -.560], .0035, '#0a0a0a'); B.cyl(-.795, .99, -.555, .022, .022, .03, SOFT, PLAIN, [0, 0, Math.PI / 2], 10);
  B.bar([-.62, .46, -1.86], [-.62, .27, -1.86], .004, '#222222'); B.ball(-.62, .385, -1.86, .030, .030, .030, '#e6d02a', PLAIN, null, 1); for (let i = 0; i < 4; i++) B.bar([-.652, .345 - i * .022, -1.86], [-.578, .340 - i * .022, -1.855], .008, '#3f7a24');
  return { body, glass, tint };
}

/** Bolt-on white light bar and two pods: subtle as a wedding. */
export function ledBar() { const s = new Shape(); s.soft(0, 1.865, -.12, 1.16, .075, .075, .015, '#0b0c0d'); for (let i = 0; i < 12; i++) s.soft(-.506 + i * .092, 1.865, -.162, .074, .05, .012, .004, '#f4f8ff', DRL); for (const x of [-1, 1]) { s.soft(x * .52, .775, -1.86, .13, .10, .06, .015, '#0b0c0d'); s.soft(x * .52, .775, -1.893, .105, .075, .012, .004, '#f4f8ff', DRL); s.bar([x * .40, 1.80, -.12], [x * .40, 1.85, -.12], .014, '#0b0c0d'); } return s; }

/** Axle along x, outer face +x: five split spokes, bright faces over a dark barrel. */
export function heroWheel(r = .4) {
  const s = new Shape(), R = [0, 0, Math.PI / 2], rim = r * .655;
  const tread = new THREE.LatheGeometry([[rim, -.118], [r * .86, -.128], [r * .955, -.112], [r * .985, -.070], [r * .985, .070], [r * .955, .112], [r * .86, .128], [rim, .118]].map(p => new THREE.Vector2(...p)), 40); s.add(tread.rotateZ(-Math.PI / 2), TYRE, PLAIN, 32);
  for (let i = 0; i < 30; i++) { const a = i / 30 * Math.PI * 2; for (const q of [-1, 1]) { const b = a + q * .05; s.box(q * .052, Math.cos(b) * r * .982, Math.sin(b) * r * .982, .078, .012, .054, TYRE, PLAIN, [b, 0, 0]); s.box(q * .112, Math.cos(b) * r * .945, Math.sin(b) * r * .945, .026, .030, .036, TYRE, PLAIN, [b, 0, 0]); } }
  s.cyl(.02, 0, 0, rim, rim, .19, '#1a1b1d', PLAIN, R, 36); s.add(new THREE.TorusGeometry(rim * .985, .0085, 6, 44).rotateY(Math.PI / 2).translate(.116, 0, 0), ALLOY, CHROME, 80); s.cyl(.112, 0, 0, rim * .94, rim * .94, .012, '#0a0a0b', PLAIN, R, 36);
  const arm = (r0, a0, r1, a1, w, x, c, fx) => { const y0 = Math.cos(a0) * r0, z0 = Math.sin(a0) * r0, y1 = Math.cos(a1) * r1, z1 = Math.sin(a1) * r1; s.box(x, (y0 + y1) / 2, (z0 + z1) / 2, .022, Math.hypot(y1 - y0, z1 - z0), w, c, fx, [Math.atan2(z1 - z0, y1 - y0), 0, 0]); };
  for (let i = 0; i < 5; i++) {
    const a = i * Math.PI * .4; for (const q of [-1, 1]) { for (const [w, x, c, fx] of [[.058, .122, '#222427', PLAIN], [.034, .131, ALLOY, CHROME]]) { arm(rim * .20, a + q * .36, rim * .60, a + q * .155, w, x, c, fx); arm(rim * .56, a + q * .150, rim * .975, a + q * .300, w, x, c, fx); } }
    arm(rim * .60, a - .20, rim * .60, a + .20, .034, .130, ALLOY, CHROME); s.cyl(.136, Math.cos(a + .628) * rim * .17, Math.sin(a + .628) * rim * .17, .010, .010, .014, '#8d9295', CHROME, R, 6);
  }
  s.cyl(.128, 0, 0, rim * .24, rim * .26, .022, '#232527', PLAIN, R, 20); s.cyl(.140, 0, 0, rim * .115, rim * .125, .018, '#101112', PLAIN, R, 16); return s;
}
