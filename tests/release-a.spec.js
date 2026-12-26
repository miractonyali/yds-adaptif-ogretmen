// Release A — veri doğruluğu testleri. Numaralar RELEASE_A planındaki QA listesine karşılık gelir.
const { test, expect } = require('@playwright/test');
const { fixture, seed, seededRandom, openApp, readDB, failWrites } = require('./helpers');

const NOW = '2026-12-21T12:00:00+03:00';

// Fixture'daki değişmez alanlar: migration öncesi ve sonrası birebir aynı kalmalı.
const INVARIANT_FIELDS = ['schema', 'createdAt', 'answered', 'correct', 'totalMinutes', 'qHistory', 'wordHistory', 'errors',
  'recentIds', 'recentTypes', 'daily', 'current', 'generatedQuestions', 'generatedFingerprints', 'baseline',
  'historicalCheckpoint', 'targetScore', 'dayMode', 'defaultMinutes', 'autoSync'];
// Release B, açık göreve yalnızca bir deneme kimliği ekler; görevin kendisi (soru, aşama, sıra, seçim) aynı kalır.
const field = (st, k) => { if (k !== 'current') return st[k]; const { attemptId, ...rest } = st.current; return rest; };

async function boot(page, state, opts = {}) {
  await page.clock.install({ time: new Date(opts.now || NOW) });
  if (opts.seedRandom !== undefined) await seededRandom(page, opts.seedRandom);
  if (opts.failMigration) await page.addInitScript(() => { window.__YDS_TEST_FAIL_MIGRATION = true; });
  if (opts.failStatePut) await page.addInitScript(`if (location.pathname.endsWith('index.html')) (${failWrites})({ store: 'state' })`);
  await seed(page, state, opts);
  await openApp(page);
}

// Sayfa içinde: belirli bir soruyu aç ve cevapla.
async function answerQ(page, id, correct) {
  return page.evaluate(async ({ id, correct }) => {
    const T = YDS.__test, st = T.getState();
    st.current = { qId: id, phase: 'lesson', order: null, selected: null, mode: null, confidence: null };
    await YDS.showQuestion();
    const q = T.allQuestions().find(x => x.id === id);
    await YDS.answer(correct ? q.ans : (q.ans + 1) % q.opts.length);
    return { ans: q.ans };
  }, { id, correct });
}
const snap = (page, id, words) => page.evaluate(({ id, words }) => {
  const st = YDS.__test.getState();
  return { q: JSON.parse(JSON.stringify(st.qHistory[id] || null)), w: words.map(w => JSON.parse(JSON.stringify(st.wordHistory[w] || null))),
    answered: st.answered, errors: st.errors.length, log: st.reviewLog.length, ev: JSON.parse(JSON.stringify(st.reviewLog[st.reviewLog.length - 1] || null)) };
}, { id, words });
const wordsOf = (page, id) => page.evaluate((id) => { const q = YDS.__test.allQuestions().find(x => x.id === id);
  return [...new Set([...(q.old || []), ...(q.new || []).map(x => Array.isArray(x) ? x[0] : x)].map(w => String(w).toLowerCase()))]; }, id);

// Geçmişi olmayan ve kelime bağlantısı olan bir soru bul.
const freshQuestionWithWords = (page) => page.evaluate(() => {
  const T = YDS.__test, st = T.getState(), ns = new Set(T.getNonSelectable());
  return T.getContent().questions.find(q => !st.qHistory[q.id] && !ns.has(q.id) && ((q.old || []).length + (q.new || []).length) > 0).id;
});

test.describe('A1 — confidence tek review event [P0]', () => {
  test('1: doğru cevap, güven basılmadan → sayaçlar bir kez artar', async ({ page }) => {
    await boot(page, fixture().state);
    const id = await freshQuestionWithWords(page), words = await wordsOf(page, id);
    const before = await snap(page, id, words);
    await answerQ(page, id, true);
    const after = await snap(page, id, words);
    expect(before.q).toBeNull();
    expect(after.q.seen).toBe(1); expect(after.q.correct).toBe(1); expect(after.q.stage).toBe(1);
    expect(after.answered).toBe(before.answered + 1);
    expect(after.log).toBe(before.log + 1);
    expect(after.ev.confidence).toBeNull(); expect(after.ev.qId).toBe(id);
    after.w.forEach((w, i) => expect(w.exposures).toBe((before.w[i]?.exposures || 0) + 1));
  });

  test('2: güven 3 bir kez → sayaç aynı, aralık ×1,25, confCount 1', async ({ page }) => {
    await boot(page, fixture().state);
    const id = await freshQuestionWithWords(page), words = await wordsOf(page, id);
    await answerQ(page, id, true);
    const a = await snap(page, id, words);
    await page.evaluate(() => YDS.setConfidence(3));
    const b = await snap(page, id, words);
    expect(b.q.seen).toBe(a.q.seen); expect(b.q.stage).toBe(a.q.stage); expect(b.q.correct).toBe(a.q.correct);
    expect(a.q.nextDue).toBe('2026-12-24'); // stage1 → 3 gün
    expect(b.q.nextDue).toBe('2026-12-25'); // ceil(3×1,25)=4 gün
    expect(b.q.confCount).toBe(1); expect(b.q.confSum).toBe(3);
    expect(b.log).toBe(a.log); expect(b.ev.confidence).toBe(3);
  });

  test('3: güvene 10 kez basmak sayaç ve stage değiştirmez', async ({ page }) => {
    await boot(page, fixture().state);
    const id = await freshQuestionWithWords(page), words = await wordsOf(page, id);
    await answerQ(page, id, true);
    const a = await snap(page, id, words);
    await page.evaluate(async () => { for (const n of [1, 3, 2, 1, 3, 2, 1, 3, 1, 2]) await YDS.setConfidence(n); });
    const b = await snap(page, id, words);
    for (const k of ['seen', 'correct', 'wrong', 'stage']) expect(b.q[k]).toBe(a.q[k]);
    b.w.forEach((w, i) => { for (const k of ['exposures', 'correct', 'wrong', 'stage']) expect(w[k]).toBe(a.w[i][k]); });
    expect(b.answered).toBe(a.answered); expect(b.log).toBe(a.log);
    expect(b.q.confCount).toBe(1); expect(b.q.confSum).toBe(2); expect(b.ev.confidence).toBe(2);
  });

  test('4: yanlış + güven 3 → wrong +1, stage 0, errors +1 (iki değil)', async ({ page }) => {
    await boot(page, fixture().state);
    const id = await freshQuestionWithWords(page), words = await wordsOf(page, id);
    const before = await snap(page, id, words);
    await answerQ(page, id, false);
    await page.evaluate(() => YDS.setConfidence(3));
    const after = await snap(page, id, words);
    expect(after.q.wrong).toBe(1); expect(after.q.seen).toBe(1); expect(after.q.stage).toBe(0);
    expect(after.errors).toBe(before.errors + 1);
    expect(after.q.nextDue).toBe('2026-12-22');
  });

  test('5: cevap → sayfa yenile → güven: sayaç değişmez', async ({ page }) => {
    await boot(page, fixture().state);
    const id = await freshQuestionWithWords(page), words = await wordsOf(page, id);
    await answerQ(page, id, true);
    const a = await snap(page, id, words);
    await page.reload(); await page.waitForFunction(() => window.YDS && window.YDS.__test); await page.evaluate(() => YDS.__test.init());
    expect(await page.evaluate(() => YDS.__test.getState().current.phase)).toBe('answered');
    await page.evaluate(() => YDS.setConfidence(1));
    const b = await snap(page, id, words);
    for (const k of ['seen', 'correct', 'wrong', 'stage']) expect(b.q[k]).toBe(a.q[k]);
    expect(b.log).toBe(a.log); expect(b.ev.confidence).toBe(1);
  });

  test('6: eski yarım oturum (lesson, event yok) → güven hiçbir sayacı değiştirmez', async ({ page }) => {
    await boot(page, fixture().state);
    const before = await page.evaluate(() => JSON.stringify(YDS.__test.getState().qHistory) + JSON.stringify(YDS.__test.getState().wordHistory));
    await page.evaluate(() => YDS.setConfidence(3));
    const after = await page.evaluate(() => JSON.stringify(YDS.__test.getState().qHistory) + JSON.stringify(YDS.__test.getState().wordHistory));
    expect(after).toBe(before);
    expect(await page.evaluate(() => YDS.__test.getState().current.qId)).toBe('exp2_0126');
  });
});

test.describe('A2 — güvenli import [P0]', () => {
  const stateJSON = (page) => page.evaluate(() => JSON.stringify(YDS.__test.getState()));
  const dbStateJSON = async (page) => JSON.stringify((await readDB(page)).state);

  test('7: geçerli fixture import → invariantlar birebir + preimport yedeği', async ({ page }) => {
    await boot(page, null);
    const fx = fixture();
    const res = await page.evaluate((p) => YDS.__test.applyImportedProgress(p, { confirmFn: () => true }), fx);
    expect(res.ok).toBe(true);
    const db = await readDB(page);
    for (const k of INVARIANT_FIELDS) expect(field(db.state, k), k).toEqual(fx.state[k]);
    expect(db.keys.some(k => String(k).startsWith('backup:preimport:'))).toBe(true);
    expect(db.state.examDate).toBe('2027-01-16');
  });

  test('8: içerik paketi progress olarak seçilirse reddedilir, state değişmez', async ({ page }) => {
    await boot(page, fixture().state);
    const s0 = await stateJSON(page), d0 = await dbStateJSON(page);
    const res = await page.evaluate(() => YDS.__test.applyImportedProgress({ version: '2027.01.01', questions: [], vocab: [], lessons: [] }, { confirmFn: () => true }));
    expect(res.ok).toBe(false); expect(res.errors[0]).toContain('içerik paketi');
    expect(await stateJSON(page)).toBe(s0); expect(await dbStateJSON(page)).toBe(d0);
  });

  test('9: bozuk / eksik / hatalı dosyalar reddedilir', async ({ page }) => {
    await boot(page, fixture().state);
    const s0 = await stateJSON(page);
    const fx = fixture();
    const bad = [
      {}, [], null, 'metin',
      { ...fx, kind: 'BASKA' },
      { kind: fx.kind },
      { kind: fx.kind, state: { ...fx.state, schema: 99 } },
      { kind: fx.kind, state: { ...fx.state, qHistory: [] } },
      { kind: fx.kind, state: { ...fx.state, correct: 99, answered: 10 } },
      { kind: fx.kind, state: { ...fx.state, wordHistory: { x: { stage: 1 } } } },
      { kind: fx.kind, state: { ...fx.state, recentIds: 'x' } },
    ];
    for (const b of bad) {
      const r = await page.evaluate((p) => YDS.__test.applyImportedProgress(p, { confirmFn: () => true }), b);
      expect(r.ok, JSON.stringify(b).slice(0, 80)).toBe(false);
    }
    expect(await stateJSON(page)).toBe(s0);
    // Geçersiz JSON metni: UI yolu, alert ile reddedilir.
    await page.setInputFiles('#restoreInput', { name: 'bozuk.json', mimeType: 'application/json', buffer: Buffer.from('{bozuk') });
    await page.waitForTimeout(300);
    expect(await stateJSON(page)).toBe(s0);
  });

  test('10: yedek yazılamazsa import iptal', async ({ page }) => {
    await boot(page, null);
    await page.evaluate(failWrites, { store: 'backups' });
    const s0 = await stateJSON(page), d0 = await dbStateJSON(page);
    const res = await page.evaluate((p) => YDS.__test.applyImportedProgress(p, { confirmFn: () => true }), fixture());
    expect(res.ok).toBe(false); expect(res.errors[0]).toContain('yedek');
    expect(await stateJSON(page)).toBe(s0); expect(await dbStateJSON(page)).toBe(d0);
  });

  test('11: daha eski dosya uyarı verir; onaylanmazsa değişiklik yok', async ({ page }) => {
    await boot(page, fixture().state);
    const older = fixture(); older.state.updatedAt = '2026-11-01T00:00:00.000Z';
    const s0 = await stateJSON(page);
    const r = await page.evaluate((p) => { let msg = ''; return YDS.__test.applyImportedProgress(p, { confirmFn: (m) => { msg = m; return false; } }).then(x => ({ ...x, msg })); }, older);
    expect(r.ok).toBe(false); expect(r.msg).toContain('ESKİ');
    expect(await stateJSON(page)).toBe(s0);
  });

  test('12: import öncesi yedeği geri yükle → import öncesine birebir dönüş', async ({ page }) => {
    await boot(page, fixture().state);
    const pre = await page.evaluate(() => JSON.parse(JSON.stringify(YDS.__test.getState())));
    const other = fixture(); other.state.answered = 5; other.state.correct = 4; other.state.updatedAt = '2027-01-01T00:00:00.000Z';
    expect((await page.evaluate((p) => YDS.__test.applyImportedProgress(p, { confirmFn: () => true }), other)).ok).toBe(true);
    expect(await page.evaluate(() => YDS.__test.getState().answered)).toBe(5);
    const r = await page.evaluate(() => YDS.restoreLatestBackup('preimport'));
    expect(r.ok).toBe(true);
    const now = await page.evaluate(() => JSON.parse(JSON.stringify(YDS.__test.getState())));
    for (const k of ['updatedAt', 'stateRevision', 'checkpointEpoch']) { delete pre[k]; delete now[k]; } // her geri yükleme yeni bir revision'dır
    expect(now).toEqual(pre);
  });

  test('13: sıfırlama öncesi yedek alınır ve içerik korunur', async ({ page }) => {
    await boot(page, fixture().state);
    await Promise.all([page.waitForNavigation(), page.evaluate(() => YDS.resetAll())]);
    await page.waitForFunction(() => window.YDS && window.YDS.__test); await page.evaluate(() => YDS.__test.init());
    expect(await page.evaluate(() => YDS.__test.getState().answered)).toBe(0);
    const b = await page.evaluate(() => YDS.__test.latestBackup('prereset'));
    expect(b.value.state.answered).toBe(62);
    expect(b.value.state.qHistory).toEqual(fixture().state.qHistory);
  });
});

test.describe('A3 — Jan-16 migration [P0]', () => {
  test('14: fixture açılışı → aktif sınav 16.01.2027, eski hedef history\'de (planned/unknown)', async ({ page }) => {
    await boot(page, fixture().state);
    const st = (await readDB(page)).state;
    expect(st.examDate).toBe('2027-01-16'); expect(st.applicationStart).toBe('2027-01-04'); expect(st.applicationEnd).toBe('2027-01-07');
    expect(st.resultDate).toBe('2027-01-16'); expect(st.targetScore).toBe(80); expect(st.activeExamId).toBe('eyds-2027-1-en');
    expect(st.examHistory).toHaveLength(1);
    expect(st.examHistory[0]).toMatchObject({ id: 'eyds-2026-12-en', status: 'planned/unknown', examDate: '2026-12-19T13:45:00+03:00', scoreResult: null });
    expect(st.migrations).toEqual(['A1-exam-2027-01-16', 'A2-legacy-counters', 'A3-app-version', 'B1-db-v2']);
    expect(st.legacyCutoff).toBeTruthy();
  });

  test('15: migrateA idempotent ve girdiyi değiştirmiyor', async ({ page }) => {
    await boot(page, null);
    const r = await page.evaluate((fx) => { const T = YDS.__test, iso = '2026-12-21T09:00:00.000Z';
      const input = JSON.stringify(fx.state); const m1 = T.migrateA(fx.state, iso); const m2 = T.migrateA(m1, iso); const m3 = T.migrateA(m2, '2030-01-01T00:00:00.000Z');
      return { same12: JSON.stringify(m1) === JSON.stringify(m2), same23: JSON.stringify(m2) === JSON.stringify(m3), untouched: JSON.stringify(fx.state) === input, needs: T.needsMigrationA(m1) }; }, fixture());
    expect(r).toEqual({ same12: true, same23: true, untouched: true, needs: false });
  });

  test('16: phase sınırları examDate\'ten türetiliyor', async ({ page }) => {
    await boot(page, fixture().state);
    // D = sınava kalan gün: ≥21 recalibration, 11–20 development, 5–10 targeted, 1–4 final, 0 exam, <0 post
    const cases = [['2026-12-20', 'recalibration'], ['2026-12-26', 'recalibration'], ['2026-12-27', 'development'], ['2027-01-05', 'development'],
      ['2027-01-06', 'targeted'], ['2027-01-11', 'targeted'], ['2027-01-12', 'final'], ['2027-01-15', 'final'], ['2027-01-16', 'exam'], ['2027-01-17', 'post']];
    for (const [day, expected] of cases) {
      await page.clock.setSystemTime(new Date(day + 'T12:00:00+03:00'));
      expect(await page.evaluate(() => YDS.__test.phase()), day).toBe(expected);
    }
    await page.clock.setSystemTime(new Date('2026-12-20T12:00:00+03:00'));
    expect(await page.evaluate(() => YDS.__test.daysToExam())).toBe(27);
  });

  test('17: dashboard\'da eski tarih metni yok; başvuru uyarısı 04–07 Ocak\'ta', async ({ page }) => {
    await boot(page, fixture().state);
    const txt = await page.textContent('body');
    expect(txt).not.toContain('19 Aralık'); expect(txt).not.toContain('22 Kasım');
    expect(await page.textContent('#countdownBadge')).toContain('16.01.2027');
    expect(await page.textContent('#calendarInfo')).toContain('Başvuru');
    await page.clock.setSystemTime(new Date('2027-01-07T12:00:00+03:00'));
    await page.evaluate(() => YDS.setDayMode(YDS.__test.getState().dayMode));
    expect(await page.textContent('#calendarInfo')).toContain('Başvuru');
    await page.clock.setSystemTime(new Date('2027-01-08T12:00:00+03:00'));
    await page.evaluate(() => YDS.setDayMode(YDS.__test.getState().dayMode));
    expect(await page.textContent('#calendarInfo')).not.toContain('Başvuru');
  });

  test('18: 23:59 / 00:00 Europe/Istanbul gün sınırı', async ({ page }) => {
    await boot(page, fixture().state, { now: '2026-12-21T23:59:30+03:00' });
    const id = await freshQuestionWithWords(page);
    await answerQ(page, id, true);
    await page.evaluate(() => YDS.nextTask());
    await page.clock.setSystemTime(new Date('2026-12-22T00:00:30+03:00'));
    const id2 = await freshQuestionWithWords(page);
    await answerQ(page, id2, true);
    const daily = await page.evaluate(() => YDS.__test.getState().daily);
    expect(daily['2026-12-21'].answered).toBe(1); expect(daily['2026-12-22'].answered).toBe(1);
  });

  test('29: migration öncesi premigration yedeği IDB state ve LS mirror\'ı birebir içerir', async ({ page }) => {
    await boot(page, fixture().state);
    const b = await page.evaluate(() => YDS.__test.latestBackup('premigration'));
    expect(b.key).toMatch(/^backup:premigration:/);
    expect(b.value.idbState).toEqual(fixture().state);
    expect(JSON.parse(b.value.lsMirror)).toEqual(fixture().state);
  });

  test('30: migration exception → DB ve mirror değişmez, uygulama açılır, uyarı görünür', async ({ page }) => {
    await boot(page, fixture().state, { failMigration: true });
    const db = await readDB(page);
    expect(db.state).toEqual(fixture().state);
    expect(db.ls).toEqual(fixture().state);
    expect(await page.isVisible('#sysBanner')).toBe(true);
    expect(await page.evaluate(() => YDS.__test.migrationReport().error)).toContain('başarısız');
    expect(db.keys.some(k => String(k).startsWith('backup:premigration:'))).toBe(true);
  });

  test('31: migration sonrası reload → ikinci history kaydı yok, işaretler DB\'den', async ({ page }) => {
    await boot(page, fixture().state);
    const first = (await readDB(page)).keys.filter(k => String(k).startsWith('backup:premigration:'));
    await page.reload(); await page.waitForFunction(() => window.YDS && window.YDS.__test); await page.evaluate(() => YDS.__test.init());
    const db = await readDB(page);
    expect(db.state.examHistory).toHaveLength(1);
    expect(await page.evaluate(() => YDS.__test.migrationReport().ran)).toBe(false);
    expect(db.keys.filter(k => String(k).startsWith('backup:premigration:'))).toEqual(first);
  });

  test('32: eski scoreResult history\'ye taşınır, aktif null', async ({ page }) => {
    const fx = fixture(); fx.state.scoreResult = 72;
    await boot(page, fx.state);
    const st = (await readDB(page)).state;
    expect(st.examHistory[0].scoreResult).toBe(72); expect(st.examHistory[0].status).toBe('planned/unknown');
    expect(st.scoreResult).toBeNull();
  });
});

test.describe('A4–A5 — stem kimliği, anti-repeat, remediation', () => {
  test('19: gömülü 534 soru → 491 benzersiz stem, 8 çoklu grup, 43 seçilemez kardeş; yeni banka tekrar eklemez', async ({ page }) => {
    await boot(page, fixture().state);
    const r = await page.evaluate(() => { const T = YDS.__test, base = window.YDS_CONTENT.questions, idx = T.buildStemIndex(base);
      const all = T.getContent().questions, allIdx = T.buildStemIndex(all);
      const multi = [...idx.groups.values()].filter(g => g.ids.length > 1);
      const staticIds = new Set(all.map(q => q.id));
      return { n: base.length, added: all.length - base.length, addedUniq: allIdx.groups.size - idx.groups.size, uniq: idx.groups.size, multi: multi.length, dupRecords: multi.reduce((a, g) => a + g.ids.length, 0),
        ns: T.getNonSelectable().filter(id => staticIds.has(id)).length }; });
    expect(r).toEqual({ n: 534, added: 820, addedUniq: 820, uniq: 491, multi: 8, dupRecords: 51, ns: 43 });
  });

  test('20: current seçilemez bir kardeş olsa bile açılır ve cevaplanır', async ({ page }) => {
    await boot(page, fixture().state);
    const ns = await page.evaluate(() => YDS.__test.getNonSelectable());
    expect(ns).toContain('x008'); // x080 ile aynı stem
    const before = await page.evaluate(() => YDS.__test.getState().qHistory.x008?.seen || 0);
    await answerQ(page, 'x008', true);
    expect(await page.evaluate(() => YDS.__test.getState().qHistory.x008.seen)).toBe(before + 1);
    expect(await page.textContent('#questionText')).toContain('Although the evidence was incomplete');
  });

  test('21: 500 görev simülasyonu — stem aralık kuralları (fixture backlog ile)', async ({ page }) => {
    test.setTimeout(240_000);
    await boot(page, fixture().state, { seedRandom: 777 });
    const violations = await page.evaluate(async () => {
      const T = YDS.__test, out = [], seq = [];
      await YDS.nextTask();
      for (let i = 0; i < 500; i++) {
        const q = T.currentQuestion(), key = T.keyOf(q), due = T.dueQuestion(q);
        const last = seq.lastIndexOf(key), gap = last < 0 ? 999 : seq.length - 1 - last;
        if (gap < 10 || (!due && gap < 80) || (due && gap < 20)) out.push({ i, id: q.id, gap, due });
        seq.push(key);
        await YDS.showQuestion(); await YDS.answer(Math.random() < 0.7 ? q.ans : (q.ans + 1) % q.opts.length); await YDS.nextTask();
      }
      return out;
    });
    expect(violations).toEqual([]);
    // Aynı 500 cevap: her cevap tek event, benzersiz kimlik; state içindeki ayna sınırlı
    const db = await readDB(page);
    expect(db.reviews).toHaveLength(500); expect(new Set(db.reviews.map(e => e.id)).size).toBe(500);
    expect(db.state.reviewCount).toBe(500); expect(db.state.reviewLog).toHaveLength(100);
    console.log('500 cevap sonrası state boyutu (karakter):', JSON.stringify(db.state).length);
  });

  test('22+34+35: yanlış sonrası aynı kavram + yeni stem 3–10 görev içinde; aynı stem 10 görev içinde yok', async ({ page }) => {
    await boot(page, fixture().state, { seedRandom: 4242 });
    const r = await page.evaluate(async () => {
      const T = YDS.__test, st = T.getState();
      st.current = { qId: 'exp2_0083', phase: 'lesson', order: null, selected: null, mode: null, confidence: null };
      const q0 = T.currentQuestion(), k0 = T.keyOf(q0), c0 = T.conceptOf(q0).key;
      await YDS.showQuestion(); await YDS.answer((q0.ans + 1) % q0.opts.length); await YDS.nextTask();
      const picks = [];
      for (let i = 1; i <= 10; i++) {
        const q = T.currentQuestion(); picks.push({ i, id: q.id, key: T.keyOf(q), c: T.conceptOf(q).key });
        await YDS.showQuestion(); await YDS.answer(q.ans); await YDS.nextTask();
      }
      const rem = st.remediation.find(x => x.fromQId === 'exp2_0083');
      return { c0, k0, picks, remStatus: rem.status };
    });
    expect(r.c0).toBe('participle:passive_reduced_relative');
    expect(r.picks.some(p => p.key === r.k0)).toBe(false);
    const hit = r.picks.find(p => p.c === r.c0 && p.key !== r.k0);
    expect(hit, JSON.stringify(r.picks)).toBeTruthy();
    expect(hit.i).toBeGreaterThanOrEqual(3);
    expect(r.remStatus).toBe('closed');
  });

  test('35b: yanlış stem vadesi gelince bile 20 görev dolmadan gelmez', async ({ page }) => {
    test.setTimeout(120_000);
    await boot(page, fixture().state, { seedRandom: 99 });
    await answerQ(page, 'exp2_0083', false);
    await page.evaluate(() => YDS.nextTask());
    await page.clock.setSystemTime(new Date('2026-12-23T12:00:00+03:00')); // artık vadesi geldi
    const pos = await page.evaluate(async () => {
      const T = YDS.__test, k0 = T.keyOf(T.allQuestions().find(q => q.id === 'exp2_0083')); let first = -1;
      for (let i = 1; i <= 40; i++) { const q = T.currentQuestion(); if (T.keyOf(q) === k0 && first < 0) first = i;
        await YDS.showQuestion(); await YDS.answer(q.ans); await YDS.nextTask(); }
      return first;
    });
    expect(pos === -1 || pos >= 20, `ilk tekrar: ${pos}`).toBe(true);
  });

  test('33: consistent with yanlışından sonra attribute to sorusu remediation sayılmaz', async ({ page }) => {
    await boot(page, fixture().state);
    await answerQ(page, 'exp2_0126', false);
    await page.evaluate(() => YDS.nextTask());
    await answerQ(page, 'x079', true);
    const r = await page.evaluate(() => { const T = YDS.__test, st = T.getState(); const rem = st.remediation.find(x => x.fromQId === 'exp2_0126');
      return { rem, cx: T.conceptOf(T.allQuestions().find(q => q.id === 'x079')).key }; });
    expect(r.rem.conceptKey).toBe('prep:consistent_with'); expect(r.rem.generic).toBe(false);
    expect(r.cx).not.toBe('prep:consistent_with');
    expect(r.rem.status).toBe('open');
  });

  test('23+36: inversion kümesi tek soru gibi; 9 legacy tekrar = 0 bağlam', async ({ page }) => {
    await boot(page, fixture().state);
    const r = await page.evaluate(() => { const T = YDS.__test, q = T.allQuestions().find(x => x.id === 'x042'), k = T.keyOf(q);
      const g = T.getStemIndex().groups.get(k);
      return { ids: g.ids.length, ns: g.ids.filter(id => T.getNonSelectable().includes(id)).length, exp: T.selectionExposure(k), ev: T.stemEvidence(k), solid: T.isSolid(T.stemEvidence(k)) }; });
    expect(r.ids).toBe(9); expect(r.ns).toBe(8);
    expect(r.exp.seen).toBe(9);
    expect(r.ev.distinctContexts).toBe(0); expect(r.ev.successes).toBe(0); expect(r.solid).toBe(false);
    // Bu kümenin gömülü cevap anahtarı yanlış ("did the researchers" boşluğa sığmaz): geçmiş sayaçları durur, küme artık seçilmez.
    expect(await page.evaluate(() => { const T = YDS.__test; return [T.isEvidence({ qId: 'x042', qualityStatus: 'ok' }), T.selectableQuestions().some(q => /^Only after additional evidence/.test(q.q))]; })).toEqual([false, false]);
    // Cevaplanan geçerli bir küme tek bağlam sayılır.
    const seen0 = await page.evaluate(() => { const T = YDS.__test; return T.selectionExposure(T.keyOf(T.findQuestion('x080'))).seen; });
    await answerQ(page, 'x080', true);
    const r2 = await page.evaluate(() => { const T = YDS.__test, k = T.keyOf(T.findQuestion('x080')); return { exp: T.selectionExposure(k), ev: T.stemEvidence(k) }; });
    expect(r2.exp.seen).toBe(seen0 + 1); expect(r2.ev.distinctContexts).toBe(1); expect(r2.ev.successes).toBe(1);
    // Legacy kelime sayaçları da kanıt sayılmaz
    expect(await page.evaluate(() => YDS.__test.wordEvidence('harvest').successes)).toBe(0);
  });

  test('24: statik bir stem\'i kopyalayan her dinamik stem denetimde listeli; çelişen cevaplar FAIL', async ({ page }) => {
    await boot(page, null);
    const dups = await page.evaluate(() => { const T = YDS.__test, idx = T.buildStemIndex(T.getContent().questions);
      return T.expandVariantFamilies().filter(it => idx.groups.has(T.stemKeyOfText(it.q))).map(it => { const ids = idx.groups.get(T.stemKeyOfText(it.q)).ids;
        const sq = T.getContent().questions.find(q => q.id === ids[0]); return { fs: `${it.family}/${it.stem}`, ids: ids.join(','), conflict: sq.opts[sq.ans] !== it.opts[it.ans] }; }); });
    const md = require('fs').readFileSync(require('path').join(__dirname, '..', 'docs', 'DYNAMIC_VARIANT_AUDIT.md'), 'utf8');
    for (const d of dups) {
      expect(md, d.fs).toContain(`| ${d.fs} → ${d.ids} |`);
      if (d.conflict) { const row = md.split('\n').find(l => new RegExp(`^\\|\\s*${d.fs.split('/')[0]}\\s*\\|\\s*${d.fs.split('/')[1]}\\s*\\|`).test(l)); expect(row, d.fs).toContain('| FAIL |'); }
    }
    expect(dups.length).toBe(10);
  });

  test('25: while / during = during / while', async ({ page }) => {
    await boot(page, null);
    expect(await page.evaluate(() => [YDS.__test.grammarKeyOf('while / during'), YDS.__test.grammarKeyOf('during / while')])).toEqual(['during / while', 'during / while']);
  });

  test('38: yapay hash çakışmasında farklı stemler ayrı kalır', async ({ page }) => {
    await boot(page, null);
    const n = await page.evaluate(() => YDS.__test.buildStemIndex([{ id: 'a', q: 'Alpha ______ beta.' }, { id: 'b', q: 'Gamma ______ delta.' }, { id: 'c', q: 'alpha ___ BETA' }], () => 'same').groups.size);
    expect(n).toBe(2);
  });
});

test.describe('A6–A7 — backlog freni ve sürümler', () => {
  test('39: fixture minimum modda review-recovery; due azalınca normal', async ({ page }) => {
    await boot(page, fixture().state);
    expect(await page.evaluate(() => YDS.__test.backlogState())).toMatchObject({ cap: 12, level: 'recovery' });
    expect(await page.evaluate(() => YDS.__test.modeMix())).toEqual({ review: 80, new: 0, mixed: 20 });
    const r = await page.evaluate(() => { const T = YDS.__test, st = T.getState(), idx = T.getStemIndex(), ok = new Set(T.selectableQuestions().map(q => q.id)); let kept = 0;
      for (const [id, h] of Object.entries(st.qHistory)) {
        const g = idx.groups.get(T.keyOf(T.allQuestions().find(q => q.id === id)));
        if (g.ids.length === 1 && ok.has(id) && kept < 15) { h.nextDue = '2026-12-20'; kept++; } else h.nextDue = '2027-02-01';
      }
      return { bl: T.backlogState(), mix: T.modeMix() }; });
    expect(r.bl.due).toBe(15); expect(r.bl.level).toBe('normal');
    expect(r.mix).toEqual({ review: 45, new: 30, mixed: 25 });
  });

  test('37: appVersion yeni, contentVersion değişmedi', async ({ page }) => {
    await boot(page, fixture().state);
    const st = (await readDB(page)).state;
    expect(st.appVersion).toBe('2026.12.25.C');
    expect(st.contentVersion).toBe('2026.11.22.2'); // K1: eski feed'in .1 düşürmesi düzeltildi
    expect(await page.evaluate(() => YDS.__test.getContent().version)).toBe('2026.11.22.2');
    expect(await page.textContent('#appVersionInfo')).toContain('2026.12.25.C');
  });
});

test.describe('Genel [P0]', () => {
  test('26: sentetik kayıt → aç → export eşdeğeri: invariant alanlar birebir', async ({ page }) => {
    await boot(page, fixture().state);
    const fx = fixture().state, db = await readDB(page);
    expect(db.version).toBe(2); expect(db.stores).toEqual(['backups', 'content', 'kv', 'reviews', 'state']);
    expect(db.kvState).toEqual(fx); // v1 kaydı olduğu gibi duruyor
    for (const k of INVARIANT_FIELDS) expect(field(db.state, k), k).toEqual(fx[k]);
    // Uygulama aynı yarım oturumu açıyor
    await page.click('nav button[data-tab="teacher"]');
    expect(await page.isVisible('#lessonPane')).toBe(true);
    expect(await page.evaluate(() => YDS.__test.getState().current.qId)).toBe('exp2_0126');
    // Export dosyası
    const [dl] = await Promise.all([page.waitForEvent('download'), page.evaluate(() => YDS.exportProgress())]);
    const exported = JSON.parse(require('fs').readFileSync(await dl.path(), 'utf8'));
    expect(exported.kind).toBe('YDS19_PROGRESS_V2');
    for (const k of INVARIANT_FIELDS) expect(field(exported.state, k), k).toEqual(fx[k]);
  });

  // 27 (rollback): v2 veritabanı eski kodla açılamaz; yerini release-b.spec.js içindeki B-RB testleri aldı.

  test('28: IDB ve LS mirror aynı updatedAt', async ({ page }) => {
    await boot(page, fixture().state);
    const db = await readDB(page);
    expect(db.ls.updatedAt).toBe(db.state.updatedAt);
    expect(db.ls).toEqual(db.state);
  });
});

// ---------------- PR 1 review düzeltmeleri ----------------
const fs = require('fs');
const path = require('path');

const tripleSnapshot = async (page) => ({ mem: await page.evaluate(() => JSON.parse(JSON.stringify(YDS.__test.getState()))), db: await readDB(page) });
const failStatePutNow = page => page.evaluate(failWrites, { store: 'state' });

test.describe('Blocker 1 — atomik state overwrite [P0]', () => {
  test('B1-1: migration sırasında state put başarısız → RAM, DB, mirror eski; yedek ve uyarı var; uygulama kullanılabilir', async ({ page }) => {
    await boot(page, fixture().state, { failStatePut: true });
    const fx = fixture().state;
    const db = await readDB(page);
    const mem = await page.evaluate(() => JSON.parse(JSON.stringify(YDS.__test.getState())));
    const backup = { value: Object.entries(db.kv).find(([k]) => k.startsWith('backup:premigration:'))[1] };
    expect(db.state).toEqual(fx);
    expect(db.ls).toEqual(fx);
    expect(backup.value.idbState).toEqual(fx);
    expect(mem).toEqual(backup.value.stateBefore);       // RAM'deki state migration öncesi nesne
    expect(mem.examDate).toBe(fx.examDate); expect(mem.migrations).toEqual([]);
    for (const k of INVARIANT_FIELDS) expect(field(mem, k), k).toEqual(fx[k]);
    expect(await page.isVisible('#sysBanner')).toBe(true);
    expect(await page.textContent('#sysBanner')).toContain('yazılamadı');
    expect(await page.evaluate(() => YDS.__test.migrationReport().ran)).toBe(false);
    // Uygulama kullanılabilir: dashboard çizili, öğretmen sekmesi aynı yarım oturumu açıyor
    expect((await page.textContent('#countdownBadge')).length).toBeGreaterThan(5);
    await page.click('nav button[data-tab="teacher"]');
    expect(await page.isVisible('#lessonPane')).toBe(true);
    expect(await page.evaluate(() => YDS.__test.currentQuestion().id)).toBe('exp2_0126');
  });

  test('B1-2: import sırasında state put başarısız → RAM, DB, mirror değişmez', async ({ page }) => {
    await boot(page, fixture().state);
    const before = await tripleSnapshot(page);
    await failStatePutNow(page);
    const other = fixture(); other.state.answered = 5; other.state.correct = 4;
    const r = await page.evaluate((p) => YDS.__test.applyImportedProgress(p, { confirmFn: () => true }), other);
    expect(r.ok).toBe(false); expect(r.errors[0]).toContain('yazılamadı');
    const after = await tripleSnapshot(page);
    expect(after.mem).toEqual(before.mem);
    expect(after.db.state).toEqual(before.db.state);
    expect(after.db.ls).toEqual(before.db.ls);
    expect(after.db.keys.some(k => String(k).startsWith('backup:preimport:'))).toBe(true); // yedek yine de alındı
  });

  test('B1-3: restore sırasında state put başarısız → mevcut state değişmez', async ({ page }) => {
    await boot(page, fixture().state);
    const before = await tripleSnapshot(page);
    await failStatePutNow(page);
    const r = await page.evaluate(() => YDS.restoreLatestBackup('premigration'));
    expect(r.ok).toBe(false);
    const after = await tripleSnapshot(page);
    expect(after.mem).toEqual(before.mem);
    expect(after.db.state).toEqual(before.db.state);
    expect(after.db.ls).toEqual(before.db.ls);
    expect(await page.textContent('#backupStatus')).toContain('yazılamadı');
  });

  test('B1-4: sıfırlama sırasında state put başarısız → mevcut state değişmez, sayfa yenilenmez', async ({ page }) => {
    await boot(page, fixture().state);
    const before = await tripleSnapshot(page);
    await failStatePutNow(page);
    await page.evaluate(() => YDS.resetAll());
    const after = await tripleSnapshot(page);
    expect(after.mem).toEqual(before.mem);
    expect(after.db.state).toEqual(before.db.state);
    expect(after.mem.answered).toBe(62);
  });

  test('B1-5: localStorage mirror yazılamazsa IDB kazanır, state güncellenir, uyarı gösterilir', async ({ page }) => {
    await boot(page, fixture().state);
    await page.evaluate(() => { const orig = Storage.prototype.setItem; Storage.prototype.setItem = function (k, v) { if (k === 'yds19-state-backup-v1') throw new Error('quota (test)'); return orig.call(this, k, v); }; });
    const r = await page.evaluate(async () => { const T = YDS.__test, c = JSON.parse(JSON.stringify(T.getState())); c.defaultMinutes = 120; return T.commitCheckpoint({ state: c, reviews: [] }); });
    expect(r).toEqual({ ok: true, mirrorOk: false });
    const db = await readDB(page);
    expect(db.state.defaultMinutes).toBe(120);
    expect(await page.evaluate(() => YDS.__test.getState().defaultMinutes)).toBe(120);
    expect(db.ls.defaultMinutes).toBe(90);
    expect(await page.textContent('#sysBanner')).toContain('localStorage');
  });

  test('B1-6: commitCheckpoint başarısızken global state nesnesi değişmez ve hata fırlatır', async ({ page }) => {
    await boot(page, fixture().state);
    await failStatePutNow(page);
    const r = await page.evaluate(async () => { const T = YDS.__test, ref = T.getState(), c = JSON.parse(JSON.stringify(ref)); c.answered = 0;
      let threw = false; try { await T.commitCheckpoint({ state: c, reviews: [] }); } catch (e) { threw = true; }
      return { threw, same: T.getState() === ref, answered: T.getState().answered }; });
    expect(r).toEqual({ threw: true, same: true, answered: 62 });
  });
});

test.describe('Blocker 2 — dinamik üretim kapalı [P0]', () => {
  test('B2-1: bayrak kapalı, generateVariant null, 200 görevde yeni dinamik soru yok ve dinamik soru seçilmiyor', async ({ page }) => {
    test.setTimeout(180_000);
    await boot(page, fixture().state, { seedRandom: 2024 });
    const r = await page.evaluate(async () => {
      const T = YDS.__test, st = T.getState();
      const before = JSON.stringify(st.generatedQuestions), fps = JSON.stringify(st.generatedFingerprints);
      const gv = T.generateVariant();
      const picked = [];
      await YDS.nextTask();
      for (let i = 0; i < 200; i++) {
        const q = T.currentQuestion(); picked.push(q.id);
        await YDS.showQuestion(); await YDS.answer(Math.random() < 0.5 ? q.ans : (q.ans + 1) % q.opts.length); await YDS.nextTask();
      }
      return { flag: T.DYNAMIC_GENERATION_ENABLED, gv, sameGen: JSON.stringify(st.generatedQuestions) === before, sameFp: JSON.stringify(st.generatedFingerprints) === fps,
        dynPicked: picked.filter(id => id.startsWith('dyn_')), dynSelectable: T.selectableQuestions().filter(q => q.id.startsWith('dyn_')).length,
        wrongs: st.remediation.length };
    });
    expect(r.flag).toBe(false); expect(r.gv).toBeNull();
    expect(r.sameGen).toBe(true); expect(r.sameFp).toBe(true);
    expect(r.dynPicked).toEqual([]); expect(r.dynSelectable).toBe(0);
    expect(r.wrongs).toBeGreaterThan(30); // yanlışlar remediation üretti ama hiçbiri dinamik soru üretmedi
  });

  test('B2-2: current mevcut bir dinamik soruysa görüntülenir ve tamamlanır; generatedQuestions korunur', async ({ page }) => {
    await boot(page, fixture().state);
    const r = await page.evaluate(async () => {
      const T = YDS.__test, st = T.getState(), n = st.generatedQuestions.length, seen = st.qHistory.dyn_jxq4of.seen;
      st.current = { qId: 'dyn_jxq4of', phase: 'question', order: [0, 1, 2, 3, 4], selected: null, mode: 'Tekrar', confidence: null };
      await T.save();
      return { n, seen };
    });
    await page.reload(); await page.waitForFunction(() => window.YDS && window.YDS.__test); await page.evaluate(() => YDS.__test.init());
    await page.click('nav button[data-tab="teacher"]');
    expect(await page.textContent('#questionText')).toContain('renewable energy is becoming cheaper');
    await page.click('#choices button >> nth=3');
    await page.waitForFunction(() => YDS.__test.getState().current.phase === 'answered');
    const after = await page.evaluate(() => { const st = YDS.__test.getState(); return { n: st.generatedQuestions.length, seen: st.qHistory.dyn_jxq4of.seen, phase: st.current.phase }; });
    expect(after).toEqual({ n: r.n, seen: r.seen + 1, phase: 'answered' });
  });

  test('B2-3: uygun statik soru yoksa remediation needsContent:true; varsa false', async ({ page }) => {
    await boot(page, fixture().state);
    const ids = await page.evaluate(() => { const T = YDS.__test, sel = T.selectableQuestions();
      const byConcept = new Map(); for (const q of sel) { const c = T.conceptOf(q); if (c.generic) continue; const k = c.key; if (!byConcept.has(k)) byConcept.set(k, new Set()); byConcept.get(k).add(T.keyOf(q)); }
      const lonely = sel.find(q => { const c = T.conceptOf(q); return !c.generic && byConcept.get(c.key).size === 1 && !T.targetLexIdsOf(q).length; });
      const generic = sel.find(q => T.conceptOf(q).generic && !T.targetLexIdsOf(q).length);
      return { lonely: lonely && lonely.id, generic: generic.id }; });
    expect(ids.lonely).toBeTruthy();
    for (const id of [ids.lonely, ids.generic]) { await answerQ(page, id, false); await page.evaluate(() => YDS.nextTask()); }
    await answerQ(page, 'exp2_0083', false);
    const rems = await page.evaluate(() => YDS.__test.getState().remediation.map(r => [r.fromQId, r.needsContent]));
    expect(rems).toEqual([[ids.lonely, true], [ids.generic, true], ['exp2_0083', false]]);
  });

  test('B2-4: yapısal doğrulayıcı — 40 dinamik stem yapısal olarak geçerli, stem kimlikleri benzersiz', async ({ page }) => {
    await boot(page, null);
    const r = await page.evaluate(() => { const T = YDS.__test, items = T.expandVariantFamilies();
      const errs = items.map(it => [`${it.family}/${it.stem}`, T.validateQuestionStructure(it)]).filter(x => x[1].length);
      const keys = new Set(items.map(it => T.stemKeyOfText(it.q)));
      const bad = T.validateQuestionStructure({ q: '', opts: ['a', 'a', 'b'], ans: 7, opts_tr: [], why: [] });
      const staticErrs = T.getContent().questions.map(q => [q.id, T.validateQuestionStructure(q)]).filter(x => x[1].length);
      return { n: items.length, errs, uniq: keys.size, bad, staticErrs: staticErrs.length }; });
    expect(r.n).toBe(40); expect(r.errs).toEqual([]); expect(r.uniq).toBe(40);
    expect(r.bad.length).toBeGreaterThanOrEqual(5);
    console.log('static structural errors:', r.staticErrs);
  });

  test('B2-5: denetim kapısı — DYNAMIC_VARIANT_AUDIT.md her stem\'i kapsıyor; FAIL varken üretim kapalı', async ({ page }) => {
    await boot(page, null);
    const md = fs.readFileSync(path.join(__dirname, '..', 'docs', 'DYNAMIC_VARIANT_AUDIT.md'), 'utf8');
    const rows = md.split('\n').filter(l => /^\|\s*\d+\s*\|\s*\d+\s*\|/.test(l)).map(l => l.split('|').map(x => x.trim()));
    const verdicts = rows.map(c => c[c.length - 2]);
    const r = await page.evaluate(() => ({ n: YDS.__test.expandVariantFamilies().length, flag: YDS.__test.DYNAMIC_GENERATION_ENABLED,
      ids: YDS.__test.expandVariantFamilies().map(it => `${it.family}/${it.stem}`) }));
    expect(rows.map(c => `${c[1]}/${c[2]}`).sort()).toEqual(r.ids.sort());
    expect(verdicts.every(v => v === 'PASS' || v === 'FAIL')).toBe(true);
    if (verdicts.includes('FAIL')) expect(r.flag).toBe(false);
  });
});
