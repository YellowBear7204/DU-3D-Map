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
  if (withGates && ME.x != null) h += opt('me', nm(ME), sel === 'me');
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
  $('#gpsBtn').title = t('gpsBtn');
  $('#gpsMsg .stop').title = t('gpsStop');
  if (gps.msgKey) gpsMsg(gps.msgKey, gps.msgN);
  renderExplore();
  renderRouteForm();
  renderTimetable();
  renderLounges();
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
      <dt>${t('elevator')}</dt><dd>${b.elevator ? t('yes') : t('no')} <span class="est">${t('estimate')}</span></dd>
      <dt>${t('area')}</dt><dd>${Math.round(b.area || 0).toLocaleString()} m²</dd>
    </dl>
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
  scene.setFocus(id || null, floor || null);
  if (fromScene || b) showTab('explore');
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
$('#homeBtn').addEventListener('click', () => { state.building = ''; state.floor = 0; renderExplore(); scene.clearRoute(); scene.goHome(); });

// ---------- GPS 내 위치 ----------
const gps = { watch: null, first: true, msgKey: '', msgN: '' };
function gpsMsg(key, n = '') {
  gps.msgKey = key; gps.msgN = n;
  $('#gpsMsg').hidden = !key;
  if (key) $('#gpsMsg .txt').textContent = t(key).replace('{n}', n);
}
function gpsStop() {
  if (gps.watch !== null) navigator.geolocation.clearWatch(gps.watch);
  gps.watch = null;
  ME.x = ME.z = null;
  scene.setMyLocation(null);
  $('#gpsBtn').classList.remove('on');
  gpsMsg('');
  if (routeState.from === 'me') routeState.from = 'gate0';
  renderRouteForm();
}
function onGps(pos) {
  const { latitude, longitude, accuracy, heading } = pos.coords;
  const p = toLocal(latitude, longitude);
  const had = ME.x != null;
  const away = inCampus(p.x, p.z) ? 0 : distToBoundary(p.x, p.z);
  if (away <= 50) {
    ME.x = p.x; ME.z = p.z;
    scene.setMyLocation({ ...p, acc: accuracy, heading: heading ?? NaN });
    gpsMsg('gpsOn', Math.round(accuracy));
    if (gps.first) { gps.first = false; scene.flyToXZ(p.x, p.z); }
  } else {
    ME.x = ME.z = null;
    scene.setMyLocation(null);
    gpsMsg('gpsOutside', away >= 1000 ? `${(away / 1000).toFixed(1)}km` : `${Math.round(away)}m`);
  }
  if (had !== (ME.x != null)) renderRouteForm();
}
function onGpsErr(err) {
  if (err.code === 1) { gpsStop(); gpsMsg('gpsDenied'); }
  else if (err.code === 3) gpsMsg('gpsTimeout');
  else gpsMsg('gpsUnavailable');
}
$('#gpsBtn').addEventListener('click', () => {
  if (gps.watch !== null) { if (ME.x != null) scene.flyToXZ(ME.x, ME.z); return; }
  if (!('geolocation' in navigator)) return gpsMsg('gpsNone');
  gps.first = true;
  $('#gpsBtn').classList.add('on');
  gpsMsg('gpsFinding');
  gps.watch = navigator.geolocation.watchPosition(onGps, onGpsErr, { enableHighAccuracy: true, maximumAge: 5000, timeout: 20000 });
});
$('#gpsMsg .stop').addEventListener('click', gpsStop);

// ---------- 길찾기 ----------
const routeState = store.get('du_route2', { from: 'gate0', to: NAMED.find((b) => b.ko === '공학5관')?.id ?? NAMED[0].id, floor: 1, barrier: false, rain: false });
if (!placeOf(routeState.from) || !placeOf(routeState.to)) Object.assign(routeState, { from: 'gate0', to: NAMED[0].id });
function renderRouteForm() {
  $('#rFrom').innerHTML = buildingOptions(routeState.from, true);
  $('#rTo').innerHTML = buildingOptions(routeState.to);
  const b = byId(routeState.to);
  if (b && routeState.floor > b.floors) routeState.floor = 1;
  $('#rFloor').innerHTML = floorOptions(b, routeState.floor, false);
  $('#rBarrier').checked = routeState.barrier;
  $('#rRain').checked = routeState.rain;
}
function readRouteForm() {
  routeState.from = $('#rFrom').value;
  routeState.to = $('#rTo').value;
  routeState.floor = +$('#rFloor').value || 1;
  routeState.barrier = $('#rBarrier').checked;
  routeState.rain = $('#rRain').checked;
  store.set('du_route2', routeState);
}
function runRoute() {
  const r = findRoute(routeState.from, routeState.to, { barrierFree: routeState.barrier, rain: routeState.rain, floor: routeState.floor });
  const out = $('#routeResult');
  if (!r) { out.innerHTML = `<p class="warn">${t('noRoute')}</p>`; scene.clearRoute(); return null; }
  const floor = r.noElevator ? 1 : routeState.floor;
  scene.setFocus(routeState.to, floor > 1 ? floor : null, false);
  scene.showRoute(r, floor);
  const steps = `${esc(nm(r.from))} → ${esc(nm(r.to))}`;
  out.innerHTML = `
    <div class="stats">
      <div><b>${r.meters}${t('m')}</b><span>${t('distance')}</span></div>
      <div><b>${r.minutes}${t('min')}</b><span>${t('time')}</span></div>
      <div><b>${r.outdoor}${t('m')}</b><span>${t('outdoor')}</span></div>
    </div>
    <p class="steps">${steps}${floor > 1 ? ` → ${floor}${t('floorUnit')}` : ''}</p>
    ${r.noElevator ? `<p class="warn">${t('warnNoElevator')}</p>` : ''}`;
  return r;
}
['#rFrom', '#rTo', '#rFloor', '#rBarrier', '#rRain'].forEach((s) => $(s).addEventListener('change', () => { readRouteForm(); if (s === '#rTo') renderRouteForm(); }));
$('#rGo').addEventListener('click', () => { readRouteForm(); if (runRoute() && isNarrow()) $('#panel').classList.remove('open'); });

// ---------- 시간표 연동 ----------
// 저장된 시간표는 형식을 검사해 이상한 값은 버림 (기기 저장소를 직접 고쳐도 화면이 깨지지 않게)
const okTT = (c) => c && typeof c === 'object' && typeof c.id === 'string' && c.id.length < 40 && typeof c.name === 'string' && c.name.length <= 60
  && Number.isInteger(c.day) && c.day >= 0 && c.day <= 6 && /^\d{2}:\d{2}$/.test(c.start) && typeof c.building === 'string' && (c.room == null || (typeof c.room === 'string' && c.room.length <= 20));
let timetable = (Array.isArray(store.get('du_tt', [])) ? store.get('du_tt', []) : []).filter(okTT);
function renderTimetable() {
  $('#ttDay').innerHTML = t('days').map((d, i) => opt(i, d, i === new Date().getDay())).join('');
  $('#ttBuilding').innerHTML = NAMED.map((b) => opt(b.id, nm(b))).join('');
  $('#ttFrom').innerHTML = buildingOptions(routeState.from, true);
  const days = t('days');
  const sorted = [...timetable].sort((a, b) => a.day - b.day || a.start.localeCompare(b.start));
  $('#ttList').innerHTML = sorted.length
    ? sorted.map((c) => `<li><span><b>${esc(c.name)}</b> ${days[c.day]} ${esc(c.start)} · ${esc(nm(byId(c.building)))} ${esc(c.room || '')}</span><button class="x" data-del="${esc(c.id)}" aria-label="delete">×</button></li>`).join('')
    : '';
  $$('[data-del]').forEach((b) => (b.onclick = () => { timetable = timetable.filter((c) => c.id !== b.dataset.del); store.set('du_tt', timetable); renderTimetable(); }));
}
$('#ttAdd').addEventListener('click', () => {
  const name = $('#ttName').value.trim(), start = $('#ttStart').value;
  if (!name || !start) return;
  timetable.push({ id: Date.now().toString(36), name, day: +$('#ttDay').value, start, building: $('#ttBuilding').value, room: $('#ttRoom').value.trim() });
  store.set('du_tt', timetable);
  $('#ttName').value = ''; $('#ttRoom').value = '';
  renderTimetable();
});
$('#ttNext').addEventListener('click', () => {
  const now = new Date();
  const mins = now.getHours() * 60 + now.getMinutes();
  const next = timetable
    .filter((c) => c.day === now.getDay())
    .map((c) => ({ ...c, at: +c.start.slice(0, 2) * 60 + +c.start.slice(3, 5) }))
    .filter((c) => c.at >= mins)
    .sort((a, b) => a.at - b.at)[0];
  const out = $('#ttResult');
  if (!next) { out.innerHTML = `<p class="muted">${t('ttNone')}</p>`; return; }
  const b = byId(next.building);
  const floorMatch = (next.room && floorOfRoom(b, next.room.replace(/호$/, ''))) || (/^\d{3,4}$/.test(next.room || '') ? parseInt(next.room.slice(0, -2), 10) : 1);
  Object.assign(routeState, { from: $('#ttFrom').value, to: b.id, floor: floorMatch >= 1 && floorMatch <= b.floors ? floorMatch : 1 });
  store.set('du_route2', routeState);
  renderRouteForm();
  const r = runRoute();
  if (!r) return;
  const left = next.at - mins;
  out.innerHTML = `<p><b>${esc(next.name)}</b> · ${esc(nm(b))} ${esc(next.room || '')}<br>${t('ttLeft')} ${left}${t('min')} / ${t('time')} ${r.minutes}${t('min')}</p><p class="${r.minutes > left ? 'warn' : 'ok'}">${r.minutes > left ? t('ttLate') : t('ttOk')}</p>`;
});

// ---------- 라운지 혼잡도 제보 ----------
let reports = store.get('du_lounge', {});
function loungeLevels() {
  const lv = {};
  for (const [id, r] of Object.entries(reports)) if (Date.now() - r.at < 3 * 3600e3) lv[id] = r.level;
  return lv;
}
function renderLounges() {
  const lv = t('lv');
  $('#loungeList').innerHTML = NAMED.filter((b) => b.college !== 'sport').map((b) => {
    const r = reports[b.id];
    const fresh = r && Date.now() - r.at < 3 * 3600e3;
    const status = fresh ? `<span class="pill l${r.level}">${lv[r.level]}</span> <small>${Math.round((Date.now() - r.at) / 60000)}${t('lgAgo')}</small>` : `<small class="muted">${t('lgNoData')}</small>`;
    return `<li><div><b>${esc(nm(b))}</b> <small class="muted">${b.lounge}${t('floorUnit')}</small><br>${status}</div>
      <div class="rep">${lv.map((x, i) => `<button class="pill l${i}" data-lg="${b.id}" data-lv="${i}">${x}</button>`).join('')}</div></li>`;
  }).join('');
  $$('[data-lg]').forEach((btn) => (btn.onclick = () => { reports[btn.dataset.lg] = { level: +btn.dataset.lv, at: Date.now() }; store.set('du_lounge', reports); renderLounges(); }));
  scene.setLoungeLevels(loungeLevels());
}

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
    } else if (!m) res.push({ b, floor: 0, label: nm(b) });
  }
  return res.slice(0, 8);
}
$('#q').addEventListener('input', (e) => {
  const res = search(e.target.value);
  $('#results').innerHTML = res.map((r, i) => `<li data-i="${i}">${esc(r.label)}</li>`).join('');
  $$('#results li').forEach((li) => (li.onclick = () => {
    const r = res[+li.dataset.i];
    state.college = r.b.college;
    selectBuilding(r.b.id, r.floor);
    $('#results').innerHTML = '';
    $('#q').value = '';
    if (isNarrow()) $('#panel').classList.remove('open');
  }));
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
function setDevice(d) {
  document.body.classList.toggle('force-mobile', d === 'mobile');
  $$('#deviceSeg button').forEach((b) => b.classList.toggle('on', b.dataset.device === d));
  setTimeout(() => scene.resize(), 60);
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
setDevice('web');
setView('3d');
