# 출처와 라이선스 (v0.5)

이 앱은 **대구대학교 공식 앱이 아닌** 컴퓨터정보공학부 학생 팀의 학습용 프로젝트입니다.

## 사용한 오픈소스
| 이름 | 쓰는 곳 | 라이선스 |
|---|---|---|
| three.js | 3D 화면 | MIT |
| Capacitor (@capacitor/core, cli, android, ios) | 안드로이드 앱 | MIT |
| Vite | 빌드 도구 (앱에 들어가지 않음) | MIT |

## 지도·자료 출처
| 자료 | 파일 | 출처 |
|---|---|---|
| 실제 지도 | public/kakao-map.html | 카카오맵 '지도 퍼가기'(약도) 공식 삽입 소스. 지도 © Kakao |
| 길·운동장·물·숲·주차장 (v0.5.2까지는 건물 윤곽도) | src/campus/campus.json, parking.json, tools/osm/osm_campus.txt | **© OpenStreetMap 기여자**, [ODbL 1.0](https://opendatacommons.org/licenses/odbl/) (openstreetmap.org/copyright). 2026-12-04에 받은 자료. 위치는 옮기지 않음(스카이뷰 대조 결과 OSM 위치가 맞고, 옛 카카오 기반 자료가 북쪽으로 약 19m 어긋나 있었음. 그래서 boundary.json·bridges.json을 서쪽 5.9m·남쪽 18.8m 옮김) |
| 건물 윤곽(거의 전부) | tools/osm/kakao_trace.json → campus.json (`src: kakao-trace`) | **사용자 결정(2026-12-05)으로 카카오맵 지도뷰(2단계 확대) 화면의 건물 모양을 그대로 따라 그림.** 내장 브라우저 화면 22장에서 건물 색을 골라 이어 붙이고 다각형으로 바꾼 뒤, 이름·층수는 기존 건물과 겹치는 곳에서 가져옴. 지도 © Kakao. 카카오맵 화면에서 파생된 모양이므로 카카오 이용약관 위험이 있음을 사용자가 알고 결정함. 화면 캡처 자체는 저장소에 넣지 않음. 카카오 지도에서 못 찾은 4곳(라이트하우스 남쪽 부분 등)과 공학7관·5관(사용자 제공 캡처)은 이전 윤곽 유지 |
| 차도·인도(보행로·광장)·횡단보도·노면 화살표, 길찾기 보행 격자 (v0.5.6) | tools/kakao_roads/roads_05m.png, marks.json → campus.json(`grid`, `marks`), public/campus/ground.jpg | **사용자 요청(2026-12-05)으로 카카오맵 최대 확대(1단계) 지도의 길 색을 골라 만듦.** 사용자 PC 내장 브라우저에서 지도 타일 759장을 받아 이어 붙인 뒤 건물 윤곽과 맞춰(동 -1.5m, 남 +7.0m) 차도(흰색)·보행로(옅은 색)·횡단보도 줄(베이지)·화살표(회색)만 뽑음. 지도 © Kakao. 카카오맵에서 파생된 자료이므로 v0.5.3과 같은 약관 위험이 있음. 지도 타일·모자이크 자체는 저장소에 넣지 않음 |
| 공학7관·공학5관 윤곽 | tools/osm/extra_buildings.json (id u-eng7, u-eng5, u-eng5-s) | **사용자(팀원)가 제공한 카카오맵 지도뷰 캡처를 사용자 요청으로 그대로 따라 그림** (2026-12-05). 카카오맵 화면에서 파생된 모양이므로 카카오 이용약관 위험이 있음을 알고 결정함. v0.5.3에서 전체 건물로 넓힘 |
| OSM에 없는 건물 24곳 (위치·이름·층수용, 윤곽은 v0.5.3부터 위 지도 따라 그림) | tools/osm/extra_buildings.json | 카카오 장소 검색으로 위치를 찾고 카카오맵 스카이뷰를 눈으로 보며 모서리를 읽은 단순 사각형(문천관만 ㄱ자). 지도 화면·사진은 저장하거나 따라 그리지 않음. 층수는 로드뷰로 센 곳 외엔 추정. 이름 없는 8곳(id u-*)은 2026-12-05 지도뷰 대조로 추가 |
| 바닥 그림 | public/campus/ground.jpg | 위 OSM 자료로 `tools/osm/build_osm.py`가 직접 그린 그림 (ODbL 파생 자료) |
| 건물 이름 | tools/osm/names.json → campus.json | 학교 안내·VR 투어·팀 확인으로 정한 지금 이름. OSM 옛 이름은 `osmName`에 남김 |
| 층수 | roadview.json | 카카오 로드뷰를 사람이 보고 센 숫자 (사진은 쓰지 않음) |
| 건물 입구·출구 (v0.5.7) | tools/doors/doors_checked.json → src/campus/doors.json | 확인분: 카카오 로드뷰를 보고 문이 보이는 방향(사진 위치·방위각)만 적고, 대구대 VR 캠퍼스 투어(modooground.com) 사진과 대조. 나머지는 카카오맵 지도에서 뽑은 보행로가 건물 벽에 닿는 곳으로 추정. 사진은 저장하거나 쓰지 않음 |
| 지형 높낮이 | terrain.json | AWS Terrain Tiles (Mapzen). SRTM 등 공개 고도 자료 기반 |
| 강의실 번호 | rooms.json | 대구대학교 홈페이지 강의시간표 PDF에 나온 건물-강의실 표기 (사실 정보만 옮김) |
| 건물 안 시설, 층수 일부 | vr_fixes.json | 대구대 VR 캠퍼스 투어의 시설 이름 (사진·영상은 쓰지 않음) |
| 공학5관·공학7관 층 배치 | plans.json | 팀원이 직접 찍은 건물 층별 안내판 사진을 보고 옮김 (사진은 저장소에 없음) |

| 캠퍼스 범위 선 | boundary.json | 팀이 직접 그린 범위 |

지도 캡처·스크린샷 원본은 저장소에 올리지 않습니다 (.gitignore).
v0.4까지 쓰던 카카오맵 화면 기반 건물 윤곽·바닥 그림·변환 스크립트(tools/kakao)는 v0.5에서 저장소에서 뺐습니다. 이전 커밋 기록에는 남아 있습니다.
