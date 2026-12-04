# 출처와 라이선스 (v0.5)

이 앱은 **대구대학교 공식 앱이 아닌** 컴퓨터정보공학부 학생 팀의 학습용 프로젝트입니다.

## 사용한 오픈소스
| 이름 | 쓰는 곳 | 라이선스 |
|---|---|---|
| three.js | 3D 화면 | MIT |
| Capacitor (@capacitor/core, cli, android, ios) | 안드로이드 앱 | MIT |
| Vite | 빌드 도구 (앱에 들어가지 않음) | MIT |
| Leaflet | v0.4까지 실제 지도. v0.5 앱에서는 쓰지 않음 | BSD-2-Clause |

## 지도·자료 출처
| 자료 | 파일 | 출처 |
|---|---|---|
| 실제 지도 | public/kakao-map.html | 카카오맵 '지도 퍼가기'(약도) 공식 삽입 소스. 지도 © Kakao |
| 건물 윤곽·길·바닥 그림·주차장 | src/campus/campus.json, parking.json, public/campus/ground.jpg | 카카오맵 화면을 보고 만든 자료 (v0.5 점검 결과 참고) |
| 건물 이름·좌표 | campus.json | 카카오맵 장소 검색 좌표 |
| 층수 | roadview.json | 카카오 로드뷰를 보고 센 값 |
| 지형 높낮이 | terrain.json | AWS Terrain Tiles (Mapzen). SRTM 등 공개 고도 자료 기반 |
| 강의실 번호 | rooms.json | 대구대학교 홈페이지 강의시간표 PDF에 나온 건물-강의실 표기 (사실 정보만 옮김) |
| 건물 안 시설, 층수 일부 | vr_fixes.json | 대구대 VR 캠퍼스 투어의 시설 이름 (사진·영상은 쓰지 않음) |
| 공학5관·공학7관 층 배치 | plans.json | 팀원이 직접 찍은 건물 층별 안내판 사진을 보고 옮김 (사진은 저장소에 없음) |

지도 캡처·스크린샷 원본은 저장소에 올리지 않습니다 (.gitignore).
