// 배포 직후 옛 페이지가 캐시에서 열려 스크립트를 못 찾으면 한 번 새로고침
    window.addEventListener('error', function (e) {
      var t = e.target;
      if (t && (t.tagName === 'SCRIPT' || t.tagName === 'LINK') && !sessionStorage.getItem('du_reloaded')) {
        sessionStorage.setItem('du_reloaded', '1');
        location.replace(location.pathname + '?r=' + Date.now());
      }
    }, true);
    window.addEventListener('load', function () { setTimeout(function () { sessionStorage.removeItem('du_reloaded'); }, 5000); });
