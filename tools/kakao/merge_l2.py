# 지금 쓰는 지도(v0.3, 캡처 3장, 1m/px)에 2단계 확대 캡처(build_kakao_l2.py 결과)를 덮어씀
#  - 건물: 확대 캡처 범위 안은 확대 캡처 윤곽으로 교체(위치·모양 보정), 범위 밖 건물은 그대로 둠
#  - 바닥: 확대 캡처에서 캠퍼스 안(바깥 회색이 아닌 곳)은 새 그림, 나머지는 기존 그림
# 사용: python3 merge_l2.py 기존campus.json 기존ground.jpg 새campus.json 새ground.jpg 출력폴더
import sys, json, numpy as np, cv2
oj, og, nj, ng, out = sys.argv[1:6]
O, N = json.load(open(oj)), json.load(open(nj))
ot, nt = cv2.imread(og), cv2.imread(ng)
OG, NG = O['ground'], N['ground']
# 새 범위에서 실제로 캡처가 있는 곳(바깥 회색 아님)
OUTC = np.array([233, 240, 238])  # BGR
valid = (np.abs(nt.astype(int) - OUTC).max(axis=2) > 6).astype(np.uint8)
valid = cv2.morphologyEx(valid, cv2.MORPH_CLOSE, np.ones((5, 5), np.uint8))
dx, dz = int(round(NG['x0'] - OG['x0'])), int(round(NG['z0'] - OG['z0']))
h, w = nt.shape[:2]
a = cv2.GaussianBlur(valid.astype(np.float32), (7, 7), 0)[:, :, None]
roi = ot[dz:dz + h, dx:dx + w].astype(np.float32)
ot[dz:dz + h, dx:dx + w] = (nt * a + roi * (1 - a)).astype(np.uint8)
cv2.imwrite(f'{out}/ground.jpg', ot, [cv2.IMWRITE_JPEG_QUALITY, 88])
# 건물
def covered(x, z):
    px, pz = int((x - NG['x0'])), int((z - NG['z0']))
    return 0 <= px < w and 0 <= pz < h and valid[pz, px]
names = set(sum([[b['name']] + b.get('aliases', []) for b in N['buildings'] if b['name']], []))
def overlaps(b):
    m = np.zeros((h, w), np.uint8)
    q = np.array([[x - NG['x0'], z - NG['z0']] for x, z in b['poly']], np.int32)
    cv2.fillPoly(m, [q], 1); return (m & newmask).any()
newmask = np.zeros((h, w), np.uint8)
for b in N['buildings']:
    cv2.fillPoly(newmask, [np.array([[x - NG['x0'], z - NG['z0']] for x, z in b['poly']], np.int32)], 1)
newmask = cv2.dilate(newmask, np.ones((15, 15), np.uint8))  # 기존 윤곽이 5~10m 밀려 있어 넉넉히
keep = [b for b in O['buildings'] if not covered(*b['c']) and not (b['name'] and b['name'] in names) and not overlaps(b)]
print('범위 밖이라 기존 윤곽 유지:', len(keep), [b['name'] for b in keep if b['name']])
blds = N['buildings'] + keep
for i, b in enumerate(blds): b['id'] = 'k%03d' % i
res = dict(N); res['buildings'] = blds; res['ground'] = OG
res['source'] = N['source'] + ' (확대 캡처 범위 밖은 v0.3 캡처 3장)'
json.dump(res, open(f'{out}/campus.json', 'w'), ensure_ascii=False, separators=(',', ':'))
print('건물', len(blds), '이름', sum(1 for b in blds if b['name']))
