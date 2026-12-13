const { chromium, devices } = require('playwright');
const assert = require('assert');
// 雀牌BANGのコンボ：そろえるたびに +1、10 コンボでアイテム、取れない牌のタップで 0
(async () => {
  const b = await chromium.launch({ channel: 'chrome' });
  const p = await (await b.newContext({ ...devices['Pixel 7'] })).newPage();
  const errs = []; p.on('pageerror', e => errs.push(e.message));
  await p.goto('http://localhost:5173/');
  // 上の段：5・6・5 と並べて、真ん中の 6 を左右からはさむ（取れない）。下の段：7 が2枚
  await p.evaluate(() => {
    localStorage.clear(); ['dist', 'bang'].forEach(k => localStorage.setItem('puzzle-box:seen:' + k, '1'));
    localStorage.setItem('puzzle-box:v1:bang', JSON.stringify({ C: 7, R: 8, tiles: [[0, 0, 0, 5], [2, 0, 0, 6], [4, 0, 0, 5], [0, 4, 0, 7], [4, 4, 0, 7]], gone: [], tray: [], stack: [], combo: 9 }));
  });
  await p.goto('about:blank'); await p.goto('http://localhost:5173/'); await p.click('[data-go=bang]');
  const combo = () => p.evaluate(() => JSON.parse(localStorage.getItem('puzzle-box:v1:bang')).combo);
  const undo = () => p.textContent('[data-item="bang:undo"] .count');
  const tile = n => p.click(`#bangBoard .tile:nth-child(${n})`);
  assert.strictEqual(await undo(), '3');
  await tile(4); await p.waitForTimeout(300); await tile(5); await p.waitForTimeout(800);
  assert.strictEqual(await combo(), 10); assert.strictEqual(await undo(), '4'); console.log('10 コンボで 1手戻す +1 OK');
  await tile(2); await p.waitForTimeout(200);
  assert.strictEqual(await combo(), 0); console.log('取れない牌をタップするとコンボが切れる OK');
  await p.reload(); await p.click('[data-go=bang]').catch(() => {}); await p.waitForTimeout(300);
  await tile(1); await p.waitForTimeout(300); await tile(3); await p.waitForTimeout(800);
  assert.strictEqual(await combo(), 1); console.log('切れたあとは 1 から OK');
  assert.deepStrictEqual(errs, []); await b.close();
})();
