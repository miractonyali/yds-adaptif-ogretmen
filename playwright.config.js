// Playwright: uygulamayı yerel statik sunucudan açar ve gerçek tarayıcı IndexedDB'si ile test eder.
// Tüm testler Chromium'da; smoke.spec.js ayrıca Firefox ve WebKit'te çalışır.
const { defineConfig, devices } = require('@playwright/test');
const executablePath = process.env.PW_EXECUTABLE || undefined;
module.exports = defineConfig({
  testDir: './tests',
  timeout: 60_000,
  fullyParallel: true,
  workers: process.env.CI ? 2 : undefined,
  reporter: [['list'], ['json', { outputFile: 'test-results/results.json' }]],
  use: { baseURL: 'http://127.0.0.1:4173', timezoneId: 'Europe/Istanbul',
    serviceWorkers: 'block' /* page.route ile çakışmasın; çevrimdışı testi kendi bağlamında açar */ },
  projects: [
    { name: 'chromium', use: { ...devices['Desktop Chrome'], channel: process.env.PW_CHANNEL || undefined, launchOptions: { executablePath } } },
    { name: 'firefox', testMatch: /smoke\.spec\.js/, use: { ...devices['Desktop Firefox'] } },
    { name: 'webkit', testMatch: /smoke\.spec\.js/, use: { ...devices['Desktop Safari'] } },
  ],
  webServer: {
    command: 'python3 -m http.server 4173 --bind 127.0.0.1',
    url: 'http://127.0.0.1:4173/index.html',
    reuseExistingServer: true,
    timeout: 30_000,
    stderr: 'ignore',
  },
});
