"""카카오맵 최대 확대(1단계, 0.25m/px) 지도 모자이크에서 차도·인도(보행로)·횡단보도·노면 화살표를 골라냄.

사용: python3 tools/kakao_roads/extract_l1.py L1.png
  L1.png : 로컬 격자(X0=-930, Z0=-745, 0.25m/px)로 옮긴 카카오 1단계 지도 모자이크
           (타일 https://mts.kakaocdn.net/api/v1/tile/PNGSD02/v27_ad33v/latest/1/{row}/{col}.png 을 사용자 PC 내장 브라우저에서 받아
            mosaic 후 지금 건물 윤곽과 상호상관으로 맞춤: 1차식 좌표에서 동 -1.5m, 남 +7.0m)
출력 (지도 화면 원본은 저작권 때문에 저장소에 넣지 않고, 여기서 뽑은 결과만 넣음):
  tools/kakao_roads/roads_05m.png : 0.5m 격자 (0=그 밖, 1=차도, 2=인도·보행로·광장)
  tools/kakao_roads/marks.json   : 횡단보도(줄무늬 사각형들)와 노면 화살표(위치·방향·길이), 로컬 m 좌표
카카오 지도 색 (2026-12-05 확인): 차도 255,255,255 / 보행로·광장 220,233,241 / 캠퍼스 바탕 209,227,238 /
  건물 251,253,254 / 횡단보도 줄 227,223,218 / 화살표·주차선 회색
"""
import sys, json, math
import numpy as np, cv2

X0, Z0, G = -930.0, -745.0, 0.25
L = cv2.imread(sys.argv[1]).astype(np.int16)
B, Gc, R = L[..., 0], L[..., 1], L[..., 2]
mx, mn = L.max(2), L.min(2); sat = mx - mn
road = (mn >= 252) & (sat <= 2)
paved = (np.abs(R - 220) <= 4) & (np.abs(Gc - 233) <= 4) & (np.abs(B - 241) <= 4)
# 횡단보도 줄은 따뜻한 베이지(R-B≥4), 화살표는 진한 회색(200 이하). 길 가장자리 선(210 회색·푸른 회색)은 빼야 줄과 이어지지 않음
beige = (sat <= 14) & (mx <= 244) & (R - B >= 4) & (R >= 214)
arrowpx = (sat <= 4) & (mx <= 200) & (mn >= 120)
mark = beige | arrowpx
H, W = road.shape
k = lambda r: cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (2 * r + 1, 2 * r + 1))
u8 = lambda m: m.astype(np.uint8)

# 차도 위 표시: 차도에서 0.75m 안에 있는 회색·베이지 칠
roadD = cv2.dilate(u8(road), k(3)) > 0
def comps_of(mask, isb, base):
    """mask 안 덩어리마다 위치·크기·방향과 둘레의 차도 비율. 베이지 줄과 회색 화살표는 따로 셈(붙어 있어도 섞이지 않게)"""
    n, lab, st, cen = cv2.connectedComponentsWithStats(u8(mask), connectivity=8)
    out = []
    for i in range(1, n):
        a = st[i, cv2.CC_STAT_AREA]
        if a < 4 or a > 400: continue  # 0.25㎡ 미만 잡티, 25㎡ 넘는 큰 칠(글자 판 등) 제외
        x0, y0, w0, h0 = st[i, 0], st[i, 1], st[i, 2], st[i, 3]
        X0c, Y0c = max(0, x0 - 3), max(0, y0 - 3)
        sub = lab[Y0c:y0 + h0 + 3, X0c:x0 + w0 + 3] == i
        ys, xs = np.nonzero(sub)
        # 둘레가 얼마나 차도에 닿아 있는지 (주차선은 바탕 쪽, 길 표시는 차도 안)
        ring = (cv2.dilate(u8(sub), k(2)) > 0) & ~sub
        frac = road[Y0c:y0 + h0 + 3, X0c:x0 + w0 + 3][ring].mean()
        xs = xs + X0c; ys = ys + Y0c
        (cx, cy), (w, h), ang = cv2.minAreaRect(np.stack([xs, ys], 1).astype(np.float32))
        out.append(dict(i=base + i, a=int(a), cx=float(cx), cy=float(cy), w=float(max(w, 1)), h=float(max(h, 1)), ang=float(ang),
                        frac=float(frac), beige=isb, xs=xs, ys=ys))
    return out
comps = comps_of(beige & roadD, True, 0) + comps_of(arrowpx & roadD, False, 10 ** 7)
comps = [c for c in comps if c['frac'] >= (0.25 if c['beige'] else 0.3)]

# 횡단보도: 베이지 줄 3개 이상이 1.5m 안에 모여 있는 묶음
bei = [c for c in comps if c['beige']]
grp = np.zeros((H, W), np.uint8)
for c in bei: grp[c['ys'], c['xs']] = 1
gn, glab = cv2.connectedComponents(cv2.dilate(grp, k(6)), connectivity=8)
groups = {}
for c in bei: groups.setdefault(int(glab[int(c['cy']), int(c['cx'])]), []).append(c)
toM = lambda px, py: (round(X0 + (px + 0.5) * G, 2), round(Z0 + (py + 0.5) * G, 2))
crosswalks = []
used = set()
for g, cs in groups.items():
    if len(cs) < 3: continue
    stripes = []
    for c in cs:
        x, z = toM(c['cx'], c['cy'])
        # 줄 하나: 긴 변 방향(라디안, x축 기준), 길이·폭(m)
        w, h, a = c['w'], c['h'], c['ang']
        if w < h: w, h, a = h, w, a + 90
        stripes.append([x, z, round(w * G, 2), round(max(h * G, 0.35), 2), round(math.radians(a), 3)])
        used.add(c['i'])
    xs = np.concatenate([c['xs'] for c in cs]); ys = np.concatenate([c['ys'] for c in cs])
    (cx, cy), (w, h), ang = cv2.minAreaRect(np.stack([xs, ys], 1).astype(np.float32))
    x, z = toM(cx, cy)
    crosswalks.append({'c': [x, z], 'w': round(w * G, 2), 'h': round(h * G, 2), 'a': round(math.radians(ang), 3), 'stripes': stripes})

# 노면 화살표: 횡단보도가 아닌 회색 칠, 길쭉함(길이 2~6m, 길이/폭 1.8 이상)
arrows = []
rej = {'shape': 0, 'spread': 0}
for c in comps:
    if c['i'] in used or c['beige']: continue
    w, h, a = c['w'], c['h'], c['ang']
    if w < h: w, h, a = h, w, a + 90
    Lm, Wm = w * G, h * G
    if not (1.5 <= Lm <= 6.5 and Wm <= 2.2 and Lm / max(Wm, 0.25) >= 1.6 and c['a'] >= 10): rej['shape'] += 1; continue
    # 머리 쪽 찾기: 긴 축으로 투영해 앞뒤 끝 1/3의 폭(퍼짐)을 비교 → 넓은 쪽이 화살촉
    t = math.radians(a); ux, uy = math.cos(t), math.sin(t)
    px = c['xs'] - c['cx']; py = c['ys'] - c['cy']
    s = px * ux + py * uy; q = -px * uy + py * ux
    lo, hi = s.min(), s.max(); third = (hi - lo) / 3
    spreadA = np.ptp(q[s <= lo + third]) if (s <= lo + third).any() else 0
    spreadB = np.ptp(q[s >= hi - third]) if (s >= hi - third).any() else 0
    if abs(spreadA - spreadB) < 1: rej['spread'] += 1; continue  # 화살표 모양이 아님 (주차선·글자 등)
    if spreadA > spreadB: ux, uy = -ux, -uy  # 화살촉이 s가 작은 쪽
    x, z = toM(c['cx'], c['cy'])
    # 방향: 로컬 x=동, z=남 (이미지 아래=남)이라 그대로 각도
    arrows.append({'p': [x, z], 'dir': round(math.atan2(uy, ux), 3), 'len': round(Lm, 2)})

# 0.5m 격자: 칸 안 0.25m 화소 4개 중 차도·보행로 비율로 (바닥 그림은 0.5m, 길찾기 격자는 이것을 1m로 묶어 씀)
road_all = road | (mark & roadD)
def down(m):
    hh, ww = (H // 2) * 2, (W // 2) * 2
    return m[:hh, :ww].reshape(hh // 2, 2, ww // 2, 2).mean((1, 3))
r1, p1 = down(road_all), down(paved)
cls = np.zeros(r1.shape, np.uint8)
cls[p1 >= 0.5] = 2
cls[r1 >= 0.5] = 1
cv2.imwrite('tools/kakao_roads/roads_05m.png', cls)
json.dump({'source': '카카오맵 1단계 지도(지도 © Kakao)에서 뽑은 횡단보도·노면 화살표, 로컬 m 좌표 (x=동, z=남)',
           'crosswalks': crosswalks, 'arrows': arrows}, open('tools/kakao_roads/marks.json', 'w'), ensure_ascii=False)
print('화살표 아닌 회색 칠', rej)
print('crosswalks', len(crosswalks), 'arrows', len(arrows), 'grid', cls.shape, 'road m2', int((cls == 1).sum()) / 4, 'path m2', int((cls == 2).sum()) / 4)
