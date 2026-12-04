import { RAW, BUILDINGS, GATES } from './data.js';

// 지도에서 뽑은 통행 격자: 1=길, 2=건물 내부, 3=잔디·공터, 0=통행 불가(물·캠퍼스 밖)
const G = RAW.grid;
const cells = Uint8Array.from(atob(G.data), (c) => c.charCodeAt(0));
const [OX, OY] = RAW.origin_px;
const S = RAW.scale, CELL = G.cell;
const toCell = (x, z) => [Math.floor((x / S + OX) / (CELL / S)), Math.floor((z / S + OY) / (CELL / S))];
const toM = (cx, cy) => [((cx + 0.5) * (CELL / S) - OX) * S, ((cy + 0.5) * (CELL / S) - OY) * S];

function nearestRoad(x, z) {
  const [cx, cy] = toCell(x, z);
  for (let r = 0; r < 40; r++)
    for (let dy = -r; dy <= r; dy++)
      for (let dx = -r; dx <= r; dx++) {
        if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue;
        const X = cx + dx, Y = cy + dy;
        if (X >= 0 && Y >= 0 && X < G.w && Y < G.h && cells[Y * G.w + X] === 1) return Y * G.w + X;
      }
  return cy * G.w + cx;
}
export function placeOf(id) {
  return GATES.find((g) => g.id === id) || BUILDINGS.find((b) => b.id === id);
}

// 이진 힙
class Heap {
  constructor() { this.a = []; }
  push(k, v) { const a = this.a; a.push([k, v]); let i = a.length - 1; while (i) { const p = (i - 1) >> 1; if (a[p][0] <= a[i][0]) break; [a[p], a[i]] = [a[i], a[p]]; i = p; } }
  pop() { const a = this.a, top = a[0], last = a.pop(); if (a.length) { a[0] = last; let i = 0; for (;;) { const l = 2 * i + 1, r = l + 1; let m = i; if (l < a.length && a[l][0] < a[m][0]) m = l; if (r < a.length && a[r][0] < a[m][0]) m = r; if (m === i) break; [a[m], a[i]] = [a[i], a[m]]; i = m; } } return top; }
  get size() { return this.a.length; }
}

export function findRoute(fromId, toId, { barrierFree = false, rain = false, floor = 1 } = {}) {
  const A = placeOf(fromId), B = placeOf(toId);
  if (!A || !B) return null;
  const start = nearestRoad(A.x, A.z), goal = nearestRoad(B.x, B.z);
  // 칸 종류별 비용: 우천 모드는 건물 내부(실내 통로)를 싸게, 바깥 길을 비싸게
  const cost = [Infinity, rain ? 2.2 : 1, rain ? 0.8 : 3, barrierFree ? 25 : 5];
  const gx = goal % G.w, gy = (goal / G.w) | 0;
  const dist = new Float32Array(cells.length).fill(Infinity), prev = new Int32Array(cells.length).fill(-1);
  const h = new Heap();
  dist[start] = 0; h.push(0, start);
  const minC = Math.min(...cost.slice(1));
  while (h.size) {
    const [, u] = h.pop();
    if (u === goal) break;
    const ux = u % G.w, uy = (u / G.w) | 0;
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
      if (!dx && !dy) continue;
      const X = ux + dx, Y = uy + dy;
      if (X < 0 || Y < 0 || X >= G.w || Y >= G.h) continue;
      const v = Y * G.w + X, c = cost[cells[v]];
      if (c === Infinity) continue;
      const nd = dist[u] + c * (dx && dy ? 1.4142 : 1);
      if (nd < dist[v]) { dist[v] = nd; prev[v] = u; h.push(nd + Math.hypot(X - gx, Y - gy) * minC, v); }
    }
  }
  if (prev[goal] === -1 && goal !== start) return null;
  const chain = [];
  for (let c = goal; c !== -1; c = prev[c]) chain.unshift(c);
  let meters = 0, outdoor = 0;
  for (let i = 1; i < chain.length; i++) {
    const p = chain[i - 1], c = chain[i];
    const step = (p % G.w !== c % G.w && ((p / G.w) | 0) !== ((c / G.w) | 0) ? 1.4142 : 1) * CELL;
    meters += step;
    if (cells[c] !== 2) outdoor += step;
  }
  // 계단 모양 경로를 펴기: 같은 종류 칸으로만 이어지면 직선으로 건너뜀
  const xy = (c) => [c % G.w, (c / G.w) | 0];
  const clear = (a, b) => {
    const [x0, y0] = xy(a), [x1, y1] = xy(b), k = cells[a];
    const n = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0));
    for (let i = 1; i < n; i++) {
      const X = Math.round(x0 + ((x1 - x0) * i) / n), Y = Math.round(y0 + ((y1 - y0) * i) / n);
      if (cells[Y * G.w + X] !== k && cells[Y * G.w + X] !== 1) return false;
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
  const pts = [[A.x, A.z], ...keep.map((c) => toM(...xy(c))), [B.x, B.z]];
  meters += Math.hypot(A.x - pts[1][0], A.z - pts[1][1]) + Math.hypot(B.x - pts[pts.length - 2][0], B.z - pts[pts.length - 2][1]);
  const speed = barrierFree ? 0.9 : 1.2; // m/s (가정치)
  let vertical = 0, noElevator = false;
  if (B.floors && floor > 1) {
    if (barrierFree && !B.elevator) noElevator = true;
    else vertical = barrierFree || B.elevator ? 30 + (floor - 1) * 6 : (floor - 1) * 15;
  }
  return { pts, meters: Math.round(meters), outdoor: Math.round(outdoor), minutes: Math.max(1, Math.round((meters / speed + vertical) / 60)), noElevator, from: A, to: B };
}
