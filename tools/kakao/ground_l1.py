"""카카오맵 최대 확대(1단계) 지도 모자이크로 3D 바닥 그림(길·주차장·잔디·운동장·물)을 새로 그림.

사용: python3 ground_l1.py L1_reg.png cov.png text.png U.png 기존ground.jpg campus.json 출력ground.jpg parking.json
 - 입력 모자이크는 로컬 격자 X0=-930, Z0=-745, 0.25m/px. 출력은 campus.json의 ground 범위를 0.5m/px로.
 - 지도 색으로 나눔: 차도(흰색)→아스팔트, 보도·광장·주차장(옅은 색)→포장, 주차 칸·차선 회색 선→흰 선,
   잔디·운동장(초록), 코트·트랙(원래 색), 물(파랑). 글자·아이콘 자리는 주변 색으로 메움.
 - 캡처가 없는 곳은 기존 바닥 그림을 그대로 씀.
지도 캡처 원본은 저작권 때문에 저장소에 넣지 않음.
"""
import sys, json
import cv2, numpy as np
lp, cp, tp, upth, og, cj, out, picj = sys.argv[1:9]
PICONS = [p['p'] for p in json.load(open(picj))['lots']]
X0, Z0, G = -930, -745, 0.25
L = cv2.imread(lp); COV = cv2.imread(cp, 0) > 0; T = cv2.imread(tp, 0) > 0
F = cv2.blur(L.astype(np.float32), (3, 3)); B, Gc, R = F[..., 0], F[..., 1], F[..., 2]
mx, mn = F.max(2), F.min(2); sat = mx - mn
cls = np.zeros(L.shape[:2], np.uint8)
LAWN, PAVED, ROAD, LINE, BLD, WATER, FIELD, COURT, OUT = range(1, 10)
cls[:] = LAWN
cls[(B >= 236) & (R >= 214)] = PAVED
cls[(sat <= 7) & (mn >= 243)] = OUT
cls[(sat <= 12) & (mx < 238) & (mn >= 150)] = LINE
cls[(Gc > B + 10)] = FIELD
cls[(R > B + 22) & (Gc > B + 10) & (R >= Gc - 4)] = COURT
cls[(np.abs(B - 234) <= 14) & (np.abs(Gc - 214) <= 14) & (np.abs(R - 162) <= 18)] = WATER
road = (mn >= 249.5) & (sat <= 6)  # 차도는 거의 순백 (건물은 아래에서 U로 덮음)
bld = ((B - R) >= 1.2) & (B >= 251) & (Gc >= 249.5) & (R >= 248) & (R <= 253.6)
k3, k5 = np.ones((3, 3), np.uint8), np.ones((5, 5), np.uint8)
bld = cv2.dilate((cv2.imread(upth, 0) > 0).astype(np.uint8), k3) > 0
road = road & ~(cv2.dilate(bld.astype(np.uint8), k3) > 0)
road = cv2.morphologyEx(cv2.morphologyEx(road.astype(np.uint8), cv2.MORPH_OPEN, k5), cv2.MORPH_CLOSE, np.ones((7, 7), np.uint8)) > 0
line = cls == LINE
cls[line] = PAVED
cls = cv2.medianBlur(cls, 5)  # 경계 얼룩 정리
cls[road] = ROAD; cls[bld] = BLD
# 주차 칸·차선: 포장면 안의 가는 회색 선만 (건물 테두리·찻길 가장자리 선은 뺌)
near = cv2.dilate((road | bld).astype(np.uint8), k5) > 0
line = line & ~near & (cls != WATER)
# 주차 구역: 주차장 아이콘(P) 35m 안의 통로(차도) 양옆 5.5m 포장면 중 지도에 주차 칸 눈금이 보이는 곳.
#  주차선은 통로 방향에 수직으로 2.5m 간격(지도 눈금 간격)으로 다시 그림.
gray = cv2.cvtColor(L, cv2.COLOR_BGR2GRAY).astype(np.float32)
hp = gray - cv2.GaussianBlur(gray, (0, 0), 2.0)
edges = cv2.dilate(((np.abs(hp) > 7)).astype(np.uint8), np.ones((9, 9), np.uint8)) > 0
en = cv2.boxFilter(np.where(edges, 0, hp * hp), -1, (21, 21))
PARK = 10
H_, W_ = cls.shape; yy, xx = np.mgrid[0:H_, 0:W_]
for (px_, pz_) in PICONS:
    cx, cy = (px_ - X0) / G, (pz_ - Z0) / G; r = 35 / G
    x0_, x1_, y0_, y1_ = int(max(cx - r, 0)), int(min(cx + r, W_)), int(max(cy - r, 0)), int(min(cy + r, H_))
    sub = (slice(y0_, y1_), slice(x0_, x1_))
    disk = ((xx[sub] - cx) ** 2 + (yy[sub] - cy) ** 2) <= r * r
    rd = road[sub] & disk
    if rd.sum() < 50: continue
    d = cv2.distanceTransform((~rd).astype(np.uint8), cv2.DIST_L2, 5) * G
    zone = disk & (d > 0) & (d <= 5.5) & np.isin(cls[sub], (PAVED, LAWN)) & (en[sub] > 0.45)
    zone = cv2.morphologyEx(cv2.morphologyEx(zone.astype(np.uint8), cv2.MORPH_CLOSE, np.ones((9, 9), np.uint8)), cv2.MORPH_OPEN, np.ones((9, 9), np.uint8)) > 0
    zone &= disk & (d > 0) & (d <= 5.5) & np.isin(cls[sub], (PAVED, LAWN))
    if zone.sum() * G * G < 20: continue
    ys, xs = np.nonzero(rd); pts = np.stack([xs, ys], 1).astype(np.float32)
    mean, ev = cv2.PCACompute(pts, mean=None); u = ev[0]
    along = ((xx[sub] * u[0] + yy[sub] * u[1]) * G) % 2.5
    c = cls[sub]; c[zone] = PARK; c[zone & (along < 0.22)] = LINE
    edge_line = zone & (d > 5.0)  # 칸 끝선
    c[edge_line] = LINE
# 작은 초록 얼룩(잘못 고른 것) 정리
n, lab, st, _ = cv2.connectedComponentsWithStats((cls == FIELD).astype(np.uint8))
tiny = np.zeros(n, bool); tiny[1:] = st[1:, 4] < 500
cls[tiny[lab]] = PAVED
# 차도 위 작은 코트색 조각 = 횡단보도 줄무늬 → 흰 선
roadd = cv2.dilate(road.astype(np.uint8), np.ones((7, 7), np.uint8)) > 0
n, lab, st, _ = cv2.connectedComponentsWithStats((cls == COURT).astype(np.uint8))
small = np.zeros(n, bool); small[1:] = st[1:, 4] < 400
cls[small[lab] & roadd] = LINE
# 포장 안의 작은 '잔디색' 얼룩 정리 없이 둠. 색 칠하기 (BGR)
pal = {PARK: (150, 146, 142), LAWN: (150, 204, 176), PAVED: (206, 216, 222), ROAD: (134, 128, 122), LINE: (250, 250, 250), BLD: (190, 196, 200),
       WATER: (226, 184, 126), FIELD: (96, 176, 112), OUT: (228, 238, 236)}
img = np.zeros(L.shape, np.uint8)
for k, c in pal.items(): img[cls == k] = c
cm = cls == COURT; img[cm] = (L[cm].astype(np.float32) * 0.85).astype(np.uint8)
# 글자·아이콘 자리 메우기
hole = (T & COV).astype(np.uint8)
# 출력 격자로
D = json.load(open(cj)); g = D['ground']
S = 0.5; W2, H2 = int(round(g['w'] / S)), int(round(g['h'] / S))
A = np.float32([[S / G, 0, (g['x0'] - X0) / G], [0, S / G, (g['z0'] - Z0) / G]])
M = cv2.invertAffineTransform(np.float32([[G / S, 0, (X0 - g['x0']) / S], [0, G / S, (Z0 - g['z0']) / S]]))
warp = lambda im, interp: cv2.warpAffine(im, np.float32([[G / S, 0, (X0 - g['x0']) / S], [0, G / S, (Z0 - g['z0']) / S]]), (W2, H2), flags=interp, borderValue=0)
small_img = cv2.resize(img, None, fx=G / S, fy=G / S, interpolation=cv2.INTER_AREA)
lm = cv2.dilate((cls == LINE).astype(np.uint8), np.ones((2, 2), np.uint8))[::2, ::2][:small_img.shape[0], :small_img.shape[1]] > 0
small_img[lm] = (238, 238, 238)
small_hole = cv2.resize(hole, None, fx=G / S, fy=G / S, interpolation=cv2.INTER_NEAREST)
small_img = cv2.inpaint(small_img, small_hole, 4, cv2.INPAINT_TELEA)
small_cov = cv2.resize(COV.astype(np.uint8), None, fx=G / S, fy=G / S, interpolation=cv2.INTER_NEAREST)
Ms = np.float32([[1, 0, (X0 - g['x0']) / S], [0, 1, (Z0 - g['z0']) / S]])
new = cv2.warpAffine(small_img, Ms, (W2, H2), borderValue=0)
cov = cv2.warpAffine(small_cov, Ms, (W2, H2), flags=cv2.INTER_NEAREST, borderValue=0)
cov = cv2.erode(cov, np.ones((5, 5), np.uint8))
old = cv2.resize(cv2.imread(og), (W2, H2), interpolation=cv2.INTER_LINEAR)
a = cv2.GaussianBlur(cov.astype(np.float32), (9, 9), 0)[..., None]
res = (new * a + old * (1 - a)).astype(np.uint8)
cv2.imwrite(out, res, [cv2.IMWRITE_JPEG_QUALITY, 85])
print('ground', res.shape, 'coverage', cov.mean().round(3))
