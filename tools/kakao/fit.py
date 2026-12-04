import sys, numpy as np
sys.path.insert(0, '/tmp/k/s')
from pois import POIS, CP
LAT0, LON0 = 35.9015, 128.8490
MLAT, MLON = 110950.0, 111320.0 * np.cos(np.radians(LAT0))
def toxy(lat, lon): return ((lon - LON0) * MLON, (LAT0 - lat) * MLAT)  # x east, z south (m)
for k, cp in CP.items():
    A = []; B = []
    for n, (px, py) in cp.items():
        x, z = toxy(*POIS[n][:2]); A.append([x, z, 1]); B.append([px, py])
    A = np.array(A); B = np.array(B, float)
    M, *_ = np.linalg.lstsq(A, B, rcond=None)
    res = A @ M - B
    err = np.hypot(res[:, 0], res[:, 1])
    s = np.sqrt(abs(np.linalg.det(M[:2])))
    print(k, 'm/px=%.2f' % (1 / s), 'rms px=%.1f max=%.1f' % (np.sqrt((err**2).mean()), err.max()), [n for n, e in zip(cp, err) if e > 15])
    np.save(f'/tmp/k/{k}_M.npy', M)
