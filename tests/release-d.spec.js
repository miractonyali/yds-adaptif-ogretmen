// Uzun vadeli kullanım: sınav profilleri, hedefler, otomatik yedek ve güncelleme, bildirim, yerel üretim, kelime katmanları, okuma.
const { test, expect } = require('@playwright/test');
const fs = require('fs'), path = require('path'), http = require('http'), crypto = require('crypto');
const { fixture, seed, openApp, readDB } = require('./helpers');
const ROOT = path.join(__dirname, '..');
const EX = require('../exam-profiles.js'), T2 = require('../teacher-engine.js');
const sum = o => Object.values(o).reduce((a, b) => a + b, 0);

async function boot(page, state, { now = '2026-12-26T10:00:00+03:00', manifest = null, packs = {} } = {}) {
  await page.clock.install({ time: new Date(now) });
  if (manifest) { page.__manifest = true; await page.route('**/content/manifest.json*', r => r.fulfill({ json: manifest })); }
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
  test('D-EX-02: başta sınav seçimi yok; Fen ve Sosyal seçilemez; eski Fen hedefi ve öğrenme kaydı kaybolmaz', async ({ page }) => {
    await boot(page, fixture().state); await answer(page);
    await expect(page.locator('#profileSelect')).toHaveCount(0); await page.click('[data-tab="dashboard"]'); expect(await page.locator('#dashboard select').count()).toBe(0);
    await expect(page.locator('#curriculumBox')).toContainText('YÖKDİL Sağlık, e-YDS ve YDS'); await expect(page.locator('#countdownBadge')).toContainText('e-YDS'); await expect(page.locator('#countdownBadge')).not.toContainText('YÖKDİL');
    await page.click('[data-tab="settings"]'); expect(await page.locator('#targetProfile option').evaluateAll(l => l.map(o => o.value))).toEqual(['eyds', 'yds', 'yokdil_health']);
    expect(await page.locator('#calendarPick').textContent()).not.toMatch(/Fen|Sosyal/);
    const a = pick(await S(page), LEARNING), r0 = (await readDB(page)).reviews;
    await page.evaluate(() => YDS.saveGoal({ id: 'eski', profile: 'yokdil_science', name: 'YÖKDİL Fen', date: '2027-02-28', targetScore: 70, priority: 1, status: 'Active' })); await reload(page);
    const s = await S(page); expect(s.goals.find(g => g.id === 'eski').profile).toBe('yokdil_science'); expect(pick(s, LEARNING)).toEqual(a); expect((await readDB(page)).reviews).toEqual(r0);
    await page.click('[data-tab="settings"]'); expect(await page.inputValue('#targetProfile')).toBe('yokdil_science'); expect(await page.evaluate(() => YDS.__test.activeProfile().id)).toBe('common');
  });
  test('D-CUR-01: müfredat 32 modülün hepsini bir kez, bütün soru türlerini kapsar; ağırlık toplamı 80', () => {
    const mods = require('../grammar-modules.js').modules.map(m => m.id), all = EX.CURRICULUM.flatMap(u => u.modules);
    expect([...all].sort()).toEqual([...mods].sort()); const types = new Set(EX.CURRICULUM.flatMap(u => u.types)); for (const t of EX.COMMON.questionTypes) if (!['vocabulary', 'grammar'].includes(t)) expect(types.has(t), t).toBe(true);
    for (const id of ['yokdil_health', 'eyds', 'yds']) for (const t of EX.PROFILES[id].questionTypes) expect(EX.COMMON.questionTypes).toContain(t);
    expect(sum(EX.COMMON.questionDistribution)).toBe(80);
  });
  test('D-CUR-02: ünite cevap geçmişinden ilerler; zorlanılan konu müfredatı kilitlemez', () => {
    const run = m => EX.curriculumStatus(id => m[id] || { answered: 0, recentAcc: null }, () => 8), ok = { answered: 5, recentAcc: .8 };
    expect(run({}).current.n).toBe(1); expect(run({ 'tense-present': ok }).current.n).toBe(1); expect(run({ 'tense-present': ok, 'tense-past': ok }).current.n).toBe(2);
    expect(run({ 'tense-present': ok, 'tense-past': { answered: 6, recentAcc: .3 } }).current.n).toBe(1); expect(run({ 'tense-present': ok, 'tense-past': { answered: 8, recentAcc: .3 } }).current.n).toBe(2);
    expect(run(Object.fromEntries(EX.CURRICULUM.flatMap(u => u.modules).map(m => [m, ok])))).toMatchObject({ done: 16, current: null });
  });
  test('D-CUR-03: boş kayıtta gün, birinci ünitenin konu anlatımıyla başlar; şık gösterilmez; ünite ilerler', async ({ page }) => {
    await boot(page, null); await page.evaluate(() => YDS.setPlanMinutes(90)); await page.click('#startBtn');
    await expect(page.locator('#lessonPane')).toBeVisible(); await expect(page.locator('#questionPane')).toBeHidden(); await expect(page.locator('#lessonPane')).toContainText('Geniş ve şimdiki zaman');
    const r = await page.evaluate(() => { const s = YDS.__test.getState().session; return { focus: s.blocks.filter(b => b.id === 'grammar').map(b => b.focus), first: s.blocks[s.queue[0]].id, reason: s.reason, n: s.blocks.reduce((a, b) => a + b.n, 0), q: s.queue.length }; });
    expect(r.focus).toEqual(['tense-present', 'tense-past']); expect(r.first).toBe('grammar'); expect(r.reason).toContain('müfredat ünitesi 1/16'); expect(r.q).toBe(r.n);
    for (let i = 0; i < 90 && await page.evaluate(() => YDS.__test.curriculum().current.n) === 1; i++) await page.evaluate(async i => {
      const T = YDS.__test; if (i % 2 === 0) await YDS.practiceModule(i % 4 ? 'tense-present' : 'tense-past'); if (T.getState().current.phase === 'answered') await YDS.nextTask(); if (T.getState().current.phase === 'lesson') await YDS.showQuestion(); await YDS.answer(T.currentQuestion().ans); }, i);
    expect(await page.evaluate(() => YDS.__test.curriculum().current.n)).toBe(2); await reload(page); await expect(page.locator('#curriculumBox')).toContainText('Ünite 2/16');
  });
  test('D-EX-03: tam denemeler kendi sınavının dağılımına uyar; YÖKDİL okuması 5 parça x 3 soru', async ({ page }) => {
    await boot(page, fixture().state);
    for (const id of ['yokdil_health', 'yds', 'eyds']) {
      await page.evaluate(id => YDS.startExam('full', id), id);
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
    s = await S(page); expect(pick(s, LEARNING)).toEqual(a); expect(s.goals.find(g => g.id === 'eyds-2027-1-en')).toMatchObject({ status: 'Archived', result: null }); expect(s.examDate).toBe('2027-02-28'); expect(s.goals.find(g => g.id === s.activeGoalId).profile).toBe('yokdil_health');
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

// ---------- İçerik bildirimi ----------
const REAL = JSON.parse(fs.readFileSync(path.join(ROOT, 'content/manifest.json'), 'utf8')), PACK = JSON.parse(fs.readFileSync(path.join(ROOT, REAL.packs[0].url), 'utf8'));
const { checksum } = require('../tools/build-packs.js');
const one = (over = {}, pack = PACK) => ({ kind: REAL.kind, packs: [{ ...REAL.packs[0], checksum: checksum(pack), ...over }] });
const withPack = { manifest: { kind: REAL.kind, packs: [REAL.packs[0]] }, packs: { [REAL.packs[0].url]: PACK } };
const sync = page => page.evaluate(() => YDS.syncContent(true));
test.describe('Otomatik içerik güncellemesi', () => {
  test('D-CON-01: paket açılışta kendiliğinden kurulur, kalıcıdır, yedek alınır, açık soru ve ilerleme değişmez; geri alınınca yeniden kurulmaz', async ({ page }) => {
    await boot(page, fixture().state, withPack); await sync(page);
    const info = () => page.evaluate(() => { const T = YDS.__test, c = T.getContent(); return [c.version, c.questions.length, c.units.length, Object.keys(c.guides).length, T.LEX.more.length]; });
    const a = await info(); expect(a[0]).toBe(PACK.version); expect(a.slice(2)).toEqual([PACK.units.length, Object.keys(PACK.guides).length, PACK.units.length]);
    const db = await readDB(page); expect(db.backups.some(b => b.kind === 'precontent')).toBe(true); const old = LEARNING.filter(k => k in fixture().state); expect(pick(await S(page), old)).toEqual(pick(fixture().state, old));
    await reload(page); expect(await info()).toEqual(a); expect((await sync(page)).status).toBe('noop');
    const cur = (await S(page)).current; await page.evaluate(() => YDS.rollbackContentPack()); expect((await info())[2]).toBe(0); expect((await S(page)).current.qId).toBe(cur.qId);
    expect((await sync(page)).status).toBe('blocked'); expect((await info())[2]).toBe(0);
  });
  test('D-CON-02: bozuk, denetimsiz, anahtarı uyuşmayan, erişilemeyen ve yeni uygulama isteyen paketler kurulmaz', async ({ page }) => {
    const st = { m: { kind: REAL.kind, packs: [] }, p: PACK };
    await page.route('**/content/packs/**', r => typeof st.p === 'number' ? r.fulfill({ status: st.p, body: '' }) : r.fulfill({ json: st.p }));
    await boot(page, fixture().state, { manifest: { kind: REAL.kind, packs: [] } }); await page.route('**/content/manifest.json*', r => typeof st.m === 'string' ? r.fulfill({ body: st.m }) : r.fulfill({ json: st.m }));
    await sync(page); const before = await page.evaluate(() => YDS.__test.getContent().version), id = PACK.questions[0].id;
    const wrong = { ...PACK, qa: { ...PACK.qa, solved: { ...PACK.qa.solved, [id]: (PACK.questions[0].ans + 1) % 5 } } }, draft = { ...PACK, qa: { ...PACK.qa, status: 'structural_validated' } };
    for (const [m, p, why] of [[one({ checksum: 'sha256:00' }), PACK, 'bütünlük'], [one({ qa: 'draft' }), PACK, 'denetimi'], [one({}, draft), draft, 'anlam denetimi'], [one({}, wrong), wrong, 'uyuşmuyor'], [one(), 503, 'HTTP 503'], [one({ url: 'https://example.com/x.json' }), PACK, 'adres']]) {
      Object.assign(st, { m, p }); const r = await sync(page); expect(r.status, why).toBe('rejected'); expect(r.errors[0]).toContain(why);
    }
    st.m = one({ minAppVersion: '2099.1.1' }); st.p = PACK; expect((await sync(page)).status).toBe('noop'); st.m = '<html>'; expect((await sync(page)).status).toBe('failed');
    expect(await page.evaluate(() => YDS.__test.getContent().version)).toBe(before); expect((await readDB(page)).backups.some(b => b.kind === 'precontent')).toBe(false);
    st.m = one(); expect((await sync(page)).status).toBe('installed');
  });
  test('D-CON-03: bildirilen soru sorulmaz ve ölçüme girmez; geçmiş korunur, bildirim geri alınabilir', async ({ page }) => {
    await boot(page, fixture().state); const id = await answer(page), look = () => page.evaluate(id => { const T = YDS.__test; return [T.selectableQuestions().some(q => q.id === id), T.getReviews().filter(T.isEvidence).length, T.getReviews().length, T.reportList().length]; }, id);
    const a = await look(); await page.evaluate(() => YDS.switchTab('teacher')); await page.locator('#reportBox summary').click(); await page.selectOption('#reportReason', { index: 1 }); await page.fill('#reportNote', 'iki doğru var'); await page.click('#reportSend'); await expect(page.locator('#reportUndo')).toBeVisible();
    expect(await look()).toEqual([false, a[1] - 1, a[2], 1]); await reload(page); expect((await look())[3]).toBe(1);
    await page.evaluate(id => YDS.undoReport(id), id); expect(await look()).toEqual(a);
  });
});

test.describe('Kelime katmanları', () => {
  test('D-LAY-01: ek katmanlar CORE-1000 sayısını değiştirmez; sağlık kelimeleri verilir, fen ve sosyal verilmez', async ({ page }) => {
    await boot(page, fixture().state, withPack); await sync(page);
    const [c, h] = await page.evaluate(() => { const T = YDS.__test; return [T.LEX.units.length, T.coreStats().layerNew]; }); expect(c).toBe(1000); expect(h).toBe(PACK.units.filter(u => u.layer === 'health').length);
    await page.evaluate(() => YDS.switchTab('vocab')); expect(await page.locator('#coreLayer option').evaluateAll(l => l.filter(o => !o.hidden).map(o => o.value))).toEqual(expect.not.arrayContaining(['science', 'social'])); await page.selectOption('#coreLayer', 'health'); await expect(page.locator('#coreTable')).toContainText('prevalence');
  });
  test('D-LAY-02: kişisel kelime eklenir, kalıcıdır, çekirdekteki kelimenin kopyası açılmaz, silinince kaydı kalır', async ({ page }) => {
    await boot(page, fixture().state); await page.evaluate(() => YDS.switchTab('vocab')); await page.getByText('Kendi kelimeni ekle').click();
    await page.fill('#pvWord', 'serendipity'); await page.fill('#pvMeaning', 'mutlu rastlantı'); await page.fill('#pvSentence', 'The discovery was a case of pure serendipity.'); await page.fill('#pvTr', 'Buluş tam bir mutlu rastlantıydı.'); await page.locator('#vocab button', { hasText: 'Ekle' }).first().click(); await expect(page.locator('#pvStatus')).toContainText('Eklendi');
    await reload(page); expect(await page.evaluate(() => YDS.__test.LEX.byId.get('lx_p_serendipity').m)).toBe('mutlu rastlantı');
    const r = await page.evaluate(() => YDS.addPersonalWord({ w: 'abandon', m: 'terk etmek', pos: 'v' })); expect(r.existing).toBe('lx_abandon'); expect((await S(page)).personalVocab).toHaveLength(1);
    await page.evaluate(() => YDS.removePersonalWord('lx_p_serendipity')); expect(await page.evaluate(() => YDS.__test.LEX.byId.has('lx_p_serendipity'))).toBe(false);
  });
  test('D-LAY-03: paketteki her kelime için bütün görevler kurulabilir ve doğru şık tektir', async ({ page }) => {
    await boot(page, fixture().state, withPack); await sync(page);
    const bad = await page.evaluate(() => { const T = YDS.__test, L = T.LEX, out = []; for (const u of L.more) for (const k of ['tr_en', 'en_tr', 'cloze', 'recall', 'colloc', 'trans', 'reading']) { const t = L.build(u.id, k); if (!t) { out.push(u.w + ':' + k); continue; } if (t.opts && (new Set(t.opts).size !== t.opts.length || !(t.ans >= 0 && t.ans < t.opts.length))) out.push(u.w + ':' + k + ':şık'); } return out; });
    expect(bad).toEqual([]);
  });
});

// ---------- Yerel türetme, okuma, uzun dönem ----------
const LG = require('../local-generator.js'), LXF = require('../lex-forms.js');
test.describe('Doğrulanmış yerel türetme', () => {
  test('D-GEN-01: her çeşit kendi anahtarını taşır; anahtarı görmeyen çözücü aynı tek cevabı bulur; bozuk anahtar elenir', () => {
    expect(LG.active.length).toBe(LG.all.length); expect(LG.active.length).toBeGreaterThan(250); expect(new Set(LG.active.map(q => q.q)).size).toBe(LG.active.length);
    for (const q of LG.active) { const { ans, why, traps, ...open } = q; expect(LG.solve(open), q.id).toEqual([ans]); expect(why).toHaveLength(5); expect(traps.filter(t => t === null)).toHaveLength(1); expect(why[ans]).toMatch(/^Doğru/); expect(q.opts_tr.every(Boolean)).toBe(true); expect(LG.verify({ ...q, ans: (ans + 1) % 5 }).length).toBeGreaterThan(0); }
    for (const c of LG.SCENES) { const f = LXF.formsOf(c.v[0], 'v'); expect(c.v).toEqual([f.base, f.s, f.ed, f.en, f.ing]); }
    const { stemKey } = require('../tools/questions/audit.js'), bank = new Set(window.YDS_BANK_2027.questions.map(q => stemKey(q.q))); expect(LG.active.filter(q => bank.has(stemKey(q.q)))).toEqual([]);
  });
  test('D-GEN-02: yalnız bankadaki yeni sorular bitince türetilir; günlük sınır tutar; eski dinamik üretim kapalı; denemeye girmez', async ({ page }) => {
    await boot(page, fixture().state);
    const r = await page.evaluate(() => { const T = YDS.__test, s = T.getState(), H = d => ({ seen: 1, correct: 1, wrong: 0, last: d, nextDue: '2027-06-01' }), ids = [];
      const before = T.chooseQuestion(s, { module: 'inversion' }).id;
      for (const q of T.getContent().questions) if (T.T2.moduleIdOf(q) === 'inversion') s.qHistory[q.id] = H('2026-12-01');
      for (let i = 0; i < 24; i++) { const q = T.chooseQuestion(s, { module: 'inversion' }); ids.push(q.id); s.qHistory[q.id] = H('2026-12-26'); s.recentIds.push(q.id); }
      return [before, ids, T.localToday(s), T.DYNAMIC_GENERATION_ENABLED, T.generateVariant()]; });
    expect(r[0]).not.toMatch(/^lg_/); expect(r[1].slice(0, 20).every(x => /^lg_inversion_/.test(x))).toBe(true); expect(new Set(r[1].slice(0, 20)).size).toBe(20); expect(r[1].slice(20).some(x => /^lg_/.test(x))).toBe(false); expect(r.slice(2)).toEqual([20, false, null]);
    await page.evaluate(() => YDS.startExam('full')); expect((await S(page)).exam.ids.some(x => x.startsWith('lg_'))).toBe(false);
  });
  test('D-GEN-03: türetilmiş soru cevaplanınca kayıt oluşur, yenilemede çözülür, dilbilgisi ustalığına sayılır', async ({ page }) => {
    await boot(page, fixture().state);
    const id = await page.evaluate(async () => { const T = YDS.__test; await T.commitState(d => { for (const q of T.getContent().questions) if (T.T2.moduleIdOf(q) === 'inversion') d.qHistory[q.id] = { seen: 1, correct: 1, wrong: 0, last: '2026-12-01', nextDue: '2027-06-01' }; }); await YDS.practiceModule('inversion'); await YDS.showQuestion(); const q = T.currentQuestion(); await YDS.answer(q.ans); return q.id; });
    expect(id).toMatch(/^lg_inversion/); await reload(page); const r = await page.evaluate(id => { const T = YDS.__test; return [T.findQuestion(id).ans, T.getReviews().at(-1).qId, T.learningStats().mod.inversion.length, T.questionMeta(T.findQuestion(id)).source]; }, id); expect(r).toEqual([LG.get(id).ans, id, 1, 'yerel türetme']);
  });
});

test.describe('Akademik okuma ve uzun dönem özeti', () => {
  test('D-READ-01: çözümleme ve çeviri sorulardan önce kapalı; özet kalıcı; kelime parçadan eklenir', async ({ page }) => {
    await boot(page, fixture().state, withPack); await sync(page); const pid = PACK.questions[0].pid, title = PACK.passages[pid].title, box = page.locator('#readingBox');
    await page.evaluate(() => YDS.switchTab('readingTab')); await box.locator('.teach', { hasText: title }).getByRole('button').click(); await expect(box).toContainText('Bütün soruları bir kez çözünce açılır'); await expect(box).not.toContainText(PACK.guides[pid].main);
    await page.fill('#rdSummary', 'Taslak özet'); await box.locator('.tap', { hasText: /^scurvy$/ }).click(); await expect(page.locator('#rdSummary')).toHaveValue('Taslak özet');
    await page.fill('#rwMeaning', 'iskorbüt'); await page.click('#rwAdd'); await expect(box).toContainText('kişisel listene eklendi'); await page.click('#rdSave'); await expect(box).toContainText('Kaydedildi');
    await page.click('#rdSolve'); await expect(page.locator('#teacher')).toBeVisible(); const n = PACK.questions.filter(q => q.pid === pid).length, got = [];
    for (let i = 0; i < n; i++) got.push(await page.evaluate(async () => { const T = YDS.__test; await YDS.showQuestion(); const q = T.currentQuestion(); await YDS.answer(q.ans); await YDS.nextTask(); return q.pid + '#' + q.n; }));
    expect(got).toEqual(Array.from({ length: n }, (_, i) => `${pid}#${i + 1}`)); expect(await page.evaluate(() => YDS.__test.currentQuestion().pid || null)).not.toBe(pid);
    await reload(page); await page.evaluate(p => { YDS.switchTab('readingTab'); YDS.openReading(p); }, pid); await expect(box).toContainText(PACK.guides[pid].main); await expect(page.locator('#rdSummary')).toHaveValue('Taslak özet'); expect((await S(page)).personalVocab.map(u => u.w)).toContain('scurvy');
  });
  test('D-DASH-01: 7/30/90 günlük özet kayıtlarla aynı; bulut ve yapay zekâ durumu dürüst', async ({ page }) => {
    await boot(page, fixture().state); await page.evaluate(() => YDS.__test.commitState(d => { d.daily = { '2026-12-26': { answered: 4, correct: 3, minutes: 5 }, '2026-12-10': { answered: 10, correct: 5, minutes: 20 }, '2026-10-05': { answered: 6, correct: 6, minutes: 10 }, '2026-01-01': { answered: 99, correct: 0, minutes: 99 } }; }));
    expect(await page.evaluate(() => [7, 30, 90].map(n => { const p = YDS.__test.periodStats(n); return [p.answered, p.correct, p.activeDays]; }))).toEqual([[4, 3, 1], [14, 8, 2], [20, 14, 3]]);
    await page.evaluate(() => YDS.switchTab('progress')); await expect(page.locator('#periodStats')).toContainText('%75 (3/4)');
    await expect(page.locator('#storageHealth')).toContainText('Yerel kayıt aktif — bulut eşitlemesi henüz kurulmadı.'); await expect(page.locator('#storageHealth')).toContainText('Yapay zekâ ile soru üretimi');
  });
  test('D-META-01: her soru için sınav profili, tür ve alan etiketi türetilir', async ({ page }) => {
    await boot(page, fixture().state); const r = await page.evaluate(() => { const T = YDS.__test, m = T.getContent().questions.map(T.questionMeta); return [m.filter(x => !x.type || !x.examProfiles.length || !x.conceptKey).length, m.filter(x => x.domains.includes('health')).length, m.filter(x => x.type === 'dialogue').every(x => !x.examProfiles.includes('yokdil_health'))]; });
    expect(r[0]).toBe(0); expect(r[1]).toBeGreaterThan(100); expect(r[2]).toBe(true);
  });
  test('D-SEC-01: yayımlanan dosyalarda API anahtarı veya kişisel kayıt yok; dış adrese istek yok', () => {
    const files = require('child_process').execFileSync('git', ['ls-files'], { cwd: ROOT }).toString().split('\n').filter(f => /\.(js|json|html|txt|md|yml|webmanifest)$/.test(f) && fs.existsSync(path.join(ROOT, f)) && f !== 'package-lock.json');
    for (const f of files) expect(fs.readFileSync(path.join(ROOT, f), 'utf8'), f).not.toMatch(/sk-(ant-|proj-)?[A-Za-z0-9_-]{20,}|AIza[0-9A-Za-z_-]{30,}|ghp_[A-Za-z0-9]{30,}|-----BEGIN [A-Z ]*PRIVATE KEY/);
    const app = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8').split('\n').filter(l => !l.startsWith('window.YDS_CONTENT=')).join('\n'); expect(app.match(/fetch\([`'"]https?:/g)).toBeNull();
  });
});

test.describe('Engellenen soru oturum akışında [P0]', () => {
  const blocked = { qId: 'kayip_1', phase: 'question', order: [0, 1, 2, 3, 4], selected: null, mode: 'Yeni', confidence: null, attemptId: 'a_blk' };
  const cur = (page) => page.evaluate(() => JSON.parse(JSON.stringify(YDS.__test.getState())));

  test('D-TASK-01: oturum, alan çalışması ve kelime akışı engellenen sorunun yerine yenisini koymaz', async ({ page }) => {
    const s = fixture().state; s.current = blocked; await boot(page, s);
    await page.evaluate(() => YDS.practiceModule('conditionals')); expect((await cur(page)).current).toEqual(blocked);
    await expect(page.locator('#blockedPane')).toBeVisible();
    await page.evaluate(() => YDS.startSession(true)); expect((await cur(page)).current).toEqual(blocked);
    for (let i = 0; i < 120 && !(await page.isVisible('#blockedPane')); i++) await page.evaluate(() => YDS.skipActivity());
    await expect(page.locator('#blockedPane')).toBeVisible(); const b = await cur(page); expect(b.current).toEqual(blocked);
    await page.click('#blockedSkip'); await expect(page.locator('#blockedPane')).toBeHidden(); const a = await cur(page);
    expect(a.current.qId).not.toBe('kayip_1'); expect(a.current.qId).toBeTruthy(); expect(a.skippedTasks).toHaveLength(1);
    expect([a.answered, a.correct]).toEqual([b.answered, b.correct]);
    expect(a.session.blocks.map(x => x.done)).toEqual(b.session.blocks.map(x => x.done)); expect(a.session.pos).toBe(Math.max(b.session.pos, 0));
  });

  test('D-TASK-02: parçası olmayan okuma sorusu engellenir', async ({ page }) => {
    await boot(page, null);
    const r = await page.evaluate(() => { const T = YDS.__test, q = T.allQuestions().find(q => q.pid), s = JSON.parse(JSON.stringify(T.getState())); s.current = { qId: q.id, phase: 'lesson', order: null, attemptId: 'x' };
      const a = T.resolveTask(s).state, p = T.getContent().passages, keep = p[q.pid]; delete p[q.pid]; const b = T.resolveTask(s); p[q.pid] = keep; return [a, b.state, b.reason]; });
    expect(r).toEqual(['RESOLVED', 'UNRESOLVED', 'passage_missing']);
  });

  test('D-TASK-03: boş kayda eski V1 yedeği yüklenir; cevaplar geri gelir ve çalışma sürer', async ({ page }) => {
    await boot(page, null); const src = fixture().state;
    await page.setInputFiles('#restoreInput', { name: 'yedek.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify({ kind: 'YDS19_PROGRESS_V1', state: src })) });
    await expect.poll(async () => (await readDB(page)).state.answered).toBe(src.answered);
    await page.reload(); await page.waitForFunction(() => window.YDS && window.YDS.__test); await page.evaluate(() => YDS.__test.init());
    const d = (await readDB(page)).state; expect([d.answered, d.correct, d.qHistory]).toEqual([src.answered, src.correct, src.qHistory]);
    await page.click('nav button[data-tab="teacher"]'); expect(['RESOLVED', 'UNINITIALIZED']).toContain(await page.evaluate(() => YDS.__test.resolveTask().state));
  });
});
