// MacroTracker visit counter for the landing page. Anonymous: a random id kept in this
// browser (no cookies, nothing personal). Counts a visit, and clicks on the APK download
// and on the web app links.
(function () {
  try {
    var KEY = 'mt_vid';
    var vid = localStorage.getItem(KEY);
    if (!vid) {
      vid = (window.crypto && crypto.randomUUID) ? crypto.randomUUID() : String(Date.now()) + Math.random().toString(36).slice(2);
      localStorage.setItem(KEY, vid);
    }
    var send = function (type) {
      var body = JSON.stringify({ type: type, vid: vid, ref: document.referrer || null });
      if (navigator.sendBeacon) navigator.sendBeacon('/analytics/event', new Blob([body], { type: 'application/json' }));
      else fetch('/analytics/event', { method: 'POST', body: body, keepalive: true, headers: { 'Content-Type': 'application/json' } });
    };
    send('visit');
    document.addEventListener('click', function (e) {
      var link = e.target.closest && e.target.closest('a[href]');
      if (!link) return;
      var href = link.getAttribute('href');
      if (/\.apk(\?|$)/i.test(href)) send('download');
      else if (/\/web-app\/?/.test(href)) send('webapp');
    }, true);
  } catch (_) { /* counting must never break the page */ }
})();
