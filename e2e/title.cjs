const { devices } = require('playwright');
const assert = require('assert');
const { launch, pick, pause } = require('./lib/nav.cjs');
// タイトル画面：起動すると最後に遊んだゲームのタイトル。左上の「ほかのゲーム」からハーフモーダルを出してゲームを切り替える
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
  const game = () => p.getAttribute('#title', 'data-game');
  const sheetOpen = () => p.evaluate(() => document.querySelector('#games').open);
  const visibleCard = () =>
    p.evaluate(() =>
      [...document.querySelectorAll('.title-card')]
        .filter((c) => !c.hidden)
        .map((c) => c.dataset.game)
        .join(),
    );
  const coach = () => p.isVisible('#titleCoach');

  // まっさらな初回起動：「遊びたいゲームを選んでください」のシートが開いている。閉じると見出しなしの吹き出しが出る。2回目からはどちらも出ない
  await p.goto(U);
  await p.evaluate(() => localStorage.clear());
  await reopen();
  await p.waitForTimeout(300);
  assert.strictEqual(await game(), 'dist');
  assert(await sheetOpen(), '初回にシートが開いていない');
  assert(!(await coach()));
  assert.strictEqual(await p.textContent('#gamesTitle'), '遊びたいゲームを選んでください');
  await p.click('#games [data-pick=mine]');
  await p.waitForFunction(() => !document.querySelector('#games').open);
  assert.strictEqual(await game(), 'mine');
  await p.waitForSelector('#titleCoach', { timeout: 2000 }); // 閉じた知らせ（close）は少し遅れて届く
  assert(await p.isHidden('#titleCoachHead'));
  assert.match(await p.textContent('#titleCoach'), /ここからほかのゲームに切り替えられます/);
  await p.click('#gamesOpen');
  assert(!(await coach()));
  assert.strictEqual(await p.textContent('#gamesTitle'), 'ゲームをえらぶ'); // 2回目に開くと、いつもの見出し
  await p.mouse.click(200, 40);
  await p.waitForFunction(() => !document.querySelector('#games').open);
  assert(!(await coach()));
  await reopen();
  assert(!(await sheetOpen()), '2回目もシートが開いた');
  assert(!(await coach()));
  // えらばずに閉じても吹き出しが出る
  await p.evaluate(() => localStorage.clear());
  await reopen();
  await p.waitForTimeout(300);
  await p.mouse.click(200, 40);
  await p.waitForFunction(() => !document.querySelector('#games').open);
  await p.waitForSelector('#titleCoach', { timeout: 2000 });
  console.log('まっさらな初回: えらぶシート → 閉じると吹き出し・2回目は出ない OK');

  // 前の版から更新した人（記録はあるが、最後に遊んだゲームの記録がない）：遊びかけのゲームのタイトルで、吹き出しが出る。OK で消え、2回目からは出ない
  await p.evaluate(() => {
    localStorage.clear();
    localStorage.setItem('puzzle-box:seen:park', '1');
    localStorage.setItem('puzzle-box:streak:dist', JSON.stringify({ cur: 0, best: 3, playing: false }));
    localStorage.setItem('puzzle-box:v1:park', JSON.stringify({ C: 4, R: 3, sticks: [], miss: 0 }));
  });
  await reopen();
  await p.waitForTimeout(300);
  assert.strictEqual(await game(), 'park', '遊びかけのゲームで開いていない');
  assert(!(await sheetOpen()));
  assert(await coach(), '吹き出しが出ていない');
  assert.match(await p.textContent('#titleCoach'), /ホーム画面が新しくなりました/);
  assert.match(await p.textContent('#titleCoach'), /効果音も鳴るようになりました/);
  await p.click('#titleCoachOk');
  assert(!(await coach()));
  await reopen();
  assert(!(await coach()), '2回目も吹き出しが出た');
  // 吹き出しは「ほかのゲーム」を押しても消える
  await p.evaluate(() => localStorage.removeItem('puzzle-box:seen:title'));
  await reopen();
  assert(await coach());
  await p.click('#gamesOpen');
  assert(!(await coach()));
  assert(await sheetOpen());
  console.log('更新した人: 遊びかけのタイトル・吹き出し・OK／ほかのゲームで消える OK');

  // 今のホーム画面で遊んでいた人（効果音の案内をまだ見ていない）：右上の設定ボタンを指して吹き出しが出る。OK／設定ボタンで消え、2回目は出ない
  await p.evaluate(() => {
    localStorage.clear();
    localStorage.setItem('puzzle-box:seen:title', '1');
    localStorage.setItem('puzzle-box:last', JSON.stringify('park'));
  });
  await reopen();
  await p.waitForTimeout(300);
  assert.strictEqual(await game(), 'park');
  assert(await coach(), '効果音の吹き出しが出ていない');
  assert(
    await p.locator('#titleCoach').evaluate((e) => e.classList.contains('right')),
    '効果音の吹き出しが右上配置になっていない',
  );
  assert(
    await p.locator('#title').evaluate((e) => e.classList.contains('coaching-sound')),
    '設定ボタンの光る演出が付いていない',
  );
  const coachPos = await p.evaluate(() => {
    const c = document.querySelector('#titleCoach').getBoundingClientRect();
    const s = document.querySelector('#title [data-settings]').getBoundingClientRect();
    return { coachR: c.right, btnR: s.right };
  });
  assert(
    Math.abs(coachPos.coachR - coachPos.btnR) <= 1,
    `効果音の吹き出し右端が設定ボタンとずれている: ${JSON.stringify(coachPos)}`,
  );
  assert.match(await p.textContent('#titleCoach'), /音が鳴るようになりました/);
  await p.click('#titleCoachOk');
  assert(!(await coach()));
  await reopen();
  assert(!(await coach()), '2回目も効果音の吹き出しが出た');
  await p.evaluate(() => localStorage.removeItem('puzzle-box:seen:sound'));
  await reopen();
  assert(await coach());
  await p.click('#title [data-settings]');
  assert(!(await coach()));
  assert(await p.evaluate(() => document.querySelector('#settings').open));
  await p.click('#settingsClose');
  await p.evaluate(() => localStorage.removeItem('puzzle-box:seen:sound'));
  await reopen();
  assert(await coach());
  await p.click('#gamesOpen');
  assert(!(await coach()));
  assert(await sheetOpen());
  await p.mouse.click(200, 40);
  await p.waitForFunction(() => !document.querySelector('#games').open);
  await p.evaluate(() => localStorage.removeItem('puzzle-box:seen:sound'));
  await reopen();
  assert(await coach());
  await p.click('#titleStart');
  assert(await p.isVisible('#park'));
  assert(!(await coach()));
  await p.click('#park [data-pause]');
  await p.click('#pauseHome');
  console.log('効果音追加の案内: 右上吹き出し・OK／設定／ほかのゲーム／はじめるで消える OK');

  await p.goto(U);
  await p.evaluate(
    () => (
      localStorage.clear(),
      ['dist', 'bang', 'ball', 'park', 'mine', 'cross', 'block'].forEach((k) =>
        localStorage.setItem('puzzle-box:seen:' + k, '1'),
      )
    ),
  );
  await reopen();

  // 遊びかけがなければ一番上のゲーム
  assert(await p.isVisible('#title'));
  assert.strictEqual(await game(), 'dist');
  assert.strictEqual(await visibleCard(), 'dist');
  console.log('初回: BOMB BOOM BANG のタイトル OK');

  // シートは外を押しても、取っ手を下へなぞっても閉じる
  await p.click('#gamesOpen');
  assert(await sheetOpen());
  await p.mouse.click(200, 40);
  await p.waitForFunction(() => !document.querySelector('#games').open);
  await p.click('#gamesOpen');
  await p.waitForTimeout(300);
  const h = await p.locator('.games-head').boundingBox();
  await p.mouse.move(h.x + h.width / 2, h.y + 10);
  await p.mouse.down();
  await p.mouse.move(h.x + h.width / 2, h.y + 200, { steps: 6 });
  await p.mouse.up();
  await p.waitForFunction(() => !document.querySelector('#games').open);
  console.log('シート: 外を押す・下へなぞるで閉じる OK');

  // シートでえらぶとタイトルが切り替わる。再読み込みしてもそのまま。遊ばずに起動し直すと最後に遊んだゲームに戻る
  await pick(p, 'mine');
  assert.strictEqual(await game(), 'mine');
  assert.strictEqual(await visibleCard(), 'mine');
  assert.strictEqual(await p.textContent('#titleStart'), 'はじめる');
  await p.reload();
  assert.strictEqual(await game(), 'mine');
  await reopen();
  assert.strictEqual(await game(), 'dist');
  console.log('切り替え: 再読み込みでは残り、起動し直すと最後に遊んだゲーム OK');

  // 遊ぶと、次に起動したときそのゲームのタイトルが開く。遊びかけなら「つづきから」
  await pick(p, 'bang');
  await p.click('#titleStart');
  assert(await p.isVisible('#bang'));
  await p.evaluate(() => document.querySelector('#bangBoard .tile:not(.gone):not(.blocked)').click());
  await reopen();
  assert.strictEqual(await game(), 'bang');
  assert.strictEqual(await p.textContent('#titleStart'), 'つづきから');
  await p.click('#gamesOpen');
  assert(await p.isVisible('#games [data-pick=bang] em'));
  assert(await p.locator('#games [data-pick=bang]').evaluate((e) => e.classList.contains('current')));
  await p.click('#games [data-pick=bang]');
  await p.waitForFunction(() => !document.querySelector('#games').open);
  assert.strictEqual(await game(), 'bang');
  console.log('最後に遊んだ雀牌BANG のタイトルで起動・つづきから OK');

  // ボムスコ：はじめるでマップへ。遊びかけがあればマップを挟んで盤面へ進み、← でマップ → タイトル
  await pick(p, 'ball');
  await p.click('#titleStart');
  assert(await p.isVisible('#ballmap'));
  await p.click('#ballMap .node >> nth=0');
  await p.waitForTimeout(200);
  assert(await p.isVisible('#ball'));
  await p.click('#ballBoard .flask >> nth=0');
  await p.click('#ballBoard .flask >> nth=1');
  await p.waitForTimeout(200);
  await reopen();
  assert.strictEqual(await game(), 'ball');
  assert.strictEqual(await p.textContent('#titleStart'), 'つづきから');
  await p.click('#titleStart');
  assert(await p.isVisible('#ball'));
  await pause(p, 'ball', '#pauseHome');
  assert(await p.isVisible('#ballmap'));
  await p.click('#ballmap .back');
  assert(await p.isVisible('#title'));
  assert.strictEqual(await game(), 'ball');
  console.log('ボムスコ: マップ経由・つづきから・← で戻る OK');

  // 「あそびかた」は表示中のゲームのものが開く
  await p.click('#titleHelp');
  await p.waitForTimeout(300);
  assert(await p.evaluate(() => document.querySelector('#help').open));
  console.log('errors:', errs);
  assert.deepStrictEqual(errs, []);
  await b.close();
})();
