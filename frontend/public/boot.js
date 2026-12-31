// 새로 배포한 뒤 옛 화면이 남아 있으면 파일을 못 찾아 흰 화면이 된다. 한 번만 새로 받아 온다.
addEventListener('error', function (event) {
  var el = event.target;
  if (!el || (el.tagName !== 'SCRIPT' && el.tagName !== 'LINK') || String(el.src || el.href).indexOf('/assets/') < 0) return;
  var last = 0;
  try { last = Number(sessionStorage.getItem('cr-reload')) || 0; if (Date.now() - last < 60000) return; sessionStorage.setItem('cr-reload', String(Date.now())); } catch (e) { return; }
  var clear = window.caches ? caches.keys().then(function (keys) { return Promise.all(keys.map(function (k) { return caches.delete(k); })); }) : Promise.resolve();
  clear.then(go, go);
  function go() { location.replace('/?r=' + Date.now()); }
}, true);
