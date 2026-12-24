/* True Roll, installed app: offline play, updates, sharing and the install help. Runs before game.js. */
window.APP = { url: location.origin + location.pathname.replace(/index\.html$/, ''), scores: 'https://true-roll-scores-production.up.railway.app' };
if ('serviceWorker' in navigator) {
  const had = !!navigator.serviceWorker.controller;
  navigator.serviceWorker.register('sw.js').catch(() => {});
  // A new version is ready: switch to it, but never in the middle of a putt.
  let fresh = false;
  navigator.serviceWorker.addEventListener('controllerchange', () => { fresh = had; });
  setInterval(() => { if (fresh && window.TrueRoll && TrueRoll.onMenu()) { fresh = false; location.reload(); } }, 1000);
}
addEventListener('DOMContentLoaded', () => {
  const share = document.getElementById('shareApp'), install = document.getElementById('installApp');
  const standalone = matchMedia('(display-mode: standalone)').matches || navigator.standalone; let ask = null;
  share.onclick = () => TrueRoll.send('Try True Roll, a proper putting game. Read the green, trust the line, judge the pace.', share);
  install.hidden = !!standalone;
  addEventListener('beforeinstallprompt', e => { e.preventDefault(); ask = e; });
  addEventListener('appinstalled', () => { install.hidden = true; });
  install.onclick = async () => {
    if (ask) { ask.prompt(); await ask.userChoice; ask = null; return; }
    TrueRoll.sheet('<h2>Put it on your phone</h2><ol><li><b>iPhone</b>Open this page in Safari, tap the Share button, then Add to Home Screen.</li><li><b>Android</b>Open it in Chrome, tap the three dots, then Install app or Add to Home screen.</li></ol><p>It opens full screen and works without a signal.</p><div class="acts"></div>', [['Got it', TrueRoll.closeSheet, 1]]);
  };
});
