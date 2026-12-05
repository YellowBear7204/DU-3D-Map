// 층별 안내도(plans.json) 방 배치를 실제 건물 윤곽 안에 맞추는 계산 (three.js 없이 숫자만)
// loc: 건물 윤곽을 [긴 방향 l, 짧은 방향 s] 좌표로 옮긴 점들, plan: {top, bottom}, meta: {x0, x1, flip}
// 돌려주는 방: { name, num, kind, side, l0, l1, s0, s1, corr: [s0, s1] | null }
export function fitPlan(loc, plan, meta) {
  const X0 = meta ? meta.x0 : 175, X1 = meta ? meta.x1 : 1355;
  const dir = meta && meta.flip ? -1 : 1; // 사용자 확인(2026-12-04): 안내도 좌우는 건물 긴 방향과 반대 → flip
  const ls = loc.map((p) => p[0]);
  let lMin = Math.min(...ls), lMax = Math.max(...ls);
  const sx = (x) => { const u = (x - X0) / (X1 - X0); return dir > 0 ? lMin + u * (lMax - lMin) : lMax - u * (lMax - lMin); };
  // 긴 방향 위치 l에서 건물 단면 [s0, s1] (가장 넓은 구간)
  const cut = (l) => {
    const xs = [];
    for (let i = 0; i < loc.length; i++) {
      const [a0, b0] = loc[i], [a1, b1] = loc[(i + 1) % loc.length];
      if ((a0 <= l && a1 > l) || (a1 <= l && a0 > l)) xs.push(b0 + ((l - a0) / (a1 - a0)) * (b1 - b0));
    }
    xs.sort((p, q) => p - q);
    let best = null;
    for (let i = 0; i + 1 < xs.length; i += 2) if (!best || xs[i + 1] - xs[i] > best[1] - best[0]) best = [xs[i], xs[i + 1]];
    return best;
  };
  // 끝의 짧고 좁은 돌출부(폭이 건물 보통 폭의 절반 미만)는 방 배치 범위에서 뺌
  {
    const L = [], W = [];
    for (let l = lMin + 0.1; l < lMax; l += 0.25) { const c = cut(l); L.push(l); W.push(c ? c[1] - c[0] : 0); }
    const med = [...W].sort((p, q) => p - q)[W.length >> 1];
    const ok = W.map((w) => w >= med * 0.5);
    const i0 = ok.indexOf(true), i1 = ok.lastIndexOf(true);
    // 3m보다 짧은 끝 돌출부만 뺌 (공학5관 동쪽 좁은 날개 같은 긴 부분은 건물의 일부로 둠)
    lMin = i0 * 0.25 < 3 ? L[i0] + 0.5 : lMin + 0.6;
    lMax = (W.length - 1 - i1) * 0.25 < 3 ? L[i1] - 0.5 : lMax - 0.6;
  }
  const samples = (l0, l1) => { const n = Math.max(3, Math.ceil((l1 - l0) / 0.4)); return Array.from({ length: n + 1 }, (_, k) => l0 + ((l1 - l0) * k) / n); };
  // 구간 [l0, l1] 전체에 들어가는 단면 (0.4m마다 재서 겹치는 부분)
  const span = (l0, l1) => {
    let s0 = -Infinity, s1 = Infinity;
    for (const l of samples(l0 + 0.05, l1 - 0.05)) { const c = cut(l); if (!c) return null; s0 = Math.max(s0, c[0]); s1 = Math.min(s1, c[1]); }
    return s1 > s0 + 2.5 ? [s0 + 0.4, s1 - 0.4] : null;
  };
  // 건물 폭이 바뀌는 곳에 걸친 방: 단면이 거의 같은 가장 긴 구간에만 둠
  const widest = (l0, l1) => {
    const L = samples(l0, l1), C = L.map(cut);
    const same = (p, q) => p && q && Math.abs(p[0] - q[0]) < 1 && Math.abs(p[1] - q[1]) < 1;
    let best = [0, 0], st = 0;
    for (let k = 1; k <= C.length; k++) {
      if (k < C.length && same(C[k], C[st])) continue;
      if (C[st] && k - 1 - st > best[1] - best[0]) best = [st, k - 1];
      st = k;
    }
    const a0 = L[best[0]], a1 = L[best[1]];
    return [a0, a1, a1 - a0 > 1 ? span(a0, a1) : null];
  };
  const rooms = [], pre = [];
  for (const [rows, side] of [[plan.top, -1], [plan.bottom, 1]]) {
    for (const [name, num, a, z, kind = ''] of rows) {
      let l0 = Math.min(sx(a), sx(z)) + 0.25, l1 = Math.max(sx(a), sx(z)) - 0.25;
      let sec = span(l0, l1);
      if (!sec) [l0, l1, sec] = widest(l0, l1);
      if (!sec) { const c = cut((l0 + l1) / 2) || [-4, 4]; sec = [c[0] + 0.4, c[1] - 0.4]; }
      pre.push({ name, num, kind, side, l0, l1, sec });
    }
  }
  // 복도는 층 전체에 한 줄: 방들이 놓인 구간 단면 가운데의 (길이 가중) 중앙값
  const mids = pre.filter((r) => r.kind !== 'span').map((r) => [(r.sec[0] + r.sec[1]) / 2, r.l1 - r.l0]).sort((p, q) => p[0] - q[0]);
  const tot = mids.reduce((t, m) => t + m[1], 0);
  let acc = 0, cMid = mids.length ? mids[0][0] : 0;
  for (const [m, w] of mids) { acc += w; if (acc >= tot / 2) { cMid = m; break; } }
  for (const { name, num, kind, side, l0, l1, sec } of pre) {
    {
      const W = sec[1] - sec[0];
      const corrW = Math.min(3, W * 0.25);
      if (kind === 'span') { rooms.push({ name, num, kind, side: 0, l0, l1, s0: sec[0], s1: sec[1], corr: null }); continue; }
      // 층 공통 복도에서 벽까지 방 깊이가 2.5m 이상이면 공통 복도, 아니면 그 구간 단면 가운데
      const ok = cMid - corrW / 2 - sec[0] >= 2.5 && sec[1] - cMid - corrW / 2 >= 2.5;
      const mid = ok ? cMid : (sec[0] + sec[1]) / 2;
      const inner = mid + side * (corrW / 2), wall = side < 0 ? sec[0] : sec[1];
      let s0 = Math.min(inner, wall), s1 = Math.max(inner, wall);
      // 같은 쪽 줄을 바깥·안쪽 반씩 (공학5관 1층 강당·5106)
      if (kind === 'outer' || kind === 'inner') {
        const h = (s0 + s1) / 2, outerIsLow = side < 0;
        if ((kind === 'outer') === outerIsLow) s1 = h - 0.15; else s0 = h + 0.15;
      }
      rooms.push({ name, num, kind, side, l0, l1, s0, s1, corr: [mid - corrW / 2, mid + corrW / 2] });
    }
  }
  // 위·아래 줄 방이 복도 위치 차이로 겹치면 겹친 만큼 반씩 줄임
  for (const p of rooms) for (const q of rooms) {
    if (p === q || p.side >= 0 || q.side <= 0 || p.l1 <= q.l0 || q.l1 <= p.l0) continue;
    if (p.s1 > q.s0 - 0.3) { const m = (p.s1 + q.s0) / 2; p.s1 = Math.min(p.s1, m - 0.15); q.s0 = Math.max(q.s0, m + 0.15); }
  }
  // 한 줄을 다 차지하는 방(span)과 겹치는 다른 방은 l 방향으로 밀어냄은 하지 않음 (안내도 그대로)
  return rooms;
}
