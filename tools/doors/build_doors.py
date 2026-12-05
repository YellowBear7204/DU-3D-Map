"""건물 입구·출구 자료 만들기 (v0.5.8: 직접 확인한 문만)

사용: python3 tools/doors/build_doors.py
입력:
  src/campus/campus.json          건물 윤곽
  tools/doors/doors_checked.json  카카오 로드뷰(360°)와 VR 캠퍼스 투어로 직접 본 문만 적음. 추정한 문은 넣지 않음 (2026-12-05 사용자 지시)
    { 건물 이름: [ {t:'in'|'out', src, ray:[사진x, 사진z, 방위각], (ray2:[...]), note} ] }
      ray  로드뷰 사진 위치(로컬 m)와 문이 보인 방위각(북 0°, 시계 방향). 윤곽과 처음 만나는 점이 문 위치
      wall 문이 붙은 벽이 지도상 다른 이름 윤곽일 때 그 이름 (예: 공동훈련센터 정문이 AZIT메이커스페이스 윤곽 동쪽 벽)
      ray2 다른 사진에서 같은 문을 본 방향. 있으면 두 방향이 만나는 점을 벽에 붙임 (더 정확)
출력:
  src/campus/doors.json  { 건물 이름: [ {t, p:[x,z], n:[nx,nz], src, note} ] }   t: in=입구, out=출구
"""
import json, math, os
from shapely.geometry import Polygon, Point, LineString
from shapely.ops import unary_union

ROOT = os.path.join(os.path.dirname(__file__), '..', '..')
C = json.load(open(os.path.join(ROOT, 'src/campus/campus.json'), encoding='utf-8'))
CHECKED = json.load(open(os.path.join(os.path.dirname(__file__), 'doors_checked.json'), encoding='utf-8'))

groups = {}
for b in C['buildings']:
    k = b.get('name') or b.get('partOf')
    if k: groups.setdefault(k, []).append(b)

def outline(bs):
    U = unary_union([Polygon(b['poly']).buffer(0.4) for b in bs]).buffer(-0.4)
    return list(U.geoms) if U.geom_type == 'MultiPolygon' else [U]  # 떨어진 조각도 모두

def snap(Ps, x, z):
    P = min(Ps, key=lambda q: q.exterior.distance(Point(x, z)))
    ring = P.exterior
    d = ring.project(Point(x, z)); p = ring.interpolate(d)
    a, b = ring.interpolate(max(0, d - 0.8)), ring.interpolate(min(ring.length, d + 0.8))
    tx, tz = b.x - a.x, b.y - a.y; L = math.hypot(tx, tz) or 1
    nx, nz = tz / L, -tx / L
    if P.contains(Point(p.x + nx * 0.5, p.y + nz * 0.5)): nx, nz = -nx, -nz
    return [round(p.x, 1), round(p.y, 1)], [round(nx, 2), round(nz, 2)]

def dirv(brg):
    a = math.radians(brg); return math.sin(a), -math.cos(a)

def place(P, d):
    px, pz, brg = d['ray']; dx, dz = dirv(brg)
    if 'ray2' in d:  # 두 사진의 방향이 만나는 점
        qx, qz, b2 = d['ray2']; ex, ez = dirv(b2)
        den = dx * ez - dz * ex
        if abs(den) > 0.05:
            t = ((qx - px) * ez - (qz - pz) * ex) / den
            ix, iz = px + dx * t, pz + dz * t
            if t > 0 and min(Q.exterior.distance(Point(ix, iz)) for Q in P) < 6:  # 만나는 점이 벽 근처일 때만
                return snap(P, ix, iz)
    for db in (0, -1.5, 1.5, -3, 3):  # 방위각 읽기 오차 ±3°까지
        dx, dz = dirv(brg + db); pts = []
        for Q in P:
            hit = LineString([(px, pz), (px + dx * 120, pz + dz * 120)]).intersection(Q.exterior)
            pts += [hit] if hit.geom_type == 'Point' else list(getattr(hit, 'geoms', []))
        if pts:
            q = min(pts, key=lambda t: math.hypot(t.x - px, t.y - pz))
            return snap(P, q.x, q.y)
    # 윤곽 바로 옆(3m 안)을 스치면 가장 가까운 벽 점 (계단실처럼 윤곽에 안 그려진 돌출부)
    dx, dz = dirv(brg); L = LineString([(px, pz), (px + dx * 120, pz + dz * 120)])
    Q = min(P, key=lambda q: q.distance(L))
    if Q.distance(L) < 3:
        from shapely.ops import nearest_points
        a = nearest_points(Q.exterior, L)[0]
        return snap(P, a.x, a.y)
    return None

res, miss = {}, []
for k, L in CHECKED.items():
    if k.startswith('_'): continue
    if k not in groups: miss.append(k); continue
    P = outline(groups[k]); out = []
    for d in L:
        # wall: 간판으로 건물은 확인했지만 지도 윤곽에선 문이 붙은 벽이 다른 이름의 조각일 때
        r = place(outline(groups[d['wall']]) if d.get('wall') in groups else P, d)
        if not r: miss.append((k, d)); continue
        out.append({'t': d['t'], 'p': r[0], 'n': r[1], 'src': 'checked-' + d['src'] + ('+vr' if d.get('vr') else ''), **({'note': d['note']} if d.get('note') else {})})
    out.sort(key=lambda d: d['t'] != 'in')
    if out: res[k] = out
json.dump({'_about': '건물 입구·출구: 카카오 로드뷰·VR 투어로 직접 본 문만 (tools/doors/build_doors.py). 문이 없는 건물은 길찾기에서 건물 앞 길을 씀', 'doors': res},
          open(os.path.join(ROOT, 'src/campus/doors.json'), 'w', encoding='utf-8'), ensure_ascii=False, separators=(',', ':'))
print('문 있는 건물', len(res), '문', sum(len(v) for v in res.values()), '못 넣음', miss)
