// 대구대학교 경산캠퍼스 데이터 (v0.5)
// 건물 윤곽·길·운동장·물·주차장은 OpenStreetMap(© OpenStreetMap 기여자, ODbL) 자료를
// tools/osm/build_osm.py 로 변환한 것입니다 (src/campus/campus.json). 좌표 단위는 m (x: 동쪽, z: 남쪽).
// ⚠️ 추정 값: 층수, 엘리베이터 유무, 강의실 번호. 이름 없는 건물은 '이름 확인 필요'로 표시됩니다.
import campus from './campus/campus.json';
import roadview from './campus/roadview.json';
import boundary from './campus/boundary.json';
import bridges from './campus/bridges.json';
import parking from './campus/parking.json';
import plans from './campus/plans.json';
import roomsJson from './campus/rooms.json';
import vrFix from './campus/vr_fixes.json';
import terrain from './campus/terrain.json';
import doorsJson from './campus/doors.json';
import massingJson from './campus/massing.json';

// 캠퍼스 범위: 사용자가 카카오맵에 그린 파란 선 (x=동, z=남, m)
// 캠퍼스 범위(사용자가 그린 파란 선): GPS가 캠퍼스 안인지 판단하는 데만 씀
export function inCampus(x, z) {
  let inside = false;
  for (let i = 0, j = boundary.length - 1; i < boundary.length; j = i++) {
    const [xi, zi] = boundary[i], [xj, zj] = boundary[j];
    if ((zi > z) !== (zj > z) && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) inside = !inside;
  }
  return inside;
}
// 같은 z 줄에서 여러 점을 볼 때 쓰는 빠른 판정 (바닥 그리기: 시작 시간을 크게 줄임)
export function campusRow(z) {
  const xs = [];
  for (let i = 0, j = boundary.length - 1; i < boundary.length; j = i++) {
    const [xi, zi] = boundary[i], [xj, zj] = boundary[j];
    if ((zi > z) !== (zj > z)) xs.push(((xj - xi) * (z - zi)) / (zj - zi) + xi);
  }
  return (x) => { let inside = false; for (const k of xs) if (x < k) inside = !inside; return inside; };
}
function distToBoundary(x, z) {
  let best = Infinity;
  for (let i = 0, j = boundary.length - 1; i < boundary.length; j = i++) {
    const [ax, az] = boundary[j], [bx, bz] = boundary[i];
    const dx = bx - ax, dz = bz - az, L = dx * dx + dz * dz || 1;
    const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / L));
    best = Math.min(best, Math.hypot(x - ax - t * dx, z - az - t * dz));
  }
  return best;
}
export const CAMPUS = {
  name: { ko: '대구대학교 경산캠퍼스', en: 'Daegu University Gyeongsan Campus' },
  address: { ko: '경상북도 경산시 대구대로 201', en: '201 Daegudae-ro, Gyeongsan-si, Gyeongsangbuk-do' },
  // 3D 좌표 원점 (카카오맵 기준 캠퍼스 중앙 부근)
  lat: campus.origin.lat,
  lng: campus.origin.lon,
};

// 위도·경도 → 3D 좌표(m): x=동, z=남
const MLAT = 110950, MLON = 111320 * Math.cos((campus.origin.lat * Math.PI) / 180);
export const toLocal = (lat, lon) => ({ x: (lon - campus.origin.lon) * MLON, z: -(lat - campus.origin.lat) * MLAT });
export { distToBoundary };
const nearCampus = (x, z, m) => inCampus(x, z) || distToBoundary(x, z) <= m;
// GPS 내 위치 (길찾기 출발지로도 씀)
export const ME = { id: 'me', ko: '내 위치', en: 'My location', x: null, z: null, floors: 1 };

// 1단계 분류
export const COLLEGES = [
  { id: 'main', ko: '본부·공용시설', en: 'Main & Shared' },
  { id: 'eng', ko: '공과대학', en: 'Engineering' },
  { id: 'design', ko: '디자인예술대학', en: 'Design & Arts' },
  { id: 'hum', ko: '인문대학', en: 'Humanities' },
  { id: 'soc', ko: '사회과학대학', en: 'Social Sciences' },
  { id: 'biz', ko: '경영대학', en: 'Business' },
  { id: 'edu', ko: '사범대학', en: 'Education' },
  { id: 'reh', ko: '재활과학대학', en: 'Rehabilitation Sciences' },
  { id: 'sci', ko: '생명과학대학', en: 'Life Sciences' },
  { id: 'agri', ko: '농장·온실', en: 'Farm & Greenhouses' },
  { id: 'dorm', ko: '생활관(기숙사)', en: 'Dormitories' },
  { id: 'sport', ko: '체육·여가', en: 'Sports & Leisure' },
  { id: 'unknown', ko: '이름 확인 필요', en: 'Name to be confirmed' },
];
const RULES = [
  ['공학', 'eng'], ['디자인예술', 'design'], ['인문', 'hum'], ['사회과학', 'soc'], ['경영', 'biz'], ['사범', 'edu'],
  ['재활', 'reh'], ['생명과학', 'sci'], ['학사', 'dorm'], ['생활관', 'dorm'], ['우사', 'agri'], ['6호관', 'dorm'], ['기숙사', 'dorm'], ['체육관', 'sport'], ['검도관', 'sport'], ['씨름관', 'sport'], ['수상레저', 'sport'],
  ['온실', 'agri'], ['마사', 'agri'], ['돈사', 'agri'], ['계사', 'agri'], ['농장', 'agri'], ['사육장', 'agri'], ['스마트팜', 'agri'], ['사회과학', 'soc'], ['문천관', 'edu'], ['점자도서관', 'edu'], ['유치원', 'edu'],
];
const EN = {
  'DGB평생교육관': 'DGB Lifelong Education Hall', '검도관': 'Kendo Hall', '경영2관': 'Business Hall 2', '경영대학 강당동': 'Business College Auditorium', '공공인재관': 'Public Talent Hall',
  '공동훈련센터': 'Joint Training Center', 'AZIT메이커스페이스': 'AZIT Makerspace', '공학1관': 'Engineering Hall 1', '공학2관': 'Engineering Hall 2', '공학3관': 'Engineering Hall 3', '공학7관': 'Engineering Hall 7', '공학8관': 'Engineering Hall 8',
  '교수연구동': 'Faculty Research Bldg', '국제관': 'International Hall', '기술창업HUB센터': 'Tech Startup HUB', '농장관리사': 'Farm Office', '대구사이버대학교 본교': 'Daegu Cyber University',
  '디자인예술2관': 'Design & Arts Hall 2', '디자인예술3관': 'Design & Arts Hall 3', '디자인예술5관': 'Design & Arts Hall 5', '마사': 'Stable', '문천관': 'Muncheon Hall', '물류센터': 'Logistics Center', '보건진료소': 'Health Clinic',
  '사범2관': 'Education Hall 2', '사범3관': 'Education Hall 3', '생명과학1관': 'Life Sciences Hall 1', '생명과학2관': 'Life Sciences Hall 2', '생명과학5관': 'Life Sciences Hall 5', '생명과학6관': 'Life Sciences Hall 6',
  '신애6호관': 'Sinae Dormitory 6', '신애학사1호관': 'Sinae Dormitory 1', '신애학사2호관': 'Sinae Dormitory 2', '신애학사3호관': 'Sinae Dormitory 3', '신애학사5호관': 'Sinae Dormitory 5', '신애학사7호관': 'Sinae Dormitory 7',
  '실험동물사육장': 'Lab Animal Facility', '씨름관': 'Ssireum Hall', '양액재배온실': 'Hydroponic Greenhouse', '에이스라운지': 'ACE Lounge', '영광유치원': 'Yeonggwang Kindergarten', '인문2관': 'Humanities Hall 2', '인문3관': 'Humanities Hall 3',
  '입지학사1호관': 'Ipji Dormitory 1', '입지학사2호관': 'Ipji Dormitory 2', '입지학사3호관': 'Ipji Dormitory 3', '입지학사5호관': 'Ipji Dormitory 5', '입지6호관': 'Ipji Dormitory 6', '장애학생지원센터': 'Disability Support Center',
  '재활과학2관': 'Rehabilitation Sciences Hall 2', '재활과학대학': 'College of Rehabilitation Sciences', '점자도서관': 'Braille Library', '중앙기기원': 'Central Instrument Facility', '창업보육센터2호관': 'Startup Incubation Center 2',
  '창파도서관(중앙도서관)': 'Changpa Library (Central)', '체육관': 'Gymnasium', '학생군사교육관': 'ROTC Hall', '화훼온실': 'Flower Greenhouse', '진로취업관': 'Career Center', 'HACCP교육원': 'HACCP Education Center',
  '테니스장1': 'Tennis Court 1', '테니스장2': 'Tennis Court 2', '테니스장3': 'Tennis Court 3', '농구장1': 'Basketball Court 1', '농구장2': 'Basketball Court 2',
  '서문': 'West Gate', '남동쪽 입구': 'Southeast Entrance',
  // 아래는 뜻을 옮긴 이름 (학교 공식 영문 이름이 아닐 수 있음)
  '공학6관': 'Engineering Hall 6', '기기관리동': 'Equipment Management Bldg', '다솜관': 'Dasom Hall', '라이트하우스': 'Lighthouse', '메이커스페이스': 'Makerspace', '비호생활관 후생관': 'Biho Dormitory Welfare Bldg',
  'CLIFE 라운지': 'C-LIFE Lounge', '사회과학2관': 'Social Sciences Hall 2', '사회과학3관': 'Social Sciences Hall 3', '소동물사육장': 'Small Animal Facility', '우사': 'Cattle Barn', '육묘온실': 'Seedling Greenhouse',
  '인문대학 교수동': 'Humanities Faculty Bldg', '자유열람관': 'Open Reading Hall', '창업지원관': 'Startup Support Hall', '동편복지관': 'East Welfare Hall', '향토생활관': 'Hyangto Dormitory',
  '골프장': 'Golf Course', '본관광장': 'Main Plaza', '점자음성식물원': 'Braille & Audio Garden', '휴게터': 'Rest Area', '본부동 쉼터': 'Main Building Rest Area', '농구장3': 'Basketball Court 3',
  '운동장1': 'Sports Field 1', '운동장2': 'Sports Field 2', '운동장3': 'Sports Field 3', '운동장4': 'Sports Field 4', '운동장5': 'Sports Field 5',
  '성산홀': 'Seongsan Hall', '생명과학3관': 'Life Sciences Hall 3', '디자인예술1관': 'Design & Arts Hall 1', '웅지관': 'Ungji Hall',
  '경영1관': 'Business Hall 1', '사회과학1관': 'Social Sciences Hall 1', '사범1관': 'Education Hall 1', '재활과학1관': 'Rehabilitation Sciences Hall 1',
  '공학5관': 'Engineering Hall 5', '교수학습지원관': 'Teaching & Learning Support Hall',
  '인문1관': 'Humanities Hall 1', '산학협력단': 'Industry-Academic Cooperation', '행복기숙사': 'Haengbok Dormitory',
  '정문': 'Main Gate',
};
const COLORS = { agri: '#a3a35a', main: '#2f6fd6', eng: '#f59e0b', design: '#d946ef', hum: '#10b981', soc: '#14b8a6', biz: '#06b6d4', edu: '#ec4899', reh: '#e11d48', sci: '#84cc16', dorm: '#94a3b8', sport: '#64748b', unknown: '#a8b3c4' };

// 지형 높이 (공개 고도 자료 10m 격자, 쌍선형 보간). 반환값은 캠퍼스 최저점 기준 m
const TER = (() => {
  const bytes = Uint8Array.from(atob(terrain.data), (c) => c.charCodeAt(0));
  return { ...terrain, h16: new Uint16Array(bytes.buffer) };
})();
export function rawHeight(x, z) {
  const T = TER;
  const fx = Math.min(Math.max((x - T.x0) / T.cell, 0), T.w - 1.001), fz = Math.min(Math.max((z - T.z0) / T.cell, 0), T.h - 1.001);
  const i = Math.floor(fx), j = Math.floor(fz), u = fx - i, v = fz - j;
  const at = (a, b) => T.h16[b * T.w + a] * T.scale;
  return (at(i, j) * (1 - u) + at(i + 1, j) * u) * (1 - v) + (at(i, j + 1) * (1 - u) + at(i + 1, j + 1) * u) * v;
}
export const TERRAIN = { w: TER.w, h: TER.h, cell: TER.cell, x0: TER.x0, z0: TER.z0 };
// 건물 바닥 높이: 윤곽 위 가장 낮은 지점 (비탈에선 높은 쪽이 땅에 묻힘)
const baseOf = (b) => Math.min(rawHeight(b.c[0], b.c[1]), ...b.poly.map(([x, z]) => rawHeight(x, z)));

// 강의실 번호 → 층: 4자리는 둘째 자리(7405 → 4층), 3자리는 첫째 자리(공공인재관 220 → 2층)
function roomFloor(r) { return +(r.length === 4 ? r[1] : r[0]); }
let unnamed = 0;
// 같은 이름 조각이 여럿이면 가장 큰 조각에만 출입구를 붙임 (자료는 이름 단위로 합친 윤곽 기준)
const DOOR_OWNER = {};
for (const b of campus.buildings) if (b.name && (!DOOR_OWNER[b.name] || b.area > campus.buildings.find((o) => o.id === DOOR_OWNER[b.name]).area)) DOOR_OWNER[b.name] = b.id;
const isHall = (n) => /관$|관\)$/.test(n);
export const BUILDINGS = campus.buildings.filter((b) => inCampus(b.c[0], b.c[1])).map((b) => {
  const all = b.name ? [b.name, ...b.aliases].sort((x, y) => isHall(y) - isHall(x)) : [];
  // partOf: 지도 이름표 글자에 갈려 따로 잡힌 같은 건물의 한 조각 → 그 건물의 층수·색을 따름
  const key = all.length ? all : b.partOf ? [b.partOf] : [];
  const college = key.length ? (RULES.find(([k]) => key[0].includes(k))?.[1] ?? (key.some((n) => /기숙사|학사\d/.test(n)) ? 'dorm' : 'main')) : 'unknown';
  const ko = all.length ? all.join(' · ') : b.partOf ? `${b.partOf} (일부)` : `미확인 건물 ${++unnamed}`;
  // 카카오 로드뷰로 확인한 층수가 있으면 그것을 씀 (붙은 건물은 가장 높은 값)
  const seen = key.map((n) => roadview.floors[n]).filter(Boolean);
  const vrMin = Math.max(0, ...key.map((n) => vrFix.floorsMin[n]?.[0] ?? 0));
  const seenFloors = Math.max(seen.length ? Math.max(...seen) : b.floors, vrMin);
  // 학교 시간표의 강의실 번호에 더 높은 층이 나오면 그 층수까지 올림 (예: 1607호 → 6층)
  const real = key.map((n) => roomsJson.rooms[n]).find(Boolean) || null;
  const realTop = real ? Math.max(...real.map(roomFloor)) : 0;
  let floors = Math.max(seenFloors, realTop);
  // (v0.5.9) 로드뷰로 본 부분별 모양: 날개마다 층수·층 높이·지붕이 다름 (tools/massing)
  const mass = massingJson.b[b.id] || null;
  const parts = mass ? mass.parts.map((p) => ({ ...p, floors: p.floors ?? floors })) : null;
  if (parts) floors = Math.max(...parts.map((p) => p.from + p.floors));
  const shape = key.map((n) => roadview.shape[n]).find(Boolean);
  return {
    id: b.id,
    ko,
    en: all.length ? all.map((n) => EN[n] ?? n).join(' · ') : b.partOf ? `${EN[b.partOf] ?? b.partOf} (part)` : `Unnamed building ${unnamed}`,
    part: !!b.partOf,
    partOf: b.partOf || '',
    names: all,
    named: all.length > 0,
    field: false,
    college,
    color: COLORS[college],
    floors,
    floorsChecked: seen.length > 0 || !!mass,
    floorsFromRooms: realTop > seenFloors,
    floorsFromVR: vrMin > 0 && vrMin >= realTop,
    realRooms: real,
    facilities: key.map((n) => vrFix.facilities[n]).find(Boolean) || null, // VR 투어 시설 안내
    parts, // 없으면 윤곽 전체를 같은 층수로 올림
    massSrc: mass ? mass.src : null,
    height: parts ? Math.max(...parts.map((p) => p.from * 3.8 + p.floors * p.fh + (p.roof !== 'flat' ? p.roofH : 0))) : floors * 3.8,
    podium: shape?.podium ?? floors, // 이 층까지는 전체 윤곽, 위는 탑 모양
    towerScale: shape?.towerScale ?? 1,
    poly: b.poly,
    x: b.c[0],
    z: b.c[1],
    rect: b.rect,
    area: b.area,
    base: baseOf(b),
    // 입구·출구 (tools/doors/build_doors.py): t='in' 입구(주 출입구), 'out' 출구(그 밖의 출입구). checked=로드뷰 등으로 직접 확인, 아니면 지도 보행로 기준 추정
    doors: (b.name && DOOR_OWNER[b.name] === b.id ? doorsJson.doors[b.name] || [] : []).map((d, i) => ({ id: `${b.id}-d${i}`, t: d.t, x: d.p[0], z: d.p[1], nx: d.n[0], nz: d.n[1], checked: d.src !== 'auto', src: d.src, note: d.note || '' })),
    elevator: floors >= 4, // 추정
    lounge: 1, // 추정
  };
});
// 건물 발밑 평평하게 (2026-12-05 사용자 요청): 층 선택 때 비탈 지형이 아래층 강의실을 가리지 않도록
// 윤곽에서 FLAT m 안은 건물 바닥 높이로 깎고, 그 바깥 BLEND m 동안 원래 지형으로 부드럽게 이어 줌. 지형을 낮추기만 함
const FLAT = 4, BLEND = 10;
const PADS = BUILDINGS.map((b) => {
  const xs = b.poly.map((p) => p[0]), zs = b.poly.map((p) => p[1]), r = FLAT + BLEND;
  return { poly: b.poly, base: b.base, x0: Math.min(...xs) - r, x1: Math.max(...xs) + r, z0: Math.min(...zs) - r, z1: Math.max(...zs) + r };
});
export function polyDist(poly, x, z) { // 윤곽 밖이면 가장 가까운 변까지 거리, 안이면 0
  let inside = false, d2 = Infinity;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, zi] = poly[i], [xj, zj] = poly[j];
    if ((zi > z) !== (zj > z) && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) inside = !inside;
    const dx = xj - xi, dz = zj - zi, L = dx * dx + dz * dz;
    const t = L ? Math.max(0, Math.min(1, ((x - xi) * dx + (z - zi) * dz) / L)) : 0;
    const ex = xi + t * dx - x, ez = zi + t * dz - z;
    d2 = Math.min(d2, ex * ex + ez * ez);
  }
  return inside ? 0 : Math.sqrt(d2);
}
export function heightAt(x, z) {
  let h = rawHeight(x, z);
  for (const p of PADS) {
    if (x < p.x0 || x > p.x1 || z < p.z0 || z > p.z1 || p.base >= h) continue;
    const d = polyDist(p.poly, x, z);
    if (d >= FLAT + BLEND) continue;
    const t = d <= FLAT ? 0 : (d - FLAT) / BLEND, s = t * t * (3 - 2 * t);
    h = Math.min(h, p.base + (h - p.base) * s);
  }
  return h;
}
// 이름 있는 건물 → 핀 표시된 미확인 건물 → 나머지 순으로 정렬
BUILDINGS.sort((a, b) => (b.named - a.named) || a.ko.localeCompare(b.ko, 'ko', { numeric: true }));

// 주차장: OpenStreetMap 주차장 위치
export const PARKING = parking.lots.filter((l) => inCampus(l.p[0], l.p[1])).map((l) => ({ ko: l.name, en: l.name.replace('주차장', 'Parking '), kind: 'p', x: l.p[0], z: l.p[1] }));
// 이름이 모두 '주차장'이라 가장 가까운 건물로 구분
PARKING.forEach((p, i) => {
  p.id = 'pk' + i;
  p.near = BUILDINGS.filter((b) => b.named).reduce((a, b) => { const d = polyDist(b.poly, p.x, p.z); return d < a.d ? { b, d } : a; }, { d: Infinity }).b;
});
export const LANDMARKS = campus.landmarks.filter((l) => l.kind !== 'g' && inCampus(l.p[0], l.p[1])).map((l, i) => ({ id: 'lm' + i, ko: l.name, en: EN[l.name] ?? l.name, kind: l.kind, x: l.p[0], z: l.p[1] }));
export const GATES = campus.gates.map((g, i) => ({ id: 'gate' + i, ko: g.name + (i === 0 ? '' : '(추정)'), en: (EN[g.name] ?? g.name) + (i === 0 ? '' : ' (est.)'), x: g.p[0], z: g.p[1] })).filter((g) => nearCampus(g.x, g.z, 40));

// 지면 범위 (m)
const GR = campus.ground;
export const GROUND = { w: GR.w, h: GR.h, cx: GR.x0 + GR.w / 2, cz: GR.z0 + GR.h / 2 };

// 길찾기 격자
//  v0.5.6(enc 'rle3', 1m): 카카오맵 지도에서 뽑은 보행 격자. 0=못 감 1=인도·보행로·광장 2=차도 가장자리 3=차도 안쪽
//   4=횡단보도 5=잔디·공터 6=건물. 캠퍼스 선 밖 30m 넘는 곳은 만들 때 이미 0으로 구움
//  이전 판(2비트 패킹, 3m): 0=불가 1=길 2=건물 내부 3=잔디
export const GRID = (() => {
  const g = campus.grid;
  const bytes = Uint8Array.from(atob(g.data), (c) => c.charCodeAt(0));
  const cells = new Uint8Array(g.w * g.h);
  if (g.enc === 'rle3') {
    let o = 0;
    for (let i = 0; i < bytes.length; ) {
      let x = 0, sh = 0, b;
      do { b = bytes[i++]; x += (b & 127) * 2 ** sh; sh += 7; } while (b & 128);
      const v = x % 8, n = Math.floor(x / 8);
      if (v) cells.fill(v, o, o + n);
      o += n;
    }
    return { w: g.w, h: g.h, cell: g.cell, x0: g.x0, z0: g.z0, cells, walk: true };
  }
  for (let i = 0; i < cells.length; i++) cells[i] = (bytes[i >> 2] >> ((i & 3) * 2)) & 3;
  // 파란 선 밖은 길찾기에서 제외 (선 바깥 30m까지는 출입구 연결용으로 남김)
  for (let r = 0; r < g.h; r++) for (let c = 0; c < g.w; c++) {
    const i = r * g.w + c;
    if (cells[i] && !nearCampus(g.x0 + (c + 0.5) * g.cell, g.z0 + (r + 0.5) * g.cell, 30)) cells[i] = 0;
  }
  return { w: g.w, h: g.h, cell: g.cell, x0: g.x0, z0: g.z0, cells, walk: false };
})();
// 횡단보도 줄무늬·노면 화살표 (카카오맵 지도에서 뽑음, 3D 바닥에 그림)
export const MARKS = campus.marks || { crosswalks: [], arrows: [] };

// 강의실 번호(예시): 층 + 2자리. 예) 3층 → 301, 302 ...
// 층별 안내도가 있는 건물(plans.json): 실제 방 배치
export function planOf(b, floor) {
  const P = (b.names || []).map((n) => plans[n]).find(Boolean);
  return P ? P.floors[String(floor)] || null : null;
}
// 강의실 번호 → 층 (안내도 건물은 목록에서 찾음, 아니면 '301' → 3층)
export function floorOfRoom(b, num) {
  for (let f = 1; f <= b.floors; f++) if (roomsOf(b, f).some((r) => r.toLowerCase() === num.toLowerCase())) return f;
  return 0;
}
export function roomsOf(b, floor) {
  const plan = planOf(b, floor);
  if (plan) return [...plan.top, ...plan.bottom].map((r) => r[1]).filter(Boolean);
  // 학교 강의시간표에 나온 실제 강의실 번호 (rooms.json). 수업 없는 층은 빈 목록
  if (b.realRooms) return b.realRooms.filter((r) => roomFloor(r) === floor);
  const L = Math.max(b.rect.w, b.rect.d);
  const n = Math.min(14, Math.max(4, Math.round(L / 9)));
  return Array.from({ length: n }, (_, i) => `${floor}${String(i + 1).padStart(2, '0')}`);
}

// 공학관 구름다리 (위치는 사용자 설명과 항공 사진 대조, 층은 사용자 설명)
export const BRIDGES = bridges.bridges;
