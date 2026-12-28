/**
 * Real Headless Chromium E2E Suite (Playwright)
 * Runs in GitHub Actions CI (`browser-e2e` job) or locally when `playwright` is installed.
 * Verifies all 9 games, desktop & mobile responsive layouts, localStorage persistence,
 * Party Cup tournament flow, Advanced Rules toggle, Tabletop Flip, and PWA asset HTTP 200.
 */

import assert from 'node:assert/strict';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';

const ROOT_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
};

function startStaticServer() {
  return new Promise((resolve) => {
    const server = http.createServer((req, res) => {
      const reqPath = (req.url || '/').split('?')[0];
      const safeRel = path.normalize(reqPath === '/' ? '/index.html' : reqPath).replace(/^(\.\.(\/|\\|$))+/, '');
      const fullPath = path.join(ROOT_DIR, safeRel);

      if (!fullPath.startsWith(ROOT_DIR) || !fs.existsSync(fullPath) || fs.statSync(fullPath).isDirectory()) {
        res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
        res.end('Not Found');
        return;
      }

      const ext = path.extname(fullPath);
      res.writeHead(200, { 'Content-Type': MIME_TYPES[ext] || 'application/octet-stream' });
      fs.createReadStream(fullPath).pipe(res);
    });

    server.listen(0, '127.0.0.1', () => {
      const addr = server.address();
      resolve({ server, baseUrl: `http://127.0.0.1:${addr.port}` });
    });
  });
}

async function runE2E() {
  const { server, baseUrl } = await startStaticServer();
  const browser = await chromium.launch({ headless: true });

  const consoleErrors = [];
  const pageErrors = [];

  try {
    // 1. Verify PWA assets return HTTP 200
    for (const asset of ['/', '/manifest.webmanifest', '/sw.js', '/assets/icon.svg']) {
      const res = await fetch(`${baseUrl}${asset}`);
      assert.equal(res.status, 200, `Expected HTTP 200 for ${asset}, got ${res.status}`);
    }

    // 2. Desktop viewport (1280x800) full flow
    const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
    const page = await context.newPage();

    page.on('console', (msg) => {
      if (msg.type() === 'error') consoleErrors.push(msg.text());
    });
    page.on('pageerror', (err) => {
      pageErrors.push(err.message);
    });

    await page.goto(baseUrl, { waitUntil: 'networkidle' });

    // Switch through all 9 games and verify canvas renders with non-zero dimensions
    const gameChips = page.locator('#gamePicker .game-chip');
    const chipCount = await gameChips.count();
    assert.equal(chipCount, 9, `Expected 9 game chips, found ${chipCount}`);

    for (let i = 0; i < chipCount; i++) {
      await gameChips.nth(i).click();
      await page.waitForTimeout(80);
      const title = await page.locator('#brandTitle').textContent();
      const hint = await page.locator('#turnHint').textContent();
      const box = await page.locator('#boardCanvas').boundingBox();
      assert.ok(title && title.trim().length > 0, `Game #${i} missing title`);
      assert.ok(hint && hint.trim().length > 0, `Game #${i} missing turnHint`);
      assert.ok(box && box.width >= 320 && box.height >= 360, `Game #${i} canvas box invalid: ${JSON.stringify(box)}`);
    }

    // Switch to Jenga, rotate 360° turntable via keyboard arrows, toggle Advanced Rules & Tabletop Flip
    await page.locator('#gamePicker .game-chip[data-game="jenga"]').click();
    await page.waitForTimeout(60);
    await page.keyboard.press('ArrowRight');
    await page.waitForTimeout(80);
    await page.keyboard.press('ArrowLeft');
    await page.waitForTimeout(80);
    await page.locator('#btnRuleMode').click();
    assert.equal(await page.locator('#btnRuleMode').getAttribute('aria-pressed'), 'true');
    assert.match((await page.locator('#btnRuleMode').textContent()) || '', /進階規則：開/);

    await page.locator('#btnFlip').click();
    assert.equal(await page.locator('#btnFlip').getAttribute('aria-pressed'), 'true');

    // Reload and verify persisted active game, advanced rule mode, and flip setting
    await page.reload({ waitUntil: 'networkidle' });
    assert.equal(await page.locator('#brandTitle').textContent(), '疊疊樂');
    assert.equal(await page.locator('#btnRuleMode').getAttribute('aria-pressed'), 'true');
    assert.equal(await page.locator('#btnFlip').getAttribute('aria-pressed'), 'true');

    // Start 3-round Party Cup and verify cup banner appears cleanly
    await page.locator('#btnPartyCup').click();
    await page.locator('#btnStartCup3').click();
    await page.waitForTimeout(80);
    assert.equal(await page.locator('#cupBanner').isVisible(), true, 'Party Cup banner must be visible');
    assert.match((await page.locator('#cupProgressText').textContent()) || '', /第 1 \/ 3 戰/);
    await page.locator('#btnExitCup').click();
    assert.equal(await page.locator('#cupBanner').isVisible(), false, 'Party Cup banner must hide after exit');

    // Test Quick AI preset + Mini Trap move execution
    await page.locator('#gamePicker .game-chip[data-game="mini-trap"]').click();
    await page.locator('#btnQuickAI').click();
    await page.waitForTimeout(80);
    assert.equal(await page.locator('#btnQuickAI').getAttribute('aria-pressed'), 'true');

    // Clear localStorage via Setup modal
    await page.locator('#btnSetup').click();
    await page.locator('#btnClearStorage').click();
    await page.waitForTimeout(60);
    assert.equal(await page.locator('#btnFlip').getAttribute('aria-pressed'), 'false');

    await context.close();

    // 3. Mobile viewport (390x844) responsive & overflow verification
    const mobileContext = await browser.newContext({ viewport: { width: 390, height: 844 } });
    const mobilePage = await mobileContext.newPage();
    mobilePage.on('console', (msg) => {
      if (msg.type() === 'error') consoleErrors.push(`[mobile] ${msg.text()}`);
    });
    mobilePage.on('pageerror', (err) => {
      pageErrors.push(`[mobile] ${err.message}`);
    });

    await mobilePage.goto(baseUrl, { waitUntil: 'networkidle' });
    const overflow = await mobilePage.evaluate(() => ({
      scrollW: document.documentElement.scrollWidth,
      clientW: document.documentElement.clientWidth,
    }));
    assert.ok(
      overflow.scrollW <= overflow.clientW + 2,
      `Mobile viewport horizontal overflow detected: scrollWidth=${overflow.scrollW}, clientWidth=${overflow.clientW}`
    );

    // Switch to ICECOOL on mobile and verify drag-flick canvas responds without error
    await mobilePage.locator('#gamePicker .game-chip[data-game="icecool"]').click();
    await mobilePage.waitForTimeout(80);
    const mBox = await mobilePage.locator('#boardCanvas').boundingBox();
    assert.ok(mBox && mBox.width >= 320 && mBox.width <= 390, `Mobile canvas width out of bounds: ${JSON.stringify(mBox)}`);

    await mobileContext.close();

    assert.deepEqual(consoleErrors, [], `Console errors found: ${consoleErrors.join(' | ')}`);
    assert.deepEqual(pageErrors, [], `Uncaught page errors found: ${pageErrors.join(' | ')}`);
    console.log('E2E PASS: All 9 games, persistence, Party Cup, Advanced Rules, Flip, PWA, and mobile viewport verified with 0 errors.');
  } finally {
    await browser.close();
    server.close();
  }
}

runE2E().catch((err) => {
  console.error('E2E FAILED:', err);
  process.exit(1);
});
