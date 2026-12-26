// Üç tarayıcıda da çalışan kısa kontrol: migration, atomik cevap, yarım yazım yok, reload/devam. Sentetik kayıt kullanır.
const { test, expect } = require('@playwright/test');
const { synthetic, seed, openApp, readDB, failWrites, restoreWrites } = require('./helpers');

test('smoke: migration → cevap → hata/tekrar → reload → kaldığı yer', async ({ page }) => {
  const s = synthetic();
  await seed(page, s.state, { extra: s.extra }); await openApp(page);
  let db = await readDB(page);
  expect(db.version).toBe(2); expect(db.reviews).toHaveLength(120); expect(db.state.current.qId).toBe(s.state.current.qId); expect(db.state.current.order).toEqual(s.state.current.order);
  await page.click('nav button[data-tab="teacher"]');
  await page.evaluate(failWrites, { store: 'state' }); await page.click('#choices button >> nth=0'); await expect(page.locator('#persistBadge')).toHaveText('Kayıt başarısız, tekrar dene');
  expect((await readDB(page)).reviews).toHaveLength(120);
  await page.evaluate(restoreWrites); await page.click('#choices button >> nth=0'); await expect(page.locator('#nextBtn')).toBeVisible();
  await page.click('#confidenceBox button >> nth=1'); await expect(page.locator('#confidenceStatus')).toContainText('2/3');
  await page.reload(); await page.waitForFunction(() => window.YDS && YDS.__test); await page.evaluate(() => YDS.__test.init());
  db = await readDB(page);
  expect(db.reviews).toHaveLength(121); expect(db.state.answered).toBe(121); expect(db.state.current.phase).toBe('answered');
  expect(db.reviews.find(e => e.id === db.state.current.reviewEventId).confidence).toBe(2);
  await page.click('nav button[data-tab="teacher"]'); await page.click('#nextBtn'); await expect(page.locator('#lessonPane')).toBeVisible();
});
