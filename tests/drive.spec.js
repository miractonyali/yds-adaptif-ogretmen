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
    initTokenClient:c=>({requestAccessToken:()=>{window.__scope=c.scope;window.__asked=(window.__asked||0)+1;setTimeout(()=>${g.deny ? "c.error_callback({type:'popup_closed'})" : "c.callback({access_token:'T',expires_in:3600})"},5)}}),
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

  test('DR-06: gizlilik sayfası açılır, uygulamadan bağlantılıdır ve koşulları içerir', async ({ page }) => {
    await boot(page, null); await page.click('#settings a[href="gizlilik.html"]');
    await expect(page.locator('h1').first()).toHaveText('Gizlilik'); await expect(page.locator('#kosullar')).toBeVisible(); await expect(page.locator('body')).toContainText('drive.file');
  });
});
