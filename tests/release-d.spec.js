// Uzun vadeli kullanım: sınav profilleri, hedefler, otomatik yedek ve güncelleme, bildirim, yerel üretim, kelime katmanları, okuma.
const { test, expect } = require('@playwright/test');
const fs = require('fs'), path = require('path'), http = require('http'), crypto = require('crypto');
const { fixture, seed, openApp, readDB } = require('./helpers');
const ROOT = path.join(__dirname, '..');
const EX = require('../exam-profiles.js'), T2 = require('../teacher-engine.js');
const sum = o => Object.values(o).reduce((a, b) => a + b, 0);

async function boot(page, state, { now = '2026-12-26T10:00:00+03:00', manifest = null, packs = {} } = {}) {
  await page.clock.install({ time: new Date(now) });
  if (manifest) await page.route('**/content/manifest.json*', r => r.fulfill({ json: manifest }));
  for (const [f, p] of Object.entries(packs)) await page.route('**/' + f + '*', r => typeof p === 'number' ? r.fulfill({ status: p, body: '' }) : r.fulfill({ json: p }));
  await seed(page, state); await openApp(page);
}
const S = page => page.evaluate(() => JSON.parse(JSON.stringify(YDS.__test.getState())));
const reload = async page => { await page.reload(); await page.waitForFunction(() => window.YDS && window.YDS.__test); await page.evaluate(() => YDS.__test.init()); };
const answer = (page, ok = true) => page.evaluate(async ok => { const T = YDS.__test; if (T.getState().activity !== 'question') await YDS.backToQuestions(); if (T.getState().current.phase === 'answered' || !T.getState().current.qId) await YDS.nextTask(); await YDS.showQuestion(); const q = T.currentQuestion(); await YDS.answer(ok ? q.ans : (q.ans + 1) % 5); await T.autoSettled(); return q.id; }, ok);
const LEARNING = ['qHistory', 'wordHistory', 'lexHistory', 'errors', 'exams', 'answered', 'correct', 'daily', 'reviewCount'];
const pick = (o, ks) => Object.fromEntries(ks.map(k => [k, o[k]]));

test.describe('Sınav profilleri ve hedefler', () => {
  test('D-EX-01: her profilin yapılandırması tam; dağılım 80 soru; YDS ve YÖKDİL ayrı', () => {
    for (const id of ['yds', 'eyds', 'yokdil_health', 'yokdil_science', 'yokdil_social']) {
      const p = EX.PROFILES[id]; expect(sum(p.questionDistribution), id).toBe(80); expect(p.duration).toBe(180); expect(p.scoringRules.wrongPenalty).toBe(false);
      expect(p.officialSource.length).toBeGreaterThan(0); for (const s of p.officialSource) expect(s.url).toMatch(/^https:\/\/([a-z]+\.)?osym\.gov\.tr\/|^https:\/\/dokuman\.osym\.gov\.tr\//); expect(p.verifiedAt).toMatch(/^\d{4}-/);
    }
    expect(EX.PROFILES.yokdil_health.questionDistribution).toEqual({ vocabulary: 6, grammar: 14, cloze: 10, completion: 11, en_tr: 6, tr_en: 6, paragraph: 6, irrelevant: 6, reading: 15 });
    expect(EX.PROFILES.yds.questionTypes).toContain('dialogue'); expect(EX.PROFILES.yokdil_health.questionTypes).not.toContain('dialogue');
  });
  test('D-EX-02: profil geçişleri (e-YDS → YÖKDİL → YDS → e-YDS) hiçbir öğrenme kaydını değiştirmez', async ({ page }) => {
    await boot(page, fixture().state); await answer(page); await page.evaluate(async () => { await YDS.startLex('new'); await YDS.backToQuestions(); });
    const a = pick(await S(page), LEARNING), r0 = (await readDB(page)).reviews; await page.click('[data-tab="dashboard"]');
    for (const id of ['yokdil_health', 'yokdil_science', 'yds', 'eyds']) {
      await page.selectOption('#profileSelect', id); await expect.poll(() => page.evaluate(() => YDS.__test.activeProfile().id)).toBe(id);
      expect(pick(await S(page), LEARNING)).toEqual(a); expect((await readDB(page)).reviews).toEqual(r0);
    }
    expect((await S(page)).examDate).toBe('2027-01-16'); // e-YDS hedefi kaybolmadı
  });
  test('D-EX-03: tam denemeler kendi sınavının dağılımına uyar; YÖKDİL okuması 5 parça x 3 soru', async ({ page }) => {
    await boot(page, fixture().state);
    for (const id of ['yokdil_health', 'yokdil_science', 'yokdil_social', 'yds', 'eyds']) {
      await page.evaluate(id => YDS.selectProfile(id), id); await page.evaluate(() => YDS.startExam('full'));
      const r = await page.evaluate(() => { const T = YDS.__test, x = T.getState().exam, c = {}, g = {}; for (const i of x.ids) { const q = T.findQuestion(i), t = T.T2.typeIdOf(q); c[t] = (c[t] || 0) + 1; if (t === 'reading') g[q.pid] = (g[q.pid] || 0) + 1; } return { c, g, minutes: x.minutes, uniq: new Set(x.ids).size, missing: x.missing, inDomain: x.inDomain }; });
      expect(r.c, id).toEqual(EX.PROFILES[id].questionDistribution); expect(r).toMatchObject({ minutes: 180, uniq: 80, missing: {} });
      expect(new Set(Object.values(r.g))).toEqual(new Set([EX.PROFILES[id].readingGroup])); if (id.startsWith('yok')) expect(r.inDomain).toBeGreaterThanOrEqual(60);
      await page.evaluate(() => YDS.closeExam());
    }
  });
  test('D-EX-04: soru türü ve alan testi; görülmüş soru sayısı bildirilir', async ({ page }) => {
    await boot(page, fixture().state);
    await page.evaluate(() => YDS.startExam('type', 'irrelevant')); expect(await page.evaluate(() => { const T = YDS.__test; return T.getState().exam.ids.map(i => T.T2.typeIdOf(T.findQuestion(i))); })).toEqual(Array(12).fill('irrelevant')); await page.evaluate(() => YDS.closeExam());
    await page.evaluate(() => YDS.startExam('domain', 'health')); expect(await page.evaluate(() => { const T = YDS.__test, ids = T.getState().exam.ids; return ids.length >= 15 && ids.every(i => T.EX.inDomain(T.findQuestion(i).topic, 'health')); })).toBe(true); await page.evaluate(() => YDS.closeExam());
    const seen = await page.evaluate(() => { const T = YDS.__test, qs = T.selectableQuestions().filter(q => !q.pid).slice(0, 30); return T.T2.buildExam(qs, { mode: 'type', typeId: 'grammar', seenOf: () => 1, profile: T.activeProfile() }).seen; }); expect(seen).toBeGreaterThan(0);
  });
  test('D-EX-05: birden çok hedef; günü geçen arşivlenir, sıradaki etkinleşir, sonuç girilebilir, öğrenme aynı kalır', async ({ page }) => {
    await boot(page, fixture().state);
    await page.click('[data-tab="settings"]'); await page.selectOption('#calendarPick', 'yokdil-2027-1|yokdil_health'); await page.selectOption('#targetStatus', 'Planned'); await page.evaluate(() => YDS.setTarget());
    let s = await S(page); expect(s.goals.filter(g => g.status === 'Active').map(g => g.profile)).toEqual(['eyds']); expect(s.goals.find(g => g.profile === 'yokdil_health' && g.status === 'Planned').date).toBe('2027-02-28');
    const a = pick(s, LEARNING); await page.clock.setSystemTime(new Date('2027-01-17T10:00:00+03:00')); await reload(page);
    s = await S(page); expect(pick(s, LEARNING)).toEqual(a); expect(s.goals.find(g => g.id === 'eyds-2027-1-en')).toMatchObject({ status: 'Archived', result: null }); expect(s.examDate).toBe('2027-02-28'); expect(await page.evaluate(() => YDS.__test.activeProfile().id)).toBe('yokdil_health');
    await page.click('[data-tab="dashboard"]'); await page.fill('#goalResultInput', '72.5'); await page.click('#postExam button'); await expect.poll(async () => (await S(page)).goals.find(g => g.id === 'eyds-2027-1-en')).toMatchObject({ status: 'Completed', result: 72.5 });
    expect((await S(page)).examDate).toBe('2027-02-28');
  });
  test('D-EX-06: sınav tarihi olmadan plan kurulur ve çalışılır; hedef arşivlemek ilerlemeyi silmez', async ({ page }) => {
    await boot(page, fixture().state); const a = pick(await S(page), LEARNING);
    await page.evaluate(() => YDS.setGoalStatus('eyds-2027-1-en', 'Archived')); const s = await S(page); expect(s.examDate).toBeNull(); expect(pick(s, LEARNING)).toEqual(a);
    expect(await page.evaluate(() => YDS.__test.daysToExam())).toBeNull(); expect(await page.textContent('#countdownBadge')).toContain('sınav tarihi yok');
    await page.evaluate(() => YDS.startSession()); expect((await S(page)).session.queue.length).toBeGreaterThan(10); await answer(page); expect((await S(page)).answered).toBe(63);
  });
  test('D-EX-07: hedef listesi olmayan eski kayıt ve eski yedek kayıpsız hedefe çevrilir', async ({ page }) => {
    await boot(page, fixture().state); const s = await S(page);
    expect(s.goals.map(g => [g.date, g.status])).toEqual([['2026-12-19', 'Archived'], ['2027-01-16', 'Active']]); expect(s.examHistory).toHaveLength(1);
  });
  test('D-MODE-01: çalışma modu ve sınav yakınlığı politikası', () => {
    const m = (days, o = {}) => EX.studyMode({ days, answered: 400, recentAcc: .7, ...o }).id;
    expect(m(null)).toBe('development'); expect(m(null, { answered: 20 })).toBe('foundation'); expect(m(null, { solid: 800, recentAcc: .9 })).toBe('maintenance'); expect(m(20)).toBe('exam'); expect(m(45)).toBe('development'); expect(m(20, { override: 'maintenance' })).toBe('maintenance');
    expect([90, 45, 20, 10, 5, 1].map(d => EX.bandOf(d).id)).toEqual(['far', 'd60', 'd30', 'd14', 'last7', 'last24']); expect(EX.bandOf(null)).toBeNull();
    const share = EX.BANDS.map(b => b.newShare); expect([...share].sort((a, b) => a - b)).toEqual(share); // sınav yaklaştıkça yeni konu azalır
    expect(T2.PLAN_MINUTES).toEqual([30, 60, 90, 120, 180]);
  });
});

test.describe('Otomatik yerel yedek', () => {
  test('D-BAK-01: günün ilk cevabından sonra bir günlük ve bir haftalık yedek; her cevapta kopya yok', async ({ page }) => {
    await boot(page, fixture().state); for (let i = 0; i < 4; i++) await answer(page);
    const kinds = (await readDB(page)).backups.map(b => b.kind).filter(k => ['daily', 'weekly'].includes(k)).sort(); expect(kinds).toEqual(['daily', 'weekly']);
    expect(await page.textContent('#storageHealth')).toContain('Son otomatik yerel yedek'); await expect(page.locator('#healthNotes')).not.toContainText('Yedek güncel değil');
  });
  test('D-BAK-02: 30 çalışma gününde 7 günlük ve 4 haftalık yedek kalır; yedek birebir geri yüklenir', async ({ page }) => {
    await boot(page, fixture().state, { now: '2026-12-26T10:00:00+03:00' });
    for (let i = 0; i < 30; i++) { await page.clock.setSystemTime(new Date(Date.parse('2026-12-26T10:00:00+03:00') + i * 86400000)); await answer(page); }
    const db = await readDB(page), of = k => db.backups.filter(b => b.kind === k); expect(of('daily')).toHaveLength(7); expect(of('weekly')).toHaveLength(4); expect(db.reviews).toHaveLength(30);
    const b = of('daily').sort((x, y) => x.createdAt < y.createdAt ? -1 : 1)[2]; const r = await page.evaluate(id => YDS.restoreBackup(id, { confirmFn: () => true }), b.id); expect(r.ok).toBe(true);
    const d2 = await readDB(page); expect(d2.reviews.map(e => e.id).sort()).toEqual(b.reviews.map(e => e.id).sort()); expect(d2.state.answered).toBe(b.state.answered); expect(d2.backups.some(x => x.kind === 'prerestore' && x.pinned && x.reviews.length === 30)).toBe(true);
  });
  test('D-BAK-03: yer yoksa yedek atlanır ve açıkça söylenir; cevap yine kaydedilir', async ({ page }) => {
    await page.addInitScript(() => { StorageManager.prototype.estimate = async () => ({ quota: 1e6, usage: 999e3 }); });
    await boot(page, fixture().state); await answer(page); const db = await readDB(page); expect(db.reviews).toHaveLength(1); expect(db.backups.some(b => b.kind === 'daily')).toBe(false); expect(await page.textContent('#storageHealth')).toContain('yer az');
  });
});

// Yayını taklit eden küçük sunucu: dosyalar depodan gelir, overlay bazılarını değiştirir, broken bazılarını bozar.
async function site() {
  const st = { overlay: {}, broken: new Set(), hits: [] };
  const srv = http.createServer((q, r) => {
    const f = decodeURIComponent(q.url.split('?')[0]).slice(1) || 'index.html'; st.hits.push(f);
    if (st.broken.has(f)) { r.writeHead(503); return r.end(); }
    let b = st.overlay[f]; try { b = b ?? fs.readFileSync(path.join(ROOT, f)); } catch (e) { r.writeHead(404); return r.end(); }
    r.writeHead(200, { 'content-type': { '.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json' }[path.extname(f)] || 'application/octet-stream', 'cache-control': 'max-age=600' }); r.end(b);
  });
  await new Promise(r => srv.listen(0, '127.0.0.1', r)); st.url = `http://127.0.0.1:${srv.address().port}/`; st.close = () => new Promise(r => { srv.closeAllConnections(); srv.close(r); }); return st;
}
// Yeni sürüm: sürüm numarası ve bir betiği değişmiş tam ve tutarlı bir yayın.
function release(version) {
  const sha = (b, e) => crypto.createHash('sha256').update(b).digest(e), js = Buffer.concat([fs.readFileSync(path.join(ROOT, 'exam-profiles.js')), Buffer.from(`\nwindow.__REL="${version}";`)]), v = sha(js, 'hex').slice(0, 12);
  const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8').replace(/const APP_VERSION="[^"]+"/, `const APP_VERSION="${version}"`).replace(/<script src="exam-profiles\.js[^>]*>/, `<script src="exam-profiles.js?v=${v}" integrity="sha256-${sha(js, 'base64')}">`);
  const m = JSON.parse(fs.readFileSync(path.join(ROOT, 'version.json'), 'utf8')); for (const k of Object.keys(m.files)) if (k.startsWith('exam-profiles.js')) delete m.files[k];
  m.files[`exam-profiles.js?v=${v}`] = sha(js, 'hex'); m.files['./'] = sha(html, 'hex'); m.appVersion = version; m.buildId = sha(version, 'hex').slice(0, 16);
  return { 'index.html': html, 'exam-profiles.js': js, 'version.json': JSON.stringify(m) };
}
test.describe('Uygulama güncellemesi', () => {
  const open = async (browser, st) => { const ctx = await browser.newContext({ serviceWorkers: 'allow', timezoneId: 'Europe/Istanbul' }), page = await ctx.newPage(); await openApp(page, { url: st.url }); await page.waitForFunction(() => navigator.serviceWorker.controller); return { ctx, page }; };
  const ver = page => page.evaluate(() => [YDS.__test.APP_VERSION, window.__REL || null, YDS.__test.MODULES_OK]);
  const NOW = /const APP_VERSION="([^"]+)"/.exec(fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8'))[1];
  test('D-UPD-01: version.json bütün dosyaların özetiyle uyumlu', () => { const { build } = require('../tools/build-version.js'), b = build(); expect(fs.readFileSync(path.join(ROOT, 'version.json'), 'utf8')).toBe(b.json); expect(fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8')).toBe(b.html); });
  test('D-UPD-02: açık soru yarıda kesilmez; yeni sürüm sonraki açılışta gelir; ilerleme ve soru aynı, sürüm öncesi yedek alınır', async ({ browser }) => {
    const st = await site(); try {
      const { ctx, page } = await open(browser, st); await answer(page); await page.evaluate(async () => { await YDS.nextTask(); await YDS.showQuestion(); }); const a = await S(page);
      st.overlay = release('2030.1.1.A'); await page.evaluate(() => YDS.checkAppUpdate()); await expect(page.locator('#healthNotes')).toContainText('Yeni sürüm hazır: 2030.1.1.A');
      expect(await ver(page)).toEqual([NOW, null, true]); expect((await S(page)).current).toEqual(a.current);
      await reload(page); expect(await ver(page)).toEqual(['2030.1.1.A', '2030.1.1.A', true]); const b = await S(page); expect(b.current).toEqual(a.current); expect(pick(b, LEARNING)).toEqual(pick(a, LEARNING));
      const db = await readDB(page); expect(db.reviews).toHaveLength(1); expect(db.backups.some(x => x.kind === 'preupdate')).toBe(true); await ctx.close();
    } finally { await st.close(); }
  });
  test('D-UPD-03: eksik veya bozuk yayın etkinleşmez; dosyalar karışmaz; son çalışan sürüm açılır; düzelince güncellenir', async ({ browser }) => {
    const st = await site(); try {
      const { ctx, page } = await open(browser, st); const rel = release('2030.1.1.A');
      st.overlay = rel; st.broken.add('exam-profiles.js'); await reload(page); expect(await ver(page)).toEqual([NOW, null, true]); // dosya indirilemedi
      st.broken.clear(); st.overlay = { ...rel, 'exam-profiles.js': fs.readFileSync(path.join(ROOT, 'exam-profiles.js')) }; await reload(page); expect(await ver(page)).toEqual([NOW, null, true]); // yarım yayılmış: özet tutmuyor
      st.overlay = rel; await reload(page); expect(await ver(page)).toEqual(['2030.1.1.A', '2030.1.1.A', true]);
      st.overlay = {}; await reload(page); expect(await ver(page)).toEqual(['2030.1.1.A', '2030.1.1.A', true]); // eski kopya sunan ağ geriye götüremez
      await ctx.setOffline(true); await reload(page); expect(await ver(page)).toEqual(['2030.1.1.A', '2030.1.1.A', true]); await ctx.close();
    } finally { await st.close(); }
  });
});
