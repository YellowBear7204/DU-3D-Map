import './style.css';
import { CAMPUS, COLLEGES, BUILDINGS, NODES, roomsOf } from './data.js';
import { t, nm, getLang, setLang } from './i18n.js';
import { findRoute } from './route.js';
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
function buildingOptions(sel, withGates = false) {
  let h = '';
  if (withGates) h += ['gate_main', 'gate_west', 'gate_east'].map((g) => opt(g, nm(NODES[g]), sel === g)).join('');
  return h + BUILDINGS.map((b) => opt('b_' + b.id, nm(b), sel === 'b_' + b.id)).join('');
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
  const list = BUILDINGS.filter((b) => !state.college || b.college === state.college);
  bSel.innerHTML = opt('', t('choose'), !state.building) + list.map((b) => opt(b.id, nm(b), state.building === b.id)).join('');
  const b = byId(state.building);
  fSel.innerHTML = floorOptions(b, state.floor, true);
  fSel.disabled = !b;
  const card = $('#buildingCard');
  if (!b) { card.hidden = true; return; }
  card.hidden = false;
  const college = COLLEGES.find((c) => c.id === b.college);
  const rooms = state.floor ? roomsOf(b, state.floor) : [];
  card.innerHTML = `
    <h3>${esc(nm(b))} <span class="est">${t('estimate')}</span></h3>
    <p class="muted">${esc(nm(college))}</p>
    <dl>
      <dt>${t('floors')}</dt><dd>${b.floors}${t('floorUnit')}</dd>
      <dt>${t('elevator')}</dt><dd>${b.elevator ? t('yes') : t('no')}</dd>
      <dt>${t('lounge')}</dt><dd>${b.lounge}${t('floorUnit')}</dd>
    </dl>
    ${rooms.length ? `<p class="muted">${t('rooms')} · ${state.floor}${t('floorUnit')}</p><div class="chips">${rooms.map((r) => `<button class="chip" data-room="${r}">${r}</button>`).join('')}</div>` : ''}
    <div class="row"><button class="primary" id="routeHere">${t('routeHere')}</button></div>`;
  $('#routeHere').onclick = () => { routeState.to = 'b_' + b.id; routeState.floor = state.floor || 1; renderRouteForm(); showTab('route'); runRoute(); };
  $$('.chip', card).forEach((c) => (c.onclick = () => { routeState.to = 'b_' + b.id; routeState.floor = state.floor; renderRouteForm(); showTab('route'); runRoute(); }));
}
function selectBuilding(id, floor = 0, fromScene = false) {
  const b = byId(id);
  state.building = id;
  state.floor = floor;
  if (b && state.college && state.college !== b.college) state.college = b.college;
  renderExplore();
  scene.setFocus(id || null, floor || null);
  if (fromScene || b) showTab('explore');
}
$('#selCollege').addEventListener('change', (e) => { state.college = e.target.value; state.building = ''; state.floor = 0; renderExplore(); scene.setFocus(null, null); });
$('#selBuilding').addEventListener('change', (e) => selectBuilding(e.target.value, 0));
$('#selFloor').addEventListener('change', (e) => selectBuilding(state.building, +e.target.value));
$('#homeBtn').addEventListener('click', () => { state.building = ''; state.floor = 0; renderExplore(); scene.clearRoute(); scene.goHome(); });

// ---------- 길찾기 ----------
const routeState = store.get('du_route', { from: 'gate_main', to: 'b_eng7', floor: 1, barrier: false, rain: false });
function renderRouteForm() {
  $('#rFrom').innerHTML = buildingOptions(routeState.from, true);
  $('#rTo').innerHTML = buildingOptions(routeState.to);
  const b = byId(routeState.to.slice(2));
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
  store.set('du_route', routeState);
}
function runRoute() {
  const r = findRoute(routeState.from, routeState.to, { barrierFree: routeState.barrier, rain: routeState.rain, floor: routeState.floor });
  const out = $('#routeResult');
  if (!r) { out.innerHTML = `<p class="warn">${t('noRoute')}</p>`; scene.clearRoute(); return null; }
  const floor = r.noElevator ? 1 : routeState.floor;
  scene.setFocus(routeState.to.slice(2), floor > 1 ? floor : null, false);
  scene.showRoute(r, floor);
  const steps = r.path.filter((id) => NODES[id].ko || NODES[id].building).map((id) => esc(nm(NODES[id]) || nm(byId(NODES[id].building)))).join(' → ');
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
let timetable = store.get('du_tt', []);
function renderTimetable() {
  $('#ttDay').innerHTML = t('days').map((d, i) => opt(i, d, i === new Date().getDay())).join('');
  $('#ttBuilding').innerHTML = BUILDINGS.map((b) => opt(b.id, nm(b))).join('');
  $('#ttFrom').innerHTML = buildingOptions(routeState.from, true);
  const days = t('days');
  const sorted = [...timetable].sort((a, b) => a.day - b.day || a.start.localeCompare(b.start));
  $('#ttList').innerHTML = sorted.length
    ? sorted.map((c) => `<li><span><b>${esc(c.name)}</b> ${days[c.day]} ${esc(c.start)} · ${esc(nm(byId(c.building)))} ${esc(c.room || '')}</span><button class="x" data-del="${c.id}" aria-label="delete">×</button></li>`).join('')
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
  const floorMatch = next.room && next.room.startsWith(b.code) ? parseInt(next.room.slice(b.code.length, -2), 10) : 1;
  Object.assign(routeState, { from: $('#ttFrom').value, to: 'b_' + b.id, floor: floorMatch >= 1 && floorMatch <= b.floors ? floorMatch : 1 });
  store.set('du_route', routeState);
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
  $('#loungeList').innerHTML = BUILDINGS.map((b) => {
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
  for (const b of BUILDINGS) {
    if (b.ko.toLowerCase().includes(q) || b.en.toLowerCase().includes(q)) res.push({ b, floor: 0, label: nm(b) });
    const code = b.code.toLowerCase();
    if (q.startsWith(code) && q.length >= code.length + 3) {
      const rest = q.slice(code.length);
      const floor = parseInt(rest.slice(0, -2), 10);
      if (floor >= 1 && floor <= b.floors && roomsOf(b, floor).map((r) => r.toLowerCase()).includes(q)) res.push({ b, floor, label: `${q.toUpperCase()} · ${nm(b)} ${floor}${t('floorUnit')}` });
    }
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
let leafletMap;
async function setView(v) {
  $$('#viewSeg button').forEach((b) => b.classList.toggle('on', b.dataset.view === v));
  $('#three').hidden = v !== '3d';
  $('#map').hidden = v !== 'map';
  $('#homeBtn').hidden = v !== '3d';
  if (v === 'map') {
    if (!leafletMap) {
      const L = (await import('leaflet')).default;
      await import('leaflet/dist/leaflet.css');
      leafletMap = L.map('map').setView([CAMPUS.lat, CAMPUS.lng], 16);
      L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19, attribution: '&copy; OpenStreetMap contributors' }).addTo(leafletMap);
      L.circleMarker([CAMPUS.lat, CAMPUS.lng], { radius: 10, color: '#1d4ed8', fillOpacity: 0.8 }).addTo(leafletMap).bindPopup(`<b>${esc(nm(CAMPUS.name))}</b><br>${esc(nm(CAMPUS.address))}<br><small>${esc(t('mapNote'))}</small>`).openPopup();
    }
    setTimeout(() => leafletMap.invalidateSize(), 50);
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
