const { devices } = require('playwright');
const assert = require('assert');
const { launch, play } = require('./lib/nav.cjs');
// 練習盤面：初めての人の Lv.1 は固定の盤面で、盤面の上に説明が出る。ミスは数えない。遊び方は自動で開かない。クリアすると次からはふつうの盤面
(async () => {
  const b = await launch();
  const p = await (await b.newContext({ ...devices['iPhone 13'] })).newPage();
  const errs = [];
  p.on('pageerror', (e) => errs.push(e.message));
  const U = 'http://localhost:5173/';
  const reopen = async () => {
    await p.goto('about:blank');
    await p.goto(U);
  };
  const step = (id) => p.evaluate((id) => document.querySelector(`#${id} .tutor`)?.dataset.step ?? null, id);
  const spots = (id) => p.evaluate((id) => document.querySelectorAll(`#${id} .tut-spot`).length, id);
  const helpOpen = () => p.evaluate(() => document.querySelector('#help').open);
  const won = () =>
    p.waitForFunction(
      () => !document.querySelector('#result').hidden && !document.querySelector('#result').classList.contains('lose'),
      null,
      { timeout: 8000 },
    );
  const next = async () => {
    await p.click('#resultBtns button.primary');
    await p.waitForTimeout(300);
  };
  const wait = (ms) => p.waitForTimeout(ms);
  await p.goto(U);
  await p.evaluate(() => (localStorage.clear(), localStorage.setItem('puzzle-box:seen:title', '1')));
  await reopen();

  // ── BOMB BOOM BANG：5×5。1マスだけの色を光らせる。置けない所に置いてもハートは減らない ──
  await play(p, 'dist');
  await wait(300);
  assert(!(await helpOpen()), 'dist: 遊び方が自動で開いた');
  assert.strictEqual(await p.locator('#distBoard .cell').count(), 25);
  assert.strictEqual(await step('dist'), 'start');
  assert.strictEqual(await spots('dist'), 1);
  const cell = (i) => p.locator(`#distBoard .cell:nth-child(${i + 1})`);
  await cell(2).dblclick();
  await wait(200);
  assert.strictEqual(await step('dist'), 'placed');
  await cell(0).click();
  await wait(350);
  assert.strictEqual(await step('dist'), 'marked');
  await cell(3).dblclick();
  await wait(700); // 爆弾の隣
  assert.strictEqual(await step('dist'), 'miss');
  assert.strictEqual(await p.locator('#distLives i.lost').count(), 0, 'dist: 練習なのにハートが減った');
  for (const [r, c] of [
    [1, 4],
    [2, 1],
    [3, 3],
    [4, 0],
  ]) {
    await cell(r * 5 + c).dblclick();
    await wait(350);
  }
  await won();
  assert.strictEqual(await p.locator('#dist .tutor').count(), 0, 'dist: クリア後も説明が残っている');
  await next();
  assert.strictEqual(await p.locator('#distBoard .cell').count(), 36, 'dist: 練習のあとが 6×6 になっていない');
  assert.strictEqual(await p.locator('#dist .tutor').count(), 0);
  console.log('dist: 練習 5×5 → クリア → Lv.2 (6×6) OK');
  await p.goBack();

  // ── 雀牌BANG：上の2枚がペア。暗いパイを押すと説明。クリアで Lv.2 ──
  await play(p, 'bang');
  await wait(400);
  assert(!(await helpOpen()));
  assert.strictEqual(await step('bang'), 'start');
  assert.strictEqual(await spots('bang'), 2);
  const tile = (i) => p.evaluate((i) => document.querySelectorAll('#bangBoard .tile')[i].click(), i);
  await tile(0);
  await wait(300);
  assert.strictEqual(await step('bang'), 'one');
  await tile(3);
  await wait(100);
  assert.strictEqual(await step('bang'), 'blocked'); // 上に重なっている
  await tile(1);
  await wait(600);
  assert.strictEqual(await step('bang'), 'bang');
  for (const i of [2, 7, 4, 5, 3, 6]) {
    await tile(i);
    await wait(450);
  }
  await won();
  assert.strictEqual(await p.locator('#bang .tutor').count(), 0);
  assert.match(await p.textContent('#bang [data-level=bang]'), /Lv\.1/); // クリア直後の裏ヘッダーはまだ前のレベルのまま
  await next();
  assert.match(await p.textContent('#bang [data-level=bang]'), /Lv\.2/);
  assert((await p.locator('#bangBoard .tile').count()) > 8, 'bang: 次がふつうの盤面になっていない');
  console.log('bang: 練習 → クリア → Lv.2・ふつうの盤面 OK');
  await p.goBack();

  // ── ボムスコ：マップの Lv.1 が練習。2色・4本 ──
  await play(p, 'ball');
  await p.click('#ballMap .node >> nth=0');
  await wait(400);
  assert(!(await helpOpen()));
  assert.strictEqual(await step('ball'), 'start');
  assert.strictEqual(await spots('ball'), 1);
  const flask = async (i) => {
    await p.click(`#ballBoard .flask >> nth=${i}`);
    await wait(450);
  };
  await flask(0);
  assert.strictEqual(await step('ball'), 'picked');
  await flask(1);
  assert.strictEqual(await step('ball'), 'no'); // 赤の上に橙は置けない（橙のフラスコを選び直す）
  await flask(1); // 選び直したのを外す
  await flask(0);
  await flask(2);
  assert.strictEqual(await step('ball'), 'moved');
  await flask(1);
  await flask(0);
  await wait(1500);
  assert.strictEqual(await step('ball'), 'boom'); // 赤がそろって爆発
  await flask(1);
  await flask(0); // 残った橙（爆発で1本減って、空きは2本目以降）
  await won();
  assert.strictEqual(await p.locator('#ball .tutor').count(), 0);
  console.log('ボムスコ: 練習 → クリア OK');
  await p.click('#resultBtns button >> text=マップへ');
  await p.goBack();

  // ── ダイナマイト駐車場：ぶつかってもハートは減らない ──
  await play(p, 'park');
  await wait(500);
  assert(!(await helpOpen()));
  assert.strictEqual(await step('park'), 'start');
  assert.strictEqual(await spots('park'), 2);
  const stick = (i) => p.evaluate((i) => document.querySelectorAll('#parkBoard .stick')[i].click(), i);
  await stick(3);
  await wait(700); // 右向き：前がふさがっている
  assert.strictEqual(await step('park'), 'bump');
  assert.strictEqual(await p.locator('#parkLives i.lost').count(), 0, 'park: 練習なのにハートが減った');
  for (let k = 0; k < 5; k++) {
    await stick(0);
    await wait(900);
  } // いつも先頭が出られる順に並べてある
  await won();
  assert.strictEqual(await p.locator('#park .tutor').count(), 0);
  assert.match(await p.textContent('#park [data-level=park]'), /Lv\.1/); // クリア直後の裏ヘッダーはまだ前のレベルのまま
  console.log('駐車場: 練習 → クリア → Lv.2 OK');
  await p.click('#resultBtns button >> text=タイトルへ');
  assert.match(await p.textContent('#title [data-level=park]'), /Lv\.2/);

  // ── マインスイーパー：開いた状態から。旗 → 2 → 安全なマスを掘る。爆弾を掘ってもハートは減らない ──
  await play(p, 'mine');
  await wait(400);
  assert(!(await helpOpen()));
  assert.strictEqual(await step('mine'), 'start');
  assert.strictEqual(await spots('mine'), 2);
  assert((await p.locator('#mineBoard .mcell.open').count()) > 10, 'mine: 最初から開いていない');
  const mc = (i) => p.locator(`#mineBoard .mcell[data-i="${i}"]`);
  await mc(10).click({ button: 'right' });
  await wait(200);
  assert.strictEqual(await step('mine'), 'flag');
  await mc(4).click();
  await wait(700);
  assert.strictEqual(await step('mine'), 'miss');
  assert.strictEqual(await p.locator('#mineLives i.lost').count(), 0, 'mine: 練習なのにハートが減った');
  await mc(9).click({ button: 'right' });
  await wait(200);
  assert.strictEqual(await step('mine'), 'safe');
  await mc(14).click();
  await wait(300);
  assert.strictEqual(await step('mine'), 'dug');
  await mc(24).click();
  await won();
  assert.strictEqual(await p.locator('#mine .tutor').count(), 0);
  console.log('mine: 練習 → クリア OK');

  // 遊んだことがある人（遊び方を見た）は、Lv.1 でもふつうの盤面
  await p.evaluate(() => {
    localStorage.clear();
    localStorage.setItem('puzzle-box:seen:title', '1');
    for (const k of ['dist', 'bang', 'park', 'mine']) localStorage.setItem('puzzle-box:seen:' + k, '1');
  });
  await reopen();
  await play(p, 'bang');
  await wait(300);
  assert.strictEqual(await p.locator('#bang .tutor').count(), 0);
  assert((await p.locator('#bangBoard .tile').count()) > 8);
  console.log('遊んだことがある人は練習なし OK');
  console.log('errors:', errs);
  assert.deepStrictEqual(errs, []);
  await b.close();
})();
