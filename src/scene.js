import * as THREE from 'three';
import { MapControls } from 'three/examples/jsm/controls/MapControls.js';
import { CSS2DRenderer, CSS2DObject } from 'three/examples/jsm/renderers/CSS2DRenderer.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import plansJson from './campus/plans.json';
const PLANS_META = (n) => plansJson[n];
import { BUILDINGS, LANDMARKS, PARKING, GATES, GROUND, GRID, MARKS, roomsOf, planOf, BRIDGES, heightAt, TERRAIN, inCampus, campusRow } from './data.js';
import { nm, t } from './i18n.js';
import { fitPlan } from './planfit.js';

const FLOOR_H = 3.8;
// 바닥에 눕힌 화살표 모양 (길이 4, +x 방향). shaft=true면 노면 화살표(꼬리 있음), false면 경로 위 갈매기 모양
function arrowShapeGeo(shaft) {
  const sh = new THREE.Shape();
  if (shaft) {
    sh.moveTo(2, 0); sh.lineTo(0.4, 1); sh.lineTo(0.4, 0.35); sh.lineTo(-2, 0.35); sh.lineTo(-2, -0.35); sh.lineTo(0.4, -0.35); sh.lineTo(0.4, -1); sh.lineTo(2, 0);
  } else {
    sh.moveTo(2, 0); sh.lineTo(-1.2, 2); sh.lineTo(-0.4, 0); sh.lineTo(-1.2, -2); sh.lineTo(2, 0);
  }
  return new THREE.ShapeGeometry(sh).rotateX(-Math.PI / 2);
}
const LIFT = 14; // 층 분리 시 위층을 들어 올리는 높이

// 창문 무늬(1층 = 창문 한 줄, 가로 6m 반복)
let winTex;
function windowTexture() {
  if (winTex) return winTex;
  const c = document.createElement('canvas');
  c.width = 64; c.height = 64;
  const g = c.getContext('2d');
  g.fillStyle = '#ffffff'; g.fillRect(0, 0, 64, 64);
  g.fillStyle = '#5b6b80'; g.fillRect(10, 18, 44, 30);
  g.fillStyle = '#8fa6c2'; g.fillRect(12, 20, 19, 26); g.fillRect(33, 20, 19, 26);
  winTex = new THREE.CanvasTexture(c);
  winTex.colorSpace = THREE.SRGBColorSpace;
  winTex.wrapS = winTex.wrapT = THREE.RepeatWrapping;
  winTex.repeat.set(1 / 6, 1 / FLOOR_H);
  winTex.anisotropy = 4;
  return winTex;
}
function rand(seed) { let s = seed; return () => ((s = (s * 16807) % 2147483647) / 2147483647); }

// ExtrudeGeometry의 뚜껑(0)·벽(1) 묶음을 따로 떼어냄 (층별로 여러 부분을 합칠 때)
function splitGroups(g) {
  const ng = g.index ? g.toNonIndexed() : g;
  const out = [];
  for (const mi of [0, 1]) {
    const pos = [], nor = [], uv = [];
    for (const gr of ng.groups.filter((x) => x.materialIndex === mi)) {
      for (const [name, arr, n] of [['position', pos, 3], ['normal', nor, 3], ['uv', uv, 2]]) {
        const a = ng.attributes[name].array;
        for (let i = gr.start * n; i < (gr.start + gr.count) * n; i++) arr.push(a[i]);
      }
    }
    const o = new THREE.BufferGeometry();
    o.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    o.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
    o.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    out.push(o);
  }
  return out;
}
// 지붕: rr=[중심x, 중심z, 길이 w(용마루 방향), 폭 d, 각도]. gable 박공, hip 모임, shed 외쪽, barrel 둥근 지붕
function roofGeometry(p, y) {
  const [cx, cz, w, d, a] = p.rr, h = p.roofH, ux = Math.cos(a), uz = Math.sin(a), vx = -uz, vz = ux;
  const P = (s, t, hh) => [cx + ux * s + vx * t, y + hh, cz + uz * s + vz * t];
  const W = w / 2, D = d / 2, tri = [];
  const quad = (A, B, Cc, E) => tri.push(A, B, Cc, A, Cc, E);
  if (p.roof === 'barrel') {
    const n = 10;
    for (let k = 0; k < n; k++) {
      const t0 = -D + (d * k) / n, t1 = -D + (d * (k + 1)) / n;
      const h0 = h * (1 - (t0 / D) ** 2), h1 = h * (1 - (t1 / D) ** 2);
      quad(P(-W, t0, h0), P(W, t0, h0), P(W, t1, h1), P(-W, t1, h1));
      tri.push(P(-W, t0, 0), P(-W, t0, h0), P(-W, t1, h1), P(-W, t0, 0), P(-W, t1, h1), P(-W, t1, 0));
      tri.push(P(W, t0, 0), P(W, t1, h1), P(W, t0, h0), P(W, t0, 0), P(W, t1, 0), P(W, t1, h1));
    }
  } else if (p.roof === 'shed') {
    quad(P(-W, -D, 0), P(W, -D, 0), P(W, D, h), P(-W, D, h));
    quad(P(-W, D, 0), P(-W, D, h), P(W, D, h), P(W, D, 0));
    tri.push(P(-W, -D, 0), P(-W, D, h), P(-W, D, 0), P(W, -D, 0), P(W, D, 0), P(W, D, h));
  } else {
    const r = p.roof === 'hip' ? Math.max(0, W - D) : W; // 용마루 반길이
    quad(P(-W, -D, 0), P(W, -D, 0), P(r, 0, h), P(-r, 0, h));
    quad(P(W, D, 0), P(-W, D, 0), P(-r, 0, h), P(r, 0, h));
    tri.push(P(W, -D, 0), P(W, D, 0), P(r, 0, h), P(-W, D, 0), P(-W, -D, 0), P(-r, 0, h));
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(tri.flat(), 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(new Array((tri.length) * 2).fill(0), 2));
  g.computeVertexNormals();
  return g;
}

export class CampusScene {
  constructor(container, { onPick, onPlace } = {}) {
    this.container = container;
    this.onPick = onPick;
    this.onPlace = onPlace;
    this.buildings = new Map();
    this.anim = null;
    this.focus = { building: null, floor: null };

    const r = (this.renderer = new THREE.WebGLRenderer({ antialias: true }));
    r.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    r.shadowMap.enabled = true;
    r.shadowMap.type = THREE.PCFShadowMap;
    r.shadowMap.autoUpdate = false; // 해·건물이 멈춰 있을 때는 그림자를 다시 만들지 않음 (건물이 움직일 때만 갱신)
    container.appendChild(r.domElement);
    r.domElement.addEventListener('webglcontextrestored', () => this.invalidate(true)); // 휴대폰이 그래픽 메모리를 회수했다가 돌아올 때
    this.labels = new CSS2DRenderer();
    this.labels.domElement.className = 'label-layer';
    container.appendChild(this.labels.domElement);

    const s = (this.scene = new THREE.Scene());
    s.background = new THREE.Color('#dbeafe');
    s.fog = new THREE.Fog('#dbeafe', 2400, 4500);
    this.camera = new THREE.PerspectiveCamera(45, 1, 2, 8000);
    this.home = { pos: new THREE.Vector3(100, 1000, 1050), target: new THREE.Vector3(80, 0, -60) };
    this.camera.position.copy(this.home.pos);
    // 지도처럼 조작: 왼쪽 드래그=이동, 오른쪽(또는 Ctrl) 드래그=회전·기울기, 휠=커서 위치로 확대
    // 터치: 한 손가락=이동, 두 손가락=확대·회전
    const c = (this.controls = new MapControls(this.camera, r.domElement));
    c.target.copy(this.home.target);
    c.enableDamping = true;
    c.dampingFactor = 0.12;
    c.maxPolarAngle = 1.45;
    c.minDistance = 25;
    c.maxDistance = 5200; // 세로로 긴 휴대폰 화면에서도 캠퍼스 전체가 들어오는 거리
    c.screenSpacePanning = false;
    c.zoomToCursor = true;
    c.panSpeed = 1.2;
    c.touches = { ONE: THREE.TOUCH.PAN, TWO: THREE.TOUCH.DOLLY_ROTATE };
    c.addEventListener('start', () => (this.anim = null)); // 사용자가 움직이면 자동 카메라 이동 중단
    this.bindKeys();

    s.add(new THREE.HemisphereLight('#eef6ff', '#6f8f5f', 1.3));
    const sun = new THREE.DirectionalLight('#ffffff', 2.0);
    sun.position.set(-500, 900, 600);
    sun.castShadow = true;
    sun.shadow.mapSize.set(4096, 4096);
    Object.assign(sun.shadow.camera, { left: -1500, right: 1500, top: 1100, bottom: -1100, near: 10, far: 3000 });
    sun.shadow.bias = -0.0008;
    s.add(sun);

    this.buildGround();
    this.buildBuildings();
    // 나무 모양은 사용자 요청으로 그리지 않음 (2026-12-04)
    this.buildDoors();
    this.buildMarkers();
    this.buildRoadMarks();
    this.routeGroup = new THREE.Group();
    this.planGroup = new THREE.Group();
    s.add(this.routeGroup, this.planGroup);

    this.bindPicking();
    new ResizeObserver(() => this.resize()).observe(container);
    this.resize();
    this.clock = new THREE.Clock();
    r.setAnimationLoop(() => this.tick());
  }

  // 화면을 다시 그려야 할 때 부름. 아무 변화가 없으면 그리지 않아 배터리를 아낌
  // (12프레임 이상 그려야 이름표 겹침 정리까지 끝남)
  invalidate(shadow = false) {
    this.need = 14;
    if (shadow) this.renderer.shadowMap.needsUpdate = true;
  }

  buildGround() {
    const base = new THREE.Mesh(new THREE.PlaneGeometry(9000, 9000), new THREE.MeshStandardMaterial({ color: '#e6e9dd' }));
    base.rotation.x = -Math.PI / 2;
    base.position.y = -0.2;
    this.scene.add(base);
    const tex = new THREE.TextureLoader().load(import.meta.env.BASE_URL + 'campus/ground.jpg?v=kakao-roads-20261205', () => this.invalidate());
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 8;
    // 지형: 5m 격자 삼각형 중 파란 선(캠퍼스 범위) 안에 있는 것만 그림. 선 자체는 그리지 않음
    const STEP = 5;
    const nx = Math.round(GROUND.w / STEP), nz = Math.round(GROUND.h / STEP);
    const x0 = GROUND.cx - GROUND.w / 2, z0 = GROUND.cz - GROUND.h / 2;
    const vid = (i, j) => j * (nx + 1) + i;
    const P = [], UV = [], IDX = [];
    for (let j = 0; j <= nz; j++) for (let i = 0; i <= nx; i++) {
      const x = x0 + (i * GROUND.w) / nx, z = z0 + (j * GROUND.h) / nz;
      P.push(x, heightAt(x, z), z); UV.push(i / nx, 1 - j / nz);
    }
    const edgeCount = new Map();
    const N = P.length / 3;
    const addTri = (a, b, c, inRow) => {
      if (!inRow((P[a * 3] + P[b * 3] + P[c * 3]) / 3)) return;
      IDX.push(a, b, c);
      for (const [u, v] of [[a, b], [b, c], [c, a]]) {
        const k = u < v ? u * N + v : v * N + u;
        edgeCount.set(k, (edgeCount.get(k) || 0) + 1);
      }
    };
    for (let j = 0; j < nz; j++) {
      const zA = P[vid(0, j) * 3 + 2], zB = P[vid(0, j + 1) * 3 + 2];
      const up = campusRow((zA * 2 + zB) / 3), low = campusRow((zA + zB * 2) / 3); // 위·아래 삼각형 무게중심 줄
      for (let i = 0; i < nx; i++) {
        const a = vid(i, j), b = vid(i + 1, j), c = vid(i, j + 1), d = vid(i + 1, j + 1);
        addTri(a, c, b, up); addTri(b, c, d, low);
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(UV, 2));
    geo.setIndex(IDX);
    geo.computeVertexNormals();
    const g = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ map: tex }));
    // 범위 가장자리: 땅 두께가 보이도록 바닥까지 흙벽 (선 표시는 없음)
    const S = [];
    for (const [k, n] of edgeCount) {
      if (n !== 1) continue;
      const u = Math.floor(k / N), v = k % N;
      const ux = P[u * 3], uy = P[u * 3 + 1], uz = P[u * 3 + 2], vx = P[v * 3], vy = P[v * 3 + 1], vz = P[v * 3 + 2];
      S.push(ux, uy, uz, vx, vy, vz, vx, -0.3, vz, ux, uy, uz, vx, -0.3, vz, ux, -0.3, uz);
    }
    const sg = new THREE.BufferGeometry();
    sg.setAttribute('position', new THREE.Float32BufferAttribute(S, 3));
    sg.computeVertexNormals();
    this.scene.add(new THREE.Mesh(sg, new THREE.MeshStandardMaterial({ color: '#b9a98c', side: THREE.DoubleSide, roughness: 1 })));
    g.receiveShadow = true;
    this.scene.add(g);
  }

  buildBuildings() {
    const side = windowTexture();
    for (const b of BUILDINGS) {
      const group = new THREE.Group();
      const shape = new THREE.Shape(b.poly.map(([x, z]) => new THREE.Vector2(x, -z)));
      const col = new THREE.Color(b.color);
      const wallCol = col.clone().lerp(new THREE.Color('#ffffff'), b.named ? 0.5 : 0.72);
      const floors = [];
      if (b.field) {
        const geo = new THREE.ExtrudeGeometry(shape, { depth: 0.6, bevelEnabled: false });
        geo.rotateX(-Math.PI / 2);
        const m = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ color: '#7fb069', transparent: true }));
        m.userData.buildingId = b.id;
        m.receiveShadow = true;
        group.add(m);
        floors.push({ mesh: m, baseY: 0, targetY: 0, opacity: 1, targetOpacity: 1 });
      }
      if (b.parts) {
        // (v0.5.9) 로드뷰로 본 부분별 모양: 층마다 그 층이 있는 부분만 모아 한 덩어리로 (위 뚜껑·지붕 / 다른 뚜껑 / 벽)
        for (let i = 0; i < b.floors; i++) {
          const top = [], cap = [], wall = [];
          for (const p of b.parts) {
            const k = i - p.from;
            if (k < 0 || k >= p.floors) continue;
            const y0 = p.from * FLOOR_H + k * p.fh - i * FLOOR_H; // 이 층 묶음 기준 높이
            const last = k === p.floors - 1;
            for (const poly of p.poly) {
              const g = new THREE.ExtrudeGeometry(new THREE.Shape(poly.map(([x, z]) => new THREE.Vector2(x, -z))), { depth: p.fh - 0.25, bevelEnabled: false });
              g.rotateX(-Math.PI / 2); g.translate(0, y0, 0);
              const [c, w] = splitGroups(g);
              (last ? top : cap).push(c); wall.push(w);
            }
            if (last && p.roof !== 'flat' && p.roofH > 0) top.push(roofGeometry(p, y0 + p.fh - 0.25));
          }
          if (!wall.length) continue;
          const parts3 = [top, cap, wall].map((L) => (L.length ? mergeGeometries(L) : null));
          const geos = parts3.filter(Boolean), mi = [0, 1, 2].filter((j) => parts3[j]);
          const geo = mergeGeometries(geos, true);
          geo.groups.forEach((gr, j) => { gr.materialIndex = mi[j]; });
          const mats = [
            new THREE.MeshStandardMaterial({ color: col, transparent: true, roughness: 0.9, side: THREE.DoubleSide }),
            new THREE.MeshStandardMaterial({ color: wallCol, transparent: true, roughness: 0.9 }),
            new THREE.MeshStandardMaterial({ color: wallCol, map: side, transparent: true, roughness: 0.8 }),
          ];
          const mesh = new THREE.Mesh(geo, mats);
          const baseY = i * FLOOR_H;
          mesh.position.y = baseY;
          mesh.castShadow = mesh.receiveShadow = true;
          mesh.userData.buildingId = b.id;
          group.add(mesh);
          floors.push({ mesh, baseY, targetY: baseY, opacity: 1, targetOpacity: 1 });
        }
      }
      // 성산홀처럼 저층부 위에 탑이 올라간 건물: 윗층은 윤곽을 중심 쪽으로 줄임
      const towerShape = b.podium < b.floors
        ? new THREE.Shape(b.poly.map(([x, z]) => new THREE.Vector2(b.x + (x - b.x) * b.towerScale, -(b.z + (z - b.z) * b.towerScale))))
        : shape;
      for (let i = 0; i < (b.parts ? 0 : b.floors); i++) {
        const geo = new THREE.ExtrudeGeometry(i < b.podium ? shape : towerShape, { depth: FLOOR_H - 0.25, bevelEnabled: false });
        geo.rotateX(-Math.PI / 2);
        const isTop = i === b.floors - 1;
        const mats = [
          new THREE.MeshStandardMaterial({ color: isTop ? col : wallCol, transparent: true, roughness: 0.9 }),
          new THREE.MeshStandardMaterial({ color: wallCol, map: side, transparent: true, roughness: 0.8 }),
        ];
        const mesh = new THREE.Mesh(geo, mats);
        const baseY = i * FLOOR_H;
        mesh.position.y = baseY;
        mesh.castShadow = mesh.receiveShadow = true;
        mesh.userData.buildingId = b.id;
        group.add(mesh);
        floors.push({ mesh, baseY, targetY: baseY, opacity: 1, targetOpacity: 1 });
      }
      let label = null;
      if (b.named) {
        const el = document.createElement('div');
        el.className = 'label building';
        el.innerHTML = `<span class="txt"></span>`;
        el.addEventListener('click', (e) => { e.stopPropagation(); this.onPick?.(b.id); });
        label = new CSS2DObject(el);
        label.position.set(b.x, b.height + 8, b.z);
        group.add(label);
      }
      group.position.y = b.base; // 지형 위에 올림
      this.scene.add(group);
      this.buildings.set(b.id, { b, group, floors, label });
    }
    this.refreshLabels();
    this.buildBridges();
  }

  // 공학관 구름다리: 중심선이 두 건물 벽과 만나는 곳을 찾아 벽에 붙이고, 층 높이 차이는 경사로 이음
  buildBridges() {
    const glass = new THREE.MeshStandardMaterial({ color: '#9cc7e6', transparent: true, opacity: 0.85, roughness: 0.3, metalness: 0.2 });
    const roof = new THREE.MeshStandardMaterial({ color: '#7d8894', roughness: 0.7 });
    const pillarMat = new THREE.MeshStandardMaterial({ color: '#b9bec4' });
    const find = (names) => BUILDINGS.filter((b) => names.some((n) => b.names.includes(n)));
    // 점 o에서 방향 d로 쏜 반직선이 건물 윤곽과 처음 만나는 거리
    const hit = (o, d, bs) => {
      let best = null;
      for (const b of bs) {
        const P = b.poly;
        for (let i = 0; i < P.length; i++) {
          const [x1, z1] = P[i], [x2, z2] = P[(i + 1) % P.length];
          const ex = x2 - x1, ez = z2 - z1, den = d.x * ez - d.y * ex;
          if (Math.abs(den) < 1e-9) continue;
          const t = ((x1 - o.x) * ez - (z1 - o.y) * ex) / den, u = ((x1 - o.x) * d.y - (z1 - o.y) * d.x) / den;
          if (t > 0 && u >= 0 && u <= 1 && (!best || t < best.t)) best = { t, b };
        }
      }
      return best;
    };
    for (const br of BRIDGES) {
      const A = new THREE.Vector2(...br.a), B = new THREE.Vector2(...br.b);
      const mid = A.clone().add(B).multiplyScalar(0.5);
      const dA = A.clone().sub(mid).normalize(), dB = B.clone().sub(mid).normalize();
      const hA = hit(mid, dA, find(br.from)), hB = hit(mid, dB, find(br.to));
      if (!hA || !hB) { console.warn('구름다리 벽을 못 찾음', br.name); continue; }
      const inset = 0.8; // 벽 안쪽으로 살짝 넣어 틈이 안 보이게
      const pA = mid.clone().addScaledVector(dA, hA.t + inset), pB = mid.clone().addScaledVector(dB, hB.t + inset);
      const yA = hA.b.base + (br.fromFloor - 1) * FLOOR_H, yB = hB.b.base + (br.toFloor - 1) * FLOOR_H;
      const a3 = new THREE.Vector3(pA.x, yA, pA.y), b3 = new THREE.Vector3(pB.x, yB, pB.y);
      const len = a3.distanceTo(b3), h = FLOOR_H - 0.6;
      const g = new THREE.Group();
      g.position.copy(a3).add(b3).multiplyScalar(0.5);
      g.lookAt(b3); // 로컬 z가 다리 방향 (경사 포함)
      const body = new THREE.Mesh(new THREE.BoxGeometry(br.w, h, len), glass);
      body.position.y = h / 2;
      const top = new THREE.Mesh(new THREE.BoxGeometry(br.w + 0.6, 0.4, len), roof);
      top.position.y = h + 0.2;
      const deck = new THREE.Mesh(new THREE.BoxGeometry(br.w + 0.2, 0.5, len), roof);
      deck.position.y = -0.25;
      g.add(body, top, deck);
      this.scene.add(g);
      // 기둥: 땅에서 다리 바닥까지
      const n = Math.max(1, Math.round(pA.distanceTo(pB) / 14));
      for (let i = 1; i <= n; i++) {
        const p = a3.clone().lerp(b3, i / (n + 1));
        const gy = heightAt(p.x, p.z), top_ = p.y - 0.5;
        if (top_ - gy < 1) continue;
        const pillar = new THREE.Mesh(new THREE.BoxGeometry(0.7, top_ - gy, 0.7), pillarMat);
        pillar.position.set(p.x, (gy + top_) / 2, p.z);
        this.scene.add(pillar);
      }
      g.traverse((o) => { if (o.isMesh) o.castShadow = o.receiveShadow = true; });
      console.info('구름다리', br.name, '길이', pA.distanceTo(pB).toFixed(1), 'm, 높이차', (yB - yA).toFixed(1), 'm');
    }
  }

  buildTrees() {
    // 잔디(3) 칸 중 일부에 나무 — 길·건물·물은 피함
    const G = GRID, cells = G.cells;
    const ok = (X, Y) => X > 0 && Y > 0 && X < G.w - 1 && Y < G.h - 1 &&
      [-1, 0, 1].every((dy) => [-1, 0, 1].every((dx) => cells[(Y + dy) * G.w + X + dx] === 3));
    const rnd = rand(7);
    const spots = [];
    for (let tries = 0; spots.length < 1400 && tries < 40000; tries++) {
      const X = Math.floor(rnd() * G.w), Y = Math.floor(rnd() * G.h);
      if (ok(X, Y) && inCampus(G.x0 + (X + 0.5) * G.cell, G.z0 + (Y + 0.5) * G.cell)) spots.push([G.x0 + (X + rnd()) * G.cell, G.z0 + (Y + rnd()) * G.cell, 0.8 + rnd() * 0.8]);
    }
    const trunks = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.6, 0.8, 4, 6), new THREE.MeshStandardMaterial({ color: '#7c5a3a' }), spots.length);
    const leaves = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(4.5, 0), new THREE.MeshStandardMaterial({ color: '#4d8b3c', flatShading: true }), spots.length);
    const m = new THREE.Matrix4();
    spots.forEach(([x, z, s], i) => {
      const h = heightAt(x, z);
      m.makeScale(s, s, s).setPosition(x, h + 2 * s, z); trunks.setMatrixAt(i, m);
      m.makeScale(s, s * 1.1, s).setPosition(x, h + 6.5 * s, z); leaves.setMatrixAt(i, m);
    });
    leaves.castShadow = true;
    this.scene.add(trunks, leaves);
  }

  // 횡단보도 줄무늬·노면 화살표 (카카오맵 지도에서 뽑은 위치). 바닥 그림(0.5m)보다 또렷하게 평면 도형으로 그림
  buildRoadMarks() {
    const mat = new THREE.MeshStandardMaterial({ color: '#f8fafc', polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
    const stripes = MARKS.crosswalks.flatMap((c) => c.stripes);
    if (stripes.length) {
      const geo = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
      const inst = new THREE.InstancedMesh(geo, mat, stripes.length);
      const m = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0);
      stripes.forEach(([x, z, len, wid, a], i) => {
        q.setFromAxisAngle(up, -a);
        m.compose(new THREE.Vector3(x, heightAt(x, z) + 0.3, z), q, new THREE.Vector3(len, 1, wid));
        inst.setMatrixAt(i, m);
      });
      inst.receiveShadow = true;
      this.scene.add(inst);
    }
    const arrowGeo = arrowShapeGeo(true);
    for (const a of MARKS.arrows) {
      const mesh = new THREE.Mesh(arrowGeo, mat);
      const [x, z] = a.p;
      mesh.position.set(x, heightAt(x, z) + 0.3, z);
      mesh.rotation.y = Math.atan2(-Math.sin(a.dir), Math.cos(a.dir));
      mesh.scale.setScalar(a.len / 4);
      mesh.receiveShadow = true;
      this.scene.add(mesh);
    }
  }

  buildMarkers() {
    this.extraLabels = [];
    const add = (item, cls, y) => {
      const el = document.createElement('div');
      el.className = 'label ' + cls;
      el.addEventListener('click', () => this.onPlace?.(item));
      const o = new CSS2DObject(el);
      o.position.set(item.x, heightAt(item.x, item.z) + y, item.z);
      o.userData.item = item;
      this.scene.add(o);
      this.extraLabels.push(o);
    };
    LANDMARKS.forEach((l) => add(l, 'landmark' + (l.kind === 'f' ? ' field' : ''), 4));
    PARKING.forEach((l) => add(l, 'parking', 2));
    GATES.forEach((g) => add(g, 'gate', 14));
    this.refreshLabels();
  }

  refreshLabels() {
    for (const { b, label } of this.buildings.values()) if (label) label.element.querySelector('.txt').textContent = nm(b);
    for (const l of this.extraLabels || []) l.element.textContent = nm(l.userData.item);
    if (this.focus.floor) this.setFocus(this.focus.building, this.focus.floor, false, this.focus.room);
    this.invalidate();
  }

  bindPicking() {
    const el = this.renderer.domElement;
    let down = null;
    el.addEventListener('pointerdown', (e) => (down = { x: e.clientX, y: e.clientY }));
    el.addEventListener('pointerup', (e) => {
      if (!down || Math.hypot(e.clientX - down.x, e.clientY - down.y) > 6) return;
      const rect = el.getBoundingClientRect();
      const p = new THREE.Vector2(((e.clientX - rect.left) / rect.width) * 2 - 1, -((e.clientY - rect.top) / rect.height) * 2 + 1);
      const ray = new THREE.Raycaster();
      ray.setFromCamera(p, this.camera);
      const targets = [];
      this.buildings.forEach(({ group }) => group.children.forEach((c) => c.isMesh && c.visible && targets.push(c)));
      const hit = ray.intersectObjects(targets, false)[0];
      if (hit) this.onPick?.(hit.object.userData.buildingId);
    });
  }

  // 키보드: 방향키·WASD=이동, Q/E=회전, R/F=기울기, +/-=확대·축소
  bindKeys() {
    window.addEventListener('keydown', (e) => {
      if (e.ctrlKey || e.metaKey || e.altKey || /INPUT|SELECT|TEXTAREA/.test(document.activeElement?.tagName)) return;
      const k = e.key.toLowerCase();
      const move = { w: [0, -1], s: [0, 1], a: [-1, 0], d: [1, 0], arrowup: [0, -1], arrowdown: [0, 1], arrowleft: [-1, 0], arrowright: [1, 0] }[k];
      if (move) this.pan(move[0] * 40, move[1] * 40);
      else if (k === 'q') this.rotate(0.15);
      else if (k === 'e') this.rotate(-0.15);
      else if (k === 'r') this.tilt(-0.12);
      else if (k === 'f') this.tilt(0.12);
      else if (k === '+' || k === '=') this.zoom(0.8);
      else if (k === '-' || k === '_') this.zoom(1.25);
    });
  }
  // 화면 기준 이동(m): dx 오른쪽, dz 아래쪽
  pan(dx, dz) {
    this.anim = null;
    const dist = this.camera.position.distanceTo(this.controls.target);
    const k = Math.max(0.4, dist / 600);
    const fwd = new THREE.Vector3().subVectors(this.controls.target, this.camera.position).setY(0).normalize();
    const right = new THREE.Vector3().crossVectors(fwd, new THREE.Vector3(0, 1, 0)).normalize();
    const d = right.multiplyScalar(dx * k).add(fwd.multiplyScalar(-dz * k));
    this.camera.position.add(d); this.controls.target.add(d);
  }
  rotate(a) {
    this.anim = null;
    const off = new THREE.Vector3().subVectors(this.camera.position, this.controls.target);
    off.applyAxisAngle(new THREE.Vector3(0, 1, 0), a);
    this.camera.position.copy(this.controls.target).add(off);
  }
  tilt(a) {
    this.anim = null;
    const off = new THREE.Vector3().subVectors(this.camera.position, this.controls.target);
    const sph = new THREE.Spherical().setFromVector3(off);
    sph.phi = THREE.MathUtils.clamp(sph.phi + a, 0.05, this.controls.maxPolarAngle);
    off.setFromSpherical(sph);
    this.camera.position.copy(this.controls.target).add(off);
  }
  zoom(f) {
    this.anim = null;
    const off = new THREE.Vector3().subVectors(this.camera.position, this.controls.target);
    const len = THREE.MathUtils.clamp(off.length() * f, this.controls.minDistance, this.controls.maxDistance);
    this.camera.position.copy(this.controls.target).add(off.setLength(len));
  }
  // 북쪽이 위로 오게 돌림 (기울기·거리는 그대로)
  northUp() {
    const tg = this.controls.target.clone(), sph = new THREE.Spherical().setFromVector3(new THREE.Vector3().subVectors(this.camera.position, tg));
    sph.theta = 0;
    this.anim = { t: 0, fromPos: this.camera.position.clone(), fromTgt: tg.clone(), toPos: new THREE.Vector3().setFromSpherical(sph).add(tg), toTgt: tg };
    this.invalidate();
  }
  // 지금 보는 방향을 유지한 채 한 지점으로 이동 (모바일 패널에 가리지 않게)
  lookAtXZ(x, z, dist = 220) {
    const dir = new THREE.Vector3().subVectors(this.camera.position, this.controls.target).normalize();
    if (dir.y < 0.45) dir.setY(0.6).normalize();
    this.flyTo(new THREE.Vector3(x, heightAt(x, z), z), dist, dir);
  }
  // 고른 장소(주차장·운동장·출입문) 표시. p = { x, z } 또는 null
  setPin(p) {
    if (!this.placePin) {
      this.placePin = new THREE.Mesh(new THREE.ConeGeometry(6, 14, 20), new THREE.MeshStandardMaterial({ color: '#dc2626', emissive: '#450a0a' }));
      this.placePin.rotation.x = Math.PI;
      this.scene.add(this.placePin);
    }
    this.placePin.visible = !!p;
    if (p) this.placePin.position.set(p.x, heightAt(p.x, p.z) + 9, p.z);
    this.invalidate();
  }

  topView() {
    const t = this.controls.target.clone();
    const d = Math.max(300, this.camera.position.distanceTo(t));
    this.anim = { t: 0, fromPos: this.camera.position.clone(), fromTgt: t.clone(), toPos: t.clone().add(new THREE.Vector3(0, d, 0.01)), toTgt: t };
  }

  resize() {
    const w = this.container.clientWidth, h = this.container.clientHeight;
    if (!w || !h) return;
    this.renderer.setSize(w, h);
    this.labels.setSize(w, h);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.invalidate(true);
  }

  flyTo(target, distance, dir = new THREE.Vector3(0.45, 0.8, 1).normalize()) {
    const aspect = this.camera.aspect || 1;
    if (aspect < 1) distance *= Math.min(2, 1 / aspect) * 0.9;
    const to = target.clone().add(dir.clone().multiplyScalar(distance));
    // 모바일: 아래 패널이 가리는 만큼 대상이 위쪽(보이는 영역 가운데)에 오도록 시선 중심을 카메라 쪽으로 당김
    const inset = this.insetFn?.() || 0, h = this.container.clientHeight || 1;
    if (inset > 0) {
      const fwd = dir.clone().setY(0);
      const elev = Math.max(0.3, Math.asin(Math.min(1, dir.y / dir.length())));
      if (fwd.lengthSq() > 1e-6) {
        const k = (Math.min(inset, h * 0.6) / h) * distance * Math.tan((this.camera.fov * Math.PI) / 360) / Math.sin(elev);
        fwd.normalize().multiplyScalar(k);
        target = target.clone().add(fwd); to.add(fwd);
      }
    }
    this.anim = { t: 0, fromPos: this.camera.position.clone(), fromTgt: this.controls.target.clone(), toPos: to, toTgt: target.clone() };
  }

  // 처음 화면: 캠퍼스 건물 전체가 화면(아래 inset px는 모바일 패널이 가리는 부분)에 들어오게 맞춤
  goHome(inset = 0, instant = false) {
    this.setFocus(null, null);
    if (!this.campusPts) {
      this.campusPts = [];
      for (const b of BUILDINGS) {
        if (!b.named && (b.area || 0) < 400) continue;
        const hw = (b.rect?.w || 20) / 2, hd = (b.rect?.d || 20) / 2, y = (b.base || 0) + b.height;
        for (const [dx, dz] of [[-hw, -hd], [hw, -hd], [hw, hd], [-hw, hd]]) this.campusPts.push(new THREE.Vector3(b.x + dx, y, b.z + dz));
      }
    }
    // 세로 화면(휴대폰)은 조금 더 위에서 내려다봐서 남북으로 긴 화면을 잘 씀
    const dir = (this.camera.aspect || 1) < 1 ? new THREE.Vector3(0.02, 1, 0.62) : this.home.pos.clone().sub(this.home.target);
    this.fitTo(this.campusPts, dir, inset, instant, 0.94);
  }

  // 경로 전체가 보이게 (현재 보는 방향 유지)
  fitPoints(pts2d, inset = 0) {
    const pts = pts2d.map(([x, z]) => new THREE.Vector3(x, heightAt(x, z) + 20, z));
    const dir = new THREE.Vector3().subVectors(this.camera.position, this.controls.target);
    if (dir.y < dir.length() * 0.5) dir.setY(dir.length() * 0.9); // 너무 누운 시점이면 조금 세움
    this.fitTo(pts, dir, inset, false, 0.8, 160);
  }

  // pts가 화면 안(margin 비율)에 들어오는 카메라 위치를 계산해 그쪽으로 이동
  fitTo(pts, dir, inset, instant, margin, minDist = 60) {
    const w = this.container.clientWidth || 1, h = this.container.clientHeight || 1;
    const cam = this.camera.clone();
    cam.aspect = w / h; cam.updateProjectionMatrix();
    dir = dir.clone().normalize();
    const yTop = 1, yBot = -1 + (2 * Math.min(inset, h * 0.6)) / h; // 보이는 세로 범위 (NDC)
    const yMid = (yTop + yBot) / 2, yHalf = (yTop - yBot) / 2;
    const c = new THREE.Vector3();
    pts.forEach((p) => c.add(p)); c.divideScalar(pts.length); c.y = 0;
    const tgt = c.clone();
    const ndc = new THREE.Vector3();
    const fits = (d) => {
      cam.position.copy(tgt).addScaledVector(dir, d); cam.lookAt(tgt); cam.updateMatrixWorld();
      let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
      for (const p of pts) {
        ndc.copy(p).project(cam);
        if (ndc.z > 1) return null;
        x0 = Math.min(x0, ndc.x); x1 = Math.max(x1, ndc.x); y0 = Math.min(y0, ndc.y); y1 = Math.max(y1, ndc.y);
      }
      return { x0, x1, y0, y1, ok: Math.max(-x0, x1) <= margin && y1 - yMid <= yHalf * margin && yMid - y0 <= yHalf * margin };
    };
    let d = minDist;
    for (let it = 0; it < 4; it++) {
      // 거리: 들어올 때까지 늘린 뒤 이분 탐색
      let lo = minDist, hi = minDist;
      for (let r = fits(hi); !(r && r.ok) && hi < 6000; r = fits(hi)) hi *= 1.4;
      for (let k = 0; k < 18; k++) { const m = (lo + hi) / 2; const r = fits(m); if (r && r.ok) hi = m; else lo = m; }
      d = Math.min(hi, 6000);
      // 투영된 범위의 가운데가 보이는 영역 가운데로 오게 목표점을 옮김
      const r = fits(d);
      if (!r) break;
      const dx = (r.x0 + r.x1) / 2, dy = (r.y0 + r.y1) / 2 - yMid;
      if (Math.abs(dx) < 0.01 && Math.abs(dy) < 0.01) break;
      const ray = new THREE.Raycaster();
      ray.setFromCamera(new THREE.Vector2(dx, dy), cam);
      const hit = new THREE.Vector3();
      if (!ray.ray.intersectPlane(new THREE.Plane(new THREE.Vector3(0, 1, 0), 0), hit)) break;
      tgt.copy(hit);
    }
    const pos = tgt.clone().addScaledVector(dir, d);
    if (instant) { this.anim = null; this.camera.position.copy(pos); this.controls.target.copy(tgt); this.controls.update(); return; }
    this.anim = { t: 0, fromPos: this.camera.position.clone(), fromTgt: this.controls.target.clone(), toPos: pos, toTgt: tgt };
  }

  // 층 평면 지우기: CSS2D 이름표(강의실 번호)는 장면에서 빼도 글자 요소가 화면에 남으므로 직접 지움
  clearPlan() {
    this.planGroup.traverse((o) => {
      if (o.isCSS2DObject) o.element.remove();
      if (o.geometry) o.geometry.dispose();
    });
    this.planGroup.clear();
  }

  // room: 강조할 강의실 번호. 층별 안내도로 실제 위치를 아는 방만 3D에서 강조됨
  setFocus(buildingId, floor, move = true, room = null) {
    if (!this.buildings.has(buildingId)) buildingId = null; // 출입문(정문 등)이 도착지일 때
    this.focus = { building: buildingId, floor, room };
    this.hitRoom = null;
    this.invalidate(true);
    this.clearPlan();
    const selNames = this.buildings.get(buildingId)?.b.names || [];
    for (const [id, item] of this.buildings) {
      const sel = id === buildingId;
      const piece = item.b.partOf && selNames.includes(item.b.partOf); // 고른 건물에서 갈라져 나온 조각
      item.floors.forEach((f, i) => {
        const n = item.b.field ? 0 : i + 1;
        f.mesh.visible = true;
        f.targetY = f.baseY;
        f.targetOpacity = !buildingId || sel ? 1 : piece ? (floor ? 0.55 : 1) : 0.22;
        if (sel && floor && n) {
          if (n > floor) { f.targetY = f.baseY + LIFT; f.targetOpacity = 0.1; }
          else if (n < floor) f.targetOpacity = 0.55;
          else f.mesh.visible = false;
        }
        if (n) f.mesh.castShadow = f.targetOpacity > 0.5; // 비쳐 보이는 층·건물은 그림자를 드리우지 않음
      });
      if (item.label) {
        item.label.visible = !buildingId || sel;
        item.label.position.y = item.b.height + 8 + (sel && floor && floor < item.b.floors ? LIFT : 0);
      }
    }
    if (!this.routeGroup.children.length) this.showDoorsFor(buildingId ? [buildingId] : []);
    if (!buildingId) return;
    const { b } = this.buildings.get(buildingId);
    if (floor) this.buildPlan(b, floor);
    if (move) {
      const y = floor ? (floor - 1) * FLOOR_H : (b.floors * FLOOR_H) / 2;
      const size = Math.max(b.rect.w, b.rect.d);
      if (this.hitRoom) {
        this.planGroup.updateMatrixWorld(true);
        this.flyTo(this.hitRoom.getWorldPosition(new THREE.Vector3()), size * 0.8 + 40);
      } else this.flyTo(new THREE.Vector3(b.x, b.base + y, b.z), size * (floor ? 1.5 : 2.2) + 50);
    }
  }

  // 건물의 최소 외접 사각형(rect)을 기준으로 층 평면 생성 (강의실 배치는 예시)
  buildPlan(b, floor) {
    const root = new THREE.Group();
    root.position.set(b.rect.c[0], b.base + (floor - 1) * FLOOR_H, b.rect.c[1]);
    root.rotation.y = -THREE.MathUtils.degToRad(b.rect.a);
    this.planGroup.add(root);
    const along = b.rect.w >= b.rect.d;
    const L = Math.max(b.rect.w, b.rect.d), Sd = Math.min(b.rect.w, b.rect.d);
    const put = (mesh, l, s, y) => { mesh.position.set(along ? l : s, y, along ? s : l); if (!along) mesh.rotation.y = Math.PI / 2; root.add(mesh); return mesh; };
    // num이 있으면 '번호 + 이름'으로 나눠 두어, 좁을 때는 번호만 보이게 함 (declutter)
    const tag = (mesh, text, cls, dy, num) => {
      if (!text && !num) return;
      const el = document.createElement('div');
      const hit = num && this.focus.room === num;
      el.className = 'label room ' + (cls || '') + (hit ? ' hit' : '');
      if (num) {
        el.append(Object.assign(document.createElement('b'), { textContent: num }));
        if (text) el.append(Object.assign(document.createElement('span'), { textContent: ' ' + text }));
      } else el.textContent = text;
      if (hit) {
        this.hitRoom = mesh;
        mesh.traverse((o) => { if (o.isMesh) o.material = new THREE.MeshStandardMaterial({ color: '#ef4444', emissive: '#b91c1c', emissiveIntensity: 0.35 }); });
      }
      const o = new CSS2DObject(el);
      o.position.copy(mesh.position).add(new THREE.Vector3(0, dy, 0));
      root.add(o);
    };
    put(new THREE.Mesh(new THREE.BoxGeometry(L, 0.4, Sd), new THREE.MeshStandardMaterial({ color: '#f8fafc' })), 0, 0, 0.2);
    const corrW = Math.min(4, Sd * 0.3);
    put(new THREE.Mesh(new THREE.BoxGeometry(L - 2, 0.1, corrW), new THREE.MeshStandardMaterial({ color: '#e2e8f0' })), 0, 0, 0.45);
    const plan = planOf(b, floor);
    if (plan) {
      // 실제 배치가 있는 건물: 바닥·방을 외접 사각형이 아니라 건물 윤곽 안에 맞춤
      root.remove(...root.children);
      const th = -THREE.MathUtils.degToRad(b.rect.a), cs = Math.cos(th), sn = Math.sin(th);
      const toLoc = (poly) => poly.map(([x, z]) => {
        const dx = x - b.rect.c[0], dz = z - b.rect.c[1];
        const lx = dx * cs - dz * sn, lz = dx * sn + dz * cs;
        return along ? [lx, lz] : [lz, lx];
      });
      const shapeOf = (loc) => new THREE.Shape(loc.map(([l, s]) => (along ? new THREE.Vector2(l, -s) : new THREE.Vector2(s, -l))));
      // 로드뷰로 본 날개별 높이(v0.5.9 massing)가 있으면 이 층에 실제로 있는 부분만 씀 (v0.6.0)
      // 본동 = 이 층에 있는 부분 중 가장 큰 것, 날개 = 이 층에만 있고 위층엔 없는 낮은 부분
      const ringArea = (r) => Math.abs(r.reduce((s, p, i) => { const q = r[(i + 1) % r.length]; return s + p[0] * q[1] - q[0] * p[1]; }, 0)) / 2;
      const here = (b.parts || []).filter((p) => p.from < floor && floor <= p.from + p.floors && p.poly.length);
      let mainPoly = b.poly, wings = [];
      if (here.length) {
        const big = here.reduce((a, p) => (ringArea(p.poly[0]) > ringArea(a.poly[0]) ? p : a));
        mainPoly = big.poly[0];
        wings = here.filter((p) => p !== big && p.from + p.floors < b.floors).map((p) => p.poly[0]);
      }
      const wingRows = [...plan.top, ...plan.bottom].filter((r) => r[4] === 'wing');
      const loc = toLoc(mainPoly);
      for (const poly of [mainPoly, ...wings]) {
        const slabM = new THREE.Mesh(new THREE.ShapeGeometry(shapeOf(toLoc(poly))), new THREE.MeshStandardMaterial({ color: '#f8fafc', side: THREE.DoubleSide }));
        slabM.rotation.x = -Math.PI / 2; slabM.position.y = 0.4; root.add(slabM);
      }
      // 날개 전체를 한 방으로 (공학7관 1층 동쪽 부속동 = 7102A호 강당, 사용자 지정)
      wings.forEach((poly, i) => {
        const r = wingRows[i];
        if (!r) return;
        const wl = toLoc(poly), cx = wl.reduce((s, p) => s + p[0], 0) / wl.length, cy = wl.reduce((s, p) => s + p[1], 0) / wl.length;
        const inset = wl.map(([l, s]) => { const dl = l - cx, ds = s - cy, d = Math.hypot(dl, ds) || 1, k = Math.max(0, d - 0.6) / d; return [cx + dl * k, cy + ds * k]; });
        const g = new THREE.ExtrudeGeometry(shapeOf(inset), { depth: 2.6, bevelEnabled: false });
        const m = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ color: '#fdba74' }));
        m.rotation.x = -Math.PI / 2; m.position.y = 0.4; m.castShadow = true; root.add(m);
        const anchor = put(new THREE.Object3D(), cx, cy, 0);
        tag(anchor, r[0], 'plan lounge', 3.4, r[1]);
        if (this.hitRoom === anchor) m.material = new THREE.MeshStandardMaterial({ color: '#ef4444', emissive: '#b91c1c', emissiveIntensity: 0.35 });
      });
      const rest = { ...plan, top: plan.top.filter((r) => r[4] !== 'wing'), bottom: plan.bottom.filter((r) => r[4] !== 'wing') };
      this.buildRealPlan(b, floor, rest, { put, tag, L, Sd, loc });
      return;
    }
    const real = roomsOf(b, floor);
    // 학교 시간표에 이 층 강의실이 없으면 번호 없는 방 4칸만 (번호를 지어내지 않음)
    const rooms = real.length ? real : b.realRooms ? ['', '', '', ''] : real;
    const core = Math.min(7, L * 0.12);
    const usable = L - core * 2 - 2;
    const rowA = Math.ceil(rooms.length / 2), rowB = rooms.length - rowA;
    const depth = Math.max(2, (Sd - corrW) / 2 - 1);
    const wallM = new THREE.MeshStandardMaterial({ color: '#cbd5e1' });
    const loungeM = new THREE.MeshStandardMaterial({ color: '#fdba74' });
    let idx = 0;
    const lounge = floor === b.lounge;
    for (const [count, side] of [[rowA, -1], [rowB, 1]]) {
      if (!count) continue;
      const len = usable / count;
      for (let i = 0; i < count; i++) {
        const isLounge = lounge && side === 1 && i === 0;
        const m = put(new THREE.Mesh(new THREE.BoxGeometry(Math.max(1, len - 0.8), 2.6, depth), isLounge ? loungeM : wallM), -usable / 2 + len * (i + 0.5), side * (corrW / 2 + depth / 2 + 0.5), 1.7);
        m.castShadow = true;
        tag(m, isLounge ? `☕ ${t('lounge')}` : rooms[idx], isLounge ? 'lounge' : '', 2.5);
        idx++;
      }
    }
    const coreBox = (l, color, text) => tag(put(new THREE.Mesh(new THREE.BoxGeometry(core - 1, 3, Sd - 2), new THREE.MeshStandardMaterial({ color })), l, 0, 1.9), text, 'core', 3);
    coreBox(-L / 2 + core / 2 + 1, '#94a3b8', `🪜 ${t('stairs')}`);
    if (b.elevator) coreBox(L / 2 - core / 2 - 1, '#60a5fa', `🛗 ${t('elev')}`);
  }

  // 층별 안내도(plans.json)대로 방 배치: 안내도 가로 위치를 건물 긴 방향에, 위쪽 줄/엘리베이터 쪽 줄을 복도 양옆에.
  // 방마다 그 구간의 건물 폭(윤곽 단면)을 재서 복도·방 깊이를 맞추므로 방이 윤곽 밖으로 나가지 않음 (planfit.js)
  buildRealPlan(b, floor, plan, { put, tag, loc }) {
    const P = (b.names || []).map((n) => PLANS_META(n)).find(Boolean);
    const mats = {
      room: new THREE.MeshStandardMaterial({ color: '#cbd5e1' }),
      lab: new THREE.MeshStandardMaterial({ color: '#bfdbfe' }),
      prof: new THREE.MeshStandardMaterial({ color: '#e9d5ff' }),
      elev: new THREE.MeshStandardMaterial({ color: '#60a5fa' }),
      big: new THREE.MeshStandardMaterial({ color: '#fdba74' }),
      corr: new THREE.MeshStandardMaterial({ color: '#e2e8f0' }),
    };
    const meta = P && plan.x0 != null ? { ...P, x0: plan.x0 } : P; // 층마다 안내도 시작 위치가 다를 때 (공학7관 1층: 강당은 날개로 따로)
    for (const r of fitPlan(loc, plan, meta)) {
      const isSpan = r.kind === 'span', lc = (r.l0 + r.l1) / 2;
      if (r.corr) put(new THREE.Mesh(new THREE.BoxGeometry(r.l1 - r.l0 + 0.5, 0.1, r.corr[1] - r.corr[0]), mats.corr), lc, (r.corr[0] + r.corr[1]) / 2, 0.45);
      const mat = r.kind === 'elev' ? mats.elev : isSpan ? mats.big : /교수$/.test(r.name) ? mats.prof : r.num ? mats.lab : mats.room;
      const m = put(new THREE.Mesh(new THREE.BoxGeometry(Math.max(0.6, r.l1 - r.l0), 2.6, Math.max(0.6, r.s1 - r.s0)), mat), lc, (r.s0 + r.s1) / 2, 1.7);
      m.castShadow = true;
      tag(m, r.kind === 'elev' ? `🛗 ${t('elev')}` : r.name, 'plan ' + (r.kind === 'elev' ? 'core' : /교수$/.test(r.name) ? 'prof' : isSpan ? 'lounge' : ''), 2.5, r.kind === 'elev' ? null : r.num);
    }
  }

  // 건물 입구·출구 (v0.5.7): 벽에 붙은 문 모양(초록=입구, 주황=출구) + 작은 차양. 이름표는 고른 건물·길찾기 건물만
  buildDoors() {
    this.doorGroup = new THREE.Group();
    this.doors = new Map(); // door id → { mesh, label, b, d }
    const geo = new THREE.BoxGeometry(3.2, 2.8, 0.7);
    const canopyGeo = new THREE.BoxGeometry(4.2, 0.35, 2.2);
    const mat = {
      in: new THREE.MeshStandardMaterial({ color: '#16a34a', emissive: '#14532d', emissiveIntensity: 0.4 }),
      out: new THREE.MeshStandardMaterial({ color: '#f97316', emissive: '#7c2d12', emissiveIntensity: 0.4 }),
    };
    const canopyMat = new THREE.MeshStandardMaterial({ color: '#f8fafc', roughness: 0.6 });
    for (const [, item] of this.buildings) {
      const b = item.b;
      for (const d of b.doors || []) {
        const g = new THREE.Group();
        const door = new THREE.Mesh(geo, mat[d.t]);
        door.position.set(0, 1.4, 0.3);
        const canopy = new THREE.Mesh(canopyGeo, canopyMat);
        canopy.position.set(0, 3.2, 0.9);
        door.castShadow = canopy.castShadow = true;
        g.add(door, canopy);
        g.position.set(d.x, b.base, d.z);
        g.rotation.y = Math.atan2(d.nx, d.nz); // 문 앞면(+z)이 바깥을 보게
        const el = document.createElement('div');
        el.className = 'label door ' + d.t + (d.checked ? '' : ' est');
        el.textContent = d.t === 'in' ? this.doorText?.in || '입구' : this.doorText?.out || '출구';
        const label = new CSS2DObject(el);
        label.position.set(0, 6, 0);
        label.visible = false;
        g.add(label);
        this.doorGroup.add(g);
        this.doors.set(d.id, { g, label, b, d });
      }
    }
    this.scene.add(this.doorGroup);
  }
  setDoorText(t) { this.doorText = t; for (const v of this.doors.values()) v.label.element.textContent = v.d.t === 'in' ? t.in : t.out; }
  // 이름표 보일 건물들(ids)과 길찾기에 쓴 출입구(used, 크게 표시)
  showDoorsFor(ids = [], used = []) {
    for (const v of this.doors.values()) {
      const on = ids.includes(v.b.id);
      const u = used.includes(v.d.id);
      v.label.visible = on && (u || !used.some(Boolean) || this.focus.building === v.b.id);
      v.label.element.classList.toggle('used', u);
      v.g.scale.setScalar(u ? 1.6 : 1);
    }
  }

  showRoute(route, floor = 1) {
    this.clearRoute();
    this.invalidate();
    const pts = route.pts.map(([x, z]) => new THREE.Vector3(x, heightAt(x, z) + 1.5, z));
    const last = pts[pts.length - 1];
    const path = new THREE.CurvePath();
    for (let i = 0; i < pts.length - 1; i++) if (pts[i].distanceTo(pts[i + 1]) > 0.01) path.add(new THREE.LineCurve3(pts[i], pts[i + 1]));
    if (floor > 1) path.add(new THREE.LineCurve3(last, last.clone().setY((route.to.base ?? last.y - 1.5) + (floor - 1) * FLOOR_H + 1.5)));
    const tube = new THREE.Mesh(new THREE.TubeGeometry(path, Math.max(60, pts.length * 6), 2.1, 8, false), new THREE.MeshStandardMaterial({ color: '#2563eb', emissive: '#1e3a8a', emissiveIntensity: 0.5 }));
    this.routeGroup.add(tube);
    // 가는 방향 화살표: 선 위에 약 14m마다 (출발 → 도착)
    const chevGeo = arrowShapeGeo(false);
    const chevMat = new THREE.MeshBasicMaterial({ color: '#ffffff', side: THREE.DoubleSide, depthTest: true });
    const edgeMat = new THREE.MeshBasicMaterial({ color: '#1d4ed8', side: THREE.DoubleSide });
    const total = pts.reduce((s, p, i) => (i ? s + Math.hypot(p.x - pts[i - 1].x, p.z - pts[i - 1].z) : 0), 0);
    const n = Math.max(1, Math.floor(total / 18));
    const step = total / (n + 1);
    let seg = 0, acc = 0;
    for (let k = 1; k <= n; k++) {
      const d = k * step;
      while (seg < pts.length - 2 && acc + Math.hypot(pts[seg + 1].x - pts[seg].x, pts[seg + 1].z - pts[seg].z) < d) { acc += Math.hypot(pts[seg + 1].x - pts[seg].x, pts[seg + 1].z - pts[seg].z); seg++; }
      const a = pts[seg], b = pts[seg + 1];
      const L = Math.hypot(b.x - a.x, b.z - a.z) || 1, t = Math.min(1, (d - acc) / L);
      const x = a.x + (b.x - a.x) * t, z = a.z + (b.z - a.z) * t, y = a.y + (b.y - a.y) * t + 2.4;
      const rot = Math.atan2(-(b.z - a.z), b.x - a.x);
      const back = new THREE.Mesh(chevGeo, edgeMat); back.position.set(x, y - 0.05, z); back.rotation.y = rot; back.scale.setScalar(1.7);
      const ch = new THREE.Mesh(chevGeo, chevMat); ch.position.set(x, y, z); ch.rotation.y = rot; ch.scale.setScalar(1.15);
      this.routeGroup.add(back, ch);
    }
    const start = new THREE.Mesh(new THREE.SphereGeometry(4, 20, 16), new THREE.MeshStandardMaterial({ color: '#22c55e', emissive: '#14532d' }));
    start.position.copy(pts[0]).setY(pts[0].y + 4.5);
    const pin = new THREE.Mesh(new THREE.ConeGeometry(6, 14, 20), new THREE.MeshStandardMaterial({ color: '#dc2626', emissive: '#450a0a' }));
    pin.rotation.x = Math.PI;
    const px = route.to.floors ? route.to.x : last.x, pz = route.to.floors ? route.to.z : last.z;
    pin.position.set(px, (route.to.base ?? last.y) + (route.to.floors || 1) * FLOOR_H + 14, pz);
    this.routeGroup.add(start, pin);
    this.pin = pin;
    // 카메라 이동은 부르는 쪽(main.js fitPoints)에서 함 — 내 위치가 움직여 다시 그릴 때는 화면을 그대로 둠
  }

  clearRoute() { this.invalidate(); this.routeGroup.clear(); this.pin = null; this.showDoorsFor(this.focus.building ? [this.focus.building] : []); }

  // GPS 내 위치 표시: p = { x, z, acc(m), heading(도) } 또는 null
  setMyLocation(p) {
    if (!this.me) {
      const g = new THREE.Group();
      const dot = new THREE.Mesh(new THREE.SphereGeometry(5, 24, 16), new THREE.MeshStandardMaterial({ color: '#2563eb', emissive: '#1d4ed8', emissiveIntensity: 0.6 }));
      dot.position.y = 6;
      const ring = new THREE.Mesh(new THREE.RingGeometry(0.92, 1, 64), new THREE.MeshBasicMaterial({ color: '#3b82f6', transparent: true, opacity: 0.6, side: THREE.DoubleSide, depthWrite: false }));
      ring.rotation.x = -Math.PI / 2; ring.position.y = 0.6;
      const acc = new THREE.Mesh(new THREE.CircleGeometry(1, 64), new THREE.MeshBasicMaterial({ color: '#3b82f6', transparent: true, opacity: 0.15, depthWrite: false }));
      acc.rotation.x = -Math.PI / 2; acc.position.y = 0.5;
      const arrow = new THREE.Mesh(new THREE.ConeGeometry(3.5, 9, 3), new THREE.MeshBasicMaterial({ color: '#1d4ed8' }));
      arrow.rotation.x = -Math.PI / 2; arrow.position.y = 6; arrow.visible = false;
      const arrowHolder = new THREE.Group(); arrowHolder.add(arrow); arrow.position.z = -11;
      const el = document.createElement('div');
      el.className = 'label me';
      el.textContent = this.meText || '내 위치';
      const label = new CSS2DObject(el);
      label.position.y = 22;
      g.add(dot, ring, acc, arrowHolder, label);
      g.renderOrder = 10;
      this.scene.add(g);
      this.me = { g, ring, acc, arrow, arrowHolder, label };
    }
    const m = this.me;
    this.invalidate();
    m.g.visible = !!p;
    m.label.visible = !!p;
    if (!p) return;
    m.g.position.set(p.x, heightAt(p.x, p.z), p.z);
    const r = Math.max(4, Math.min(p.acc || 10, 150));
    m.acc.scale.setScalar(r);
    m.arrow.visible = Number.isFinite(p.heading);
    if (m.arrow.visible) m.arrowHolder.rotation.y = -THREE.MathUtils.degToRad(p.heading);
  }
  setMyLabel(text) { this.meText = text; if (this.me) this.me.label.element.textContent = text; }
  flyToXZ(x, z, dist = 420) {
    const tgt = new THREE.Vector3(x, heightAt(x, z), z);
    const off = new THREE.Vector3().subVectors(this.camera.position, this.controls.target).setLength(dist);
    this.anim = { t: 0, fromPos: this.camera.position.clone(), fromTgt: this.controls.target.clone(), toPos: tgt.clone().add(off), toTgt: tgt };
  }

  tick() {
    const dt = Math.min(this.clock.getDelta(), 0.1);
    // 주차장 이름표는 가까이 볼 때만 (멀리서는 너무 많아 다른 이름을 가림)
    const near = this.camera.position.distanceTo(this.controls.target) < 650;
    if (near !== this.parkShown) {
      this.parkShown = near;
      for (const l of this.extraLabels || []) if (l.userData.item.kind === 'p') l.visible = near;
    }
    if (this.anim) {
      this.invalidate();
      const a = this.anim;
      a.t = Math.min(1, a.t + dt / 0.9);
      const k = 1 - Math.pow(1 - a.t, 3);
      this.camera.position.lerpVectors(a.fromPos, a.toPos, k);
      this.controls.target.lerpVectors(a.fromTgt, a.toTgt, k);
      if (a.t >= 1) this.anim = null;
    }
    const lerpK = 1 - Math.pow(0.001, dt);
    for (const { floors } of this.buildings.values()) {
      for (const f of floors) {
        if (Math.abs(f.targetY - f.mesh.position.y) < 0.01 && Math.abs(f.targetOpacity - f.opacity) < 0.005) continue;
        f.mesh.position.y += (f.targetY - f.mesh.position.y) * lerpK;
        f.opacity += (f.targetOpacity - f.opacity) * lerpK;
        this.invalidate(true);
        const mats = Array.isArray(f.mesh.material) ? f.mesh.material : [f.mesh.material];
        for (const m of mats) { m.opacity = f.opacity; m.depthWrite = f.opacity > 0.9; }
      }
    }
    if (this.me?.g.visible) {
      this.mePulse = ((this.mePulse || 0) + dt * 0.8) % 1;
      this.me.ring.scale.setScalar(6 + this.mePulse * 22);
      this.me.ring.material.opacity = 0.7 * (1 - this.mePulse);
      if ((this.meFrame = (this.meFrame || 0) + 1) % 3 === 0) this.need = Math.max(this.need || 0, 1); // 깜박임만 있을 때는 3프레임에 한 번
    }
    const tg = this.controls.target;
    const cx = THREE.MathUtils.clamp(tg.x, -950, 950) - tg.x, cz = THREE.MathUtils.clamp(tg.z, -850, 650) - tg.z;
    if (cx || cz) { tg.x += cx; tg.z += cz; this.camera.position.x += cx; this.camera.position.z += cz; }
    if (this.controls.update() || cx || cz) this.invalidate();
    if (!this.need) return;
    this.need--;
    // 멀리서 전체를 볼 때 캠퍼스가 안개에 묻혀 뿌옇게 보이지 않도록 안개를 카메라 거리만큼 뒤로 밈
    const fog = this.scene.fog;
    fog.near = Math.max(2400, this.camera.position.distanceTo(tg) * 1.4);
    fog.far = fog.near + 2100;
    this.renderer.render(this.scene, this.camera);
    this.labels.render(this.scene, this.camera);
    this.onHeading?.(this.controls.getAzimuthalAngle());
    this.frame = (this.frame || 0) + 1;
    if (this.frame % 12 === 0 || this.need === 0) this.declutter();
  }

  // 겹치는 이름표 정리. 앞 순서가 자리를 먼저 차지하고, 겹치면 숨김
  // 강조한 강의실 → 정문 등 출입문 → 건물(큰 것부터) → 강의실 → 장소 → 주차장
  // 강의실은 숨기기 전에 번호만 짧게 보여 줌
  declutter() {
    if (!this.labelOrder) this.labelOrder = [...this.buildings.values()].filter((x) => x.label).sort((a, b) => b.b.area - a.b.area).map((x) => x.label);
    const kind = (k) => this.extraLabels.filter((l) => k(l.userData.item.kind));
    const rooms = [];
    this.planGroup.traverse((o) => { if (o.isCSS2DObject) rooms.push(o); });
    const rank = (o) => (o.element.classList.contains('hit') ? 0 : /lounge|core/.test(o.element.className) ? 1 : o.element.querySelector('b') ? 2 : 3);
    rooms.sort((a, b) => rank(a) - rank(b));
    const hit = rooms.filter((o) => rank(o) === 0);
    const list = [...hit, ...kind((k) => !k), ...this.labelOrder, ...rooms.slice(hit.length), ...kind((k) => k && k !== 'p'), ...kind((k) => k === 'p')];
    // 크기를 먼저 모두 읽고 나서 바꿈 (읽기·쓰기를 섞으면 느려짐)
    const seen = list.filter((o) => o.visible && o.element.style.display !== 'none').map((o) => ({ el: o.element, r: o.element.getBoundingClientRect(), room: rooms.includes(o) })).filter((x) => x.r.width);
    const placed = [];
    const free = (r) => !placed.some((p) => r.left < p.right + 2 && r.right > p.left - 2 && r.top < p.bottom + 2 && r.bottom > p.top - 2);
    const box = (cx, cy, [w, h]) => ({ left: cx - w / 2, right: cx + w / 2, top: cy - h / 2, bottom: cy + h / 2 });
    for (const { el, r, room } of seen) {
      let use = r, short = false;
      if (room && el.querySelector('b + span')) {
        if (!el._size) {
          const size = (on) => { el.classList.toggle('short', on); const q = el.getBoundingClientRect(); return [q.width, q.height]; };
          el._size = { short: size(true), full: size(false) };
        }
        const cx = (r.left + r.right) / 2, cy = (r.top + r.bottom) / 2;
        use = box(cx, cy, el._size.full);
        if (!free(use)) { short = true; use = box(cx, cy, el._size.short); }
        el.classList.toggle('short', short);
      }
      const ok = free(use);
      el.classList.toggle('hidden-overlap', !ok);
      if (ok) placed.push(use);
    }
  }
}
