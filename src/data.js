// 대구대학교 경산캠퍼스 데이터 (v0.2)
// 건물 윤곽·길·호수는 팀이 준 캠퍼스 지도 캡처를 tools/build_campus.py 로 변환한 것입니다 (src/campus/campus.json).
// ⚠️ 추정 값: 축척(1px = 3m), 층수, 강의실 번호, 정문 위치. 이름 없는 건물은 '이름 확인 필요'로 표시됩니다.
import campus from './campus/campus.json';

export const CAMPUS = {
  name: { ko: '대구대학교 경산캠퍼스', en: 'Daegu University Gyeongsan Campus' },
  address: { ko: '경상북도 경산시 대구대로 201', en: '201 Daegudae-ro, Gyeongsan-si, Gyeongsangbuk-do' },
  // 지도 사진의 '대구대학교' 핀(원점) 위치 — 공개 지도 기준 대략값, 확인 필요
  lat: 35.90315,
  lng: 128.8512,
};
export const RAW = campus;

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
  { id: 'sci', ko: '생명과학', en: 'Life Sciences' },
  { id: 'dorm', ko: '생활관(기숙사)', en: 'Dormitories' },
  { id: 'sport', ko: '체육·여가', en: 'Sports & Leisure' },
  { id: 'unknown', ko: '이름 확인 필요', en: 'Name to be confirmed' },
];
const RULES = [
  ['공학', 'eng'], ['디자인예술', 'design'], ['인문', 'hum'], ['사회과학', 'soc'], ['경영', 'biz'], ['사범', 'edu'],
  ['재활', 'reh'], ['생명과학', 'sci'], ['학사', 'dorm'], ['기숙사', 'dorm'], ['골프', 'sport'], ['야구장', 'sport'],
];
const EN = {
  '골프연습장': 'Golf Practice Range', '입지학사 2호관': 'Ipji Dormitory 2', '신애학사 7호관': 'Sinae Dormitory 7', '평생교육관': 'Lifelong Education Hall',
  '성산홀': 'Seongsan Hall', '생명과학3관': 'Life Sciences Hall 3', '디자인예술1관': 'Design & Arts Hall 1', '웅지관': 'Ungji Hall',
  '경영1관': 'Business Hall 1', '사회과학1관': 'Social Sciences Hall 1', '사범1관': 'Education Hall 1', '재활과학1관': 'Rehabilitation Sciences Hall 1',
  '공학5관': 'Engineering Hall 5', '창업보육센터 2호관': 'Startup Incubation Center 2', '교수학습지원관': 'Teaching & Learning Support Hall',
  '디자인예술대학 5호관': 'Design & Arts Hall 5', '인문1관': 'Humanities Hall 1', '산학협력단': 'Industry-Academic Cooperation', '행복기숙사': 'Haengbok Dormitory',
  '야구장': 'Baseball Field', '비호동산': 'Biho Hill', '사랑광장': 'Sarang Plaza', '상림못': 'Sangnim Pond', '연지': 'Yeonji Pond', '축구장': 'Soccer Field',
  '늘푸른테마공원': 'Neulpureun Theme Park', '대구대학교(대표 위치)': 'Daegu University (map pin)', '정문': 'Main Gate', '서쪽 입구': 'West Entrance', '동쪽 입구': 'East Entrance',
};
const COLORS = { main: '#2f6fd6', eng: '#f59e0b', design: '#d946ef', hum: '#10b981', soc: '#14b8a6', biz: '#06b6d4', edu: '#ec4899', reh: '#e11d48', sci: '#84cc16', dorm: '#94a3b8', sport: '#64748b', unknown: '#a8b3c4' };

let unnamed = 0;
export const BUILDINGS = campus.buildings.map((b) => {
  const college = b.name ? (RULES.find(([k]) => b.name.includes(k))?.[1] ?? 'main') : 'unknown';
  const ko = b.name ?? `미확인 건물 ${++unnamed}`;
  return {
    id: b.id,
    ko,
    en: b.name ? EN[b.name] ?? b.name : `Unnamed building ${unnamed}`,
    named: !!b.name,
    pinned: !!b.pinned,
    field: b.field,
    college,
    color: COLORS[college],
    floors: Math.max(b.floors, b.field ? 0 : 1),
    poly: b.poly,
    x: b.c[0],
    z: b.c[1],
    rect: b.rect,
    area: b.area,
    elevator: b.floors >= 4, // 추정
    lounge: 1, // 추정
  };
});
// 이름 있는 건물 → 핀 표시된 미확인 건물 → 나머지 순으로 정렬
BUILDINGS.sort((a, b) => (b.named - a.named) || (b.pinned - a.pinned) || a.ko.localeCompare(b.ko, 'ko'));

export const LANDMARKS = campus.landmarks.map((l) => ({ ko: l.name, en: EN[l.name] ?? l.name, x: l.p[0], z: l.p[1] }));
export const GATES = campus.gates.map((g, i) => ({ id: 'gate' + i, ko: g.name + (i === 0 ? '(추정)' : ''), en: EN[g.name] ?? g.name, x: g.p[0], z: g.p[1] }));

// 지면 (지도 사진 전체 범위, 미터)
const [IW, IH] = campus.image, [OX, OY] = campus.origin_px, S = campus.scale;
export const GROUND = { w: IW * S, h: IH * S, cx: (IW / 2 - OX) * S, cz: (IH / 2 - OY) * S };

// 강의실 번호(예시): 층 + 2자리. 예) 3층 → 301, 302 ...
export function roomsOf(b, floor) {
  const L = Math.max(b.rect.w, b.rect.d);
  const n = Math.min(14, Math.max(4, Math.round(L / 9)));
  return Array.from({ length: n }, (_, i) => `${floor}${String(i + 1).padStart(2, '0')}`);
}
