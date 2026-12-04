"""캠퍼스 지형 높이 격자 만들기.

자료: AWS Terrain Tiles(terrarium, 공개 자료, 한국은 SRTM 30m 기반) z15 타일.
  https://elevation-tiles-prod.s3.amazonaws.com/terrarium/15/{x}/{y}.png
사용: python3 build_terrain.py 타일폴더 campus.json out.json

- 물 위 등 값이 없는 곳(40m 미만)은 주변 값으로 메움.
- 나무·건물 높이가 섞인 위성 고도라 σ=15m 가우시안으로 부드럽게 함.
- 가장자리 60m는 바깥 바닥 높이로 서서히 낮춤.
- 10m 격자, 0.1m 단위 정수(uint16)를 base64로 저장. 높이 0 = 캠퍼스 최저점 근처.
"""
import base64, json, math, sys
import cv2, numpy as np

tiles, campus, out = sys.argv[1:4]
Z = 15; N = 2 ** Z
C = json.load(open(campus)); g = C['ground']; o = C['origin']
MLAT = 110950; MLON = 111320 * math.cos(math.radians(o['lat']))
def tile(lat, lon):
    return (lon + 180) / 360 * N, (1 - math.asinh(math.tan(math.radians(lat))) / math.pi) / 2 * N
tx0, ty0 = tile(o['lat'] - (g['z0']) / MLAT, o['lon'] + g['x0'] / MLON)
tx1, ty1 = tile(o['lat'] - (g['z0'] + g['h']) / MLAT, o['lon'] + (g['x0'] + g['w']) / MLON)
X0, Y0 = int(tx0), int(ty0)
M = np.zeros(((int(ty1) - Y0 + 1) * 256, (int(tx1) - X0 + 1) * 256), np.float32)
for X in range(X0, int(tx1) + 1):
    for Y in range(Y0, int(ty1) + 1):
        im = cv2.imread(f'{tiles}/{Z}_{X}_{Y}.png')[:, :, ::-1].astype(np.float32)
        M[(Y - Y0) * 256:(Y - Y0 + 1) * 256, (X - X0) * 256:(X - X0 + 1) * 256] = im[:, :, 0] * 256 + im[:, :, 1] + im[:, :, 2] / 256 - 32768
R = 10.0
W = int(math.ceil(g['w'] / R)) + 1; H = int(math.ceil(g['h'] / R)) + 1
xs = g['x0'] + np.arange(W) * R; zs = g['z0'] + np.arange(H) * R
U = (((o['lon'] + xs / MLON) + 180) / 360 * N - X0) * 256
lat = o['lat'] - zs / MLAT
V = ((1 - np.arcsinh(np.tan(np.radians(lat))) / math.pi) / 2 * N - Y0) * 256
UU, VV = np.meshgrid(U.astype(np.float32), V.astype(np.float32))
E = cv2.remap(M, UU, VV, cv2.INTER_LINEAR)
bad = (E < 40).astype(np.uint8)
lo, hi = float(E[bad == 0].min()), float(E[bad == 0].max())
e8 = ((E - lo) / (hi - lo) * 255).clip(0, 255).astype(np.uint8)
E = np.where(bad == 1, cv2.inpaint(e8, bad, 8, cv2.INPAINT_TELEA).astype(np.float32) / 255 * (hi - lo) + lo, E)
E = cv2.GaussianBlur(E, (0, 0), 1.5)
base = float(np.percentile(E, 3))
E = np.maximum(E - base, 0)
# 가장자리 60m 서서히 0으로
yy, xx = np.mgrid[0:H, 0:W]
edge = np.minimum.reduce([xx, yy, W - 1 - xx, H - 1 - yy]) * R
E *= np.clip(edge / 60, 0, 1) ** 1.5
q = np.round(E * 10).astype(np.uint16)
json.dump({
    'source': 'AWS Terrain Tiles(terrarium z15, SRTM 30m 기반) 공개 고도 자료, σ15m로 부드럽게. 카카오 로드뷰로 경사 방향 확인. 높이 0 = 해발 %.1fm 근처' % base,
    'x0': g['x0'], 'z0': g['z0'], 'cell': R, 'w': W, 'h': H, 'scale': 0.1, 'base': round(base, 1),
    'data': base64.b64encode(q.tobytes()).decode(),
}, open(out, 'w'), ensure_ascii=False)
print('격자', W, H, '바닥 해발', round(base, 1), '최고', round(float(E.max()), 1))
