// Gerçek kimseye ait olmayan bir "Release A öncesi" ilerleme kaydı üretir: node tests/tools/make-synthetic-progress.js [--check]
// Soru seçimi, sonuçlar, tarihler ve kelimeler tohumlu bir üreteçten gelir; yalnızca kaydın biçimi (schema 1) ve toplamları testlerin beklediği değerlerdir.
"use strict";
const fs = require("fs"), path = require("path"), ROOT = path.join(__dirname, "..", ".."), OUT = path.join(ROOT, "tests", "fixtures", "synthetic_progress_v1.json");
const { stemKey } = require(path.join(ROOT, "tools", "questions", "audit.js"));
const line = fs.readFileSync(path.join(ROOT, "index.html"), "utf8").split("\n").find(l => l.includes("window.YDS_CONTENT="));
const C = JSON.parse(line.slice(line.indexOf("window.YDS_CONTENT=") + 19).replace(/<\/script>.*$/, "").replace(/;\s*$/, ""));
const GENERATED = JSON.parse(fs.readFileSync(path.join(ROOT, "tests", "fixtures", "generated_questions_v1.json"), "utf8")); // eski üretecin kendi şablon çıktısı
let seed = 20261226; const rnd = () => (seed = (Math.imul(seed, 1103515245) + 12345) & 0x7fffffff) / 0x7fffffff;
const shuffle = a => a.map(x => [rnd(), x]).sort((x, y) => x[0] - y[0]).map(x => x[1]);
const addDays = (d, n) => new Date(Date.parse(d + "T00:00:00Z") + n * 864e5).toISOString().slice(0, 10);
const byId = new Map([...C.questions, ...GENERATED].map(q => [q.id, q]));
const cluster = C.questions.filter(q => stemKey(q.q) === stemKey(byId.get("x042").q)).map(q => q.id).filter(id => id !== "x042").slice(0, 7);

// 62 cevap, 53 farklı soru, 8 yanlış.
const twice = ["x042", "x080", "dyn_jxq4of", "dyn_jifega"], fixed = [...twice, ...cluster, "x079", "exp2_0126", "exp2_0083", ...GENERATED.map(q => q.id).filter(id => !twice.includes(id))];
const used = new Set(fixed.map(id => stemKey(byId.get(id).q))), pool = shuffle(C.questions.filter(q => !used.has(stemKey(q.q)) && !/^(x|u2026)/.test(q.id)).map(q => q.id));
const ids = [...fixed]; for (const id of pool) { if (ids.length === 53) break; const k = stemKey(byId.get(id).q); if (!used.has(k)) { used.add(k); ids.push(id); } }
const again = ids.slice(-5), wrongIds = new Set(["exp2_0126", "exp2_0083", ...ids.slice(-13, -7)]);
const first = shuffle(ids), attempts = [...first, ...shuffle([...twice, ...again])].map(id => ({ id }));
const DAYS = [["2026-11-12", 9], ["2026-11-14", 14], ["2026-11-17", 16], ["2026-11-21", 14], ["2026-12-18", 9]];
let at = 0; for (const [day, n] of DAYS) for (let i = 0; i < n; i++) attempts[at++].day = day;
const qHistory = {}, errors = [], daily = {};
for (const a of attempts) {
  const q = byId.get(a.id), ok = !wrongIds.has(a.id), h = qHistory[a.id] ||= { seen: 0, correct: 0, wrong: 0, last: null, nextDue: null, confidenceAvg: 2, topic: q.topic, type: q.type, grammar: q.grammar, stage: 0 };
  h.seen++; h[ok ? "correct" : "wrong"]++; h.stage = ok ? h.stage + 1 : 0; h.last = a.day; h.nextDue = addDays(a.day, [1, 3, 7, 14][h.stage]);
  const d = daily[a.day] ||= { answered: 0, correct: 0, minutes: 0 }; d.answered++; if (ok) d.correct++;
  if (!ok) errors.unshift({ date: a.day, qId: a.id, topic: q.topic, type: q.type, grammar: q.grammar, question: q.q, selected: q.opts[(q.ans + 1) % 5], correct: q.opts[q.ans] });
}
const wordHistory = {}, words = ["harvest", "assess", "evidence", "validate", "reduce", "deteriorate", ...shuffle(C.vocab.map(v => v.word))];
for (const w of words) {
  if (Object.keys(wordHistory).length === 63) break; if (wordHistory[w]) continue;
  const correct = 1 + Math.floor(rnd() * 5), wrong = rnd() < .15 ? 1 : 0, stage = Math.min(5, wrong ? correct - 1 : correct), last = DAYS[Math.floor(rnd() * DAYS.length)][0];
  wordHistory[w] = { stage, exposures: correct + wrong, correct, wrong, nextDue: addDays(last, [1, 3, 7, 14, 21, 30][stage]), last };
}
const answered = attempts.length, correct = attempts.filter(a => !wrongIds.has(a.id)).length;
if (answered !== 62 || correct !== 54 || Object.keys(qHistory).length !== 53 || Object.keys(wordHistory).length !== 63 || errors.length !== 8 || cluster.length !== 7) throw new Error(`beklenen toplamlar tutmadı: ${[answered, correct, Object.keys(qHistory).length, Object.keys(wordHistory).length, errors.length, cluster.length]}`);
const state = { schema: 1, createdAt: "2026-11-10T08:00:00.000Z", updatedAt: "2026-12-18T15:00:00.000Z", targetScore: 80, examDate: "2026-12-19T13:45:00+03:00", resultDate: "2026-12-10", applicationStart: "2026-12-02", applicationEnd: "2026-12-10",
  defaultMinutes: 90, dayMode: "minimum", autoSync: true, scoreResult: null, answered, correct, totalMinutes: 0, qHistory, wordHistory, errors, recentIds: attempts.map(a => a.id), recentTypes: attempts.slice(-12).map(a => byId.get(a.id).type), daily,
  current: { qId: "exp2_0126", phase: "lesson", order: null, selected: null, mode: "Tekrar", confidence: null }, generatedFingerprints: GENERATED.map(q => q.id.slice(4)), generatedQuestions: GENERATED, contentVersion: "2026.11.22.1",
  baseline: { note: "sentetik" }, historicalCheckpoint: { answered: 10, correct: 7 } };
const out = JSON.stringify({ kind: "YDS19_PROGRESS_V1", state }, null, 1) + "\n";
if (process.argv.includes("--check")) { if (fs.readFileSync(OUT, "utf8") !== out) { console.error("synthetic_progress_v1.json güncel değil"); process.exit(1); } }
else fs.writeFileSync(OUT, out);
console.log(`${answered} cevap, ${correct} doğru, ${errors.length} hata`);
