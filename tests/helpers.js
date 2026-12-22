const fs = require('fs');
const path = require('path');

const FIXTURE_PATH = path.join(__dirname, 'fixtures', 'golden_progress_2026-12-20.json');
const fixture = () => JSON.parse(fs.readFileSync(FIXTURE_PATH, 'utf8'));

// Aynı origin üzerinde boş bir sayfa açıp IndexedDB'yi (v1, store "kv") ve localStorage'ı doğrudan tohumlar.
async function seed(page, state, { ls = true, extra = {} } = {}) {
  await page.route('**/__seed', r => r.fulfill({ contentType: 'text/html', body: '<!doctype html><title>seed</title>' }));
  await page.goto('/__seed');
  await page.evaluate(async ({ state, ls, extra }) => {
    await new Promise((res, rej) => { const d = indexedDB.deleteDatabase('yds19-adaptive-db'); d.onsuccess = res; d.onerror = rej; d.onblocked = res; });
    localStorage.clear();
    if (!state) return;
    const db = await new Promise((res, rej) => {
      const r = indexedDB.open('yds19-adaptive-db', 1);
      r.onupgradeneeded = () => r.result.createObjectStore('kv');
      r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error);
    });
    await new Promise((res, rej) => {
      const tx = db.transaction('kv', 'readwrite');
      tx.objectStore('kv').put(state, 'state');
      for (const [k, v] of Object.entries(extra)) tx.objectStore('kv').put(v, k);
      tx.oncomplete = res; tx.onerror = () => rej(tx.error);
    });
    db.close();
    if (ls) localStorage.setItem('yds19-state-backup-v1', JSON.stringify(state));
  }, { state, ls, extra });
}

// Sabit tohumlu Math.random (deterministik seçim simülasyonları için).
async function seededRandom(page, seed = 12345) {
  await page.addInitScript((s) => {
    let a = s >>> 0;
    Math.random = () => { a |= 0; a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  }, seed);
}

async function openApp(page, { url = '/index.html' } = {}) {
  page.on('dialog', d => d.accept());
  await page.goto(url);
  await page.waitForFunction(() => window.YDS && window.YDS.__test);
  await page.evaluate(() => window.YDS.__test.init());
}

async function readDB(page) {
  return page.evaluate(async () => {
    const db = await new Promise((res, rej) => { const r = indexedDB.open('yds19-adaptive-db'); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });
    const out = { version: db.version, stores: [...db.objectStoreNames], keys: [], state: null };
    await new Promise((res) => {
      const tx = db.transaction('kv', 'readonly'); const st = tx.objectStore('kv');
      st.getAllKeys().onsuccess = e => { out.keys = e.target.result; };
      st.get('state').onsuccess = e => { out.state = e.target.result; };
      tx.oncomplete = res;
    });
    db.close();
    out.ls = JSON.parse(localStorage.getItem('yds19-state-backup-v1') || 'null');
    return out;
  });
}

module.exports = { fixture, seed, seededRandom, openApp, readDB };
