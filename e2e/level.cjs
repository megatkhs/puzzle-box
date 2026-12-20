const { devices } = require('playwright');
const assert = require('assert');
const { launch, play, pause } = require('./lib/nav.cjs');
(async () => {
  const b = await launch();
  const p = await (await b.newContext({ ...devices['Pixel 7'] })).newPage();
  const errs = [];
  p.on('pageerror', (e) => errs.push(e.message));
  const U = 'http://localhost:5173/';
  const reopen = async () => {
    await p.goto('about:blank');
    await p.goto(U);
  };
  await p.goto(U);
  await p.evaluate(
    () => (localStorage.clear(), ['dist', 'bang'].forEach((k) => localStorage.setItem('puzzle-box:seen:' + k, '1'))),
  );
  await reopen();
  const menuLv = () => p.textContent('#title [data-level=bang]');
  const headLv = () => p.textContent('#bang [data-level=bang]');
  const tiles = () => p.locator('#bangBoard .tile').count();
  const twoTiles = (lv) =>
    p.evaluate((lv) => {
      localStorage.setItem('puzzle-box:level:bang', String(lv));
      localStorage.setItem(
        'puzzle-box:v1:bang',
        JSON.stringify({
          C: 7,
          R: 8,
          tiles: [
            [0, 0, 0, 5],
            [4, 0, 0, 5],
          ],
          gone: [],
          tray: [],
          stack: [],
        }),
      );
    }, lv);
  const clear = async () => {
    for (const n of [1, 2]) await p.click(`#bangBoard .tile:nth-child(${n})`);
    await p.waitForTimeout(1500);
    return p.evaluate(() =>
      [
        document.querySelector('#result h2').getAttribute('aria-label'),
        ...[...document.querySelectorAll('#result .line')].map((e) => e.textContent),
      ].join('\n'),
    );
  };

  assert.strictEqual(await menuLv(), 'Lv.1');
  await play(p, 'bang');
  assert.strictEqual(await headLv(), 'Lv.1');
  const n1 = await tiles();
  console.log('Lv.1 の枚数', n1);
  assert(n1 >= 16 && n1 <= 22); // Lv.1（練習を終えた人）は 16〜22 枚の小さな形から選ぶ

  // クリアで上がる
  await twoTiles(1);
  await reopen();
  await play(p, 'bang');
  const m1 = await clear();
  console.log('クリア:', m1);
  assert(!m1.includes('Lv.2'));
  await p.click(':is(#dlgBtns, #resultBtns) button.primary >> visible=true');
  assert.strictEqual(await headLv(), 'Lv.2');
  await p.goBack();
  assert.strictEqual(await menuLv(), 'Lv.2');

  // 触っていない盤面を引き直しても変わらない／1手動かして捨てると下がる
  await play(p, 'bang');
  await pause(p, 'bang', '#pauseNew');
  assert.strictEqual(await headLv(), 'Lv.2');
  await p.evaluate(() => document.querySelector('#bangBoard .tile:not(.gone):not(.blocked)').click());
  await pause(p, 'bang', '#pauseNew');
  const warn = await p.textContent('#dlgMsg');
  console.log('確認:', warn.replace(/\n/g, ' / '));
  assert.match(warn, /Lv\.2 → Lv\.1/);
  await p.click(':is(#dlgBtns, #resultBtns) button.primary >> visible=true');
  assert.strictEqual(await headLv(), 'Lv.1');
  console.log('動かして捨てる: Lv.2 → Lv.1');
  // Lv.1 より下がらない
  await p.evaluate(() => document.querySelector('#bangBoard .tile:not(.gone):not(.blocked)').click());
  await pause(p, 'bang', '#pauseNew');
  await p.click(':is(#dlgBtns, #resultBtns) button.primary >> visible=true');
  assert.strictEqual(await headLv(), 'Lv.1');

  // 最高レベルではそれ以上上がらない
  await twoTiles(20);
  await reopen();
  await play(p, 'bang');
  const m20 = await clear();
  console.log('Lv.20 でクリア:', m20);
  assert(!m20.includes('へ'));
  await p.click(':is(#dlgBtns, #resultBtns) button.primary >> visible=true');
  assert.strictEqual(await headLv(), 'Lv.20');
  const n20 = await tiles();
  console.log('Lv.20 の枚数', n20);
  assert(n20 >= 50 && n20 <= 75); // Lv.20 は 50〜75 枚

  // ── BOMB BOOM BANG のレベル制 ──
  const distLv = () => p.textContent('#dist [data-level=dist]');
  const distCells = () => p.locator('#distBoard .cell').count();
  const winDist = async () => {
    const n = Math.round(Math.sqrt(await distCells()));
    for (let i = 0; i < n; i++) {
      await p.click('#distHint');
      await p.waitForTimeout(100);
    }
    await p.waitForSelector('#result:not([hidden])', { timeout: 8000 });
    return p.evaluate(() =>
      [
        document.querySelector('#result h2').getAttribute('aria-label'),
        ...[...document.querySelectorAll('#result .line')].map((e) => e.textContent),
      ].join('\n'),
    );
  };
  // 前の版で遊んでいた人（seen:dist あり・level:dist なし）は Lv.7（8×8）
  await p.evaluate(() => {
    localStorage.clear();
    localStorage.setItem('puzzle-box:seen:dist', '1');
    localStorage.setItem('puzzle-box:seen:title', '1');
    localStorage.setItem('puzzle-box:items:dist', JSON.stringify({ n: { hint: 999 } }));
  });
  await reopen();
  assert.strictEqual(await p.textContent('#title [data-level=dist]'), 'Lv.7');
  await play(p, 'dist');
  assert.strictEqual(await distLv(), 'Lv.7');
  assert.strictEqual(await distCells(), 64);
  // 失敗（3回ミス）すると Lv.7 → Lv.6 に下がる
  const sol = await p.evaluate(() => JSON.parse(localStorage.getItem('puzzle-box:v1:dist')).sol);
  const put = async (i) => {
    const r = await p.locator(`#distBoard .cell:nth-child(${i + 1})`).boundingBox(),
      x = r.x + r.width / 2,
      y = r.y + r.height / 2;
    await p.touchscreen.tap(x, y);
    await p.touchscreen.tap(x, y);
    await p.waitForTimeout(600);
  };
  await put(0 * 8 + sol[0]); // playing を立てる
  for (const r of [1, 2, 3]) await put(r * 8 + ((sol[r] + 4) % 8));
  await p.waitForSelector('#result:not([hidden])', { timeout: 5000 });
  const failMsg = await p.evaluate(() =>
    [...document.querySelectorAll('#result .line')].map((e) => e.textContent).join('\n'),
  );
  assert.match(failMsg, /Lv\.6 に下がります/);
  await p.click('#resultBtns button.primary');
  assert.strictEqual(await distLv(), 'Lv.6');
  assert.strictEqual(await distCells(), 49);
  console.log('dist: 前の版から Lv.7(8×8) → 失敗で Lv.6(7×7) OK');
  // Lv.1 → クリアで Lv.2（6×6）
  await p.evaluate(() => {
    localStorage.removeItem('puzzle-box:v1:dist');
    localStorage.setItem('puzzle-box:level:dist', '1');
  });
  await reopen();
  await play(p, 'dist');
  assert.strictEqual(await distLv(), 'Lv.1');
  assert.strictEqual(await distCells(), 25);
  const dm1 = await winDist();
  assert(!dm1.includes('Lv.2'));
  await p.click('#resultBtns button.primary');
  assert.strictEqual(await distLv(), 'Lv.2');
  assert.strictEqual(await distCells(), 36);
  // 未着手で引き直しても変わらない／1手動かして捨てると下がる
  await pause(p, 'dist', '#pauseNew');
  assert.strictEqual(await distLv(), 'Lv.2');
  await p.click('#distBoard .cell:nth-child(1)');
  await pause(p, 'dist', '#pauseNew');
  assert.match(await p.textContent('#dlgMsg'), /Lv\.2 → Lv\.1/);
  await p.click('#dlgBtns button.primary');
  assert.strictEqual(await distLv(), 'Lv.1');
  // 最高レベル Lv.20（10×10）はクリアしても上がらない
  await p.evaluate(() => {
    localStorage.removeItem('puzzle-box:v1:dist');
    localStorage.setItem('puzzle-box:level:dist', '20');
  });
  await reopen();
  await play(p, 'dist');
  assert.strictEqual(await distLv(), 'Lv.20');
  assert.strictEqual(await distCells(), 100);
  const dm20 = await winDist();
  assert(!dm20.includes('へ'));
  await p.click('#resultBtns button.primary');
  assert.strictEqual(await distLv(), 'Lv.20');
  assert.strictEqual(await distCells(), 100);
  console.log('dist: Lv.1→Lv.2(6×6)・引き直し・Lv.20(10×10) OK');

  console.log('errors:', errs);
  assert.deepStrictEqual(errs, []);
  await b.close();
})();
