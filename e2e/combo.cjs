const { chromium, devices } = require('playwright');
const assert = require('assert');
// 雀牌BANGのコンボ：そろえるたびに +1、取れない牌のタップで 0。宝箱パイ（35）・鍵パイ（34）で宝箱・鍵、1つずつそろうと開いてアイテム
(async () => {
  const b = await chromium.launch({ channel: 'chrome' });
  const p = await (await b.newContext({ ...devices['Pixel 7'] })).newPage();
  const errs = []; p.on('pageerror', e => errs.push(e.message));
  const U = 'http://localhost:5173/';
  const open = async save => { await p.evaluate(s => localStorage.setItem('puzzle-box:v1:bang', JSON.stringify(s)), save); await p.goto('about:blank'); await p.goto(U); await p.click('[data-go=bang]'); };
  const combo = () => p.evaluate(() => JSON.parse(localStorage.getItem('puzzle-box:v1:bang')).combo);
  const loot = () => p.evaluate(() => JSON.parse(localStorage.getItem('puzzle-box:treasure:bang') ?? '{"chest":0,"key":0}'));
  const undo = () => p.textContent('[data-item="bang:undo"] .count');
  const tile = n => p.click(`#bangBoard .tile:nth-child(${n})`);
  const pair = async (a, c) => { await tile(a); await p.waitForTimeout(300); await tile(c); await p.waitForTimeout(800); };
  await p.goto(U); await p.evaluate(() => { localStorage.clear(); ['dist', 'bang'].forEach(k => localStorage.setItem('puzzle-box:seen:' + k, '1')); });

  // 上の段：宝箱・5・宝箱 と並べて、真ん中の 5 を左右からはさむ（取れない）。下の段：5 と 7・7
  const base = { C: 7, R: 8, gone: [], tray: [], stack: [] };
  await open({ ...base, tiles: [[0, 0, 0, 35], [2, 0, 0, 5], [4, 0, 0, 35], [0, 4, 0, 7], [4, 4, 0, 7], [8, 4, 0, 5]], combo: 4 });
  await pair(4, 5); assert.strictEqual(await combo(), 5); console.log('そろえるとコンボ +1 OK');
  await tile(2); await p.waitForTimeout(200); assert.strictEqual(await combo(), 0); console.log('取れない牌をタップするとコンボが切れる OK');
  await pair(1, 3); assert.strictEqual(await combo(), 1);
  assert.deepStrictEqual(await loot(), { chest: 1, key: 0 }); assert.strictEqual(await undo(), '3'); console.log('宝箱パイで宝箱 +1（鍵がないのでまだ開かない）OK');

  // 鍵パイをそろえると鍵。宝箱と1つずつそろうので開いて、少ないほうのアイテム（同数なら 1手戻す）が +1
  await open({ ...base, tiles: [[0, 0, 0, 34], [4, 0, 0, 34], [0, 4, 0, 7], [4, 4, 0, 7]] });
  await pair(1, 2);
  assert.deepStrictEqual(await loot(), { chest: 0, key: 0 }); assert.strictEqual(await undo(), '4'); assert(await p.isVisible('.open-fx'));
  console.log('鍵パイで鍵 → 宝箱が開いて 1手戻す +1 OK');
  // 得点：そろえるたびに 100 × コンボ。クリアで今日のベスト・自己ベストを記録する
  await p.evaluate(() => localStorage.setItem('puzzle-box:best:bang', JSON.stringify({ all: 1000, day: 900, date: '2000-01-01' })));
  await open({ ...base, tiles: [[0, 0, 0, 5], [4, 0, 0, 5], [0, 4, 0, 7], [4, 4, 0, 7]], combo: 2 });
  await pair(1, 2); assert.strictEqual(await p.evaluate(() => JSON.parse(localStorage.getItem('puzzle-box:v1:bang')).score), 300);
  await pair(3, 4); await p.waitForSelector('#result:not([hidden]) .score-card');
  assert.match(await p.textContent('.score-card'), /得点700今日のベスト更新！今日のベスト 700・自己ベスト 1,000/);
  const best = await p.evaluate(() => JSON.parse(localStorage.getItem('puzzle-box:best:bang')));
  assert.deepStrictEqual([best.all, best.day], [1000, 700]); // 日付が変わったので今日のベストは数え直し
  await p.click('#resultBtns button'); console.log('得点 300 + 400 = 700、今日のベスト更新（自己ベストは据え置き）OK');
  // BANG の演出中でも、すぐ次の牌を取れる（待たされない）
  await open({ ...base, tiles: [[0, 0, 0, 5], [4, 0, 0, 5], [0, 4, 0, 7], [4, 4, 0, 7]] });
  await p.evaluate(async () => {
    const t = n => document.querySelector(`#bangBoard .tile:nth-child(${n})`);
    t(1).click(); await new Promise(r => setTimeout(r, 250)); t(2).click(); await new Promise(r => setTimeout(r, 50)); t(3).click();
  });
  assert.strictEqual(await p.locator('#tray .tile').count(), 1); assert(await p.locator('#bangBoard .tile:nth-child(3)').evaluate(e => e.classList.contains('gone')));
  console.log('BANG の直後（50ms）に次の牌を取れる OK');
  assert.deepStrictEqual(errs, []); await b.close();
})();
