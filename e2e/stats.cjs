const { devices } = require('playwright');
const assert = require('node:assert');
const { launch, play, pause } = require('./lib/nav.cjs');
// 「きろく」の統計（puzzle-box:stats:）：各ゲームのクリアで何が数えられるか。クリア直前の盤面を保存しておき、最後の1手だけ操作する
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
  const set = (k, v) => p.evaluate(([k, v]) => localStorage.setItem(`puzzle-box:${k}`, JSON.stringify(v)), [k, v]);
  const get = (k) => p.evaluate((k) => JSON.parse(localStorage.getItem(`puzzle-box:${k}`)), k);
  const open = async (id, save) => {
    await set(`v1:${id}`, save);
    await set('last', id);
    await reopen();
    await play(p, id);
  };
  // 終わった盤面の保存が消えるまで待ってから、統計を読む
  const cleared = async (id) => {
    await p.waitForFunction((id) => !localStorage.getItem(`puzzle-box:v1:${id}`), id);
    return get(`stats:${id}`);
  };
  const stats = (o) => ({ clears: 0, noMiss: 0, noItem: 0, maxLv: 0, free: 0, games: 0, sweeps: 0, cleans: 0, ...o });

  await p.goto(U);
  await p.evaluate(() => localStorage.clear());
  await set('seen:title', 1);
  await set('seen:sound', 1);
  for (const id of ['dist', 'bang', 'ball', 'park', 'mine', 'cross', 'block']) await set(`seen:${id}`, 1);

  // BOMB BOOM BANG
  const dist = {
    n: 5,
    reg: [2, 2, 0, 3, 1, 2, 2, 2, 3, 1, 4, 2, 2, 3, 3, 4, 2, 4, 3, 3, 4, 4, 4, 4, 4],
    sol: [2, 4, 1, 3, 0],
    st: Array(25).fill(0),
    miss: 0,
  };
  const sol = dist.sol.map((c, r) => r * 5 + c);
  const tap2 = async (i) => {
    const c = p.locator(`#distBoard .cell[data-i="${i}"]`);
    await c.click();
    await c.click();
  };
  const solveDist = async () => {
    const st = (await get('v1:dist')).st;
    for (const i of sol) if (st[i] !== 2) await tap2(i);
  };
  await open('dist', { ...dist, used: false });
  await solveDist();
  assert.deepStrictEqual(await cleared('dist'), stats({ clears: 1, noMiss: 1, noItem: 1, maxLv: 2 }));
  // 爆発の間はもう触れない（置き直すと、もう一度クリアになってしまう）。爆発中のマスは揺れているので force で押す
  await p.click(`#distBoard .cell[data-i="${sol[0]}"]`, { force: true });
  await p.waitForTimeout(100);
  assert.strictEqual(await get('v1:dist'), null);
  // ヒントを使ったことは、開き直しても残る
  await open('dist', { ...dist, used: false });
  await p.click('#distHint');
  await reopen();
  await play(p, 'dist');
  await solveDist();
  assert.deepStrictEqual(await cleared('dist'), stats({ clears: 2, noMiss: 2, noItem: 1, maxLv: 3 }));
  // ミスをしたら noMiss には数えない（アイテムなしには数える）
  await open('dist', { ...dist, used: false });
  await tap2(0);
  await p.waitForTimeout(700);
  await solveDist();
  assert.deepStrictEqual(await cleared('dist'), stats({ clears: 3, noMiss: 2, noItem: 2, maxLv: 4 }));
  // 以前の版の保存（used がない）は、アイテムなしに数えない
  await open('dist', dist);
  await solveDist();
  assert.deepStrictEqual(await cleared('dist'), stats({ clears: 4, noMiss: 3, noItem: 2, maxLv: 5 }));
  console.log('dist OK');

  // レベルが下がる前に、到達していたレベルを残す
  await set('level:dist', 9);
  await set('streak:dist', { cur: 4, best: 6, playing: true });
  await open('dist', dist);
  await pause(p, 'dist', '#pauseNew');
  await p.click('#dlgBtns button.primary');
  assert.strictEqual(await get('level:dist'), 8);
  assert.strictEqual((await get('stats:dist')).maxLv, 9);
  console.log('負ける前の到達レベル OK');

  // 雀牌BANG（ミスはないので noMiss は数えない）
  const bang = {
    C: 7,
    R: 8,
    tiles: [
      [0, 0, 0, 5],
      [4, 0, 0, 5],
    ],
    gone: [],
    tray: [],
    stack: [],
    used: false,
  };
  await set('best:bang', { all: 1234, day: 0, date: '' });
  await open('bang', bang);
  for (const n of [1, 2]) await p.click(`#bangBoard .tile:nth-child(${n})`);
  assert.deepStrictEqual(await cleared('bang'), stats({ clears: 1, noItem: 1, maxLv: 2 }));
  await p.click('#bangShuffle'); // 結果が出る前に押しても、クリア済みの盤面を保存し直さない（開き直すと二重クリアになる）
  assert.strictEqual(await get('v1:bang'), null);
  console.log('bang OK');

  // ダイナマイト駐車場
  const park = { C: 4, R: 4, sticks: [{ x: 3, y: 2, len: 2, dir: 2 }], miss: 1, used: false };
  await open('park', park);
  await p.click('#parkBoard > *');
  assert.deepStrictEqual(await cleared('park'), stats({ clears: 1, noItem: 1, maxLv: 2 }));
  await open('park', { ...park, miss: 0 });
  await p.click('#parkToss');
  await p.click('#parkBoard > *');
  assert.deepStrictEqual(await cleared('park'), stats({ clears: 2, noMiss: 1, noItem: 1, maxLv: 3 }));
  console.log('park OK');

  // マインスイーパー・マインクロス：最後の1マス（0番）を残した盤面
  const mines = [4, 9, 10, 19];
  const st = Array.from({ length: 25 }, (_, i) => (i === 0 || mines.includes(i) ? 0 : 1));
  await open('mine', { lv: 1, cols: 5, rows: 5, total: 4, first: 12, mines, st, miss: 0, used: false });
  await p.click('#mineBoard .mcell[data-i="0"]');
  assert.deepStrictEqual(await cleared('mine'), stats({ clears: 1, noMiss: 1, noItem: 1, maxLv: 2 }));
  console.log('mine OK');

  const cross = {
    mode: 'level',
    lv: 1,
    tier: 1,
    n: 5,
    total: 4,
    mines,
    reg: [],
    regionQuota: 0,
    rules: { region: 'off', antiAdj: false },
    st,
    miss: 0,
    used: false,
  };
  await open('cross', cross);
  await p.click('#crossBoard [data-i="0"]');
  assert.deepStrictEqual(await cleared('cross'), stats({ clears: 1, noMiss: 1, noItem: 1, maxLv: 2 }));
  await open('cross', { ...cross, mode: 'free' });
  await p.click('#crossBoard [data-i="0"]');
  assert.deepStrictEqual(await cleared('cross'), stats({ clears: 1, noMiss: 1, noItem: 1, maxLv: 2, free: 1 }));
  console.log('cross OK');

  // ボムスコ
  const tubes = [[0, 0, 0], [0]];
  await open('ball', { tubes, hist: [], lv: 1, diff: 1, used: false, first: tubes });
  await p.click('#ballBoard > [data-i="1"]');
  await p.click('#ballBoard > [data-i="0"]');
  assert.deepStrictEqual(await cleared('ball'), stats({ clears: 1, noItem: 1 }));
  await p.click('#ballTube'); // 結果が出る前にアイテムを使っても、もう一度クリアにはならない
  await p.waitForSelector('#result:not([hidden])');
  assert.strictEqual((await get('stats:ball')).clears, 1);
  console.log('ball OK');

  // ブロックバスター
  const gold = await p.evaluate(async () => (await import('/src/gen.ts')).BLOCK_GOLD);
  const piece = (w, h, c = 1) => ({
    id: 't',
    at: Array.from({ length: w * h }, (_, k) => [k % w, (k / w) | 0]),
    w,
    h,
    c,
  });
  const block = {
    tray: [piece(1, 1), piece(1, 1), piece(1, 1)],
    score: 10,
    combo: 0,
    cleared: false,
    gauge: 0,
    twice: 0,
    gold: false,
    small: false,
    spin: null,
    chance: null,
  };
  const grid = (row7) => Array.from({ length: 64 }, (_, i) => (i >= 56 ? row7[i - 56] : 0));
  // 盤面の (7, 7) へ、手元の i 番目を運ぶ
  const carry = async (i) => {
    const q = await p.evaluate((i) => {
      const el = document.querySelector('#blockBoard'),
        r = el.getBoundingClientRect(),
        cs = parseFloat(el.style.getPropertyValue('--cs')),
        s = document.querySelectorAll('.bk-slot')[i].getBoundingClientRect(),
        x0 = s.left + s.width / 2,
        y0 = s.top + s.height / 2;
      return [x0, y0, x0 + (r.left + 6 + 7.5 * cs - x0) / 1.15, y0 + (r.top + 6 + 8 * cs + 50 - y0) / 1.15];
    }, i);
    await p.mouse.move(q[0], q[1]);
    await p.mouse.down();
    await p.mouse.move(q[2], q[3], { steps: 4 });
    await p.mouse.up();
  };
  await open('block', { ...block, grid: grid([1, 1, 1, 1, 1, 1, 1, 0]) });
  await carry(0);
  await p.waitForFunction(() => localStorage.getItem('puzzle-box:stats:block'));
  assert.deepStrictEqual(await get('stats:block'), stats({ cleans: 1 }));
  // 一掃チャンス：金の3つ目で最後の列がそろう
  const g = piece(2, 1, gold);
  await open('block', {
    ...block,
    grid: grid([gold, gold, gold, gold, 1, 1, 1, 0]),
    tray: [null, null, piece(1, 1, gold)],
    chance: {
      to: [],
      placed: [
        { i: 0, p: g, x: 0, y: 7 },
        { i: 1, p: g, x: 2, y: 7 },
      ],
    },
  });
  await carry(2);
  await p.waitForFunction(() => JSON.parse(localStorage.getItem('puzzle-box:stats:block')).sweeps === 1);
  // どれも置けない
  const full = Array.from({ length: 64 }, (_, i) => (((i % 8) + ((i / 8) | 0)) % 2 ? 1 : 0));
  await open('block', { ...block, grid: full, tray: [piece(2, 2), null, null] });
  assert.deepStrictEqual(await cleared('block'), stats({ cleans: 1, sweeps: 1, games: 1 }));
  console.log('block OK');

  // 読み込み：ほかの保存値にある記録と合わせて返す
  await set('map:ball', { open: 7, marks: {}, lv: 1, diff: 1 });
  await reopen();
  const read = await p.evaluate(async () => {
    const { readRecord } = await import('/src/stats.ts');
    return ['dist', 'bang', 'ball'].map(readRecord);
  });
  assert.strictEqual(read[0].maxLv, 9);
  assert.strictEqual(read[0].bestStreak, 6);
  assert.strictEqual(read[1].bestScore, 1234);
  assert.strictEqual(read[2].maxLv, 7);
  console.log('readRecord OK');

  console.log('errors:', errs);
  assert.deepStrictEqual(errs, []);
  await b.close();
})();
