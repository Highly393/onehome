// Renders the New Year 2027 feed post (1080x1350) and story (1080x1920).
// Usage: node social/tools/make_new_year.js
const { chromium } = require('playwright'), path = require('path');
(async () => {
  const d = path.join(__dirname, '../new-year-2027'), b = await chromium.launch();
  for (const [n, h] of [['post', 1350], ['story', 1920]]) {
    const p = await b.newPage({ viewport: { width: 1080, height: h } });
    await p.goto('file://' + d + '/card.html#' + n);
    await p.evaluate(() => document.fonts.ready);
    await p.screenshot({ path: `${d}/${n}.jpg`, type: 'jpeg', quality: 93 });
  }
  await b.close();
})();
