# 카카오맵 2단계 확대 캡처 모자이크(mosaic_l2.py, 0.5m/px, JPEG) -> 지면 텍스처 + 건물 윤곽 + 이름 + 길찾기 격자
# build_kakao.py(1m/px PNG용)를 JPEG 잡음과 0.5m/px에 맞게 고친 판
import sys, json, base64, numpy as np, cv2
sys.path.insert(0, sys.argv[3] if len(sys.argv) > 3 else '.')
from pois import POIS
mosaic, outdir = sys.argv[1], sys.argv[2]
import os; DEBUG = os.environ.get('KDEBUG')
x0, z0, R, W, H = np.load(mosaic.replace('.png', '_meta.npy'))
x0, z0, W, H = int(x0), int(z0), int(W), int(H)
LAT0, LON0 = 35.9015, 128.8490
MLAT, MLON = 110950.0, 111320.0 * np.cos(np.radians(LAT0))
toxy = lambda lat, lon: ((lon - LON0) * MLON, (LAT0 - lat) * MLAT)
topx = lambda x, z: (int(round((x - x0) / R)), int(round((z - z0) / R)))
_m = cv2.imread(mosaic); _i = _m.astype(int)
# 캡처 위쪽 머리띠를 가린 자리에 남은 249 회색 가는 가로띠 → 주변 색으로 메움
gb = ((_i.max(axis=2) - _i.min(axis=2) <= 1) & (_i.min(axis=2) >= 247) & (_i.max(axis=2) <= 251)).astype(np.uint8)
gb = cv2.morphologyEx(gb, cv2.MORPH_OPEN, np.ones((1, 15), np.uint8))
gb = gb & (1 - cv2.morphologyEx(gb, cv2.MORPH_OPEN, np.ones((13, 1), np.uint8)))  # 넓은 바깥 회색 지역은 빼고 가는 띠만
MOS = cv2.inpaint(_m, cv2.dilate(gb, np.ones((5, 5), np.uint8)), 5, cv2.INPAINT_TELEA)
img = cv2.medianBlur(MOS, 3)[:, :, ::-1].astype(int)
r, g, b = img[:, :, 0], img[:, :, 1], img[:, :, 2]
near = lambda c, t: (np.abs(img - np.array(c)).max(axis=2) <= t)
OUT, CAMPUS, WATER, ROAD, GREEN, BLD, UNK = 0, 1, 2, 3, 4, 5, 255
cls = np.full((H, W), UNK, np.uint8)
grey = (img.max(axis=2) - img.min(axis=2)) <= 3
cls[(near((249, 249, 249), 3) | near((245, 245, 245), 3)) & grey] = OUT
cls[(b - r >= 12) & (b - r <= 40) & (r >= 196) & (r <= 230) & (g > r)] = CAMPUS
cls[near((163, 214, 235), 14)] = WATER
cls[near((195, 218, 176), 12) | near((184, 216, 151), 12) | near((208, 226, 194), 8)] = GREEN
cls[near((255, 252, 203), 8) | near((248, 232, 196), 10)] = ROAD  # 주차장·광장 포장면
cls[img.min(axis=2) >= 254] = ROAD
cls[(img.min(axis=2) >= 249) & (b - r >= 2) & (b >= 253) & (r <= 253)] = BLD
dark = (img.max(axis=2) < 200).astype(np.uint8)
colorful = ((img.max(axis=2) - img.min(axis=2)) > 70).astype(np.uint8)  # 아이콘
colorful[(cls == WATER) | (cls == GREEN)] = 0
cls[cv2.dilate(dark | colorful, np.ones((7, 7), np.uint8)) == 1] = UNK
known = (cls != UNK).astype(np.uint8)
d, labels = cv2.distanceTransformWithLabels(1 - known, cv2.DIST_L2, 5, labelType=cv2.DIST_LABEL_PIXEL)
ky, kx = np.nonzero(known)
lut = np.zeros(labels.max() + 1, np.uint8); lut[labels[ky, kx]] = cls[ky, kx]
filled = np.where(cls == UNK, lut[labels], cls).astype(np.uint8)
road = cv2.morphologyEx((filled == ROAD).astype(np.uint8), cv2.MORPH_CLOSE, np.ones((3, 3), np.uint8))
filled[(road == 1) & (filled == CAMPUS)] = ROAD
# 길 가장자리의 흐린 픽셀이 건물로 잡힌 가는 조각 제거, 건물 안 구멍 메우기
bm0 = (filled == BLD).astype(np.uint8)
bm1 = cv2.morphologyEx(bm0, cv2.MORPH_OPEN, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (7, 7)))
filled[(bm0 == 1) & (bm1 == 0)] = ROAD
cs, _ = cv2.findContours(bm1, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_SIMPLE)
holes = np.zeros_like(bm1); cv2.drawContours(holes, cs, -1, 1, -1)
filled[(holes == 1) & (filled != BLD)] = BLD

# 건물 윤곽: 살짝 흐린 영상에서 건물 고유색(252,253,255)을 골라냄
sb = cv2.GaussianBlur(MOS.astype(np.float32), (5, 5), 1.2)
sm, sg = sb.min(axis=2), sb[:, :, 1]  # 건물=(252,253,255) 고른 색 / 길=흰색(G≈255) / 캠퍼스 바탕 min≈218
bm = ((sm >= 246) & (sm < 254.2) & (sg < 254.0)).astype(np.uint8)
g249 = ((np.abs(MOS.astype(int) - 249).max(axis=2) <= 2) & (np.ptp(MOS.astype(int), axis=2) <= 1)).astype(np.uint8)
bm[cv2.dilate(cv2.morphologyEx(g249, cv2.MORPH_OPEN, np.ones((5, 5), np.uint8)), np.ones((3, 3), np.uint8)) == 1] = 0  # 바깥 회색(249) 지역은 건물 아님
bm = cv2.morphologyEx(bm, cv2.MORPH_OPEN, np.ones((4, 4), np.uint8))  # 길 가장자리(흰색→파랑 번짐) 선 제거
bm = cv2.morphologyEx(bm, cv2.MORPH_CLOSE, np.ones((3, 3), np.uint8))
txt = cv2.dilate((MOS.max(axis=2) < 170).astype(np.uint8), np.ones((5, 5), np.uint8))  # 이름표 글자 자리
campusish = (filled == CAMPUS) | (filled == GREEN) | (filled == WATER)
# 건물 위에 얹힌 이름표(글자+흰 테두리)가 건물을 갈라 놓은 곳 메우기
#  이름표 양쪽에 같은 방향·폭의 건물 조각이 있으면 두 조각을 잇는 볼록 껍질 안의 이름표 자리를 건물로
lab_ = cv2.dilate((MOS.max(axis=2) < 170).astype(np.uint8), cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (9, 9)))
nl_, ll_, sl_, _ = cv2.connectedComponentsWithStats(lab_)
nbc, lbc, sbc, _ = cv2.connectedComponentsWithStats(bm)
filled_lab = 0
for i in range(1, nl_):
    x_, y_, w_, h_, a_ = sl_[i]
    if a_ * R * R > 600: continue
    pad = 12
    y0_, x0_ = max(0, y_ - pad), max(0, x_ - pad)
    ys, xs = slice(y0_, y_ + h_ + pad), slice(x0_, x_ + w_ + pad)
    Lm = (ll_[ys, xs] == i).astype(np.uint8)
    near = cv2.dilate(Lm, np.ones((9, 9), np.uint8))
    ids = [j for j in np.unique(lbc[ys, xs][near == 1]) if j and sbc[j, 4] * R * R >= 15]
    if len(ids) < 2: continue
    rects = {}
    for j in ids:
        pts = np.column_stack(np.nonzero(lbc == j)[::-1]).astype(np.float32)
        rects[j] = (cv2.minAreaRect(pts), pts)
    done = False
    for p in range(len(ids)):
        for q in range(p + 1, len(ids)):
            (ra, pa), (rb, pb) = rects[ids[p]], rects[ids[q]]
            wa, wb = min(ra[1]), min(rb[1])
            if not (0.45 < wa / max(wb, 1) < 2.2): continue
            hull = cv2.convexHull(np.vstack([pa, pb]).astype(np.int32))
            hr = cv2.minAreaRect(hull)
            if min(hr[1]) > 1.3 * max(wa, wb) + 8: continue  # 한 줄로 늘어선 조각이 아님
            hm = np.zeros((H, W), np.uint8); cv2.fillPoly(hm, [hull], 1)
            fill = hm[ys, xs] & cv2.dilate(Lm, np.ones((5, 5), np.uint8))
            if fill.sum() == 0: continue
            bm[ys, xs][fill == 1] = 1; done = True
    filled_lab += done
print('건물 위 이름표 자리 메움:', filled_lab)
hn, hl, hs, _ = cv2.connectedComponentsWithStats(1 - bm, connectivity=4)
for i in range(1, hn):
    x_, y_, w_, h_, a_ = hs[i]
    if x_ == 0 or y_ == 0 or x_ + w_ >= W or y_ + h_ >= H or a_ * R * R > 2500: continue
    sub = hl[y_:y_ + h_, x_:x_ + w_] == i
    if campusish[y_:y_ + h_, x_:x_ + w_][sub].mean() < 0.5: bm[y_:y_ + h_, x_:x_ + w_][sub] = 1  # 글자·아이콘 구멍
filled[(filled == BLD) & (bm == 0)] = ROAD
# 길: 밝고(min≥232) 푸른 기가 적은(b-r<10) 띠. 건물과 넓은 바깥 회색 지역은 뺌
br_ = sb[:, :, 0] - sb[:, :, 2]
roadw = ((sm >= 232) & (br_ < 10)).astype(np.uint8)
nb_, lb_, sb_, _ = cv2.connectedComponentsWithStats(bm)
ex_ = (np.abs(MOS.astype(int) - np.array([255, 253, 252])).max(axis=2) <= 1).astype(np.float64)
exf = np.bincount(lb_.ravel(), ex_.ravel(), nb_) / np.maximum(sb_[:, 4], 1)
big = np.zeros(nb_, bool); big[1:] = (sb_[1:, 4] * R * R >= 20) & (exf[1:] >= 0.17) & (np.minimum(sb_[1:, 2], sb_[1:, 3]) * R >= 4)
bmb = big[lb_].astype(np.uint8)  # 진짜 건물 덩어리만 (길 위 잡음 점 제외)
roadw[cv2.dilate(bmb, np.ones((3, 3), np.uint8)) == 1] = 0
roadw = cv2.morphologyEx(roadw, cv2.MORPH_OPEN, np.ones((3, 3), np.uint8))
roadw = cv2.morphologyEx(roadw, cv2.MORPH_CLOSE, np.ones((7, 7), np.uint8))
roadw[bmb == 1] = 0
wide = cv2.morphologyEx(roadw, cv2.MORPH_OPEN, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (61, 61)))  # 폭 30m 넘는 덩어리 = 바깥 지역
roadw[wide == 1] = 0
# 글자·아이콘·횡단보도 때문에 끊긴 곳을 이어 붙이되 파란 캠퍼스 바탕으로는 번지지 않게
bluebg = (br_ >= 16) & (sm < 228)
cl = cv2.morphologyEx(roadw, cv2.MORPH_CLOSE, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (13, 13)))
roadw[(cl == 1) & ~bluebg & (bmb == 0)] = 1
nr, lr, sr, _ = cv2.connectedComponentsWithStats(roadw)
small = np.zeros(nr, bool); small[1:] = sr[1:, 4] * R * R < 60
roadw[small[lr]] = 0  # 떨어진 작은 조각(글자 테두리 등) 제거
if DEBUG: cv2.imwrite("/tmp/k/m/roadw.png", roadw * 255); print("roadw", roadw.mean(), wide.mean())
filled[(roadw == 1) & (filled != WATER) & (filled != GREEN)] = ROAD
filled[bm == 1] = BLD
def ortho(mask, c):
    """카카오 건물은 직각 모양이라, 윤곽의 주 방향으로 돌려 1m 격자에 맞춘 뒤 직각 다각형으로 만듦"""
    p = c[:, 0, :].astype(float); d = np.roll(p, -1, 0) - p
    L = np.hypot(d[:, 0], d[:, 1]); a = np.arctan2(d[:, 1], d[:, 0]) % (np.pi / 2)
    ang = np.angle((L * np.exp(4j * a)).sum()) / 4  # 길이 가중 90도 주기 평균
    x_, y_, w_, h_ = cv2.boundingRect(c); pad = 6
    sub = np.zeros((h_ + 2 * pad, w_ + 2 * pad), np.uint8)
    sub[pad:pad + h_, pad:pad + w_] = mask[y_:y_ + h_, x_:x_ + w_]
    S = int(np.hypot(*sub.shape)) + 4; ctr = (sub.shape[1] / 2, sub.shape[0] / 2)
    M = cv2.getRotationMatrix2D(ctr, np.degrees(ang), 1.0); M[:, 2] += (S / 2 - ctr[0], S / 2 - ctr[1])
    rot = cv2.warpAffine(sub.astype(np.float32), M, (S, S), flags=cv2.INTER_LINEAR)
    k = int(round(1 / R)); Sg = S // k
    g = (cv2.resize(rot[:Sg * k, :Sg * k], (Sg, Sg), interpolation=cv2.INTER_AREA) >= 0.5).astype(np.uint8)
    g = cv2.morphologyEx(g, cv2.MORPH_CLOSE, np.ones((3, 3), np.uint8))
    cs2, _ = cv2.findContours(g, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_SIMPLE)
    if not cs2: return None
    q = max(cs2, key=cv2.contourArea)
    if cv2.contourArea(q) < 0.85 * sum(cv2.contourArea(t) for t in cs2) or cv2.contourArea(q) < 4: return None
    q = q[:, 0, :].astype(float) * k
    Mi = cv2.invertAffineTransform(M)
    q = q @ Mi[:, :2].T + Mi[:, 2] + (x_ - pad, y_ - pad)
    return np.round(q).astype(np.int32) if len(q) >= 3 else None
rawb = MOS.astype(int)
exact = (np.abs(rawb - np.array([255, 253, 252])).max(axis=2) <= 1)  # BGR (252,253,255)
n, lab, st, cen = cv2.connectedComponentsWithStats(bm)
if DEBUG: np.save('/tmp/k/v2/lab.npy', lab); np.save('/tmp/k/v2/exact.npy', exact)
comps = []
for i in range(1, n):
    if st[i][4] * R * R < 20: continue
    cs, _ = cv2.findContours((lab == i).astype(np.uint8), cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_SIMPLE)
    c = max(cs, key=cv2.contourArea)
    if min(cv2.minAreaRect(c)[1]) * R < 4: continue  # 폭 4m 미만 가는 조각(길 가장자리 선) 버림
    if exact[lab == i].mean() < 0.17: continue  # 건물 고유색이 드문 덩어리 = 길 교차로 등
    poly = ortho(lab == i, c)
    if poly is None: poly = cv2.approxPolyDP(c, 0.6 / R, True)[:, 0, :]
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
    if c is None: c, dist = nearest_comp(px, py, 30 / R)  # 이름표가 건물에서 좀 떨어진 경우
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
        print('이미 이름 있는 윤곽 근처 → 함께 표기:', name)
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
# 이름표 글자가 건물을 갈라 생긴 이름 없는 조각 → 바로 옆(6m 안, 사이에 글자) 이름 있는 건물의 한 부분으로 표시
masks = {}
def cmask(c):
    if id(c) not in masks:
        mk = np.zeros((H, W), np.uint8); cv2.fillPoly(mk, [c['poly'].reshape(-1, 1, 2).astype(np.int32)], 1); masks[id(c)] = mk
    return masks[id(c)]
k6 = cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (int(12 / R) + 1, int(12 / R) + 1))
for k, c in enumerate(comps):
    if buildings[k]['name'] or c.get('synthetic'): continue
    x_, y_, w_, h_ = cv2.boundingRect(c['poly'].reshape(-1, 1, 2).astype(np.int32))
    ys, xs = slice(max(0, y_ - 16), y_ + h_ + 16), slice(max(0, x_ - 16), x_ + w_ + 16)
    near = cv2.dilate(cmask(c)[ys, xs], k6)
    for j, d in enumerate(comps):
        if not buildings[j]['name'] or d.get('synthetic'): continue
        dm = cmask(d)[ys, xs]
        if not (near & dm).any(): continue
        if (near & cv2.dilate(dm, k6) & txt[ys, xs]).sum() > 20:
            buildings[k]['partOf'] = buildings[j]['name']; buildings[k]['floors'] = buildings[j]['floors']; break
print('이름표에 갈린 조각 → 옆 건물 부분으로:', sum(1 for b in buildings if b.get('partOf')))
print('건물', len(buildings), '이름', sum(1 for b in buildings if b['name']))
lm = [{'name': n, 'kind': v[2], 'p': [round(a, 1) for a in toxy(v[0], v[1])]} for n, v in POIS.items() if v[2] in 'flg']
# 지면 텍스처
pal = {OUT: (238, 240, 233), CAMPUS: (214, 230, 196), WATER: (148, 196, 232), ROAD: (246, 241, 230), GREEN: (168, 208, 140), BLD: (200, 210, 196)}
tex = np.zeros((H, W, 3), np.uint8)
for k2, col in pal.items(): tex[filled == k2] = col
tex = cv2.resize(cv2.GaussianBlur(tex, (3, 3), 0), (W // 2, H // 2), interpolation=cv2.INTER_AREA)
cv2.imwrite(f'{outdir}/ground.jpg', tex[:, :, ::-1], [cv2.IMWRITE_JPEG_QUALITY, 85])
# 길찾기 격자 (3m), 2비트 패킹: 0=불가 1=길 2=건물 내부 3=잔디
G = int(round(3 / R))
gh, gw = H // G, W // G
f = filled[:gh * G, :gw * G].reshape(gh, G, gw, G)
walk = (f == ROAD).sum(axis=(1, 3)) >= 2 * G * G // 9
indoor = (f == BLD).mean(axis=(1, 3)) > 0.5
grass = ((f == CAMPUS) | (f == GREEN)).any(axis=(1, 3))
grid = np.where(walk, 1, np.where(indoor, 2, np.where(grass, 3, 0))).astype(np.uint8).ravel()
pad = (-len(grid)) % 4
grid = np.concatenate([grid, np.zeros(pad, np.uint8)]).reshape(-1, 4)
packed = (grid[:, 0] | (grid[:, 1] << 2) | (grid[:, 2] << 4) | (grid[:, 3] << 6)).astype(np.uint8)
gates = [{'name': '서문', 'p': [round(a, 1) for a in toxy(35.899259, 128.843842)]},
         {'name': '남쪽 입구(대구대로)', 'p': [round(a, 1) for a in toxy(35.89745, 128.8478)]},
         {'name': '동쪽 입구', 'p': [round(a, 1) for a in toxy(35.8986, 128.8590)]}]
data = {'source': '카카오맵 2단계 확대 화면 캡처 26장 + 카카오맵 장소 좌표 (2026-12-04)', 'origin': {'lat': LAT0, 'lon': LON0},
        'ground': {'x0': OX, 'z0': OZ, 'w': W * R, 'h': H * R},
        'grid': {'w': gw, 'h': gh, 'cell': G * R, 'x0': OX, 'z0': OZ, 'bits': 2, 'data': base64.b64encode(packed.tobytes()).decode()},
        'buildings': buildings, 'landmarks': lm, 'gates': gates}
json.dump(data, open(f'{outdir}/campus.json', 'w'), ensure_ascii=False, separators=(',', ':'))
cv2.imwrite(f'{outdir}/../dbg_k.png', cv2.resize(tex, None, fx=0.9, fy=0.9)[:, :, ::-1])
