"""건물 모양(부분별 층수·지붕) 자료 만들기 (v0.5.9)

사용: python3 tools/massing/build_massing.py
입력:
  src/campus/campus.json               건물 윤곽(위에서 본 모양)
  tools/massing/massing_checked.json   카카오 로드뷰(360° 사진)로 실제 모습을 보고 적은 부분별 모양
    { 건물 이름: { src:[로드뷰 사진 id...], note, parts:[ 부분, ... ], rest:{floors, roof...} } }
    부분: { clip:[[x,z],...] 또는 rect:[x0,z0,x1,z1]  (로컬 m, 윤곽과 겹치는 곳만 씀, 앞 부분과 겹치면 앞 부분 우선)
           floors 층수, fh 층 높이(m, 기본 3.8. 체육관처럼 천장 높은 곳), from 시작 층(0=1층, 필로티 위 등),
           roof flat|gable|hip|barrel|shed, roofH 지붕 높이(m), ridge long|short (용마루 방향, 기본 long), note }
    rest: 부분에 안 든 나머지 윤곽의 모양 (없으면 지금 층수의 평지붕)
출력:
  src/campus/massing.json  { 건물 id: { parts:[ {poly:[[[x,z]...]...], from, floors, fh, roof, roofH, rr:[cx,cz,w,d,ang] } ], src, note } }
  rr = 그 부분을 감싸는 가장 작은 직사각형(지붕 그리기용): 중심, 길이 w(용마루 방향), 폭 d, 각도(라디안, x축 기준)
"""
import json, math, os
from shapely.geometry import Polygon, box, MultiPolygon
from shapely.ops import unary_union

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..')
C = json.load(open(os.path.join(ROOT, 'src/campus/campus.json'), encoding='utf-8'))
M = json.load(open(os.path.join(ROOT, 'tools/massing/massing_checked.json'), encoding='utf-8'))

def polys(g):
    if g.is_empty: return []
    gs = list(g.geoms) if hasattr(g, 'geoms') else [g]
    return [p for p in gs if p.geom_type == 'Polygon' and p.area > 2]

def rr(g, ridge):
    r = g.minimum_rotated_rectangle; cs = list(r.exterior.coords)[:4]
    e1 = math.dist(cs[0], cs[1]); e2 = math.dist(cs[1], cs[2])
    a1 = math.atan2(cs[1][1] - cs[0][1], cs[1][0] - cs[0][0]); a2 = math.atan2(cs[2][1] - cs[1][1], cs[2][0] - cs[1][0])
    (w, d, a) = (e1, e2, a1) if e1 >= e2 else (e2, e1, a2)
    if ridge == 'short': w, d, a = d, w, a + math.pi / 2
    c = r.centroid
    return [round(c.x, 2), round(c.y, 2), round(w, 2), round(d, 2), round(a, 4)]

out, miss = {}, []
for name, spec in M.items():
    if name.startswith('_'): continue
    bs = [b for b in C['buildings'] if (b.get('name') or b.get('partOf')) == name]
    if not bs: miss.append(name); continue
    for b in bs:
        left = Polygon(b['poly']).buffer(0)
        parts = []
        for p in spec.get('parts', []):
            area = Polygon(p['clip']) if 'clip' in p else box(*p['rect'])
            g = left.intersection(area.buffer(0))
            ps = polys(g)
            if not ps: continue
            left = left.difference(area)
            parts.append((p, unary_union(ps)))
        if 'rest' in spec:
            ps = polys(left)
            if ps: parts.append((spec['rest'], unary_union(ps)))
        elif not left.is_empty and polys(left):
            parts.append(({'floors': None}, unary_union(polys(left))))  # None = 건물 기본 층수
        res = []
        for p, g in parts:
            res.append({
                'poly': [[[round(x, 2), round(z, 2)] for x, z in list(q.exterior.coords)[:-1]] for q in polys(g)],
                'from': p.get('from', 0), 'floors': p.get('floors'), 'fh': p.get('fh', 3.8),
                'roof': p.get('roof', 'flat'), 'roofH': p.get('roofH', 0), 'rr': rr(g, p.get('ridge', 'long')),
            })
        out[b['id']] = {'parts': res, 'src': spec.get('src', []), 'note': spec.get('note', '')}
json.dump({'_about': '건물 부분별 모양(층수·지붕). 카카오 로드뷰로 실제 모습을 보고 tools/massing/massing_checked.json에 적은 것만 (build_massing.py)', 'b': out},
          open(os.path.join(ROOT, 'src/campus/massing.json'), 'w', encoding='utf-8'), ensure_ascii=False, separators=(',', ':'))
print('건물', len([k for k in M if not k.startswith('_')]), '조각', len(out), '이름 못 찾음', miss)
