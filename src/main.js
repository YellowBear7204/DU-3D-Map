import './style.css';
import { CAMPUS, COLLEGES, BUILDINGS, GATES, LANDMARKS, PARKING, ME, toLocal, inCampus, distToBoundary, roomsOf, floorOfRoom, planOf, rawHeight, polyDist } from './data.js';
import { t, nm, getLang, setLang } from './i18n.js';
import { findRoute, placeOf, routeSteps } from './route.js';
import { CampusScene } from './scene.js';

const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const isNarrow = () => window.innerWidth <= 820 || document.body.classList.contains('force-mobile');
const byId = (id) => BUILDINGS.find((b) => b.id === id);
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const store = {
  get: (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } },
  set: (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* 저장 공간이 없거나 막힌 브라우저: 저장만 건너뜀 */ } },
};

const state = { college: '', building: '', floor: 0, room: '', place: '', tab: 'explore' };
let scene;
try { scene = new CampusScene($('#three'), { onPick: (id) => pickBuilding(id), onPlace: (p) => selectPlace(p) }); }
catch (e) { $('#splash').innerHTML = '<p>이 기기나 브라우저에서 3D 화면(WebGL)을 열 수 없어요. 다른 브라우저로 열어 주세요.<br>3D graphics (WebGL) are not available here. Please try another browser.</p>'; throw e; }

// ---------- 공통 ----------
function opt(value, label, sel) { return `<option value="${esc(value)}"${sel ? ' selected' : ''}>${esc(label)}</option>`; }
const NAMED = BUILDINGS.filter((b) => b.named && !b.field);
const PLACES = [...GATES, ...LANDMARKS, ...PARKING];
const placeById = (id) => PLACES.find((p) => p.id === id);
// 주차장은 이름이 모두 같아 가까운 건물 이름을 붙임
const full = (o) => (o?.near ? t('nearTo').replace('{p}', nm(o)).replace('{b}', nm(o.near)) : nm(o));
// 지도에서 건물 조각('… (일부)')을 누르면 원래 건물을 고름
const pickBuilding = (id) => { const b = byId(id); selectBuilding((b.partOf && NAMED.find((x) => x.names.includes(b.partOf))?.id) || id, 0, true); };
function buildingOptions(sel, withGates = false) {
  let h = '';
  // '내 위치'는 GPS가 아직 안 켜져 있어도 항상 맨 위에 둠 (길찾기 출발 기본값)
  if (withGates) h += opt('me', `📍 ${nm(ME)}`, sel === 'me');
  const group = (label, list) => (list.length ? `<optgroup label="${esc(label)}">${list.map((o) => opt(o.id, full(o), sel === o.id)).join('')}</optgroup>` : '');
  h += group(t('gates'), GATES);
  return h + COLLEGES.map((c) => group(nm(c), NAMED.filter((b) => b.college === c.id))).join('') + group(t('places'), LANDMARKS) + group(t('parkings'), PARKING);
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
  $$('[data-i18n-title]').forEach((el) => { el.title = t(el.dataset.i18nTitle); el.setAttribute('aria-label', el.title); });
  $('#langBtn').textContent = getLang() === 'ko' ? 'EN' : '한국어';
  $('#campusName').textContent = nm(CAMPUS.name);
  $('#campusAddr').textContent = nm(CAMPUS.address);
  $('#navHint').textContent = matchMedia('(pointer: coarse)').matches ? t('navHintTouch') : t('navHintMouse');
  scene.setMyLabel(t('me'));
  scene.setDoorText({ in: t('doorIn'), out: t('doorOut') });
  $('#gpsMsg .stop').title = t('gpsStop');
  if (gps.msgKey) gpsMsg(gps.msgKey, gps.msgN);
  renderExplore();
  renderRouteForm();
  if (routeState.lastMsg) routeMsg(routeState.lastMsg, routeState.lastMsgN);
  renderQuick();
  scene.refreshLabels();
}

// ---------- 탭 / 패널 ----------
function showTab(name) {
  closeResults();
  $$('.tabs button').forEach((b) => b.classList.toggle('on', b.dataset.tab === name));
  $$('[data-pane]').forEach((p) => (p.hidden = p.dataset.pane !== name));
  $('#panel').classList.add('open');
  state.tab = name;
  renderFloorBar();
  syncBack();
}
$$('.tabs button').forEach((b) => b.addEventListener('click', () => showTab(b.dataset.tab)));
$('#grab').addEventListener('click', () => { $('#panel').classList.toggle('open'); syncBack(); });

// ---------- ① 대학 → ② 건물 → ③ 층 ----------
function renderExplore() {
  const cSel = $('#selCollege'), bSel = $('#selBuilding'), fSel = $('#selFloor');
  cSel.innerHTML = opt('', t('all'), !state.college) + COLLEGES.map((c) => opt(c.id, nm(c), state.college === c.id)).join('');
  const list = BUILDINGS.filter((b) => !b.part && (state.college ? b.college === state.college : b.named));
  bSel.innerHTML = opt('', t('choose'), !state.building) + list.map((b) => opt(b.id, nm(b), state.building === b.id)).join('');
  const b = byId(state.building);
  fSel.innerHTML = floorOptions(b, state.floor, true);
  fSel.disabled = !b;
  renderFloorBar();
  const card = $('#buildingCard');
  if (!b && state.place) { renderPlace(card); return; }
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
    <button id="favBtn" class="star" aria-pressed="${isFav(b.id)}" title="${esc(t(isFav(b.id) ? 'favDel' : 'favAdd'))}" aria-label="${esc(t(isFav(b.id) ? 'favDel' : 'favAdd'))}">${isFav(b.id) ? '★' : '☆'}</button>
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
    ${rooms.length ? `<p class="muted">${t('rooms')} · ${state.floor}${t('floorUnit')} <span class="est">${t(planOf(b, state.floor) ? 'roomsPlan' : b.realRooms ? 'roomsReal' : 'estimate')}</span></p><div class="chips">${rooms.map((r) => `<button class="chip${r === state.room ? ' on' : ''}" data-room="${r}">${r}</button>`).join('')}</div>` : ''}
    ${state.room ? `<p class="roomNote">${esc(t(planOf(b, state.floor) ? 'roomHere' : 'roomFloor').replace('{r}', state.room))}</p>` : ''}
    <div class="row"><button class="primary" id="routeHere">${t('routeHere')}</button>
    <div class="pair"><button id="fromHere">${t('fromHere')}</button><button id="shareBtn">${t('share')}</button></div><p id="shareMsg" class="muted" role="status"></p></div>`;
  $('#favBtn').onclick = () => { toggleFav(b.id); renderExplore(); };
  $('#fromHere').onclick = () => { routeState.from = b.id; clearRouteView(); renderRouteForm(); showTab('route'); $('#rTo').focus(); };
  $('#shareBtn').onclick = () => share(linkTo({ b: b.names[0], f: state.floor || '', r: state.room }), nm(b), $('#shareMsg'));
  $('#routeHere').onclick = () => { routeState.to = b.id; routeState.floor = state.floor || 1; renderRouteForm(); showTab('route'); runRoute(); };
  // 강의실을 누르면 지도에서 그 방을 보여 줌 (길찾기는 아래 버튼)
  $$('.chip', card).forEach((c) => (c.onclick = () => selectBuilding(b.id, state.floor, false, c.dataset.room)));
}
function selectBuilding(id, floor = 0, fromScene = false, room = '') {
  const b = byId(id);
  state.building = id;
  state.floor = floor;
  state.room = room;
  if (state.place) { state.place = ''; scene.setPin(null); }
  if (b?.named && !b.field) remember({ id, floor, room });
  if (b && ((state.college && state.college !== b.college) || !b.named)) state.college = b.college;
  renderExplore();
  if (fromScene || b) showTab('explore'); // 패널을 먼저 펼쳐야 카메라가 패널 위쪽에 건물을 맞춤
  scene.setFocus(id || null, floor || null, true, room || null);
}
// 패널이 접혀 있으면 접힌 채로 고름 (모바일 검색·층 막대). 접힌 뒤 넓어진 화면 가운데에 다시 맞춤
function selectQuiet(id, floor, room = '', close = false) {
  const shut = isNarrow() && (close || !$('#panel').classList.contains('open'));
  selectBuilding(id, floor, false, room);
  if (shut) { $('#panel').classList.remove('open'); scene.setFocus(id, floor || null, true, room || null); }
}
// 층 막대: 지도 위에서 바로 층 바꾸기
function renderFloorBar() {
  const bar = $('#floorBar'), b = byId(state.building);
  bar.hidden = !(b && b.named && !b.field && b.floors > 1 && state.tab === 'explore');
  if (bar.hidden) return;
  const y = bar.dataset.b === b.id ? bar.scrollTop : 0;
  bar.dataset.b = b.id;
  bar.innerHTML = [0, ...Array.from({ length: b.floors }, (_, i) => b.floors - i)].map((f) => `<button data-f="${f}"${f === state.floor ? ' class="on" aria-current="true"' : ''}>${f ? `${f}${t('floorUnit')}` : t('whole')}</button>`).join('');
  bar.scrollTop = y;
  $('.on', bar)?.scrollIntoView({ block: 'nearest' });
  $$('button', bar).forEach((x) => (x.onclick = () => selectQuiet(b.id, +x.dataset.f)));
}
// 장소(출입문·운동장·광장·주차장)
function selectPlace(p, close = false) {
  Object.assign(state, { college: '', building: '', floor: 0, room: '', place: p.id });
  renderExplore();
  showTab('explore');
  if (close && isNarrow()) $('#panel').classList.remove('open');
  scene.setFocus(null, null);
  scene.setPin(p);
  scene.lookAtXZ(p.x, p.z, 320);
}
function renderPlace(card) {
  const p = placeById(state.place);
  card.hidden = false;
  card.innerHTML = `<h3>${esc(full(p))}</h3><p class="muted">${esc(t('placeNote'))}</p>
    <div class="row"><button class="primary" id="routeHere">${t('routeHere')}</button>
    <div class="pair"><button id="fromHere">${t('fromHere')}</button><button id="shareBtn">${t('share')}</button></div><p id="shareMsg" class="muted" role="status"></p></div>`;
  $('#fromHere').onclick = () => { routeState.from = p.id; clearRouteView(); renderRouteForm(); showTab('route'); };
  $('#routeHere').onclick = () => { routeState.to = p.id; routeState.floor = 1; renderRouteForm(); showTab('route'); runRoute(); };
  $('#shareBtn').onclick = () => share(linkTo({ p: placeKey(p) }), full(p), $('#shareMsg'));
}
const placeKey = (p) => (p.near ? `${p.ko}@${p.near.names[0]}` : p.ko);
// 즐겨찾기 (이 기기에만 저장)
const favs = () => store.get('du_fav', []).filter((id) => byId(id));
const isFav = (id) => favs().includes(id);
function toggleFav(id) { store.set('du_fav', isFav(id) ? favs().filter((x) => x !== id) : [...favs(), id]); }
// 시설 바로 찾기 단추
const quickHtml = () => t('quick').split('|').map((q) => { const [label, word] = q.split('='); return `<button class="chip" data-q="${esc(word)}">${esc(label)}</button>`; }).join('');
function bindQuick(root) { $$('[data-q]', root).forEach((c) => (c.onclick = () => { $('#q').value = c.dataset.q; $('#q').focus({ preventScroll: true }); suggest(); })); }
function renderQuick() { $('#quick').innerHTML = quickHtml(); bindQuick($('#quick')); }
$('#selCollege').addEventListener('change', (e) => { state.college = e.target.value; state.building = ''; state.floor = 0; state.room = ''; renderExplore(); scene.setFocus(null, null); });
$('#selBuilding').addEventListener('change', (e) => selectBuilding(e.target.value, 0));
$('#selFloor').addEventListener('change', (e) => selectBuilding(state.building, +e.target.value));
// 이동 버튼 (누르고 있으면 계속)
const NAV = { zin: () => scene.zoom(0.85), zout: () => scene.zoom(1.18), rl: () => scene.rotate(0.08), rr: () => scene.rotate(-0.08), tup: () => scene.tilt(-0.06), tdn: () => scene.tilt(0.06), top: () => scene.topView() };
$$('[data-nav]').forEach((b) => {
  let timer;
  const stop = () => clearInterval(timer);
  b.addEventListener('click', (e) => { if (e.detail === 0) NAV[b.dataset.nav](); }); // 키보드 Enter·Space, 화면 읽기 프로그램
  b.addEventListener('pointerdown', (e) => { e.preventDefault(); const f = NAV[b.dataset.nav]; f(); if (b.dataset.nav !== 'top') timer = setInterval(f, 60); });
  ['pointerup', 'pointerleave', 'pointercancel'].forEach((ev) => b.addEventListener(ev, stop));
});
// 모바일 하단 패널(접힌 상태)이 가리는 높이만큼 비워 두고 캠퍼스 전체를 맞춤
// (애니메이션 중에도 맞도록 위치 대신 크기로 계산: 펼침=패널 높이, 접힘=손잡이+탭 높이)
scene.insetFn = () => homeInset();
const homeInset = () => (!isNarrow() ? 0 : $('#panel').classList.contains('open') ? $('#panel').offsetHeight : $('#grab').offsetHeight + $('.tabs').offsetHeight);
// 나침반: 바늘이 북쪽을 가리킴. 누르면 북쪽이 위로
$('#northBtn').addEventListener('click', () => scene.northUp());
scene.onHeading = (a) => { $('#needle').style.transform = `rotate(${a}rad)`; };
// 조작 안내는 한 번 만지거나 10초가 지나면 숨김
const hideHint = () => $('#navHint').classList.add('gone');
$('#stage').addEventListener('pointerdown', hideHint, { once: true });
setTimeout(hideHint, 10000);
$('#homeBtn').addEventListener('click', goHomeView);
function goHomeView() { state.place = ''; scene.setPin(null); state.building = ''; state.floor = 0; state.room = ''; renderExplore(); clearRouteView(); scene.goHome(homeInset()); }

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
  if (!state.building) scene.setFocus(null, null); // 길찾기 때 흐려 둔 건물을 되돌림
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
  $('#rFloor').disabled = !b;
  if (routeState.floor > (b?.floors || 1)) routeState.floor = 1;
  $('#rSwap').disabled = routeState.from === 'me'; // '내 위치'는 도착지가 될 수 없음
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
  if (routeState.from === routeState.to) { clearRouteView(); routeMsg('samePlace'); return null; }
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
  scene.setPin(null);
  syncBack();
  route.at = routeState.from === 'me' && ME.x != null ? { x: ME.x, z: ME.z } : null;
  const floor = r.noElevator ? 1 : routeState.floor;
  if (!quiet) scene.setFocus(routeState.to, floor > 1 ? floor : null, false);
  scene.showRoute(r, floor);
  scene.showDoorsFor([r.fromB?.id || r.from.id, r.to.id], [r.fromDoor?.id, r.toDoor?.id]);
  if (!quiet) scene.fitPoints(r.pts, homeInset());
  // 출입구 이름: '공학5관 입구' / '출구', 추정이면 표시
  const dn = (b, d) => `${esc(nm(b))} ${t(d.t === 'in' ? 'doorIn' : 'doorOut')}${d.checked ? '' : ` <span class="est">${t('doorEst')}</span>`}`;
  const fromTxt = r.fromDoor ? (r.from.id === 'me' ? `${esc(nm(r.from))} → ${dn(r.fromB, r.fromDoor)}` : dn(r.from, r.fromDoor)) : esc(full(r.from));
  const steps = `${fromTxt} → ${r.toDoor ? dn(r.to, r.toDoor) : esc(full(r.to))}`;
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
    <p class="muted">⛰ ${esc(climbText(r.pts))} <span class="est">${t('climbSrc')}</span></p>
    ${r.noElevator ? `<p class="warn">${t('warnNoElevator')}</p>` : ''}
    ${routeState.barrier ? `<p class="muted">♿ ${esc(t('barrierNote'))}</p>` : ''}
    ${r.indoor > 5 ? `<p class="muted">☔ ${esc(t('rainNote').replace('{n}', r.indoor))}</p>` : ''}
    <h4>${t('steps')}</h4><ol class="dirs">${stepsHtml(r)}</ol>
    <button type="button" id="shareRoute">${t('share')}</button><p id="shareRouteMsg" class="muted" role="status"></p>`;
  $$('.dirs button', out).forEach((x) => (x.onclick = () => scene.lookAtXZ(+x.dataset.x, +x.dataset.z)));
  const key = (id) => byId(id)?.names[0] || (placeById(id) ? placeKey(placeById(id)) : '');
  $('#shareRoute').onclick = () => share(linkTo({ from: key(routeState.from), to: key(routeState.to), f: routeState.floor > 1 ? routeState.floor : '' }), nm(r.to), $('#shareRouteMsg'));
  return r;
}
// (건물 둘레를 평평하게 깎기 전의 원래 지형 높이를 씀)
// 경로를 5m마다 재어 오르막·내리막 합계를 냄. 1m보다 작은 오르내림은 자료 오차로 보고 뺌
// 길 안내 문장. 꺾는 곳에서 35m 안에 이름 있는 건물이 있으면 함께 알려 줌. 누르면 지도에서 그곳을 보여 줌
function stepsHtml(r) {
  const li = (icon, text, [x, z]) => `<li><button type="button" data-x="${x.toFixed(1)}" data-z="${z.toFixed(1)}"><i>${icon}</i>${esc(text)}</button></li>`;
  const icons = { start: '●', left: '↰', right: '↱', slightLeft: '↖', slightRight: '↗', back: '↶' };
  const rows = routeSteps(r.pts).map((s) => {
    const near = s.turn === 'start' ? null : NAMED.map((b) => [polyDist(b.poly, ...s.p), b]).reduce((a, c) => (c[0] < a[0] ? c : a));
    const text = (near && near[0] < 35 ? t('near').replace('{b}', nm(near[1])) : '') + t(`s_${s.turn}`).replace('{d}', t('dirs').split(',')[s.dir]).replace('{m}', Math.max(1, Math.round(s.meters))) + (s.cross ? t('cross').replace('{n}', s.cross) : '');
    return li(icons[s.turn], text[0].toUpperCase() + text.slice(1), s.p);
  });
  return rows.join('') + li('⚑', t('arrive').replace('{b}', full(r.to)), r.pts[r.pts.length - 1]);
}
function climbText(pts) {
  let up = 0, down = 0, ref = rawHeight(...pts[0]), at = 0;
  const prof = [[0, ref]]; // [거리, 높이]
  for (let i = 1; i < pts.length; i++) {
    const [ax, az] = pts[i - 1], [bx, bz] = pts[i], n = Math.max(1, Math.ceil(Math.hypot(bx - ax, bz - az) / 5));
    for (let k = 1; k <= n; k++) {
      const y = rawHeight(ax + ((bx - ax) * k) / n, az + ((bz - az) * k) / n), d = y - ref;
      at += Math.hypot(bx - ax, bz - az) / n;
      prof.push([at, y]);
      if (Math.abs(d) < 1) continue;
      if (d > 0) up += d; else down -= d;
      ref += d;
    }
  }
  // 가장 가파른 곳: 20m 넘는 구간마다 잰 경사 (짧은 구간은 자료 오차가 커서 뺌)
  let s = 0;
  for (let i = 0, j = 0; j < prof.length; j++) {
    while (i < j && prof[j][0] - prof[i + 1][0] >= 20) i++;
    if (prof[j][0] - prof[i][0] >= 20) s = Math.max(s, Math.abs(prof[j][1] - prof[i][1]) / (prof[j][0] - prof[i][0]));
  }
  return t('climb').replace('{s}', Math.round(s * 100)).replace('{u}', Math.round(up)).replace('{d}', Math.round(down));
}
['#rFrom', '#rTo', '#rFloor', '#rBarrier', '#rRain', '#rFast'].forEach((s) => $(s).addEventListener('change', () => { readRouteForm(); if (s === '#rTo' || s === '#rFrom') renderRouteForm(); if (s === '#rFrom' && routeState.from !== 'me' && gps.watch === null) gpsMsg(''); }));
$('#rSwap').addEventListener('click', () => {
  readRouteForm();
  [routeState.from, routeState.to] = [routeState.to, routeState.from];
  routeState.floor = 1;
  renderRouteForm(); readRouteForm();
  if (route.active) runRoute();
});
$('#rGo').addEventListener('click', () => { readRouteForm(); runRoute(); if (isNarrow() && (route.active || route.waiting)) $('#panel').classList.remove('open'); });
// 패널을 내렸을 때 화면 위에 보이는 경로 요약 (모바일)
function showRouteBar(r, floor) {
  const bar = $('#routeBar');
  bar.querySelector('.txt').innerHTML = `<b>${esc(full(r.to))}${floor > 1 ? ` ${floor}${t('floorUnit')}` : ''}</b> · ${r.meters}${t('m')} · ${r.minutes}${t('min')}`;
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
      if (floor) res.push({ b, floor, room: m[2].toUpperCase(), label: `${nm(b)} ${m[2]} · ${floor}${t('floorUnit')}` });
      else res.push({ b, floor: 0, label: `${nm(b)} · ${t('noRoom')}`, miss: true }); // 강의실 번호가 틀리면 앞의 건물로
    } else if (!m) res.push({ b, floor: 0, label: nm(b) });
    else {
      // 번호만 입력: 진짜 강의실 자료(층별 안내도·학교 시간표)가 있는 건물에서만 찾음
      const floor = b.realRooms || planOf(b, 1) ? floorOfRoom(b, m[2]) : 0;
      if (floor) res.push({ b, floor, room: m[2].toUpperCase(), label: `${nm(b)} ${m[2]} · ${floor}${t('floorUnit')}` });
    }
  }
  // 장소 (운동장·광장·출입문·주차장)
  if (!m) for (const p of PLACES) if (`${full(p)}${p.ko}${p.en}`.replace(/\s/g, '').toLowerCase().includes(nameQ)) res.push({ place: p, label: `📍 ${full(p)}` });
  // 건물 안 시설 (카페·편의점·식당 등, 학교 VR 투어 자료)
  if (!m) for (const b of NAMED) {
    if (res.some((r) => r.b === b)) continue;
    const f = (b.facilities || []).filter((x) => x.replace(/\s/g, '').toLowerCase().includes(nameQ));
    if (f.length) res.push({ b, floor: 0, label: `${f.join('·')} · ${nm(b)}` });
  }
  // 맞는 강의실이 있으면 그것을 앞에, 번호를 못 찾은 건물은 뒤에
  res.sort((p, q) => (p.miss ? 1 : 0) - (q.miss ? 1 : 0));
  return res.slice(0, 20);
}
function goResult(r) {
  if (r.place) selectPlace(r.place, true);
  else { state.college = r.b.college; selectQuiet(r.b.id, r.floor, r.room, true); }
  closeResults();
  $('#q').value = '';
  $('#q').blur();
}
// 결과 목록: ↑↓로 고르고 Enter로 이동, Esc·바깥 누르기로 닫음
let shown = [], cur = -1;
function closeResults() { shown = []; cur = -1; $('#results').innerHTML = ''; }
function showResults(res) {
  shown = res; cur = -1;
  $('#results').innerHTML = res.map((r, i) => `<li data-i="${i}">${esc(r.label)}</li>`).join('');
  $$('#results li[data-i]').forEach((li) => (li.onclick = () => goResult(res[+li.dataset.i])));
}
function suggest() { $('#q').value.trim() ? showResults(search($('#q').value)) : showRecent(); }
function noResultText(q) { return t(/^\d{3,4}[a-z]?호?$/i.test(q.trim()) ? 'noRoomAny' : 'noResult'); }
$('#q').addEventListener('input', suggest);
$('#q').addEventListener('focus', suggest);
$('#q').addEventListener('keydown', (e) => {
  if (e.isComposing) return;
  if (e.key === 'Escape') { closeResults(); e.target.blur(); }
  else if ((e.key === 'ArrowDown' || e.key === 'ArrowUp') && shown.length) {
    e.preventDefault();
    cur = (cur + (e.key === 'ArrowDown' ? 1 : -1) + shown.length + (cur < 0 && e.key === 'ArrowUp' ? 1 : 0)) % shown.length;
    $$('#results li[data-i]').forEach((li, i) => { li.classList.toggle('cur', i === cur); if (i === cur) li.scrollIntoView({ block: 'nearest' }); });
  } else if (e.key === 'Enter') {
    // 고른 결과, 없으면 첫 번째 결과(건물 또는 강의실)로 바로 이동. 결과가 없으면 안내
    e.preventDefault();
    if (!e.target.value.trim() && cur < 0) return;
    if (cur < 0) shown = search(e.target.value);
    if (shown.length) goResult(shown[Math.max(0, cur)]);
    else $('#results').innerHTML = `<li class="muted">${esc(noResultText(e.target.value))}</li>`;
  }
});
document.addEventListener('pointerdown', (e) => { if (!e.target.closest('.search')) closeResults(); }, true);

// 최근 본 곳 (이 기기에만 저장)
function remember(r) {
  const list = store.get('du_recent', []).filter((x) => x.id !== r.id || (r.room && x.room !== r.room));
  store.set('du_recent', [r, ...list].slice(0, 5));
}
function showRecent() {
  const list = store.get('du_recent', []).map((x) => ({ b: byId(x.id), floor: x.floor, room: x.room })).filter((x) => x.b);
  const fav = favs().map((id) => ({ b: byId(id), floor: 0, label: `★ ${nm(byId(id))}` }));
  showResults([...fav, ...list.map((x) => ({ ...x, label: `${nm(x.b)}${x.room ? ` ${x.room}` : ''}${x.floor ? ` · ${x.floor}${t('floorUnit')}` : ''}` }))]);
  const ul = $('#results'), li = (cls, h) => Object.assign(document.createElement('li'), { className: `muted ${cls}`, innerHTML: h });
  if (list.length) ul.insertBefore(li('head', esc(t('recent'))), ul.children[fav.length]);
  if (fav.length) ul.prepend(li('head', esc(t('fav'))));
  ul.prepend(li('chips', quickHtml()));
  bindQuick(ul);
}

// ---------- 공유 링크 ----------
// 예: …/DU-3D-Map/#b=공학7관&f=3&r=7305 (건물·층·강의실), #from=정문&to=성산홀&f=2 (길찾기)
const SITE = 'https://yellowbear7204.github.io/DU-3D-Map/';
function linkTo(params) {
  const h = new URLSearchParams(Object.entries(params).filter(([, v]) => v));
  // 앱(APK) 안의 주소는 https://localhost 라서 웹 사이트 주소로 바꿔 줌
  const base = location.hostname === 'localhost' && !import.meta.env.DEV ? SITE : location.origin + location.pathname;
  return `${base}#${h}`;
}
async function share(url, title, msg) {
  if (navigator.share && matchMedia('(pointer: coarse)').matches) {
    try { await navigator.share({ title: `${t('appTitle')} · ${title}`, url }); return; } catch (e) { if (e.name === 'AbortError') return; }
  }
  try { await navigator.clipboard.writeText(url); msg.textContent = t('shared'); } catch { msg.textContent = `${t('shareFail')} ${url}`; }
}
function openLink() {
  const h = new URLSearchParams(location.hash.slice(1));
  const find = (n) => NAMED.find((b) => b.names.includes(n)) || PLACES.find((p) => placeKey(p) === n);
  const floorIn = (b) => Math.min(Math.max(0, parseInt(h.get('f'), 10) || 0), b.floors || 1);
  const b = find(h.get('b')), to = find(h.get('to'));
  if (b?.names) {
    const r = h.get('r') || '', floor = (r && floorOfRoom(b, r)) || floorIn(b);
    selectBuilding(b.id, floor, false, r && floorOfRoom(b, r) ? r.toUpperCase() : '');
  } else if (PLACES.includes(find(h.get('p')))) selectPlace(find(h.get('p')));
  else if (to) {
    routeState.from = find(h.get('from'))?.id || 'me';
    routeState.to = to.id;
    routeState.floor = floorIn(to) || 1;
    renderRouteForm(); showTab('route');
    if (routeState.from !== 'me') runRoute(); // '내 위치' 출발은 위치 권한을 묻게 되므로 버튼을 눌렀을 때만
  } else return false;
  return true;
}
window.addEventListener('hashchange', openLink);

// ---------- 휴대폰 뒤로 가기: 앱을 닫기 전에 패널 → 경로 → 고른 건물 순서로 하나씩 닫음 ----------
let lastHash = location.hash;
function syncBack() {
  if (state.ready && isNarrow() && ($('#panel').classList.contains('open') || route.active || state.building || state.place) && !history.state?.du) history.pushState({ du: 1 }, '');
}
window.addEventListener('popstate', () => {
  if (location.hash !== lastHash) { lastHash = location.hash; return; } // 링크로 이동한 것
  if (!isNarrow() || history.state?.du) return;
  if ($('#panel').classList.contains('open')) $('#panel').classList.remove('open');
  else if (route.active) clearRouteView();
  else if (state.building || state.place) goHomeView();
  else { history.back(); return; }
  syncBack();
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
  setTimeout(() => {
    scene.resize();
    if (first) { scene.goHome(homeInset(), true); state.ready = true; openLink(); } // ready: 첫 화면을 다 그린 뒤부터 뒤로 가기 기록을 남김
    else if (!route.active && !state.building) scene.goHome(homeInset());
  }, 320);
}
$$('#deviceSeg button').forEach((b) => b.addEventListener('click', () => setDevice(b.dataset.device)));

$('#langBtn').addEventListener('click', () => { setLang(getLang() === 'ko' ? 'en' : 'ko'); applyI18n(); });

// ---------- PWA ----------
let installEvt;
window.addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); installEvt = e; $('#installBtn').hidden = false; });
$('#installBtn').addEventListener('click', async () => { if (!installEvt) return; installEvt.prompt(); await installEvt.userChoice; installEvt = null; $('#installBtn').hidden = true; });
if ('serviceWorker' in navigator && import.meta.env.PROD) {
  navigator.serviceWorker.register('./sw.js');
  // 지금까지 받은 앱 파일을 저장해 두어 다음에는 인터넷 없이도 열림
  navigator.serviceWorker.ready.then((reg) => setTimeout(() => reg.active?.postMessage({ type: 'cache', urls: [location.href.split('#')[0], ...performance.getEntriesByType('resource').map((r) => r.name)].filter((u) => u.startsWith(location.origin)) }), 3000));
}

applyI18n();
showTab('explore');
setDevice('web', true);
setView('3d');
requestAnimationFrame(() => requestAnimationFrame(() => $('#splash').remove()));
// 안내문은 두 줄만 보이고 누르면 펼침
$('.est-note').addEventListener('click', (e) => e.currentTarget.classList.toggle('full'));
