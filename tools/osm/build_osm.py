# OpenStreetMap 자료(© OpenStreetMap 기여자, ODbL)로 3D 캠퍼스 자료를 만듦
#   입력: tools/osm/osm_campus.txt  (api.openstreetmap.org/api/0.6/map, 2026-12-04 받음, 원점 기준 m 좌표로 줄임)
#   출력: src/campus/campus.json, src/campus/parking.json, public/campus/ground.jpg
# 건물 이름: OSM 이름은 옛 이름이 많아, 이전 판에서 쓰던 지금 이름(학교 안내·사용자 확인)을 위치가 겹치는 건물에 붙임
import json, os, sys, base64, math
import numpy as np, cv2
from shapely.geometry import Polygon, Point, LineString
from PIL import Image, ImageDraw

# 사용: python3 tools/osm/build_osm.py tools/osm/osm_campus.txt
#   이름은 tools/osm/names.json (OSM 건물 번호 → 지금 이름·별칭)에서 가져옴.
#   names.json은 처음 한 번 이전 판 자료와 위치를 맞춰 만들었음 (인자로 이전 campus.json을 주면 다시 만듦)
SRC = sys.argv[1]
OLD = sys.argv[2] if len(sys.argv) > 2 else None
NAMES = 'tools/osm/names.json'
VR = json.load(open('src/campus/vr_fixes.json', encoding='utf-8'))
old = json.load(open(OLD, encoding='utf-8')) if OLD else {'buildings': []}
META = {'origin': {'lat': 35.9015, 'lon': 128.849}, 'ground': {'x0': -965, 'z0': -828, 'w': 1902.0, 'h': 1472.0},
        'grid': {'w': 610, 'h': 418, 'cell': 3.0, 'x0': -930, 'z0': -745}}
LIM = 1100
# 2026-12-05 확인: 카카오 위경도 → 화면 좌표로 스카이뷰와 겹쳐 보니 OSM 윤곽이 실제 위치와 맞음.
# (v0.4까지의 카카오 캡처 자료가 북쪽 약 19m 어긋나 있었음) → OSM은 옮기지 않음
SHIFT = (0.0, 0.0)

feats = []
for line in open(SRC, encoding='utf-8'):
    line = line.rstrip('\n')
    if not line: continue
    body = line.rsplit('#', 1)[0]
    fid, tags, geo = body.split('|', 2)
    t = {}
    for kv in tags.split(','):
        if '=' in kv:
            k, v = kv.split('=', 1); t[k] = v
        elif t:  # 이름 안의 쉼표
            last = list(t)[-1]; t[last] += ',' + kv
    pts = [tuple(map(float, p.split())) for p in geo.split(';')]
    pts = [p for p in pts if abs(p[0]) < LIM and -1000 < p[1] < 800]  # 받을 때 범위 밖으로 잘린 점 버림
    pts = [(x + SHIFT[0], z + SHIFT[1]) for x, z in pts]
    feats.append({'id': fid, 't': t, 'g': pts})

def poly(f):
    if len(f['g']) < 4: return None
    p = Polygon(f['g']).buffer(0)
    return p if p.area > 4 else None

# 이전 판 건물 이름 (VR 투어로 고친 이름 포함)
oldnamed = []
for b in old['buildings']:
    name = VR['names'].get(b['id'], b['name'])
    if not name: continue
    oldnamed.append({'name': name, 'aliases': b.get('aliases', []) + VR['aliases'].get(b['id'], []), 'p': Polygon(b['poly']).buffer(0), 'c': Point(b['c'])})

def clean(n):
    return n.replace('대구대학교 ', '').strip()

blds = []
for f in feats:
    if 'b' not in f['t']: continue
    p = poly(f)
    if p is None: continue
    if p.geom_type != 'Polygon': p = max(p.geoms, key=lambda q: q.area)
    if '구름다리' in f['t'].get('nm', ''): continue  # 구름다리는 bridges.json으로 따로 그림
    if 'br' in f['t']: continue  # 정문 구조물(옹벽): 출입구 표시와 겹침
    blds.append({'f': f, 'p': p})

# 이름 붙이기: 이전 건물 중심이 OSM 윤곽 안(또는 6m 안)에 있으면 그 이름. 큰 겹침 순
used = set()
for b in blds:
    hits = []
    for i, o in enumerate(oldnamed):
        inter = b['p'].intersection(o['p']).area
        if b['p'].buffer(6).contains(o['c']) or inter > 0.3 * min(o['p'].area, b['p'].area):
            hits.append((inter, i))
    hits.sort(reverse=True)
    names = []
    for _, i in hits:
        n = oldnamed[i]['name']
        if n not in names: names.append(n); used.add(n)
    osm_name = b['f']['t'].get('nm')
    aliases = []
    for _, i in hits: aliases += oldnamed[i]['aliases']
    b['matched'] = bool(names)
    # OSM 이름이 겹친 건물의 이름·별칭과 같으면 그 이름을 대표로 (예: 창업보육센터 2호관, 향토생활관)
    sq = lambda n: n.replace(' ', '')
    if osm_name and names:
        allnames = names + [a for _, i in hits for a in oldnamed[i]['aliases']]
        same = [n for n in allnames if sq(n) == sq(clean(osm_name))]
        if same and same[0] != names[0]:
            names = [same[0]] + [n for n in names if n != same[0]]; used.add(same[0])
    if names:
        b['name'], b['aliases'] = names[0], [n for n in dict.fromkeys(names[1:] + aliases) if n != names[0]]
    else:
        b['name'], b['aliases'] = (clean(osm_name) if osm_name else None), []
    if osm_name and names and clean(osm_name) not in [b['name']] + b['aliases']:
        b['osmName'] = clean(osm_name)

# OSM에 없는 건물: 카카오맵 스카이뷰·로드뷰로 있는지·크기·방향·층수를 확인해 눈으로 잰 단순한 사각형 (tools/osm/extra_buildings.json)
EXTRA = json.load(open('tools/osm/extra_buildings.json', encoding='utf-8'))['buildings']
# 2차: 아직 이름 못 받은 이전 이름 → 20m 안의 가장 가까운, 이전 이름이 없는 OSM 건물 (기숙사 등 위치가 조금 어긋난 곳)
for o in sorted(oldnamed, key=lambda o: o['p'].area, reverse=True):
    if o['name'] in used: continue
    cand = [b for b in blds if not b.get('matched')]
    if not cand: break
    b = min(cand, key=lambda b: b['p'].distance(o['c']))
    if b['p'].distance(o['c']) > 20: continue
    osm_name = b['f']['t'].get('nm')
    if osm_name and clean(osm_name) != o['name']: b['osmName'] = clean(osm_name)
    b['name'], b['aliases'], b['matched'] = o['name'], list(o['aliases']), True
    used.add(o['name'])
# 같은 이름이 여러 OSM 조각에 붙으면 가장 큰 것만 이름, 나머지는 그 건물의 일부(partOf)
byname = {}
for b in sorted(blds, key=lambda b: -b['p'].area):
    if b['name'] and b['name'] in byname:
        b['partOf'], b['name'], b['aliases'] = b['name'], None, []
    elif b['name']: byname[b['name']] = b

if OLD:
    json.dump({b['f']['id']: {k: b[k] for k in ('name', 'aliases', 'osmName', 'partOf') if b.get(k)} for b in blds if b.get('name') or b.get('partOf')},
              open(NAMES, 'w', encoding='utf-8'), ensure_ascii=False, indent=0)
else:
    NM = json.load(open(NAMES, encoding='utf-8'))
    for b in blds:
        n = NM.get(b['f']['id'], {})
        b['name'], b['aliases'] = n.get('name'), n.get('aliases', [])
        for k in ('osmName', 'partOf'):
            b.pop(k, None)
            if n.get(k): b[k] = n[k]
        if n.get('floors'): b['f']['t']['lv'] = str(n['floors'])  # 로드뷰로 센 층수(이름 없는 건물용)

REPL = {e['replaces'] for e in EXTRA if e.get('replaces')}  # 사용자 요청으로 윤곽을 바꾼 OSM 건물
blds = [b for b in blds if b['f']['id'] not in REPL]
for e in EXTRA:
    p = Polygon(e['poly']).buffer(0)
    blds.append({'f': {'id': 'X:' + (e.get('id') or e['name']), 't': {'lv': str(e['floors'])}}, 'p': p, 'name': e['name'] or None, 'aliases': e.get('aliases', []), 'extra': True, **({'partOf': e['partOf']} if e.get('partOf') else {})})

# 2026-12-05 사용자 결정: 모든 건물 윤곽을 카카오맵 지도 화면(2단계 확대)대로 따라 그림 (tools/osm/kakao_trace.json)
TRACE = json.load(open(os.path.join(os.path.dirname(__file__), 'kakao_trace.json'), encoding='utf-8'))
more = []
for b in blds:
    ps = TRACE.get(b['f']['id'])
    if not ps: continue
    ps = sorted((Polygon(q).buffer(0) for q in ps), key=lambda g: -g.area)
    ps = [g if g.geom_type == 'Polygon' else max(g.geoms, key=lambda h: h.area) for g in ps]
    b['p'], b['traced'] = ps[0], True
    for g in ps[1:]:
        more.append({'f': {'id': b['f']['id'] + '+%d' % len(more), 't': dict(b['f']['t'])}, 'p': g, 'name': None, 'aliases': [],
                     'partOf': b.get('name') or b.get('partOf'), 'traced': True, **({'extra': True} if b.get('extra') else {})})
blds += more

out = []
for i, b in enumerate(sorted(blds, key=lambda b: (b['p'].centroid.x, b['p'].centroid.y))):
    p = b['p'].simplify(0.4)
    ring = [[round(x, 1), round(z, 1)] for x, z in list(p.exterior.coords)[:-1]]
    (rx, rz), (rw, rd), ang = cv2.minAreaRect(np.array(ring, np.float32))
    lv = b['f']['t'].get('lv')
    fl = int(lv) if lv and lv.isdigit() else 5
    if 'br' in b['f']['t']: fl = 1  # 정문 구조물
    o = {'id': 'o%03d' % i, 'osm': b['f']['id'], 'name': b['name'], 'synthetic': False, 'aliases': b['aliases'], 'floors': fl,
         'poly': ring, 'c': [round(p.centroid.x, 1), round(p.centroid.y, 1)],
         'rect': {'c': [round(rx, 1), round(rz, 1)], 'w': round(rw, 1), 'd': round(rd, 1), 'a': round(float(ang), 1)}, 'area': round(p.area)}
    if b.get('osmName'): o['osmName'] = b['osmName']
    if b.get('partOf'): o['partOf'] = b['partOf']
    if b.get('extra'): o['src'] = 'kakao-check'
    if b.get('traced'): o['src'] = 'kakao-trace'
    out.append(o)

missing = sorted({o['name'] for o in oldnamed} - used)

# 지면 범위·길찾기 격자 (이전 판과 같은 범위)
GR = META['ground']; G0 = META['grid']
X0, Z0, W, H, CELL = G0['x0'], G0['z0'], G0['w'], G0['h'], G0['cell']
def rast(scale, x0, z0, w, h):
    return lambda pts: np.array([[(x - x0) * scale, (z - z0) * scale] for x, z in pts], np.int32)
toG = rast(1 / CELL, X0, Z0, W, H)
grid = np.zeros((H, W), np.uint8)
campusA = [f for f in feats if f['t'].get('a') == 'university' and 'b' not in f['t'] and len(f['g']) > 50]
for f in campusA: cv2.fillPoly(grid, [toG(f['g'])], 3)
bnd = json.load(open('src/campus/boundary.json'))
cv2.fillPoly(grid, [toG(bnd)], 3)
for f in feats:
    if f['t'].get('n') == 'water': cv2.fillPoly(grid, [toG(f['g'])], 0)
ROADW = {'tertiary': 10, 'unclassified': 7, 'residential': 7, 'service': 6, 'footway': 3, 'track': 3}
for f in feats:
    h = f['t'].get('h')
    if h in ROADW and len(f['g']) >= 2:
        cv2.polylines(grid, [toG(f['g'])], False, 1, max(1, round(ROADW[h] / CELL)))
for f in feats:
    if f['t'].get('a') == 'parking' and len(f['g']) >= 4: cv2.fillPoly(grid, [toG(f['g'])], 1)
for o in out: cv2.fillPoly(grid, [toG(o['poly'])], 2)
flat = grid.flatten(); pad = (-len(flat)) % 4
flat = np.concatenate([flat, np.zeros(pad, np.uint8)]).reshape(-1, 4)
packed = (flat[:, 0] | (flat[:, 1] << 2) | (flat[:, 2] << 4) | (flat[:, 3] << 6)).astype(np.uint8)

# 바닥 그림 (1m/px, 직접 그림)
S = 1.0
GW, GH = int(GR['w'] / S), int(GR['h'] / S)
img = Image.new('RGB', (GW, GH), (226, 230, 218))
d = ImageDraw.Draw(img)
toI = lambda pts: [((x - GR['x0']) / S, (z - GR['z0']) / S) for x, z in pts]
def fill(cond, col):
    for f in feats:
        if cond(f['t']) and len(f['g']) >= 3: d.polygon(toI(f['g']), fill=col)
fill(lambda t: t.get('a') == 'university' and 'b' not in t, (232, 236, 226))
fill(lambda t: t.get('u') in ('forest',) or t.get('n') == 'wood', (196, 214, 180))
fill(lambda t: t.get('u') in ('farmland',), (222, 228, 196))
fill(lambda t: t.get('l') in ('park', 'garden', 'golf_course'), (206, 224, 190))
fill(lambda t: t.get('l') in ('pitch', 'track', 'playground'), (186, 214, 170))
fill(lambda t: t.get('l') == 'track', (214, 170, 150))
fill(lambda t: t.get('sp') == 'soccer', (160, 200, 140))
fill(lambda t: t.get('n') == 'water', (170, 205, 230))
fill(lambda t: t.get('a') == 'parking', (214, 214, 214))
for f in feats:
    h = f['t'].get('h')
    if h in ROADW and len(f['g']) >= 2:
        w = ROADW[h] / S
        d.line(toI(f['g']), fill=(250, 250, 248) if h != 'footway' else (240, 236, 226), width=max(1, int(w)), joint='curve')
for o in out: d.polygon(toI(o['poly']), fill=(208, 208, 204))
img.save('public/campus/ground.jpg', quality=85)

# 주차장: OSM 주차장 면·점
lots = []
for f in feats:
    if f['t'].get('a') != 'parking': continue
    if len(f['g']) >= 3: c = Polygon(f['g']).centroid; p = [round(c.x, 1), round(c.y, 1)]
    else: p = [round(f['g'][0][0], 1), round(f['g'][0][1], 1)]
    lots.append({'name': f['t'].get('nm', '주차장'), 'p': p})
json.dump({'_note': 'OpenStreetMap(© OpenStreetMap 기여자, ODbL) 주차장 위치 (2026-12-04 받음)', 'lots': lots},
          open('src/campus/parking.json', 'w', encoding='utf-8'), ensure_ascii=False, indent=1)

# 운동장·광장 이름표
LM = []
for f in feats:
    t = f['t']
    if t.get('l') in ('pitch', 'track', 'park', 'garden', 'playground', 'golf_course') and len(f['g']) >= 3:
        c = Polygon(f['g']).centroid
        sp = t.get('sp')
        nm = t.get('nm') or {'soccer': '운동장', 'running': '운동장', 'tennis': '테니스장', 'basketball': '농구장'}.get(sp) or ('운동장' if t.get('l') == 'pitch' else None)
        if nm: LM.append({'name': nm, 'kind': 'f' if t.get('l') in ('pitch', 'track') else 'l', 'p': [round(c.x, 1), round(c.y, 1)]})
# 같은 이름 겹치면 번호
seen = {}
for l in LM: seen[l['name']] = seen.get(l['name'], 0) + 1
cnt = {}
for l in LM:
    if seen[l['name']] > 1: cnt[l['name']] = cnt.get(l['name'], 0) + 1; l['name'] += str(cnt[l['name']])

gates = [{'name': '정문', 'p': [-49.0, 435.0]}, {'name': '서문', 'p': [-471.0, 260.0]}, {'name': '남동쪽 입구', 'p': [240.0, 441.0]}]

campus = {'source': 'OpenStreetMap (© OpenStreetMap 기여자, ODbL 1.0) 2026-12-04 자료. 건물 윤곽·길·운동장·물·숲은 OSM, 바닥 그림은 이 자료로 직접 그림',
          'origin': META['origin'], 'ground': GR,
          'grid': {'w': W, 'h': H, 'cell': CELL, 'x0': X0, 'z0': Z0, 'bits': 2, 'data': base64.b64encode(packed.tobytes()).decode()},
          'buildings': out, 'landmarks': LM, 'gates': gates}
json.dump(campus, open('src/campus/campus.json', 'w', encoding='utf-8'), ensure_ascii=False, separators=(',', ':'))
print('buildings', len(out), 'named', sum(1 for o in out if o['name']), 'landmarks', len(LM), 'lots', len(lots))
if OLD: print('이전 판 이름 중 OSM에 없는 건물', len(missing), missing)
