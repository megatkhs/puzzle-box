const { devices } = require('playwright');
const assert = require('assert');
const { launch, play, pause } = require('./lib/nav.cjs');
// ボムスコ：マップ（レベル×難易度・解放・クリアの印）・動かし方（まとめて移る・移せない）・そろうとフラスコごと消える・1手戻す・フラスコ追加・色を消す・詰み・再開
(async () => {
  const b = await launch();
  const p = await (await b.newContext({ ...devices['Pixel 7'], reducedMotion: 'reduce' })).newPage(); // 動きなしで、操作の結果だけを見る
  const errs = [];
  p.on('pageerror', (e) => errs.push(e.message));
  const U = 'http://localhost:5173/';
  const set = (k, v) => p.evaluate(([k, v]) => localStorage.setItem('puzzle-box:' + k, JSON.stringify(v)), [k, v]);
  const get = (k) => p.evaluate((k) => JSON.parse(localStorage.getItem('puzzle-box:' + k)), k);
  // ホーム → マップ → つづきから（遊びかけがなければ Lv.1）。tubes を渡すと、その盤面（Lv.lv・難易度 diff）を遊びかけにしておく
  const open = async (tubes, hist = [], lv = 1, diff = 1) => {
    if (tubes) await set('v1:ball', { tubes, hist, lv, diff, used: false });
    await p.goto('about:blank');
    await p.goto(U);
    await play(p, 'ball');
    await p.waitForTimeout(100);
    if (await p.isVisible('#ballmap')) await p.click('#ballMap .node >> nth=0');
    await p.waitForTimeout(200); // 遊びかけがあればタイトルから盤面まで進む
  };
  const toMap = async () => {
    await p.click('#result button >> text=マップへ');
    await p.waitForTimeout(150);
  };
  const board = () =>
    p.evaluate(() =>
      [...document.querySelectorAll('#ballBoard .flask')].map((f) => [...f.children].map((b) => +b.dataset.c)),
    );
  const tap = async (i) => {
    await p.click(`#ballBoard .flask >> nth=${i}`);
    await p.waitForTimeout(60);
  };
  const count = (id) => p.textContent(`#${id} .count`);
  const res = () =>
    p.evaluate(() =>
      document.querySelector('#result').hidden
        ? null
        : [
            document.querySelector('#result h2').getAttribute('aria-label'),
            ...[...document.querySelectorAll('#result .line')].map((e) => e.textContent),
          ].join(' / '),
    );
  const full = () => p.evaluate(() => document.querySelector('#ball').classList.contains('full'));

  await p.goto(U);
  await p.evaluate(() => (localStorage.clear(), localStorage.setItem('puzzle-box:seen:ball', '1')));
  // マップ：最初は Lv.1 だけ遊べる。難易度は かんたん〜むずかしい（ゲキムズはまだ出ない）。Lv.1 ふつう：3色＋空3本
  await p.goto(U);
  await play(p, 'ball');
  assert.deepStrictEqual(await p.$$eval('#ballDiffs button', (bs) => bs.map((b) => b.textContent)), [
    'かんたん',
    'ふつう',
    'むずかしい',
  ]);
  assert.strictEqual(await p.locator('#ballMap .node.locked').count(), 19);
  await p.click('#ballMap .node >> nth=1');
  assert(await p.isVisible('#ballmap'), 'まだ開いていないレベルが始まる');
  await p.click('#ballMap .node >> nth=0');
  await p.waitForTimeout(200);
  assert.strictEqual(await p.textContent('#ball .game-meta'), 'Lv.1ふつう');
  const first = await board();
  assert.strictEqual(first.length, 6);
  assert.strictEqual(first.filter((t) => !t.length).length, 3);
  for (const c of [0, 1, 2]) assert.strictEqual(first.flat().filter((x) => x === c).length, 4);
  console.log('Lv.1 ふつう:', JSON.stringify(first));
  // ← でマップへ戻る。遊びかけは「つづきから」で同じ盤面に戻る。難易度を むずかしい にすると空2本
  await pause(p, 'ball', '#pauseHome');
  assert(await p.isVisible('#ballmap'));
  assert.match(await p.textContent('#ballContinue'), /つづきから\s*Lv\.1 ふつう/);
  await p.click('#ballContinue');
  assert.deepStrictEqual(await board(), first);
  await pause(p, 'ball', '#pauseHome');
  await p.click('#ballDiffs button >> text=むずかしい');
  await p.click('#ballMap .node >> nth=0');
  await p.waitForTimeout(200);
  assert.strictEqual((await board()).filter((t) => !t.length).length, 2, 'むずかしいは空2本');
  console.log('マップ・難易度・つづきから OK');

  // 移せない（一番上の色が違う）→ そのまま。同じ色の上へは移る。1色で4個そろうとフラスコごと消える
  await open([[0, 0, 0, 1], [1, 1, 1], [0], []]);
  await tap(2);
  await tap(1);
  assert.deepStrictEqual(await board(), [[0, 0, 0, 1], [1, 1, 1], [0], []]);
  assert.strictEqual(
    await p.locator('#ballBoard .flask.sel').count(),
    1,
    '移せないときは、タップしたフラスコを選び直す',
  );
  await tap(1); // 選び直したのを外す
  await tap(0);
  await tap(1);
  assert.deepStrictEqual(await board(), [[0, 0, 0], [0], []]);
  // 最後の1色がそろって消えるとクリア → アイテムなしの印（👑）・Lv.2 が開く
  await tap(1);
  await tap(0);
  await p.waitForTimeout(200);
  const won = await res();
  console.log('クリア:', won);
  assert.match(won, /Lv\.1 ふつう　👑 アイテムなし \/ Lv\.2 が開きました/);
  assert.strictEqual((await get('map:ball')).open, 2);
  assert.strictEqual((await get('map:ball')).marks['1:1'], 2);
  assert.strictEqual(await get('v1:ball'), null, 'クリアした盤面は残さない');
  // 次のレベルへ：Lv.2 の新しい盤面
  await p.click('#result button >> text=Lv.2 へ');
  await p.waitForTimeout(150);
  assert.strictEqual(await p.textContent('#ball .game-meta'), 'Lv.2ふつう');
  // アイテムを使ってクリアすると ✓（👑 にならない）。むずかしいで初めてクリアすると、そのレベルのゲキムズが出る
  await open([[0, 0, 0, 1], [1, 1, 1], [0], []], [], 2, 2);
  await p.click('#ballTube');
  await tap(0);
  await tap(1);
  await tap(1);
  await tap(0);
  await p.waitForTimeout(200);
  const won2 = await res();
  console.log('アイテムを使ってクリア:', won2);
  assert.match(won2, / \/ Lv\.2 むずかしい \/ Lv\.3 が開きました \/ Lv\.2 のゲキムズが出ました$/);
  assert(!won2.includes('👑'));
  assert.strictEqual((await get('map:ball')).marks['2:2'], 1);
  await toMap();
  assert.deepStrictEqual(await p.$$eval('#ballDiffs button', (bs) => bs.map((b) => b.textContent)), [
    'かんたん',
    'ふつう',
    'むずかしい',
    'ゲキムズ',
  ]);
  assert.strictEqual(await p.textContent('#ballMap .node[data-lv="2"] .mark'), '✓');
  await p.click('#ballDiffs button >> text=ゲキムズ');
  assert.deepStrictEqual(
    await p.$$eval('#ballMap .node:not(.locked)', (ns) => ns.map((n) => n.dataset.lv)),
    ['2'],
    'ゲキムズはむずかしいでクリアしたレベルだけ',
  );
  await p.click('#ballMap .node[data-lv="2"]');
  await p.waitForTimeout(200);
  assert.strictEqual((await board()).filter((t) => !t.length).length, 1, 'ゲキムズは空1本');
  console.log('クリアの印・解放・ゲキムズ OK');

  // まとめて移る（上に続く同じ色が、入るだけ）→ 1手戻すで元に戻る
  await open([[0, 1, 1], [1, 1], [0, 0, 0], []]);
  await tap(0);
  await tap(3);
  assert.deepStrictEqual(await board(), [[0], [1, 1], [0, 0, 0], [1, 1]]);
  await p.click('#ballUndo');
  await p.waitForTimeout(100);
  assert.deepStrictEqual(await board(), [[0, 1, 1], [1, 1], [0, 0, 0], []]);
  assert(await p.isDisabled('#ballUndo'), '戻す手がなければ押せない');
  assert.strictEqual(await p.$('#ballUndo .count'), null, '1手戻すは何度でも使える（数がない）');
  // 入るだけ：2個の上に2個まで → そろって消える。1手戻すと、消えたフラスコごと戻る
  await tap(0);
  await tap(1);
  assert.deepStrictEqual(await board(), [[0], [0, 0, 0], []]);
  await p.click('#ballUndo');
  await p.waitForTimeout(100);
  assert.deepStrictEqual(await board(), [[0, 1, 1], [1, 1], [0, 0, 0], []]);
  // フラスコを足してから1手戻しても、足したフラスコは残る
  await tap(0);
  await tap(3);
  await p.click('#ballTube');
  await p.click('#ballUndo');
  await p.waitForTimeout(100);
  assert.deepStrictEqual(await board(), [[0, 1, 1], [1, 1], [0, 0, 0], [], []]);
  console.log('まとめて移る・爆発・1手戻す OK');

  // アイテムは盤面ごとに1回ずつ（持ち越さない）：新しい盤面で1個ずつに戻る
  await set('items:ball', { n: { rewind: 0, tube: 5, erase: 0 }, plan: null, turn: 0 });
  await set('v1:ball', null);
  await open();
  for (const id of ['ballRewind', 'ballTube', 'ballErase']) assert.strictEqual(await count(id), '1', id);
  assert(await p.isHidden('[data-reward=ball]'), '連勝のごほうびはない');
  // フラスコ追加：空のフラスコが1本増える
  await open([[0, 1, 0, 1], [1, 0, 1, 0], [], []]);
  await p.click('#ballTube');
  assert.strictEqual((await board()).length, 5);
  assert.strictEqual(await count('ballTube'), '0');
  // 色を消す：押してから、フラスコをタップ → 一番上の色が全部消え、上のボールは下に詰まる
  await p.click('#ballErase');
  assert(await p.isVisible('#ball .if-pick'));
  await tap(0);
  await p.waitForTimeout(100);
  assert.deepStrictEqual(await board(), [[0, 0], [0, 0], [], [], []]);
  assert.strictEqual(await count('ballErase'), '0');
  console.log('フラスコ追加・色を消す OK');

  // 詰み（空がなく、どこにも移せない）→ アイテムだけ押せる。「あきらめる」で失敗
  await set('items:ball', { n: { rewind: 1, tube: 1, erase: 1 }, plan: null, turn: 0 });
  await open([
    [0, 1, 0, 1],
    [1, 0, 1, 0],
  ]);
  assert(await full(), '詰みの画面にならない');
  assert(await p.isVisible('#ball .if-stuck'));
  assert.strictEqual(await p.textContent('#ballNew'), 'あきらめる');
  // フラスコを足せば、また動かせる
  await p.click('#ballTube');
  assert(!(await full()));
  await tap(0);
  await tap(2);
  assert.deepStrictEqual(await board(), [[0, 1, 0], [1, 0, 1, 0], [1]]);
  // 再開：同じ盤面に戻る
  await open();
  assert.deepStrictEqual(await board(), [[0, 1, 0], [1, 0, 1, 0], [1]]);
  console.log('詰み → フラスコ追加・再開 OK');
  // 手は残っていても、もう1本もそろえられない（Issue #2）：ロックはせず、前と同じ並びに戻ってきたら知らせる
  const hopeless = () => p.evaluate(() => document.querySelector('#ball').classList.contains('hopeless'));
  await open([[0, 2, 1, 2], [1, 2, 1, 0], [0, 1, 2], [0]]);
  assert(!(await full()) && !(await hopeless()), '手が残っているのにロックされる');
  for (const [a, b] of [
    [0, 2],
    [1, 3],
    [0, 1],
    [2, 0],
    [1, 2],
    [0, 1],
  ]) {
    await tap(a);
    await tap(b);
    assert(!(await hopeless()), '初めての並びで知らせる');
  }
  await tap(1);
  await tap(0); // 1つ前の並びに戻る
  assert((await hopeless()) && !(await full()), '同じ並びに戻っても知らせない');
  assert(await p.isVisible('#ball .if-hopeless'));
  assert.deepStrictEqual(await board(), [
    [0, 2, 2, 2],
    [1, 2],
    [0, 1, 1, 1],
    [0, 0],
  ]);
  console.log('見込みなし → ぐるぐる回り始めたら知らせる OK');
  // 巻き戻し：もうそろえられないみたい、と出ている間だけ。解けなくなった手の直前まで一気に戻る。アイテムを1つ使う
  const H = [
    { t: [[3, 1, 3, 3], [0, 1, 1, 4], [4, 0, 1, 4], [3, 2, 4, 2], [0, 2, 2, 0], [], []], m: [2, 5, 1] },
    { t: [[3, 1, 3, 3], [0, 1, 1, 4], [4, 0, 1], [3, 2, 4, 2], [0, 2, 2, 0], [4], []], m: [0, 6, 2] },
    { t: [[3, 1], [0, 1, 1, 4], [4, 0, 1], [3, 2, 4, 2], [0, 2, 2, 0], [4], [3, 3]], m: [2, 0, 1] },
    { t: [[3, 1, 1], [0, 1, 1, 4], [4, 0], [3, 2, 4, 2], [0, 2, 2, 0], [4], [3, 3]], m: [4, 2, 1] },
    { t: [[3, 1, 1], [0, 1, 1, 4], [4, 0, 0], [3, 2, 4, 2], [0, 2, 2], [4], [3, 3]], m: [3, 4, 1] },
    { t: [[3, 1, 1], [0, 1, 1, 4], [4, 0, 0], [3, 2, 4], [0, 2, 2, 2], [4], [3, 3]], m: [5, 3, 1] },
    { t: [[3, 1, 1], [0, 1, 1, 4], [4, 0, 0], [3, 2, 4, 4], [0, 2, 2, 2], [], [3, 3]], m: [2, 5, 2] },
    { t: [[3, 1, 1], [0, 1, 1, 4], [4], [3, 2, 4, 4], [0, 2, 2, 2], [0, 0], [3, 3]], m: [1, 2, 1] },
    {
      t: [
        [3, 1, 1],
        [0, 1, 1],
        [4, 4],
        [3, 2, 4, 4],
        [0, 2, 2, 2],
        [0, 0],
        [3, 3],
      ],
      m: [3, 2, 2],
    },
  ];
  await set('items:ball', { n: { rewind: 1, tube: 0, erase: 0 }, plan: null, turn: 0 });
  await open([[0, 0, 1, 1], [1, 1, 0, 0], []]); // 動かせて見込みもある間は押せない
  await p.evaluate(() => document.querySelector('#ballRewind').click());
  assert.strictEqual(await count('ballRewind'), '1', '動かせる間は使わない');
  assert((await p.isVisible('#ballUndo')) && !(await p.isVisible('#ballRewind')), '動かせる間は1手戻す');
  await open(
    [
      [3, 1, 1],
      [0, 1, 1],
      [3, 2],
      [0, 2, 2, 2],
      [0, 0],
      [3, 3],
    ],
    H,
  );
  assert(!(await hopeless()), 'まだ知らせない');
  await tap(3);
  await tap(2);
  await tap(2);
  await tap(3); // 行って戻る（ぐるぐる回り始める）
  assert(await hopeless(), '知らせない');
  assert(
    (await p.isVisible('#ballRewind')) && !(await p.isVisible('#ballUndo')),
    '知らせが出ている間、1手戻すが巻き戻しに変わらない',
  );
  await p.click('#ballRewind');
  await p.waitForTimeout(100);
  assert.deepStrictEqual(await board(), [[3, 1, 1], [0, 1, 1, 4], [4, 0, 0], [3, 2, 4, 4], [0, 2, 2, 2], [], [3, 3]]);
  assert(!(await hopeless()));
  assert.strictEqual(await count('ballRewind'), '0');
  console.log('巻き戻し OK');
  // アイテムが全部 0 で詰むと、すぐ失敗（レベルは下がらない）
  await set('items:ball', { n: { rewind: 0, tube: 0, erase: 0 }, plan: null, turn: 0 });
  const open0 = (await get('map:ball')).open;
  await open([
    [0, 1, 0, 1],
    [1, 0, 1, 0],
  ]);
  const lost = await res();
  console.log('詰み・アイテムなし:', lost);
  assert.strictEqual(lost, '失敗… / もう動かせません');
  assert.strictEqual((await get('map:ball')).open, open0, '失敗してもレベルは閉じない');
  // 最初から：同じ盤面を最初の並びから、アイテムも配り直してやり直す
  const F = [[0, 1, 0, 1], [1, 0, 1, 0], []];
  await set('v1:ball', {
    tubes: [
      [0, 1, 0, 1],
      [1, 0, 1, 0],
    ],
    hist: [],
    lv: 1,
    diff: 1,
    used: true,
    first: F,
  });
  await open();
  assert.deepStrictEqual(await p.$$eval('#result button', (bs) => bs.map((b) => b.textContent)), [
    'マップへ',
    '最初から',
    '新しい盤面',
  ]);
  await p.click('#result button >> text=最初から');
  await p.waitForTimeout(150);
  assert.deepStrictEqual(await board(), F);
  assert(!(await full()));
  for (const id of ['ballRewind', 'ballTube', 'ballErase']) assert.strictEqual(await count(id), '1', id);
  assert.strictEqual((await get('v1:ball')).used, false, '最初からなら、アイテムなしでクリアし直せる');
  console.log('失敗 → 最初から OK');

  // 爆発の間も動かせる（動きありで確かめる）
  const q = await (await b.newContext({ ...devices['Pixel 7'] })).newPage();
  q.on('pageerror', (e) => errs.push(e.message));
  await q.goto(U);
  await q.evaluate(() => {
    localStorage.clear();
    localStorage.setItem('puzzle-box:seen:ball', '1');
    localStorage.setItem(
      'puzzle-box:v1:ball',
      JSON.stringify({ tubes: [[0, 0, 0], [1, 1, 1], [0], [1]], hist: [], lv: 1, diff: 1 }),
    );
  });
  await q.goto('about:blank');
  await q.goto(U);
  await play(q, 'ball');
  await q.waitForTimeout(300);
  const qtap = (i) => q.click(`#ballBoard .flask >> nth=${i}`);
  await qtap(2);
  await qtap(0);
  await q.waitForTimeout(450); // 1本目がそろって爆発中
  assert(await q.isVisible('#ballBoard .flask.done'));
  await qtap(3);
  await qtap(1);
  await q.waitForTimeout(100);
  assert.strictEqual(await q.locator('#ballBoard .flask.done').count(), 2, '爆発中に2本目をそろえられない');
  await q.waitForTimeout(2000);
  assert.match(await q.textContent('#result'), /Lv\.1/, '両方の爆発のあとにクリアにならない');
  // 爆発中に動かした手も、爆発のあとで順に1手戻せる（爆発したフラスコは、それをそろえた手を戻したときだけ戻る）
  const T = [[0, 0, 0], [1, 1, 2], [0], [2, 2, 2, 1], [1], []];
  await q.evaluate((T) => {
    localStorage.setItem('puzzle-box:v1:ball', JSON.stringify({ tubes: T, hist: [], lv: 1, diff: 1 }));
    localStorage.removeItem('puzzle-box:items:ball');
  }, T);
  await q.goto('about:blank');
  await q.goto(U);
  await play(q, 'ball');
  await q.waitForTimeout(300);
  await qtap(2);
  await qtap(0);
  await q.waitForTimeout(450);
  await qtap(1);
  await qtap(5);
  await q.waitForTimeout(1500);
  const qb = () =>
    q.evaluate(() =>
      [...document.querySelectorAll('#ballBoard .flask')].map((f) =>
        [...f.children].filter((b) => b.classList.contains('ball')).map((b) => +b.dataset.c),
      ),
    );
  assert.deepStrictEqual(await qb(), [[1, 1], [], [2, 2, 2, 1], [1], [2]]);
  await q.click('#ballUndo');
  await q.waitForTimeout(500);
  assert.deepStrictEqual(await qb(), [[1, 1, 2], [], [2, 2, 2, 1], [1], []]);
  await q.click('#ballUndo');
  await q.waitForTimeout(500);
  assert.deepStrictEqual(await qb(), T);
  console.log('爆発中も動かせる・1手戻す OK');

  console.log('errors:', errs);
  assert.deepStrictEqual(errs, []);
  await b.close();
})();
