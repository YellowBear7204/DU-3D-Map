import './style.css';
import { CAMPUS, COLLEGES, BUILDINGS, GATES, ME, toLocal, inCampus, distToBoundary, roomsOf, floorOfRoom, planOf } from './data.js';
import { t, nm, getLang, setLang } from './i18n.js';
import { findRoute, placeOf } from './route.js';
import { CampusScene } from './scene.js';

const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const isNarrow = () => window.innerWidth <= 820 || document.body.classList.contains('force-mobile');
const byId = (id) => BUILDINGS.find((b) => b.id === id);
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const store = {
  get: (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } },
  set: (k, v) => localStorage.setItem(k, JSON.stringify(v)),
};

const state = { college: '', building: '', floor: 0 };
const scene = new CampusScene($('#three'), { onPick: (id) => selectBuilding(id, 0, true) });

// ---------- 공통 ----------
function opt(value, label, sel) { return `<option value="${esc(value)}"${sel ? ' selected' : ''}>${esc(label)}</option>`; }
const NAMED = BUILDINGS.filter((b) => b.named && !b.field);
function buildingOptions(sel, withGates = false) {
  let h = '';
  // '내 위치'는 GPS가 아직 안 켜져 있어도 항상 맨 위에 둠 (길찾기 출발 기본값)
  if (withGates) h += opt('me', `📍 ${nm(ME)}`, sel === 'me');
  if (withGates) h += GATES.map((g) => opt(g.id, nm(g), sel === g.id)).join('');
  return h + NAMED.map((b) => opt(b.id, nm(b), sel === b.id)).join('');
}
function floorOptions(b, sel, withAll) {
  let h = withAll ? opt(0, t('allFloors'), !sel) : '';
  for (let f = 1; f <= (b?.floors || 1); f++) h += opt(f, `${f}${t('floorUnit')}`, sel === f);
  return h;
}

function applyI18n() {
  document.documentElement.lang = getLang();
  document.title = t('appTitle');
  $$('[data-i18n]').forEach((el) => (el.textContent = t(el.dataset.i18n)));
  $$('[data-i18n-ph]').forEach((el) => (el.placeholder = t(el.dataset.i18nPh)));
  $('#langBtn').textContent = getLang() === 'ko' ? 'EN' : '한국어';
  $('#campusName').textContent = nm(CAMPUS.name);
  $('#campusAddr').textContent = nm(CAMPUS.address);
  $('#navHint').textContent = matchMedia('(pointer: coarse)').matches ? t('navHintTouch') : t('navHintMouse');
  scene.setMyLabel(t('me'));
  scene.setDoorText({ in: t('doorIn'), out: t('doorOut') });
  $('#gpsBtn').title = t('gpsBtn');
  $('#gpsMsg .stop').title = t('gpsStop');
  if (gps.msgKey) gpsMsg(gps.msgKey, gps.msgN);
  renderExplore();
  renderRouteForm();
  if (routeState.lastMsg) routeMsg(routeState.lastMsg, routeState.lastMsgN);
  scene.refreshLabels();
}

// ---------- 탭 / 패널 ----------
function showTab(name) {
  $$('.tabs button').forEach((b) => b.classList.toggle('on', b.dataset.tab === name));
  $$('[data-pane]').forEach((p) => (p.hidden = p.dataset.pane !== name));
  $('#panel').classList.add('open');
}
$$('.tabs button').forEach((b) => b.addEventListener('click', () => showTab(b.dataset.tab)));
$('#grab').addEventListener('click', () => $('#panel').classList.toggle('open'));

// ---------- ① 대학 → ② 건물 → ③ 층 ----------
function renderExplore() {
  const cSel = $('#selCollege'), bSel = $('#selBuilding'), fSel = $('#selFloor');
  cSel.innerHTML = opt('', t('all'), !state.college) + COLLEGES.map((c) => opt(c.id, nm(c), state.college === c.id)).join('');
  const list = BUILDINGS.filter((b) => !b.part && (state.college ? b.college === state.college : b.named));
  bSel.innerHTML = opt('', t('choose'), !state.building) + list.map((b) => opt(b.id, nm(b), state.building === b.id)).join('');
  const b = byId(state.building);
  fSel.innerHTML = floorOptions(b, state.floor, true);
  fSel.disabled = !b;
  const card = $('#buildingCard');
  if (!b) { card.hidden = true; return; }
  card.hidden = false;
  const college = COLLEGES.find((c) => c.id === b.college);
  const rooms = state.floor ? roomsOf(b, state.floor) : [];
  if (!b.named || b.field) {
    card.innerHTML = `<h3>${esc(nm(b))}</h3><p class="muted">${esc(nm(college))}</p>
      <p class="muted">${b.field ? t('fieldNote') : t('unnamedNote')}</p>
      <dl><dt>${t('area')}</dt><dd>${Math.round(b.area || 0).toLocaleString()} m²</dd>${b.field ? '' : `<dt>${t('floors')}</dt><dd>${b.floors}${t('floorUnit')} <span class="est">${t(b.floorsChecked ? 'rvChecked' : 'estimate')}</span></dd>`}</dl>`;
    return;
  }
  card.innerHTML = `
    <h3>${esc(nm(b))} <span class="est">${t('estimate')}</span></h3>
    <p class="muted">${esc(nm(college))}</p>
    <dl>
      <dt>${t('floors')}</dt><dd>${b.floors}${t('floorUnit')} <span class="est">${t(b.floorsFromVR ? 'floorsVR' : b.floorsFromRooms ? 'floorsRooms' : b.floorsChecked ? 'rvChecked' : 'estimate')}</span></dd>
      <dt>${t('shape')}</dt><dd>${t(b.parts ? 'shapeRV' : 'shapeTop')} <span class="est">${t(b.parts ? 'rvChecked2' : 'estimate')}</span></dd>
      <dt>${t('elevator')}</dt><dd>${b.elevator ? t('yes') : t('no')} <span class="est">${t('estimate')}</span></dd>
      <dt>${t('area')}</dt><dd>${Math.round(b.area || 0).toLocaleString()} m²</dd>
      ${b.doors.length ? `<dt>${t('doorsTitle')}</dt><dd>${t('doorIn')} ${b.doors.filter((d) => d.t === 'in').length} · ${t('doorOut')} ${b.doors.filter((d) => d.t === 'out').length} <span class="est">${t(b.doors.every((d) => d.checked) ? 'doorChecked' : 'doorEst')}</span></dd>` : ''}
    </dl>
    ${b.doors.length ? `<p class="muted small">${t('doorsNote')}</p>` : ''}
    ${b.facilities ? `<p class="muted">${t('facilities')} <span class="est">${t('vrSrc')}</span></p><p class="facil">${b.facilities.map(esc).join(' · ')}</p>` : ''}
    ${rooms.length ? `<p class="muted">${t('rooms')} · ${state.floor}${t('floorUnit')} <span class="est">${t(planOf(b, state.floor) ? 'roomsPlan' : b.realRooms ? 'roomsReal' : 'estimate')}</span></p><div class="chips">${rooms.map((r) => `<button class="chip" data-room="${r}">${r}</button>`).join('')}</div>` : ''}
    <div class="row"><button class="primary" id="routeHere">${t('routeHere')}</button></div>`;
  $('#routeHere').onclick = () => { routeState.to = b.id; routeState.floor = state.floor || 1; renderRouteForm(); showTab('route'); runRoute(); };
  $$('.chip', card).forEach((c) => (c.onclick = () => { routeState.to = b.id; routeState.floor = state.floor; renderRouteForm(); showTab('route'); runRoute(); }));
}
function selectBuilding(id, floor = 0, fromScene = false) {
  const b = byId(id);
  state.building = id;
  state.floor = floor;
  if (b && ((state.college && state.college !== b.college) || !b.named)) state.college = b.college;
  renderExplore();
  if (fromScene || b) showTab('explore'); // 패널을 먼저 펼쳐야 카메라가 패널 위쪽에 건물을 맞춤
  scene.setFocus(id || null, floor || null);
}
$('#selCollege').addEventListener('change', (e) => { state.college = e.target.value; state.building = ''; state.floor = 0; renderExplore(); scene.setFocus(null, null); });
$('#selBuilding').addEventListener('change', (e) => selectBuilding(e.target.value, 0));
$('#selFloor').addEventListener('change', (e) => selectBuilding(state.building, +e.target.value));
// 이동 버튼 (누르고 있으면 계속)
const NAV = { zin: () => scene.zoom(0.85), zout: () => scene.zoom(1.18), rl: () => scene.rotate(0.08), rr: () => scene.rotate(-0.08), tup: () => scene.tilt(-0.06), tdn: () => scene.tilt(0.06), top: () => scene.topView() };
$$('[data-nav]').forEach((b) => {
  let timer;
  const stop = () => clearInterval(timer);
  b.addEventListener('pointerdown', (e) => { e.preventDefault(); const f = NAV[b.dataset.nav]; f(); if (b.dataset.nav !== 'top') timer = setInterval(f, 60); });
  ['pointerup', 'pointerleave', 'pointercancel'].forEach((ev) => b.addEventListener(ev, stop));
});
// 모바일 하단 패널(접힌 상태)이 가리는 높이만큼 비워 두고 캠퍼스 전체를 맞춤
// (애니메이션 중에도 맞도록 위치 대신 크기로 계산: 펼침=패널 높이, 접힘=손잡이+탭 높이)
scene.insetFn = () => homeInset();
const homeInset = () => (!isNarrow() ? 0 : $('#panel').classList.contains('open') ? $('#panel').offsetHeight : $('#grab').offsetHeight + $('.tabs').offsetHeight);
$('#homeBtn').addEventListener('click', () => { state.building = ''; state.floor = 0; renderExplore(); clearRouteView(); scene.goHome(homeInset()); });

// ---------- GPS 내 위치 ----------
const gps = { watch: null, first: true, msgKey: '', msgN: '', last: null };
function gpsMsg(key, n = '') {
  gps.msgKey = key; gps.msgN = n;
  $('#gpsMsg').hidden = !key;
  if (key) $('#gpsMsg .txt').textContent = t(key).replace('{n}', n);
}
function gpsStop() {
  if (gps.watch !== null) navigator.geolocation.clearWatch(gps.watch);
  gps.watch = null;
  ME.x = ME.z = null;
  gps.last = null;
  scene.setMyLocation(null);
  $('#gpsBtn').classList.remove('on');
  gpsMsg('');
  if (routeState.from === 'me' && (route.active || route.waiting)) clearRouteView();
}
function gpsStart() {
  if (gps.watch !== null) return true;
  if (!('geolocation' in navigator)) { gpsMsg('gpsNone'); return false; }
  gps.first = true;
  $('#gpsBtn').classList.add('on');
  gpsMsg('gpsFinding');
  gps.watch = navigator.geolocation.watchPosition(onGps, onGpsErr, { enableHighAccuracy: true, maximumAge: 5000, timeout: 20000 });
  return true;
}
function onGps(pos) {
  const { latitude, longitude, accuracy, heading } = pos.coords;
  const p = toLocal(latitude, longitude);
  const had = ME.x != null;
  const away = inCampus(p.x, p.z) ? 0 : distToBoundary(p.x, p.z);
  gps.last = { ...p, away };
  if (away <= 50) {
    ME.x = p.x; ME.z = p.z;
    scene.setMyLocation({ ...p, acc: accuracy, heading: heading ?? NaN });
    gpsMsg('gpsOn', Math.round(accuracy));
    if (gps.first) { gps.first = false; if (!route.waiting && !route.active) scene.flyToXZ(p.x, p.z); }
  } else {
    ME.x = ME.z = null;
    scene.setMyLocation(null);
    gpsMsg('gpsOutside', away >= 1000 ? `${(away / 1000).toFixed(1)}km` : `${Math.round(away)}m`);
  }
  // '내 위치'에서 출발하는 길찾기: 위치를 처음 받으면 바로 경로를 그리고, 10m 넘게 움직이면 다시 그림
  if (routeState.from === 'me') {
    if (route.waiting) runRoute();
    else if (route.active && (had !== (ME.x != null) || (ME.x != null && (!route.at || Math.hypot(p.x - route.at.x, p.z - route.at.z) > 10)))) runRoute(true);
  }
}
function onGpsErr(err) {
  const waiting = route.waiting;
  if (err.code === 1) { gpsStop(); gpsMsg('gpsDenied'); }
  else if (err.code === 3) gpsMsg('gpsTimeout');
  else gpsMsg('gpsUnavailable');
  if (waiting && err.code !== 3) { route.waiting = false; routeMsg(err.code === 1 ? 'rMeDenied' : 'rMeUnavailable'); }
}
$('#gpsBtn').addEventListener('click', () => {
  if (gps.watch !== null) { if (ME.x != null) scene.flyToXZ(ME.x, ME.z); return; }
  gpsStart();
});
$('#gpsMsg .stop').addEventListener('click', gpsStop);

// ---------- 길찾기 ----------
const routeState = store.get('du_route2', { to: NAMED.find((b) => b.ko === '공학5관')?.id ?? NAMED[0].id, floor: 1, barrier: false, rain: false, fast: false });
routeState.from = 'me'; // 앱을 열 때마다 출발은 '내 위치'
if (!placeOf(routeState.to)) routeState.to = NAMED[0].id;
const route = { active: false, waiting: false, at: null };
function routeMsg(key, n = '') {
  routeState.lastMsg = key; routeState.lastMsgN = n;
  $('#routeResult').innerHTML = key ? `<p class="${key === 'rMeFinding' ? 'muted' : 'warn'}">${esc(t(key).replace('{n}', n))}</p>` : '';
}
function clearRouteView() {
  route.active = route.waiting = false;
  routeState.lastMsg = '';
  scene.clearRoute();
  hideRouteBar();
  $('#routeResult').innerHTML = '';
}
// 캠퍼스 밖이면 내 위치에서 가장 가까운 출입구부터 안내
function nearestGate(p) {
  let best = GATES[0], d = Infinity;
  for (const g of GATES) { const k = Math.hypot(g.x - p.x, g.z - p.z); if (k < d) { d = k; best = g; } }
  return best;
}
function renderRouteForm() {
  $('#rFrom').innerHTML = buildingOptions(routeState.from, true);
  $('#rTo').innerHTML = buildingOptions(routeState.to);
  const b = byId(routeState.to);
  if (b && routeState.floor > b.floors) routeState.floor = 1;
  $('#rFloor').innerHTML = floorOptions(b, routeState.floor, false);
  $('#rBarrier').checked = routeState.barrier;
  $('#rRain').checked = routeState.rain;
  $('#rFast').checked = !!routeState.fast;
}
function readRouteForm() {
  routeState.from = $('#rFrom').value;
  routeState.to = $('#rTo').value;
  routeState.floor = +$('#rFloor').value || 1;
  routeState.barrier = $('#rBarrier').checked;
  routeState.rain = $('#rRain').checked;
  routeState.fast = $('#rFast').checked;
  const { to, floor, barrier, rain, fast } = routeState;
  store.set('du_route2', { to, floor, barrier, rain, fast }); // 출발지는 저장하지 않음 (다음에 열면 다시 '내 위치')
}
// quiet: GPS가 움직여서 다시 그릴 때 (카메라는 그대로)
function runRoute(quiet = false) {
  routeState.lastMsg = '';
  let from = routeState.from, outsideGate = null;
  if (from === 'me' && ME.x == null) {
    if (gps.last && gps.last.away > 50) { outsideGate = nearestGate(gps.last); from = outsideGate.id; }
    else {
      // 아직 위치를 모름: GPS를 켜고 첫 위치가 오면 onGps에서 다시 부름
      route.active = false;
      scene.clearRoute(); hideRouteBar();
      if (!gpsStart()) { routeMsg('rMeUnavailable'); return null; }
      route.waiting = true;
      routeMsg('rMeFinding');
      return null;
    }
  }
  const r = findRoute(from, routeState.to, { barrierFree: routeState.barrier, rain: routeState.rain, floor: routeState.floor, fast: routeState.fast });
  const out = $('#routeResult');
  route.waiting = false;
  if (!r) { route.active = false; out.innerHTML = `<p class="warn">${t('noRoute')}</p>`; scene.clearRoute(); hideRouteBar(); return null; }
  route.active = true;
  route.at = routeState.from === 'me' && ME.x != null ? { x: ME.x, z: ME.z } : null;
  const floor = r.noElevator ? 1 : routeState.floor;
  if (!quiet) scene.setFocus(routeState.to, floor > 1 ? floor : null, false);
  scene.showRoute(r, floor);
  scene.showDoorsFor([r.fromB?.id || r.from.id, r.to.id], [r.fromDoor?.id, r.toDoor?.id]);
  if (!quiet) scene.fitPoints(r.pts, homeInset());
  // 출입구 이름: '공학5관 입구' / '출구', 추정이면 표시
  const dn = (b, d) => `${esc(nm(b))} ${t(d.t === 'in' ? 'doorIn' : 'doorOut')}${d.checked ? '' : ` <span class="est">${t('doorEst')}</span>`}`;
  const fromTxt = r.fromDoor ? (r.from.id === 'me' ? `${esc(nm(r.from))} → ${dn(r.fromB, r.fromDoor)}` : dn(r.from, r.fromDoor)) : esc(nm(r.from));
  const steps = `${fromTxt} → ${r.toDoor ? dn(r.to, r.toDoor) : esc(nm(r.to))}`;
  const away = outsideGate ? gps.last.away : 0;
  showRouteBar(r, floor);
  out.innerHTML = `
    ${outsideGate ? `<p class="muted">${esc(t('rMeOutside').replace('{n}', away >= 1000 ? `${(away / 1000).toFixed(1)}km` : `${Math.round(away)}m`).replace('{g}', nm(outsideGate)))}</p>` : ''}
    <div class="stats">
      <div><b>${r.meters}${t('m')}</b><span>${t('distance')}</span></div>
      <div><b>${r.minutes}${t('min')}</b><span>${t('time')}</span></div>
      <div><b>${r.outdoor}${t('m')}</b><span>${t('outdoor')}</span></div>
    </div>
    ${r.from.id === 'me' && r.fromB && r.fromDoor ? `<p class="muted">${esc(t('rFromInside').replace('{b}', nm(r.fromB)).replace('{d}', t(r.fromDoor.t === 'in' ? 'doorIn' : 'doorOut')))}</p>` : ''}
    <p class="steps">${steps}${floor > 1 ? ` → ${floor}${t('floorUnit')}` : ''}</p>
    ${r.noElevator ? `<p class="warn">${t('warnNoElevator')}</p>` : ''}`;
  return r;
}
['#rFrom', '#rTo', '#rFloor', '#rBarrier', '#rRain', '#rFast'].forEach((s) => $(s).addEventListener('change', () => { readRouteForm(); if (s === '#rTo') renderRouteForm(); }));
$('#rGo').addEventListener('click', () => { readRouteForm(); runRoute(); if (isNarrow() && (route.active || route.waiting)) $('#panel').classList.remove('open'); });
// 패널을 내렸을 때 화면 위에 보이는 경로 요약 (모바일)
function showRouteBar(r, floor) {
  const bar = $('#routeBar');
  bar.querySelector('.txt').innerHTML = `<b>${esc(nm(r.to))}${floor > 1 ? ` ${floor}${t('floorUnit')}` : ''}</b> · ${r.meters}${t('m')} · ${r.minutes}${t('min')}`;
  bar.hidden = false;
}
function hideRouteBar() { $('#routeBar').hidden = true; }
$('#routeBar .txt').addEventListener('click', () => showTab('route'));
$('#routeBar .stop').addEventListener('click', clearRouteView);

// ---------- 검색 (건물명 / 강의실 번호) ----------
function search(q) {
  q = q.trim().toLowerCase();
  if (!q) return [];
  const res = [];
  // '공학5관 301' 처럼 건물명 + 강의실 번호도 지원
  const m = q.match(/^(.*?)\s*(\d{3,4}[a-z]?)호?$/);
  const nameQ = (m ? m[1] : q).replace(/\s/g, '');
  for (const b of NAMED) {
    const hit = !nameQ || b.ko.replace(/\s/g, '').toLowerCase().includes(nameQ) || b.en.replace(/\s/g, '').toLowerCase().includes(nameQ);
    if (!hit) continue;
    if (m && nameQ) {
      const floor = floorOfRoom(b, m[2]);
      if (floor) res.push({ b, floor, label: `${nm(b)} ${m[2]} · ${floor}${t('floorUnit')}` });
      else res.push({ b, floor: 0, label: `${nm(b)} · ${t('noRoom')}`, miss: true }); // 강의실 번호가 틀리면 앞의 건물로
    } else if (!m) res.push({ b, floor: 0, label: nm(b) });
  }
  // 맞는 강의실이 있으면 그것을 앞에, 번호를 못 찾은 건물은 뒤에
  res.sort((p, q) => (p.miss ? 1 : 0) - (q.miss ? 1 : 0));
  return res.slice(0, 8);
}
function goResult(r) {
  state.college = r.b.college;
  selectBuilding(r.b.id, r.floor);
  $('#results').innerHTML = '';
  $('#q').value = '';
  $('#q').blur();
  if (isNarrow()) $('#panel').classList.remove('open');
}
$('#q').addEventListener('input', (e) => {
  const res = search(e.target.value);
  $('#results').innerHTML = res.map((r, i) => `<li data-i="${i}">${esc(r.label)}</li>`).join('');
  $$('#results li').forEach((li) => (li.onclick = () => goResult(res[+li.dataset.i])));
});
// Enter: 첫 번째 결과(건물 또는 강의실)로 바로 이동. 결과가 없으면 안내
$('#q').addEventListener('keydown', (e) => {
  if (e.key !== 'Enter' || e.isComposing) return;
  e.preventDefault();
  const res = search(e.target.value);
  if (res.length) goResult(res[0]);
  else if (e.target.value.trim()) $('#results').innerHTML = `<li class="muted">${esc(t('noResult'))}</li>`;
});

// ---------- 3D / 실제 지도 ----------
let kakaoMapReady = false;
async function setView(v) {
  $$('#viewSeg button').forEach((b) => b.classList.toggle('on', b.dataset.view === v));
  $('#three').hidden = v !== '3d';
  $('#map').hidden = v !== 'map';
  $('#navPad').hidden = v !== '3d';
  $('#navHint').hidden = v !== '3d';
  if (v === 'map') {
    // 카카오맵 '지도 퍼가기' 공식 소스(키 없음)를 별도 페이지(public/kakao-map.html)에 넣고 iframe으로 보여 줌
    // (퍼가기 스크립트가 document.write를 써서 앱 화면에 바로 넣을 수 없음)
    if (!kakaoMapReady) {
      kakaoMapReady = true;
      const base = import.meta.env.BASE_URL;
      $('#map').innerHTML = `<iframe class="kakaoFrame" title="카카오맵" src="${base}kakao-map.html" sandbox="allow-scripts allow-popups allow-popups-to-escape-sandbox" referrerpolicy="strict-origin-when-cross-origin"></iframe>
        <div class="mapLinks"><a href="https://map.kakao.com/?itemId=17561073" target="_blank" rel="noopener noreferrer">${esc(t('kakaoOpen'))}</a>
        <a href="https://map.kakao.com/?from=roughmap&amp;eName=%EB%8C%80%EA%B5%AC%EB%8C%80%ED%95%99%EA%B5%90%EA%B2%BD%EC%82%B0%EC%BA%A0%ED%8D%BC%EC%8A%A4%20%EC%84%B1%EC%82%B0%ED%99%80&amp;eX=917813.0&amp;eY=672222.0" target="_blank" rel="noopener noreferrer">${esc(t('kakaoRoute'))}</a></div>
        <small class="mapNote">${esc(t('mapNote'))}</small>`;
    }
  }
}
$$('#viewSeg button').forEach((b) => b.addEventListener('click', () => setView(b.dataset.view)));

// ---------- 웹 / 모바일 토글 ----------
function setDevice(d, first = false) {
  document.body.classList.toggle('force-mobile', d === 'mobile');
  $$('#deviceSeg button').forEach((b) => b.classList.toggle('on', b.dataset.device === d));
  // 모바일은 패널을 접은 채로 시작해 3D 캠퍼스 전체가 보이게
  $('#panel').classList.toggle('open', !isNarrow());
  setTimeout(() => { scene.resize(); if (!route.active) scene.goHome(homeInset(), first); }, 320);
}
$$('#deviceSeg button').forEach((b) => b.addEventListener('click', () => setDevice(b.dataset.device)));

$('#langBtn').addEventListener('click', () => { setLang(getLang() === 'ko' ? 'en' : 'ko'); applyI18n(); });

// ---------- PWA ----------
let installEvt;
window.addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); installEvt = e; $('#installBtn').hidden = false; });
$('#installBtn').addEventListener('click', async () => { if (!installEvt) return; installEvt.prompt(); await installEvt.userChoice; installEvt = null; $('#installBtn').hidden = true; });
if ('serviceWorker' in navigator && import.meta.env.PROD) navigator.serviceWorker.register('./sw.js');

applyI18n();
showTab('explore');
setDevice('web', true);
setView('3d');
// 모바일: 안내문은 두 줄만 보이고 누르면 펼침
$('.est-note').addEventListener('click', (e) => e.currentTarget.classList.toggle('full'));
