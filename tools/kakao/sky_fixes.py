"""카카오맵 스카이뷰(2단계 확대) 확인으로 찾은 건물 보완을 campus.json에 적용.

사용: python3 sky_fixes.py campus.json sky_fixes.json out.json

sky_fixes.json 항목 (좌표는 로컬 m, x=동 z=남):
  {"poly": [[x,z],...], "name": 선택}          지도에서 빠졌거나 잘린 건물 윤곽
  {"assign": "이름", "at": [x,z]}             지도 1단계 확대 이름표 자리의 건물에 이름
  {"copy": "건물이름", "dx": m, "dz": m, "name": "새 이름"}  같은 모양 건물을 옮겨 복사
  {"set": [x,z], "name": .., "aliases": [..], "partOf": .., "floors": n}  사용자가 직접 정한 이름 등 (그 점 3m 안 건물, 맨 마지막에 적용)

- 이름을 준 항목은 같은 이름의 임시 상자·겹친 조각을 대신함.
- 새 윤곽 안에 60% 이상 들어간 기존 윤곽은 합쳐서 하나로 만들고 이름·별칭·partOf를 물려받음.
- 조금만 겹치는 이웃 건물은 그대로 두고 새 윤곽에서 그 부분을 뺌.
- 길찾기 격자에서 새 윤곽 안쪽은 2(건물 내부)로 표시.
"""
import base64, json, sys

import cv2
import numpy as np
from shapely.geometry import Polygon, MultiPolygon
from shapely.ops import unary_union

src, fixes_path, out = sys.argv[1:4]
D = json.load(open(src))
F = json.load(open(fixes_path))
B = D['buildings']


def P(b):
    p = Polygon(b['poly'])
    return p if p.is_valid else p.buffer(0)


def largest(g):
    if isinstance(g, MultiPolygon):
        g = max(g.geoms, key=lambda q: q.area)
    return g


def make(poly, base, idx):
    pts = np.array(poly.exterior.coords[:-1], np.float32)
    (cx, cz), (w, d), a = cv2.minAreaRect(pts)
    c = poly.centroid
    b = {'id': f's{idx:03d}', 'name': None, 'synthetic': False, 'aliases': [], 'floors': 1}
    for k in ('name', 'aliases', 'partOf', 'floors'):
        if base.get(k):
            b[k] = base[k]
    b['synthetic'] = False
    b['poly'] = [[round(x, 1), round(z, 1)] for x, z in pts.tolist()]
    b['c'] = [round(c.x, 1), round(c.y, 1)]
    b['rect'] = {'c': [round(cx, 1), round(cz, 1)], 'w': round(max(w, d), 1), 'd': round(min(w, d), 1),
                 'a': round(a if w >= d else a - 90, 1)}
    b['area'] = int(round(poly.area))
    b['sky'] = True
    return b


added = []
for i, f in enumerate(F):
    if 'assign' in f or 'set' in f:
        continue
    if 'copy' in f:
        s = next(b for b in B if b['name'] == f['copy'])
        g = Polygon([[x + f['dx'], z + f['dz']] for x, z in s['poly']])
    else:
        g = Polygon(f['poly'])
    g = g if g.is_valid else g.buffer(0)
    inside, keep = [], []
    for b in B:
        p = P(b)
        same = f.get('name') and b['name'] == f['name'] and (b.get('synthetic') or p.intersects(g.buffer(3)))
        if same or (p.area > 0 and p.intersection(g).area / p.area >= 0.6):
            inside.append((b, p))
        else:
            keep.append(b)
    base = {}
    named = [b for b, _ in inside if b['name']]
    if named:
        base = max(named, key=lambda b: b['area'])
    elif inside:
        base = max((b for b, _ in inside), key=lambda b: b['area'])
    if f.get('name'):
        base = dict(base, name=f['name'], synthetic=False)
    shape = largest(unary_union([g] + [p for b, p in inside if not b.get('synthetic')]).buffer(0.6).buffer(-0.6))
    for b in keep:
        p = P(b)
        if p.intersects(shape):
            shape = largest(shape.difference(p.buffer(0.3)))
    shape = shape.simplify(0.4)
    if shape.area < 15:
        continue
    nb = make(shape, base, i)
    if f.get('name'):
        nb['aliases'] = [a for a in nb.get('aliases', []) if a != f['name']]
        for b in keep:
            if f['name'] in b.get('aliases', []):
                b['aliases'] = [a for a in b['aliases'] if a != f['name']]
    B[:] = keep + [nb]
    added.append(nb)
    print(f"{i:2d} {nb['name'] or '-':16s} 면적 {nb['area']:5d}㎡  합침 {len(inside)}")

# 지도 1단계(최대) 확대 이름표로 이름 붙이기
from shapely.geometry import Point
for f in F:
    if 'assign' not in f:
        continue
    n, pt = f['assign'], Point(f['at'])
    tgt = min(B, key=lambda b: P(b).distance(pt))
    if P(tgt).distance(pt) > 3:
        print('이름표 아래 건물 없음:', n)
        continue
    for b in B:
        if b is tgt:
            continue
        if b['name'] == n:
            al = [a for a in b.get('aliases', []) if a != n]
            b['name'] = al[0] if al else None
            b['aliases'] = al[1:]
            if not b['name']:
                b['partOf'] = n
        elif n in b.get('aliases', []):
            b['aliases'] = [a for a in b['aliases'] if a != n]
    if tgt['name'] and tgt['name'] != n:
        tgt['aliases'] = [tgt['name']] + tgt.get('aliases', [])
    tgt['name'] = n
    tgt.pop('partOf', None)
    print('이름', n, '→', tgt['id'])

# 사용자가 직접 정한 이름·별칭 (다른 규칙 없이 그대로 씀)
for f in F:
    if 'set' not in f:
        continue
    pt = Point(f['set'])
    tgt = min(B, key=lambda b: P(b).distance(pt))
    if P(tgt).distance(pt) > 3:
        print('지정 위치에 건물 없음:', f)
        continue
    for k in ('name', 'aliases', 'partOf', 'floors'):
        if k in f:
            if f[k] is None:
                tgt.pop(k, None) if k == 'partOf' else tgt.__setitem__(k, None)
            else:
                tgt[k] = f[k]
    print('지정', tgt['id'], tgt.get('name'), tgt.get('aliases'))

# 길찾기 격자: 새 윤곽 안을 2(건물)로
g = D['grid']
W, H, cell = g['w'], g['h'], g['cell']
raw = np.frombuffer(base64.b64decode(g['data']), np.uint8)
cells = np.zeros(W * H, np.uint8)
for k in range(4):
    cells[k::4] = ((raw >> (2 * k)) & 3)[: len(cells[k::4])]
cells = cells.reshape(H, W)
mask = np.zeros((H, W), np.uint8)
for b in added:
    pts = np.array([[(x - g['x0']) / cell, (z - g['z0']) / cell] for x, z in b['poly']], np.float32)
    cv2.fillPoly(mask, [np.round(pts).astype(np.int32)], 1)
cells[mask == 1] = 2
flat = cells.reshape(-1)
pad = (-len(flat)) % 4
flat = np.concatenate([flat, np.zeros(pad, np.uint8)]).reshape(-1, 4)
packed = (flat[:, 0] | (flat[:, 1] << 2) | (flat[:, 2] << 4) | (flat[:, 3] << 6)).astype(np.uint8)
g['data'] = base64.b64encode(packed.tobytes()).decode()
D['source'] += ' + 카카오맵 스카이뷰 2단계 확대 30장으로 빠진 건물 보완'
json.dump(D, open(out, 'w'), ensure_ascii=False, separators=(',', ':'))
print('건물', len(B), '이름', sum(1 for b in B if b['name']), '보완', len(added))
