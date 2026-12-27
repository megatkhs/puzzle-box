const { devices } = require('playwright');
const assert = require('assert');
const { launch, play } = require('./lib/nav.cjs');
// マインクロス：練習盤面・行/列ヒント（done/over）・旗/長押し・ヒント＋理由表示・中断復元・クリア/失敗・フリープレイ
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
  const cell = (i) => p.locator(`#crossBoard .mcell[data-i="${i}"]`);
  const step = () => p.evaluate(() => document.querySelector('#cross .tutor')?.dataset.step ?? null);
  const rclue = (r) => p.locator(`#crossBoard .cx-clue.row[data-r="${r}"]`);
  const cclue = (c) => p.locator(`#crossBoard .cx-clue.col[data-c="${c}"]`);

  // ── 1. 初回 Lv.1 練習盤面（行0 → 旗 → 列0 → クリア） ──
  await p.goto(U);
  await p.evaluate(() => (localStorage.clear(), localStorage.setItem('puzzle-box:seen:title', '1')));
  await reopen();
  await play(p, 'cross');
  await p.waitForTimeout(300);
  assert.strictEqual(await step(), 'row0', '練習盤面の最初が row0 でない');
  assert.strictEqual(await p.locator('#crossBoard .mcell.open').count(), 6, '練習盤面で6マス開いていない');
  // 3行目の残り3マス (12, 13, 14) を開ける
  for (const i of [12, 13, 14]) await cell(i).tap();
  await p.waitForTimeout(250);
  assert.strictEqual(await step(), 'flag', '行0完了後に flag に進まない');
  // 練習中に爆弾を踏んでもミスにならない
  await cell(15).tap();
  await p.waitForTimeout(650);
  assert.strictEqual(await p.locator('#crossLives i.lost').count(), 0, '練習中にハートが減った');
  assert.strictEqual(await step(), 'miss', '練習中の爆弾で miss が出ない');
  // 他の安全マスを開けると col0 へ、4列目を開けきると done へ
  await cell(16).tap();
  await p.waitForTimeout(200);
  assert.strictEqual(await step(), 'col0', '次の操作後に col0 に進まない');
  await cell(3).tap();
  await p.waitForTimeout(250);
  assert.strictEqual(await step(), 'done', '列0完了後に done に進まない');
  // 残りの安全マスをすべて開けてクリア（mines: [4, 7, 15, 22]）
  const tutMines = new Set([4, 7, 15, 22]);
  for (let i = 0; i < 25; i++) {
    if (tutMines.has(i)) continue;
    if (await cell(i).evaluate((e) => !e.classList.contains('open'))) {
      await cell(i).tap();
      await p.waitForTimeout(40);
    }
  }
  await p.waitForSelector('#result:not([hidden])', { timeout: 3000 });
  assert.strictEqual(await get('level:cross'), 2, '練習クリアで Lv.2 にならない');
  await p.click('#resultBtns button >> text=タイトルへ');
  console.log('練習盤面 → クリア → Lv.2 OK');

  // ── 2. 遊び方・Tips タブ ──
  await play(p, 'cross');
  await p.waitForTimeout(200);
  await p.click('#cross .help');
  await p.waitForSelector('#help[open]');
  assert(!(await p.isHidden('#helpTabs')), 'Tips タブが表示されていない');
  await p.click('#helpTabs button[data-tab=tips]');
  await p.waitForTimeout(200);
  await p.click('#helpClose');
  await p.waitForTimeout(300);
  console.log('遊び方・Tips タブ OK');

  // ── 3. 通常盤面：最初から数字が開いている・旗切替・長押し・ヒント＋理由・中断復元 ──
  const save = await get('v1:cross');
  assert(save.mines.length === save.total && save.total > 0, '最初から盤面が生成されていない');
  const openInitCount = await p.locator('#crossBoard .mcell.open').count();
  assert(openInitCount >= 1, '開始時に開いたマスがない');

  const totalText = await p.textContent('#crossLeft span');
  const hiddenIdx = save.st.findIndex((v) => v === 0);
  await p.click('#crossMode [data-mode="flag"]');
  await cell(hiddenIdx).tap();
  assert(await cell(hiddenIdx).evaluate((e) => e.classList.contains('flag')));
  assert.strictEqual(Number(await p.textContent('#crossLeft span')), Number(totalText) - 1);
  await cell(hiddenIdx).tap(); // 外す
  await p.click('#crossMode [data-mode="dig"]');
  // 長押し
  const box = await cell(hiddenIdx).boundingBox();
  await p.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await p.mouse.down();
  await p.waitForTimeout(380);
  await p.mouse.up();
  assert(await cell(hiddenIdx).evaluate((e) => e.classList.contains('flag')), '長押しで旗が立たない');

  // 中断復元
  await reopen();
  assert.strictEqual(await p.textContent('#titleStart'), 'つづきから');
  await play(p, 'cross');
  assert(await cell(hiddenIdx).evaluate((e) => e.classList.contains('flag')), '旗が復元されない');

  // ヒント：数減る＋理由表示＋盤面位置が動かない（M2）
  const boardYBefore = await p.locator('#crossBoard').evaluate((e) => e.getBoundingClientRect().top);
  const beforeHint = Number(await p.textContent('#crossHint .count'));
  await p.click('#crossHint');
  await p.waitForTimeout(200);
  assert.strictEqual(Number(await p.textContent('#crossHint .count')), beforeHint - 1, 'ヒントが減らない');
  const msg = (await p.textContent('#crossHintMsg')) || '';
  assert(msg.length > 0 && (await p.isVisible('#crossHintMsg')), 'ヒント理由が出ない');
  const boardYAfter = await p.locator('#crossBoard').evaluate((e) => e.getBoundingClientRect().top);
  assert(Math.abs(boardYAfter - boardYBefore) < 1, `ヒント表示で盤面がずれた: ${boardYBefore} -> ${boardYAfter}`);
  console.log(`通常盤面・旗・長押し・復元・ヒント("${msg}") OK`);

  // ── 4. 行・列ヒント done / over とコード一括オープン → クリア（連勝報酬） ──
  const winSave = {
    mode: 'level',
    lv: 2,
    tier: 1,
    n: 5,
    total: 1,
    mines: [0],
    reg: [],
    regionQuota: 0,
    rules: { region: 'off', antiAdj: false },
    st: new Array(25).fill(0),
    miss: 0,
  };
  winSave.st[0] = 2; // 爆弾に旗
  winSave.st[1] = 1; // 開済1
  winSave.st[2] = 2; // 誤旗で0行目オーバー確認
  await set('v1:cross', winSave);
  await set('level:cross', 2);
  await set('streak:cross', { cur: 2, best: 2, playing: true });
  await set('items:cross', { n: { hint: 3 }, plan: ['hint'], turn: 0 });
  await reopen();
  await play(p, 'cross');
  assert(await rclue(0).evaluate((e) => e.classList.contains('over')), '0行目の over が出ない');
  assert(await cclue(0).evaluate((e) => e.classList.contains('done')), '0列目の done が出ない');
  assert(!(await rclue(1).evaluate((e) => e.classList.contains('done'))), '未開示ありの0行がdoneになっている');
  await cell(2).click({ button: 'right' }); // 誤旗を外す
  await p.waitForTimeout(100);
  assert(await rclue(0).evaluate((e) => e.classList.contains('done')), '誤旗解除後に done にならない');
  await cell(1).tap(); // コード一括オープン → クリア
  await p.waitForSelector('#result:not([hidden])', { timeout: 2500 });
  const res = await resultText();
  assert(res && /3連勝/.test(res), `クリア表示異常: ${res}`);
  assert.strictEqual(await get('level:cross'), 3, 'クリアでレベルが上がらない');
  assert.strictEqual((await get('items:cross')).n.hint, 4, '3連勝でヒントが増えない');
  console.log('行・列 done/over・クリア・Lv上昇・報酬 OK');

  // ── 5. ライフ3失敗（誤旗公開・Lv下降） ──
  const failSave = {
    mode: 'level',
    lv: 3,
    tier: 2,
    n: 5,
    total: 3,
    mines: [0, 1, 2],
    reg: [],
    regionQuota: 0,
    rules: { region: 'off', antiAdj: false },
    st: new Array(25).fill(0),
    miss: 0,
  };
  failSave.st[24] = 1;
  failSave.st[3] = 2; // 誤旗
  await set('v1:cross', failSave);
  await set('level:cross', 3);
  await set('streak:cross', { cur: 3, best: 3, playing: true });
  await reopen();
  await play(p, 'cross');
  for (const m of [0, 1, 2]) {
    await cell(m).tap();
    await p.waitForTimeout(550);
  }
  await p.waitForSelector('#result:not([hidden])', { timeout: 2500 });
  const lost = await resultText();
  assert(lost && /ドカン/.test(lost) && /ミスが3回/.test(lost) && /Lv\.2 に下がります/.test(lost), `失敗異常: ${lost}`);
  assert(await cell(3).evaluate((e) => e.classList.contains('wrong-flag')), '誤旗×が出ない');
  assert.strictEqual(await get('level:cross'), 2);
  console.log('ライフ3失敗・誤旗表示・Lv下降 OK');

  // ── 6. フリープレイ（レベル中は確認ダイアログ・キャンセルで維持・サイズ・領域・ルール・ヒント∞・復元・復帰） ──
  await set('level:cross', 4);
  await set('streak:cross', { cur: 3, best: 3, playing: true });
  await set('v1:cross', {
    mode: 'level',
    lv: 4,
    tier: 1,
    n: 5,
    total: 1,
    mines: [0],
    reg: [],
    regionQuota: 0,
    rules: { region: 'off', antiAdj: false },
    st: Object.assign(new Array(25).fill(0), { 24: 1 }),
    miss: 0,
  });
  await reopen();
  await play(p, 'cross');
  await p.click('#crossFreeBtn');
  await p.waitForSelector('#crossFree[open]');
  await p.click('#crossFree .seg[data-free="n"] button[data-v="7"]');
  assert(
    await p.locator('#crossFree .seg[data-free="region"] button[data-v="block"]').isDisabled(),
    '7×7 でブロックが無効にならない',
  );
  await p.click('#crossFree .seg[data-free="region"] button[data-v="jigsaw"]');
  await p.click('#crossFree .seg[data-free="antiAdj"] button[data-v="on"]');
  await p.click('#crossFreeStart');
  // 確認ダイアログが出て、キャンセルすれば Lv.4・3連勝が保たれる（H1）
  await p.waitForSelector('#dlg[open]');
  assert.match(await p.textContent('#dlgMsg'), /3連勝が途切れます/);
  await p.click('#dlgBtns button >> text=やめる');
  await p.waitForTimeout(150);
  assert.strictEqual(await get('level:cross'), 4, 'キャンセル後にレベルが変わった');
  assert.strictEqual((await get('streak:cross')).cur, 3, 'キャンセル後に連勝が変わった');
  // 改めて OK してフリープレイ開始
  await p.click('#crossFreeBtn');
  await p.waitForSelector('#crossFree[open]');
  await p.click('#crossFree .seg[data-free="n"] button[data-v="7"]');
  await p.click('#crossFree .seg[data-free="region"] button[data-v="jigsaw"]');
  await p.click('#crossFree .seg[data-free="antiAdj"] button[data-v="on"]');
  await p.click('#crossFreeStart');
  await p.waitForSelector('#dlg[open]');
  await p.click('#dlgBtns button.primary');
  await p.waitForTimeout(400);
  assert.match(await p.textContent('#crossLv'), /フリー 7×7/);
  assert.strictEqual(await p.textContent('#crossHint .count'), '∞');
  assert(await p.locator('#crossBoard.has-reg').isVisible(), '領域モードのスタイルが付かない');
  assert(await p.locator('#crossLegend').isVisible(), '上部色チップが表示されない');
  assert.match(await p.textContent('#crossRules'), /隣り合わせ禁止/);
  // 色チップをタップすると他領域が淡くなり、再タップで解除される
  const freeSave = await get('v1:cross');
  const firstChip = p.locator('#crossLegend .cx-lg').first();
  const activeG = Number(await firstChip.getAttribute('data-g'));
  await firstChip.tap();
  await p.waitForTimeout(100);
  assert(await firstChip.evaluate((e) => e.classList.contains('active')), 'チップが選択状態にならない');
  const dimmedIdx = freeSave.reg.findIndex((rg) => rg !== activeG);
  assert(await cell(dimmedIdx).evaluate((e) => e.classList.contains('dim-other')), '他領域が淡くならない');
  await firstChip.tap();
  await p.waitForTimeout(100);
  assert(!(await cell(dimmedIdx).evaluate((e) => e.classList.contains('dim-other'))), '再タップで強調解除されない');
  // 色ごとの爆弾数がバラバラになっていることを確認
  assert(new Set(freeSave.regionCounts).size >= 2, `色領域の個数がバラバラでない: ${freeSave.regionCounts}`);
  // 同じ領域の未開示マスに target 本旗を立てるとチップが done、target+1 本目で旗が reg-over・チップが over になる（盤面の色は薄くしない）
  const regCells = [];
  let targetG = -1;
  let targetNeed = 0;
  for (let g = 0; g < freeSave.n; g++) {
    const need = freeSave.regionCounts[g];
    if (need < 1) continue;
    const cs = freeSave.reg.flatMap((rg, i) => (rg === g && freeSave.st[i] === 0 ? [i] : []));
    if (cs.length >= need + 1) {
      targetG = g;
      targetNeed = need;
      regCells.push(...cs.slice(0, need + 1));
      break;
    }
  }
  assert(targetG >= 0, 'テスト用の未開示マスを持つ領域が見つからない');
  const targetChip = p.locator(`#crossLegend .cx-lg[data-g="${targetG}"]`);
  await p.click('#crossMode [data-mode="flag"]');
  for (let k = 0; k < targetNeed; k++) await cell(regCells[k]).tap();
  await p.waitForTimeout(100);
  assert(
    !(await cell(regCells[targetNeed]).evaluate((e) => e.classList.contains('reg-done'))),
    '完了で reg-done が付いている',
  );
  assert(await targetChip.evaluate((e) => e.classList.contains('done')), '完了後にチップが done にならない');
  await cell(regCells[targetNeed]).tap();
  await p.waitForTimeout(100);
  assert(await cell(regCells[0]).evaluate((e) => e.classList.contains('reg-over')), '領域超過で reg-over が付かない');
  assert(await targetChip.evaluate((e) => e.classList.contains('over')), '超過後にチップが over にならない');
  for (let k = targetNeed; k >= 0; k--) await cell(regCells[k]).tap();
  await p.click('#crossMode [data-mode="dig"]');
  // フリープレイでヒントを押しても無限のまま
  await p.click('#crossHint');
  await p.waitForTimeout(200);
  assert.strictEqual(await p.textContent('#crossHint .count'), '∞');
  // 中断復元でフリープレイに戻る
  await reopen();
  await play(p, 'cross');
  assert.match(await p.textContent('#crossLv'), /フリー 7×7/);
  // フリークリア後の「条件をかえる」→「閉じる」で結果画面に戻る（L1）
  const freeWinSave = {
    mode: 'free',
    lv: 3,
    tier: 1,
    n: 5,
    total: 1,
    mines: [0],
    reg: [],
    regionQuota: 0,
    rules: { region: 'off', antiAdj: false },
    st: Object.assign(new Array(25).fill(0), { 0: 2, 1: 1 }),
    miss: 0,
  };
  await set('v1:cross', freeWinSave);
  await reopen();
  await play(p, 'cross');
  await cell(1).tap();
  await p.waitForSelector('#result:not([hidden])', { timeout: 2500 });
  await p.click('#resultBtns button >> text=条件をかえる');
  await p.waitForSelector('#crossFree[open]');
  await p.click('#crossFreeClose');
  await p.waitForSelector('#result:not([hidden])', { timeout: 1500 });
  // レベルに戻れる
  await p.click('#resultBtns button >> text=条件をかえる');
  await p.waitForSelector('#crossFree[open]');
  await p.click('#crossFreeToLevel');
  await p.waitForTimeout(300);
  assert.match(await p.textContent('#crossLv'), /Lv\.3/);
  console.log('フリープレイ（7×7・ジグソー・隣り合わせ禁止・ヒント∞・復元・復帰） OK');

  console.log('errors:', errs);
  assert.deepStrictEqual(errs, []);
  await b.close();
})();
