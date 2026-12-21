// End-to-end check in a real (headless) browser with touch emulation.
// Run `npm run build && npm run preview` first, then `npm run e2e`.
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { chromium } = require('playwright');

const BASE = process.env.JH_URL || 'http://localhost:4173/';
const GL = ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'];
const errors = [];
let failed = 0;
const check = (ok, what) => { console.log((ok ? 'PASS ' : 'FAIL ') + what); if (!ok) failed++; };
const watch = (page, name) => {
  page.on('pageerror', e => errors.push(`${name}: ${e.message}`));
  page.on('console', m => { if (m.type() === 'error') errors.push(`${name}: ${m.text()}`); });
};
const me = (page) => page.evaluate(() => { const j = window.__jh; const p = j.world.players.get(j.game.localId); return { x: p.pos.x, y: p.pos.y, z: p.pos.z, hearts: p.hearts, mode: p.mode, players: j.world.players.size }; });

const browser = await chromium.launch({ args: GL });
try {
  // ---------- (a) solo, driven by touches
  {
    const ctx = await browser.newContext({ viewport: { width: 844, height: 390 }, hasTouch: true, isMobile: true });
    const page = await ctx.newPage(); watch(page, 'solo');
    await page.goto(BASE + '?debug=1');
    await page.getByText('Play Alone').tap();
    check(await page.locator('.level-card').count() >= 4, 'the map shows at least 4 lands');
    check(await page.locator('.level-card').nth(1).isDisabled(), 'land 2 is locked until land 1 is won');
    await page.locator('.level-card').first().tap();
    await page.waitForFunction(() => window.__jh?.game && window.__jh.world.players.size === 1);
    check(await page.locator('.story-text').isVisible(), 'the opening story shows first');
    check(!(await page.locator('[data-btn="hop"]').isVisible()), 'and the controls wait until it is done');
    await page.getByText('Next').tap(); await page.getByText('Skip').tap();
    await page.waitForTimeout(600);
    const start = await me(page);
    const cdp = await ctx.newCDPSession(page);
    const touch = (type, pts) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: pts });
    await touch('touchStart', [{ x: 120, y: 300, id: 1 }]);
    await touch('touchMove', [{ x: 120, y: 230, id: 1 }]);
    await page.waitForTimeout(3000);
    const moved = await me(page);
    check(start.z - moved.z > 8, `stick up for 3 s moves Hopper forward (${(start.z - moved.z).toFixed(1)} m)`);
    check(moved.hearts === 5, 'still at 5 hearts');
    // hop while still holding the stick: a second finger on the HOP button
    const hop = await page.locator('[data-btn="hop"]').boundingBox();
    let top = 0;
    await touch('touchStart', [{ x: 120, y: 230, id: 1 }, { x: hop.x + hop.width / 2, y: hop.y + hop.height / 2, id: 2 }]);
    await page.waitForTimeout(80);
    await touch('touchEnd', [{ x: 120, y: 230, id: 1 }]);
    for (let i = 0; i < 12; i++) { await page.waitForTimeout(50); top = Math.max(top, (await me(page)).y); }
    await touch('touchEnd', []);
    check(top > 0.8, `HOP makes Hopper leave the ground (peak ${top.toFixed(2)} m)`);
    await page.waitForTimeout(100);
    check(await page.locator('.heart.full').count() === (await me(page)).hearts, 'HUD hearts match Hopper\'s hearts');
    check(await page.evaluate(() => window.__jh.world.gates.wave[0]) >= 0, 'running forward springs the first tiger trap');
    // pause and resume
    await page.locator('.btn.pause').tap();
    check(await page.getByText('Paused').isVisible(), 'pause screen opens');
    const z1 = (await me(page)).z; await page.waitForTimeout(500);
    check(Math.abs((await me(page)).z - z1) < 0.01, 'nothing moves while paused');
    await page.getByText('Resume').tap();
    // app sent to the background: the host pauses, nothing fast-forwards
    await page.evaluate(() => { Object.defineProperty(document, 'hidden', { value: true, configurable: true }); document.dispatchEvent(new Event('visibilitychange')); });
    await page.waitForTimeout(300);
    await page.evaluate(() => { Object.defineProperty(document, 'hidden', { value: false, configurable: true }); document.dispatchEvent(new Event('visibilitychange')); });
    check(await page.getByText('Paused').isVisible(), 'going to the background pauses the game');
    await ctx.close();
  }
  // ---------- portrait shows the "turn your phone" card
  {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
    const page = await ctx.newPage(); watch(page, 'portrait');
    await page.goto(BASE + '?debug=1');
    check(await page.getByText('Turn your phone sideways to play').isVisible(), 'portrait shows the turn-your-phone card');
    await page.setViewportSize({ width: 844, height: 390 });
    await page.waitForTimeout(200);
    check(!(await page.getByText('Turn your phone sideways to play').isVisible()), 'landscape hides it');
    const c = await page.evaluate(() => { const k = document.getElementById('game'); return [k.width, k.height, innerWidth, innerHeight]; });
    check(Math.abs(c[0] / c[1] - c[2] / c[3]) < 0.02, 'the picture is not stretched after turning');
    await ctx.close();
  }
  // ---------- (b) two players in one room, (c) a wrong code
  {
    const ctx = await browser.newContext({ viewport: { width: 844, height: 390 }, hasTouch: true, isMobile: true });
    const a = await ctx.newPage(); watch(a, 'host');
    const b = await ctx.newPage(); watch(b, 'guest');
    await a.goto(BASE + '?debug=1&transport=local'); await b.goto(BASE + '?debug=1&transport=local');
    await a.bringToFront();
    await a.getByText('Start a Room').tap();
    await a.locator('.level-card').first().tap();
    const code = (await a.locator('.code').textContent()).trim();
    check(/^[A-Z]{4}$/.test(code), `host gets a 4-letter code (${code})`);
    await b.bringToFront();
    await b.getByText('Join a Room').tap();
    const wrong = code === 'ZZZZ' ? 'YYYY' : 'ZZZZ';
    await b.locator('.code-input').fill(wrong);
    await b.getByRole('button', { name: 'Join' }).tap();
    await b.getByText('No game found with that code').waitFor({ timeout: 5000 }).then(() => check(true, 'a wrong code says "No game found with that code"'), () => check(false, 'a wrong code says "No game found with that code"'));
    await b.locator('.code-input').fill(code);
    await b.getByRole('button', { name: 'Join' }).tap();
    await b.getByText('Waiting for the host to start').waitFor({ timeout: 5000 });
    check(await a.locator('.player:not(.empty)').count() === 2, 'host lobby shows 2 players');
    check(await b.locator('.player:not(.empty)').count() === 2, 'guest lobby shows 2 players');
    await a.bringToFront();
    await a.getByRole('button', { name: 'Start' }).tap();
    await a.waitForFunction(() => window.__jh?.game && window.__jh.world.players.size === 2, null, { timeout: 5000 });
    await b.bringToFront();
    await b.waitForFunction(() => window.__jh?.game && window.__jh.world.players.size === 2, null, { timeout: 5000 });
    check(true, 'both devices are in the level with 2 players');
    await b.getByText('Skip').tap(); await a.bringToFront(); await a.getByText('Skip').tap(); await b.bringToFront();
    const before = await a.locator('.bugs').textContent();
    // the guest walks into a glow-bug (placed there by the test; walking is covered above)
    await b.evaluate(() => { const j = window.__jh; const p = j.world.players.get(j.game.localId); const g = j.world.def.glowbugs[20]; p.pos.x = g.x; p.pos.y = g.y - 0.9; p.pos.z = g.z; p.vel.y = 0; });
    await b.waitForTimeout(700);
    await a.bringToFront(); await a.waitForTimeout(500);
    const after = await a.locator('.bugs').textContent();
    check(parseInt(after.replace(/\D/g, '')) > parseInt(before.replace(/\D/g, '')), `a glow-bug the guest collects counts for the host (${before} -> ${after})`);
    const guestBugs = await b.locator('.bugs').textContent();
    check(parseInt(guestBugs.replace(/\D/g, '')) >= 1, 'and for the guest');
    // the guest turns the phone upright for 12 s: they must still be in the room afterwards
    await b.bringToFront();
    await b.setViewportSize({ width: 390, height: 844 });
    await b.waitForTimeout(12000);
    await b.setViewportSize({ width: 844, height: 390 });
    await b.waitForTimeout(800);
    check(await a.evaluate(() => window.__jh.world.players.size) === 2 && await b.evaluate(() => !!window.__jh.game && window.__jh.session.state === 'playing'), 'a guest who holds the phone upright for 12 s is still in the room');
    // the guest leaves: the host carries on alone
    await b.close();
    await a.waitForFunction(() => window.__jh.world.players.size === 1, null, { timeout: 15000 }).then(() => check(true, 'when the guest leaves, the host keeps playing'), () => check(false, 'when the guest leaves, the host keeps playing'));
    await ctx.close();
  }
  check(errors.length === 0, 'no errors in the browser console' + (errors.length ? ':\n  ' + [...new Set(errors)].slice(0, 8).join('\n  ') : ''));
} finally { await browser.close(); }
console.log(failed ? `\n${failed} check(s) failed` : '\nall checks passed');
process.exit(failed ? 1 : 0);
