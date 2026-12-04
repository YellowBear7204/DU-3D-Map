# 카카오맵 사진 모자이크(위경도 정합) -> 지면 텍스처 + 건물 윤곽 + 이름 + 길찾기 격자
import sys, json, base64, numpy as np, cv2
sys.path.insert(0, sys.argv[3] if len(sys.argv) > 3 else '.')
from pois import POIS
mosaic, outdir = sys.argv[1], sys.argv[2]
x0, z0, R, W, H = np.load(mosaic.replace('.png', '_meta.npy'))
x0, z0, W, H = int(x0), int(z0), int(W), int(H)
LAT0, LON0 = 35.9015, 128.8490
MLAT, MLON = 110950.0, 111320.0 * np.cos(np.radians(LAT0))
toxy = lambda lat, lon: ((lon - LON0) * MLON, (LAT0 - lat) * MLAT)
topx = lambda x, z: (int(round((x - x0) / R)), int(round((z - z0) / R)))
img = cv2.imread(mosaic)[:, :, ::-1].astype(int)
r, g, b = img[:, :, 0], img[:, :, 1], img[:, :, 2]
near = lambda c, t: (np.abs(img - np.array(c)).max(axis=2) <= t)
OUT, CAMPUS, WATER, ROAD, GREEN, BLD, UNK = 0, 1, 2, 3, 4, 5, 255
cls = np.full((H, W), UNK, np.uint8)
cls[near((249, 249, 249), 2) | near((245, 245, 245), 3)] = OUT
cls[(b - r >= 15) & (b - r <= 40) & (r >= 200) & (r <= 226) & (g > r)] = CAMPUS
cls[near((163, 214, 235), 10)] = WATER
cls[near((195, 218, 176), 8) | near((184, 216, 151), 8) | near((208, 226, 194), 5)] = GREEN
cls[near((255, 252, 203), 6)] = ROAD  # 주차장 = 포장면
cls[near((255, 255, 255), 1)] = ROAD
cls[near((251, 253, 254), 1) | near((252, 254, 255), 1)] = BLD
dark = (img.max(axis=2) < 200).astype(np.uint8)
colorful = ((img.max(axis=2) - img.min(axis=2)) > 70).astype(np.uint8)  # 아이콘
colorful[(cls == WATER) | (cls == GREEN)] = 0
cls[cv2.dilate(dark | colorful, np.ones((5, 5), np.uint8)) == 1] = UNK
known = (cls != UNK).astype(np.uint8)
d, labels = cv2.distanceTransformWithLabels(1 - known, cv2.DIST_L2, 5, labelType=cv2.DIST_LABEL_PIXEL)
ky, kx = np.nonzero(known)
lut = np.zeros(labels.max() + 1, np.uint8); lut[labels[ky, kx]] = cls[ky, kx]
filled = np.where(cls == UNK, lut[labels], cls).astype(np.uint8)
road = cv2.morphologyEx((filled == ROAD).astype(np.uint8), cv2.MORPH_CLOSE, np.ones((3, 3), np.uint8))
filled[(road == 1) & (filled == CAMPUS)] = ROAD

# 건물 윤곽
bm = cv2.morphologyEx((filled == BLD).astype(np.uint8), cv2.MORPH_OPEN, np.ones((3, 3), np.uint8))
n, lab, st, cen = cv2.connectedComponentsWithStats(bm)
comps = []
for i in range(1, n):
    if st[i][4] < 40: continue
    cs, _ = cv2.findContours((lab == i).astype(np.uint8), cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_SIMPLE)
    c = max(cs, key=cv2.contourArea)
    poly = cv2.approxPolyDP(c, 1.0, True)[:, 0, :]
    if len(poly) < 3: continue
    comps.append({'i': i, 'area': int(st[i][4]), 'poly': poly, 'cx': cen[i][0], 'cy': cen[i][1], 'rect': cv2.minAreaRect(c)})
def nearest_comp(px, py, maxd):
    best, bd = None, 1e9
    for c in comps:
        dd = max(0.0, -cv2.pointPolygonTest(c['poly'].reshape(-1, 1, 2).astype(np.float32), (float(px), float(py)), True))
        if dd < bd: best, bd = c, dd
    return (best, bd) if bd <= maxd else (None, None)
names = {}
cand = []
for name, (lat, lon, kind) in POIS.items():
    if kind != 'b': continue
    px, py = topx(*toxy(lat, lon))
    c, dist = nearest_comp(px, py, 18 / R)
    cand.append((dist if c is not None else 1e9, name, c, px, py))
def synth(name, px, py):
    # 사진에서 윤곽을 못 찾은 건물: 카카오 좌표에 기본 상자(28x14m) 생성
    w, h = 14 / R, 7 / R
    poly = np.array([[px - w, py - h], [px + w, py - h], [px + w, py + h], [px - w, py + h]]).astype(int)
    c = {'i': -1, 'area': int(4 * w * h), 'poly': poly, 'cx': px, 'cy': py, 'rect': ((px, py), (2 * w, 2 * h), 0.0), 'synthetic': True}
    comps.append(c); return c
for dist, name, c, px, py in sorted(cand, key=lambda t: t[0]):
    if c is None:
        print('윤곽 없음 → 기본 상자:', name); c = synth(name, px, py); dist = 0
    elif id(c) in names and dist > 4 / R:
        print('다른 건물과 겹침 → 기본 상자:', name); c = synth(name, px, py); dist = 0
    names.setdefault(id(c), []).append((dist, name))
def floors_for(name, area):
    if name is None: return 1 if area < 150 else 3
    if '학사' in name or '6호관' in name or '6관' in name: return 8
    if any(k in name for k in ['온실', '마사', '돈사', '계사', '농장관리사', '사육장']): return 1
    if any(k in name for k in ['체육관', '검도관', '씨름관', '진료소', '라운지']): return 2
    return 5
OX, OZ = x0, z0
def m(px, py): return [round(OX + (px + 0.5) * R, 1), round(OZ + (py + 0.5) * R, 1)]
buildings = []
for k, c in enumerate(comps):
    nl = sorted(names.get(id(c), []))
    name = nl[0][1] if nl else None
    (rx, ry), (rw, rh), ang = c['rect']
    buildings.append({'id': f'k{k:03d}', 'name': name, 'synthetic': bool(c.get('synthetic')), 'aliases': [x[1] for x in nl[1:]], 'floors': floors_for(name, c['area'] * R * R),
        'poly': [m(*p) for p in c['poly'].tolist()], 'c': m(c['cx'], c['cy']),
        'rect': {'c': m(rx, ry), 'w': round(rw * R, 1), 'd': round(rh * R, 1), 'a': round(float(ang), 1)}, 'area': round(c['area'] * R * R)})
print('건물', len(buildings), '이름', sum(1 for b in buildings if b['name']))
lm = [{'name': n, 'kind': v[2], 'p': [round(a, 1) for a in toxy(v[0], v[1])]} for n, v in POIS.items() if v[2] in 'flg']
# 지면 텍스처
pal = {OUT: (238, 240, 233), CAMPUS: (214, 230, 196), WATER: (148, 196, 232), ROAD: (246, 241, 230), GREEN: (168, 208, 140), BLD: (200, 210, 196)}
tex = np.zeros((H, W, 3), np.uint8)
for k2, col in pal.items(): tex[filled == k2] = col
tex = cv2.GaussianBlur(tex, (3, 3), 0)
cv2.imwrite(f'{outdir}/ground.jpg', tex[:, :, ::-1], [cv2.IMWRITE_JPEG_QUALITY, 85])
# 길찾기 격자 (3m), 2비트 패킹: 0=불가 1=길 2=건물 내부 3=잔디
G = 3
gh, gw = H // G, W // G
f = filled[:gh * G, :gw * G].reshape(gh, G, gw, G)
walk = (f == ROAD).sum(axis=(1, 3)) >= 2
indoor = (f == BLD).mean(axis=(1, 3)) > 0.5
grass = ((f == CAMPUS) | (f == GREEN)).any(axis=(1, 3))
grid = np.where(walk, 1, np.where(indoor, 2, np.where(grass, 3, 0))).astype(np.uint8).ravel()
pad = (-len(grid)) % 4
grid = np.concatenate([grid, np.zeros(pad, np.uint8)]).reshape(-1, 4)
packed = (grid[:, 0] | (grid[:, 1] << 2) | (grid[:, 2] << 4) | (grid[:, 3] << 6)).astype(np.uint8)
gates = [{'name': '서문', 'p': [round(a, 1) for a in toxy(35.899259, 128.843842)]},
         {'name': '남쪽 입구(대구대로)', 'p': [round(a, 1) for a in toxy(35.89745, 128.8478)]},
         {'name': '동쪽 입구', 'p': [round(a, 1) for a in toxy(35.8986, 128.8590)]}]
data = {'source': '카카오맵 화면 캡처 3장 + 카카오맵 장소 좌표 (2026-12-04)', 'origin': {'lat': LAT0, 'lon': LON0},
        'ground': {'x0': OX, 'z0': OZ, 'w': W * R, 'h': H * R},
        'grid': {'w': gw, 'h': gh, 'cell': G * R, 'x0': OX, 'z0': OZ, 'bits': 2, 'data': base64.b64encode(packed.tobytes()).decode()},
        'buildings': buildings, 'landmarks': lm, 'gates': gates}
json.dump(data, open(f'{outdir}/campus.json', 'w'), ensure_ascii=False, separators=(',', ':'))
cv2.imwrite(f'{outdir}/../dbg_k.png', cv2.resize(tex, None, fx=0.45, fy=0.45)[:, :, ::-1])
