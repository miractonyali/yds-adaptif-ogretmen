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

test('smoke: kelime çalışması ve deneme sınavı kaydedilir, reload sonrası sürer', async ({ page }) => {
  const errs = []; page.on('pageerror', e => errs.push(e.message));
  await openApp(page); expect(await page.evaluate(() => YDS.__test.MODULES_OK)).toBe(true);
  const again = async () => { await page.reload(); await page.waitForFunction(() => window.YDS && YDS.__test); await page.evaluate(() => YDS.__test.init()); };
  await page.evaluate(() => YDS.startLex('new')); await page.evaluate(() => YDS.lexStart(YDS.__test.getState().lexCurrent.attemptId));
  await page.evaluate(() => { const c = YDS.__test.getState().lexCurrent; return YDS.answerLex(c.task.typed ? c.task.form : c.task.ans, c.attemptId); });
  await again(); let db = await readDB(page); expect(db.reviews).toHaveLength(1); expect(db.state.activity).toBe('lex'); expect(Object.keys(db.state.lexHistory)).toHaveLength(1);
  await page.evaluate(() => YDS.startExam('mini')); await page.evaluate(() => YDS.examPick(2)); const id = (await readDB(page)).state.exam.id;
  await again(); db = await readDB(page); expect(db.state.exam.id).toBe(id); expect(db.reviews).toHaveLength(1); expect(errs).toEqual([]);
});
