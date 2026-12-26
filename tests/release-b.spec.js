// Release B — kalıcı hafıza testleri (DB v2, atomik cevap, içerik paketleri, yedek, kurtarma, çoklu sekme, rollback).
const { test, expect } = require('@playwright/test');
const fs = require('fs');
const path = require('path');
const { fixture, synthetic, seed, openApp, readDB, failWrites, restoreWrites, releaseAHtml } = require('./helpers');

const NOW = '2026-12-24T12:00:00+03:00';
const ready = async (page) => { await page.waitForFunction(() => window.YDS && window.YDS.__test); await page.evaluate(() => YDS.__test.init()); };
const reload = async (page) => { await page.reload(); await ready(page); };
const onIndex = (fn, arg) => `if (location.pathname.endsWith('index.html')) (${fn})(${JSON.stringify(arg)})`;
async function boot(page, state, { extra, ls, now = NOW, init } = {}) {
  await page.clock.install({ time: new Date(now) });
  if (init) await page.addInitScript(init);
  await seed(page, state, { extra, ls });
  await openApp(page);
}
const bootSynthetic = (page, o = {}) => { const s = synthetic(); return boot(page, s.state, { extra: s.extra, ...o }); };
// Ekrandaki akışla n soru çözer.
const solve = (page, n, wrongEvery = 0) => page.evaluate(async ({ n, wrongEvery }) => {
  for (let i = 0; i < n; i++) {
    if (YDS.__test.getState().current.phase === 'answered') await YDS.nextTask();
    const q = YDS.__test.currentQuestion(); await YDS.showQuestion();
    const r = await YDS.answer(wrongEvery && i % wrongEvery === 0 ? (q.ans + 1) % 5 : q.ans); if (!r.ok) throw new Error(r.message);
  }
}, { n, wrongEvery });
const mem = (page) => page.evaluate(() => JSON.parse(JSON.stringify({ state: YDS.__test.getState(), reviews: YDS.__test.getReviews() })));
const core = (s) => { const { stateRevision, checkpointEpoch, updatedAt, lastWriter, ...rest } = s; return rest; };
const byId = (a) => [...a].sort((x, y) => (x.id < y.id ? -1 : 1));
// Uygulama kapalıyken veritabanını elle değiştirir (bozulma senaryoları).
async function tamper(page, fn, arg) {
  await page.goto('/__seed');
  await page.evaluate(`(async()=>{const d=await new Promise((r,j)=>{const q=indexedDB.open('yds19-adaptive-db');q.onsuccess=()=>r(q.result);q.onerror=()=>j(q.error)});
    const tx=d.transaction([...d.objectStoreNames],'readwrite');(${fn})(tx,${JSON.stringify(arg ?? null)});await new Promise((r,j)=>{tx.oncomplete=r;tx.onabort=()=>j(tx.error)});d.close()})()`);
}
const newClient = async (browser) => { const c = await browser.newContext({ baseURL: 'http://127.0.0.1:4173', timezoneId: 'Europe/Istanbul' }); return c.newPage(); };
const GOLDEN = ['schema', 'createdAt', 'answered', 'correct', 'totalMinutes', 'qHistory', 'wordHistory', 'errors', 'recentIds', 'recentTypes', 'daily',
  'generatedQuestions', 'generatedFingerprints', 'baseline', 'historicalCheckpoint', 'dayMode', 'defaultMinutes', 'autoSync'];

const Q = (id, stem, extra = {}) => ({ id, topic: 'Test', type: 'Cloze – Kelime', grammar: 'vocabulary', q: stem, tr: 'çeviri', opts: ['alpha', 'bravo', 'charlie', 'delta', 'echo'],
  opts_tr: ['a', 'b', 'c', 'd', 'e'], ans: 0, why: ['1', '2', '3', '4', '5'], old: [], new: [['zebra-word', 'zebra']], ...extra });
const PACK = (o = {}) => ({ kind: 'YDS_CONTENT_PACK_V2', packId: 'test-pack', version: '2026.12.30.1', createdAt: '2026-12-24T00:00:00Z',
  questions: [Q('tp1', 'A wholly synthetic ______ stem number one.'), Q('tp2', 'A wholly synthetic ______ stem number two.')],
  vocab: [{ word: 'zebra-word', meaning: 'zebra', note: '' }], lessons: [{ key: 'tp-lesson', title: 'Test', rules: ['kural'], match: ['zzz'] }], requires: { minAppVersion: '2026.12.20.A' }, ...o });
const install = (page, p) => page.evaluate(p => YDS.__test.installContentPack(p), p);
const contentInfo = (page) => page.evaluate(() => { const T = YDS.__test, c = T.getContent(); return { n: c.questions.length, v: c.vocab.length, l: c.lessons.length, version: c.version, state: T.getState().contentVersion, packs: T.getManifest().installedPacks.length }; });
const BASE_INFO = { n: 1354, // gömülü 534 + bank-2027.js 820
  v: 858, l: 36, version: '2026.11.22.2', state: '2026.11.22.2', packs: 0 };

test.describe('DB v1 → v2 migration [P0]', () => {
  test('B-DB-01a: sentetik kayıt — değişmezler, açık görev, sınav, tam kaynak yedeği', async ({ page }) => {
    await boot(page, fixture().state);
    const fx = fixture().state, db = await readDB(page);
    expect(db.version).toBe(2); expect(db.stores).toEqual(['backups', 'content', 'kv', 'reviews', 'state']);
    for (const k of GOLDEN) expect(db.state[k], k).toEqual(fx[k]);
    expect([db.state.answered, db.state.correct, Object.keys(db.state.qHistory).length, Object.keys(db.state.wordHistory).length, db.state.errors.length]).toEqual([62, 54, 53, 63, 8]);
    const { attemptId, ...cur } = db.state.current;
    expect(cur).toEqual(fx.current); expect(cur.qId).toBe('exp2_0126'); expect(attemptId).toBeTruthy();
    expect(db.state.examDate).toBe('2027-01-16'); expect(db.state.contentVersion).toBe('2026.11.22.2');
    expect(db.reviews).toEqual([]); expect(db.state.reviewCount).toBe(0); // event'i olmayan geçmişe event uydurulmaz
    const exact = db.backups.filter(b => b.exactSource);
    expect(exact).toHaveLength(1); expect(exact[0].state).toEqual(fx); expect(exact[0].pinned).toBe(true);
    expect(db.kvState).toEqual(fx);
    expect(await page.evaluate(() => YDS.__test.loadSource())).toBe('idb-v2');
  });

  test('B-DB-01b / B-REV-01: Release A kaydı — 120 event, 4 yedek, açık soru, remediation', async ({ page }) => {
    await bootSynthetic(page);
    const { state: src, extra } = synthetic(), db = await readDB(page);
    for (const k of [...GOLDEN, 'remediation', 'examHistory', 'examDate', 'legacyCutoff', 'scoreResult']) expect(db.state[k], k).toEqual(src[k]);
    const { attemptId, ...cur } = db.state.current; expect(cur).toEqual(src.current); expect(cur.phase).toBe('question');
    expect(db.reviews).toHaveLength(120); expect(new Set(db.reviews.map(e => e.id)).size).toBe(120);
    expect(db.state.reviewCount).toBe(120); expect(db.state.reviewLog).toHaveLength(100);
    const map = new Map(db.reviews.map(e => [e.id, e]));
    for (const e of src.reviewLog) {
      const r = map.get(e.id);
      for (const k of ['id', 'ts', 'day', 'qId', 'stemKey', 'conceptKey', 'ok', 'selected', 'words', 'type', 'grammarKey', 'mode', 'appVersion']) expect(r[k], k).toEqual(e[k]);
      expect(r.confidence).toBe(e.conf); expect('conf' in r).toBe(false); expect(r.legacy).toBe(false);
      expect(r.enriched).toEqual(expect.arrayContaining(['correctAnswer', 'topic'])); expect(r.contentVersion).toBeNull();
      expect(r.correctAnswer === r.selected).toBe(r.ok);
      expect(r.assessedLexicalTargets).toEqual([]); expect(r.incidentalLexicalExposure).toEqual(e.words);
    }
    for (const [k, v] of Object.entries(extra)) expect(db.backups.find(b => b.id === k).legacyPayload).toEqual(v);
    for (const [k, v] of Object.entries(extra)) expect(db.kv[k]).toEqual(v);
  });

  test('B-DB-02 / B-REV-02: tekrar açılış hiçbir şeyi çoğaltmaz veya değiştirmez', async ({ page }) => {
    await bootSynthetic(page);
    const a = await readDB(page);
    await reload(page); await reload(page);
    const b = await readDB(page);
    expect(b.state).toEqual(a.state); expect(b.reviews).toEqual(a.reviews); expect(b.backups).toEqual(a.backups); expect(b.kv).toEqual(a.kv);
  });

  for (const [name, init] of [
    ['state yazımı', onIndex(failWrites, { store: 'state' })], ['reviews yazımı', onIndex(failWrites, { store: 'reviews' })], ['backups yazımı', onIndex(failWrites, { store: 'backups' })],
    ['content yazımı', onIndex(failWrites, { store: 'content' })], ['state yazımı sonrası abort', onIndex(failWrites, { store: 'state', where: 'late' })],
    ['store oluşturma', onIndex(() => { IDBDatabase.prototype.createObjectStore = () => { throw new Error('şema hatası (test)'); }; })],
    ['doğrulama', onIndex(() => { const o = IDBObjectStore.prototype.add; IDBObjectStore.prototype.add = function (v) { return this.name === 'reviews' && v.id.endsWith('a') ? this.get('x') : o.apply(this, arguments); }; })],
    ['migration kodu', onIndex(() => { window.__YDS_TEST_FAIL_MIGRATION = true; })]]) {
    test(`B-DB-03: upgrade hatası (${name}) → v1 birebir, defaultState yok, salt okunur kurtarma`, async ({ page }) => {
      const s = synthetic(); if (name === 'migration kodu') { s.state = fixture().state; s.extra = {}; }
      await boot(page, s.state, { extra: s.extra, init });
      const db = await readDB(page);
      expect(db.version).toBe(1); expect(db.stores).toEqual(['kv']); expect(db.kvState).toEqual(s.state); expect(db.ls).toEqual(s.state);
      for (const [k, v] of Object.entries(s.extra)) expect(db.kv[k]).toEqual(v);
      expect(await page.evaluate(() => [YDS.__test.mode(), YDS.__test.getState().answered])).toEqual(['recovery', s.state.answered]);
      expect(await page.isVisible('#recoveryPanel')).toBe(true); expect(await page.textContent('#persistBadge')).toBe('Kurtarma modundasın');
      const r = await page.evaluate(() => YDS.showQuestion()); expect(r.ok).toBe(false);
      expect((await readDB(page)).kvState).toEqual(s.state);
    });
  }

  test('B-DB-04: açık Release A sekmesi → bekleme; son cevapları hem state\'te hem tam kaynak yedeğinde', async ({ page, context }) => {
    await page.route('**/release-a.html', r => r.fulfill({ contentType: 'text/html', body: releaseAHtml() }));
    const s = synthetic(); await seed(page, s.state, { extra: s.extra });
    await page.goto('/release-a.html'); await ready(page);
    const b = await context.newPage(); b.on('dialog', d => d.accept());
    b.__dialogs = true; await b.goto('/index.html');
    await expect(b.locator('#sysBanner')).toContainText('diğer sekmeleri');
    // Yeni sekme beklerken eski sekmede 3 cevap daha
    await page.evaluate(async () => { const T = YDS.__test; for (let i = 0; i < 3; i++) { const q = T.currentQuestion(); await YDS.showQuestion(); await YDS.answer(q.ans); if (i < 2) await YDS.nextTask(); } });
    const last = await page.evaluate(() => JSON.parse(JSON.stringify(YDS.__test.getState())));
    expect(last.answered).toBe(123);
    await page.close(); await ready(b);
    const db = await readDB(b);
    expect(await b.evaluate(() => YDS.__test.mode())).toBe('normal');
    expect(db.state.answered).toBe(123); expect(db.reviews).toHaveLength(123);
    const exact = db.backups.find(x => x.exactSource);
    expect(exact.state.answered).toBe(123); expect(exact.state.reviewLog.map(e => e.id)).toEqual(last.reviewLog.map(e => e.id));
    // Eski sekme kapanırken önce IDB'ye, sonra LS'ye yazar; ikisi yalnız zaman damgasında ayrılabilir. Yedek, seçilen kaynağın kendisidir.
    expect({ ...exact.state, updatedAt: '' }).toEqual({ ...db.kvState, updatedAt: '' });
    for (const k of GOLDEN) expect(db.state[k], k).toEqual(exact.state[k]);
    expect(byId(db.reviews).map(e => e.id)).toEqual(byId(exact.state.reviewLog).map(e => e.id));
  });

  test('B-DB-05: hiçbir ön yedek yazılamazsa upgrade yapılmaz', async ({ page }) => {
    await boot(page, fixture().state, { init: onIndex(failWrites, { store: 'kv' }) + ';' + onIndex(() => { Storage.prototype.setItem = () => { throw new Error('quota'); }; }) });
    const db = await readDB(page);
    expect(db.version).toBe(1); expect(db.state).toEqual(fixture().state);
    expect(await page.evaluate(() => YDS.__test.mode())).toBe('recovery'); expect(await page.textContent('#sysBanner')).toContain('yedek alınamadı');
  });

  test('B-DB-06: LS aynası aynı kaydın daha yeni kopyasıysa seçilir; geride veya başka kayıtsa seçilmez', async ({ page }) => {
    const cases = [[{ updatedAt: '2027-01-01T00:00:00.000Z', answered: 63 }, 63], [{ updatedAt: '2027-01-01T00:00:00.000Z', answered: 60 }, 62], [{ updatedAt: '2027-01-01T00:00:00.000Z', answered: 70, createdAt: 'başka' }, 62]];
    await page.clock.install({ time: new Date(NOW) });
    for (const [patch, expected] of cases) {
      const fx = fixture().state; await seed(page, fx);
      await page.evaluate(s => localStorage.setItem('yds19-state-backup-v1', s), JSON.stringify({ ...fx, ...patch }));
      await openApp(page);
      const db = await readDB(page); expect(db.state.answered).toBe(expected);
      const exact = db.backups.find(b => b.exactSource); expect(exact.state.answered).toBe(expected); expect(exact.idbState).toEqual(fx);
    }
  });

  test('B-REV-08: aynı ID altında farklı içerik → çakışma raporu, özgün kayıtlar yedekte, kanıt değil', async ({ page }) => {
    const s = synthetic(), a = s.state.reviewLog[5]; s.state.reviewLog.push({ ...a, selected: (a.selected + 1) % 5, ok: !a.ok }); s.state.reviewLog.push({ ...s.state.reviewLog[6] });
    await boot(page, s.state);
    const db = await readDB(page);
    expect(db.reviews).toHaveLength(120);
    expect(db.state.integrity.reviewConflicts).toHaveLength(1); expect(db.state.integrity.reviewConflicts[0]).toMatchObject({ id: a.id, fields: ['selected', 'ok'] });
    expect(db.reviews.find(e => e.id === a.id)).toMatchObject({ selected: a.selected, ok: a.ok, qualityStatus: 'id_conflict' });
    expect(db.backups.find(b => b.exactSource).state.reviewLog).toHaveLength(122);
    expect(await page.evaluate(id => YDS.__test.isEvidence(YDS.__test.getReviews().find(e => e.id === id)), a.id)).toBe(false);
    expect(await page.textContent('#storageHealth')).toContain('Çakışan cevap kaydı');
  });
});

test.describe('Atomik cevap ve review event [P0]', () => {
  test('B-REV-03 / 06: güven aynı event\'i günceller; diğer alanlar değişmez', async ({ page }) => {
    await bootSynthetic(page); await solve(page, 1);
    const a = await readDB(page), id = a.state.current.reviewEventId;
    await page.evaluate(async () => { for (const n of [1, 3, 2, 1, 3, 3, 2, 1, 2, 3]) await YDS.setConfidence(n); });
    const b = await readDB(page), e0 = a.reviews.find(e => e.id === id), e1 = b.reviews.find(e => e.id === id);
    expect(b.reviews).toHaveLength(121); expect(e1).toEqual({ ...e0, confidence: 3 });
    const q = e0.qId, strip = ({ confSum, confCount, nextDue, ...h }) => h;
    expect(strip(b.state.qHistory[q])).toEqual(strip(a.state.qHistory[q])); expect(b.state.answered).toBe(a.state.answered);
    expect(b.state.reviewLog.find(e => e.id === id).confidence).toBe(3);
  });

  for (const f of [{ store: 'reviews' }, { store: 'state' }, { store: 'reviews', where: 'late' }, { store: 'state', where: 'late' }]) {
    test(`B-REV-04: cevap yazımı başarısız (${f.store}, ${f.where || 'sync'}) → yarım kayıt yok, tekrar denenebilir`, async ({ page }) => {
      await bootSynthetic(page);
      await page.click('nav button[data-tab="teacher"]');
      const m0 = await mem(page), d0 = await readDB(page);
      await page.evaluate(failWrites, f);
      await page.click('#choices button >> nth=1');
      await expect(page.locator('#persistBadge')).toHaveText('Kayıt başarısız, tekrar dene');
      const m1 = await mem(page), d1 = await readDB(page);
      expect(m1).toEqual(m0); expect(d1.state).toEqual(d0.state); expect(d1.reviews).toEqual(d0.reviews); expect(d1.ls).toEqual(d0.ls);
      expect(await page.isVisible('#nextBtn')).toBe(false); expect(await page.isEnabled('#choices button >> nth=1')).toBe(true);
      await page.evaluate(restoreWrites);
      await page.click('#choices button >> nth=1'); await expect(page.locator('#nextBtn')).toBeVisible();
      const d2 = await readDB(page);
      expect(d2.reviews).toHaveLength(121); expect(d2.state.answered).toBe(121); expect(await page.textContent('#persistBadge')).toBe('Kayıt güvenli');
    });
  }

  test('B-REV-05: çift tık ve eşzamanlı cevaplar tek event üretir', async ({ page }) => {
    await bootSynthetic(page); await page.click('nav button[data-tab="teacher"]');
    await page.evaluate(async () => { const b = document.querySelectorAll('#choices button'); b[0].click(); b[0].click(); b[1].click(); await Promise.all([YDS.answer(1), YDS.answer(2)]); });
    await expect(page.locator('#nextBtn')).toBeVisible();
    const db = await readDB(page); expect(db.reviews).toHaveLength(121); expect(db.state.answered).toBe(121);
    expect(db.reviews.some(e => e.id === 'r_' + db.state.current.attemptId)).toBe(true);
    // Sonraki göreve çift tık bir görev atlatmaz
    await page.evaluate(async () => { const id = YDS.ui.attemptId; await Promise.all([YDS.nextTask(id), YDS.nextTask(id)]); });
    expect((await readDB(page)).state.stateRevision).toBe(db.state.stateRevision + 1);
  });

  test('B-REV-09: kuyruktaki eski cevap, güven ve görev geçişi yeni göreve uygulanmaz', async ({ page }) => {
    await bootSynthetic(page); await solve(page, 1);
    const old = await page.evaluate(() => ({ a: YDS.ui.attemptId, r: YDS.ui.reviewEventId }));
    const r = await page.evaluate(async (old) => {
      const p1 = YDS.nextTask(); const p2 = YDS.setConfidence(1, old.r); const p3 = YDS.answer(0, old.a); await Promise.all([p1, p2, p3]);
      await YDS.showQuestion(); return { conf: (await p2).ok, ans: (await YDS.answer(0, old.a)).ok, next: (await YDS.nextTask(old.a)).ok };
    }, old);
    expect(r).toEqual({ conf: false, ans: false, next: false });
    const db = await readDB(page);
    expect(db.reviews).toHaveLength(121); expect(db.reviews.find(e => e.id === old.r).confidence).toBeNull();
    expect(db.state.current.phase).toBe('question'); expect(db.state.current.attemptId).not.toBe(old.a);
  });

  test('B-REV-10: iliştirilmiş kelimeler ölçüm sayılmaz; yalnız ölçülen hedef kanıttır', async ({ page }) => {
    await boot(page, fixture().state);
    const r = await page.evaluate(async () => {
      const T = YDS.__test, words = q => [...(q.old || []), ...(q.new || []).map(x => Array.isArray(x) ? x[0] : x)].map(w => w.toLowerCase());
      const run = async q => { T.getState().current = { qId: q.id, phase: 'lesson', order: null, selected: null, mode: null, confidence: null }; await YDS.showQuestion(); await YDS.answer(q.ans); const e = T.getReviews().at(-1); await YDS.nextTask(); return e; };
      const sel = T.selectableQuestions(), g = sel.find(q => q.type === 'Cloze – Bağlaç' && words(q).length > 1), v = sel.find(q => q.type === 'Cloze – Kelime' && words(q).length);
      const eg = await run(g), ev = await run(v);
      return { eg, ev, gw: words(g), target: v.opts[v.ans].toLowerCase(), evG: words(g).map(w => T.wordEvidence(w).successes), evV: T.wordEvidence(v.opts[v.ans]).successes };
    });
    expect(r.eg).toMatchObject({ assessmentKind: 'grammar', assessedLexicalTargets: [], incidentalLexicalExposure: r.gw }); expect(r.evG.every(n => n === 0)).toBe(true);
    expect(r.ev).toMatchObject({ assessmentKind: 'contextual_cloze', assessedLexicalTargets: [r.target] }); expect(r.evV).toBe(1);
  });

  test('B-REV-07: açık geçersiz soru puanlanmaz; geçmişi kalır; güvenli geçiş', async ({ page }) => {
    const s = fixture().state; s.current = { qId: 'dyn_jifega', phase: 'question', order: [0, 1, 2, 3, 4], selected: null, mode: 'Tekrar', confidence: null };
    s.reviewLog = [{ id: 'r_old', ts: '2027-01-01T00:00:00.000Z', day: '2026-12-22', qId: 'dyn_jifega', stemKey: 'x', conceptKey: 'y', ok: true, selected: 3, conf: 3, words: [] }];
    await boot(page, s); await page.click('nav button[data-tab="teacher"]');
    await expect(page.locator('#blockedText')).toHaveText('Bu soru içerik güvenliği nedeniyle değerlendirme dışı bırakıldı. İlerlemen korunuyor.'); expect(await page.isVisible('#questionPane')).toBe(false);
    expect((await page.evaluate(() => YDS.answer(3))).ok).toBe(false);
    let db = await readDB(page); expect(db.state.answered).toBe(62); expect(db.reviews).toHaveLength(1); expect(db.reviews[0].qualityStatus).toBe('invalid_question');
    expect(await page.evaluate(() => [YDS.__test.isEvidence(YDS.__test.getReviews()[0]), YDS.__test.performanceSplit().verified.answered, YDS.__test.selectableQuestions().some(q => q.id === 'dyn_jifega')])).toEqual([false, 0, false]);
    await page.click('#blockedSkip'); await expect(page.locator('#lessonPane')).toBeVisible();
    db = await readDB(page); expect(db.state.skippedTasks[0].snapshot).toEqual(s.generatedQuestions.find(q => q.id === 'dyn_jifega'));
    expect(db.state.generatedQuestions).toEqual(s.generatedQuestions); expect(db.state.qHistory.dyn_jifega).toEqual(s.qHistory.dyn_jifega); expect(db.reviews).toHaveLength(1);
  });

  test('geçersiz soru listesi denetim dosyasındaki FAIL satırlarıyla aynı', async ({ page }) => {
    await boot(page, null);
    const rows = fs.readFileSync(path.join(__dirname, '..', 'docs', 'DYNAMIC_VARIANT_AUDIT.md'), 'utf8').split('\n').filter(l => /^\|\s*\d+\s*\|\s*\d+\s*\|.*\| FAIL \|/.test(l)).map(l => l.split('|').slice(1, 3).map(x => x.trim()).join('/'));
    expect((await page.evaluate(() => YDS.__test.AUDIT_FAILED_STEMS)).slice().sort()).toEqual(rows.sort());
  });
});

test.describe('İçerik paketleri [P0]', () => {
  test('B-CON-01: kurulum reload sonrası kalıcı; ilerleme değişmez', async ({ page }) => {
    await bootSynthetic(page);
    const s0 = (await mem(page)).state, r = await install(page, PACK());
    expect(r.ok, JSON.stringify(r)).toBe(true);
    const want = { n: 1356, v: 859, l: 37, version: '2026.12.30.1', state: '2026.12.30.1', packs: 1 };
    expect(await contentInfo(page)).toEqual(want); await reload(page); expect(await contentInfo(page)).toEqual(want);
    const s1 = (await mem(page)).state; expect({ ...core(s1), contentVersion: '' }).toEqual({ ...core(s0), contentVersion: '' });
    expect((await readDB(page)).backups.some(b => b.kind === 'precontent')).toBe(true);
    expect((await install(page, PACK())).ok).toBe(false); // aynı sürüm
    expect((await install(page, PACK({ questions: [Q('tp9', 'Changed payload ______ here.')] }))).ok).toBe(false); // aynı kimlik, farklı içerik
  });

  test('B-CON-02: hatalı paketler tümüyle reddedilir', async ({ page }) => {
    await boot(page, null);
    const b1 = await page.evaluate(() => YDS.__test.getContent().questions.find(q => q.id === 'b001')), good = Q('ok1', 'Perfectly fine ______ stem.');
    const d0 = await readDB(page);
    const bad = { kind: PACK({ kind: 'X' }), packId: PACK({ packId: '../x' }), sürüm: PACK({ version: 'abc' }), 'metin sırası': PACK({ version: '2026.9.30.99' }), dizi: PACK({ vocab: undefined }),
      'yeni uygulama': PACK({ requires: { minAppVersion: '2027.1.1.C' } }), 'dört seçenek': PACK({ questions: [good, Q('x', 'Four ______ opts', { opts: ['a', 'b', 'c', 'd'] })] }),
      'ans aralık dışı': PACK({ questions: [good, Q('x', 'Bad ______ ans', { ans: 7 })] }), 'yinelenen seçenek': PACK({ questions: [Q('x', 'Dup ______ opt', { opts: ['a', 'a', 'c', 'd', 'e'] })] }),
      'ID iki kez': PACK({ questions: [good, Q('ok1', 'Another ______ stem')] }), 'aynı ID farklı içerik': PACK({ questions: [good, Q('b001', 'New ______ text')] }),
      'aynı kök farklı cevap': PACK({ questions: [good, { ...b1, id: 'new1', ans: (b1.ans + 1) % 5 }] }), 'null soru': PACK({ questions: [null] }), 'boş kelime': PACK({ vocab: [{ word: ' ', meaning: 'x' }] }) };
    for (const [n, p] of Object.entries(bad)) { const r = await install(page, p); expect(r.ok, n).toBe(false); expect(r.errors.length, n).toBeGreaterThan(0); }
    expect(await contentInfo(page)).toEqual(BASE_INFO);
    const d1 = await readDB(page); expect(d1.state).toEqual(d0.state); expect(d1.content).toEqual(d0.content);
  });

  test('B-CON-02b: birebir tekrarlar atlanır ve raporlanır', async ({ page }) => {
    await boot(page, null);
    const b1 = await page.evaluate(() => YDS.__test.getContent().questions.find(q => q.id === 'b001'));
    const r = await install(page, PACK({ questions: [b1, { ...b1, id: 'copy1', q: b1.q.toUpperCase() }, Q('n1', 'Brand new ______ here.')], vocab: [{ word: '  FACILITATE ', meaning: 'x' }] }));
    expect(r.ok).toBe(true); expect(r.counts).toEqual({ questions: 1, vocab: 0, lessons: 1 }); expect(r.skipped).toHaveLength(3);
  });

  test('B-CON-03: içerik yazımı veya state yazımı başarısız → eski içerik ve sürüm', async ({ page }) => {
    await boot(page, fixture().state);
    for (const f of [{ store: 'content' }, { store: 'content', where: 'late' }, { store: 'state' }, { store: 'state', where: 'late' }]) {
      const d0 = await readDB(page);
      await page.evaluate(failWrites, f); const r = await install(page, PACK()); await page.evaluate(restoreWrites);
      expect(r.ok).toBe(false); expect(await contentInfo(page)).toEqual(BASE_INFO);
      const d1 = await readDB(page); expect(d1.state).toEqual(d0.state); expect(d1.content.find(c => c.id === 'active')).toEqual(d0.content.find(c => c.id === 'active'));
      await reload(page); expect(await contentInfo(page)).toEqual(BASE_INFO); expect((await readDB(page)).content.filter(c => c.id !== 'active')).toEqual([]);
    }
    expect((await install(page, PACK())).ok).toBe(true);
  });

  test('B-CON-04 / feed: eski ve boş feed düşürmez; ağ ve JSON hatası etkisiz; yeni paket kurulur', async ({ page }) => {
    let reply = null; await page.route('**/content-feed.json*', r => reply ? r.fulfill(reply) : r.continue());
    await boot(page, fixture().state);
    const sync = () => page.evaluate(() => YDS.syncFeed(true)), d0 = await readDB(page);
    expect((await sync()).status).toBe('noop'); // depodaki .1 feed'i
    reply = { body: JSON.stringify(PACK({ version: '2026.11.22.1' })) }; expect((await sync()).status).toBe('noop');
    reply = { body: JSON.stringify(PACK({ version: '2026.11.22.2' })) }; expect((await sync()).status).toBe('noop');
    reply = { status: 503 }; expect((await sync()).status).toBe('failed'); reply = { body: '{bozuk' }; expect((await sync()).status).toBe('failed');
    reply = { body: JSON.stringify({ version: '2027.1.1', questions: [Q('z', 'No ______ kind')], vocab: [], lessons: [] }) }; expect((await sync()).status).toBe('rejected');
    expect(await contentInfo(page)).toEqual(BASE_INFO); expect((await readDB(page)).state).toEqual(d0.state);
    reply = { body: JSON.stringify(PACK()) }; await reload(page); // açılışta otomatik
    await expect.poll(async () => (await contentInfo(page)).packs).toBe(1);
    expect((await page.evaluate(() => YDS.rollbackContentPack())).ok).toBe(true); expect(await contentInfo(page)).toEqual(BASE_INFO);
    expect((await sync()).status).toBe('blocked');
  });

  test('B-CON-05: paket geri alınsa da açık soru ve geçmiş çözülür', async ({ page }) => {
    await boot(page, fixture().state); await install(page, PACK());
    await page.evaluate(async () => { YDS.__test.getState().current = { qId: 'tp1', phase: 'lesson', order: null, selected: null, mode: 'Yeni', confidence: null }; await YDS.showQuestion(); await YDS.rollbackContentPack(); });
    await reload(page); await page.click('nav button[data-tab="teacher"]');
    expect(await page.textContent('#questionText')).toContain('stem number one');
    expect(await page.evaluate(() => YDS.__test.selectableQuestions().some(q => q.id === 'tp1'))).toBe(false);
    expect((await page.evaluate(() => YDS.answer(0))).ok).toBe(true);
    expect((await readDB(page)).reviews.at(-1)).toMatchObject({ qId: 'tp1', ok: true });
  });

  test('B-CON-06: yeni deploy\'daki base ile paket çelişirse iki taraf da karantinada, geçmiş çözülür', async ({ page }) => {
    await boot(page, fixture().state); await install(page, PACK());
    await page.evaluate(async () => { YDS.__test.getState().current = { qId: 'tp1', phase: 'lesson', order: null, selected: null, mode: 'Yeni', confidence: null }; await YDS.showQuestion(); await YDS.answer(0); await YDS.nextTask(); });
    const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8'), stem = '______ the treatment may cause adverse effects in some patients, it can substantially improve long-term outcomes.';
    expect(html).toContain(stem);
    await page.route('**/index.html', r => r.fulfill({ contentType: 'text/html', body: html.replace(stem, PACK().questions[0].q) })); await reload(page);
    const r = await page.evaluate(() => { const T = YDS.__test, sel = new Set(T.selectableQuestions().map(q => q.id)), e = T.getReviews().at(-1);
      return { c: T.getContentConflicts().map(c => c.ids), sel: ['tp1', 'b001', 'tp2'].map(i => sel.has(i)), found: ['tp1', 'b001'].map(i => !!T.findQuestion(i)), rev: e.qId, h: document.getElementById('storageHealth').textContent }; });
    expect(r.c).toEqual([['tp1', 'b001']]); expect(r.sel).toEqual([false, false, true]); expect(r.found).toEqual([true, true]); expect(r.rev).toBe('tp1'); expect(r.h).toContain('Karantinadaki içerik');
  });

  test('sürüm karşılaştırması sayısaldır; tanınmayan biçim reddedilir', async ({ page }) => {
    await boot(page, null);
    expect(await page.evaluate(() => { const c = YDS.__test.compareVersions; return [c('2026.12.9', '2026.12.10'), c('2026.11.22.10', '2026.11.22.9'), c('2026.12.24.B', '2026.12.24.A'), c('2026.12.24', '2026.12.24.0'), c('1.2', '2026.1.1'), c('2026.1.1-beta', '2026.1.1')]; })).toEqual([-1, 1, 1, 0, null, null]);
  });
});

test.describe('Kurtarma modu [P0]', () => {
  const breakOpen = onIndex(() => { IDBFactory.prototype.open = () => { throw new DOMException('kapalı', 'UnknownError'); }; });
  const hangOpen = onIndex(() => { IDBFactory.prototype.open = () => new EventTarget(); });

  for (const [n, init] of [['hata', breakOpen], ['yanıt yok', hangOpen]]) test(`B-REC-01: IDB açılamıyor (${n}) + geçerli ayna → salt okunur, kaynak ve eksiklik görünür, export çalışır`, async ({ page }) => {
    const s = synthetic(); s.state.reviewCount = 120; s.state.storageSchema = 2; s.state.reviewLog = s.state.reviewLog.slice(-100);
    await page.clock.install({ time: new Date(NOW) }); await page.addInitScript(init); await seed(page, s.state); page.on('dialog', d => d.accept());
    await page.goto('/index.html'); if (n === 'yanıt yok') { await page.waitForFunction(() => window.YDS); await page.clock.fastForward(11000); } await ready(page);
    expect(await page.evaluate(() => { const T = YDS.__test, r = T.recovery(); return [T.mode(), T.getState().answered, r.source, r.complete, r.recoveryStatus, r.expected, r.have]; })).toEqual(['recovery', 120, 'ls-mirror', false, 'partial', 120, 100]);
    expect(await page.textContent('#recoveryDetail')).toContain('EKSİK (120 kaydın 100 tanesi)');
    const [dl] = await Promise.all([page.waitForEvent('download'), page.click('#recoveryExport')]), f = JSON.parse(fs.readFileSync(await dl.path(), 'utf8'));
    expect(f).toMatchObject({ kind: 'YDS19_PROGRESS_V2', complete: false, recoveryStatus: 'partial', reviewCount: 100 });
    expect((await page.evaluate(() => YDS.nextTask())).ok).toBe(false); expect(await page.evaluate(() => JSON.parse(localStorage.getItem('yds19-state-backup-v1')))).toEqual(s.state);
  });

  for (const [n, ls] of [['ayna yok', null], ['ayna bozuk', '{bozuk']]) test(`B-REC-02: IDB açılamıyor + ${n} → yeni ilerleme başlatılmaz`, async ({ page }) => {
    await page.clock.install({ time: new Date(NOW) }); await page.addInitScript(breakOpen); await seed(page, null);
    if (ls) await page.evaluate(v => localStorage.setItem('yds19-state-backup-v1', v), ls);
    await openApp(page);
    expect(await page.evaluate(() => [YDS.__test.mode(), YDS.__test.getState(), localStorage.getItem('yds19-state-backup-v1')])).toEqual(['recovery', null, ls]);
    expect(await page.textContent('#recoveryText')).toContain('BAŞLATILMADI'); expect(await page.isVisible('#dashboard')).toBe(false);
  });

  test('B-REC-03: v2 state bozuk, reviews sağlam, ayna tutarlı → onayla kurtarılır; donmuş kv seçilmez', async ({ page }) => {
    await bootSynthetic(page); await solve(page, 3); const d0 = await readDB(page);
    await tamper(page, (tx) => tx.objectStore('state').put({ schema: 1, bozuk: true }, 'current'));
    await openApp(page);
    expect(await page.evaluate(() => { const r = YDS.__test.recovery(); return [YDS.__test.mode(), r.source, r.complete]; })).toEqual(['recovery', 'ls-mirror', true]);
    expect((await readDB(page)).state).toEqual({ schema: 1, bozuk: true }); // onaysız yazılmaz
    await page.click('#recoveryAdopt'); await expect(page.locator('#recoveryPanel')).toBeHidden();
    const d1 = await readDB(page); expect(core(d1.state)).toEqual(core(d0.state)); expect(d1.reviews).toEqual(d0.reviews); expect(d1.state.stateRevision).toBeGreaterThan(d0.state.stateRevision);
    expect(d1.backups.find(b => b.kind === 'prerestore' && b.source === 'v2').state).toEqual({ schema: 1, bozuk: true });
    await solve(page, 1); expect((await readDB(page)).state.answered).toBe(124);
  });

  test('B-REC-04: cevap geçmişinin bir kısmı eksikse kayıt "kısmi" olarak işaretlenir', async ({ page }) => {
    await bootSynthetic(page); const ids = (await readDB(page)).reviews.slice(0, 5).map(e => e.id);
    await tamper(page, (tx, ids) => { ids.forEach(i => tx.objectStore('reviews').delete(i)); tx.objectStore('state').delete('current'); }, ids);
    await openApp(page); expect(await page.evaluate(() => { const r = YDS.__test.recovery(); return [r.complete, r.recoveryStatus, r.expected, r.have]; })).toEqual([false, 'partial', 120, 115]);
    await page.click('#recoveryAdopt'); await expect(page.locator('#recoveryPanel')).toBeHidden();
    const db = await readDB(page); expect(db.state.integrity).toMatchObject({ complete: false, recoveryStatus: 'partial', expectedReviews: 120, actualReviews: 115 }); expect(db.reviews).toHaveLength(115);
    expect(await page.textContent('#storageHealth')).toContain('eksik olabilir'); expect((await page.evaluate(() => YDS.__test.buildExport())).complete).toBe(false);
    // state sağlam ama event eksik: sessizce yeniden üretilmez
    const one = db.reviews[0].id; await tamper(page, (tx, i) => { tx.objectStore('reviews').delete(i); }, one); await openApp(page);
    expect((await readDB(page)).reviews).toHaveLength(114); expect((await mem(page)).state.integrity.actualReviews).toBe(114);
  });

  test('B-REC-05: iz var ama geçerli kayıt yok → yedekten dönülebilir', async ({ page }) => {
    await bootSynthetic(page); const d0 = await readDB(page);
    await tamper(page, (tx) => { tx.objectStore('state').clear(); tx.objectStore('kv').delete('state'); localStorage.clear(); });
    await openApp(page); expect(await page.evaluate(() => [YDS.__test.mode(), YDS.__test.getState()])).toEqual(['recovery', null]);
    expect((await page.evaluate(id => YDS.restoreBackup(id), d0.backups.find(b => b.exactSource).id)).ok).toBe(true);
    const d1 = await readDB(page); expect(d1.state.answered).toBe(120); expect(byId(d1.reviews).map(e => e.id)).toEqual(byId(d0.reviews).map(e => e.id));
  });
});

test.describe('Yedek, taşıma ve checkpoint geri yükleme [P0]', () => {
  test('B-BACK-01: tam yedek temiz profilde birebir; paket sorusunda kaldığı yerden devam', async ({ page, browser }) => {
    await bootSynthetic(page); await install(page, PACK()); await solve(page, 4, 2);
    await page.evaluate(async () => { await YDS.nextTask(); YDS.__test.getState().current = { qId: 'tp2', phase: 'lesson', order: null, selected: null, mode: 'Yeni', confidence: null }; await YDS.showQuestion(); });
    const src = await readDB(page);
    const [dl] = await Promise.all([page.waitForEvent('download'), page.click('header button.ghost:not([hidden])')]), file = JSON.parse(fs.readFileSync(await dl.path(), 'utf8'));
    expect(file).toMatchObject({ kind: 'YDS19_PROGRESS_V2', level: 'full', complete: true, reviewCount: 124 }); expect(file.packs).toHaveLength(1); expect(file.currentQuestion.id).toBe('tp2');
    const p2 = await newClient(browser); await boot(p2, null);
    const r = await p2.evaluate(f => YDS.__test.applyImportedProgress(f, { confirmFn: () => true }), file);
    expect(r).toMatchObject({ ok: true, warnings: [], unresolved: { questions: [] } });
    await reload(p2); const dst = await readDB(p2);
    const noSnap = s => { const c = core(s); return { ...c, current: { ...c.current, snapshot: null } }; };
    expect(noSnap(dst.state)).toEqual(noSnap(src.state)); expect(dst.reviews).toEqual(src.reviews); expect(await contentInfo(p2)).toEqual(await contentInfo(page));
    await p2.click('nav button[data-tab="teacher"]'); expect(await p2.textContent('#questionText')).toContain('stem number two');
    expect((await p2.evaluate(() => YDS.answer(0))).ok).toBe(true); expect((await readDB(p2)).reviews).toHaveLength(125);
    await p2.context().close();
  });

  test('B-BACK-01b: yalnız-ilerleme yedeği eksik paketi açıkça raporlar, açık soruyu korur', async ({ page, browser }) => {
    await boot(page, fixture().state); await install(page, PACK());
    await page.evaluate(async () => { const T = YDS.__test, set = id => { T.getState().current = { qId: id, phase: 'lesson', order: null, selected: null, mode: 'Yeni', confidence: null }; };
      set('tp1'); await YDS.showQuestion(); await YDS.answer(0); await YDS.nextTask(); set('tp2'); await YDS.showQuestion(); });
    const file = await page.evaluate(() => YDS.__test.buildExport('progress')); expect(file.packs).toBeUndefined();
    const p2 = await newClient(browser); await boot(p2, null);
    const r = await p2.evaluate(f => YDS.__test.applyImportedProgress(f, { confirmFn: () => true }), file);
    expect(r.ok).toBe(true); expect(r.warnings.join(' ')).toContain('eksik içerik paketi: test-pack'); expect(r.unresolved.questions).toEqual(expect.arrayContaining(['tp1']));
    await reload(p2); await p2.click('nav button[data-tab="teacher"]'); expect(await p2.textContent('#questionText')).toContain('stem number two');
    await p2.context().close();
  });

  test('B-BACK-02: V1 Release A yedeği içe aktarılır', async ({ page }) => {
    await boot(page, null);
    const { state } = synthetic(), r = await page.evaluate(f => YDS.__test.applyImportedProgress(f, { confirmFn: () => true }), { kind: 'YDS19_PROGRESS_V1', state });
    expect(r.ok).toBe(true); const db = await readDB(page);
    for (const k of GOLDEN) expect(db.state[k], k).toEqual(state[k]); expect(db.reviews).toHaveLength(120); expect(db.state.reviewCount).toBe(120);
  });

  test('B-BACK-02b: değiştirilmiş, tutarsız veya çift kimlikli V2 dosyası reddedilir', async ({ page }) => {
    await bootSynthetic(page); const d0 = await readDB(page), good = await page.evaluate(() => YDS.__test.buildExport());
    const resum = async f => { const { checksum, ...r } = f; return { ...r, checksum: await page.evaluate(x => YDS.__test.checksumOf(x), r) }; };
    const bad = [{ ...good, state: { ...good.state, correct: 1 } }, await resum({ ...good, reviewCount: 5 }), await resum({ ...good, reviews: good.reviews.slice(1), reviewCount: 119 }),
      await resum({ ...good, reviews: [...good.reviews.slice(0, 119), good.reviews[0]] }), { ...good, checksum: undefined }];
    for (const f of bad) expect((await page.evaluate(f => YDS.__test.applyImportedProgress(f, { confirmFn: () => true }), f)).ok).toBe(false);
    const d1 = await readDB(page); expect(d1.state).toEqual(d0.state); expect(d1.reviews).toEqual(d0.reviews);
  });

  for (const f of [{ store: 'state' }, { store: 'reviews' }, { store: 'state', where: 'late' }]) test(`B-BACK-03: geri yükleme yazımı başarısız (${f.store}, ${f.where || 'sync'}) → state ve reviews aynı`, async ({ page }) => {
    await bootSynthetic(page); const b = await page.evaluate(() => YDS.__test.writeBackup('manual')); await solve(page, 2);
    const d0 = await readDB(page), m0 = await mem(page); await page.evaluate(failWrites, f);
    expect((await page.evaluate(id => YDS.restoreBackup(id), b.id)).ok).toBe(false);
    const d1 = await readDB(page); expect(d1.state).toEqual(d0.state); expect(d1.reviews).toEqual(d0.reviews); expect(await mem(page)).toEqual(m0);
  });

  test('B-BACK-04: tam checkpoint geri yükleme; sonraki event\'ler sabit yedekte erişilebilir', async ({ page }) => {
    await bootSynthetic(page); const b = await page.evaluate(() => YDS.__test.writeBackup('manual')), at = await readDB(page);
    await solve(page, 3, 2); const later = await readDB(page); let msg = ''; page.on('dialog', d => { msg = d.message(); });
    const r = await page.evaluate(id => YDS.restoreBackup(id), b.id); expect(r.ok).toBe(true);
    expect(msg).toContain('Bu yedek 120 cevap kaydı içeriyor; mevcut kayıt 123 içeriyor.'); expect(msg).toContain('Sonraki 3 cevap kaydı silinmez');
    const back = await readDB(page); expect(core(back.state)).toEqual(core(at.state)); expect(back.reviews).toEqual(at.reviews);
    expect(back.state.stateRevision).toBeGreaterThan(later.state.stateRevision); expect(back.state.reviewCount).toBe(back.reviews.length);
    const pre = back.backups.find(x => x.id === r.prerestoreId); expect(pre.pinned).toBe(true); expect(byId(pre.reviews)).toEqual(byId(later.reviews)); expect(pre.state).toEqual(later.state);
    expect((await page.evaluate(id => YDS.restoreBackup(id), r.prerestoreId)).ok).toBe(true); const again = await readDB(page); expect(core(again.state)).toEqual(core(later.state)); expect(again.reviews).toEqual(later.reviews);
  });

  test('B-BACK-05: sabitlenmiş yedekler silinmez, diğerleri tür başına 5', async ({ page }) => {
    await boot(page, fixture().state);
    await page.evaluate(async () => { for (let i = 0; i < 8; i++) { await YDS.__test.writeBackup('manual'); await YDS.__test.writeBackup('prerestore', { pinned: true }); } });
    const n = k => async () => (await readDB(page)).backups.filter(b => b.kind === k).length; expect(await n('manual')()).toBe(5); expect(await n('prerestore')()).toBe(8);
  });
});

test.describe('Çoklu sekme [P0]', () => {
  const noChannel = () => { delete window.BroadcastChannel; };
  async function twoTabs(page, context, channel) {
    if (!channel) await context.addInitScript(noChannel);
    const s = synthetic(); await seed(page, s.state); await openApp(page);
    const b = await context.newPage(); await openApp(b); return b;
  }
  test('B-TAB-01: kanal yokken bile eski sekme yeni kaydın üzerine yazamaz; cevabı farklı soruya uygulanmaz', async ({ page, context }) => {
    const b = await twoTabs(page, context, false);
    await page.click('nav button[data-tab="teacher"]'); await solve(b, 3); const d0 = await readDB(b);
    await page.click('#choices button >> nth=0'); await expect(page.locator('#sysBanner')).toContainText('Başka sekmede ilerleme var');
    const d1 = await readDB(b); expect(d1.state).toEqual(d0.state); expect(d1.reviews).toEqual(d0.reviews); expect(d1.ls).toEqual(d0.ls);
    expect((await mem(page)).state.answered).toBe(123); // güncel kayıt yüklendi
    expect(await page.textContent('#questionText')).toBe(await b.textContent('#questionText'));
  });
  test('B-TAB-02: eski sekmeyi gizlemek veya kapatmak ilerlemeyi geri almaz (Release A hatası)', async ({ page, context }) => {
    const b = await twoTabs(page, context, false); await solve(b, 3); const d0 = await readDB(b);
    await page.evaluate(() => { Object.defineProperty(document, 'visibilityState', { value: 'hidden', configurable: true }); document.dispatchEvent(new Event('visibilitychange')); window.dispatchEvent(new Event('pagehide')); });
    await page.close({ runBeforeUnload: true }); await b.waitForTimeout(500);
    const d1 = await readDB(b); expect(d1.state).toEqual(d0.state); expect(d1.reviews).toHaveLength(123); expect(d1.ls.answered).toBe(123);
  });
  test('B-TAB-03: import, geri yükleme ve sıfırlamadan sonra eski sekme hiçbir şey yazamaz', async ({ page, context }) => {
    const b = await twoTabs(page, context, false), bid = await b.evaluate(() => YDS.__test.writeBackup('manual').then(x => x.id));
    for (const act of ['import', 'restore', 'reset']) {
      await page.evaluate(() => YDS.__test.checkForeign());
      if (act === 'import') await b.evaluate(f => YDS.__test.applyImportedProgress(f, { confirmFn: () => true }), fixture());
      if (act === 'restore') await b.evaluate(i => YDS.restoreBackup(i), bid);
      if (act === 'reset') { await Promise.all([b.waitForNavigation(), b.evaluate(() => YDS.resetAll())]); await ready(b); }
      const d0 = await readDB(b);
      const op = { import: () => YDS.setDayMode('long'), restore: () => YDS.answer(0), reset: () => YDS.nextTask() }[act]; await page.evaluate(op);
      const d1 = await readDB(b); expect(d1.reviews, act).toEqual(d0.reviews); expect(d1.state.checkpointEpoch, act).toBe(d0.state.checkpointEpoch);
      // Sıfırlanmış kayıtta açık görev yoktur; güncel kaydı yükleyen sekme ilk görevi seçebilir, başka hiçbir şey değişmez.
      const cmp = s => act === 'reset' ? { ...core(s), current: null } : s; expect(cmp(d1.state), act).toEqual(cmp(d0.state));
    }
  });
  test('B-TAB-04: ayar değişikliği güncel kaydın üzerine uygulanır, ilerleme kaybolmaz', async ({ page, context }) => {
    const b = await twoTabs(page, context, false); await solve(b, 2); await page.evaluate(() => YDS.setDayMode('long'));
    const db = await readDB(b); expect([db.state.answered, db.state.dayMode, db.reviews.length]).toEqual([122, 'long', 122]);
  });
  test('B-TAB-05: BroadcastChannel varken diğer sekme kendiliğinden güncellenir', async ({ page, context }) => {
    const b = await twoTabs(page, context, true); await solve(b, 2);
    await expect.poll(() => page.evaluate(() => YDS.__test.getState().answered)).toBe(122); expect(await page.textContent('#persistBadge')).toBe('Başka sekmede ilerleme var');
  });
});

test.describe('Rollback güvenliği [P0]', () => {
  test('B-RB-01: Release A kodu v2 veritabanını açamaz ve değiştirmez', async ({ page }) => {
    await bootSynthetic(page); await solve(page, 2); const d0 = await readDB(page);
    await page.route('**/index.html', r => r.fulfill({ contentType: 'text/html', body: releaseAHtml() })); await reload(page);
    expect(await page.textContent('#sysBanner')).toContain('başlatılamadı'); expect(await readDB(page)).toEqual(d0);
  });
  test('B-RB-02: rollback sayfası salt okunur; revision ve event\'ler aynı; yedeği temiz profile taşınır', async ({ page, browser }) => {
    await bootSynthetic(page); await install(page, PACK()); await solve(page, 2); const d0 = await readDB(page), ls0 = await page.evaluate(() => JSON.stringify(localStorage));
    const html = fs.readFileSync(path.join(__dirname, '..', 'recovery.html'), 'utf8');
    expect(html).not.toMatch(/readwrite|setItem|\.put\(|\.add\(|deleteDatabase|removeItem|\.clear\(/);
    await page.route('**/index.html', r => r.fulfill({ contentType: 'text/html', body: html })); await page.goto('/index.html');
    const info = await page.evaluate(async () => { const r = await window.YDS_RECOVERY; return { answered: r.answered, reviews: r.reviews, complete: r.complete, file: await r.build() }; });
    expect(info).toMatchObject({ answered: 122, reviews: 122, complete: true });
    const [dl] = await Promise.all([page.waitForEvent('download'), page.click('#raw')]); expect(JSON.parse(fs.readFileSync(await dl.path(), 'utf8')).database.stores.backups.keys.length).toBe(d0.backups.length);
    expect(await readDB(page)).toEqual(d0); expect(await page.evaluate(() => JSON.stringify(localStorage))).toBe(ls0);
    const p2 = await newClient(browser); await boot(p2, null);
    expect(await p2.evaluate(f => YDS.__test.applyImportedProgress(f, { confirmFn: () => true }), info.file)).toMatchObject({ ok: true, warnings: [] });
    const d2 = await readDB(p2); expect(byId(d2.reviews)).toEqual(byId(d0.reviews)); expect(core(d2.state)).toEqual(core(d0.state)); await p2.context().close();
    // Yeni sürüm yayınlanınca aynı veritabanıyla devam
    await page.unroute('**/index.html'); await openApp(page); await solve(page, 1); expect((await readDB(page)).reviews).toHaveLength(123);
  });
  test('B-RB-03: rollback sayfası veritabanı yokken oluşturmaz, v1 kaydını da okur', async ({ page }) => {
    await seed(page, null); await page.goto('/recovery.html'); expect(await page.evaluate(async () => { const r = await window.YDS_RECOVERY; return [r.answered, (await indexedDB.databases()).length]; })).toEqual([null, 0]);
    await seed(page, fixture().state); await page.goto('/recovery.html'); expect(await page.evaluate(async () => { const r = await window.YDS_RECOVERY; return [r.answered, (await r.build()).kind]; })).toEqual([62, 'YDS19_PROGRESS_V1']);
    expect((await readDB(page)).version).toBe(1);
  });
});

test.describe('P1', () => {
  test('index sorguları tam taramayla aynı', async ({ page }) => {
    await bootSynthetic(page); const { reviews } = await readDB(page);
    for (const f of ['day', 'qId', 'stemKey', 'conceptKey']) {
      const v = reviews[60][f], got = await page.evaluate(async ({ f, v }) => { const d = await new Promise(r => { const q = indexedDB.open('yds19-adaptive-db'); q.onsuccess = () => r(q.result); });
        const x = await new Promise(r => { d.transaction('reviews').objectStore('reviews').index('by_' + f).getAll(v).onsuccess = e => r(e.target.result.map(e => e.id)); }); d.close(); return x; }, { f, v });
      expect(got.sort()).toEqual(reviews.filter(e => e[f] === v).map(e => e.id).sort());
    }
  });
  test('cevaplanmış görev reload sonrası aynı; güven düğmeleri sonraki soruda da var', async ({ page }) => {
    await bootSynthetic(page); await solve(page, 1); await page.click('nav button[data-tab="teacher"]'); await page.click('#confidenceBox button >> nth=2'); await expect(page.locator('#confidenceStatus')).toContainText('3/3');
    const q = await page.textContent('#questionText'); await reload(page); await page.click('nav button[data-tab="teacher"]'); expect(await page.textContent('#questionText')).toBe(q); await expect(page.locator('#confidenceStatus')).toContainText('3/3');
    await page.click('#nextBtn'); await page.click('#lessonPane .primary'); await page.click('#choices button >> nth=0'); await expect(page.locator('#confidenceBox button')).toHaveCount(3); await expect(page.locator('#confidenceStatus')).toBeEmpty();
  });
  test('kayıt sağlığı ve performans: tarihsel skor yeni dönem gibi gösterilmez; kalıcı izin reddi', async ({ page }) => {
    await boot(page, fixture().state, { init: () => { StorageManager.prototype.persist = async () => false; StorageManager.prototype.persisted = async () => false; } });
    expect(await page.textContent('#overallScore')).toBe('—'); expect(await page.textContent('#overallDetail')).toContain('Tarihsel kayıt: 54/62'); expect(await page.textContent('#overallDetail')).not.toContain('Yeni dönem');
    await expect(page.locator('#healthNotes')).toContainText('Yedek güncel değil'); expect(await page.textContent('#storageHealth')).toContain('Verilmedi');
    await solve(page, 1); await page.evaluate(() => YDS.setDayMode('standard')); expect(await page.textContent('#overallDetail')).toContain('Doğrulanmış: 1/1'); expect(await page.textContent('#overallDetail')).toContain('Tarihsel kayıt: 54/62');
    await page.evaluate(() => YDS.exportProgress()); await expect(page.locator('#healthNotes')).not.toContainText('Yedek güncel değil');
  });
  test('kalıcı depolama izni yanıtlanmasa da uygulama açılır (Firefox izin penceresi)', async ({ page }) => {
    await boot(page, fixture().state, { init: () => { StorageManager.prototype.persisted = async () => false; StorageManager.prototype.persist = () => new Promise(() => {}); } });
    expect(await page.textContent('#persistBadge')).toBe('Kayıt güvenli'); await solve(page, 1); expect((await readDB(page)).state.answered).toBe(63);
  });
  test('başka sekme veritabanını yükseltirse uygulama yazmayı bırakır', async ({ page, context }) => {
    await boot(page, fixture().state); const b = await context.newPage(); await b.route('**/__seed', r => r.fulfill({ contentType: 'text/html', body: 'x' })); await b.goto('/__seed');
    await b.evaluate(() => new Promise((r, j) => { const q = indexedDB.open('yds19-adaptive-db', 3); q.onsuccess = () => { q.result.close(); r(); }; q.onerror = j; }));
    expect(await page.evaluate(async () => [YDS.__test.mode(), (await YDS.showQuestion()).ok])).toEqual(['closed', false]);
    await reload(page); expect(await page.evaluate(() => YDS.__test.recovery().reason)).toBe('newer-version'); expect((await readDB(page)).state.answered).toBe(62);
  });
});

test.describe('Bulunamayan açık soru [P0]', () => {
  const MISSING = 'Bu sorunun içeriğine şu anda ulaşılamıyor. İlerlemen korunuyor.', QUARANTINED = 'Bu soru içerik güvenliği nedeniyle değerlendirme dışı bırakıldı. İlerlemen korunuyor.';
  const task = (o = {}) => ({ qId: 'tp1', phase: 'question', order: [2, 0, 1, 3, 4], selected: null, mode: 'Yeni', confidence: null, attemptId: 'a_test', ...o });
  const withTask = (o) => { const s = fixture().state; s.current = task(o); return s; };
  const st = (page) => page.evaluate(() => { const t = YDS.__test.resolveTask(); return [t.state, t.reason]; });
  const openTeacher = (page) => page.click('nav button[data-tab="teacher"]');
  const snapshotDb = async (page) => { const d = await readDB(page); return { state: d.state, reviews: byId(d.reviews) }; };
  // Engellenen görevde hiçbir yol yazmaz: ekrana gelme, yeniden deneme, cevap, güven, "yeni görev".
  async function expectBlocked(page, state, text) {
    await openTeacher(page); await expect(page.locator('#blockedText')).toHaveText(text);
    expect((await st(page))[0]).toBe(state);
    const before = await snapshotDb(page);
    const r = await page.evaluate(async () => [(await YDS.answer(0)).ok, (await YDS.setConfidence(3)).ok, (await YDS.showQuestion()).ok, (await YDS.nextTask()).ok]);
    expect(r).toEqual([false, false, false, false]);
    await page.click('#blockedRetry'); await expect(page.locator('#blockedStatus')).not.toBeEmpty();
    await reload(page); await openTeacher(page); await expect(page.locator('#blockedText')).toHaveText(text);
    expect(await snapshotDb(page)).toEqual(before);
    return before;
  }

  test('B-TASK-01: soru kimliği yoksa görev transaction ile seçilir; kayıt başarısızsa RAM değişmez', async ({ page }) => {
    await boot(page, withTask({ qId: null, phase: 'lesson', order: null, attemptId: null }));
    await page.evaluate(failWrites, { store: 'state', where: 'abort' }); await openTeacher(page);
    await expect(page.locator('#sysBanner')).toContainText('Kayıt başarısız');
    expect(await page.evaluate(() => [YDS.__test.getState().current.qId, YDS.__test.currentQuestion()])).toEqual([null, null]);
    expect((await readDB(page)).state.current.qId).toBeNull(); expect(await page.isVisible('#lessonPane')).toBe(false);
    await page.evaluate(restoreWrites); await page.click('#blockedRetry'); await expect(page.locator('#lessonPane')).toBeVisible();
    const db = await readDB(page), m = await mem(page);
    expect(db.state.current.qId).toBeTruthy(); expect(db.state.current).toEqual(m.state.current); expect(db.state.answered).toBe(62);
  });

  test('B-TASK-02: geçerli kimlik değişmeden devam eder', async ({ page }) => {
    await boot(page, withTask({ qId: 'b002', phase: 'question' })); await openTeacher(page);
    await expect(page.locator('#questionPane')).toBeVisible(); expect(await st(page)).toEqual(['RESOLVED', null]);
    const c = (await readDB(page)).state.current; expect([c.qId, c.attemptId, c.order]).toEqual(['b002', 'a_test', [2, 0, 1, 3, 4]]);
  });

  test('B-TASK-03: kimlik var, soru ve kopya yok → engellenir, hiçbir şey yazılmaz', async ({ page }) => {
    await boot(page, withTask());
    const b = await expectBlocked(page, 'UNRESOLVED', MISSING);
    expect(b.state.current).toEqual(task()); expect(b.state.skippedTasks).toBeUndefined();
  });

  test('B-TASK-04: kimlik yok, geçerli kopya var → kopyadan devam eder', async ({ page }) => {
    await boot(page, withTask({ snapshot: PACK().questions[0] })); await openTeacher(page);
    expect(await st(page)).toEqual(['RESOLVED', null]); await expect(page.locator('#questionText')).toContainText('stem number one');
    expect((await page.evaluate(() => YDS.answer(0))).ok).toBe(true);
  });

  for (const [n, snapshot, reason] of [['başka soruya ait', Q('tp2', 'Another ______ stem.'), 'snapshot_mismatch'], ['bozuk', { id: 'tp1', q: 'Broken ______ stem.' }, 'snapshot_invalid'],
    ['şık sayısı kayıtlı sırayla uyuşmayan', { ...PACK().questions[0], _order: [0, 1, 2, 3, 9] }, 'content_changed']]) {
    test(`B-TASK-05: ${n} kopya kullanılmaz`, async ({ page }) => {
      const { _order, ...snap } = snapshot, o = { snapshot: snap }; if (_order) o.order = _order;
      await boot(page, withTask(o)); expect(await st(page)).toEqual(['UNRESOLVED', reason]);
      expect((await expectBlocked(page, 'UNRESOLVED', MISSING)).state.current).toEqual(task(o));
    });
  }

  test('B-TASK-06: bankadaki soru ile kopya çelişirse biri diğerinin yerine konmaz', async ({ page }) => {
    await boot(page, withTask({ snapshot: { ...PACK().questions[0], ans: 1 } })); await install(page, PACK());
    expect(await st(page)).toEqual(['UNRESOLVED', 'content_changed']); await expectBlocked(page, 'UNRESOLVED', MISSING);
  });

  test('B-TASK-07: karantina, geçerli kopyayla aşılmaz (geçersiz soru ve içerik çelişkisi)', async ({ page }) => {
    const s = fixture().state, bad = s.generatedQuestions.find(q => q.id === 'dyn_jifega');
    s.generatedQuestions = s.generatedQuestions.filter(q => q !== bad); s.current = task({ qId: bad.id, snapshot: bad });
    await boot(page, s); await expectBlocked(page, 'QUARANTINED', QUARANTINED);
  });

  test('B-TASK-07b: sonradan karantinaya giren soru kanıt sayılmaz ve cevaplanamaz', async ({ page }) => {
    await boot(page, fixture().state); await install(page, PACK());
    await page.evaluate(async () => {
      YDS.__test.getState().current = { qId: 'tp1', phase: 'lesson', order: null, selected: null, mode: 'Yeni', confidence: null };
      await YDS.showQuestion(); await YDS.answer(0);
    });
    const ev = () => page.evaluate(() => { const T = YDS.__test; return [T.getReviews().at(-1).qualityStatus, T.isEvidence(T.getReviews().at(-1)), T.performanceSplit().verified.answered, T.isInvalidQuestion(T.findQuestion('tp1'))]; });
    expect(await ev()).toEqual(['ok', true, 1, false]);
    const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8'), stem = '______ the treatment may cause adverse effects in some patients, it can substantially improve long-term outcomes.';
    await page.route('**/index.html', r => r.fulfill({ contentType: 'text/html', body: html.replace(stem, PACK().questions[0].q) })); await reload(page);
    expect((await ev()).slice(1)).toEqual([false, 0, true]); expect(await st(page)).toEqual(['QUARANTINED', 'content_conflict']);
    const b = await expectBlocked(page, 'QUARANTINED', QUARANTINED);
    expect(b.state.answered).toBe(63); expect(b.reviews).toHaveLength(1); expect(b.reviews[0].qualityStatus).toBe('ok');
  });

  test('B-TASK-08: cevaplanmış soru bulunamazsa cevap ve event kalır; atlamak da silmez', async ({ page }) => {
    await boot(page, fixture().state); await install(page, PACK());
    await page.evaluate(async () => {
      YDS.__test.getState().current = { qId: 'tp1', phase: 'lesson', order: null, selected: null, mode: 'Yeni', confidence: null };
      await YDS.showQuestion(); await YDS.answer(1); await YDS.setConfidence(2);
    });
    await tamper(page, (tx) => {
      const c = tx.objectStore('content'); c.clear(); const s = tx.objectStore('state');
      s.openCursor().onsuccess = e => { const k = e.target.result; if (!k) return; const v = k.value, d = v.state || v; if (d.current) { delete d.current.snapshot; k.update(v); } k.continue(); };
    });
    await openApp(page); const b = await expectBlocked(page, 'UNRESOLVED', MISSING);
    expect(b.state.current).toMatchObject({ qId: 'tp1', phase: 'answered', selected: 1, confidence: 2, reviewEventId: b.reviews[0].id });
    await expect(page.locator('#blockedQuestion')).toContainText('verdiğin cevap kayıtlı');
    await page.click('#blockedSkip'); await expect(page.locator('#lessonPane')).toBeVisible();
    const a = await snapshotDb(page); expect(a.reviews).toEqual(b.reviews);
    for (const k of ['answered', 'correct', 'qHistory', 'wordHistory', 'errors', 'recentIds', 'daily', 'totalMinutes', 'reviewCount']) expect(a.state[k], k).toEqual(b.state[k]);
  });

  test('B-TASK-09: açık atlama kayda geçer; cevap, sayaç ve kanıt üretmez', async ({ page }) => {
    await boot(page, withTask()); await openTeacher(page); const b = await snapshotDb(page);
    await page.click('#blockedSkip'); await expect(page.locator('#lessonPane')).toBeVisible();
    const a = await snapshotDb(page);
    expect(a.state.skippedTasks).toHaveLength(1); expect(a.state.skippedTasks[0]).toMatchObject({ qId: 'tp1', attemptId: 'a_test', reason: 'not_found', state: 'UNRESOLVED', task: task() });
    expect(Date.parse(a.state.skippedTasks[0].at)).toBeGreaterThan(0);
    expect(a.state.current.qId).not.toBe('tp1'); expect(a.state.current.attemptId).not.toBe('a_test'); expect(a.reviews).toEqual(b.reviews);
    for (const k of ['answered', 'correct', 'qHistory', 'wordHistory', 'errors', 'recentIds', 'daily', 'totalMinutes', 'reviewCount']) expect(a.state[k], k).toEqual(b.state[k]);
    await reload(page); expect((await mem(page)).state.current).toEqual(a.state.current);
    expect((await page.evaluate(() => YDS.skipTask())).ok).toBe(false); // engellenmemiş görev atlanamaz
    expect((await readDB(page)).state.skippedTasks).toHaveLength(1);
  });

  test('B-TASK-10: atlama kaydı başarısızsa engellenen görev kalır, yeniden denenebilir', async ({ page }) => {
    await boot(page, withTask()); await openTeacher(page); const b = await snapshotDb(page);
    await page.evaluate(failWrites, { store: 'state', where: 'abort' }); await page.click('#blockedSkip');
    await expect(page.locator('#sysBanner')).toContainText('Kayıt başarısız'); expect(await snapshotDb(page)).toEqual(b);
    expect((await mem(page)).state).toEqual(b.state); await expect(page.locator('#blockedText')).toHaveText(MISSING);
    await page.evaluate(restoreWrites); await page.click('#blockedSkip'); await expect(page.locator('#lessonPane')).toBeVisible();
    expect((await readDB(page)).state.skippedTasks).toHaveLength(1);
  });

  test('B-TASK-11: eşzamanlı atlama (aynı sekme ve iki sekme) yalnız bir kez uygulanır', async ({ page, context }) => {
    await boot(page, withTask()); const p2 = await context.newPage(); await openApp(p2);
    const r = await page.evaluate(() => Promise.all([YDS.skipTask('a_test'), YDS.skipTask('a_test')])); expect(r.map(x => x.ok).sort()).toEqual([false, true]);
    expect((await p2.evaluate(() => YDS.skipTask('a_test'))).ok).toBe(false);
    const db = await readDB(page); expect(db.state.skippedTasks).toHaveLength(1);
    expect((await mem(p2)).state.current).toEqual(db.state.current);
  });

  test('B-TASK-12: kurtarma modunda inceleme, yeniden deneme ve export var; atlama ve seçim yok', async ({ page }) => {
    const s = synthetic(), snap = { ...PACK().questions[0], id: 'başka' }; s.state.current = task({ snapshot: snap }); s.state.reviewCount = 120; s.state.storageSchema = 2;
    const ls = JSON.stringify(s.state);
    await boot(page, s.state, { ls, extra: s.extra, init: onIndex(() => { IDBFactory.prototype.open = () => { throw new DOMException('kapalı', 'UnknownError'); }; }) });
    expect(await page.evaluate(() => YDS.__test.mode())).toBe('recovery'); expect(await st(page)).toEqual(['UNRESOLVED', 'snapshot_mismatch']);
    await page.evaluate(() => YDS.retryTask()); await expect(page.locator('#blockedText')).toHaveText(MISSING);
    expect(await page.evaluate(() => ['blockedRetry', 'blockedUpdate', 'blockedSkip'].map(i => document.getElementById(i).disabled))).toEqual([false, true, true]);
    const r = await page.evaluate(async () => { const x = await YDS.skipTask('a_test'); await YDS.checkTaskContent(); return [x.ok, YDS.__test.getState().current, YDS.__test.buildExport ? 'export' : '', JSON.stringify(localStorage.getItem('yds19-state-backup-v1'))]; });
    expect(r[0]).toBe(false); expect(r[1]).toEqual(task({ snapshot: snap })); expect(r[3]).toBe(JSON.stringify(ls));
    const [dl] = await Promise.all([page.waitForEvent('download'), page.click('#recoveryExport')]);
    expect(JSON.parse(fs.readFileSync(await dl.path(), 'utf8')).state.current).toEqual(task({ snapshot: snap }));
  });

  test('B-TASK-12b: kurtarma modunda boş görev seçilmez', async ({ page }) => {
    const s = synthetic(); s.state.current = task({ qId: null, phase: 'lesson', order: null });
    await boot(page, s.state, { ls: JSON.stringify(s.state), init: onIndex(() => { IDBFactory.prototype.open = () => { throw new DOMException('kapalı', 'UnknownError'); }; }) });
    await page.evaluate(() => YDS.retryTask()); expect(await page.evaluate(() => YDS.__test.getState().current.qId)).toBeNull(); expect(await st(page)).toEqual(['UNINITIALIZED', null]);
  });

  test('B-TASK-13: doğrulanmış içerik güncellemesi soruyu getirince görev kaldığı yerden açılır', async ({ page }) => {
    await boot(page, withTask()); await openTeacher(page); await expect(page.locator('#blockedText')).toHaveText(MISSING);
    await page.route('**/content-feed.json*', r => r.fulfill({ json: PACK() }));
    await page.click('#blockedUpdate'); await expect(page.locator('#questionPane')).toBeVisible();
    await expect(page.locator('#questionText')).toContainText('stem number one');
    const { snapshot, ...c } = (await readDB(page)).state.current; expect(c).toEqual(task());
    expect((await page.evaluate(() => YDS.answer(0))).ok).toBe(true);
  });
});
