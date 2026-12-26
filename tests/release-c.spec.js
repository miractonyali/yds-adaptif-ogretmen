// Release C — CORE-1000, soru bankası, uyarlanabilir plan, deneme sınavı ve bunların kayıt güvenliği.
const { test, expect } = require('@playwright/test');
const path = require('path');
const { execFileSync } = require('child_process');
const { fixture, synthetic, seed, openApp, readDB, failWrites, restoreWrites } = require('./helpers');

const root = path.join(__dirname, '..');
global.window = global.window || {};
require('../core1000.js'); require('../bank-2027.js');
const CORE = window.YDS_CORE1000, BANK = window.YDS_BANK_2027, GRAM = require('../grammar-modules.js');
const LX = require('../lex-engine.js'), T2 = require('../teacher-engine.js'), F = require('../lex-forms.js');
const LEX = LX.create(CORE);
const TYPES11 = ['vocabulary', 'grammar', 'cloze', 'completion', 'en_tr', 'tr_en', 'reading', 'dialogue', 'restatement', 'paragraph', 'irrelevant'];

const NOW = '2026-12-26T10:00:00+03:00';
async function boot(page, state, { now = NOW, extra } = {}) {
  await page.clock.install({ time: new Date(now) });
  await seed(page, state, { extra }); await openApp(page);
}
const ready = async (page) => { await page.waitForFunction(() => window.YDS && window.YDS.__test); await page.evaluate(() => YDS.__test.init()); };
const reload = async (page) => { await page.reload(); await ready(page); };
const get = (page) => page.evaluate(() => JSON.parse(JSON.stringify({ s: YDS.__test.getState(), r: YDS.__test.getReviews() })));
// Oturumu istenen etkinliğe kadar ilerletir; ekranda ne varsa geçerli bir cevapla tamamlar.
const step = (page, { ok = true } = {}) => page.evaluate(async (ok) => {
  const T = YDS.__test, s = T.getState();
  if (s.activity === 'question') {
    if (s.current.phase === 'lesson') return YDS.showQuestion();
    if (s.current.phase === 'question') { const q = T.currentQuestion(); return YDS.answer(ok ? q.ans : (q.ans + 1) % 5); }
    return YDS.nextTask();
  }
  if (s.activity === 'calib') return YDS.saveCalibration(Object.fromEntries(s.calib.ids.map(id => [id, 'partly'])), s.calib.attemptId);
  if (s.activity === 'lex') {
    const c = s.lexCurrent;
    if (c.phase === 'intro') return YDS.lexStart(c.attemptId);
    if (c.phase === 'ask') return YDS.answerLex(c.task.typed ? (ok ? c.task.form : 'qqqq') : (ok ? c.task.ans : (c.task.ans + 1) % 5), c.attemptId);
    return YDS.rateLex(3, c.attemptId);
  }
  return YDS.skipActivity();
}, ok);
async function lexAt(page, phase, mode = 'new') {
  await page.evaluate((m) => YDS.startLex(m), mode);
  for (let i = 0; i < 4; i++) { const { s } = await get(page); if (s.lexCurrent.phase === phase) return s; await step(page); }
  throw new Error('kelime görevi ' + phase + ' aşamasına gelmedi');
}
// Tek kelimenin sentetik ölçüm geçmişi
const ev = (day, o = {}) => ({ ok: true, day, assessmentKind: 'meaning_recognition', stemKey: 'lexctx:x:s', confidence: 3, ...o });
const SOLID_PATH = [ev('2026-12-01', { stemKey: 'lexctx:x:p1' }), ev('2026-12-04', { stemKey: 'lexctx:x:p2', assessmentKind: 'active_recall' }), ev('2026-12-12')];

test.describe('CORE-1000 verisi [P0]', () => {
  test('C-LEX-01: tam 1.000 birim, tekil baş kelime, zorunlu alanlar dolu', () => {
    expect(CORE.units).toHaveLength(1000);
    expect(new Set(CORE.units.map(u => u.id)).size).toBe(1000);
    expect(new Set(CORE.units.map(u => F.spellingKey(u.w))).size).toBe(1000);
    for (const u of CORE.units) {
      expect(u.m, u.w).toBeTruthy(); expect(CORE.pos[u.pos], u.w).toBeTruthy(); expect(CORE.topics[u.t] || u.t === undefined || u.t === '', u.w).toBeTruthy();
      expect(u.c, u.w).toHaveLength(3); for (const [t, form] of u.c) { expect(t, u.w).toContain('___'); expect(form, u.w).toBeTruthy(); }
      expect(u.d, u.w).toBeGreaterThan(0);
    }
  });
  test('C-LEX-02: kelime ailesi ve yazım birleşir (çekim, UK/US)', () => {
    const id = LEX.resolve('deteriorate');
    for (const w of ['deteriorates', 'deteriorated', 'deteriorating']) expect(LEX.resolve(w), w).toBe(id);
    expect(F.spellingKey('analyse')).toBe(F.spellingKey('analyze'));
    expect(LEX.resolve('zzzz')).toBeNull();
  });
  test('C-LEX-03: her birim için her görev kurulabilir; şıklar tekil, cevap içeride, yazılı cevap kendini doğrular', () => {
    let missing = 0;
    for (const u of LEX.units) for (const [t, c] of [['en_tr'], ['tr_en'], ['reading', 's'], ['colloc', 'p1'], ['cloze', 's'], ['recall', 'p1'], ['trans', 's']]) {
      const k = LEX.build(u.id, t, c); if (!k) { missing++; continue; }
      if (k.typed) expect(LEX.checkTyped(k, k.form).ok, u.w).toBe(true);
      else { expect(new Set(k.opts.map(x => x.toLowerCase())).size, u.w + t).toBe(5); expect(k.optIds[k.ans]).toBe(u.id); }
    }
    expect(missing).toBeLessThanOrEqual(5); // çok az kelimede kalıp boşluğu için aynı biçimde 4 çeldirici yok
  });
  test('C-LEX-04: yazılı cevapta eş anlamlı puanlanmaz, küçük yazım hatası işaretlenir', () => {
    const u = LEX.units.find(x => x.w.length > 7 && x.pos === 'v' && (x.syn || []).length && !x.w.includes(' '));
    const t = LEX.build(u.id, 'recall', 'p1');
    expect(LEX.checkTyped(t, u.syn[0])).toMatchObject({ ok: false, synonym: true });
    expect(LEX.checkTyped(t, '')).toMatchObject({ ok: false, empty: true });
    expect(LEX.checkTyped(t, 'qwerty').ok).toBe(false);
  });
});

test.describe('Ustalık kuralı [P0]', () => {
  const solid = (evs, h) => LX.isSolid(LX.evidence(evs, h));
  test('C-MAS-01: bütün koşullar sağlanınca Solid; her koşul tek başına zorunlu', () => {
    expect(solid(SOLID_PATH)).toBe(true); expect(LX.statusOf(SOLID_PATH, {})).toBe('Solid');
    const v = (f) => SOLID_PATH.map((e, i) => ({ ...e, ...f(e, i) }));
    expect(solid(SOLID_PATH.slice(0, 2)), 'iki doğru').toBe(false);
    expect(solid(v(() => ({ stemKey: 'lexctx:x:s' }))), 'tek bağlam').toBe(false);
    expect(solid(v(() => ({ assessmentKind: 'meaning_recognition' }))), 'yalnız çoktan seçmeli').toBe(false);
    expect(solid(v((e, i) => ({ day: ['2026-12-01', '2026-12-03', '2026-12-06'][i] }))), '7 günden kısa').toBe(false);
    expect(solid(v(() => ({ day: '2026-12-01' }))), 'tek gün').toBe(false);
    expect(solid(v((e, i) => (i === 2 ? { confidence: null } : {}))), 'güven eksik').toBe(false);
    expect(solid(v(() => ({ confidence: 1 }))), 'düşük güven').toBe(false);
  });
  test('C-MAS-02: geciktirilmiş hatırlama başarısızsa Solid düşer ve yeniden kazanılmalıdır', () => {
    const lapse = [...SOLID_PATH, ev('2026-12-26', { ok: false })];
    expect(LX.statusOf(lapse, {})).toBe('Lapsed');
    expect(solid([...lapse, ev('2026-12-27'), ev('2026-12-28', { stemKey: 'lexctx:x:p1' })])).toBe(false);
    expect(solid([...lapse, ev('2026-12-27'), ev('2026-12-28', { stemKey: 'lexctx:x:p1' }), ev('2027-01-05')])).toBe(true);
  });
  test('C-MAS-03: kart gösterildikten hemen sonraki doğru cevap bağımsız ölçüm sayılmaz', () => {
    expect(LX.evidence([ev('2026-12-01', { mode: 'Yeni', gapDays: 0 })], { intro: '2026-12-01' }).correct).toBe(0);
  });
  test('C-MAS-04: karşılaşma ve kalibrasyon beyanı ustalık değildir', async ({ page }) => {
    expect(LX.statusOf([], {}, true)).toBe('Exposed'); expect(LX.statusOf([], { cal: 'known' })).toBe('Exposed');
    await boot(page, fixture().state);
    const before = await page.evaluate(() => YDS.__test.coreStats());
    expect(before.solid).toBe(0); expect(before.by.Exposed).toBeGreaterThan(40); // 63 eski kelime kaydı yalnızca "karşılaşıldı"
    await page.evaluate(() => YDS.startCalibration());
    const ids = (await get(page)).s.calib.ids;
    await page.evaluate((ids) => YDS.saveCalibration(Object.fromEntries(ids.map(i => [i, 'known'])), YDS.__test.getState().calib.attemptId), ids);
    const { s, r } = await get(page); expect(r).toHaveLength(0);
    for (const id of ids) { expect(s.lexHistory[id]).toMatchObject({ cal: 'known', seen: 0, ok: 0 }); expect(s.lexHistory[id].due > '2026-12-26').toBe(true); }
    expect(await page.evaluate(() => YDS.__test.coreStats().solid)).toBe(0);
    const t = LEX.chooseTask(ids[0], s.lexHistory[ids[0]], []); expect(t.typed).toBe(true); // beyan yazılı hatırlamayla doğrulanır
  });
  test('C-MAS-05: soru içinde geçen kelime CORE-1000 ölçümü üretmez', async ({ page }) => {
    await boot(page, null);
    for (let i = 0; i < 6; i++) await step(page);
    const n = await page.evaluate(() => { const T = YDS.__test, g = T.getReviews().filter(e => e.type !== 'Kelime' && e.assessmentKind !== 'lexical'); return { g: g.length, lex: [...T.lexEvents().values()].flat().filter(e => !e.lexId && !(e.assessedLexicalTargets || []).length).length }; });
    expect(n.g).toBeGreaterThan(0); expect(n.lex).toBe(0);
  });
});

test.describe('Tekrar planı', () => {
  test('C-SRS-01: aralıklar 1, 3, 7, 14, 21, 30; yanlış aynı oturumda döner', () => {
    let h = null, day = '2026-06-01'; const gaps = [];
    for (let i = 0; i < 6; i++) { h = LX.recordAttempt(h, true, day, { task: 'recall', ctx: 'p1', tick: i }); LX.planDue(h, true, 2, day, null); gaps.push(LX.dayDiff(day, h.due)); day = h.due; }
    expect(gaps).toEqual([1, 3, 7, 14, 21, 30]);
    LX.recordAttempt(h, false, day); const w = LX.planDue(LX.recordAttempt(h, false, day, { tick: 9 }), false, 3, day, null);
    expect(w.due).toBe(day); expect(w.after).toBe(9 + LX.SAME_SESSION_GAP); expect(w.stage).toBe(0);
  });
  test('C-SRS-02: güven aralığı ayarlar, sınavdan sonraya tekrar yazılmaz', () => {
    const mk = (c, exam) => LX.dayDiff('2026-12-26', LX.planDue({ stage: 4, tick: 0 }, true, c, '2026-12-26', exam).due);
    expect(mk(1)).toBeLessThan(mk(2)); expect(mk(3)).toBeGreaterThan(mk(2)); expect(mk(3, '2027-01-05')).toBeLessThan(10);
  });
});

test.describe('Soru bankası [P0]', () => {
  test('C-BANK-01: kaynaklar denetimden geçer ve üretilmiş dosyalar günceldir', () => {
    execFileSync('node', ['tools/questions/build.js', '--check'], { cwd: root, stdio: 'pipe' });
    execFileSync('node', ['tools/core1000/build.js', '--check'], { cwd: root, stdio: 'pipe', maxBuffer: 1e8 });
  });
  test('C-BANK-02: her soru kendi 5 şıkkını, tek cevabını, çevirisini ve açıklamalarını taşır', () => {
    const ids = new Set();
    for (const q of BANK.questions) {
      expect(ids.has(q.id)).toBe(false); ids.add(q.id);
      expect(q.opts, q.q).toHaveLength(5); expect(new Set(q.opts.map(o => o.trim().toLowerCase())).size, q.q).toBe(5);
      expect(q.ans >= 0 && q.ans < 5).toBe(true); expect(q.why.every(Boolean), q.q).toBe(true); expect(q.tr, q.q).toBeTruthy(); expect(q.teach, q.q).toBeTruthy();
      expect(TYPES11).toContain(T2.typeIdOf(q));
    }
  });
  test('C-BANK-03: parçalar tam: cloze 5 boşluk, okuma 4 soru; parça konuları çeşitli', () => {
    const by = {}; for (const q of BANK.questions) if (q.pid) (by[q.pid] = by[q.pid] || []).push(q.n);
    for (const [pid, p] of Object.entries(BANK.passages)) {
      expect(by[pid].sort(), p.title).toEqual(p.type === 'cloze' ? [1, 2, 3, 4, 5] : [1, 2, 3, 4]);
      if (p.type === 'cloze') for (let i = 1; i <= 5; i++) expect(p.text, p.title).toContain(`(${i})____`);
    }
    expect(new Set(Object.values(BANK.passages).map(p => p.topic)).size).toBeGreaterThanOrEqual(10);
  });
  test('C-BANK-04: 11 tür seçilebilir; toplam en az 1.200; geçersiz anahtarlı soru seçilemez', async ({ page }) => {
    await boot(page, null);
    const r = await page.evaluate(() => { const T = YDS.__test, c = {}; const a = T.selectableQuestions(); for (const q of a) { const t = T.T2.typeIdOf(q); c[t] = (c[t] || 0) + 1; }
      return { c, n: a.length, bad: a.filter(q => T.BANK.retired[q.id]).length, dyn: a.filter(q => /^dyn_/.test(q.id)).length, on: T.DYNAMIC_GENERATION_ENABLED }; });
    expect(Object.keys(r.c).sort()).toEqual([...TYPES11].sort()); for (const t of TYPES11) expect(r.c[t], t).toBeGreaterThanOrEqual(40);
    expect(r.n).toBeGreaterThanOrEqual(1200); expect(r).toMatchObject({ bad: 0, dyn: 0, on: false });
    for (const t of TYPES11) { await page.evaluate(t => YDS.practiceType(t), t); expect(await page.evaluate(() => YDS.__test.T2.typeIdOf(YDS.__test.currentQuestion())), t).toBe(t); }
  });
  test('C-BANK-05: anahtarı düzeltilen soru kayıtta kalır ama kanıt sayılmaz', async ({ page }) => {
    await boot(page, null);
    expect(await page.evaluate(() => { const T = YDS.__test; return Object.entries(T.BANK.retired).filter(([, r]) => r.kind === 'key').every(([id]) => !!T.INVALID_QUESTION_IDS[id] && !!T.findQuestion(id)); })).toBe(true);
    expect(await page.evaluate(() => YDS.__test.findQuestion('g004').q)).toBe(BANK.fixes.g004);
  });
  test('C-GRAM-01: modüller tam: kural, ipucu, örnek, yanlış örnek; her modülde alıştırma var', () => {
    const base = BANK.questions; const by = {}; for (const q of base) { const m = T2.moduleIdOf(q); if (m) by[m] = (by[m] || 0) + 1; }
    expect(GRAM.modules.length).toBeGreaterThanOrEqual(30); expect(Object.keys(GRAM.types).sort()).toEqual([...TYPES11].sort());
    for (const m of GRAM.modules) expect(by[m.id] || 0, m.id).toBeGreaterThanOrEqual(3);
  });
});

test.describe('Günlük plan', () => {
  const base = { daysLeft: 22, core: { due: 0, uncalibrated: 900, newAvailable: 900 }, dueQuestions: 5, weakModules: ['conditionals', 'relative'], weakTypes: ['cloze', 'completion', 'reading'], names: {}, openErrors: 3 };
  const share = (p, id) => p.blocks.filter(b => b.id === id).reduce((a, b) => a + b.min, 0) / p.total;
  test('C-PLAN-01: 30/60/90/180 dakika planı süreye uyar ve karışık sıralanır', () => {
    for (const minutes of [30, 60, 90, 180]) {
      const p = T2.buildPlan({ ...base, minutes }); expect(Math.abs(p.total - minutes), String(minutes)).toBeLessThanOrEqual(Math.max(4, minutes * .06));
      expect(T2.sequence(p.blocks)).toHaveLength(p.blocks.reduce((a, b) => a + b.n, 0));
    }
  });
  test('C-PLAN-02: birikmiş tekrar oturumu doldurmaz, yeni kelime yükü azalır', () => {
    const p0 = T2.buildPlan({ ...base, minutes: 90 }), p = T2.buildPlan({ ...base, minutes: 90, dueQuestions: 300, core: { ...base.core, due: 800 } });
    expect(share(p, 'lexReview')).toBeLessThanOrEqual(.33); expect(share(p, 'qReview')).toBeLessThanOrEqual(.18);
    expect(p.blocks.find(b => b.id === 'lexNew').n).toBeLessThan(p0.blocks.find(b => b.id === 'lexNew').n);
  });
  test('C-PLAN-03: son 7 gün yeni içerik azalır, son 24 saat yalnızca hafif tekrar ve hata özeti', () => {
    const wk = T2.buildPlan({ ...base, minutes: 90, daysLeft: 5 }); expect(share(wk, 'lexNew')).toBeLessThan(.06); expect(wk.blocks.some(b => b.id === 'calibration')).toBe(false);
    const d1 = T2.buildPlan({ ...base, minutes: 90, daysLeft: 1, core: { ...base.core, due: 20 } });
    expect(d1.blocks.map(b => b.id).sort()).toEqual(['errors', 'lexReview', 'qReview']);
  });
  test('C-PLAN-04: oturum tek tek ilerler; reload aynı görevden sürer; tamamlanınca özet', async ({ page }) => {
    await boot(page, fixture().state); await page.evaluate(() => YDS.setPlanMinutes(30)); await page.evaluate(() => YDS.startSession());
    for (let i = 0; i < 9; i++) await step(page);
    const a = (await get(page)).s; await reload(page); const b = (await get(page)).s;
    for (const k of ['activity', 'session', 'current', 'lexCurrent', 'calib', 'lexHistory']) expect(b[k], k).toEqual(a[k]);
    await page.click('[data-tab="teacher"]'); expect(await page.locator('#lessonPane:visible,#questionPane:visible,#lexPane:visible,#calibPane:visible,#errorPane:visible,#donePane:visible').count()).toBe(1);
    for (let i = 0; i < 150 && (await get(page)).s.activity !== 'done'; i++) await step(page);
    const { s } = await get(page); expect(s.activity).toBe('done'); expect(s.session.finishedAt).toBeTruthy();
  });
  test('C-PLAN-05: cevaplamadan önce cevap, çeviri ve açıklama görünmez', async ({ page }) => {
    await boot(page, null); await page.evaluate(() => YDS.practiceType('cloze')); if ((await get(page)).s.current.phase === 'lesson') await page.evaluate(() => YDS.showQuestion());
    const q = await page.evaluate(() => { const q = YDS.__test.currentQuestion(); return { tr: q.tr, why: q.why[q.ans] }; });
    const txt = () => page.locator('#questionPane').innerText();
    expect(await txt()).not.toContain(q.tr); expect(await txt()).not.toContain(q.why);
    await step(page); expect(await txt()).toContain(q.why);
  });
  test('C-PLAN-07: birikmiş soru tekrarı günlük planın konu, tür ve karma bloklarını ele geçirmez', async ({ page }) => {
    await boot(page, synthetic().state); const r = await page.evaluate(async () => {
      const T = YDS.__test; await YDS.practiceModule('conditionals'); await YDS.startSession(true); const out = { due: T.backlogState().level, blocks: [], old: 0 };
      for (let i = 0; i < 90; i++) {
        const s = T.getState(); if (s.activity === 'done') break;
        if (s.activity === 'question') {
          const b = s.session.pos >= 0 && s.session.blocks[s.session.queue[s.session.pos]].id;
          if (['grammar', 'type', 'mixed'].includes(b)) { out.blocks.push(b); if (s.current.mode === 'Tekrar') out.old++; }
          if (s.current.phase === 'lesson') await YDS.showQuestion(); await YDS.answer(0);
        }
        await YDS.skipActivity();
      } return out; });
    expect(r.due).toBe('recovery'); expect(r.blocks.length).toBeGreaterThan(20); expect(r.old).toBe(0);
  });
  test('C-PLAN-08: seçilen alanla serbest çalışma o alanda sürer; plana dönünce biter', async ({ page }) => {
    await boot(page, null); await page.evaluate(() => YDS.practiceType('dialogue')); const kinds = [];
    for (let i = 0; i < 40 && kinds.length < 8; i++) { const c = await page.evaluate(() => ({ p: YDS.__test.getState().current.phase, t: YDS.__test.T2.typeIdOf(YDS.__test.currentQuestion()) })); if (c.p === 'question') kinds.push(c.t); await step(page); }
    expect(kinds).toEqual(Array(8).fill('dialogue')); await page.evaluate(() => YDS.startSession()); expect((await get(page)).s.freeFocus).toBeNull();
  });
  test('C-PLAN-06: parça soruları art arda gelir ve parça ekranda kalır', async ({ page }) => {
    await boot(page, null); await page.evaluate(() => YDS.practiceType('reading'));
    // Gömülü bankadaki kısa okuma soruları tek sorudur; parça grubuna gelene kadar ilerle.
    for (let i = 0; i < 40; i++) {
      const c = await page.evaluate(() => { const q = YDS.__test.currentQuestion(); return { phase: YDS.__test.getState().current.phase, pid: q.pid, type: YDS.__test.T2.typeIdOf(q) }; });
      expect(c.type).toBe('reading'); if (c.pid && c.phase === 'question') break; await step(page);
    }
    const p0 = await page.evaluate(() => YDS.__test.currentQuestion().pid); expect(p0).toBeTruthy(); const seen = [];
    for (let i = 0; i < 4; i++) { const q = await page.evaluate(() => { const q = YDS.__test.currentQuestion(); return [q.pid, q.n]; }); expect(q[0]).toBe(p0); seen.push(q[1]); await expect(page.locator('.passage').first()).toBeVisible(); await step(page); await step(page); if ((await get(page)).s.current.phase === 'lesson') await step(page); }
    expect(seen).toEqual([1, 2, 3, 4]);
  });
});

test.describe('Hata sınıfı ve telafi', () => {
  test('C-ERR-01: yanlış cevap sınıflanır, elle düzeltilebilir, soru yeniden sorulur', async ({ page }) => {
    await boot(page, null); await page.evaluate(() => YDS.practiceModule('conj-contrast')); if ((await get(page)).s.current.phase === 'lesson') await step(page);
    const id = (await get(page)).s.current.qId; await page.clock.fastForward(40000); await step(page, { ok: false });
    let { s } = await get(page); expect(Object.keys(T2.ERRORS)).toHaveLength(10); expect(T2.ERRORS[s.errors[0].errorType]).toBeTruthy(); expect(s.qHistory[id].nextDue <= '2026-12-27').toBe(true); expect(s.remediation.filter(r => r.status === 'open')).toHaveLength(1);
    await page.evaluate(() => YDS.setErrorType('translation', YDS.__test.getState().errors[0].evId)); await reload(page);
    expect((await get(page)).s.errors[0]).toMatchObject({ errorType: 'translation' });
    // Aynı bilgi, farklı bir cümleyle aynı çalışma içinde yeniden sorulur; aynı kök ise hemen tekrarlanmaz.
    for (let i = 0; i < 60 && (await get(page)).s.remediation.some(r => r.status === 'open'); i++) await step(page);
    s = (await get(page)).s; const seen = (await get(page)).r.map(e => e.qId); expect(s.remediation.some(r => r.status === 'open')).toBe(false); expect(seen.filter(x => x === id)).toHaveLength(1);
  });
  test('C-ERR-03: aynı kavramdan başka soru yoksa telafi yine kapanabilir: kelime tekrara girer, diğerleri modül/tür ile sorulur', async ({ page }) => {
    await boot(page, null);
    const r = await page.evaluate(async () => {
      const T = YDS.__test, sel = T.selectableQuestions(), wrong = async (q) => { await T.commitState(d => { d.activity = 'question'; d.current = { qId: q.id, phase: 'question', order: [0, 1, 2, 3, 4], selected: null, mode: 'Yeni', confidence: null, attemptId: 'a_' + q.id }; }); await YDS.answer((q.ans + 1) % 5); return T.getState().remediation.slice(-1)[0]; };
      const vq = sel.find(q => q.qt === 'vocabulary' && T.LEX.resolve(q.opts[q.ans])), v = await wrong(vq), vHist = { ...T.getState().lexHistory[v.lexId] };
      let bad = 0, n = 0; const seen = {};
      for (const q of sel) { const k = T.T2.typeIdOf(q); if (k === 'vocabulary' || seen[k] >= 4) continue; seen[k] = (seen[k] || 0) + 1; n++; const m = await wrong(q); if (m.needsContent && !m.scope && !m.lexId) bad++; }
      return { v, vHist, id: T.LEX.resolve(vq.opts[vq.ans]), solid: T.lexStatus(v.lexId), bad, n };
    });
    expect(r.v.lexId).toBe(r.id); expect(r.vHist).toMatchObject({ stage: 0, due: '2026-12-26' }); expect(r.solid).not.toBe('Solid'); expect(r.bad).toBe(0); expect(r.n).toBeGreaterThan(30);
    await page.evaluate(() => YDS.startLex('review'));
    for (let i = 0; i < 12 && (await get(page)).s.remediation.find(m => m.lexId === r.id).status === 'open'; i++) await step(page);
    expect((await get(page)).s.remediation.find(m => m.lexId === r.id).status).toBe('closed');
  });
  test('C-ERR-02: yanlış kelime aynı oturumda, araya başka görev girerek döner', async ({ page }) => {
    await boot(page, null); const s0 = await lexAt(page, 'ask'); const id = s0.lexCurrent.lexId; await step(page, { ok: false }); await step(page);
    expect((await get(page)).s.lexHistory[id]).toMatchObject({ stage: 0, bad: 1, due: '2026-12-26' });
    const seq = []; for (let i = 0; i < 60 && !seq.includes(id); i++) { await page.evaluate(() => YDS.startLex('review')); let c = (await get(page)).s.lexCurrent; if (c.phase === 'ask' || c.phase === 'intro') { if (c.lexId === id) { seq.push(id); break; } } await step(page); await step(page); await step(page); }
    expect(seq).toContain(id);
  });
});

test.describe('Kelime kayıtları: atomiklik ve çift sayma [P0]', () => {
  test('C-ATM-01: tek cevap tek event; güven aynı event üzerinde, ikinci kez saymaz', async ({ page }) => {
    await boot(page, null); const s0 = await lexAt(page, 'ask'); const { attemptId, lexId } = s0.lexCurrent;
    await page.evaluate(a => Promise.all([YDS.answerLex(YDS.__test.getState().lexCurrent.task.ans, a), YDS.answerLex(YDS.__test.getState().lexCurrent.task.ans, a)]), attemptId);
    let x = await get(page); expect(x.r).toHaveLength(1); expect(x.s.lexHistory[lexId]).toMatchObject({ seen: 1, ok: 1 });
    await page.evaluate(a => Promise.all([YDS.rateLex(3, a), YDS.rateLex(1, a)]), attemptId); await page.evaluate(a => YDS.rateLex(2, a), attemptId).catch(() => {});
    x = await get(page); expect(x.r).toHaveLength(1); expect(x.r[0]).toMatchObject({ confidence: 3, lexId }); expect(x.s.lexHistory[lexId]).toMatchObject({ seen: 1, ok: 1, stage: 1 });
    expect((await readDB(page)).reviews).toHaveLength(1);
  });
  test('C-ATM-02: yazma başarısızsa kelime ilerlemesi de değişmez', async ({ page }) => {
    await boot(page, null); const s0 = await lexAt(page, 'ask'); const before = await readDB(page);
    await page.evaluate(failWrites, { store: 'reviews' }); await step(page); await page.evaluate(restoreWrites);
    const after = await readDB(page); expect(after.reviews).toEqual(before.reviews); expect(after.state.lexHistory).toEqual(before.state.lexHistory);
    expect((await get(page)).s.lexCurrent).toEqual(s0.lexCurrent);
  });
  test('C-TAB-01: iki sekmede aynı kelime bir kez sayılır', async ({ page, context }) => {
    await boot(page, null); const s0 = await lexAt(page, 'ask'); const a = s0.lexCurrent.attemptId;
    const p2 = await context.newPage(); await openApp(p2);
    const ans = s0.lexCurrent.task.ans; await page.evaluate(([x, a]) => YDS.answerLex(x, a), [ans, a]); await p2.evaluate(([x, a]) => YDS.answerLex(x, a), [ans, a]).catch(() => {});
    const db = await readDB(page); expect(db.reviews).toHaveLength(1); expect(db.state.lexHistory[s0.lexCurrent.lexId].seen).toBe(1);
  });
});

test.describe('Deneme sınavı', () => {
  test('C-EXAM-01: tam deneme 80 soru, 180 dakika, resmi tür dağılımı ve eksiksiz parçalar', async ({ page }) => {
    await boot(page, null);
    const r = await page.evaluate(() => { const T = YDS.__test, e = T.T2.buildExam(T.selectableQuestions(), { mode: 'full' }), c = {}; for (const id of e.ids) { const t = T.T2.typeIdOf(T.findQuestion(id)); c[t] = (c[t] || 0) + 1; } return { ...e, c, uniq: new Set(e.ids).size }; });
    expect(r).toMatchObject({ complete: true, minutes: 180, uniq: 80, c: { vocabulary: 6, grammar: 10, cloze: 10, completion: 10, en_tr: 3, tr_en: 3, reading: 20, dialogue: 5, restatement: 4, paragraph: 4, irrelevant: 5 } });
  });
  test('C-EXAM-02: puanlama yanlışı götürmez; boş ve tür kırılımı doğru', () => {
    const qs = BANK.questions.filter(q => !q.pid).slice(0, 10), m = new Map(qs.map(q => [q.id, q]));
    const answers = Object.fromEntries(qs.slice(0, 8).map((q, i) => [q.id, { sel: i < 6 ? q.ans : (q.ans + 1) % 5, ms: 30000 }]));
    const s = T2.scoreExam({ ids: qs.map(q => q.id), answers }, id => m.get(id));
    expect(s).toMatchObject({ total: 10, correct: 6, wrong: 2, blank: 2, score: 60 }); expect(s.wrongIds).toHaveLength(4); expect(s.range[0]).toBeLessThan(60); expect(s.range[1]).toBeGreaterThan(60);
  });
  test('C-EXAM-03: deneme reload sonrası sürer, bitince bir kez kaydedilir', async ({ page }) => {
    await boot(page, null); await page.evaluate(() => YDS.startExam('mini')); await page.click('[data-tab="exam"]');
    await page.locator('#examChoices .choice').nth(1).click(); await expect(page.locator('#examChoices .picked')).toHaveCount(1); await page.click('#examNext'); await expect(page.locator('#examBox')).toContainText('Soru 2/'); await page.locator('#examChoices .choice').nth(2).click(); await expect(page.locator('#examChoices .picked')).toHaveCount(1);
    await expect(page.locator('#examBox')).toContainText('2 cevaplı'); await page.clock.fastForward(60000); await page.click('#examNext'); await expect(page.locator('#examBox')).toContainText('Soru 3/');
    const a = (await get(page)).s.exam; expect(a.elapsed).toBeGreaterThanOrEqual(60000); await reload(page); const b = (await get(page)).s;
    expect(b.exam).toEqual(a); expect((await get(page)).r).toHaveLength(0); await page.click('[data-tab="exam"]'); expect(await page.locator('#examBox').innerText()).toContain('2 cevaplı');
    await page.evaluate(() => Promise.all([YDS.finishExam(true), YDS.finishExam(true)])).catch(() => {});
    const { s, r } = await get(page); expect(r).toHaveLength(2); expect(s.exams).toHaveLength(1); expect(s.exam.result).toMatchObject({ total: 22, blank: 20 }); expect(s.answered).toBe(2);
    expect(await page.locator('#examBox').innerText()).toContain('Tahmini puan');
  });
  test('C-EXAM-04: süre dolunca deneme kendiliğinden biter', async ({ page }) => {
    await boot(page, null); await page.evaluate(() => YDS.startExam('mini')); await page.click('[data-tab="exam"]'); const m = (await get(page)).s.exam.minutes;
    for (let t = 0; t < m + 2; t += 10) { await page.clock.runFor(1000); await page.clock.fastForward(10 * 60000); if ((await get(page)).s.exam.phase === 'running') await page.evaluate(() => YDS.examGo(1)).catch(() => {}); }
    await page.waitForFunction(() => YDS.__test.getState().exam.phase === 'done');
  });
});

test.describe('Kayıt güvenliği [P0]', () => {
  test('C-MIG-01: Release A kaydı açılır; eski sayaçlar aynen kalır, yeni alanlar boş başlar', async ({ page }) => {
    const fx = fixture().state; await boot(page, fx); const { s } = await get(page);
    for (const k of ['answered', 'correct', 'qHistory', 'wordHistory', 'errors', 'daily']) expect(s[k], k).toEqual(fx[k]);
    expect(s).toMatchObject({ lexHistory: {}, exams: [], exam: null, session: null });
  });
  test('C-BAK-01: tam yedek kelime, plan, deneme ve kalibrasyonu taşır; başka tarayıcıda aynen açılır', async ({ page, browser }) => {
    await boot(page, synthetic().state, { extra: synthetic().extra }); await page.evaluate(() => YDS.startSession()); for (let i = 0; i < 14; i++) await step(page);
    await page.evaluate(() => YDS.startExam('mini')); await page.evaluate(() => YDS.finishExam(true));
    const a = await get(page), file = await page.evaluate(() => YDS.__test.buildExport()); expect(Object.keys(a.s.lexHistory).length).toBeGreaterThan(0);
    const c = await browser.newContext({ baseURL: 'http://127.0.0.1:4173', timezoneId: 'Europe/Istanbul' }), p2 = await c.newPage(); await boot(p2, null);
    const res = await p2.evaluate(f => YDS.__test.applyImportedProgress(f), file); expect(res && res.ok !== false).toBeTruthy(); await reload(p2);
    const b = await get(p2); for (const k of ['lexHistory', 'exams', 'session', 'lexCurrent', 'calib', 'lessonLog', 'answered', 'daily']) expect(b.s[k], k).toEqual(a.s[k]);
    expect(b.r.map(e => e.id).sort()).toEqual(a.r.map(e => e.id).sort()); await c.close();
  });
  test('C-OFF-01: ek modül dosyası yüklenemezse uygulama açılır, kayıt bozulmaz', async ({ page }) => {
    await boot(page, fixture().state); await page.evaluate(() => YDS.startLex('new')); const a = (await readDB(page)).state;
    await page.route(/core1000\.js/, r => r.abort()); await reload(page);
    expect(await page.evaluate(() => YDS.__test.MODULES_OK)).toBe(false); await page.evaluate(() => YDS.startTeacher());
    const b = (await readDB(page)).state; expect(b.lexHistory).toEqual(a.lexHistory); expect(b.answered).toBe(a.answered);
    await page.unroute(/core1000\.js/); await reload(page); expect(await page.evaluate(() => YDS.__test.MODULES_OK)).toBe(true);
  });
  test('C-OFF-02: ağ kesilince uygulama kendi dosyalarından açılır, cevap kaydedilir; ağ gelince güncel sürüm yüklenir', async ({ browser }) => {
    const ctx = await browser.newContext({ baseURL: 'http://127.0.0.1:4173', serviceWorkers: 'allow', timezoneId: 'Europe/Istanbul' }), page = await ctx.newPage();
    await openApp(page); await page.evaluate(() => navigator.serviceWorker.ready); await page.waitForFunction(() => navigator.serviceWorker.controller);
    await ctx.setOffline(true); await reload(page);
    expect(await page.evaluate(() => YDS.__test.MODULES_OK)).toBe(true);
    await page.evaluate(() => { YDS.practiceType('vocabulary'); }); await expect.poll(() => page.evaluate(() => YDS.__test.getState().activity)).toBe('question');
    for (let i = 0; i < 4 && !(await readDB(page)).reviews.length; i++) await step(page);
    expect((await readDB(page)).reviews).toHaveLength(1); await reload(page); expect((await readDB(page)).reviews).toHaveLength(1);
    await ctx.setOffline(false); await ctx.route('**/recovery.html', r => r.fulfill({ contentType: 'text/html', body: '<title>GUNCEL</title>' }));
    await page.goto('/recovery.html'); expect(await page.title()).toBe('GUNCEL'); await ctx.close();
  });
  test('C-RB-01: kurtarma sayfası Release C alanlarını da eksiksiz yedekler', async ({ page, browser }) => {
    await boot(page, fixture().state); await lexAt(page, 'ask'); await step(page); await step(page); await page.evaluate(() => YDS.__test.autoSettled()); const d0 = await readDB(page); expect(Object.keys(d0.state.lexHistory).length).toBeGreaterThan(0);
    await page.goto('/recovery.html'); const file = await page.evaluate(async () => (await window.YDS_RECOVERY).build()); expect(await readDB(page)).toEqual(d0);
    const p2 = await (await browser.newContext({ baseURL: 'http://127.0.0.1:4173', serviceWorkers: 'block' })).newPage(); await openApp(p2);
    expect(await p2.evaluate(f => YDS.__test.applyImportedProgress(f, { confirmFn: () => true }), file)).toMatchObject({ ok: true });
    const d2 = await readDB(p2); expect(d2.state.lexHistory).toEqual(d0.state.lexHistory); expect(d2.reviews.length).toBe(d0.reviews.length); await p2.context().close();
  });
  test('C-FEED-01: yayın kapısı hatalı paketi reddeder, geçerli paketi kabul eder', () => {
    const { validate } = require('../tools/validate-content.js'), src = BANK.questions.find(q => q.qt === 'grammar');
    const q = { ...src, id: 'pack_1', q: src.q.replace(/^/, 'Contrary to several earlier forecasts published in regional newspapers across northern provinces, ') };
    const pack = (x, o = {}) => ({ kind: 'YDS_CONTENT_PACK_V2', packId: 'p', version: '2027.6.1', questions: [x], vocab: [], lessons: [], ...o });
    expect(validate(pack(q))).toEqual([]); expect(validate({ version: '2026.11.22.1', questions: [], vocab: [], lessons: [] })).toEqual([]);
    expect(validate(pack({ ...q, ans: (q.ans + 1) % 5 })).join()).toContain('anahtar'); expect(validate(pack({ ...q, opts: q.opts.slice(0, 4) }))).not.toEqual([]);
    expect(validate(pack({ ...q, q: src.q })).join()).toContain('yineleniyor'); expect(validate(pack(q, { version: '2020.1.1' })).join()).toContain('yeni değil');
  });
  test('C-DATE-01: sınavdan sonra yeni hedef tarih; eski hedef geçmişte, ilerleme aynen', async ({ page }) => {
    await boot(page, fixture().state, { now: '2027-01-18T10:00:00+03:00' }); const a = (await get(page)).s; await page.evaluate(() => YDS.startSession()); expect((await get(page)).s.session.queue.length).toBeGreaterThan(0);
    await page.click('[data-tab="settings"]'); await page.fill('#targetDate', '2027-04-10'); await page.fill('#targetName', 'Yeni sınav'); await page.fill('#targetScoreInput', '85'); await page.evaluate(() => YDS.setTarget());
    const b = (await get(page)).s; expect(b).toMatchObject({ examDate: '2027-04-10', targetScore: 85, answered: a.answered, qHistory: a.qHistory, wordHistory: a.wordHistory });
    expect(b.examHistory.some(h => String(h.examDate).startsWith('2027-01-16'))).toBe(true); expect(await page.evaluate(() => YDS.__test.daysToExam())).toBe(82);
  });
});

test.describe('Ekran', () => {
  for (const width of [360, 1280]) test(`C-UI-01: ${width}px genişlikte hiçbir sekme yatay taşmaz, konsol hatasız`, async ({ page }) => {
    const errs = []; page.on('pageerror', e => errs.push(e.message)); await page.setViewportSize({ width, height: 800 }); await boot(page, fixture().state); await page.evaluate(() => YDS.startSession());
    for (const t of await page.locator('[data-tab]').evaluateAll(a => a.map(x => x.dataset.tab))) { await page.click(`[data-tab="${t}"]`); expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), t).toBeLessThanOrEqual(0); }
    await page.evaluate(() => YDS.practiceType('reading')); expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
    expect(errs).toEqual([]);
  });
});
