const { devices } = require('playwright');
const assert = require('assert');
const { launch, play } = require('./lib/nav.cjs');
// ソーシャルディスタンス：正解でない場所に人を置くとミス（そのマスは×になる）。3回で失敗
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
    () => (
      localStorage.clear(),
      ['dist', 'bang'].forEach((k) => localStorage.setItem('puzzle-box:seen:' + k, '1')),
      localStorage.setItem('puzzle-box:streak:dist', JSON.stringify({ cur: 4, best: 4, playing: false }))
    ),
  );
  await reopen();
  await play(p, 'dist'); // 遊び方を見た人（前の版で遊んだ人）は Lv.7 の 8×8 から
  const sol = await p.evaluate(() => JSON.parse(localStorage.getItem('puzzle-box:v1:dist')).sol);
  const wrongIn = (r) => r * 8 + ((sol[r] + 4) % 8); // 行 r の正解でないマス
  // 2回タップは 300ms 以内に。p.tap は待ちが入って間に合わないことがあるので、座標を測って直接タッチする
  const put = async (i) => {
    const r = await p.locator(`#distBoard .cell:nth-child(${i + 1})`).boundingBox(),
      x = r.x + r.width / 2,
      y = r.y + r.height / 2;
    await p.touchscreen.tap(x, y);
    await p.touchscreen.tap(x, y);
    await p.waitForTimeout(600);
  };
  const lives = () =>
    p.evaluate(() =>
      [...document.querySelectorAll('#distLives i')].map((e) => (e.classList.contains('lost') ? '♡' : '♥')).join(''),
    );
  const cell = (i) =>
    p.evaluate((i) => {
      const e = document.querySelectorAll('#distBoard .cell')[i];
      return e.querySelector('img') ? 'P' : e.classList.contains('x') ? 'x' : '.';
    }, i);
  const msg = () =>
    p.evaluate(() =>
      document.querySelector('#dlg').open
        ? document.querySelector('#dlgMsg').textContent
        : document.querySelector('#result').hidden
          ? null
          : [
              document.querySelector('#result h2').getAttribute('aria-label'),
              ...[...document.querySelectorAll('#result .line')].map((e) => e.textContent),
            ].join('\n'),
    );

  assert.strictEqual(await lives(), '♥♥♥');
  await put(0 * 8 + sol[0]);
  assert.strictEqual(await cell(sol[0]), 'P');
  assert.strictEqual(await lives(), '♥♥♥');
  await put(wrongIn(1));
  console.log('正解でない場所 →', await cell(wrongIn(1)), await lives());
  assert.strictEqual(await cell(wrongIn(1)), 'x');
  assert.strictEqual(await lives(), '♥♥♡');

  await put(wrongIn(3));
  assert.strictEqual(await lives(), '♥♡♡');
  // 再読み込みしてもミスの数は残る
  await p.reload();
  await p.waitForTimeout(300);
  assert.strictEqual(await lives(), '♥♡♡');
  // 3回目で失敗：連勝が途切れ、盤面は残らない
  await put(wrongIn(4));
  const m = await msg();
  console.log('3回目:', m.replace(/\n/g, ' / '));
  assert.match(m, /失敗[\s\S]*4連勝でストップ/);
  assert.strictEqual((await p.evaluate(() => JSON.parse(localStorage.getItem('puzzle-box:streak:dist')))).cur, 0);
  assert.strictEqual(await p.evaluate(() => localStorage.getItem('puzzle-box:v1:dist')), null);
  await p.click(':is(#dlgBtns, #resultBtns) button.primary >> visible=true');
  assert.strictEqual(await lives(), '♥♥♥'); // 新しい盤面ではハートが戻る

  console.log('errors:', errs);
  assert.deepStrictEqual(errs, []);
  await b.close();
})();
