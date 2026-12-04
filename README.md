# 대구대학교 3D맵 (v0.2)

대구대학교 경산캠퍼스(경상북도 경산시 대구대로 201)를 3D로 보여 주는 **웹 사이트 + 모바일 앱**입니다.
팀 기획서 「대구대학교 3D 맵 시스템」의 기능 중 웹/앱 1차 버전으로 만들 수 있는 부분을 구현했습니다.

- 🌐 **웹 사이트**: https://yellowbear7204.github.io/DU-3D-Map/
- 📱 **안드로이드 APK**: [Releases › latest](https://github.com/YellowBear7204/DU-3D-Map/releases/tag/latest) 에서 `DU-3D-Map.apk` 다운로드
- `main`에 커밋하면 GitHub Actions(`.github/workflows/deploy.yml`)가 웹 사이트를 다시 배포하고 APK를 새로 만듭니다.

## 구현된 기능 (기획서 대응)

| 기획서 항목 | 구현 내용 |
|---|---|
| 단계별 선택 UI (대학 → 건물 → 층) | 탐색 탭의 3단계 드롭다운. 선택하면 3D 카메라가 해당 건물로 이동 |
| 360° 인터랙티브 컨트롤 | 마우스 드래그·휠 / 터치 회전·핀치 확대, 건물 클릭 시 선택 |
| 층별 분리 조작 | 층을 고르면 위층이 들어 올려지고 해당 층 평면(강의실·계단·엘리베이터·라운지)이 보임 |
| 배리어 프리 동선 | 잔디·비포장 구간을 피하고 엘리베이터로 안내(계단 위치 데이터는 아직 없음) |
| 재학생 지름길 DB / 우천 모드 | 지도에서 뽑은 실제 길 위로 길찾기(A*), 우천 시 건물 내부 통과를 우선, 야외 구간 거리 표시 |
| 시간표 연동 동선 | 시간표 입력 → 오늘 다음 수업 강의실까지 경로·소요 시간·지각 여부 |
| 실시간 라운지 혼잡도 제보 | 여유/보통/혼잡 제보, 3D 지도 건물 라벨에 색 점 표시 |
| 다국어 (유학생) | 한국어 / English 전환 |
| 디바이스 토글 (Web / Mobile) | 화면 크기에 맞춰 자동 전환 + 웹에서 '모바일' 미리보기 토글 |
| 검색 | 건물 이름, 건물+강의실(예: `공학5관 301`) |
| 실제 지도 | OpenStreetMap 2D 지도에 캠퍼스 위치 표시 |
| 모바일 앱 | PWA(홈 화면 설치·오프라인) + Capacitor 안드로이드 프로젝트(`android/`) |

## 캠퍼스 데이터 (v0.2)

- **건물 윤곽 128개, 길, 호수, 운동장**은 팀이 준 캠퍼스 지도 캡처(네이버 지도 화면)를 `tools/build_campus.py`로 변환해 만들었습니다.
  결과물은 `src/campus/campus.json`(건물 윤곽·이름·길찾기 격자)과 `public/campus/ground.jpg`(지면 그림)입니다.
- **건물 이름 19곳**은 지도 사진에 적힌 이름입니다: 성산홀, 평생교육관, 웅지관, 경영1관, 사회과학1관, 사범1관, 재활과학1관, 공학5관,
  생명과학3관, 디자인예술1관, 디자인예술대학 5호관, 인문1관, 교수학습지원관, 산학협력단, 창업보육센터 2호관, 입지학사 2호관,
  신애학사 7호관, 행복기숙사, 골프연습장 (+ 야구장).
- 지도에 핀은 있지만 이름이 안 보이는 건물은 `미확인 건물 N`으로 나옵니다. 이름을 알면 `tools/build_campus.py`의 `NAMES`에 마커 위치와 함께 넣고 다시 돌리면 됩니다.

### ⚠️ 추정 값
- 축척: 1px = 3m (캠퍼스 면적 268ha와 맞춰 추정)
- 층수(일반 5층, 기숙사 9층), 엘리베이터 유무, 강의실 번호(301, 302 …), 정문 위치
- 거리뷰를 보고 건물 모양·층수를 맞추는 작업은 아직 못 했습니다(작업 환경에서 네이버 지도 접속이 막혀 있었음).

### 데이터 다시 만들기
```bash
pip install opencv-python-headless numpy
# 캠퍼스 지도 캡처를 tools/campus_map.png 로 저장 (저작권 때문에 저장소에는 넣지 않음)
python3 tools/build_campus.py tools/campus_map.png /tmp/out
cp /tmp/out/campus.json src/campus/ && cp /tmp/out/ground.jpg public/campus/
```
지도 캡처는 네이버 지도 화면이므로, 외부에 공개 배포할 때는 지도 이용 약관을 확인하세요.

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
- iOS: `npx cap add ios` (최초 1회) → `npm run app:ios`

기획서의 React Native 대신 Capacitor를 쓴 이유: 웹과 앱이 **같은 코드 하나**로 돌아가서 팀이 한 번만 고치면 됩니다.
나중에 React Native로 옮길 때도 `data.js`, `route.js`, Three.js 장면 코드는 그대로 재사용할 수 있습니다.

## 파일 구조

```
index.html            화면 뼈대
src/data.js           캠퍼스 데이터 읽기·분류·영문 이름
src/campus/campus.json 지도에서 뽑은 건물 윤곽·이름·길찾기 격자
tools/build_campus.py 지도 캡처 → campus.json / ground.jpg 변환기
src/scene.js          Three.js 3D 캠퍼스, 층 분리, 경로 표시
src/route.js          길찾기(격자 A*, 배리어 프리·우천 가중치)
src/main.js           화면 동작(탭, 검색, 시간표, 라운지, 지도)
src/i18n.js           한국어/영어 문구
public/               PWA 매니페스트, 서비스워커, 앱 아이콘
android/              Capacitor 안드로이드 프로젝트
```

## 다음 단계 (기획서 기준, 아직 미구현)

1. 미확인 건물 이름, 실제 층수, 층별 평면도 입력 (거리뷰·현장 확인)
2. 서버(Node.js + 공간 DB)로 라운지 제보·시간표를 여러 사용자와 공유 — 지금은 각 기기에만 저장
3. 실내 위치 측위(VPS)·AR 화살표 안내 — 카메라와 네이티브 기능이 필요해 앱 단계에서 추가
4. AI 기능(도면 → 3D 자동 변환, 다국어 챗봇)
