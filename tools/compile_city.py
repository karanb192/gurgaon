"""Raw OSM / Overture / elevation downloads -> the compact city pack in city/.
Usage: python tools/compile_city.py <raw dir> <out dir>"""
import json, math, sys, os, glob, heapq, re
from collections import defaultdict
import numpy as np
from PIL import Image, ImageDraw
from scipy import ndimage as ndi
from scipy.spatial import cKDTree
RAW, OUT = sys.argv[1], sys.argv[2]; os.makedirs(OUT, exist_ok=True)
LAT0, LON0, MX, MZ = 28.460, 77.0675, 97868.0, 110830.0
HALF = 6100; U = 0.2; CH = 400
rng = np.random.default_rng(7)
P = lambda lat, lon: ((lon-LON0)*MX, -(lat-LAT0)*MZ)
load = lambda n: json.load(open(f'{RAW}/{n}.json'))['elements']
geo = lambda e: [P(g['lat'], g['lon']) for g in e.get('geometry', [])]
inside = lambda x, z: abs(x) < HALF and abs(z) < HALF
def area(p): return abs(sum(a[0]*b[1]-b[0]*a[1] for a, b in zip(p, p[1:]+p[:1])))/2

# --- terrain: 25 m grid; SRTM sees roofs as ground, so open then blur
N = 489; CELL = 2*HALF/(N-1); Z = 14
tiles = {}
for f in glob.glob(f'{RAW}/dem/*.png'):
    _, x, y = os.path.basename(f)[:-4].split('_')
    a = np.asarray(Image.open(f).convert('RGB')).astype(float)
    tiles[int(x), int(y)] = a[..., 0]*256+a[..., 1]+a[..., 2]/256-32768
tx0, ty0 = min(t[0] for t in tiles), min(t[1] for t in tiles)
big = np.zeros(((max(t[1] for t in tiles)-ty0+1)*256, (max(t[0] for t in tiles)-tx0+1)*256))
for (x, y), a in tiles.items(): big[(y-ty0)*256:(y-ty0+1)*256, (x-tx0)*256:(x-tx0+1)*256] = a
gx = np.linspace(-HALF, HALF, N); lon = gx/MX+LON0; lat = -gx/MZ+LAT0
px = ((lon+180)/360*2**Z-tx0)*256-.5
py = ((1-np.arcsinh(np.tan(np.radians(lat)))/math.pi)/2*2**Z-ty0)*256-.5
H = ndi.map_coordinates(big, np.meshgrid(py, px, indexing='ij'), order=1, mode='nearest')
flat = ndi.gaussian_filter(ndi.grey_opening(H, 7), 4); hill = ndi.gaussian_filter(H, 1.2)
rough = ndi.gaussian_filter(ndi.maximum_filter(flat, 25)-ndi.minimum_filter(flat, 25), 6)
w = np.clip((rough-14)/16, 0, 1); H = flat*(1-w)+hill*w
base = float(np.floor(H.min())); H -= base
np.round(H*100).astype('<u2').tofile(f'{OUT}/terrain.bin')
def ground(x, z):
    return ndi.map_coordinates(H, [[(z+HALF)/CELL], [(x+HALF)/CELL]], order=1, mode='nearest')[0]

# --- roads: resample, then lift bridges and sink underpasses with ramps
W = dict(motorway=15, trunk=12, primary=10.5, secondary=9.5, tertiary=8, unclassified=6.5, residential=6,
         living_street=5, service=4.5, motorway_link=7.5, trunk_link=7, primary_link=6.5, secondary_link=6.5,
         tertiary_link=6, track=3.5)
CLS = list(W); BIG = set(CLS[:5]+CLS[9:14])
names, nid, roads = [], {}, []
def name_id(s):
    if not s: return -1
    if s not in nid: nid[s] = len(names); names.append(s)
    return nid[s]
for e in load('roads'):
    t = e['tags']; c = t['highway']
    if c not in W or t.get('access') == 'no' and c == 'track': continue
    p = geo(e)
    if c in BIG or 'bridge' in t or 'tunnel' in t:
        q = [p[0]]
        for a, b in zip(p, p[1:]):
            n = max(1, math.ceil(math.dist(a, b)/15))
            q += [(a[0]+(b[0]-a[0])*i/n, a[1]+(b[1]-a[1])*i/n) for i in range(1, n+1)]
        p = q
    try: lanes = int(t.get('lanes', 0))
    except ValueError: lanes = 0
    width = min(max(W[c], lanes*3.4 if c in BIG else 0), 18)
    if c in BIG and t.get('oneway') != 'yes' and not c.endswith('_link') and c != 'motorway': width = max(width, 10)
    try: layer = int(t.get('layer', 0))
    except ValueError: layer = 0
    h = 0
    if t.get('bridge', 'no') != 'no': h = 6.5*max(1, min(layer, 3))
    elif t.get('tunnel') == 'yes' and c in BIG: h = -5.8
    roads.append(dict(c=c, p=p, w=width, one=t.get('oneway') == 'yes', n=name_id(t.get('name')), h=h))
key = lambda p: (round(p[0], 1), round(p[1], 1))
adj = defaultdict(list); off = {}; heap = []
for r in roads:
    ks = [key(p) for p in r['p']]; r['k'] = ks
    if r['c'] in BIG or r['h']:
        for a, b in zip(ks, ks[1:]):
            d = math.dist(a, b); adj[a].append((b, d)); adj[b].append((a, d))
    if r['h']:
        for k in ks:
            if abs(r['h']) > abs(off.get(k, 0)): off[k] = r['h']
for sign in (1, -1):
    seeds = {k: abs(v) for k, v in off.items() if v*sign > 0}; best = dict(seeds)
    heap = [(-v, k) for k, v in seeds.items()]; heapq.heapify(heap)
    while heap:
        v, k = heapq.heappop(heap); v = -v
        if v < best.get(k, 0): continue
        for m, d in adj[k]:
            nv = v-d*.05
            if nv > .05 and nv > best.get(m, 0) and off.get(m, 0)*sign >= 0:
                best[m] = nv; heapq.heappush(heap, (-nv, m))
    for k, v in best.items():
        if abs(v) > abs(off.get(k, 0)): off[k] = v*sign
out = []; segs = []
for r in roads:
    pts = [(x, z, off.get(k, 0)) for (x, z), k in zip(r['p'], r['k'])]
    runs, cur = [], []
    for p in pts:
        if inside(p[0], p[1]): cur.append(p)
        else:
            if len(cur) > 1: runs.append(cur)
            cur = []
    if len(cur) > 1: runs.append(cur)
    for run in runs:
        o = dict(c=CLS.index(r['c']), w=r['w'], p=[v for x, z, _ in run for v in (round(x, 1), round(z, 1))])
        if r['one']: o['o'] = 1
        if r['n'] >= 0: o['n'] = r['n']
        if r['h']: o['b'] = 1 if r['h'] > 0 else -1
        if any(abs(q[2]) > .04 for q in run): o['y'] = [round(q[2], 2) for q in run]
        out.append(o); segs.append((r, run))

# --- land cover raster (6 m), cut mask (3 m)
R = 2048; S = R/(2*HALF); img = Image.new('L', (R, R), 0); dr = ImageDraw.Draw(img)
pix = lambda p: [((x+HALF)*S, (z+HALF)*S) for x, z in p]
KIND = {'residential': 1, 'commercial': 2, 'retail': 2, 'education': 1, 'industrial': 8, 'construction': 9, 'military': 11,
        'grass': 3, 'village_green': 3, 'recreation_ground': 3, 'park': 3, 'garden': 3, 'common': 3, 'dog_park': 3, 'playground': 3,
        'forest': 4, 'wood': 4, 'scrub': 4, 'grassland': 4, 'nature_reserve': 4, 'golf_course': 5, 'water': 6, 'basin': 6, 'wetland': 6, 'pitch': 7}
land = load('land'); zones, waters = [], []
def rings(e):
    if e['type'] == 'way': return [geo(e)]
    return [geo(m) for m in e.get('members', []) if m.get('role') == 'outer' and len(m.get('geometry', [])) > 3]
for e in land:
    t = e['tags']; k = next((KIND[t[a]] for a in ('natural', 'leisure', 'landuse') if t.get(a) in KIND), None)
    if k is None: continue
    for p in rings(e):
        if len(p) > 3: zones.append((k, area(p), p, t.get('name')))
zones.sort(key=lambda z: -z[1])
for k, a, p, n in sorted(zones, key=lambda z: (z[0] == 6, -z[1])):
    dr.polygon(pix(p), fill=k)
    if k == 6 and a > 150 and inside(*p[0]): waters.append([round(v, 1) for q in p for v in q])
img.save(f'{OUT}/land.png', optimize=True); land_a = np.asarray(img)
MR = 4096; MS = MR/(2*HALF); mask = Image.new('L', (MR, MR), 0); md = ImageDraw.Draw(mask)
busy = Image.new('L', (MR, MR), 0); bd = ImageDraw.Draw(busy)
for r, run in segs:
    q = [((x+HALF)*MS, (z+HALF)*MS) for x, z, _ in run]
    bd.line(q, fill=255, width=max(1, round((r['w']+3)*MS)), joint='curve')
    for a, b, u, v in zip(run, run[1:], q, q[1:]):
        if min(a[2], b[2]) < -.25: md.line([u, v], fill=255, width=max(2, round((r['w']+1)*MS)))
from PIL import ImageFilter
mask = mask.filter(ImageFilter.GaussianBlur(1))
mask.save(f'{OUT}/cut.png', optimize=True)

# --- buildings
feats = json.load(open(f'{RAW}/ov_buildings.geojson'))['features']
condo = Image.new('L', (R, R), 0); cd = ImageDraw.Draw(condo)
BLOCKY = re.compile(r'block|phase|colony|sector|nagar|vihar|enclave|lines|estate|kunj|floors|lok|tikri|khera', re.I)
for k, a, p, n in zones:
    if k == 1: cd.polygon(pix(p), fill=255 if n and not BLOCKY.search(n) and a < 260000 else 0)
condo_a = np.asarray(condo)
gcr = [(x, z) for r, run in segs if r['n'] >= 0 and names[r['n']] in ('Golf Course Road', 'Golf Course Extension Road') for x, z, _ in run]
gt = cKDTree(np.array(gcr)); B = []; labels = []
def num(v):
    try: return float(str(v).replace('m', ''))
    except (TypeError, ValueError): return 0
for f in feats:
    g = f['geometry']; pr = f['properties']
    ring = g['coordinates'][0] if g['type'] == 'Polygon' else max(g['coordinates'], key=lambda q: len(q[0]))[0]
    p = [P(b, a) for a, b in ring][:-1]
    if len(p) < 3 or len(p) > 200: continue
    x = sum(q[0] for q in p)/len(p); z = sum(q[1] for q in p)/len(p)
    if not all(abs(v) < HALF-15 for q in p for v in q): continue
    A = area(p)
    if A < 28: continue
    i, j = min(R-1, int((z+HALF)*S)), min(R-1, int((x+HALF)*S)); lk = land_a[i, j]; cl = pr.get('class') or ''
    nm = (pr.get('names') or {}).get('primary')
    h = num(pr.get('height')) or num(pr.get('num_floors'))*3.5; known = h > 0; r = rng.random()
    near = gt.query((x, z))[0] < 900
    ty = 0  # 0 house, 1 apartment tower, 2 glass office, 3 shed/industrial, 4 mall/institution
    if cl in ('industrial', 'shed', 'warehouse') or lk == 8 and A > 300: ty = 3; e = 7+r*5
    elif cl == 'apartments' or condo_a[i, j] and A > 260: ty = 1; e = (44+r*48 if near else 30+r*34) if A > 330 else 13+r*4
    elif cl in ('office', 'commercial') or lk == 2 and A > 420: ty = 2; e = 18+r*r*46+min(A, 4000)/250
    elif cl in ('retail', 'hotel', 'hospital', 'school', 'college', 'stadium', 'transportation', 'train_station'): ty = 4; e = 13+r*12
    elif near and 500 < A < 2600 and lk not in (3, 4) and r < .55: ty = 1; e = 42+r*70
    elif A > 1500: ty = 4 if lk != 11 else 3; e = 9+r*8
    elif lk in (4, 5, 11): e = 3.6+r*3
    else: e = (3.4+r*3 if A < 60 else 7+r*8.5)
    if known and h > 26 and ty == 0: ty = 1 if lk == 1 else 2
    if known and h < 1: h = 0
    h = min(h or e, 170)
    if nm and re.search(r'\bmall\b|hotel', nm, re.I): ty = 4; h = max(h, 20)
    if len(p) > 8:
        from shapely.geometry import Polygon
        s = Polygon(p).simplify(.5)
        if s.geom_type == 'Polygon' and len(s.exterior.coords) > 3: p = list(s.exterior.coords)[:-1]
    if sum(a[0]*b[1]-b[0]*a[1] for a, b in zip(p, p[1:]+p[:1])) < 0: p = p[::-1]
    B.append((int((x+HALF)//CH), int((z+HALF)//CH), ty, h, p))
    bd.polygon([((a+HALF)*MS, (b+HALF)*MS) for a, b in p], fill=255)
    if nm and (h > 14 or A > 900): labels.append([nm, round(x), round(z), round(h), 'building'])
B.sort(key=lambda b: (b[1], b[0])); buf = bytearray(); idx = []; last = None
for cx, cz, ty, h, p in B:
    if (cx, cz) != last: idx.append([cx, cz, len(buf), 0]); last = (cx, cz)
    idx[-1][3] += 1
    buf += bytes([len(p), ty])+int(h*10).to_bytes(2, 'little')
    buf += np.round(np.array(p)/U).astype('<i2').tobytes()
open(f'{OUT}/buildings.bin', 'wb').write(buf)

# --- trees: parks, woods, golf edges, and verges of the bigger roads
ba = np.asarray(busy); T = []
def free(x, z):
    return inside(x, z) and ba[min(MR-1, int((z+HALF)*MS)), min(MR-1, int((x+HALF)*MS))] == 0
for kinds, dens in (((3,), 1/210), ((4,), 1/260), ((5,), 1/420), ((11,), 1/800), ((1,), 1/520), ((0,), 1/1500), ((2,), 1/1600)):
    n = int(4*HALF*HALF*dens); X = rng.uniform(-HALF, HALF, (n, 2))
    k = land_a[((X[:, 1]+HALF)*S).astype(int), ((X[:, 0]+HALF)*S).astype(int)]
    for (x, z), q in zip(X[np.isin(k, kinds)], k[np.isin(k, kinds)]):
        if free(x, z): T.append((x, z, 1 if q == 4 else 0))
for r, run in segs:
    if r['c'] not in ('primary', 'secondary', 'tertiary', 'trunk', 'residential') or r['h']: continue
    step = 14 if r['c'] != 'residential' else 34; acc = rng.random()*step
    for a, b in zip(run, run[1:]):
        L = math.dist(a[:2], b[:2])
        if L < .1 or abs(a[2]) > .5: continue
        nx, nz = -(b[1]-a[1])/L, (b[0]-a[0])/L
        while acc < L:
            for s in (1, -1):
                d = s*(r['w']/2+2.6+rng.random()*1.5); x = a[0]+(b[0]-a[0])*acc/L+nx*d; z = a[1]+(b[1]-a[1])*acc/L+nz*d
                if rng.random() < .8 and free(x, z) and land_a[int((z+HALF)*S), int((x+HALF)*S)] != 6: T.append((x, z, 2))
            acc += step*(.7+rng.random()*.6)
        acc -= L
T.sort(key=lambda t: (int((t[1]+HALF)//CH), int((t[0]+HALF)//CH)))
np.array([[round(x/U), round(z/U), k] for x, z, k in T], '<i2').tofile(f'{OUT}/trees.bin')

# --- metro and names
metro, stations = [], []
for e in load('rail'):
    t = e['tags']; g = geo(e)
    if t.get('railway') == 'subway' and t.get('service') not in ('yard', 'siding'):
        pts = [p for p in g if inside(*p)]
        if len(pts) > 1: metro.append(dict(n=t.get('name', ''), u=int(t.get('tunnel') == 'yes'), p=[round(v, 1) for p in pts for v in p]))
    if t.get('railway') == 'station' and t.get('name'):
        x, z = P(e['lat'], e['lon']) if 'lat' in e else g[0]
        if inside(x, z): stations.append([t['name'], round(x, 1), round(z, 1)])
for e in load('poi'):
    t = e['tags']
    if t.get('place') and t.get('name'):
        x, z = P(e['lat'], e['lon'])
        if inside(x, z): labels.append([t['name'], round(x), round(z), 0, t['place']])
signals = [[round(v, 1) for v in P(e['lat'], e['lon'])] for e in load('poi') if e['tags'].get('highway') == 'traffic_signals']
for k, a, p, n in zones:
    if n and n not in ('none', 'trial') and a > 5000: labels.append([n, round(sum(q[0] for q in p)/len(p)), round(sum(q[1] for q in p)/len(p)), 0, {1: 'housing', 2: 'commercial', 3: 'park', 5: 'golf', 6: 'water'}.get(k, 'zone')])
KEEP = re.compile(r'\bmall\b|cyber ?hub|galleria|market|arcade|horizon center|gateway tower|downtown|signature tower|city centre|baza+r|mandir|milestone|club|iffco tower|infinity tower|baani square', re.I)
labels = [l for l in labels if l[4] not in ('building', 'commercial', 'zone') or KEEP.search(l[0])]
labels = [l for l in labels if not re.search(r'harijan', l[0], re.I)]  # a caste slur, not a name to print
J = lambda n, o: json.dump(o, open(f'{OUT}/{n}.json', 'w'), separators=(',', ':'), ensure_ascii=False)
J('roads', dict(classes=CLS, names=names, roads=out))
J('city', dict(origin=[LAT0, LON0], mPerDeg=[MX, MZ], half=HALF, terrain=dict(n=N, cell=CELL, base=base, max=float(H.max())), unit=U, chunk=CH, chunks=idx,
    buildings=len(B), trees=len(T), metro=metro, stations=stations, waters=waters, labels=labels, signals=signals))
hs = np.array([b[3] for b in B]); ty = np.array([b[2] for b in B])
print('buildings', len(B), 'types', np.bincount(ty), 'h>40', (hs > 40).sum(), 'h>80', (hs > 80).sum(), 'roads', len(out), 'trees', len(T), 'terrain', base, H.max(), 'metro', len(metro), 'stations', len(stations))
under = sorted({names[r['n']] for r, run in segs if r['h'] < 0 and r['n'] >= 0}); print(under)
