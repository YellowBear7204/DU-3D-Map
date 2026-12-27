# 대구대학교 3D맵 (v0.6.1)

> **대구대학교 공식 앱이 아닌** 컴퓨터정보공학부 학생 팀의 학습용 프로젝트입니다. 출처와 라이선스는 [NOTICE.md](NOTICE.md)를 보세요.

대구대학교 경산캠퍼스(경상북도 경산시 대구대로 201)를 3D로 보여 주는 **웹 사이트 + 모바일 앱**입니다.
팀 기획서 「대구대학교 3D 맵 시스템」의 기능 중 웹/앱 1차 버전으로 만들 수 있는 부분을 구현했습니다.

- 🌐 **웹 사이트**: https://yellowbear7204.github.io/DU-3D-Map/
- 📱 **안드로이드 APK**: [Releases › v0.6.1](https://github.com/YellowBear7204/DU-3D-Map/releases/tag/v0.6.1)에서 `DU-3D-Map.apk` 다운로드
- `main`에 커밋하면 GitHub Actions(`.github/workflows/deploy.yml`)가 웹 사이트를 다시 배포하고 APK를 새로 만듭니다.

## 구현된 기능 (기획서 대응)

| 기획서 항목 | 구현 내용 |
|---|---|
| 단계별 선택 UI (대학 → 건물 → 층) | 탐색 탭의 3단계 드롭다운. 선택하면 3D 카메라가 해당 건물로 이동 |
| 360° 인터랙티브 컨트롤 | 마우스 드래그·휠 / 터치 회전·핀치 확대, 건물 클릭 시 선택 |
| 층별 분리 조작 | 층을 고르면 위층이 들어 올려지고 해당 층 평면(강의실·계단·엘리베이터·라운지)이 보임 |
| 배리어 프리 동선 | 잔디·공터를 크게 피하고 엘리베이터로 안내(계단 위치 데이터는 아직 없음) |
| 보행 길찾기 / 우천 모드 | 카카오맵 지도에서 뽑은 1m 보행 격자 위 A*. 인도·보행로 우선, 차도는 가장자리로 걷고 건널 때는 횡단보도로, 건물은 통과하지 않음(우천 모드만 실내 통과). 경로는 파란 선과 가는 방향 화살표로 표시 |
| 건물 모양 (v0.5.9) | 위에서 본 윤곽을 같은 높이로 올리던 방식 대신, 카카오 로드뷰 사진을 보고 건물마다 날개별 층수·높이·지붕(박공·모임지붕)을 넣음(54개 건물). 높은 탑과 낮은 기단, 낮은 부속동처럼 높이가 다른 부분을 나눠 그림. 사진에 안 보인 부분은 지어내지 않고 이전 층수를 씀. `tools/massing/massing_checked.json`에 적고 `python3 tools/massing/build_massing.py`로 `src/campus/massing.json` 생성 |
| 건물 입구·출구 (v0.5.9에서 제거) | 위치가 맞지 않아 사용자 요청으로 모두 뺌. 길찾기는 예전처럼 건물 앞 길을 씀 |
| ⚡ 빠른 길찾기 | 입구·출구 자료가 없어 지금은 일반 길찾기와 같은 결과 |
| 내 위치에서 길찾기 | 출발 기본값이 '내 위치'(기기 GPS). 경로 찾기를 누르면 위치를 받아 바로 경로를 그리고, 10m 넘게 움직이면 다시 그림. 캠퍼스 밖이면 가장 가까운 출입구부터 안내 |
| 다국어 (유학생) | 한국어 / English 전환 |
| 디바이스 토글 (Web / Mobile) | 화면 크기에 맞춰 자동 전환 + 웹에서 '모바일' 미리보기 토글. 모바일은 패널을 접은 채로 시작하고 3D 캠퍼스 전체가 화면에 맞게 보임 |
| 검색 | 건물 이름, 건물+강의실(예: `공학7관 7305`), 강의실 번호만(예: `7305`, 층별 안내도·시간표 자료가 있는 건물), 건물 안 시설(예: `카페`, `편의점`). ↑↓·Enter로 이동(강의실 번호가 틀리면 그 건물로). 최근 본 곳 5개를 기기에만 저장 |
| 강의실 강조 (v0.6.1) | 층별 안내도가 있는 건물(공학5·7관)은 찾은 강의실을 3D에서 빨간색으로 표시. 안내도가 없는 건물은 층까지만 안내 |
| 링크 공유 (v0.6.1) | 건물·강의실은 `#b=공학7관&r=7305`, 길찾기는 `#from=정문&to=성산홀` 주소로 바로 열림 |
| 오르막·내리막 (v0.6.1) | 경로를 따라 지형 높이를 재어 합계를 표시(공개 고도 자료 기준, 근삿값) |
| 실제 지도 | 카카오맵 '지도 퍼가기' 공식 약도를 격리된 iframe으로 표시 |
| 모바일 앱 | PWA(홈 화면 설치·오프라인) + Capacitor 안드로이드 프로젝트(`android/`) |

## 캠퍼스 데이터 (v0.5.5)

- **건물 윤곽**: 사용자 결정으로 카카오맵 지도 화면(2단계 확대)의 건물 모양을 그대로 따라 그렸습니다(`tools/osm/kakao_trace.json`, 지도 © Kakao, NOTICE 참고). 이름·층수는 아래 자료를 따릅니다.
- **길·운동장·물·숲·주차장**: OpenStreetMap(© OpenStreetMap 기여자, ODbL) 자료(`tools/osm/osm_campus.txt`)를 `tools/osm/build_osm.py`로 변환합니다. 바닥 그림(`public/campus/ground.jpg`)도 이 자료로 직접 그립니다. 건물 105곳(이름 79곳, 지도에서 나뉜 부분 포함). 공학7관·공학5관은 사용자가 준 카카오맵 캡처 윤곽을 따라 그렸습니다.
- **건물 이름**: OSM에는 옛 이름(예: 공과대학 7호관)이 많아, 학교 안내·VR 투어·팀 확인으로 정한 지금 이름을 `tools/osm/names.json`에 OSM 건물 번호별로 적어 둡니다.
- **층수**: 카카오 로드뷰를 보고 센 숫자(`roadview.json`, ±1층), VR 투어(`vr_fixes.json`), 학교 강의시간표의 강의실 번호(`rooms.json`), OSM 층수 순으로 씁니다. 나머지는 추정(5층).
- **층 배치**: 공학5관·공학7관은 층별 안내판 사진을 보고 옮긴 실제 배치(`plans.json`, 교수 연구실 이름은 넣지 않음). 방 위치·크기는 건물 윤곽의 실제 폭에 맞춰 늘이거나 줄입니다(`src/planfit.js`). 층마다 그 층에 실제로 있는 건물 부분(로드뷰로 본 날개별 층수)에만 방을 놓습니다. 공학7관 1층 동쪽으로 튀어나온 낮은 부속동은 통째로 7102A호 강당이고, 2~7층은 본동에만 엘리베이터·강의실을 배치합니다. 다른 건물은 예시 배치.
- **지형 높낮이**: AWS Terrain Tiles(SRTM 기반)를 10m 격자로(`tools/terrain/build_terrain.py`).
- **구름다리**: 공학7관 3층 ↔ 공학5관 3층, 공학5관·공학3관 → 공학6관 2층 (`bridges.json`).

### ⚠️ 추정 값과 빠진 건물
- 층수를 확인 못 한 건물, 엘리베이터 유무, 시간표에 없는 강의실 번호, 남동쪽·서문 위치.
- OSM에 아직 없는 건물 24곳: 이름 있는 16곳(경영2관, 문천관, 공동훈련센터, AZIT메이커스페이스, 메이커스페이스, 기술창업HUB센터, 영광유치원, 농장 시설 9곳)과 지도뷰에 있는 이름 없는 작은 건물 8곳(라이트하우스 상가동 등)은 `tools/osm/extra_buildings.json`에 이름·층수와 함께 넣었고, 윤곽은 v0.5.3부터 카카오 지도대로 그립니다. 스마트팜교육센터·수상레저스포츠센터는 캠퍼스 선 밖이라 뺐습니다.

### 데이터 다시 만들기
```bash
pip install opencv-python-headless numpy shapely pillow
python3 tools/osm/build_osm.py tools/osm/osm_campus.txt
```

## 실행 방법

```bash
npm install
npm run dev        # 개발 서버 (같은 와이파이의 휴대폰에서도 접속 가능)
npm run build      # dist/ 에 배포용 웹 사이트 생성
npm run preview    # 빌드 결과 미리보기
```

`dist/` 폴더를 GitHub Pages, Netlify 등 정적 호스팅에 올리면 웹 사이트가 됩니다. HTTPS로 접속하면 휴대폰에서 '홈 화면에 추가'로 앱처럼 설치됩니다(PWA).

## 안드로이드 / iOS 앱 만들기 (Capacitor)

- 필요: Node.js 20 이상, Android Studio(안드로이드), macOS + Xcode(iOS)
- 안드로이드: `npm run app:android` → Android Studio가 열리면 ▶ 실행 또는 *Build > Build APK*
- 서명된 릴리스 APK: 저장소 *Settings › Secrets and variables › Actions*에 `ANDROID_KEYSTORE_BASE64`, `ANDROID_KEYSTORE_PASSWORD`, `ANDROID_KEY_ALIAS`, `ANDROID_KEY_PASSWORD`를 넣으면 Actions가 릴리스 서명 APK를 만듭니다. 없으면 디버그 APK. 키 파일(.jks)과 비밀번호는 저장소에 올리지 마세요.
- iOS: `npx cap add ios` (최초 1회) → `npm run app:ios`

기획서의 React Native 대신 Capacitor를 쓴 이유: 웹과 앱이 **같은 코드 하나**로 돌아가서 팀이 한 번만 고치면 됩니다.
나중에 React Native로 옮길 때도 `data.js`, `route.js`, Three.js 장면 코드는 그대로 재사용할 수 있습니다.

## 파일 구조

```
index.html            화면 뼈대
src/data.js           캠퍼스 데이터 읽기·분류·영문 이름
src/campus/campus.json 건물 윤곽·이름, 보행 격자(1m), 횡단보도·노면 화살표
tools/kakao_roads/     카카오맵 1단계 지도 → 차도·인도·횡단보도·화살표 추출(extract_l1.py)
tools/osm/             OpenStreetMap 자료 → campus.json / parking.json / ground.jpg 변환기
src/scene.js          Three.js 3D 캠퍼스, 층 분리, 경로 표시
src/route.js          길찾기(1m 보행 격자 A*, 횡단보도·배리어 프리·우천 가중치)
tools/doors/          (v0.5.9) 입구·출구 자료 비움 — 원본은 프로젝트 백업에
tools/massing/        로드뷰로 본 건물 모양(날개별 층수·지붕) 자료 만들기
src/main.js           화면 동작(탭, 검색, 길찾기·내 위치, 지도)
src/i18n.js           한국어/영어 문구
public/               PWA 매니페스트, 서비스워커, 앱 아이콘, 카카오 약도 페이지
android/              Capacitor 안드로이드 프로젝트
```

## 다음 단계 (기획서 기준, 아직 미구현)

1. 미확인 건물 이름, 실제 층수, 층별 평면도 입력 (거리뷰·현장 확인)
2. 실내 위치 측위(VPS)·AR 화살표 안내 — 카메라와 네이티브 기능이 필요해 앱 단계에서 추가
3. AI 기능(도면 → 3D 자동 변환, 다국어 챗봇)
