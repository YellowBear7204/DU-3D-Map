import { GRID, BUILDINGS, GATES, LANDMARKS, PARKING, ME, rawHeight } from './data.js';

// 보행 격자 (data.js 참고)
//  v0.5.6 1m 격자: 0=못 감 1=인도·보행로·광장 2=차도 가장자리 3=차도 안쪽 4=횡단보도 5=잔디·공터 6=건물
//  - 건물은 통과하지 않음 (우천 모드만 실내 연결통로처럼 건물 안을 지날 수 있음)
//  - 차도는 가장자리로 걷고, 건널 때는 횡단보도를 쓰도록 차도 안쪽은 비싸게
//  이전 3m 격자(walk=false): 0=불가 1=길 2=건물 내부 3=잔디
const G = GRID;
const cells = G.cells;
const CELL = G.cell;
const toCell = (x, z) => [Math.floor((x - G.x0) / CELL), Math.floor((z - G.z0) / CELL)];
const toM = (cx, cy) => [G.x0 + (cx + 0.5) * CELL, G.z0 + (cy + 0.5) * CELL];

function costTable({ barrierFree, rain, fast }) {
  if (!G.walk) return [Infinity, rain ? 2.2 : 1, rain ? 0.8 : 3, barrierFree ? 25 : 5];
  return [
    Infinity,
    rain ? 1.6 : 1, // 인도·보행로
    rain ? 2 : 1.35, // 차도 가장자리
    14, // 차도 안쪽 (횡단보도 아닌 곳으로 건너기)
    rain ? 1.6 : 1, // 횡단보도
    barrierFree ? 30 : fast ? 1.25 : rain ? 7 : 5, // 잔디·공터 (빠른 길은 가로질러 감)
    rain ? 0.9 : Infinity, // 건물: 평소엔 통과 금지, 우천 모드에선 실내로
  ];
}

// 출발·도착점 근처에서 걸을 수 있는 칸 찾기 (건물 안이면 가장 가까운 바깥 길로)
function nearestWalk(x, z, cost) {
  const [cx, cy] = toCell(x, z);
  const good = (v) => (G.walk ? v === 1 || v === 2 || v === 4 : v === 1);
  let fallback = -1;
  for (let r = 0; r < 150; r++) {
    for (let dy = -r; dy <= r; dy++)
      for (let dx = -r; dx <= r; dx++) {
        if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue;
        const X = cx + dx, Y = cy + dy;
        if (X < 0 || Y < 0 || X >= G.w || Y >= G.h) continue;
        const v = cells[Y * G.w + X];
        if (good(v)) return Y * G.w + X;
        if (fallback < 0 && cost[v] < Infinity && v !== 3 && v !== 6) fallback = Y * G.w + X;
      }
    if (fallback >= 0 && r > 25) return fallback; // 25m 안에 길이 없으면 잔디·공터라도
  }
  return fallback >= 0 ? fallback : Math.max(0, Math.min(G.w * G.h - 1, cy * G.w + cx));
}
export function placeOf(id) {
  if (id === 'me') return ME.x == null ? undefined : ME;
  return GATES.find((g) => g.id === id) || BUILDINGS.find((b) => b.id === id) || LANDMARKS.find((l) => l.id === id) || PARKING.find((l) => l.id === id);
}

// 이진 힙 (숫자 배열로, 1m 격자 230만 칸에서도 빠르게)
class Heap {
  constructor() { this.k = new Float64Array(1 << 16); this.v = new Int32Array(1 << 16); this.n = 0; }
  push(key, val) {
    if (this.n === this.k.length) { const k = new Float64Array(this.n * 2), v = new Int32Array(this.n * 2); k.set(this.k); v.set(this.v); this.k = k; this.v = v; }
    const K = this.k, V = this.v; let i = this.n++;
    while (i) { const p = (i - 1) >> 1; if (K[p] <= key) break; K[i] = K[p]; V[i] = V[p]; i = p; }
    K[i] = key; V[i] = val;
  }
  pop() { // 가장 작은 값의 칸 번호
    const K = this.k, V = this.v, top = V[0], n = --this.n, key = K[n], val = V[n];
    let i = 0;
    for (;;) { let c = 2 * i + 1; if (c >= n) break; if (c + 1 < n && K[c + 1] < K[c]) c++; if (K[c] >= key) break; K[i] = K[c]; V[i] = V[c]; i = c; }
    K[i] = key; V[i] = val;
    return top;
  }
  get size() { return this.n; }
}
// 길찾기마다 큰 배열을 새로 만들지 않도록 한 번 만들어 둠 (stamp로 이번 탐색에서 쓴 칸만 구분)
const DIST = new Float32Array(cells.length), PREV = new Int32Array(cells.length), SEEN = new Uint32Array(cells.length), DONE = new Uint32Array(cells.length);
let stamp = 0;
// 배리어 프리: 칸마다 땅 높이(공개 고도 자료). 처음 쓸 때 한 번만 만듦
let H = null;
function heights() {
  if (!H) {
    H = new Float32Array(cells.length);
    for (let i = 0; i < cells.length; i++) if (cells[i]) { const [x, z] = toM(i % G.w, (i / G.w) | 0); H[i] = rawHeight(x, z); }
  }
  return H;
}
// 5%보다 가파르면 점점 비싸게 (10%면 3배, 15%면 5배)
const steep = (s) => (s > 0.05 ? 1 + (s - 0.05) * 40 : 1);

// 출입구 앞 길 위 점: 벽에서 바깥으로 1.5m (출입구가 벽 위에 있어 그 칸은 건물 칸이므로)
const doorOut = (d) => ({ x: d.x + d.nx * 1.5, z: d.z + d.nz * 1.5 });
function inPoly(poly, x, z) {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, zi] = poly[i], [xj, zj] = poly[j];
    if ((zi > z) !== (zj > z) && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) inside = !inside;
  }
  return inside;
}
// 내 위치가 건물 안(또는 벽에서 8m 안)이면 그 건물
export function buildingAt(x, z) {
  let best = null, bd = 8;
  for (const b of BUILDINGS) {
    if (!b.doors.length) continue;
    if (inPoly(b.poly, x, z)) return b;
    for (let i = 0, j = b.poly.length - 1; i < b.poly.length; j = i++) {
      const [ax, az] = b.poly[j], [bx, bz] = b.poly[i], dx = bx - ax, dz = bz - az, L = dx * dx + dz * dz || 1;
      const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / L)), d = Math.hypot(x - ax - t * dx, z - az - t * dz);
      if (d < bd) { bd = d; best = b; }
    }
  }
  return best;
}
// 출발·도착 후보 출입구 고르기 (v0.5.7 사용자 요청)
//  - 건물 출발: 기본은 그 건물 입구. 빠른 길찾기면 입구·출구 모두 후보(길이 가장 짧은 곳을 탐색이 고름)
//  - 내 위치 출발: 건물 안·바로 앞이면 그 건물 입구·출구 중 내 위치에서 가장 가까운 곳(빠른 길찾기면 모두 후보), 밖이면 내 위치 그대로
//  - (v0.5.8) 문은 로드뷰·VR로 확인한 것만 있음. 문이 없는 건물은 null → 건물 앞 길(옛 방식)
//  - 도착: 기본은 고른 건물 입구. 빠른 길찾기면 입구·출구 중 동선상 가장 가까운 곳
function endsOf(P, { fast, me }) {
  if (!P.doors || !P.doors.length) return null;
  const main = P.doors.filter((d) => d.t === 'in');
  if (fast) return P.doors;
  if (me) { let b = P.doors[0], bd = Infinity; for (const d of P.doors) { const k = Math.hypot(d.x - me.x, d.z - me.z); if (k < bd) { bd = k; b = d; } } return [b]; }
  return main.length ? main : P.doors; // 입구가 둘 이상이면 동선상 가까운 입구, 확인된 입구가 없으면 확인된 출구
}

export function findRoute(fromId, toId, { barrierFree = false, rain = false, floor = 1, fast = false } = {}) {
  const A = placeOf(fromId), B = placeOf(toId);
  if (!A || !B) return null;
  const cost = costTable({ barrierFree, rain, fast });
  const hgt = barrierFree ? heights() : null;
  // 출발: 내 위치가 건물 안·앞이면 그 건물 출입구에서
  let fromB = null, sDoors = null;
  if (A.id === 'me') { fromB = buildingAt(A.x, A.z); if (fromB) sDoors = endsOf(fromB, { fast, me: A }); }
  else sDoors = endsOf(A, { fast });
  const gDoors = endsOf(B, { fast });
  const sCells = sDoors ? sDoors.map((d) => { const o = doorOut(d); return nearestWalk(o.x, o.z, cost); }) : [nearestWalk(A.x, A.z, cost)];
  const gCells = gDoors ? gDoors.map((d) => { const o = doorOut(d); return nearestWalk(o.x, o.z, cost); }) : [nearestWalk(B.x, B.z, cost)];
  const gxy = gCells.map((c) => [c % G.w, (c / G.w) | 0]);
  const GOAL = new Set(gCells);
  stamp++;
  const dist = DIST, prev = PREV;
  const minC = Math.min(...cost.slice(1));
  const hOf = (X, Y) => { let m = Infinity; for (const [gx, gy] of gxy) { const dx = Math.abs(X - gx), dy = Math.abs(Y - gy); const v = Math.max(dx, dy) + 0.4142 * Math.min(dx, dy); if (v < m) m = v; } return m * minC; };
  const h = new Heap();
  for (const s0 of sCells) { if (SEEN[s0] === stamp) continue; SEEN[s0] = stamp; dist[s0] = 0; prev[s0] = -1; h.push(hOf(s0 % G.w, (s0 / G.w) | 0), s0); }
  let goal = -1;
  while (h.size) {
    const u = h.pop();
    if (DONE[u] === stamp) continue;
    DONE[u] = stamp;
    if (GOAL.has(u)) { goal = u; break; }
    const ux = u % G.w, uy = (u / G.w) | 0, du = dist[u];
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
      if (!dx && !dy) continue;
      const X = ux + dx, Y = uy + dy;
      if (X < 0 || Y < 0 || X >= G.w || Y >= G.h) continue;
      const v = Y * G.w + X, c = cost[cells[v]];
      if (c === Infinity || DONE[v] === stamp) continue;
      // 대각선으로 건물 모서리를 비집고 지나가지 않게
      if (dx && dy && (cost[cells[uy * G.w + X]] === Infinity || cost[cells[Y * G.w + ux]] === Infinity)) continue;
      const len = dx && dy ? 1.4142 : 1;
      const nd = du + c * len * (hgt ? steep(Math.abs(hgt[v] - hgt[u]) / (len * CELL)) : 1);
      if (SEEN[v] !== stamp || nd < dist[v]) { SEEN[v] = stamp; dist[v] = nd; prev[v] = u; h.push(nd + hOf(X, Y), v); }
    }
  }
  if (goal < 0) return null;
  const chain = [];
  for (let c = goal; c !== -1; c = prev[c]) chain.unshift(c);
  let along = 0, inside = 0; // 칸을 따라 잰 길이, 그중 건물 안
  for (let i = 1; i < chain.length; i++) {
    const p = chain[i - 1], c = chain[i];
    const step = (p % G.w !== c % G.w && ((p / G.w) | 0) !== ((c / G.w) | 0) ? 1.4142 : 1) * CELL;
    along += step;
    if (cells[c] === (G.walk ? 6 : 2)) inside += step;
  }
  // 계단 모양 경로 펴기: 지나는 칸이 양 끝보다 비싸지 않을 때만 직선으로 (건물·차도 안쪽을 가로지르지 않게)
  const xy = (c) => [c % G.w, (c / G.w) | 0];
  const clear = (a, b) => {
    const [x0, y0] = xy(a), [x1, y1] = xy(b);
    const lim = Math.max(cost[cells[a]], cost[cells[b]]);
    const n = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0)) * 2;
    for (let i = 1; i < n; i++) {
      const X = Math.round(x0 + ((x1 - x0) * i) / n), Y = Math.round(y0 + ((y1 - y0) * i) / n);
      if (cost[cells[Y * G.w + X]] > lim) return false;
    }
    return true;
  };
  const keep = [chain[0]];
  for (let i = 0; i < chain.length - 1; ) {
    let j = Math.min(chain.length - 1, i + 60);
    while (j > i + 1 && !clear(chain[i], chain[j])) j--;
    keep.push(chain[j]);
    i = j;
  }
  // 실제로 쓴 출입구: 경로 첫 칸·끝 칸에 해당하는 출입구
  const fromDoor = sDoors ? sDoors[sCells.indexOf(chain[0])] : null;
  const toDoor = gDoors ? gDoors[gCells.indexOf(goal)] : null;
  const pts = keep.map((c) => toM(...xy(c)));
  const add0 = (x, z) => pts.unshift([x, z]);
  const add1 = (x, z) => pts.push([x, z]);
  // 출발: 출입구 문 앞에서 (내 위치가 건물 안이면 내 위치 → 출입구), 건물인데 출입구 자료가 없으면 건물 앞 길에서
  if (fromDoor) { add0(fromDoor.x, fromDoor.z); if (A.id === 'me') add0(A.x, A.z); }
  else if (!A.floors || A.id === 'me') add0(A.x, A.z);
  if (toDoor) add1(toDoor.x, toDoor.z);
  else if (!B.floors) add1(B.x, B.z);
  if (pts.length < 2) pts.push([...pts[0]]);
  // 거리는 화면에 그리는(편) 선을 따라 잼. 칸을 따라 재면 계단 모양 때문에 최대 8% 길게 나왔음
  const meters = pts.reduce((s, p, i) => (i ? s + Math.hypot(p[0] - pts[i - 1][0], p[1] - pts[i - 1][1]) : 0), 0);
  const indoor = along ? inside * Math.min(1, meters / along) : 0;
  const speed = barrierFree ? 0.9 : 1.2; // m/s (가정치)
  let vertical = 0, noElevator = false;
  if (B.floors && floor > 1) {
    if (barrierFree && !B.elevator) noElevator = true;
    else vertical = barrierFree || B.elevator ? 30 + (floor - 1) * 6 : (floor - 1) * 15;
  }
  return { pts, meters: Math.round(meters), outdoor: Math.round(meters - indoor), indoor: Math.round(indoor), minutes: Math.max(1, Math.round((meters / speed + vertical) / 60)), noElevator, from: A, to: B, fromB, fromDoor, toDoor, fast };
}

// 두 점 사이에서 지나는 횡단보도 수
function crossings(a, b) {
  const n = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1])));
  let on = 0, count = 0, off = 9;
  for (let k = 0; k <= n; k++) {
    const [X, Y] = toCell(a[0] + ((b[0] - a[0]) * k) / n, a[1] + ((b[1] - a[1]) * k) / n);
    if (cells[Y * G.w + X] === 4) { if (++on === 3 && off >= 4) { count++; off = 0; } } else { if (on) off = 0; on = 0; off++; }
  }
  return count;
}
// 길 안내 문장용: 자잘한 꺾임을 펴고(6m), 30도 넘게 꺾이는 곳마다 한 단계로 나눔
// 결과: [{ p:[x,z], turn:'start|left|right|slightLeft|slightRight|back', meters, cross, dir(0~7, 북부터 시계 방향) }]
export function routeSteps(pts) {
  const keep = (a, b) => { // Douglas–Peucker
    let far = 0, at = -1;
    const [ax, az] = pts[a], [bx, bz] = pts[b], dx = bx - ax, dz = bz - az, L = dx * dx + dz * dz || 1;
    for (let i = a + 1; i < b; i++) {
      const t = Math.max(0, Math.min(1, ((pts[i][0] - ax) * dx + (pts[i][1] - az) * dz) / L));
      const d = Math.hypot(pts[i][0] - ax - t * dx, pts[i][1] - az - t * dz);
      if (d > far) { far = d; at = i; }
    }
    return far > 6 ? [...keep(a, at), ...keep(at, b).slice(1)] : [a, b];
  };
  const idx = keep(0, pts.length - 1), out = [];
  const len = (a, b) => { let s = 0; for (let i = a; i < b; i++) s += Math.hypot(pts[i + 1][0] - pts[i][0], pts[i + 1][1] - pts[i][1]); return s; };
  const cr = (a, b) => { let s = 0; for (let i = a; i < b; i++) s += crossings(pts[i], pts[i + 1]); return s; };
  let prevA = null;
  for (let k = 0; k < idx.length - 1; k++) {
    const p = pts[idx[k]], q = pts[idx[k + 1]], ang = Math.atan2(q[0] - p[0], -(q[1] - p[1])); // 북=0, 시계 방향
    const meters = len(idx[k], idx[k + 1]), cross = cr(idx[k], idx[k + 1]);
    let turn = 'start';
    if (prevA !== null) {
      const d = (((ang - prevA) * 180) / Math.PI + 540) % 360 - 180, m = Math.abs(d);
      turn = m < 30 ? '' : m > 150 ? 'back' : (m < 55 ? 'slight' : '') + (d > 0 ? (m < 55 ? 'Right' : 'right') : m < 55 ? 'Left' : 'left');
    }
    prevA = ang;
    const last = out[out.length - 1];
    if (last && (!turn || meters < 8)) { last.meters += meters; last.cross += cross; }
    else out.push({ p, turn, meters, cross, dir: Math.round((((ang * 180) / Math.PI + 360) % 360) / 45) % 8 });
  }
  return out;
}
