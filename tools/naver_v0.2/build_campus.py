# 지도 캡처 이미지 -> 지면 텍스처 + 건물 윤곽 + 길찾기 격자
import cv2, numpy as np, json, sys, base64
src, outdir = sys.argv[1], sys.argv[2]
S = 3.0            # m/px (추정)
CX, CY = 555, 465  # '대구대학교' 대표 핀 위치 = 원점
img = cv2.imread(src)[:, :, ::-1].astype(int)
H, W, _ = img.shape
near = lambda c, t: (np.abs(img - np.array(c)).max(axis=2) <= t)
OUT, CAMPUS, WATER, ROAD, GREEN, BLD, UNK = 0, 1, 2, 3, 4, 5, 255
cls = np.full((H, W), UNK, np.uint8)
cls[near((247, 247, 247), 3) | near((233, 233, 233), 3) | near((230, 230, 230), 3)] = OUT
cls[near((229, 237, 244), 5) | near((228, 236, 243), 3)] = CAMPUS
cls[near((165, 209, 242), 12)] = WATER
cls[near((222, 238, 207), 7) | near((220, 236, 205), 4)] = GREEN
cls[near((240, 244, 247), 2) | near((239, 244, 248), 2)] = BLD
cls[near((255, 255, 255), 3)] = ROAD
# markers
red = ((img[:, :, 0] > 200) & (img[:, :, 1] < 140) & (img[:, :, 2] < 130)).astype(np.uint8)
n, lab, st, cen = cv2.connectedComponentsWithStats(red)
markers = [(float(c[0]), float(c[1]), int(s[4])) for s, c in zip(st[1:], cen[1:]) if s[4] >= 150]
# 마커 원(회색 테두리 포함) 영역은 알 수 없음으로
# 마커 원 안의 흰 테두리(길로 오인)만 지우고, 건물 윤곽은 주변 값으로 채움
mk_mask = np.zeros((H, W), np.uint8)
for x, y, a in markers: cv2.circle(mk_mask, (int(x), int(y)), 14, 1, -1)
cls[(mk_mask == 1) & (cls != BLD)] = UNK
# 글자(어두운 픽셀)와 흰 글자 테두리 제거
dark = (img.max(axis=2) < 170).astype(np.uint8)
dark = cv2.dilate(dark, np.ones((7, 7), np.uint8))
cls[dark == 1] = UNK
# unknown -> nearest known class
known = (cls != UNK).astype(np.uint8)
d, labels = cv2.distanceTransformWithLabels(1 - known, cv2.DIST_L2, 5, labelType=cv2.DIST_LABEL_PIXEL)
ky, kx = np.nonzero(known)
lut = np.zeros(labels.max() + 1, np.uint8)
lut[labels[ky, kx]] = cls[ky, kx]
filled = np.where(cls == UNK, lut[labels], cls)
road = (filled == ROAD).astype(np.uint8)
road = cv2.morphologyEx(road, cv2.MORPH_CLOSE, np.ones((3, 3), np.uint8))
filled[(road == 1) & (filled != BLD)] = ROAD

# ---- 건물 윤곽
bmask = (filled == BLD).astype(np.uint8)
bmask = cv2.morphologyEx(bmask, cv2.MORPH_OPEN, np.ones((2, 2), np.uint8))
n, lab, st, cen = cv2.connectedComponentsWithStats(bmask)
NAMES = {  # 지도 사진에 보이는 이름 -> 마커 위치(px)
 '골프연습장': (472, 168), '입지학사 2호관': (324, 186), '신애학사 7호관': (263, 293), '평생교육관': (542, 303),
 '성산홀': (666, 323), '생명과학3관': (916, 362), '디자인예술1관': (332, 385), '웅지관': (445, 447),
 '경영1관': (645, 474), '사회과학1관': (231, 450), '사범1관': (427, 524), '재활과학1관': (764, 528),
 '공학5관': (844, 554), '창업보육센터 2호관': (963, 531), '교수학습지원관': (625, 546),
 '디자인예술대학 5호관': (445, 603), '인문1관': (598, 632), '산학협력단': (720, 653), '행복기숙사': (596, 692),
}
FIELDS = {'야구장': (830, 436)}
LANDMARKS = {'비호동산': (533, 115), '사랑광장': (636, 395), '상림못': (115, 372), '연지': (955, 650),
             '축구장': (420, 95), '늘푸른테마공원': (210, 545), '대구대학교(대표 위치)': (555, 465)}
comps = []
for i in range(1, n):
    if st[i][4] < 20: continue
    m = (lab == i).astype(np.uint8)
    cs, _ = cv2.findContours(m, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_SIMPLE)
    c = max(cs, key=cv2.contourArea)
    poly = cv2.approxPolyDP(c, 1.2, True)[:, 0, :]
    if len(poly) < 3: continue
    comps.append({'i': i, 'area': int(st[i][4]), 'poly': poly, 'cx': float(cen[i][0]), 'cy': float(cen[i][1]), 'rect': cv2.minAreaRect(c), 'm': m})
def comp_near(px, py, maxd=24):
    best, bd = None, 1e9
    for c in comps:
        dd = -cv2.pointPolygonTest(c['poly'].reshape(-1, 1, 2).astype(np.float32), (float(px), float(py)), True)
        dd = max(dd, 0)
        if dd < bd: best, bd = c, dd
    return best if bd <= maxd else None
used = {}
named_markers = set()
for name, (x, y) in NAMES.items():
    c = comp_near(x, y + 10) or comp_near(x, y, 30)
    if c is not None and id(c) not in used: used[id(c)] = name
    else:
        print('no footprint for', name, '-> 기본 상자 생성')
        bx, by = x + 14, y + 1
        poly = np.array([[bx-13, by-7], [bx+13, by-7], [bx+13, by+7], [bx-13, by+7]])
        c = {'i': -1, 'area': 26*14, 'poly': poly, 'cx': bx, 'cy': by, 'rect': ((bx, by), (26, 14), 0.0)}
        comps.append(c); used[id(c)] = name
fields = set()
for name, (x, y) in FIELDS.items():
    c = comp_near(x, y, 5)
    if c is not None: fields.add(id(c)); used[id(c)] = name
# 이름 없는 마커(건물로 보이나 이름 미확인)
unnamed_markers = [m for m in markers if all(abs(m[0] - x) > 4 or abs(m[1] - y) > 4 for x, y in list(NAMES.values()) + list(LANDMARKS.values()))]
def to_m(x, y): return [round((x - CX) * S, 1), round((y - CY) * S, 1)]
buildings, k = [], 0
for c in comps:
    name = used.get(id(c))
    is_field = id(c) in fields
    area_m2 = c['area'] * S * S
    if name and ('학사' in name or '기숙사' in name): floors = 9
    elif is_field: floors = 0
    elif name and '골프' in name: floors = 2
    elif name: floors = 5
    elif c['area'] > 1500: floors = 2
    elif c['area'] < 80: floors = 2
    elif c['area'] < 200: floors = 3
    else: floors = 5
    (rx, ry), (rw, rh), ang = c['rect']
    k += 1
    buildings.append({'id': f'b{k:03d}', 'name': name, 'field': is_field, 'floors': floors,
        'poly': [to_m(*p) for p in c['poly'].tolist()], 'c': to_m(c['cx'], c['cy']),
        'rect': {'c': to_m(rx, ry), 'w': round(rw * S, 1), 'd': round(rh * S, 1), 'a': round(float(ang), 1)}, 'area': round(area_m2)})
# 이름 없는 마커가 가리키는 건물은 'pinned' 표시(이름 확인 필요)
for x, y, a in unnamed_markers:
    c = comp_near(x, y + 10, 20)
    if c is None: continue
    idx = comps.index(c)
    if not buildings[idx]['name']: buildings[idx]['pinned'] = True
print('buildings', len(buildings), 'named', sum(1 for b in buildings if b['name']), 'pinned', sum(1 for b in buildings if b.get('pinned')))
# ---- 지면 텍스처 (2배 확대, 부드럽게)
pal = {OUT: (236, 238, 230), CAMPUS: (214, 230, 196), WATER: (148, 196, 232), ROAD: (246, 241, 230), GREEN: (176, 214, 150), BLD: (205, 214, 200)}
tex = np.zeros((H, W, 3), np.uint8)
for k2, col in pal.items(): tex[filled == k2] = col
tex = cv2.resize(tex, (W * 2, H * 2), interpolation=cv2.INTER_CUBIC)
tex = cv2.GaussianBlur(tex, (3, 3), 0)
cv2.imwrite(f'{outdir}/ground.jpg', tex[:, :, ::-1], [cv2.IMWRITE_JPEG_QUALITY, 88])
# ---- 길찾기 격자 (2px = 6m)
G = 2
gh, gw = H // G, W // G
f = filled[:gh * G, :gw * G].reshape(gh, G, gw, G)
walk = (f == ROAD).any(axis=(1, 3))
indoor = (f == BLD).mean(axis=(1, 3)) > 0.5
grid = np.where(walk, 1, np.where(indoor, 2, np.where((f == CAMPUS).any(axis=(1, 3)), 3, 0))).astype(np.uint8)
# 1=길, 2=건물 내부, 3=잔디/캠퍼스(통행 가능하나 비용 큼), 0=불가(물·캠퍼스 밖)
data = {'scale': S, 'origin_px': [CX, CY], 'image': [W, H], 'grid': {'w': gw, 'h': gh, 'cell': G * S, 'data': base64.b64encode(grid.tobytes()).decode()},
        'buildings': buildings, 'landmarks': [{'name': k3, 'p': to_m(*v)} for k3, v in LANDMARKS.items()],
        'gates': [{'name': '정문', 'p': to_m(690, 712)}, {'name': '서쪽 입구', 'p': to_m(20, 380)}, {'name': '동쪽 입구', 'p': to_m(1040, 400)}]}
json.dump(data, open(f'{outdir}/campus.json', 'w'), ensure_ascii=False)
dbg = tex.copy()
cv2.imwrite(f'{outdir}/../dbg.png', cv2.resize(dbg, (W, H))[:, :, ::-1])
