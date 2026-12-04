"""카카오맵 최대 확대(1단계, 0.25m/px) 지도 타일 모자이크로 건물 윤곽을 다듬음.

사용: python3 refine_l1.py campus.json U.png text.png boundary.json out.json [road.png]
  U.png   : 최대 확대 지도에서 고른 건물 칠(로컬 격자 X0=-930, Z0=-745, 0.25m/px, 255=건물)
  text.png: 지도 글자·아이콘 자리(이름표에 가려 건물 칠이 빠진 곳을 메우는 데 씀)
- 기존 건물마다: 윤곽 3m 안의 건물 칠만 남겨 새 윤곽으로 바꿈(이름·층수·별칭은 그대로).
  이웃 건물과 겹치는 곳은 더 가까운 건물로 나눔. 지도에 거의 안 보이는 건물(스카이뷰로만 본 것)은 그대로 둠.
- 어느 건물에도 속하지 않은 건물 칠(15㎡ 이상, 폭 3m 이상): 3m 안에 건물이 있으면 그 건물에 합치고(이름표에 끊긴 지붕 조각),
  아니면 새 건물(1층)로 추가.
지도 캡처 원본은 저작권 때문에 저장소에 넣지 않음.
"""
import sys, json, math
import cv2, numpy as np
from shapely.geometry import Polygon, Point
X0, Z0, G = -930, -745, 0.25
cj, up, tp, bp, out = sys.argv[1:6]
D = json.load(open(cj)); BND = Polygon(json.load(open(bp)))
U = (cv2.imread(up, 0) > 0).astype(np.uint8); T = (cv2.imread(tp, 0) > 0).astype(np.uint8)
H, W = U.shape
toPx = lambda P: np.int32([[(x - X0) / G, (z - Z0) / G] for x, z in P])
B = D['buildings']
inside = [BND.contains(Point(b['c'])) for b in B]
# 각 건물까지 거리(px)와 가장 가까운 건물 번호
BIG = 1e9; dist = np.full((H, W), BIG, np.float32); own = np.full((H, W), -1, np.int32)
masks = {}
for i, b in enumerate(B):
    if not inside[i]: continue
    m = np.zeros((H, W), np.uint8); cv2.fillPoly(m, [toPx(b['poly'])], 1); masks[i] = m
    d = cv2.distanceTransform(1 - m, cv2.DIST_L2, 5)
    upd = d < dist; dist[upd] = d[upd]; own[upd] = i
R = 3.0 / G
# 스카이뷰 사진과 겹쳐 보니 옛 상자가 마당·길·옆 온실까지 덮던 것 → 지도 윤곽만 씀 (2026-12-04 확인)
SKY_NO = {'s020', 's040', 's075', 's077', 's078'}
def poly_of(m):
    cs, _ = cv2.findContours(m, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_NONE)
    res = []
    for c in cs:
        if cv2.contourArea(c) * G * G < 6: continue
        rect = cv2.minAreaRect(c)
        if cv2.contourArea(c) / max(rect[1][0] * rect[1][1], 1) > 0.86:  # 거의 직사각형이면 직사각형으로
            a = cv2.boxPoints(rect)
        else:
            a = cv2.approxPolyDP(c, 2.2, True)[:, 0, :]
        if len(a) < 3: continue
        p = Polygon([[round(X0 + (x + 0.5) * G, 1), round(Z0 + (y + 0.5) * G, 1)] for x, y in a]).buffer(0)
        for q in ([p] if p.geom_type == 'Polygon' else list(getattr(p, 'geoms', []))):
            if q.geom_type == 'Polygon' and q.area >= 6: res.append(q)
    return res
used = np.zeros((H, W), np.uint8); changed = []; kept = []; skykeep = []
ROAD = (cv2.imread(sys.argv[6], 0) > 0).astype(np.uint8) if len(sys.argv) > 6 else np.zeros((H, W), np.uint8)
newB = []
for i, b in enumerate(B):
    if not inside[i]: newB.append(b); continue
    m = masks[i]; a = m.sum()
    mine = (own == i) & (dist <= R)
    reg = (U == 1) & mine
    if reg.sum() < 0.25 * a:  # 지도에 거의 없음 → 스카이뷰 등으로 넣은 건물, 그대로
        kept.append(b['id']); newB.append(b); used |= m; continue
    # 이름표·아이콘에 가린 곳: 기존 윤곽 안쪽이면 건물로 봄
    reg = reg | ((T == 1) & (m == 1))
    reg = reg.astype(np.uint8)
    reg = cv2.morphologyEx(reg, cv2.MORPH_CLOSE, np.ones((5, 5), np.uint8))
    ps = poly_of(reg)
    if not ps: kept.append(b['id']); newB.append(b); used |= m; continue
    ps.sort(key=lambda p: -p.area)
    main = ps[0]
    # 스카이뷰로 넣은 건물(sky): 지도엔 없지만 스카이뷰 사진에 보였던 큰 덩어리(폭 6m·60㎡ 이상)는 남김
    if b.get('sky') and b['id'] not in SKY_NO:
        old_p = Polygon(b['poly']).buffer(0)
        rem = old_p.difference(main.buffer(0.5)).buffer(-3, join_style=2).buffer(3, join_style=2)
        for g in ([rem] if rem.geom_type == 'Polygon' else list(getattr(rem, 'geoms', []))):
            if g.geom_type == 'Polygon' and g.area >= 60:
                gm = np.zeros((H, W), np.uint8); cv2.fillPoly(gm, [toPx(list(g.exterior.coords))], 1)
                if (gm & ROAD).sum() > 0.2 * gm.sum(): continue
                u = main.union(g.buffer(0.6, join_style=2)).buffer(0)
                if u.geom_type == 'Polygon': main = u.simplify(0.3); skykeep.append((b['id'], b.get('name'), round(g.area)))
    nb = dict(b); nb['poly'] = [list(c) for c in main.exterior.coords[:-1]]
    nb['c'] = [round(main.centroid.x, 1), round(main.centroid.y, 1)]; nb['area'] = int(round(main.area))
    nb['l1'] = True
    newB.append(nb); used |= reg
    old = Polygon(b['poly']).buffer(0)
    iou = old.intersection(main).area / max(old.union(main).area, 1)
    changed.append((b['id'], b.get('name'), round(old.area), round(main.area), round(iou, 2)))
    # 같은 건물의 떨어진 조각(이름표 등에 끊긴 것)
    for k, p in enumerate(ps[1:]):
        if p.area < 15: continue
        q = {'id': f"{b['id']}_{k+1}", 'name': None, 'aliases': [], 'partOf': b['name'] or b.get('partOf'), 'floors': b.get('floors', 1),
             'synthetic': False, 'poly': [list(c) for c in p.exterior.coords[:-1]], 'c': [round(p.centroid.x, 1), round(p.centroid.y, 1)],
             'area': int(round(p.area)), 'l1': True}
        if not q['partOf']: q.pop('partOf')
        newB.append(q)
# 어느 건물에도 안 속한 건물 칠 → 새 건물
rest = ((U == 1) & (cv2.dilate(used, np.ones((5, 5), np.uint8)) == 0)).astype(np.uint8)
rest = cv2.morphologyEx(rest, cv2.MORPH_OPEN, np.ones((5, 5), np.uint8))
added = []; merged = []
for p in poly_of(rest):
    if p.area < 15 or not BND.contains(p.centroid): continue
    rr = p.minimum_rotated_rectangle.exterior.coords
    if min(math.dist(rr[0], rr[1]), math.dist(rr[1], rr[2])) < 3: continue
    near_b = [(nb_, Polygon(nb_['poly']).buffer(0).distance(p)) for nb_ in newB if nb_.get('l1')]
    near_b = [t for t in near_b if t[1] <= 3.0]
    if near_b:
        nb_ = min(near_b, key=lambda t: t[1])[0]
        u = Polygon(nb_['poly']).buffer(0).union(p).buffer(1.6, join_style=2).buffer(-1.6, join_style=2)
        if u.geom_type != 'Polygon': u = max(u.geoms, key=lambda g: g.area)
        u = u.simplify(0.3)
        nb_['poly'] = [[round(x, 1), round(z, 1)] for x, z in u.exterior.coords[:-1]]
        nb_['c'] = [round(u.centroid.x, 1), round(u.centroid.y, 1)]; nb_['area'] = int(round(u.area))
        merged.append((nb_['id'], nb_.get('name'), round(p.area)))
        continue
    q = {'id': 'n%03d' % len(added), 'name': None, 'aliases': [], 'synthetic': False, 'floors': 1,
         'poly': [list(c) for c in p.exterior.coords[:-1]], 'c': [round(p.centroid.x, 1), round(p.centroid.y, 1)], 'area': int(round(p.area)), 'l1': True}
    newB.append(q); added.append((q['id'], q['c'], q['area']))
D['buildings'] = newB
D['source'] = D['source'] + ' + 카카오맵 최대 확대(1단계) 지도로 윤곽 다듬음'
json.dump(D, open(out, 'w'), ensure_ascii=False, separators=(',', ':'))
print('다듬음', len(changed), '그대로(지도에 거의 없음)', len(kept), kept, '새 건물', len(added), '옆 건물에 합친 조각', len(merged))
low = [c for c in changed if c[4] < 0.6]
print('크게 바뀐 건물(IoU<0.6):', low)
print('스카이뷰로 남긴 부분:', skykeep)
json.dump({'changed': changed, 'kept': kept, 'added': added, 'merged': merged, 'skykeep': skykeep}, open(out + '.log.json', 'w'), ensure_ascii=False)
