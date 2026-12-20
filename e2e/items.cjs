const { devices } = require('playwright');
const assert = require('assert');
const { launch, play, pause } = require('./lib/nav.cjs');
// お助けアイテム：回数・ごほうび・満杯で1手戻せないと敗退・動かした盤面を捨てる前の確認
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
  const count = (id) => p.textContent(`#${id} .count`);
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
  const chip = (id) =>
    p.evaluate((id) => {
      const e = document.querySelector(`[data-reward=${id}]`);
      return e.hidden ? null : e.textContent;
    }, id);
  const twoTiles = {
    C: 7,
    R: 8,
    tiles: [
      [0, 0, 0, 5],
      [4, 0, 0, 5],
    ],
    gone: [],
    tray: [],
    stack: [],
  };
  const freeTile = () => p.evaluate(() => document.querySelector('#bangBoard .tile:not(.gone):not(.blocked)').click());

  await p.goto(U);
  await p.evaluate(
    () => (localStorage.clear(), ['dist', 'bang'].forEach((k) => localStorage.setItem('puzzle-box:seen:' + k, '1'))),
  );
  await reopen();

  // 最初は3個ずつ。使うと減り、0 で押せなくなる
  await play(p, 'bang');
  assert.strictEqual(await count('bangUndo'), '3');
  assert.strictEqual(await count('bangShuffle'), '3');
  assert.strictEqual(await chip('bang'), null); // 0連勝 → 次は1連勝目なのでごほうびなし
  for (let i = 0; i < 3; i++) {
    await p.click('#bangShuffle');
    await p.waitForTimeout(900);
  } // 裏返っている間は押しても数えない
  assert.strictEqual(await count('bangShuffle'), '0');
  assert(await p.isDisabled('#bangShuffle'));
  await freeTile();
  await p.click('#bangUndo');
  assert.strictEqual(await count('bangUndo'), '2');
  await p.click('#bangUndo');
  assert.strictEqual(await count('bangUndo'), '2'); // 戻す手がなければ減らない
  console.log('回数: シャッフル 3→0 で押せない・1手戻す 3→2 OK');

  // 動かした盤面の「新しい盤面」は確認が出る。やめると盤面はそのまま
  await freeTile();
  await pause(p, 'bang', '#pauseNew');
  console.log('確認:', (await msg()).replace(/\n/g, ' / '));
  await p.click(':is(#dlgBtns, #resultBtns) button:not(.primary) >> visible=true');
  assert.strictEqual(await p.locator('#bangBoard .tile.gone').count(), 1);

  // 雀牌BANGには連勝のごほうびがない（2連勝中でも帯は出ず、クリアしても増えない）
  await set('streak:bang', { cur: 2, best: 2, playing: false });
  await set('v1:bang', twoTiles);
  await set('items:bang', { n: { undo: 0, shuffle: 0 }, plan: ['undo'], turn: 0 }); // 以前の版の予定は取り消される
  await reopen();
  await play(p, 'bang');
  assert.strictEqual(await chip('bang'), null);
  for (const n of [1, 2]) await p.click(`#bangBoard .tile:nth-child(${n})`);
  await p.waitForTimeout(1500);
  const m = await msg();
  console.log('クリア:', m.replace(/\n/g, ' / '));
  assert.match(m, /3連勝/);
  assert.doesNotMatch(m, /ゲット/);
  assert.strictEqual(await count('bangUndo'), '0');
  await p.click(':is(#dlgBtns, #resultBtns) button.primary >> visible=true');

  // 1手戻すがないままトレイが満杯 → 敗退（連勝が途切れ、レベルが下がる）
  await set('streak:bang', { cur: 4, best: 5, playing: true });
  await set('level:bang', 5);
  await set('items:bang', { n: { undo: 0, shuffle: 0 }, plan: null, turn: 1 });
  await set('v1:bang', {
    C: 7,
    R: 2,
    tiles: [
      [0, 0, 0, 1],
      [2, 0, 0, 2],
      [4, 0, 0, 3],
      [6, 0, 0, 4],
      [8, 0, 0, 1],
      [10, 0, 0, 2],
      [12, 0, 0, 3],
      [0, 2, 0, 4],
    ],
    gone: [0, 1, 2],
    tray: [0, 1, 2],
    stack: [0, 1, 2],
  });
  await reopen();
  await play(p, 'bang');
  await p.click('#bangBoard .tile:nth-child(4)');
  await p.waitForTimeout(500);
  const lost = await msg();
  console.log('満杯・1手戻すなし:', lost.replace(/\n/g, ' / '));
  assert.match(lost, /敗退…[\s\S]*4連勝でストップ・Lv\.4 に下がります/);
  assert.strictEqual((await get('streak:bang')).cur, 0);
  assert.strictEqual(await get('level:bang'), 4);
  // タイトルへ戻ると「続きから」は出ず、開くと新しい盤面。レベルは二重には下がらない
  await p.click(':is(#dlgBtns, #resultBtns) button:not(.primary) >> visible=true');
  assert.strictEqual(await p.textContent('#titleStart'), 'はじめる');
  await play(p, 'bang');
  assert.strictEqual(await msg(), null);
  assert.strictEqual(await get('level:bang'), 4);
  assert.strictEqual(await p.locator('#bangBoard .tile.gone').count(), 0);

  // ソーシャルディスタンス：ごほうびがない盤面では帯が見えない（空の帯が残らない）
  await reopen();
  await play(p, 'dist');
  assert(await p.isHidden('[data-reward=dist]'), '空の帯が見えている');
  await p.evaluate(() => localStorage.removeItem('puzzle-box:v1:dist')); // 次は新しい盤面から
  // ソーシャルディスタンス：ヒントも3個から。2連勝中なら帯「ヒント +1」
  await set('streak:dist', { cur: 2, best: 2, playing: false });
  await reopen();
  await play(p, 'dist');
  assert.strictEqual(await count('distHint'), '3');
  assert.match(await chip('dist'), /ヒント \+1/);
  await p.click('#distHint');
  assert.strictEqual(await count('distHint'), '2');
  console.log('errors:', errs);
  assert.deepStrictEqual(errs, []);
  await b.close();
})();
