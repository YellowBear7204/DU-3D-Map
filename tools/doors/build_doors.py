"""건물 입구·출구 자료 만들기 (v0.5.7)

사용: python3 tools/doors/build_doors.py
입력:
  src/campus/campus.json          건물 윤곽(OSM·카카오 따라 그림)과 1m 보행 격자(카카오맵 지도에서 뽑은 인도·차도·횡단보도)
  tools/doors/doors_checked.json  사람이 카카오 로드뷰·스카이뷰·VR 투어로 직접 본 입구·출구
출력:
  src/campus/doors.json           { 건물 이름: [ {t:'in'|'out', p:[x,z], n:[nx,nz], src, note} ] }
  doors_checked.json 항목: {t, src, p:[x,z]} 또는 {t, src, ray:[사진x, 사진z, 방위각]} (+note, noAuto)
    확인한 건물도 15m 넘게 떨어진 자동 추정 출입구는 '출구(추정)'로 함께 남김 (noAuto:true면 안 남김)
    t   in = 입구(주 출입구, 길찾기 도착점), out = 출구(그 밖의 출입구)
    p   건물 벽 위 위치 (로컬 m, x=동 z=남),  n = 바깥쪽 방향
    src checked-roadview / checked-sky / checked-vr = 직접 확인,  auto = 지도 보행로로 추정(확인 안 됨)

자동 추정 방법 (확인 안 된 건물):
  벽을 1m마다 훑어 바깥 1.5~4m에 인도·광장(1)·횡단보도(4)·차도 가장자리(2)가 닿는 구간을 찾고,
  구간마다 앞쪽(바깥 12m × 폭 10m)이 얼마나 넓게 포장돼 있는지로 점수를 매김.
  가장 높은 구간 가운데 = 입구, 15m 넘게 떨어진 다른 구간 중 점수 높은 것 최대 2곳 = 출구.
  작은 건물(150㎡ 미만)은 입구 1곳만.
"""
import json, math, base64, os
import numpy as np
from shapely.geometry import Polygon, Point
from shapely.ops import unary_union

ROOT = os.path.join(os.path.dirname(__file__), '..', '..')
C = json.load(open(os.path.join(ROOT, 'src/campus/campus.json'), encoding='utf-8'))
CHK_PATH = os.path.join(os.path.dirname(__file__), 'doors_checked.json')
CHECKED = json.load(open(CHK_PATH, encoding='utf-8')) if os.path.exists(CHK_PATH) else {}

# 보행 격자 풀기 (data.js GRID와 같은 방식)
g = C['grid']
raw = base64.b64decode(g['data'])
cells = np.zeros(g['w'] * g['h'], np.uint8)
o = i = 0
while i < len(raw):
    x = sh = 0
    while True:
        b = raw[i]; i += 1
        x += (b & 127) << sh; sh += 7
        if not b & 128: break
    v, n = x & 7, x >> 3
    if v: cells[o:o + n] = v
    o += n
cells = cells.reshape(g['h'], g['w'])
GX0, GZ0, CELL = g['x0'], g['z0'], g['cell']

def cell(x, z):
    c, r = int((x - GX0) / CELL), int((z - GZ0) / CELL)
    if 0 <= r < g['h'] and 0 <= c < g['w']: return cells[r, c]
    return 0

PAVED = {1, 2, 4}

groups = {}
for b in C['buildings']:
    k = b.get('name') or b.get('partOf')
    if k: groups.setdefault(k, []).append(b)

def outline(bs):
    U = unary_union([Polygon(b['poly']).buffer(0.4) for b in bs]).buffer(-0.4)
    if U.geom_type == 'MultiPolygon': U = max(U.geoms, key=lambda p: p.area)
    return U

def snap(P, x, z):
    """벽 위 가장 가까운 점과 바깥 방향"""
    ring = P.exterior
    d = ring.project(Point(x, z)); p = ring.interpolate(d)
    a, b = ring.interpolate(max(0, d - 0.8)), ring.interpolate(min(ring.length, d + 0.8))
    tx, tz = b.x - a.x, b.y - a.y; L = math.hypot(tx, tz) or 1
    nx, nz = tz / L, -tx / L
    if P.contains(Point(p.x + nx * 0.5, p.y + nz * 0.5)): nx, nz = -nx, -nz
    return [round(p.x, 1), round(p.y, 1)], [round(nx, 2), round(nz, 2)]

def auto(P, area):
    ring = P.exterior; L = ring.length; n = max(12, int(L))
    pts = []
    for k in range(n):
        p = ring.interpolate(k * L / n)
        (px, pz), (nx, nz) = snap(P, p.x, p.y)
        front = [cell(px + nx * s, pz + nz * s) for s in (1.5, 2.5, 3.5)]
        ok = sum(v in PAVED for v in front) >= 2 and 6 not in front[:1]
        score = 0
        if ok:
            tx, tz = -nz, nx
            for s in range(2, 14, 2):
                for w in range(-5, 6, 2):
                    if cell(px + nx * s + tx * w, pz + nz * s + tz * w) in PAVED: score += 1
        pts.append((ok, score, px, pz, nx, nz))
    # 이어진 구간 묶기
    runs, cur = [], []
    start = next((k for k in range(n) if not pts[k][0]), None)
    if start is None: runs = [list(range(n))]
    else:
        for k in range(n):
            j = (start + k) % n
            if pts[j][0]: cur.append(j)
            elif cur: runs.append(cur); cur = []
        if cur: runs.append(cur)
    cands = []
    for r in runs:
        if len(r) < 2: continue
        best = max(r, key=lambda j: pts[j][1])
        sc = sum(pts[j][1] for j in r) / len(r) + min(len(r), 20) * 0.5
        cands.append((sc, pts[best]))
    cands.sort(key=lambda c: -c[0])
    out = []
    for sc, (_, _, px, pz, nx, nz) in cands:
        if any(math.hypot(px - d['p'][0], pz - d['p'][1]) < 15 for d in out): continue
        out.append({'t': 'in' if not out else 'out', 'p': [round(px, 1), round(pz, 1)], 'n': [nx, nz], 'src': 'auto'})
        if len(out) >= (1 if area < 150 else 3): break
    if not out:  # 길이 안 닿는 건물: 가장 가까운 길 쪽 벽
        best = None
        for (_, _, px, pz, nx, nz) in pts:
            for s in range(1, 40):
                if cell(px + nx * s, pz + nz * s) in PAVED:
                    if not best or s < best[0]: best = (s, px, pz, nx, nz)
                    break
        if best: out.append({'t': 'in', 'p': [round(best[1], 1), round(best[2], 1)], 'n': [best[3], best[4]], 'src': 'auto'})
    return out

res, stat = {}, {'checked': 0, 'auto': 0}
for k, bs in groups.items():
    P = outline(bs)
    if k in CHECKED and not k.startswith('_'):
        L = []
        for d in CHECKED[k]:
            if 'ray' in d:  # 로드뷰: 사진 위치(px,pz)에서 방위각(북 0°, 시계 방향) 쪽으로 보이는 문 → 윤곽과 만나는 점
                px, pz, brg = d['ray']; a = math.radians(brg)
                from shapely.geometry import LineString
                hit = LineString([(px, pz), (px + math.sin(a) * 150, pz - math.cos(a) * 150)]).intersection(P.exterior)
                pts_ = [hit] if hit.geom_type == 'Point' else list(getattr(hit, 'geoms', []))
                if not pts_: print('!! 광선이 윤곽과 안 만남', k, d); continue
                q = min(pts_, key=lambda t: math.hypot(t.x - px, t.y - pz)); d = {**d, 'p': [q.x, q.y]}
            p, nn = snap(P, *d['p'])
            L.append({'t': d['t'], 'p': p, 'n': nn, 'src': 'checked-' + d['src'], **({'note': d['note']} if d.get('note') else {})})
        # 확인한 출입구 + 15m 넘게 떨어진 자동 추정 출입구(확인한 입구가 있으면 추정 입구는 출구로). 'noAuto'면 확인한 것만
        if not any(d.get('noAuto') for d in CHECKED[k]):
            hasIn = any(d['t'] == 'in' for d in L)
            for a in auto(P, P.area):
                if any(math.hypot(a['p'][0] - d['p'][0], a['p'][1] - d['p'][1]) < 15 for d in L): continue
                if hasIn and a['t'] == 'in': a['t'] = 'out'
                if len(L) >= 4: break  # 한 건물 출입구는 최대 4곳
                L.append(a)
        L.sort(key=lambda d: d['t'] != 'in')
        res[k] = L; stat['checked'] += 1
    else:
        res[k] = auto(P, P.area); stat['auto'] += 1
json.dump({'_about': '건물 입구·출구 (tools/doors/build_doors.py). src가 auto면 카카오맵 보행로 기준 추정, checked-*면 로드뷰·스카이뷰·VR로 확인', 'doors': res},
          open(os.path.join(ROOT, 'src/campus/doors.json'), 'w', encoding='utf-8'), ensure_ascii=False, separators=(',', ':'))
print('건물', len(res), stat, '출입구', sum(len(v) for v in res.values()))
