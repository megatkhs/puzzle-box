const { devices } = require('playwright');
const assert = require('assert');
const { launch, play, pause } = require('./lib/nav.cjs');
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
  const menu = (id) => p.textContent(`#title [data-streak=${id}]`);
  const head = (id) => p.textContent(`#${id} .streak`);
  const dlg = () =>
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
  const winDist = async () => {
    for (let i = 0; i < 12 && !(await dlg()); i++) {
      await p.click('#distHint');
      await p.waitForTimeout(400);
    }
    return dlg();
  };

  await p.goto(U);
  await p.evaluate(
    () => (
      localStorage.clear(),
      ['dist', 'bang'].forEach((k) => localStorage.setItem('puzzle-box:seen:' + k, '1')),
      localStorage.setItem('puzzle-box:items:dist', JSON.stringify({ n: { hint: 999 } }))
    ),
  );
  await reopen(); // ヒントで解くので多めに持たせる
  assert.strictEqual(await menu('dist'), '');
  console.log('初期: 表示なし');

  await play(p, 'dist');
  console.log('1勝目:', await winDist());
  await p.click(':is(#dlgBtns, #resultBtns) button.primary >> visible=true');
  console.log('2勝目:', await winDist());
  // クリア後に「タイトルへ」→ メニューに「続きから」は出ない。開くと新しい盤面
  await p.click(':is(#dlgBtns, #resultBtns) button:not(.primary) >> visible=true');
  assert(await p.isVisible('#title'));
  assert.strictEqual(await p.textContent('#titleStart'), 'はじめる');
  await play(p, 'dist');
  assert.strictEqual(await dlg(), null);
  assert.strictEqual(await p.locator('#distBoard img').count(), 0);
  console.log('クリア → タイトルへ → 開き直すと新しい盤面 OK');
  console.log('見出し:', await head('dist'));
  // 手を付けていない盤面の引き直しでは途切れない
  await pause(p, 'dist', '#pauseNew');
  assert.strictEqual(await head('dist'), '2連勝');
  console.log('未着手で引き直し → 2連勝のまま OK');
  // 1手動かして閉じ、開き直してから新しい盤面 → 途切れる
  await p.click('#distBoard .cell:nth-child(1)');
  await reopen();
  console.log('メニュー（途中）:', await menu('dist'));
  await play(p, 'dist');
  await pause(p, 'dist', '#pauseNew');
  console.log('確認:', await dlg());
  await p.click(':is(#dlgBtns, #resultBtns) button.primary >> visible=true');
  console.log('1手動かした盤面を捨てた後:', await head('dist'));
  assert.strictEqual(await head('dist'), '');
  assert.strictEqual(await menu('dist'), '最高 2連勝');

  // 雀牌BANG：トレイ満杯→1手戻す でも途切れない
  await reopen();
  await play(p, 'bang');
  await p.evaluate(async () => {
    for (let k = 0; k < 40 && document.querySelectorAll('#tray .tile').length < 4; k++) {
      const n = (k) => [...document.querySelectorAll('#tray .tile')].filter((e) => e.dataset.k === k).length;
      const e = [...document.querySelectorAll('#bangBoard .tile:not(.gone):not(.blocked)')].find(
        (e) => n(e.dataset.k) < 1,
      ); /* そろって消えない絵柄だけ入れる */
      if (!e) break;
      e.click();
      await new Promise((r) => setTimeout(r, 30));
    }
  });
  await p.waitForSelector('#bang.full');
  assert.strictEqual(await dlg(), null);
  await p.click('#bangUndo'); // 案内は出さず、画面下の1手戻すを押す
  const bang = await p.evaluate(() => JSON.parse(localStorage.getItem('puzzle-box:streak:bang')));
  assert.strictEqual(bang.playing, true);
  console.log('bang 満杯→1手戻す: 記録', JSON.stringify(bang), '（途切れていない）');

  // 雀牌BANG をクリアして 1連勝（同じ絵柄2枚だけの盤面を保存しておき、開いて2枚取る）
  await p.evaluate(() =>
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
    ),
  );
  await reopen();
  await play(p, 'bang');
  for (const n of [1, 2]) await p.click(`#bangBoard .tile:nth-child(${n})`);
  await p.waitForTimeout(1500);
  const res = await dlg();
  console.log('bang:', res);
  assert.match(res, /\n1連勝/); // 見出しはほめ言葉（毎回変わる）
  // 盤面の保存形式を v2 に上げた想定：v1 の盤面だけ消しても連勝は残る
  await p.evaluate(() =>
    Object.keys(localStorage)
      .filter((k) => k.startsWith('puzzle-box:v1:'))
      .forEach((k) => localStorage.removeItem(k)),
  );
  await reopen();
  console.log('盤面保存を消した後のメニュー:', await menu('dist'), '/', await menu('bang'));
  assert.match(await menu('bang'), /1連勝/);
  await play(p, 'bang');
  console.log('errors:', errs);
  assert.deepStrictEqual(errs, []);
  await b.close();
})();
