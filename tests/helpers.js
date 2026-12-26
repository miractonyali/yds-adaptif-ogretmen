const fs = require('fs');
const path = require('path');

const FIXTURE_PATH = path.join(__dirname, 'fixtures', 'synthetic_progress_v1.json');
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
  if (!page.__dialogs) { page.__dialogs = true; page.on('dialog', d => d.accept()); }
  // Yayındaki içerik paketleri testlere kendiliğinden kurulmaz; paket testleri kendi bildirimini verir.
  if (!page.__manifest) { page.__manifest = true; await page.route('**/content/manifest.json*', r => r.fulfill({ json: { kind: 'YDS_CONTENT_MANIFEST_V1', packs: [] } })); }
  await page.goto(url);
  await page.waitForFunction(() => window.YDS && window.YDS.__test);
  await page.evaluate(() => window.YDS.__test.init());
}

// v2 store'larını okur; yükseltilmemiş (v1) veritabanında kv/state'e düşer.
async function readDB(page) {
  return page.evaluate(async () => {
    const db = await new Promise((res, rej) => { const r = indexedDB.open('yds19-adaptive-db'); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });
    const names = [...db.objectStoreNames], raw = {};
    await new Promise((res, rej) => {
      const tx = db.transaction(names, 'readonly');
      for (const n of names) { const o = raw[n] = {}, st = tx.objectStore(n); st.getAllKeys().onsuccess = e => { o.keys = e.target.result; }; st.getAll().onsuccess = e => { o.values = e.target.result; }; }
      tx.oncomplete = res; tx.onabort = () => rej(tx.error);
    });
    const get = (n, k) => { const i = raw[n] ? raw[n].keys.indexOf(k) : -1; return i < 0 ? null : raw[n].values[i]; };
    const out = { version: db.version, stores: names, kvState: get('kv', 'state'), state: raw.state ? get('state', 'current') : get('kv', 'state'),
      reviews: raw.reviews ? raw.reviews.values : [], content: raw.content ? raw.content.values : [], backups: raw.backups ? raw.backups.values : [],
      kv: raw.kv ? Object.fromEntries(raw.kv.keys.map((k, i) => [k, raw.kv.values[i]])) : {},
      keys: [...new Set([...(raw.kv ? raw.kv.keys : []), ...(raw.backups ? raw.backups.keys : [])])] };
    db.close();
    out.ls = JSON.parse(localStorage.getItem('yds19-state-backup-v1') || 'null');
    return out;
  });
}

// Belirli bir store'a yazımı bozar. where: 'sync' = put/add hata fırlatır; 'late' = istek başarılı olur, transaction sonra iptal edilir.
function failWrites({ store, where = 'sync' }) {
  for (const m of ['put', 'add']) {
    const orig = IDBObjectStore.prototype[m]; (window.__origWrites = window.__origWrites || {})[m] = window.__origWrites?.[m] || orig;
    IDBObjectStore.prototype[m] = function (...a) {
      if (this.name !== store) return orig.apply(this, a);
      if (where === 'sync') throw new Error('IDB yazma hatası (test)');
      const r = orig.apply(this, a), tx = this.transaction; r.addEventListener('success', () => { try { tx.abort(); } catch (e) {} }); return r;
    };
  }
}
function restoreWrites() { for (const m of ['put', 'add']) if (window.__origWrites) IDBObjectStore.prototype[m] = window.__origWrites[m]; }

const RELEASE_A_SHA = 'f5019742a1e7f5f56c110717f1e552a82fbdf7c7';
// Yayındaki gerçek Release A sayfası (git geçmişinden).
const releaseAHtml = () => require('child_process').execFileSync('git', ['show', `${RELEASE_A_SHA}:index.html`], { cwd: path.join(__dirname, '..'), maxBuffer: 1e8 }).toString();
const synthetic = () => JSON.parse(fs.readFileSync(path.join(__dirname, 'fixtures', 'synthetic_release_a.json'), 'utf8'));

module.exports = { fixture, seed, seededRandom, openApp, readDB, failWrites, restoreWrites, releaseAHtml, synthetic };
