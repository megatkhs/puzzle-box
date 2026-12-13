const { chromium, devices } = require('playwright');
const assert = require('assert');
// 雀牌BANGのコンボ：そろえるたびに +1、取れない牌のタップで 0。宝箱チャレンジは目標コンボで成功、届かなくなったら失敗
(async () => {
  const b = await chromium.launch({ channel: 'chrome' });
  const p = await (await b.newContext({ ...devices['Pixel 7'] })).newPage();
  const errs = []; p.on('pageerror', e => errs.push(e.message));
  await p.goto('http://localhost:5173/');
  // 上の段：5・6・5 と並べて、真ん中の 6 を左右からはさむ（取れない）。下の段：7 が2枚
  await p.evaluate(() => {
    localStorage.clear(); ['dist', 'bang'].forEach(k => localStorage.setItem('puzzle-box:seen:' + k, '1'));
    localStorage.setItem('puzzle-box:v1:bang', JSON.stringify({ C: 7, R: 8, tiles: [[0, 0, 0, 5], [2, 0, 0, 6], [4, 0, 0, 5], [0, 4, 0, 7], [4, 4, 0, 7]], gone: [], tray: [], stack: [], combo: 9, chest: { need: 10, done: 0 } }));
  });
  await p.goto('about:blank'); await p.goto('http://localhost:5173/'); await p.click('[data-go=bang]');
  const combo = () => p.evaluate(() => JSON.parse(localStorage.getItem('puzzle-box:v1:bang')).combo);
  const undo = () => p.textContent('[data-item="bang:undo"] .count');
  const chest = () => p.textContent('#bangChest');
  const loot = () => p.evaluate(() => JSON.parse(localStorage.getItem('puzzle-box:treasure:bang')));
  const tile = n => p.click(`#bangBoard .tile:nth-child(${n})`);
  assert.strictEqual(await undo(), '3'); assert.match(await chest(), /宝箱チャレンジ 10コンボ/); assert.strictEqual(await p.getAttribute('#bangChest .meter i', 'style'), 'width:90%');
  await tile(4); await p.waitForTimeout(300); await tile(5); await p.waitForTimeout(800);
  assert.strictEqual(await combo(), 10); assert.match(await chest(), /宝箱ゲット/);
  assert.deepStrictEqual(await loot(), { chest: 1, key: 0 }); assert.strictEqual(await undo(), '3'); console.log('宝箱チャレンジ成功で宝箱 +1（鍵がないのでまだ開かない）OK');
  await tile(2); await p.waitForTimeout(200);
  assert.strictEqual(await combo(), 0); console.log('取れない牌をタップするとコンボが切れる OK');
  await p.reload(); await p.click('[data-go=bang]').catch(() => {}); await p.waitForTimeout(300);
  await tile(1); await p.waitForTimeout(300); await tile(3); await p.waitForTimeout(800);
  assert.strictEqual(await combo(), 1); console.log('切れたあとは 1 から OK');
  // 届かなくなったら失敗（残り 3 枚では 5 コンボに届かない）
  await p.evaluate(() => { const s = JSON.parse(localStorage.getItem('puzzle-box:v1:bang')); localStorage.setItem('puzzle-box:v1:bang', JSON.stringify({ ...s, gone: [3, 4], tray: [], stack: [], combo: 3, chest: { need: 5, done: 0 } })); });
  await p.goto('about:blank'); await p.goto('http://localhost:5173/'); await p.click('[data-go=bang]');
  await p.evaluate(() => document.querySelector('#bangBoard .tile:nth-child(2)').click()); await p.waitForTimeout(200);
  console.log('残り:', await p.evaluate(() => document.querySelectorAll('#bangBoard .tile:not(.gone)').length), await chest());
  assert.match(await chest(), /失敗/); console.log('届かなくなったら宝箱チャレンジ失敗 OK');
  // 鍵パイ（34）をそろえると鍵。宝箱と1つずつそろうので開いて、少ないほうのアイテム（シャッフル 3 < 1手戻す 3 なら 1手戻す）が +1
  await p.evaluate(() => { localStorage.setItem('puzzle-box:v1:bang', JSON.stringify({ C: 7, R: 8, tiles: [[0, 0, 0, 34], [4, 0, 0, 34], [0, 4, 0, 7], [4, 4, 0, 7]], gone: [], tray: [], stack: [] })); });
  await p.goto('about:blank'); await p.goto('http://localhost:5173/'); await p.click('[data-go=bang]');
  await tile(1); await p.waitForTimeout(300); await tile(2); await p.waitForTimeout(900);
  assert.deepStrictEqual(await loot(), { chest: 0, key: 0 }); assert.strictEqual(await undo(), '4'); assert(await p.isVisible('.open-fx'));
  console.log('鍵パイで鍵 → 宝箱が開いて 1手戻す +1 OK');
  assert.deepStrictEqual(errs, []); await b.close();
})();
