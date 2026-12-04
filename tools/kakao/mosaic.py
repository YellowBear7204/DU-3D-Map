import sys, numpy as np, cv2
sys.path.insert(0, '/tmp/k/s')
M = {k: np.load(f'/tmp/k/{k}_M.npy') for k in ['k1', 'k2', 'k3']}
imgs = {k: cv2.imread(f'/tmp/k/{k}.png')[:, :, ::-1] for k in M}
# 출력 범위: k1 전체가 덮는 영역 (m)
H1, W1 = imgs['k1'].shape[:2]
A = M['k1'][:2].T  # px = A @ [x,z] + t
t = M['k1'][2]
Ainv = np.linalg.inv(A)
corners = [Ainv @ (np.array(c) - t) for c in [(0, 0), (W1, 0), (0, H1), (W1, H1)]]
xs = [c[0] for c in corners]; zs = [c[1] for c in corners]
x0, x1, z0, z1 = int(min(xs)), int(max(xs)), int(min(zs)), int(max(zs))
R = 1.0
W, H = int((x1 - x0) / R), int((z1 - z0) / R)
print('extent m', x0, x1, z0, z1, 'size', W, H)
gx, gz = np.meshgrid(x0 + (np.arange(W) + 0.5) * R, z0 + (np.arange(H) + 0.5) * R)
out = np.zeros((H, W, 3), np.uint8); filled = np.zeros((H, W), bool)
src = np.zeros((H, W), np.uint8)
for k in ['k3', 'k2', 'k1']:  # 고해상도 우선
    Mk = M[k]
    px = gx * Mk[0, 0] + gz * Mk[1, 0] + Mk[2, 0]
    py = gx * Mk[0, 1] + gz * Mk[1, 1] + Mk[2, 1]
    h, w = imgs[k].shape[:2]
    m = 8 if k != 'k1' else 0
    inside = (px >= m) & (py >= m + (60 if k == 'k3' else 0)) & (px < w - 1 - m) & (py < h - 1 - m) & ~filled
    warped = cv2.remap(np.ascontiguousarray(imgs[k]), px.astype(np.float32), py.astype(np.float32), cv2.INTER_NEAREST)
    out[inside] = warped[inside]; filled |= inside; src[inside] = {'k1': 1, 'k2': 2, 'k3': 3}[k]
cv2.imwrite('/tmp/k/mosaic.png', out[:, :, ::-1])
np.save('/tmp/k/mosaic_meta.npy', np.array([x0, z0, R, W, H]))
np.save('/tmp/k/mosaic_src.npy', src)
