const { devices } = require('playwright');
const assert = require('assert');
const { launch, play, pause } = require('./lib/nav.cjs');
(async () => {
  const b = await launch();
  const ctx = await b.newContext({ ...devices['Pixel 7'] });
  await ctx.addInitScript(() => {
    window.__v = [];
    navigator.vibrate = (p) => (window.__v.push(JSON.stringify(p)), true);
  });
  const p = await ctx.newPage();
  const errs = [];
  p.on('pageerror', (e) => errs.push(e.message));
  await p.goto('http://localhost:5173/');
  await p.evaluate(
    () => (localStorage.clear(), ['dist', 'bang'].forEach((k) => localStorage.setItem('puzzle-box:seen:' + k, '1'))),
  );
  await p.reload();
  const open = () => p.evaluate(() => document.querySelector('#settings').open);
  const on = (key) => p.evaluate((k) => document.querySelector(`#settings .seg[data-key=${k}] .on`).dataset.v, key);
  const left = (sel) => p.evaluate((s) => Math.round(document.querySelector(s).getBoundingClientRect().left), sel);
  const vib = () => p.evaluate(() => window.__v.splice(0).length);

  // メニューから開く。初期値は 広め・オン・標準
  await p.click('#title [data-settings]');
  assert(await open());
  assert.strictEqual(await on('edge'), 'wide');
  assert.strictEqual(await on('haptics'), 'on');
  assert.strictEqual(await on('sound'), 'mid');
  await p.click('#settingsClose');
  assert(!(await open()));
  console.log('メニューから開閉 OK（初期値 広め・オン・標準）');

  // ゲームから開ける。雀牌BANG は余白の設定に関係なく横いっぱいに使う
  await play(p, 'bang');
  await p.waitForTimeout(300);
  const wide = await left('#bangBoard');
  await pause(p, 'bang', '#pauseSettings');
  assert(await open());
  await p.click('#settings [data-key=edge] [data-v=normal]');
  await p.waitForTimeout(200);
  const normal = await left('#bangBoard');
  console.log(`雀牌BANGの盤面の左端: 広め ${wide}px → 標準 ${normal}px`);
  assert.strictEqual(normal, wide);

  // 振動をオフ → 切り替え時も操作時も鳴らない。オンに戻すと確認で1回鳴る
  await vib();
  await p.click('#settings [data-key=haptics] [data-v=off]');
  assert.strictEqual(await vib(), 0);
  await p.click('#settingsClose');
  await p.evaluate(() => document.querySelector('#bangBoard .tile:not(.gone):not(.blocked)').click());
  assert.strictEqual(await vib(), 0);
  console.log('振動オフ: パイを選んでも振動しない OK');

  // 再読み込みしても設定が残る（同じゲーム画面に戻る）
  await p.reload();
  await p.waitForTimeout(300);
  await pause(p, 'bang', '#pauseSettings');
  assert.strictEqual(await on('edge'), 'normal');
  assert.strictEqual(await on('haptics'), 'off');
  assert.strictEqual(await on('sound'), 'mid');
  assert.strictEqual(await left('#bangBoard'), normal);
  // 効果音をオフ → 小 → 標準 に切り替えて永続化とオフ無音を確認
  await p.click('#settings [data-key=sound] [data-v=off]');
  assert.strictEqual(await on('sound'), 'off');
  await p.reload();
  await p.waitForTimeout(300);
  await pause(p, 'bang', '#pauseSettings');
  assert.strictEqual(await on('sound'), 'off');
  await p.click('#settings [data-key=sound] [data-v=low]');
  assert.strictEqual(await on('sound'), 'low');
  await p.reload();
  await p.waitForTimeout(300);
  await pause(p, 'bang', '#pauseSettings');
  assert.strictEqual(await on('sound'), 'low');
  await p.click('#settings [data-key=sound] [data-v=mid]');
  await p.click('#settings [data-key=haptics] [data-v=on]');
  assert.strictEqual(await vib(), 1);
  await p.click('#settings [data-key=edge] [data-v=wide]');
  await p.waitForTimeout(200);
  assert.strictEqual(await left('#bangBoard'), wide);
  console.log('再読み込み後も残る・戻すと元どおり OK');

  // ソーシャルディスタンスでは、余白を切り替えると盤面がその場で動く
  await p.click('#settingsClose');
  await p.goBack();
  await play(p, 'dist');
  await p.waitForTimeout(300);
  const dWide = await left('#distBoard');
  await pause(p, 'dist', '#pauseSettings');
  await p.click('#settings [data-key=edge] [data-v=normal]');
  await p.waitForTimeout(200);
  const dNormal = await left('#distBoard');
  console.log(`ソーシャルディスタンスの盤面の左端: 広め ${dWide}px → 標準 ${dNormal}px`);
  assert(dNormal < dWide);
  // 雀牌BANG：取れないパイを暗くする。既定はオフ（Lv.7 からは暗くしない）、オンにすると Lv.7 からも暗い
  await p.evaluate(() => {
    localStorage.setItem('puzzle-box:level:bang', '8');
    localStorage.removeItem('puzzle-box:v1:bang');
  });
  await p.goto('about:blank');
  await p.goto('http://localhost:5173/');
  await play(p, 'bang');
  await p.waitForTimeout(500);
  const dim = () => p.evaluate(() => getComputedStyle(document.querySelector('#bangBoard .tile.blocked')).filter);
  assert.strictEqual(await dim(), 'none');
  await pause(p, 'bang', '#pauseSettings');
  await p.click('#settings [data-key=dim] [data-v=on]');
  await p.click('#settingsClose');
  await p.waitForTimeout(400);
  assert.match(await dim(), /brightness\(0\.68\)/);
  console.log('取れないパイを暗くする: オフ → 暗くない、オン → Lv.8 でも暗い OK');
  console.log('errors:', errs);
  assert.deepStrictEqual(errs, []);
  await b.close();
})();
