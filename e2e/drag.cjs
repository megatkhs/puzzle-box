const { devices } = require('playwright');
const assert = require('assert');
const { launch, play } = require('./lib/nav.cjs');
(async () => {
  const b = await launch();
  const ctx = await b.newContext({ ...devices['iPhone 13'] });
  const p = await ctx.newPage();
  const errs = [];
  p.on('pageerror', (e) => errs.push(e.message));
  await p.goto('http://localhost:5173/');
  await p.evaluate(
    () => (localStorage.clear(), ['dist', 'bang'].forEach((k) => localStorage.setItem('puzzle-box:seen:' + k, '1'))),
  );
  await p.reload();
  await play(p, 'dist'); // 遊び方を見た人（前の版で遊んだ人）は Lv.7 の 8×8 から
  const setSol = async (pos) => {
    await p.evaluate((pos) => {
      const s = JSON.parse(localStorage.getItem('puzzle-box:v1:dist'));
      for (const [r, c] of Object.entries(pos)) s.sol[r] = c;
      localStorage.setItem('puzzle-box:v1:dist', JSON.stringify(s));
    }, pos);
    await p.reload();
    await p.waitForTimeout(300);
  }; // 人を置く場所を正解にしておく（ミスにならないように）
  await setSol({ 1: 1 });
  const grid = () =>
    p.evaluate(() => {
      const c = [...document.querySelectorAll('#distBoard .cell')];
      const n = Math.sqrt(c.length);
      return [...Array(n)]
        .map((_, r) =>
          c
            .slice(r * n, r * n + n)
            .map((e) => (e.querySelector('img') ? 'P' : e.classList.contains('x') ? 'x' : '.'))
            .join(''),
        )
        .join('\n');
    });
  const center = async (i) => {
    const r = await p.locator(`#distBoard .cell:nth-child(${i + 1})`).boundingBox();
    return [r.x + r.width / 2, r.y + r.height / 2];
  };

  // タップ（タッチ）：空→×→人
  await p.tap('#distBoard .cell:nth-child(10)');
  await p.tap('#distBoard .cell:nth-child(10)'); // ダブルタップで😊
  // 行1の左端から右端へ、1回の move で一気に（途中のマスを飛ばす）マウスでなぞる
  const [x0, y0] = await center(8),
    [x1, y1] = await center(15);
  await p.mouse.move(x0, y0);
  await p.mouse.down();
  await p.mouse.move(x1, y1, { steps: 1 });
  await p.mouse.up();
  console.log('タップ2回(行1,列1)＋行1をマウスで一気になぞった後:\n' + (await grid()));
  const g = (await grid()).split('\n');
  assert.strictEqual(g[1], 'xPxxxxxx'); // 人は残り、ほかは×

  // 本物のタッチで斜めになぞる（CDP）。画面がスクロールしないこと
  const cdp = await ctx.newCDPSession(p);
  const pts = [await center(3 * 8 + 0), await center(4 * 8 + 1), await center(5 * 8 + 2), await center(7 * 8 + 4)];
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: pts[0][0], y: pts[0][1] }] });
  for (const [x, y] of pts.slice(1))
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x, y }] });
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await p.waitForTimeout(100);
  console.log('\nタッチで (3,0)→(7,4) を斜めになぞった後:\n' + (await grid()));
  console.log('scrollY =', await p.evaluate(() => scrollY));
  const g2 = (await grid()).split('\n');
  assert.deepStrictEqual(
    [3, 4, 5, 6, 7].map((r) => g2[r][r - 3]),
    ['x', 'x', 'x', 'x', 'x'],
  );

  // ×から始めても×は消えない（消す動きなし）
  const [a0, b0] = await center(8),
    [a1, b1] = await center(15);
  await p.mouse.move(a0, b0);
  await p.mouse.down();
  await p.mouse.move(a1, b1, { steps: 3 });
  await p.mouse.up();
  assert.strictEqual((await grid()).split('\n')[1], '.P......');
  console.log('\n×から始めてなぞると×が消え、😊は残る OK');
  const g3 = (await grid()).split('\n');
  await p.reload(); // 再読み込みしても同じ画面に戻る
  assert.strictEqual(await p.evaluate(() => document.querySelector('.screen:not([hidden])').id), 'dist');
  assert.deepStrictEqual((await grid()).split('\n'), g3);
  console.log('再読み込み後も残る OK');
  console.log('errors:', errs);
  assert.deepStrictEqual(errs, []);
  await b.close();
})();
