const { devices } = require('playwright');
const assert = require('assert');
const { launch, play } = require('./lib/nav.cjs');
// マインスイーパー：初手安全・旗モード＆長押し・コード一括オープン・通常ライフ3／クラシック1ミス即終了・ヒント・クリア・中断復元・遊び方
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
  const set = (k, v) => p.evaluate(([k, v]) => localStorage.setItem('puzzle-box:' + k, JSON.stringify(v)), [k, v]);
  const get = (k) => p.evaluate((k) => JSON.parse(localStorage.getItem('puzzle-box:' + k)), k);
  const resultText = () =>
    p.evaluate(() =>
      document.querySelector('#result').hidden
        ? null
        : [
            document.querySelector('#result h2').getAttribute('aria-label'),
            ...[...document.querySelectorAll('#result .line')].map((e) => e.textContent),
          ].join('\n'),
    );
  const cell = (i) => p.locator(`#mineBoard .mcell[data-i="${i}"]`);

  await p.goto(U);
  await p.evaluate(() => (localStorage.clear(), localStorage.setItem('puzzle-box:seen:mine', '1'))); // 練習盤面（初めての人）は tutorial.cjs で見る
  await reopen();

  // 遊び方は ？ で開く。Tips タブもある
  await play(p, 'mine');
  await p.click('#mine .help');
  await p.waitForSelector('#help[open]');
  assert(!(await p.isHidden('#helpTabs')), 'Tips タブが表示されていない');
  await p.click('#helpTabs button[data-tab=tips]');
  await p.waitForTimeout(200);
  await p.click('#helpClose');
  await p.waitForTimeout(300);

  // 未開始は盤面が空で、最初のタップで必ず 0（まとまって開く）
  const before = await get('v1:mine');
  assert.strictEqual(before.first, -1);
  assert.strictEqual(before.mines.length, 0);
  await cell(17).tap();
  await p.waitForTimeout(200);
  const after = await get('v1:mine');
  assert.strictEqual(after.first, 17);
  assert.strictEqual(after.mines.length, after.total);
  const openedCount = await p.locator('#mineBoard .mcell.open').count();
  assert(openedCount >= 9, `初手で3×3以上開くはず: ${openedCount}`);
  console.log(`初手3×3安全・連鎖オープン OK (${openedCount}マス)`);

  // 旗モード切替（スイッチ）で旗を立て、残爆弾数が減る
  const totalText = await p.textContent('#mineLeft span');
  await p.click('#mineMode [data-mode="flag"]');
  assert.strictEqual(await p.getAttribute('#mineMode [data-mode="flag"]', 'aria-pressed'), 'true');
  const hiddenIdx = after.st.findIndex((v) => v === 0);
  await cell(hiddenIdx).tap();
  assert(await cell(hiddenIdx).evaluate((e) => e.classList.contains('flag')));
  assert.strictEqual(Number(await p.textContent('#mineLeft span')), Number(totalText) - 1);
  await cell(hiddenIdx).tap(); // 外す
  assert(!(await cell(hiddenIdx).evaluate((e) => e.classList.contains('flag'))));
  await p.click('#mineMode [data-mode="dig"]');
  assert.strictEqual(await p.getAttribute('#mineMode [data-mode="dig"]', 'aria-pressed'), 'true');

  // 長押しで旗を立てる／外す（掘るモードのまま）
  const box = await cell(hiddenIdx).boundingBox();
  await p.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await p.mouse.down();
  await p.waitForTimeout(380);
  await p.mouse.up();
  assert(await cell(hiddenIdx).evaluate((e) => e.classList.contains('flag')), '長押しで旗が立たない');
  console.log('旗モード切替・長押し旗 OK');

  // 中断復元（同じ盤面と旗が戻る）
  await reopen();
  assert.strictEqual(await p.textContent('#titleStart'), 'つづきから', '続きからが出ていない');
  await play(p, 'mine');
  assert(await cell(hiddenIdx).evaluate((e) => e.classList.contains('flag')), '旗が復元されない');
  console.log('中断復元 OK');

  // ヒントが1個減り、正しい手が進む
  assert.strictEqual(await p.textContent('#mineHint .count'), '3');
  await p.click('#mineHint');
  await p.waitForTimeout(200);
  assert.strictEqual(await p.textContent('#mineHint .count'), '2');
  console.log('ヒント OK');

  // コード一括オープン → クリア（Lv.1 → Lv.2、3連勝報酬）
  const smallWin = { lv: 1, cols: 5, rows: 5, total: 1, first: 24, mines: [0], st: new Array(25).fill(0), miss: 0 };
  smallWin.st[0] = 2; // 爆弾に旗
  smallWin.st[1] = 1; // 数字1が開済
  await set('v1:mine', smallWin);
  await set('level:mine', 1);
  await set('streak:mine', { cur: 2, best: 2, playing: true });
  await set('items:mine', { n: { hint: 3 }, plan: ['hint'], turn: 0 });
  await reopen();
  await play(p, 'mine');
  await cell(1).tap(); // コード一括オープン → 残り全部安全でクリア
  await p.waitForTimeout(600);
  const res = await resultText();
  assert(res && /3連勝/.test(res) && !/Lv\./.test(res), `クリア表示異常: ${res}`);
  assert.strictEqual(await get('level:mine'), 2, 'クリアでレベルが上がらない');
  assert.strictEqual((await get('items:mine')).n.hint, 4, '3連勝でヒントが増えない');
  console.log('コード一括オープン・クリア・Lv上昇・連勝報酬 OK');

  // 誤った旗を公開してミス3回で失敗（Lv.3 → Lv.2）
  const threeBoom = {
    lv: 3,
    cols: 5,
    rows: 5,
    total: 3,
    first: 24,
    mines: [0, 1, 2],
    st: new Array(25).fill(0),
    miss: 0,
  };
  threeBoom.st[24] = 1;
  threeBoom.st[3] = 2; // 3に誤った旗
  await set('v1:mine', threeBoom);
  await set('level:mine', 3);
  await set('streak:mine', { cur: 3, best: 3, playing: true });
  await reopen();
  await play(p, 'mine');
  for (const m of [0, 1, 2]) {
    await cell(m).tap();
    await p.waitForTimeout(550);
  }
  await p.waitForTimeout(650);
  const lost = await resultText();
  assert(
    lost &&
      /ドカン/.test(lost) &&
      /ミスが3回/.test(lost) &&
      /3連勝でストップ/.test(lost) &&
      /Lv\.2 に下がります/.test(lost),
    `失敗表示異常: ${lost}`,
  );
  assert(await cell(3).evaluate((e) => e.classList.contains('wrong-flag')), '誤った旗に×が出ない');
  assert.strictEqual((await get('streak:mine')).cur, 0);
  assert.strictEqual(await get('level:mine'), 2, '失敗でレベルが下がらない');
  console.log('ライフ3失敗・誤旗表示・Lv下降 OK');

  // 初手前に中央マスへ旗を立てた状態でヒントを押しても、旗を外して中央が開く
  await p.evaluate(() => localStorage.removeItem('puzzle-box:v1:mine'));
  await set('items:mine', { n: { hint: 2 }, plan: ['hint'], turn: 0 });
  await reopen();
  await play(p, 'mine');
  const center = await p.evaluate(() => {
    const b = document.getElementById('mineBoard');
    const cols = getComputedStyle(b).gridTemplateColumns.split(' ').length;
    const rows = b.querySelectorAll('.mcell').length / cols;
    return (rows >> 1) * cols + (cols >> 1);
  });
  await p.click('#mineMode [data-mode="flag"]');
  await cell(center).tap();
  assert(await cell(center).evaluate((e) => e.classList.contains('flag')), '中央に旗が立たない');
  await p.click('#mineHint');
  await p.waitForTimeout(200);
  assert(
    await cell(center).evaluate((e) => e.classList.contains('open') && !e.classList.contains('flag')),
    '初手ヒントで中央マスが開かない',
  );
  assert.strictEqual((await get('v1:mine')).first, center, '初手ヒントの盤面が保存されていない');
  assert.strictEqual(await p.textContent('#mineHint .count'), '1', 'ヒント数が1減っていない');
  console.log('初手前に中央旗→ヒント OK');

  console.log('errors:', errs);
  assert.deepStrictEqual(errs, []);
  await b.close();
})();
