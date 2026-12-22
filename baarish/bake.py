"""Makes grid.png and works.png, the flood model's view of the city pack. Needs numpy and pillow.
   python bake.py [land.json]   (land.json: raw OSM extract with waterway=drain, optional)"""
import json, sys, heapq, os
import numpy as np
from PIL import Image, ImageDraw
Image.MAX_IMAGE_PIXELS = None
here = os.path.dirname(os.path.abspath(__file__)); city = os.path.join(here, '..', 'city')
meta = json.load(open(f'{city}/city.json')); H = meta['half']; N = 1024; DX = 2 * H / N; S = 4; M = N * S
T = np.fromfile(f'{city}/terrain.bin', '<u2').reshape(meta['terrain']['n'], -1) / 100.; tn, tc = meta['terrain']['n'], meta['terrain']['cell']

def ground(x, z):
    fx = np.clip((np.asarray(x, float) + H) / tc, 0, tn - 1.001); fz = np.clip((np.asarray(z, float) + H) / tc, 0, tn - 1.001)
    i = fx.astype(int); j = fz.astype(int); u = fx - i; v = fz - j; a, b, c, d = T[j, i], T[j, i + 1], T[j + 1, i], T[j + 1, i + 1]
    return np.where(u + v < 1, a + (b - a) * u + (c - a) * v, d + (c - d) * (1 - u) + (b - d) * (1 - v))
cx = (np.arange(N) + .5) * DX - H; X, Z = np.meshgrid(cx, cx); G = ground(X, Z)
def cell(x, z): return min(N - 1, max(0, int((x + H) / DX))), min(N - 1, max(0, int((z + H) / DX)))
down = lambda im: np.asarray(im, np.float32).reshape(N, S, N, S).mean((1, 3)) / 255
px = lambda p: [((x + H) / DX * S, (z + H) / DX * S) for x, z in p]

# buildings -> open fraction of each cell
buf = open(f'{city}/buildings.bin', 'rb').read(); im = Image.new('L', (M, M)); dr = ImageDraw.Draw(im); o = 0; U = meta['unit']
for _ in range(meta['buildings']):
    n = buf[o]; o += 4; q = np.frombuffer(buf, '<i2', n * 2, o).reshape(-1, 2) * U; o += n * 4; dr.polygon(px(q), fill=255)
cover = down(im)

# roads: kerb-deep channels; main roads marked for the score; underpasses cut to their real depth
R = json.load(open(f'{city}/roads.json')); ri = Image.new('L', (M, M)); rd = ImageDraw.Draw(ri); mi = Image.new('L', (M, M)); md = ImageDraw.Draw(mi)
cut = np.zeros((N, N)); lid = np.zeros((N, N), bool)
for r in R['roads']:
    p = np.array(r['p']).reshape(-1, 2); y = np.array(r['y']) if r.get('y') else np.zeros(len(p))
    for a in range(len(p) - 1):
        if max(y[a], y[a + 1]) > .8: continue
        w = r['w']; seg = px(p[a:a + 2]); rd.line(seg, 255, max(1, round(w / DX * S)))
        if r['c'] <= 4 and min(y[a], y[a + 1]) > -.3: md.line(seg, 255, max(1, round(w / DX * S)))
        if min(y[a], y[a + 1]) < -.05:
            L = np.hypot(*(p[a + 1] - p[a])); k = max(2, int(L / 1.5)); prev = None
            for t in np.linspace(0, 1, k):
                x, z = p[a] + (p[a + 1] - p[a]) * t; c = cell(x, z); oy = y[a] + (y[a + 1] - y[a]) * t
                l = [c]
                if prev and prev[0] != c[0] and prev[1] != c[1]: l.append((c[0], prev[1]))   # keep the trench 4-connected
                for i, j in l:
                    cut[j, i] = min(cut[j, i], oy); lid[j, i] |= r.get('b') == -1
                prev = c
road = down(ri); main = down(mi)
trench = cut < -.05
phi = np.clip(1 - cover, .06, 1); phi[trench] = 1
bed = G - .4 * np.minimum(1, road * 1.5)

def flood(b, seeds=None):
    """priority flood: filled surface, and the downstream neighbour of every cell"""
    f = b.copy(); done = np.zeros_like(b, bool); par = np.full(b.size, -1, np.int64); h = []; order = []
    for i in range(N):
        for q in ((0, i), (N - 1, i), (i, 0), (i, N - 1)):
            if not done[q]: done[q] = True; heapq.heappush(h, (f[q], q[0] * N + q[1]))
    while h:
        v, k = heapq.heappop(h); j, i = divmod(k, N); order.append(k)
        for a, c in ((j - 1, i), (j + 1, i), (j, i - 1), (j, i + 1)):
            if 0 <= a < N and 0 <= c < N and not done[a, c]:
                done[a, c] = True; par[a * N + c] = k; f[a, c] = max(v, b[a, c]); heapq.heappush(h, (f[a, c], a * N + c))
    return f, par, order
f, par, order = flood(bed); pit = f - bed
print('pits: volume Mm3 %.2f  cells>0.3m %.1f%%  >1m %.1f%%  max %.1f' % (pit.sum() * DX * DX / 1e6, (pit > .3).mean() * 100, (pit > 1).mean() * 100, pit.max()))
# half of every closed dip in 30 m satellite data is taken to be noise
bed += .5 * pit

# drains that already exist on the map
dr_lines = []
if len(sys.argv) > 1:
    la0, lo0 = meta['origin']; mx, mz = meta['mPerDeg']
    for e in json.load(open(sys.argv[1]))['elements']:
        if e.get('tags', {}).get('waterway') != 'drain' or not e.get('geometry'): continue
        p = [((g['lon'] - lo0) * mx, -(g['lat'] - la0) * mz) for g in e['geometry']]; dr_lines.append((e['tags'].get('name'), p))
long = [p for n, p in dr_lines if sum(np.hypot(p[i+1][0] - p[i][0], p[i+1][1] - p[i][1]) for i in range(len(p) - 1)) > 250]
drains = []; isdrain = np.zeros((N, N), bool); base = bed.copy()
for p in long:
    if ground(*p[0]) < ground(*p[-1]): p = p[::-1]
    inv = 1e9; keep = []; prev = None
    for a in range(len(p) - 1):
        L = np.hypot(p[a+1][0] - p[a][0], p[a+1][1] - p[a][1])
        for t in np.linspace(0, 1, max(2, int(L / 4))):
            x = p[a][0] + (p[a+1][0] - p[a][0]) * t; z = p[a][1] + (p[a+1][1] - p[a][1]) * t
            if abs(x) > H - 20 or abs(z) > H - 20: continue
            i, j = cell(x, z); inv = min(inv, base[j, i] - 1.3); inv = max(inv, base[j, i] - 2.6); l = [(i, j)]
            if prev and prev[0] != i and prev[1] != j: l.append((i, prev[1]))
            for i, j in l:
                if not trench[j, i]: bed[j, i] = min(bed[j, i], inv); isdrain[j, i] = True; phi[j, i] = max(phi[j, i], .6)
            prev = (i, j)
    q = [(round(x), round(z)) for x, z in p if abs(x) < H and abs(z) < H]
    if len(q) > 1: drains.append(q)

SITES = [('Hero Honda Chowk', -5615, 2667, 190), ('Rajiv Chowk', -3280, 1594, 200), ('Subhash Chowk', -2985, 3475, 180), ('Signature Tower', -980, -1095, 330), ('MG Road', 440, -1995, 200),
         ('Sikandarpur', 2630, -2480, 480), ('Golf Course Road', 2690, -600, 480), ('Sector 53-54', 3125, 1160, 200), ('Cyber City', 2130, -4220, 200)]
site = np.zeros((N, N), np.uint8)
for k, (n, x, z, r) in enumerate(SITES): site[(np.hypot(X - x, Z - z) < r) & trench] = k + 1
f, par, order = flood(bed)
from scipy.ndimage import distance_transform_edt
ds, near = distance_transform_edt(site == 0, return_indices=True); lab = np.where(ds < 6, site[near[0], near[1]], 0).ravel().astype(np.uint8); acc = np.ones(N * N); fp = par
for k in order:
    if lab[k] == 0 and par[k] >= 0: lab[k] = lab[par[k]]
for k in reversed(order):
    if par[k] >= 0: acc[par[k]] += acc[k]
for k, s in enumerate(SITES): print(s[0], 'trench cells', int((site == k + 1).sum()), 'catchment ha', round(float((lab == k + 1).sum()) * DX * DX / 1e4))
print('trench cells in no site', int((trench & (site == 0)).sum()))
if '--stat' in sys.argv:
    a = np.log10(acc.reshape(N, N)); lb = lab.reshape(N, N); pal = np.random.RandomState(4).randint(60, 230, (10, 3)); pal[0] = 25
    im = (pal[lb] * .5 + (np.clip(a - 1.5, 0, 3) / 3 * 200)[..., None]).clip(0, 255).astype('u1'); im[trench] = [255, 60, 0]
    Image.fromarray(im).save('/private/tmp/claude-501/s/258183380137/scratchpad/acc.png'); sys.exit()

land = np.asarray(Image.open(f'{city}/land.png'))[::2, ::2]; lake = (land == 6) & ~trench; bed[lake] -= 1.
bed = np.where(trench, G + cut - .4, bed)
d = np.clip(np.round((bed - G) * 100 + 1000), 0, 65535).astype(int)
flags = site | ((cut < -.6) * 16) | ((trench | isdrain) * 32) | (trench * 64)
big = np.clip((np.log10(acc.reshape(N, N)) - 1.2) / 3.2 * 15, 0, 15).astype(int)
Image.fromarray(np.dstack([d >> 8, d & 255, np.round(phi * 255)]).astype('u1')).save(f'{here}/grid.png', optimize=True)
Image.fromarray(np.dstack([main * 255, flags, lab.reshape(N, N) * 16 + big]).astype('u1')).save(f'{here}/works.png', optimize=True)
json.dump(drains, open(f'{here}/drains.json', 'w'), separators=(',', ':'))
print('main road km2', round(float(main.sum()) * DX * DX / 1e6, 2), 'mean open', phi.mean())
