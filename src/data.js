// 대구대학교 경산캠퍼스 데이터 (1차 버전)
// ⚠️ 주의: 건물 이름·위치·층수·강의실 번호는 실측 자료가 없어 "추정/예시"로 넣은 값입니다.
//    팀에서 실제 캠퍼스 배치도와 학교 자료를 받아 이 파일만 고치면 지도 전체가 바뀝니다.
//    좌표는 미터 단위 로컬 좌표(x: 동쪽 +, z: 남쪽 +). 원점은 캠퍼스 중앙 광장(추정).

export const CAMPUS = {
  name: { ko: '대구대학교 경산캠퍼스', en: 'Daegu University Gyeongsan Campus' },
  address: { ko: '경상북도 경산시 대구대로 201', en: '201 Daegudae-ro, Gyeongsan-si, Gyeongsangbuk-do' },
  // 공개 지도 서비스(unirank 지도 임베드) 기준 대략적 중심 좌표 — 확인 필요
  lat: 35.90315,
  lng: 128.85120,
};

// 단과대학(1단계 선택) — 위키백과 영문판의 단과대학 구성을 참고, 한글 명칭은 추정
export const COLLEGES = [
  { id: 'main', ko: '본부·공용시설', en: 'Main & Shared Facilities' },
  { id: 'eng', ko: '공과대학', en: 'College of Engineering' },
  { id: 'ict', ko: '정보통신대학', en: 'College of ICT' },
  { id: 'hum', ko: '인문대학', en: 'College of Humanities' },
  { id: 'soc', ko: '사회과학대학', en: 'College of Social Sciences' },
  { id: 'biz', ko: '경상대학', en: 'College of Economics & Business' },
  { id: 'law', ko: '법·행정대학', en: 'College of Law & Public Admin.' },
  { id: 'sci', ko: '자연과학대학', en: 'College of Natural Sciences' },
  { id: 'edu', ko: '사범대학', en: 'College of Education' },
  { id: 'reh', ko: '재활과학대학', en: 'College of Rehabilitation Sciences' },
  { id: 'art', ko: '조형예술대학', en: 'College of Arts & Design' },
];

// 건물(2단계) — floors: 층수(3단계), w/d/h: 가로/세로/층고 기준 크기(m)
// code: 강의실 번호 앞자리, lounge: 라운지가 있는 층, elevator: 엘리베이터 유무
export const BUILDINGS = [
  { id: 'seongsan', college: 'main', ko: '성산홀(본관)', en: 'Seongsan Hall (Main)', x: 0, z: -40, w: 70, d: 26, floors: 5, code: 'S', lounge: 1, elevator: true, color: '#2f6fd6' },
  { id: 'library', college: 'main', ko: '중앙도서관', en: 'Central Library', x: -120, z: 10, w: 56, d: 44, floors: 5, code: 'L', lounge: 2, elevator: true, color: '#3b82f6' },
  { id: 'union', college: 'main', ko: '학생회관', en: 'Student Union', x: 110, z: 40, w: 50, d: 30, floors: 4, code: 'U', lounge: 1, elevator: true, color: '#0ea5e9' },
  { id: 'gym', college: 'main', ko: '체육관', en: 'Gymnasium', x: 230, z: 170, w: 70, d: 50, floors: 2, code: 'G', lounge: 1, elevator: true, color: '#64748b' },
  { id: 'dorm', college: 'main', ko: '생활관(기숙사)', en: 'Dormitory', x: 300, z: -170, w: 40, d: 90, floors: 8, code: 'D', lounge: 1, elevator: true, color: '#94a3b8' },
  { id: 'eng1', college: 'eng', ko: '공학1관', en: 'Engineering Hall 1', x: 170, z: -60, w: 60, d: 24, floors: 5, code: '1', lounge: 1, elevator: true, color: '#f59e0b' },
  { id: 'eng2', college: 'eng', ko: '공학2관', en: 'Engineering Hall 2', x: 175, z: -120, w: 60, d: 24, floors: 5, code: '2', lounge: 3, elevator: false, color: '#f59e0b' },
  { id: 'eng7', college: 'eng', ko: '공학7관', en: 'Engineering Hall 7', x: 240, z: -40, w: 34, d: 60, floors: 7, code: '7', lounge: 4, elevator: true, color: '#f97316' },
  { id: 'ict', college: 'ict', ko: '정보통신대학관', en: 'ICT Hall', x: 100, z: -150, w: 56, d: 28, floors: 6, code: 'I', lounge: 2, elevator: true, color: '#8b5cf6' },
  { id: 'hum', college: 'hum', ko: '인문대학관', en: 'Humanities Hall', x: -200, z: -80, w: 60, d: 24, floors: 5, code: 'H', lounge: 1, elevator: true, color: '#10b981' },
  { id: 'soc', college: 'soc', ko: '사회과학대학관', en: 'Social Sciences Hall', x: -110, z: -120, w: 56, d: 24, floors: 5, code: 'P', lounge: 2, elevator: true, color: '#14b8a6' },
  { id: 'biz', college: 'biz', ko: '경상대학관', en: 'Business Hall', x: -230, z: 50, w: 50, d: 28, floors: 5, code: 'B', lounge: 1, elevator: true, color: '#06b6d4' },
  { id: 'law', college: 'law', ko: '법·행정대학관', en: 'Law & Admin. Hall', x: -260, z: -10, w: 30, d: 50, floors: 4, code: 'W', lounge: 2, elevator: false, color: '#22c55e' },
  { id: 'sci', college: 'sci', ko: '자연과학대학관', en: 'Natural Sciences Hall', x: 20, z: -170, w: 60, d: 26, floors: 5, code: 'N', lounge: 1, elevator: true, color: '#84cc16' },
  { id: 'edu', college: 'edu', ko: '사범대학관', en: 'Education Hall', x: -40, z: 130, w: 58, d: 26, floors: 4, code: 'E', lounge: 1, elevator: true, color: '#ec4899' },
  { id: 'reh', college: 'reh', ko: '재활과학대학관', en: 'Rehabilitation Sciences Hall', x: 60, z: 140, w: 50, d: 28, floors: 4, code: 'R', lounge: 1, elevator: true, color: '#e11d48' },
  { id: 'art', college: 'art', ko: '조형예술대학관', en: 'Arts & Design Hall', x: -170, z: 150, w: 44, d: 44, floors: 4, code: 'A', lounge: 2, elevator: true, color: '#d946ef' },
];

// 길찾기 그래프 노드 — 'gate_*' 출입문, 'j_*' 교차로, 'b_*' 건물 입구
export const NODES = {
  gate_main: { x: 0, z: 300, ko: '정문', en: 'Main Gate' },
  gate_west: { x: -340, z: 60, ko: '서문', en: 'West Gate' },
  gate_east: { x: 340, z: 60, ko: '동문', en: 'East Gate' },
  j_plaza: { x: 0, z: 30 },
  j_south: { x: 0, z: 200 },
  j_sw: { x: -120, z: 90 },
  j_se: { x: 130, z: 100 },
  j_w: { x: -200, z: 0 },
  j_nw: { x: -160, z: -60 },
  j_n: { x: 40, z: -110 },
  j_ne: { x: 160, z: -10 },
  j_e: { x: 260, z: 60 },
  j_far_ne: { x: 260, z: -120 },
};
// 건물 입구 노드는 건물 남쪽 면 중앙에 자동 생성
for (const b of BUILDINGS) NODES['b_' + b.id] = { x: b.x, z: b.z + b.d / 2 + 4, building: b.id };

// 간선: [a, b, 옵션]  stairs: 계단 포함(휠체어 불가), covered: 지붕/실내 연결통로, slope: 경사로
export const EDGES = [
  ['gate_main', 'j_south', {}],
  ['j_south', 'j_plaza', { stairs: true }], // 중앙 계단(추정)
  ['j_south', 'j_sw', { slope: true }],
  ['j_south', 'j_se', { slope: true }],
  ['j_sw', 'j_plaza', {}],
  ['j_se', 'j_plaza', {}],
  ['gate_west', 'j_w', {}],
  ['gate_west', 'j_sw', {}],
  ['gate_east', 'j_e', {}],
  ['j_w', 'j_sw', {}],
  ['j_w', 'j_nw', { stairs: true }],
  ['j_w', 'j_plaza', {}],
  ['j_nw', 'j_n', {}],
  ['j_plaza', 'j_n', { stairs: true }],
  ['j_plaza', 'j_ne', {}],
  ['j_ne', 'j_n', {}],
  ['j_ne', 'j_far_ne', {}],
  ['j_ne', 'j_e', {}],
  ['j_se', 'j_e', {}],
  ['j_far_ne', 'j_e', {}],
  ['j_nw', 'j_sw', { slope: true }],
  // 건물 입구 연결
  ['b_seongsan', 'j_plaza', { covered: true }],
  ['b_library', 'j_sw', {}],
  ['b_library', 'j_plaza', { covered: true }], // 도서관-본관 회랑(추정)
  ['b_union', 'j_se', {}],
  ['b_union', 'j_plaza', { covered: true }],
  ['b_gym', 'j_e', {}],
  ['b_dorm', 'j_far_ne', {}],
  ['b_eng1', 'j_ne', {}],
  ['b_eng2', 'j_far_ne', {}],
  ['b_eng2', 'b_eng1', { covered: true }], // 공학관 연결 통로(추정)
  ['b_eng7', 'j_ne', {}],
  ['b_eng7', 'b_eng1', { covered: true }],
  ['b_ict', 'j_n', {}],
  ['b_ict', 'b_eng2', { covered: true, stairs: true }],
  ['b_hum', 'j_nw', {}],
  ['b_soc', 'j_nw', {}],
  ['b_soc', 'b_hum', { covered: true }],
  ['b_biz', 'j_w', {}],
  ['b_law', 'j_w', {}],
  ['b_law', 'b_biz', { covered: true }],
  ['b_sci', 'j_n', {}],
  ['b_edu', 'j_sw', {}],
  ['b_edu', 'j_south', {}],
  ['b_reh', 'j_se', { slope: true }],
  ['b_reh', 'j_south', {}],
  ['b_art', 'j_sw', {}],
];

// 강의실 이름 규칙(예시): 건물코드 + 층 + 호수 2자리. 예) 공학7관 3층 5호 → 7305
export function roomsOf(b, floor) {
  const n = Math.max(6, Math.round(b.w / 8));
  const rooms = [];
  for (let i = 1; i <= n; i++) rooms.push(`${b.code}${floor}${String(i).padStart(2, '0')}`);
  return rooms;
}
