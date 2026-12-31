const { devices } = require('playwright');
const assert = require('node:assert');
const { launch } = require('./lib/nav.cjs');

// 「きろく」画面：遷移・戻る・統計表示・スタンプ判定・レスポンシブ崩れなしを確かめる
(async () => {
  const b = await launch();
  const p = await (await b.newContext({ ...devices['Pixel 7'] })).newPage();
  const errs = [];
  p.on('pageerror', (e) => errs.push(e.message));
  const U = 'http://localhost:5173/';
  const set = (k, v) => p.evaluate(([k, v]) => localStorage.setItem(`puzzle-box:${k}`, JSON.stringify(v)), [k, v]);
  const reopen = async () => {
    await p.goto('about:blank');
    await p.goto(U);
  };
  const waitVisible = (sel) => p.waitForSelector(`${sel}:not([hidden])`);

  await p.goto(U);
  await p.evaluate(() => localStorage.clear());
  await set('seen:title', 1);
  await set('seen:sound', 1);
  await reopen();

  // 初期状態（未プレイ）：タイトルの「きろく」から遷移し、すべて 0・未プレイ表示
  assert(await p.isVisible('#title [data-records]'));
  await p.click('#title [data-records]');
  await waitVisible('#records');
  assert.strictEqual(await p.textContent('#recBadgeCount'), '0 / 12');
  assert.strictEqual(await p.locator('#recSummary .rec-sum-tile').nth(0).textContent(), '0回累計クリア');
  assert.strictEqual(await p.locator('#recSummary .rec-sum-tile').nth(1).textContent(), '0/ 12スタンプ');
  assert.strictEqual(await p.locator('#recSummary .rec-sum-tile').nth(2).textContent(), '0連勝最高連勝');
  assert.strictEqual(await p.locator('#recBadges .rec-badge.is-done').count(), 0);
  assert.strictEqual(await p.locator('#recGames .rec-game').count(), 7);
  assert.strictEqual(await p.locator('#recGames .rec-game-pill.is-empty').count(), 7);

  // ← ボタンでタイトルに戻る
  await p.click('#records .back');
  await waitVisible('#title');
  console.log('未プレイ表示・遷移・戻る OK');

  // Lv.1 で一度もクリアせずに負けた場合（stats 側に maxLv: 1 だけある）は「未プレイ」にしない
  const stats = (o) => ({ clears: 0, noMiss: 0, noItem: 0, maxLv: 0, free: 0, games: 0, sweeps: 0, cleans: 0, ...o });
  await set('stats:mine', stats({ maxLv: 1 }));
  await reopen();
  await p.click('#title [data-records]');
  await waitVisible('#records');
  assert.strictEqual(await p.textContent('.rec-game[data-game="mine"] .rec-game-pill'), 'Lv.1');
  assert.strictEqual(await p.locator('#recGames .rec-game-pill.is-empty').count(), 6);
  await p.click('#records .back');
  await waitVisible('#title');
  console.log('Lv.1 敗退後のプレイ済み表示 OK');

  // 吹き出しが出ているときに「きろく」を押すと吹き出しが閉じる
  await p.evaluate(() => localStorage.removeItem('puzzle-box:seen:sound'));
  await reopen();
  assert(await p.isVisible('#titleCoach'));
  await p.click('#title [data-records]');
  await waitVisible('#records');
  await p.click('#records .back');
  await waitVisible('#title');
  assert(!(await p.isVisible('#titleCoach')));
  console.log('吹き出しクローズ OK');

  // 統計データと既存保存値を読み合わせて、実績と各ゲームカードに反映する
  await set('stats:dist', stats({ clears: 4, noMiss: 3, noItem: 3, maxLv: 6 }));
  await set('streak:dist', { cur: 2, best: 6, playing: false });
  await set('stats:bang', stats({ clears: 2, noItem: 2, maxLv: 5 }));
  await set('best:bang', { all: 12345, day: 0, date: '' });
  await set('stats:ball', stats({ clears: 2, noItem: 2 }));
  await set('map:ball', { open: 7, marks: {}, lv: 1, diff: 1 });
  await set('stats:park', stats({ clears: 1, noMiss: 1, noItem: 1, maxLv: 5 }));
  await set('stats:mine', stats({ clears: 1, noMiss: 1, noItem: 1, maxLv: 5 }));
  await set('stats:cross', stats({ clears: 1, noMiss: 0, noItem: 1, maxLv: 5, free: 3 }));
  await set('stats:block', stats({ games: 2, sweeps: 1, cleans: 1 }));
  await set('best:block', 4560);
  await reopen();
  await p.click('#title [data-records]');
  await waitVisible('#records');

  // サマリー：累計クリア 11 / 達成スタンプ 9 / 最高連勝 6
  assert.strictEqual(await p.locator('#recSummary .rec-sum-tile').nth(0).textContent(), '11回累計クリア');
  assert.strictEqual(await p.textContent('#recBadgeCount'), '9 / 12');
  assert.strictEqual(await p.locator('#recSummary .rec-sum-tile').nth(2).textContent(), '6連勝最高連勝');

  // 達成済み・未達成スタンプを確認
  const doneIds = await p.evaluate(() =>
    [...document.querySelectorAll('#recBadges .rec-badge.is-done')].map((el) => el.dataset.badge).sort(),
  );
  assert.deepStrictEqual(
    doneIds,
    [
      'all_lv5',
      'block_clean',
      'block_sweep',
      'clears_10',
      'first_clear',
      'noitem_10',
      'nomiss_1',
      'streak_5',
      'try_all',
    ].sort(),
  );

  // 未達成の進捗表示（パズル博士: 11 / 50、無敗の王者: 6 / 10、パーフェクト: 5 / 10）
  assert.strictEqual(await p.textContent('[data-badge="clears_50"] .rec-badge-meta'), '11 / 50');
  assert.strictEqual(await p.textContent('[data-badge="streak_10"] .rec-badge-meta'), '6 / 10');
  assert.strictEqual(await p.textContent('[data-badge="nomiss_10"] .rec-badge-meta'), '5 / 10');

  // 各ゲームカードの個別項目
  assert.strictEqual(await p.textContent('.rec-game[data-game="ball"] .rec-game-pill'), 'Lv.7');
  assert.match(await p.textContent('.rec-game[data-game="bang"]'), /12,345点/);
  assert.match(await p.textContent('.rec-game[data-game="cross"]'), /フリークリア3回/);
  assert.strictEqual(await p.textContent('.rec-game[data-game="block"] .rec-game-pill'), '最高 4,560点');
  assert.match(await p.textContent('.rec-game[data-game="block"]'), /一掃チャンス1回/);
  assert.match(await p.textContent('.rec-game[data-game="block"]'), /自力全消し1回/);

  // リロードしても「きろく」画面が維持され、設定ボタンも開く
  await p.reload();
  await waitVisible('#records');
  assert.strictEqual(await p.textContent('#recBadgeCount'), '9 / 12');
  await p.click('#records [data-settings]');
  assert(await p.evaluate(() => document.querySelector('#settings').open));
  await p.click('#settingsClose');
  console.log('統計・スタンプ・リロード・設定 OK');

  // 狭い画面（320px）と横長画面（844x390）で横スクロールやヘッダー崩れがないこと
  for (const [width, height] of [
    [320, 640],
    [844, 390],
  ]) {
    await p.setViewportSize({ width, height });
    await p.click('#records .back');
    await waitVisible('#title');
    const titleOverflow = await p.evaluate(() => {
      const h = document.querySelector('#title header');
      return h.scrollWidth > h.clientWidth + 1;
    });
    assert(!titleOverflow, `タイトルヘッダーが横にはみ出している (${width}x${height})`);
    await p.click('#title [data-records]');
    await waitVisible('#records');
    const recOverflow = await p.evaluate(() => {
      const body = document.querySelector('#recordsBody');
      if (body.scrollWidth > body.clientWidth + 1) return `recordsBody: ${body.scrollWidth} > ${body.clientWidth}`;
      for (const m of document.querySelectorAll('#records .rec-metric')) {
        if (m.scrollWidth > m.clientWidth + 1)
          return `rec-metric(${m.textContent}): ${m.scrollWidth} > ${m.clientWidth}`;
      }
      return '';
    });
    assert(!recOverflow, `きろく画面が横にはみ出している (${width}x${height}): ${recOverflow}`);
  }
  console.log('レスポンシブ確認 OK');

  console.log('errors:', errs);
  assert.deepStrictEqual(errs, []);
  await b.close();
})();
