// Sentetik Release A kaydı üretir: gerçek f501974 kodu, boş profil, sabit rastgelelik. Kişisel veri içermez.
// Kullanım: node tests/tools/make-release-a-fixture.js   (git geçmişinde f501974 gerekir)
const { chromium } = require('@playwright/test');
const { execFileSync } = require('child_process');
const fs = require('fs'), path = require('path');
const root = path.join(__dirname, '..', '..');
(async () => {
  const html = execFileSync('git', ['show', 'f5019742a1e7f5f56c110717f1e552a82fbdf7c7:index.html'], { cwd: root, maxBuffer: 1e8 }).toString();
  const browser = await chromium.launch({ executablePath: process.env.PW_EXECUTABLE || undefined });
  const page = await (await browser.newContext({ timezoneId: 'Europe/Istanbul' })).newPage();
  await page.route('http://fixture.localhost/**', r => r.request().url().includes('content-feed') ? r.fulfill({ status: 404 }) : r.fulfill({ contentType: 'text/html', body: html }));
  await page.clock.install({ time: new Date('2026-12-21T18:00:00+03:00') });
  await page.addInitScript(() => { let a = 20261221; Math.random = () => { a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; });
  await page.goto('http://fixture.localhost/');
  await page.waitForFunction(() => window.YDS && YDS.__test);
  const out = await page.evaluate(async () => {
    const T = YDS.__test; await T.init();
    for (let i = 0; i < 120; i++) {
      const q = T.currentQuestion();
      await YDS.showQuestion(); await YDS.answer(i % 4 === 3 ? (q.ans + 1) % 5 : q.ans);
      if (i % 3) await YDS.setConfidence(1 + i % 3);
      if (i === 40) for (const k of ['premigration', 'preimport', 'prerestore', 'prereset']) await T.writeBackup(k, { state: JSON.parse(JSON.stringify(T.getState())) });
      await YDS.nextTask();
    }
    T.currentQuestion(); await YDS.showQuestion(); await T.save();
    const extra = {}; for (const k of await T.dbKeys()) if (k !== 'state') extra[k] = await T.dbGet(k);
    return { state: T.getState(), extra };
  });
  fs.writeFileSync(path.join(root, 'tests', 'fixtures', 'synthetic_release_a.json'), JSON.stringify(out));
  console.log('answered', out.state.answered, 'reviewLog', out.state.reviewLog.length, 'backups', Object.keys(out.extra).length, 'phase', out.state.current.phase);
  await browser.close();
})();
