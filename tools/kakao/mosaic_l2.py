# 카카오맵 2단계 확대(0.5m/px) 화면 캡처 여러 장 -> 하나의 모자이크(로컬 좌표, R m/px)
# 파일 이름: L2_<urlX>_<urlY>.jpg  (카카오 WCONGNAMUL 좌표 = 화면 중심 URL 값)
import sys, glob, json, numpy as np, cv2
tiles_dir, out = sys.argv[1], sys.argv[2]
# 카카오 WCONG <-> 위경도 (알려진 3점으로 맞춘 1차식)
K = [((35.90321179, 128.85121446), (917813, 672222)), ((35.89925949, 128.84384165), (916170, 671094)), ((35.90203907, 128.84884247), (917284, 671887))]
A = np.array([[la, lo, 1] for (la, lo), _ in K]); WX = np.linalg.solve(A, [w[0] for _, w in K]); WY = np.linalg.solve(A, [w[1] for _, w in K])
LAT0, LON0 = 35.9015, 128.8490; MLAT = 110950.0; MLON = 111320.0 * np.cos(np.radians(LAT0))
# 화면에서 URL 좌표가 놓이는 픽셀, 2단계의 WCONG/px (장소 이름표 위치와 화면 겹침으로 맞춤)
UC, VC, S = 563.0, 301.0, 1.25
R = 0.5
X0, X1, Z0, Z1 = -930.0, 900.0, -745.0, 510.0
W, H = int((X1 - X0) / R), int((Z1 - Z0) / R)
gx, gz = np.meshgrid(X0 + (np.arange(W) + 0.5) * R, Z0 + (np.arange(H) + 0.5) * R)
lat = LAT0 - gz / MLAT; lon = LON0 + gx / MLON
wx = WX[0] * lat + WX[1] * lon + WX[2]; wy = WY[0] * lat + WY[1] * lon + WY[2]
outimg = np.zeros((H, W, 3), np.uint8); best = np.full((H, W), -1.0, np.float32)
for f in sorted(glob.glob(f'{tiles_dir}/L2_*.jpg')):
    _, cx, cy = f.rsplit('/', 1)[1][:-4].split('_'); cx, cy = int(cx), int(cy)
    im = cv2.imread(f)
    h, w = im.shape[:2]
    u = (UC + (wx - cx) / S).astype(np.float32); v = (VC - (wy - cy) / S).astype(np.float32)
    vmax = 527.0  # 아래쪽 축척 막대 제외
    d = np.minimum.reduce([u, w - 1 - u, v, vmax - v])
    # 숨긴 검색창 자리에 남는 얇은 테두리선 제외
    hdr = (u > 4) & (u < 410) & (v > 4) & (v < 78) & ((np.abs(u - 10.5) < 4) | (np.abs(u - 403) < 4) | (np.abs(v - 11) < 4) | (np.abs(v - 72) < 5))
    d[hdr] = -1
    take = d > best
    warped = cv2.remap(im, u, v, cv2.INTER_NEAREST)
    outimg[take] = warped[take]; best[take] = d[take]
outimg[best < 0] = (249, 249, 249)
cv2.imwrite(out, outimg)
np.save(out.replace('.png', '_meta.npy'), np.array([X0, Z0, R, W, H]))
print('mosaic', W, H, 'uncovered %.1f%%' % (100 * (best < 0).mean()))
