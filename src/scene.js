import * as THREE from 'three';
import { MapControls } from 'three/examples/jsm/controls/MapControls.js';
import { CSS2DRenderer, CSS2DObject } from 'three/examples/jsm/renderers/CSS2DRenderer.js';
import { BUILDINGS, LANDMARKS, GATES, GROUND, GRID, roomsOf, BRIDGES } from './data.js';
import { nm, t } from './i18n.js';

const FLOOR_H = 3.8;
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

export class CampusScene {
  constructor(container, { onPick } = {}) {
    this.container = container;
    this.onPick = onPick;
    this.buildings = new Map();
    this.anim = null;
    this.focus = { building: null, floor: null };

    const r = (this.renderer = new THREE.WebGLRenderer({ antialias: true }));
    r.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    r.shadowMap.enabled = true;
    r.shadowMap.type = THREE.PCFSoftShadowMap;
    container.appendChild(r.domElement);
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
    c.maxDistance = 3200;
    c.screenSpacePanning = false;
    c.zoomToCursor = true;
    c.panSpeed = 1.2;
    c.touches = { ONE: THREE.TOUCH.PAN, TWO: THREE.TOUCH.DOLLY_ROTATE };
    c.addEventListener('start', () => (this.anim = null)); // 사용자가 움직이면 자동 카메라 이동 중단
    c.listenToKeyEvents(window);
    c.keyPanSpeed = 30;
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
    this.buildTrees();
    this.buildMarkers();
    this.routeGroup = new THREE.Group();
    this.planGroup = new THREE.Group();
    s.add(this.routeGroup, this.planGroup);

    this.bindPicking();
    new ResizeObserver(() => this.resize()).observe(container);
    this.resize();
    this.clock = new THREE.Clock();
    r.setAnimationLoop(() => this.tick());
  }

  buildGround() {
    const base = new THREE.Mesh(new THREE.PlaneGeometry(9000, 9000), new THREE.MeshStandardMaterial({ color: '#e6e9dd' }));
    base.rotation.x = -Math.PI / 2;
    base.position.y = -0.2;
    this.scene.add(base);
    const tex = new THREE.TextureLoader().load(import.meta.env.BASE_URL + 'campus/ground.jpg');
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 8;
    const g = new THREE.Mesh(new THREE.PlaneGeometry(GROUND.w, GROUND.h), new THREE.MeshStandardMaterial({ map: tex }));
    g.rotation.x = -Math.PI / 2;
    g.position.set(GROUND.cx, 0, GROUND.cz);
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
      // 성산홀처럼 저층부 위에 탑이 올라간 건물: 윗층은 윤곽을 중심 쪽으로 줄임
      const towerShape = b.podium < b.floors
        ? new THREE.Shape(b.poly.map(([x, z]) => new THREE.Vector2(b.x + (x - b.x) * b.towerScale, -(b.z + (z - b.z) * b.towerScale))))
        : shape;
      for (let i = 0; i < b.floors; i++) {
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
        el.innerHTML = `<span class="dot"></span><span class="txt"></span>`;
        el.addEventListener('click', (e) => { e.stopPropagation(); this.onPick?.(b.id); });
        label = new CSS2DObject(el);
        label.position.set(b.x, b.floors * FLOOR_H + 8, b.z);
        group.add(label);
      }
      this.scene.add(group);
      this.buildings.set(b.id, { b, group, floors, label });
    }
    this.refreshLabels();
    this.buildBridges();
  }

  // 공학관 구름다리: 두 끝점 사이 상자(유리 벽 + 지붕) + 기둥
  buildBridges() {
    const glass = new THREE.MeshStandardMaterial({ color: '#9cc7e6', transparent: true, opacity: 0.85, roughness: 0.3, metalness: 0.2 });
    const roof = new THREE.MeshStandardMaterial({ color: '#7d8894', roughness: 0.7 });
    const pillarMat = new THREE.MeshStandardMaterial({ color: '#b9bec4' });
    for (const br of BRIDGES) {
      const [ax, az] = br.a, [bx, bz] = br.b;
      const len = Math.hypot(bx - ax, bz - az), ang = Math.atan2(bx - ax, bz - az);
      const y0 = (br.floor - 1) * FLOOR_H, h = FLOOR_H - 0.6;
      const g = new THREE.Group();
      g.position.set((ax + bx) / 2, 0, (az + bz) / 2);
      g.rotation.y = ang;
      const body = new THREE.Mesh(new THREE.BoxGeometry(br.w, h, len), glass);
      body.position.y = y0 + h / 2;
      const top = new THREE.Mesh(new THREE.BoxGeometry(br.w + 0.6, 0.4, len), roof);
      top.position.y = y0 + h + 0.2;
      const floor = new THREE.Mesh(new THREE.BoxGeometry(br.w + 0.2, 0.5, len), roof);
      floor.position.y = y0 - 0.25;
      g.add(body, top, floor);
      const n = Math.max(1, Math.round(len / 14));
      for (let i = 1; i <= n; i++) {
        const t = i / (n + 1) - 0.5;
        const p = new THREE.Mesh(new THREE.BoxGeometry(0.7, y0 - 0.5, 0.7), pillarMat);
        p.position.set(0, (y0 - 0.5) / 2, t * len);
        g.add(p);
      }
      g.traverse((o) => { if (o.isMesh) { o.castShadow = o.receiveShadow = true; } });
      g.userData.bridge = br;
      this.scene.add(g);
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
      if (ok(X, Y)) spots.push([G.x0 + (X + rnd()) * G.cell, G.z0 + (Y + rnd()) * G.cell, 0.8 + rnd() * 0.8]);
    }
    const trunks = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.6, 0.8, 4, 6), new THREE.MeshStandardMaterial({ color: '#7c5a3a' }), spots.length);
    const leaves = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(4.5, 0), new THREE.MeshStandardMaterial({ color: '#4d8b3c', flatShading: true }), spots.length);
    const m = new THREE.Matrix4();
    spots.forEach(([x, z, s], i) => {
      m.makeScale(s, s, s).setPosition(x, 2 * s, z); trunks.setMatrixAt(i, m);
      m.makeScale(s, s * 1.1, s).setPosition(x, 6.5 * s, z); leaves.setMatrixAt(i, m);
    });
    leaves.castShadow = true;
    this.scene.add(trunks, leaves);
  }

  buildMarkers() {
    this.extraLabels = [];
    const add = (item, cls, y) => {
      const el = document.createElement('div');
      el.className = 'label ' + cls;
      const o = new CSS2DObject(el);
      o.position.set(item.x, y, item.z);
      o.userData.item = item;
      this.scene.add(o);
      this.extraLabels.push(o);
    };
    LANDMARKS.forEach((l) => add(l, 'landmark' + (l.kind === 'f' ? ' field' : ''), 4));
    GATES.forEach((g) => add(g, 'gate', 14));
    this.refreshLabels();
  }

  refreshLabels() {
    for (const { b, label } of this.buildings.values()) if (label) label.element.querySelector('.txt').textContent = nm(b);
    for (const l of this.extraLabels || []) l.element.textContent = nm(l.userData.item);
    if (this.focus.floor) this.setFocus(this.focus.building, this.focus.floor, false);
  }

  setLoungeLevels(levels) {
    const colors = ['#22c55e', '#f59e0b', '#ef4444'];
    for (const { b, label } of this.buildings.values()) {
      if (!label) continue;
      const lv = levels[b.id];
      const dot = label.element.querySelector('.dot');
      dot.style.display = lv === undefined ? 'none' : 'inline-block';
      if (lv !== undefined) dot.style.background = colors[lv];
    }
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

  // 키보드: 방향키=이동(MapControls 기본), WASD=이동, Q/E=회전, R/F=기울기, +/-=확대·축소
  bindKeys() {
    window.addEventListener('keydown', (e) => {
      if (/INPUT|SELECT|TEXTAREA/.test(document.activeElement?.tagName)) return;
      const k = e.key.toLowerCase();
      const move = { w: [0, -1], s: [0, 1], a: [-1, 0], d: [1, 0] }[k];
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
  }

  flyTo(target, distance, dir = new THREE.Vector3(0.45, 0.8, 1).normalize()) {
    const aspect = this.camera.aspect || 1;
    if (aspect < 1) distance *= Math.min(2, 1 / aspect) * 0.9;
    const to = target.clone().add(dir.clone().multiplyScalar(distance));
    this.anim = { t: 0, fromPos: this.camera.position.clone(), fromTgt: this.controls.target.clone(), toPos: to, toTgt: target.clone() };
  }

  goHome() {
    this.setFocus(null, null);
    const aspect = this.camera.aspect || 1;
    const pos = this.home.pos.clone();
    if (aspect < 1) pos.sub(this.home.target).multiplyScalar(1.6).add(this.home.target);
    this.anim = { t: 0, fromPos: this.camera.position.clone(), fromTgt: this.controls.target.clone(), toPos: pos, toTgt: this.home.target.clone() };
  }

  setFocus(buildingId, floor, move = true) {
    this.focus = { building: buildingId, floor };
    this.planGroup.clear();
    for (const [id, item] of this.buildings) {
      const sel = id === buildingId;
      item.floors.forEach((f, i) => {
        const n = item.b.field ? 0 : i + 1;
        f.mesh.visible = true;
        f.targetY = f.baseY;
        f.targetOpacity = !buildingId || sel ? 1 : 0.22;
        if (sel && floor && n) {
          if (n > floor) { f.targetY = f.baseY + LIFT; f.targetOpacity = 0.1; }
          else if (n < floor) f.targetOpacity = 0.55;
          else f.mesh.visible = false;
        }
      });
      if (item.label) {
        item.label.visible = !buildingId || sel;
        item.label.position.y = item.b.floors * FLOOR_H + 8 + (sel && floor && floor < item.b.floors ? LIFT : 0);
      }
    }
    if (!buildingId) return;
    const { b } = this.buildings.get(buildingId);
    if (floor) this.buildPlan(b, floor);
    if (move) {
      const y = floor ? (floor - 1) * FLOOR_H : (b.floors * FLOOR_H) / 2;
      const size = Math.max(b.rect.w, b.rect.d);
      this.flyTo(new THREE.Vector3(b.x, y, b.z), size * (floor ? 1.5 : 2.2) + 50);
    }
  }

  // 건물의 최소 외접 사각형(rect)을 기준으로 층 평면 생성 (강의실 배치는 예시)
  buildPlan(b, floor) {
    const root = new THREE.Group();
    root.position.set(b.rect.c[0], (floor - 1) * FLOOR_H, b.rect.c[1]);
    root.rotation.y = -THREE.MathUtils.degToRad(b.rect.a);
    this.planGroup.add(root);
    const along = b.rect.w >= b.rect.d;
    const L = Math.max(b.rect.w, b.rect.d), Sd = Math.min(b.rect.w, b.rect.d);
    const put = (mesh, l, s, y) => { mesh.position.set(along ? l : s, y, along ? s : l); if (!along) mesh.rotation.y = Math.PI / 2; root.add(mesh); return mesh; };
    const tag = (mesh, text, cls, dy) => {
      const el = document.createElement('div');
      el.className = 'label room ' + (cls || '');
      el.textContent = text;
      const o = new CSS2DObject(el);
      o.position.copy(mesh.position).add(new THREE.Vector3(0, dy, 0));
      root.add(o);
    };
    put(new THREE.Mesh(new THREE.BoxGeometry(L, 0.4, Sd), new THREE.MeshStandardMaterial({ color: '#f8fafc' })), 0, 0, 0.2);
    const corrW = Math.min(4, Sd * 0.3);
    put(new THREE.Mesh(new THREE.BoxGeometry(L - 2, 0.1, corrW), new THREE.MeshStandardMaterial({ color: '#e2e8f0' })), 0, 0, 0.45);
    const rooms = roomsOf(b, floor);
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

  showRoute(route, floor = 1) {
    this.clearRoute();
    const pts = route.pts.map(([x, z]) => new THREE.Vector3(x, 1.5, z));
    const last = pts[pts.length - 1];
    const path = new THREE.CurvePath();
    for (let i = 0; i < pts.length - 1; i++) if (pts[i].distanceTo(pts[i + 1]) > 0.01) path.add(new THREE.LineCurve3(pts[i], pts[i + 1]));
    if (floor > 1) path.add(new THREE.LineCurve3(last, last.clone().setY((floor - 1) * FLOOR_H + 1.5)));
    const tube = new THREE.Mesh(new THREE.TubeGeometry(path, Math.max(60, pts.length * 6), 2.2, 8, false), new THREE.MeshStandardMaterial({ color: '#ef4444', emissive: '#7f1d1d' }));
    this.routeGroup.add(tube);
    const start = new THREE.Mesh(new THREE.SphereGeometry(6, 20, 16), new THREE.MeshStandardMaterial({ color: '#22c55e', emissive: '#14532d' }));
    start.position.copy(pts[0]).setY(6);
    const pin = new THREE.Mesh(new THREE.ConeGeometry(6, 14, 20), new THREE.MeshStandardMaterial({ color: '#dc2626', emissive: '#450a0a' }));
    pin.rotation.x = Math.PI;
    pin.position.set(last.x, (route.to.floors || 1) * FLOOR_H + 14, last.z);
    this.walker = new THREE.Mesh(new THREE.SphereGeometry(3.5, 16, 12), new THREE.MeshStandardMaterial({ color: '#fde047', emissive: '#a16207' }));
    this.routeGroup.add(start, pin, this.walker);
    this.pin = pin;
    this.routePath = path;
    this.routeT = 0;
    const box = new THREE.Box3().setFromPoints(pts);
    this.flyTo(box.getCenter(new THREE.Vector3()), Math.max(220, box.getSize(new THREE.Vector3()).length() * 1.05));
  }

  clearRoute() { this.routeGroup.clear(); this.routePath = null; this.pin = null; }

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
    m.g.visible = !!p;
    m.label.visible = !!p;
    if (!p) return;
    m.g.position.set(p.x, 0, p.z);
    const r = Math.max(4, Math.min(p.acc || 10, 150));
    m.acc.scale.setScalar(r);
    m.arrow.visible = Number.isFinite(p.heading);
    if (m.arrow.visible) m.arrowHolder.rotation.y = -THREE.MathUtils.degToRad(p.heading);
  }
  setMyLabel(text) { this.meText = text; if (this.me) this.me.label.element.textContent = text; }
  flyToXZ(x, z, dist = 420) {
    const tgt = new THREE.Vector3(x, 0, z);
    const off = new THREE.Vector3().subVectors(this.camera.position, this.controls.target).setLength(dist);
    this.anim = { t: 0, fromPos: this.camera.position.clone(), fromTgt: this.controls.target.clone(), toPos: tgt.clone().add(off), toTgt: tgt };
  }

  tick() {
    const dt = Math.min(this.clock.getDelta(), 0.1);
    if (this.anim) {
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
        const mats = Array.isArray(f.mesh.material) ? f.mesh.material : [f.mesh.material];
        for (const m of mats) { m.opacity = f.opacity; m.depthWrite = f.opacity > 0.9; }
      }
    }
    if (this.routePath) {
      this.routeT = (this.routeT + dt * 0.12) % 1;
      const p = this.routePath.getPointAt(this.routeT);
      this.walker.position.set(p.x, p.y + 3, p.z);
      if (this.pin) this.pin.rotation.y += dt * 2;
    }
    if (this.me?.g.visible) {
      this.mePulse = ((this.mePulse || 0) + dt * 0.8) % 1;
      this.me.ring.scale.setScalar(6 + this.mePulse * 22);
      this.me.ring.material.opacity = 0.7 * (1 - this.mePulse);
    }
    const tg = this.controls.target;
    const cx = THREE.MathUtils.clamp(tg.x, -950, 950) - tg.x, cz = THREE.MathUtils.clamp(tg.z, -850, 650) - tg.z;
    if (cx || cz) { tg.x += cx; tg.z += cz; this.camera.position.x += cx; this.camera.position.z += cz; }
    this.controls.update();
    this.renderer.render(this.scene, this.camera);
    this.labels.render(this.scene, this.camera);
    if ((this.frame = (this.frame || 0) + 1) % 12 === 0) this.declutter();
  }

  // 겹치는 건물 라벨 숨기기 (큰 건물 라벨 우선)
  declutter() {
    if (!this.labelOrder) this.labelOrder = [...this.buildings.values()].filter((x) => x.label).sort((a, b) => b.b.area - a.b.area);
    const placed = [];
    for (const { label } of this.labelOrder) {
      const el = label.element;
      if (!label.visible || el.style.display === 'none') { el.classList.remove('hidden-overlap'); continue; }
      el.classList.remove('hidden-overlap');
      const r = el.getBoundingClientRect();
      if (!r.width) continue;
      if (placed.some((p) => r.left < p.right + 2 && r.right > p.left - 2 && r.top < p.bottom + 2 && r.bottom > p.top - 2)) el.classList.add('hidden-overlap');
      else placed.push(r);
    }
  }
}
