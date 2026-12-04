import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { CSS2DRenderer, CSS2DObject } from 'three/examples/jsm/renderers/CSS2DRenderer.js';
import { BUILDINGS, NODES, EDGES, roomsOf } from './data.js';
import { nm, t } from './i18n.js';

const FLOOR_H = 4;
const LIFT = 16; // 층 분리 시 위층을 들어 올리는 높이

// 창문 무늬 텍스처(한 층 = 창문 한 줄)
const winTexCache = new Map();
function windowTexture(repeat) {
  const key = Math.max(1, Math.round(repeat));
  if (winTexCache.has(key)) return winTexCache.get(key);
  let base = winTexCache.get('base');
  if (!base) {
    const c = document.createElement('canvas');
    c.width = 64; c.height = 64;
    const g = c.getContext('2d');
    g.fillStyle = '#ffffff'; g.fillRect(0, 0, 64, 64);
    g.fillStyle = '#5b6b80'; g.fillRect(10, 18, 44, 30);
    g.fillStyle = '#8fa6c2'; g.fillRect(12, 20, 19, 26); g.fillRect(33, 20, 19, 26);
    base = c; winTexCache.set('base', base);
  }
  const tex = new THREE.CanvasTexture(base);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.repeat.set(key, 1);
  tex.anisotropy = 4;
  winTexCache.set(key, tex);
  return tex;
}

function rand(seed) { let s = seed; return () => ((s = (s * 16807) % 2147483647) / 2147483647); }

export class CampusScene {
  constructor(container, { onPick } = {}) {
    this.container = container;
    this.onPick = onPick;
    this.buildings = new Map(); // id -> { group, floors: [{mesh, baseY, targetY, opacity}], label }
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
    s.fog = new THREE.Fog('#dbeafe', 900, 2000);

    this.camera = new THREE.PerspectiveCamera(45, 1, 1, 4000);
    this.home = { pos: new THREE.Vector3(320, 430, 560), target: new THREE.Vector3(0, 0, 10) };
    this.camera.position.copy(this.home.pos);

    const c = (this.controls = new OrbitControls(this.camera, r.domElement));
    c.target.copy(this.home.target);
    c.enableDamping = true;
    c.maxPolarAngle = 1.42;
    c.minDistance = 30;
    c.maxDistance = 1400;
    c.screenSpacePanning = false;
    c.touches = { ONE: THREE.TOUCH.ROTATE, TWO: THREE.TOUCH.DOLLY_PAN };

    s.add(new THREE.HemisphereLight('#eef6ff', '#6f8f5f', 1.3));
    const sun = new THREE.DirectionalLight('#ffffff', 2.0);
    sun.position.set(-260, 480, 300);
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    Object.assign(sun.shadow.camera, { left: -520, right: 520, top: 520, bottom: -520, near: 10, far: 1500 });
    sun.shadow.bias = -0.0005;
    s.add(sun);

    this.buildGround();
    this.buildPaths();
    this.buildBuildings();
    this.buildTrees();

    this.routeGroup = new THREE.Group();
    s.add(this.routeGroup);
    this.planGroup = new THREE.Group();
    s.add(this.planGroup);

    this.bindPicking();
    new ResizeObserver(() => this.resize()).observe(container);
    this.resize();
    this.clock = new THREE.Clock();
    r.setAnimationLoop(() => this.tick());
  }

  buildGround() {
    const ground = new THREE.Mesh(new THREE.CircleGeometry(2200, 64), new THREE.MeshStandardMaterial({ color: '#b9d3a5' }));
    ground.rotation.x = -Math.PI / 2;
    ground.receiveShadow = true;
    this.scene.add(ground);

    const shape = new THREE.Shape();
    const W = 380, H = 330, R = 60;
    shape.moveTo(-W + R, -H); shape.lineTo(W - R, -H); shape.quadraticCurveTo(W, -H, W, -H + R);
    shape.lineTo(W, H - R); shape.quadraticCurveTo(W, H, W - R, H); shape.lineTo(-W + R, H);
    shape.quadraticCurveTo(-W, H, -W, H - R); shape.lineTo(-W, -H + R); shape.quadraticCurveTo(-W, -H, -W + R, -H);
    const campus = new THREE.Mesh(new THREE.ShapeGeometry(shape), new THREE.MeshStandardMaterial({ color: '#cfe5bd' }));
    campus.rotation.x = -Math.PI / 2;
    campus.position.y = 0.02;
    campus.receiveShadow = true;
    this.scene.add(campus);

    const plaza = new THREE.Mesh(new THREE.CircleGeometry(34, 48), new THREE.MeshStandardMaterial({ color: '#e9e3d6' }));
    plaza.rotation.x = -Math.PI / 2;
    plaza.position.set(NODES.j_plaza.x, 0.08, NODES.j_plaza.z);
    plaza.receiveShadow = true;
    this.scene.add(plaza);
    const fountain = new THREE.Mesh(new THREE.CylinderGeometry(8, 9, 1.2, 32), new THREE.MeshStandardMaterial({ color: '#7dd3fc' }));
    fountain.position.set(NODES.j_plaza.x, 0.6, NODES.j_plaza.z);
    this.scene.add(fountain);

    // 운동장(추정 위치)
    const field = new THREE.Mesh(new THREE.PlaneGeometry(150, 90), new THREE.MeshStandardMaterial({ color: '#7fb069' }));
    field.rotation.x = -Math.PI / 2;
    field.position.set(-200, 0.06, 250);
    field.receiveShadow = true;
    this.scene.add(field);
    const track = new THREE.Mesh(new THREE.RingGeometry(52, 60, 48, 1), new THREE.MeshStandardMaterial({ color: '#c2410c' }));
    track.rotation.x = -Math.PI / 2;
    track.scale.set(1.45, 0.85, 1);
    track.position.set(-200, 0.07, 250);
    this.scene.add(track);
    this.gateLabels = [];
    for (const id of ['gate_main', 'gate_west', 'gate_east']) {
      const n = NODES[id];
      const gate = new THREE.Group();
      const pillarM = new THREE.MeshStandardMaterial({ color: '#334155' });
      for (const dx of [-12, 12]) {
        const p = new THREE.Mesh(new THREE.BoxGeometry(3, 12, 3), pillarM);
        p.position.set(dx, 6, 0); p.castShadow = true; gate.add(p);
      }
      const top = new THREE.Mesh(new THREE.BoxGeometry(30, 3, 4), new THREE.MeshStandardMaterial({ color: '#1e3a8a' }));
      top.position.y = 13; gate.add(top);
      gate.position.set(n.x, 0, n.z);
      if (id !== 'gate_main') gate.rotation.y = Math.PI / 2;
      this.scene.add(gate);
      const el = document.createElement('div');
      el.className = 'label gate';
      const lbl = new CSS2DObject(el);
      lbl.position.set(n.x, 20, n.z);
      lbl.userData.node = n;
      this.scene.add(lbl);
      this.gateLabels.push(lbl);
    }
  }

  buildPaths() {
    const road = new THREE.MeshStandardMaterial({ color: '#efe9dd' });
    const stairs = new THREE.MeshStandardMaterial({ color: '#cbb58f' });
    const roof = new THREE.MeshStandardMaterial({ color: '#94a3b8', transparent: true, opacity: 0.75 });
    for (const [a, b, o] of EDGES) {
      const A = NODES[a], B = NODES[b];
      const dx = B.x - A.x, dz = B.z - A.z, L = Math.hypot(dx, dz);
      const ang = Math.atan2(dx, dz);
      const bothBuildings = a.startsWith('b_') && b.startsWith('b_');
      const w = a.startsWith('gate') || b.startsWith('gate') ? 16 : bothBuildings ? 5 : 9;
      const m = new THREE.Mesh(new THREE.BoxGeometry(w, 0.2, L + w * 0.6), o.stairs ? stairs : road);
      m.position.set((A.x + B.x) / 2, 0.1, (A.z + B.z) / 2);
      m.rotation.y = ang;
      m.receiveShadow = true;
      this.scene.add(m);
      if (o.covered) {
        const rf = new THREE.Mesh(new THREE.BoxGeometry(w + 2, 0.4, L), roof);
        rf.position.set((A.x + B.x) / 2, 4.5, (A.z + B.z) / 2);
        rf.rotation.y = ang;
        rf.castShadow = true;
        this.scene.add(rf);
      }
    }
  }

  buildBuildings() {
    for (const b of BUILDINGS) {
      const group = new THREE.Group();
      group.position.set(b.x, 0, b.z);
      const floors = [];
      const col = new THREE.Color(b.color);
      const wallCol = col.clone().lerp(new THREE.Color('#ffffff'), 0.55);
      for (let i = 0; i < b.floors; i++) {
        const geo = new THREE.BoxGeometry(b.w, FLOOR_H - 0.25, b.d);
        const side = (rep) => new THREE.MeshStandardMaterial({ color: wallCol, map: windowTexture(rep), transparent: true, roughness: 0.8 });
        const isTop = i === b.floors - 1;
        const top = new THREE.MeshStandardMaterial({ color: isTop ? col : wallCol, transparent: true, roughness: 0.9 });
        const mats = [side(b.d / 6), side(b.d / 6), top, top, side(b.w / 6), side(b.w / 6)];
        const mesh = new THREE.Mesh(geo, mats);
        const baseY = i * FLOOR_H + FLOOR_H / 2;
        mesh.position.y = baseY;
        mesh.castShadow = mesh.receiveShadow = true;
        mesh.userData.buildingId = b.id;
        group.add(mesh);
        floors.push({ mesh, baseY, targetY: baseY, opacity: 1, targetOpacity: 1 });
      }
      // 옥상 띠
      const cap = new THREE.Mesh(new THREE.BoxGeometry(b.w + 1, 0.8, b.d + 1), new THREE.MeshStandardMaterial({ color: col, transparent: true }));
      cap.position.y = b.floors * FLOOR_H + 0.2;
      cap.userData.buildingId = b.id;
      group.add(cap);
      floors.cap = cap;

      const el = document.createElement('div');
      el.className = 'label building';
      el.innerHTML = `<span class="dot" data-lounge="${b.id}"></span><span class="txt"></span>`;
      el.addEventListener('click', (e) => { e.stopPropagation(); this.onPick?.(b.id); });
      const label = new CSS2DObject(el);
      label.position.set(0, b.floors * FLOOR_H + 8, 0);
      group.add(label);

      this.scene.add(group);
      this.buildings.set(b.id, { b, group, floors, label });
    }
    this.refreshLabels();
  }

  buildTrees() {
    const rnd = rand(42);
    const trunkG = new THREE.CylinderGeometry(0.6, 0.8, 4, 6);
    const leafG = new THREE.IcosahedronGeometry(4.5, 0);
    const trunkM = new THREE.MeshStandardMaterial({ color: '#7c5a3a' });
    const leafM = new THREE.MeshStandardMaterial({ color: '#4d8b3c', flatShading: true });
    const spots = [];
    let tries = 0;
    while (spots.length < 220 && tries++ < 6000) {
      const x = (rnd() - 0.5) * 740, z = (rnd() - 0.5) * 640;
      const nearB = BUILDINGS.some((b) => Math.abs(x - b.x) < b.w / 2 + 10 && Math.abs(z - b.z) < b.d / 2 + 12);
      const nearN = Object.values(NODES).some((n) => Math.hypot(n.x - x, n.z - z) < 22);
      const nearE = EDGES.some(([a, b]) => distSeg(x, z, NODES[a], NODES[b]) < 11);
      const inField = Math.abs(x + 200) < 95 && Math.abs(z - 250) < 55;
      if (!nearB && !nearN && !nearE && !inField) spots.push([x, z, 0.7 + rnd() * 0.6]);
    }
    const trunks = new THREE.InstancedMesh(trunkG, trunkM, spots.length);
    const leaves = new THREE.InstancedMesh(leafG, leafM, spots.length);
    const m = new THREE.Matrix4();
    spots.forEach(([x, z, s], i) => {
      m.makeScale(s, s, s).setPosition(x, 2 * s, z); trunks.setMatrixAt(i, m);
      m.makeScale(s, s * 1.1, s).setPosition(x, 6.5 * s, z); leaves.setMatrixAt(i, m);
    });
    leaves.castShadow = true;
    this.scene.add(trunks, leaves);
  }

  refreshLabels() {
    for (const { b, label } of this.buildings.values()) label.element.querySelector('.txt').textContent = nm(b);
    for (const l of this.gateLabels) l.element.textContent = nm(l.userData.node);
    if (this.focus.floor) this.setFocus(this.focus.building, this.focus.floor, false);
  }

  setLoungeLevels(levels) {
    const colors = ['#22c55e', '#f59e0b', '#ef4444'];
    for (const { b, label } of this.buildings.values()) {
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

  resize() {
    const w = this.container.clientWidth, h = this.container.clientHeight;
    if (!w || !h) return;
    this.renderer.setSize(w, h);
    this.labels.setSize(w, h);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  }

  flyTo(target, distance, dir = new THREE.Vector3(0.55, 0.75, 1).normalize()) {
    // 세로로 긴 화면(모바일)에서는 더 멀리서 보도록 보정
    const aspect = this.camera.aspect || 1;
    if (aspect < 1) distance *= Math.min(2, 1 / aspect) * 0.9;
    const to = target.clone().add(dir.clone().multiplyScalar(distance));
    this.anim = { t: 0, fromPos: this.camera.position.clone(), fromTgt: this.controls.target.clone(), toPos: to, toTgt: target.clone() };
  }

  goHome() {
    this.setFocus(null, null);
    this.anim = { t: 0, fromPos: this.camera.position.clone(), fromTgt: this.controls.target.clone(), toPos: this.home.pos.clone(), toTgt: this.home.target.clone() };
  }

  // 건물/층 포커스: 다른 건물은 흐리게, 선택 층 위로는 들어 올려 층별 분리
  setFocus(buildingId, floor, move = true) {
    this.focus = { building: buildingId, floor };
    this.planGroup.clear();
    for (const [id, item] of this.buildings) {
      const sel = id === buildingId;
      item.floors.forEach((f, i) => {
        const n = i + 1;
        f.mesh.visible = true;
        f.targetY = f.baseY;
        f.targetOpacity = !buildingId || sel ? 1 : 0.18;
        if (sel && floor) {
          if (n > floor) { f.targetY = f.baseY + LIFT; f.targetOpacity = 0.12; }
          else if (n < floor) f.targetOpacity = 0.55;
          else f.mesh.visible = false;
        }
      });
      const cap = item.floors.cap;
      cap.visible = true;
      cap.userData.targetOpacity = !buildingId || sel ? 1 : 0.18;
      cap.userData.targetY = item.b.floors * FLOOR_H + 0.2 + (sel && floor && floor < item.b.floors ? LIFT : 0);
      if (sel && floor) cap.userData.targetOpacity = 0.12;
      item.label.visible = !buildingId || sel;
      item.label.position.y = item.b.floors * FLOOR_H + 8 + (sel && floor && floor < item.b.floors ? LIFT : 0);
    }
    if (!buildingId) return;
    const { b } = this.buildings.get(buildingId);
    if (floor) this.buildPlan(b, floor);
    if (move) {
      const y = floor ? (floor - 1) * FLOOR_H : (b.floors * FLOOR_H) / 2;
      this.flyTo(new THREE.Vector3(b.x, y, b.z), Math.max(b.w, b.d) * (floor ? 1.6 : 2.4) + 40);
    }
  }

  buildPlan(b, floor) {
    const g = this.planGroup;
    const y0 = (floor - 1) * FLOOR_H;
    const along = b.w >= b.d; // 복도 방향
    const L = along ? b.w : b.d, S = along ? b.d : b.w;
    const put = (mesh, l, s, y) => { mesh.position.set(b.x + (along ? l : s), y0 + y, b.z + (along ? s : l)); if (!along) mesh.rotation.y = Math.PI / 2; g.add(mesh); };
    const slab = new THREE.Mesh(new THREE.BoxGeometry(L, 0.4, S), new THREE.MeshStandardMaterial({ color: '#f8fafc' }));
    put(slab, 0, 0, 0.2);
    const corr = new THREE.Mesh(new THREE.BoxGeometry(L - 2, 0.1, 4), new THREE.MeshStandardMaterial({ color: '#e2e8f0' }));
    put(corr, 0, 0, 0.45);

    const rooms = roomsOf(b, floor);
    const core = 7;
    const usable = L - core * 2 - 2;
    const rowA = Math.ceil(rooms.length / 2), rowB = rooms.length - rowA;
    const depth = (S - 4) / 2 - 1;
    const wallM = new THREE.MeshStandardMaterial({ color: '#cbd5e1' });
    const loungeM = new THREE.MeshStandardMaterial({ color: '#fdba74' });
    const mk = (label, l, s, len, mat, cls) => {
      const m = new THREE.Mesh(new THREE.BoxGeometry(len - 0.8, 2.6, depth), mat);
      m.castShadow = true;
      put(m, l, s, 1.7);
      const el = document.createElement('div');
      el.className = 'label room ' + (cls || '');
      el.textContent = label;
      const o = new CSS2DObject(el);
      o.position.copy(m.position).add(new THREE.Vector3(0, 2.5, 0));
      g.add(o);
    };
    let idx = 0;
    const lounge = floor === b.lounge;
    for (const [count, side] of [[rowA, -1], [rowB, 1]]) {
      const len = usable / count;
      for (let i = 0; i < count; i++) {
        const l = -usable / 2 + len * (i + 0.5);
        const s = side * (2 + depth / 2 + 0.5);
        const isLounge = lounge && side === 1 && i === 0;
        mk(isLounge ? `☕ ${t('lounge')}` : rooms[idx], l, s, len, isLounge ? loungeM : wallM, isLounge ? 'lounge' : '');
        idx++;
      }
    }
    const coreBox = (l, color, text) => {
      const m = new THREE.Mesh(new THREE.BoxGeometry(core - 1, 3, S - 2), new THREE.MeshStandardMaterial({ color }));
      put(m, l, 0, 1.9);
      const el = document.createElement('div');
      el.className = 'label room core';
      el.textContent = text;
      const o = new CSS2DObject(el);
      o.position.copy(m.position).add(new THREE.Vector3(0, 3, 0));
      g.add(o);
    };
    coreBox(-L / 2 + core / 2 + 1, '#94a3b8', `🪜 ${t('stairs')}`);
    if (b.elevator) coreBox(L / 2 - core / 2 - 1, '#60a5fa', `🛗 ${t('elev')}`);
  }

  showRoute(route, floor = 1) {
    this.clearRoute();
    const pts = route.path.map((id) => new THREE.Vector3(NODES[id].x, 1.5, NODES[id].z));
    const last = pts[pts.length - 1];
    const path = new THREE.CurvePath();
    for (let i = 0; i < pts.length - 1; i++) path.add(new THREE.LineCurve3(pts[i], pts[i + 1]));
    if (floor > 1) path.add(new THREE.LineCurve3(last, last.clone().setY((floor - 1) * FLOOR_H + 1.5)));
    const segs = Math.max(40, pts.length * 30);
    const tube = new THREE.Mesh(new THREE.TubeGeometry(path, segs, 1.6, 8, false), new THREE.MeshStandardMaterial({ color: '#ef4444', emissive: '#7f1d1d' }));
    this.routeGroup.add(tube);
    const start = new THREE.Mesh(new THREE.SphereGeometry(4, 20, 16), new THREE.MeshStandardMaterial({ color: '#22c55e', emissive: '#14532d' }));
    start.position.copy(pts[0]).setY(4);
    const endY = (floor - 1) * FLOOR_H + 1.5;
    const pin = new THREE.Mesh(new THREE.ConeGeometry(4, 10, 20), new THREE.MeshStandardMaterial({ color: '#dc2626', emissive: '#450a0a' }));
    pin.rotation.x = Math.PI;
    pin.position.set(last.x, endY + 12, last.z);
    this.routeGroup.add(start, pin);
    this.pin = pin;
    this.walker = new THREE.Mesh(new THREE.SphereGeometry(2.6, 16, 12), new THREE.MeshStandardMaterial({ color: '#fde047', emissive: '#a16207' }));
    this.routeGroup.add(this.walker);
    this.routePath = path;
    this.routeT = 0;

    const box = new THREE.Box3().setFromPoints(pts);
    const c = box.getCenter(new THREE.Vector3());
    const size = box.getSize(new THREE.Vector3()).length();
    this.flyTo(c, Math.max(140, size * 1.1));
  }

  clearRoute() {
    this.routeGroup.clear();
    this.routePath = null;
    this.pin = null;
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
        f.mesh.position.y += (f.targetY - f.mesh.position.y) * lerpK;
        f.opacity += (f.targetOpacity - f.opacity) * lerpK;
        for (const m of f.mesh.material) { m.opacity = f.opacity; m.depthWrite = f.opacity > 0.9; }
      }
      const cap = floors.cap;
      if (cap.userData.targetY !== undefined) {
        cap.position.y += (cap.userData.targetY - cap.position.y) * lerpK;
        cap.material.opacity += (cap.userData.targetOpacity - cap.material.opacity) * lerpK;
        cap.material.depthWrite = cap.material.opacity > 0.9;
      }
    }
    if (this.routePath) {
      this.routeT = (this.routeT + dt * 0.18) % 1;
      this.walker.position.copy(this.routePath.getPointAt(this.routeT)).setY(this.walker.position.y);
      this.walker.position.y = this.routePath.getPointAt(this.routeT).y + 2.5;
      if (this.pin) this.pin.rotation.y += dt * 2;
    }
    this.controls.update();
    this.renderer.render(this.scene, this.camera);
    this.labels.render(this.scene, this.camera);
  }
}

function distSeg(x, z, A, B) {
  const vx = B.x - A.x, vz = B.z - A.z;
  const t = Math.max(0, Math.min(1, ((x - A.x) * vx + (z - A.z) * vz) / (vx * vx + vz * vz)));
  return Math.hypot(x - (A.x + vx * t), z - (A.z + vz * t));
}
