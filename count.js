// Counts a page visit, and the first time a game starts, with GoatCounter. No cookies, nothing stored on the player's device.
// Only the live site counts, and a blocked or failed count must never touch the game.
(() => {
  const live = location.hostname === 'gurgaon.aidojo.si' && !navigator.webdriver, sent = new Set();
  const send = (p, event) => {
    if (!live || sent.has(p)) return; sent.add(p);
    try {
      const q = new URLSearchParams({ p, t: document.title, r: document.referrer, s: screen.width, rnd: Math.random().toString(36).slice(2, 7) }); if (event) q.set('e', 'true');
      navigator.sendBeacon('https://karanbansal.goatcounter.com/count?' + q);
    } catch { /* not worth telling anyone */ }
  };
  window.__played = game => send('gurgaon-play-' + game, true);
  send('/gurgaon.aidojo.si' + location.pathname.replace(/index\.html$/, ''));
})();
