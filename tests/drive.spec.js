// Google Drive yedeği: Google hizmetleri taklit edilir; gerçek hesaba istek gitmez.
const { test, expect } = require('@playwright/test');
const crypto = require('crypto');
const { fixture, seed, openApp, readDB } = require('./helpers');
const D = require('../drive-backup.js');
const sha = t => crypto.createHash('sha256').update(t).digest('hex');

// Bellekte küçük bir Drive. opts: corrupt (özet tutmaz), status (her istek bu kodla döner), deny (izin verilmez).
async function fakeGoogle(page, o = {}) {
  const g = { files: [], requests: [], tokens: 0, ...o };
  await page.route('https://accounts.google.com/gsi/client', r => r.fulfill({ contentType: 'text/javascript', body: `window.google={accounts:{oauth2:{
    initTokenClient:c=>({requestAccessToken:x=>{(window.__prompts=window.__prompts||[]).push(x&&x.prompt);window.__scope=c.scope;window.__asked=(window.__asked||0)+1;setTimeout(()=>${g.deny ? "c.error_callback({type:'popup_closed'})" : "c.callback({access_token:'T',expires_in:3600})"},5)}}),
    hasGrantedAllScopes:()=>true,revoke:(t,f)=>{window.__revoked=t;f()}}}};` }));
  await page.route('https://www.googleapis.com/**', async r => {
    const q = r.request(), u = new URL(q.url()), m = q.method(); g.requests.push(m + ' ' + u.pathname);
    const headers = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' };
    if (m === 'OPTIONS') return r.fulfill({ status: 204, headers });
    if (g.status) return r.fulfill({ status: g.status, headers, json: { error: { errors: [{ reason: g.reason || 'x' }] } } });
    expect(q.headers().authorization).toBe('Bearer T');
    const id = decodeURIComponent(u.pathname.split('/files/')[1] || '');
    if (m === 'GET' && !id) return r.fulfill({ headers, json: { files: g.files.map(({ text, ...f }) => f) } });
    if (m === 'GET') return r.fulfill({ headers, body: g.files.find(f => f.id === id).text });
    const b = /boundary=(.*)/.exec(q.headers()['content-type'])[1], parts = q.postData().split('--' + b).slice(1, 3).map(p => p.split('\r\n\r\n').slice(1).join('\r\n\r\n').replace(/\r\n$/, ''));
    const meta = JSON.parse(parts[0]), f = { id: id || 'f' + (g.files.length + 1), ...meta, modifiedTime: '2026-12-26T10:00:00Z', text: parts[1], sha256Checksum: g.corrupt ? 'bozuk' : sha(parts[1]) };
    if (id) g.files[g.files.findIndex(x => x.id === id)] = f; else g.files.push(f);
    const { text, ...out } = f; return r.fulfill({ headers, json: out });
  });
  return g;
}
async function boot(page, state, o) {
  await page.clock.install({ time: new Date('2026-12-26T10:00:00+03:00') });
  const g = await fakeGoogle(page, o); await seed(page, state); await openApp(page); await page.click('nav button[data-tab="settings"]'); return g;
}
const solve = page => page.evaluate(async () => { const T = YDS.__test; YDS.startTeacher(); if (T.getState().activity !== 'question') await YDS.backToQuestions(); if (T.getState().current.phase === 'answered' || !T.getState().current.qId) await YDS.nextTask(); if (T.getState().current.phase === 'lesson') await YDS.showQuestion(); return (await YDS.answer(T.currentQuestion().ans)).ok; });
const learning = async page => { const d = await readDB(page); const { stateRevision, updatedAt, lastWriter, ...s } = d.state; return { s, reviews: d.reviews }; };

test.describe('Google Drive yedeği [P0]', () => {
  test('DR-01: boş kayıt dolu yedeği ezmez; gerileyen veya başka kayıt ayrı dosya olur', () => {
    const f = (reviews, day = '2026-12-26', lineage = 'a') => ({ id: 'x', name: 'n', appProperties: { day, lineage, reviews: String(reviews) } }), m = { day: '2026-12-26', lineage: 'a', reviews: 5 };
    expect(D.planUpload([], m)).toEqual({ action: 'create', name: 'YDS_yedek_2026-12-26.json' });
    expect(D.planUpload([f(4)], m).action).toBe('update');
    for (const x of [f(9), f(1, '2026-12-26', 'b')]) { const p = D.planUpload([x], m); expect(p.action).toBe('create'); expect(p.name).not.toBe('YDS_yedek_2026-12-26.json'); }
    expect(D.planUpload([f(4, '2026-12-25')], m).action).toBe('create');
    expect(D.planUpload([f(4)], { ...m, reviews: 0 })).toEqual({ action: 'refuse', best: 4 });
    expect(D.SCOPE).toBe('https://www.googleapis.com/auth/drive.file');
  });

  test('DR-02: bağlan, yedekle, aynı gün güncelle; ilerleme değişmez, anahtar saklanmaz', async ({ page }) => {
    const g = await boot(page, fixture().state); expect(await solve(page)).toBe(true); await page.click('nav button[data-tab="settings"]');
    expect(g.requests).toEqual([]); const before = await learning(page);
    await page.click('#driveBackupBtn'); await expect(page.locator('#driveStatus')).toContainText('yedeklendi ve doğrulandı: 63 cevap');
    expect(g.files).toHaveLength(1); const p = JSON.parse(g.files[0].text); expect(p.state.answered).toBe(63); expect(p.reviews).toHaveLength(1);
    expect(await learning(page)).toEqual(before);
    expect(await page.evaluate(() => JSON.stringify({ ...localStorage }) + document.cookie)).not.toContain('access_token'); expect(await page.evaluate(() => window.__scope)).toBe(D.SCOPE);
    await solve(page); await page.click('nav button[data-tab="settings"]'); await page.click('#driveBackupBtn'); await expect(page.locator('#driveStatus')).toContainText('64 cevap');
    expect(g.files).toHaveLength(1); expect(JSON.parse(g.files[0].text).reviews).toHaveLength(2); expect(g.requests.some(r => r.startsWith('DELETE'))).toBe(false);
    expect(await page.evaluate(() => window.__asked)).toBe(1);
  });

  test('DR-03: boşalmış tarayıcı yedeği ezmez; Drive\'dan geri yükler', async ({ page }) => {
    const g = await boot(page, fixture().state); await solve(page); await page.click('nav button[data-tab="settings"]');
    await page.click('#driveBackupBtn'); await expect(page.locator('#driveStatus')).toContainText('doğrulandı'); const saved = await learning(page), text = g.files[0].text;
    await seed(page, null); await openApp(page); await page.click('nav button[data-tab="settings"]');
    expect(await page.evaluate(() => YDS.__test.getState().answered)).toBe(0);
    await page.click('#driveBackupBtn'); await expect(page.locator('#driveStatus')).toContainText('Boş kayıt yüklenmedi'); expect(g.files[0].text).toBe(text);
    await page.click('#driveListBtn'); await page.click('#driveList button'); await expect(page.locator('#driveStatus')).toContainText('geri yüklendi');
    const now = await learning(page); expect(now.reviews).toEqual(saved.reviews); for (const k of ['answered', 'correct', 'qHistory', 'wordHistory', 'errors', 'daily']) expect(now.s[k], k).toEqual(saved.s[k]);
    expect((await readDB(page)).backups.some(b => b.kind === 'preimport')).toBe(true);
  });

  for (const [n, o, msg] of [['izin verilmedi', { deny: true }, 'pencere'], ['yer yok', { status: 403, reason: 'storageQuotaExceeded' }, 'yer kalmadı'], ['özet tutmuyor', { corrupt: true }, 'doğrulanamadı'], ['izin düştü', { status: 401 }, 'süresi doldu']])
    test(`DR-04: ${n} → açık hata, "yedeklendi" denmez, ilerleme aynı`, async ({ page }) => {
      await boot(page, fixture().state, o); await solve(page); await page.click('nav button[data-tab="settings"]'); const before = await learning(page);
      await page.click('#driveBackupBtn'); await expect(page.locator('#driveStatus')).toContainText(msg); expect(await learning(page)).toEqual(before);
      expect(await page.evaluate(() => JSON.parse(localStorage.getItem('yds19-drive-v1') || '{}').at)).toBeFalsy();
      expect(await solve(page)).toBe(true);
    });

  test('DR-05: bozuk Drive dosyası yüklenmez; bağlantı kesilince dosyalar kalır', async ({ page }) => {
    const g = await boot(page, fixture().state); await solve(page); await page.click('nav button[data-tab="settings"]'); await page.click('#driveBackupBtn'); await expect(page.locator('#driveStatus')).toContainText('doğrulandı');
    g.files[0].text = g.files[0].text.replace('"answered":63', '"answered":99'); const before = await learning(page);
    await page.click('#driveListBtn'); await page.click('#driveList button'); await expect(page.locator('#driveStatus')).toContainText('Geri yüklenmedi'); expect(await learning(page)).toEqual(before);
    await page.click('#driveOffBtn'); await expect(page.locator('#driveStatus')).toContainText('Bağlantı kesildi'); expect(await page.evaluate(() => window.__revoked)).toBe('T'); expect(g.files).toHaveLength(1);
    await expect(page.locator('#driveOffBtn')).toBeHidden();
  });

  test('DR-07: izin açıkken otomatik yedeklenir; süresi dolunca pencere açılmaz, uyarı görünür', async ({ page }) => {
    const g = await boot(page, fixture().state); await solve(page); await page.click('nav button[data-tab="settings"]'); await page.click('#driveBackupBtn'); await expect(page.locator('#driveStatus')).toContainText('doğrulandı');
    await solve(page); await page.evaluate(() => YDS.setTarget()); await expect.poll(() => JSON.parse(g.files[0].text).reviews.length).toBe(2);
    await page.clock.fastForward(26 * 3600000); const n = g.requests.length;
    await solve(page); await page.evaluate(() => YDS.setTarget()); await expect(page.locator('#healthNotes')).toContainText('Drive yedeği güncel değil');
    expect(g.requests.length).toBe(n); expect(await page.evaluate(() => window.__asked)).toBe(1);
  });

  test('DR-08: hangi yedek önerilir', () => {
    const f = (id, reviews, lineage, device, at) => ({ id, appProperties: { reviews: String(reviews), lineage, device, at } });
    const files = [f('eski', 90, 'x', 'd2', '2026-12-20'), f('a1', 12, 'a', 'd2', '2026-12-25'), f('a2', 5, 'a', 'd1', '2026-12-26')], id = o => (D.pickResume(files, o) || {}).id;
    expect(id({ lineage: 'yeni', reviews: 0, device: 'd9' })).toBe('a1'); // en son çalışılan kaydın en ileri yedeği
    expect(id({ lineage: 'a', reviews: 5, device: 'd1' })).toBe('a1');
    expect(id({ lineage: 'a', reviews: 12, device: 'd1', dismissed: ['x'] })).toBeUndefined();
    expect(id({ lineage: 'a', reviews: 5, device: 'd1', dismissed: ['x', 'a1:12'] })).toBeUndefined();
    expect(id({ lineage: 'a', reviews: 99, device: 'd1' })).toBeUndefined();
    expect(D.planUpload([{ id: 'x', name: 'n', appProperties: { day: 'g', lineage: 'a', device: 'd2', reviews: '1' } }], { day: 'g', lineage: 'a', device: 'd1', reviews: 5 }).action).toBe('create');
  });

  test('DR-09: çalışırken kendiliğinden yedeklenir; arka arkaya cevaplar tek yüklemedir, sayfa gizlenince bekleyen gider', async ({ page }) => {
    const g = await boot(page, fixture().state); await solve(page); await expect(page.locator('#driveBarGo')).toHaveText('Otomatik yedeği aç');
    await page.click('#driveBarGo'); await expect.poll(() => g.files.length).toBe(1); await expect(page.locator('#driveBar')).toBeHidden();
    const writes = () => g.requests.filter(r => /^(POST|PATCH)/.test(r)).length, w = writes();
    await solve(page); await solve(page); expect(writes()).toBe(w);
    await page.clock.runFor(125000); await expect.poll(() => JSON.parse(g.files[0].text).reviews.length).toBe(3); expect(writes()).toBe(w + 1);
    await solve(page); await page.evaluate(() => { Object.defineProperty(document, 'visibilityState', { value: 'hidden', configurable: true }); document.dispatchEvent(new Event('visibilitychange')); });
    await expect.poll(() => JSON.parse(g.files[0].text).reviews.length).toBe(4); expect(await page.evaluate(() => window.__asked)).toBe(1);
  });

  test('DR-10: silinmiş tarayıcı Drive\'dan tek düğmeyle aynı soruda ve aynı planda devam eder', async ({ page }) => {
    const g = await boot(page, fixture().state); await solve(page); await page.evaluate(() => YDS.nextTask()); await page.click('nav button[data-tab="dashboard"]'); await page.click('#startBtn'); await page.click('#driveBarGo'); await expect.poll(() => g.files.length).toBe(1);
    const point = () => page.evaluate(() => { const s = YDS.__test.getState(); const { snapshot, ...current } = s.current; return { current, session: s.session, activity: s.activity, answered: s.answered }; }), before = await point(), saved = await learning(page); expect(before.session).toBeTruthy();
    await seed(page, null); await openApp(page); expect(g.requests.length).toBeGreaterThan(0); const n = g.requests.length;
    await expect(page.locator('#driveBarText')).toContainText('yedek aldın mı'); expect(g.requests.length).toBe(n);
    await page.click('#driveBarGo'); await expect(page.locator('#driveBarText')).toContainText('1 cevap kaydı'); await page.click('#driveBarGo');
    await expect(page.locator('#teacher')).toHaveClass(/active/); await expect(page.locator('#driveBar')).toBeHidden();
    expect(await point()).toEqual(before); expect((await learning(page)).reviews).toEqual(saved.reviews); expect((await readDB(page)).backups.some(b => b.kind === 'preimport')).toBe(true);
    expect(await solve(page)).toBe(true); await page.clock.runFor(125000); await expect.poll(() => g.files.length).toBe(2); expect(JSON.parse(g.files[0].text).reviews).toHaveLength(1); // ilk cihazın dosyası ezilmez
  });

  // Aynı kaydın başka cihazda ilerletilmiş hâli: dosya önce bu cihazda üretilir, sonra yerel kayıt eski hâline döndürülür.
  async function twoDevices(page, o) {
    const g = await boot(page, fixture().state, o); await solve(page); const early = await page.evaluate(() => YDS.__test.buildExport());
    await solve(page); await solve(page); await page.click('#driveBarGo'); await expect.poll(() => g.files.length).toBe(1); g.files[0].appProperties.device = 'telefon';
    await page.evaluate(p => YDS.__test.applyImportedProgress(p, { confirmFn: () => true }), early); await page.reload(); await openApp(page); return g;
  }
  test('DR-11: geride kalan cihazda çalışmaya başlarken izin yenilenir ve ileri kayıt sorulur; kendiliğinden değişmez', async ({ page }) => {
    const g = await twoDevices(page); expect((await learning(page)).reviews).toHaveLength(1);
    await page.click('#startBtn'); await expect(page.locator('#driveBarText')).toContainText('daha ileri bir kaydın'); expect(await page.evaluate(() => window.__prompts)).toEqual(['']);
    expect((await learning(page)).reviews).toHaveLength(1); expect(JSON.parse(g.files[0].text).reviews).toHaveLength(3);
    await page.click('#driveBarNo'); await expect(page.locator('#driveBar')).toBeHidden(); await page.click('#startBtn'); await expect(page.locator('#teacher')).toHaveClass(/active/);
    expect((await learning(page)).reviews).toHaveLength(1);
  });

  test('DR-12: iki cihaz ayrıştıysa vazgeçince kayıt değişmez, onaylanınca yerel cevap yedekte kalır', async ({ page }) => {
    await twoDevices(page); await solve(page); await page.click('nav button[data-tab="dashboard"]'); const before = await learning(page); expect(before.reviews).toHaveLength(2);
    await page.click('#startBtn'); await expect(page.locator('#driveBarText')).toContainText('daha ileri');
    await page.evaluate(() => { window.__msg = []; window.confirm = m => { window.__msg.push(m); return false; }; }); await page.click('#driveBarGo'); await expect(page.locator('#driveBarMsg')).toContainText('Geri yüklenmedi');
    expect(await page.evaluate(() => window.__msg[0])).toContain('olmayan 1 cevap'); expect(await learning(page)).toEqual(before);
    await page.evaluate(() => { window.confirm = () => true; }); await page.click('#driveBarGo'); await expect(page.locator('#driveBar')).toBeHidden(); const d = await readDB(page);
    expect(d.reviews).toHaveLength(3); const mine = before.reviews.map(r => r.id).sort(); expect(d.backups.some(b => b.kind === 'preimport' && JSON.stringify(b.reviews.map(r => r.id).sort()) === JSON.stringify(mine))).toBe(true);
  });

  test('DR-13: izin verilmezse çalışma yine başlar ve pencere yinelenmez; izin dolunca tek düğme görünür', async ({ page }) => {
    const g = await boot(page, fixture().state); await solve(page); await page.click('#driveBarGo'); await expect.poll(() => g.files.length).toBe(1);
    await page.clock.fastForward(3600000); await solve(page); await expect(page.locator('#driveBarGo')).toHaveText('Drive yedeğini sürdür'); await page.click('#driveBarGo');
    await expect.poll(() => JSON.parse(g.files[0].text).reviews.length).toBe(2); await expect(page.locator('#driveBar')).toBeHidden();
    g.deny = true; await page.unroute('https://accounts.google.com/gsi/client'); await page.unroute('https://www.googleapis.com/**'); await fakeGoogle(page, { deny: true }); await openApp(page);
    for (let i = 0; i < 2; i++) { await page.click('nav button[data-tab="dashboard"]'); await page.click('#startBtn'); await expect(page.locator('#teacher')).toHaveClass(/active/); }
    expect(await page.evaluate(() => window.__asked)).toBe(1);
  });

  test('DR-14: "yeni başlıyorum" diyene ilk cevaptan sonra otomatik yedek önerilir; bağlanmadan Google\'a istek gitmez', async ({ page }) => {
    const g = await boot(page, null); await page.click('#driveBarNo'); await expect(page.locator('#driveBar')).toBeHidden();
    await solve(page); await expect(page.locator('#driveBarGo')).toHaveText('Otomatik yedeği aç'); await page.click('#driveBarNo'); await solve(page); await expect(page.locator('#driveBar')).toBeHidden();
    expect(g.requests).toEqual([]);
  });

  test('DR-06: gizlilik sayfası açılır, uygulamadan bağlantılıdır ve koşulları içerir', async ({ page }) => {
    await boot(page, null); await page.click('#settings a[href="gizlilik.html"]');
    await expect(page.locator('h1').first()).toHaveText('Gizlilik'); await expect(page.locator('#kosullar')).toBeVisible(); await expect(page.locator('body')).toContainText('drive.file');
  });
});
