import { NODES, EDGES, BUILDINGS } from './data.js';

const len = (a, b) => Math.hypot(NODES[a].x - NODES[b].x, NODES[a].z - NODES[b].z);

// 1차 버전: 2D 캠퍼스 그래프 + 층 이동 시간을 더하는 단순 모델(Dijkstra)
export function findRoute(from, to, { barrierFree = false, rain = false, floor = 1 } = {}) {
  const adj = {};
  for (const id in NODES) adj[id] = [];
  for (const [a, b, o] of EDGES) {
    if (barrierFree && o.stairs) continue;
    const d = len(a, b);
    let cost = d;
    if (rain) cost *= o.covered ? 0.7 : 2.5;
    if (barrierFree && o.slope) cost *= 1.1;
    adj[a].push({ n: b, cost, d, o });
    adj[b].push({ n: a, cost, d, o });
  }
  const dist = { [from]: 0 }, prev = {}, done = new Set();
  while (true) {
    let u = null;
    for (const k in dist) if (!done.has(k) && (u === null || dist[k] < dist[u])) u = k;
    if (u === null) return null;
    if (u === to) break;
    done.add(u);
    for (const e of adj[u]) {
      const nd = dist[u] + e.cost;
      if (dist[e.n] === undefined || nd < dist[e.n]) { dist[e.n] = nd; prev[e.n] = { u, e }; }
    }
  }
  const path = [to];
  let meters = 0, outdoor = 0;
  for (let c = to; c !== from; c = prev[c].u) {
    path.unshift(prev[c].u);
    meters += prev[c].e.d;
    if (!prev[c].e.o.covered) outdoor += prev[c].e.d;
  }
  const speed = barrierFree ? 0.9 : 1.2; // m/s (가정치)
  const b = BUILDINGS.find((x) => 'b_' + x.id === to);
  let vertical = 0, noElevator = false;
  if (b && floor > 1) {
    if (barrierFree && !b.elevator) noElevator = true;
    else vertical = barrierFree || b.elevator ? 30 + (floor - 1) * 6 : (floor - 1) * 15;
  }
  const seconds = meters / speed + vertical;
  return { path, meters: Math.round(meters), outdoor: Math.round(outdoor), minutes: Math.max(1, Math.round(seconds / 60)), noElevator };
}
