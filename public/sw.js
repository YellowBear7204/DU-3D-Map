// 오프라인 지원: 앱 파일은 캐시 우선, 다른 사이트(카카오맵 등) 요청은 네트워크 그대로
const CACHE = 'du3dmap-v5';
const put = (req, res) => { if (res.ok) { const copy = res.clone(); return caches.open(CACHE).then((c) => c.put(req, copy)); } };
self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(['./', './index.html', './manifest.webmanifest', './icons/icon.svg'])));
  self.skipWaiting();
});
self.addEventListener('activate', (e) => {
  // 같은 주소(github.io)의 다른 프로젝트 캐시는 건드리지 않음
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k.startsWith('du3dmap-') && k !== CACHE).map((k) => caches.delete(k)))));
  self.clients.claim();
});
// 첫 방문 때는 이 파일이 켜지기 전에 앱 파일이 이미 받아져 있으므로, 페이지가 알려 준 목록을 따로 저장
self.addEventListener('message', (e) => {
  if (e.data?.type !== 'cache') return;
  const urls = e.data.urls.filter((u) => new URL(u).origin === location.origin);
  e.waitUntil(caches.open(CACHE).then((c) => Promise.all(urls.map((u) => c.match(u).then((hit) => hit || c.add(u).catch(() => {}))))));
});
self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin) return;
  // 페이지(HTML)는 항상 새 버전 먼저 — 업데이트가 바로 보이도록
  if (e.request.mode === 'navigate') {
    let saved;
    const page = fetch(e.request, { cache: 'no-cache' }).then((res) => { saved = put(e.request, res); return res; });
    e.waitUntil(page.then(() => saved).catch(() => {}));
    e.respondWith(
      page.catch(() => caches.match(e.request, { ignoreSearch: true, ignoreVary: true }).then((r) => r || caches.match('./index.html')))
    );
    return;
  }
  let saved;
  const net = fetch(e.request).then((res) => { saved = put(e.request, res); return res; });
  e.waitUntil(net.then(() => saved).catch(() => {}));
  e.respondWith(caches.match(e.request, { ignoreVary: true }).then((hit) => hit || net));
});
