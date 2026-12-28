const { devices } = require('playwright');
const assert = require('node:assert');
const { launch, play, pause } = require('./lib/nav.cjs');

// 効果音（SE）と振動の独立判定・なぞり塗り無音・非表示中無音・画面遷移を確認する
(async () => {
  const b = await launch();
  const ctx = await b.newContext({ ...devices['Pixel 7'] });
  await ctx.addInitScript(() => {
    window.__v = [];
    window.__osc = 0;
    window.__resumes = 0;
    window.__hidden = false;
    Object.defineProperty(document, 'hidden', { get: () => window.__hidden, configurable: true });
    navigator.vibrate = (p) => {
      window.__v.push(JSON.stringify(p));
      return true;
    };
    const origOscStart = OscillatorNode.prototype.start;
    OscillatorNode.prototype.start = function (...args) {
      window.__osc++;
      return origOscStart.apply(this, args);
    };
    const OrigAC = window.AudioContext || window.webkitAudioContext;
    if (OrigAC) {
      const origResume = OrigAC.prototype.resume;
      OrigAC.prototype.resume = function (...args) {
        window.__resumes++;
        return origResume.apply(this, args);
      };
    }
  });
  const p = await ctx.newPage();
  const errs = [];
  p.on('pageerror', (e) => errs.push(e.message));
  p.on('console', (m) => {
    if (m.type() === 'error') errs.push(m.text());
  });

  const reset = () =>
    p.evaluate(() => {
      window.__osc = 0;
      window.__v.length = 0;
      window.__resumes = 0;
    });
  const counts = () => p.evaluate(() => ({ osc: window.__osc, vib: window.__v.length, resumes: window.__resumes }));

  await p.goto('http://localhost:5173/');
  await p.evaluate(() => {
    localStorage.clear();
    for (const k of ['dist', 'bang', 'ball', 'park', 'mine', 'cross', 'block']) {
      localStorage.setItem(`puzzle-box:seen:${k}`, '1');
    }
  });
  await p.reload();
  await p.waitForTimeout(250);

  // 1. タイトル「はじめる」で音が鳴り、雀牌BANG の牌タップ・暗い牌エラーで発音する
  await reset();
  await play(p, 'bang');
  await p.waitForTimeout(250);
  const startC = await counts();
  assert(startC.osc > 0, `タイトル開始で音が鳴るはず: ${JSON.stringify(startC)}`);

  await reset();
  await p.evaluate(() => document.querySelector('#bangBoard .tile:not(.gone):not(.blocked)').click());
  await p.waitForTimeout(100);
  const bangTap = await counts();
  assert(bangTap.osc > 0 && bangTap.vib > 0, `牌タップで音と振動: ${JSON.stringify(bangTap)}`);

  await reset();
  await p.evaluate(() => document.querySelector('#bangBoard .tile.blocked').click());
  await p.waitForTimeout(100);
  const bangErr = await counts();
  assert(bangErr.osc > 0 && bangErr.vib > 0, `暗い牌エラーで音と振動: ${JSON.stringify(bangErr)}`);
  console.log('雀牌BANG 発音 OK:', { startC, bangTap, bangErr });

  // 2. 効果音オフ＋振動オンで音 0・振動あり（独立判定）
  await pause(p, 'bang', '#pauseSettings');
  await p.click('#settings [data-key=sound] [data-v=off]');
  await p.click('#settingsClose');
  await p.waitForTimeout(60);
  await reset();
  await p.evaluate(() => document.querySelector('#bangBoard .tile:not(.gone):not(.blocked)').click());
  await p.waitForTimeout(100);
  const sOff = await counts();
  assert.strictEqual(sOff.osc, 0, `効果音オフ時は無音: ${JSON.stringify(sOff)}`);
  assert(sOff.vib > 0, `効果音オフでも振動する: ${JSON.stringify(sOff)}`);

  // 3. 効果音オン＋振動オフで音あり・振動 0（独立判定）
  await pause(p, 'bang', '#pauseSettings');
  await p.click('#settings [data-key=sound] [data-v=mid]');
  await p.click('#settings [data-key=haptics] [data-v=off]');
  await p.click('#settingsClose');
  await p.waitForTimeout(60);
  await reset();
  await p.evaluate(() => document.querySelector('#bangBoard .tile:not(.gone):not(.blocked)').click());
  await p.waitForTimeout(100);
  const hOff = await counts();
  assert(hOff.osc > 0, `振動オフでも音が鳴る: ${JSON.stringify(hOff)}`);
  assert.strictEqual(hOff.vib, 0, `振動オフ時は振動しない: ${JSON.stringify(hOff)}`);

  // 振動をオンに戻す
  await pause(p, 'bang', '#pauseSettings');
  await p.click('#settings [data-key=haptics] [data-v=on]');
  await p.click('#settingsClose');
  console.log('音・振動の独立判定 OK:', { sOff, hOff });

  // 4. 非表示中（document.hidden = true）は音が鳴らず resume() も呼ばれない
  await p.evaluate(() => {
    window.__hidden = true;
    document.dispatchEvent(new Event('visibilitychange'));
  });
  await p.waitForTimeout(60);
  await reset();
  await p.evaluate(() => document.querySelector('#bangBoard .tile:not(.gone):not(.blocked)').click());
  await p.waitForTimeout(100);
  const hidC = await counts();
  assert.strictEqual(hidC.osc, 0, `非表示中は無音: ${JSON.stringify(hidC)}`);
  assert.strictEqual(hidC.resumes, 0, `非表示中は resume しない: ${JSON.stringify(hidC)}`);
  await p.evaluate(() => {
    window.__hidden = false;
    document.dispatchEvent(new Event('visibilitychange'));
  });
  await p.waitForTimeout(60);
  console.log('非表示中ガード OK:', hidC);

  // 5. タイトルへ戻って BOMB BOOM BANG で単タップ発音・なぞり塗り無音を確認
  await p.goBack();
  await p.waitForTimeout(200);
  await play(p, 'dist');
  await p.waitForTimeout(250);
  // 単タップで × を付ける → 音も振動も鳴る
  await reset();
  await p.tap('#distBoard .cell:nth-child(1)');
  await p.waitForTimeout(100);
  const distTap = await counts();
  assert(distTap.osc > 0 && distTap.vib > 0, `dist 単タップで音と振動: ${JSON.stringify(distTap)}`);

  // 最下行を左から右へなぞり塗り → 振動は鳴るが音は 0（無音）
  const cellCenter = async (i) => {
    const r = await p.locator(`#distBoard .cell:nth-child(${i + 1})`).boundingBox();
    return [r.x + r.width / 2, r.y + r.height / 2];
  };
  const n = await p.evaluate(() => JSON.parse(localStorage.getItem('puzzle-box:v1:dist')).n);
  const [x0, y0] = await cellCenter((n - 1) * n);
  const [x1, y1] = await cellCenter(n * n - 1);
  await reset();
  await p.mouse.move(x0, y0);
  await p.mouse.down();
  await p.mouse.move(x1, y1, { steps: 10 });
  await p.mouse.up();
  await p.waitForTimeout(150);
  const distDrag = await counts();
  assert(distDrag.vib > 0, `dist なぞり塗りで振動するはず: ${JSON.stringify(distDrag)}`);
  assert.strictEqual(distDrag.osc, 0, `dist なぞり塗りは無音のはず: ${JSON.stringify(distDrag)}`);
  console.log('BOMB BOOM BANG 単タップ発音・なぞり無音 OK:', { distTap, distDrag });

  await p.goBack();
  await p.waitForTimeout(150);

  assert.deepStrictEqual(errs, []);
  await ctx.close();

  // 6. 「視差効果を減らす」（reduced-motion: reduce）時の最後の一手で、
  //    直前の match / boom / error が clear / lose に即カットされないことを検証する
  const rctx = await b.newContext({ ...devices['Pixel 7'], reducedMotion: 'reduce' });
  await rctx.addInitScript(() => {
    window.__t0 = 0;
    window.__oscAt = [];
    window.__bufAt = [];
    const origOscStart = OscillatorNode.prototype.start;
    OscillatorNode.prototype.start = function (...args) {
      window.__oscAt.push(Math.round(performance.now() - window.__t0));
      return origOscStart.apply(this, args);
    };
    const origBufStart = AudioBufferSourceNode.prototype.start;
    AudioBufferSourceNode.prototype.start = function (...args) {
      window.__bufAt.push(Math.round(performance.now() - window.__t0));
      return origBufStart.apply(this, args);
    };
    navigator.vibrate = () => true;
  });
  const rp = await rctx.newPage();
  const rerrs = [];
  rp.on('pageerror', (e) => rerrs.push(e.message));
  rp.on('console', (m) => {
    if (m.type() === 'error') rerrs.push(m.text());
  });
  const rreset = () =>
    rp.evaluate(() => {
      window.__t0 = performance.now();
      window.__oscAt.length = 0;
      window.__bufAt.length = 0;
    });
  const revents = () => rp.evaluate(() => ({ osc: [...window.__oscAt], buf: [...window.__bufAt] }));

  await rp.goto('http://localhost:5173/');
  await rp.evaluate(() => {
    localStorage.clear();
    for (const k of ['dist', 'bang', 'ball', 'park', 'mine', 'cross', 'block']) {
      localStorage.setItem(`puzzle-box:seen:${k}`, '1');
    }
  });
  await rp.reload();
  await rp.waitForTimeout(200);

  // 6a. 雀牌BANG：最後の1組を消すと match が先（< 100ms）に鳴り、clear は 250ms 以上遅れて鳴る
  await rp.evaluate(() => {
    localStorage.setItem(
      'puzzle-box:v1:bang',
      JSON.stringify({
        C: 2,
        R: 2,
        tiles: [
          [0, 0, 0, 0],
          [1, 0, 0, 0],
        ],
        gone: [0],
        tray: [0],
        stack: [0],
        combo: 0,
        score: 0,
        stuck: false,
      }),
    );
  });
  await play(rp, 'bang');
  await rp.waitForSelector('#bangBoard .tile:not(.gone)');
  await rp.waitForTimeout(80);
  await rreset();
  await rp.evaluate(() => document.querySelector('#bangBoard .tile:not(.gone)').click());
  await rp.waitForSelector('#result:not([hidden])');
  await rp.waitForTimeout(500);
  const bangEv = await revents();
  const bangEarly = bangEv.osc.filter((t) => t < 100).length;
  const bangLate = bangEv.osc.filter((t) => t >= 250).length;
  assert(bangEarly >= 4 && bangLate >= 10, `bang calm 発音順・遅延が不正: ${JSON.stringify(bangEv)}`);
  await rp.click('#resultBtns button:first-child');
  await rp.waitForTimeout(100);

  // 6b. ボムスコ：最後のフラスコ爆発で boom が先（< 100ms）に鳴り、clear は 260ms 以上遅れて鳴る
  await rp.evaluate(() => {
    localStorage.setItem(
      'puzzle-box:v1:ball',
      JSON.stringify({
        tubes: [[0, 0, 0], [0], []],
        hist: [],
        lv: 1,
        diff: 1,
        used: false,
        first: [[0, 0, 0], [0], []],
      }),
    );
  });
  await play(rp, 'ball');
  await rp.waitForSelector('#ballBoard .flask');
  await rp.click('#ballBoard .flask:nth-child(2)');
  await rp.waitForTimeout(80);
  await rreset();
  await rp.click('#ballBoard .flask:nth-child(1)');
  await rp.waitForSelector('#result:not([hidden])');
  await rp.waitForTimeout(520);
  const ballEv = await revents();
  const ballEarlyBoom = ballEv.buf.filter((t) => t < 100).length;
  const ballLateClear = ballEv.osc.filter((t) => t >= 260).length;
  assert(ballEarlyBoom >= 2 && ballLateClear >= 10, `ball calm 発音順・遅延が不正: ${JSON.stringify(ballEv)}`);
  // ボムスコの結果画面の先頭ボタンは「マップへ」なので、マップからさらに戻ってタイトルへ行く
  await rp.click('#resultBtns button:first-child');
  await rp.waitForTimeout(100);
  await rp.goBack();
  await rp.waitForTimeout(150);

  // 6c. ダイナマイト駐車場 クリア：boom が先（< 100ms）に鳴り、clear は 260ms 以上遅れて鳴る
  await rp.evaluate(() => {
    localStorage.setItem(
      'puzzle-box:v1:park',
      JSON.stringify({ C: 4, R: 4, sticks: [{ x: 1, y: 0, len: 2, dir: 0 }], miss: 0 }),
    );
  });
  await play(rp, 'park');
  await rp.waitForSelector('#parkBoard .stick');
  await rp.waitForTimeout(80);
  await rreset();
  await rp.click('#parkBoard .stick');
  await rp.waitForSelector('#result:not([hidden])');
  await rp.waitForTimeout(520);
  const parkWinEv = await revents();
  const parkEarlyBoom = parkWinEv.buf.filter((t) => t < 100).length;
  const parkLateClear = parkWinEv.osc.filter((t) => t >= 260).length;
  assert(parkEarlyBoom >= 2 && parkLateClear >= 10, `park win calm 発音順・遅延が不正: ${JSON.stringify(parkWinEv)}`);
  await rp.click('#resultBtns button:first-child');
  await rp.waitForTimeout(100);

  // 6d. ダイナマイト駐車場 失敗：error が先（< 100ms）に鳴り、lose は 240ms 以上遅れて鳴る
  await rp.evaluate(() => {
    localStorage.setItem(
      'puzzle-box:v1:park',
      JSON.stringify({
        C: 4,
        R: 4,
        sticks: [
          { x: 1, y: 2, len: 2, dir: 0 },
          { x: 1, y: 0, len: 2, dir: 2 },
        ],
        miss: 2,
      }),
    );
  });
  await rp.goto('about:blank');
  await rp.goto('http://localhost:5173/');
  await play(rp, 'park');
  await rp.waitForSelector('#parkBoard .stick');
  await rp.waitForTimeout(80);
  await rreset();
  await rp.click('#parkBoard .stick:first-child');
  await rp.waitForSelector('#result:not([hidden])');
  await rp.waitForTimeout(500);
  const parkFailEv = await revents();
  const parkEarlyErr = parkFailEv.osc.filter((t) => t < 100).length;
  const parkLateLose = parkFailEv.osc.filter((t) => t >= 240).length;
  assert(parkEarlyErr >= 4 && parkLateLose >= 10, `park fail calm 発音順・遅延が不正: ${JSON.stringify(parkFailEv)}`);
  await rp.click('#resultBtns button:first-child');
  await rp.waitForTimeout(100);

  // 6e. 結果画面が出てすぐ（< 100ms）に「タイトルへ」を押すと、遅延 clear はキャンセルされる
  await rp.evaluate(() => {
    localStorage.setItem(
      'puzzle-box:v1:park',
      JSON.stringify({ C: 4, R: 4, sticks: [{ x: 1, y: 0, len: 2, dir: 0 }], miss: 0 }),
    );
  });
  await rp.goto('about:blank');
  await rp.goto('http://localhost:5173/');
  await play(rp, 'park');
  await rp.waitForSelector('#parkBoard .stick');
  await rp.waitForTimeout(80);
  await rreset();
  await rp.click('#parkBoard .stick');
  await rp.waitForSelector('#result:not([hidden])');
  await rp.click('#resultBtns button:first-child');
  await rp.waitForTimeout(480);
  const cancelEv = await revents();
  const cancelLate = cancelEv.osc.filter((t) => t >= 200).length;
  assert.strictEqual(cancelLate, 0, `結果画面を閉じた後に clear が鳴った: ${JSON.stringify(cancelEv)}`);

  // 6f. 雀牌BANG 宝箱開封（calm 時）：最後の1組で宝箱が開くときは prizeGold を途中で切らず、
  //     開封演出（1200ms）が終わってから結果画面と clear が出る（PR #55 中-1 回帰テスト）
  await rp.evaluate(() => {
    localStorage.setItem('puzzle-box:treasure:bang', JSON.stringify({ chest: 0, key: 1 }));
    localStorage.setItem(
      'puzzle-box:v1:bang',
      JSON.stringify({
        C: 2,
        R: 2,
        tiles: [
          [0, 0, 0, 35],
          [1, 0, 0, 35],
        ],
        gone: [0],
        tray: [0],
        stack: [0],
        combo: 0,
        score: 0,
        stuck: false,
      }),
    );
  });
  await rp.goto('about:blank');
  await rp.goto('http://localhost:5173/');
  await play(rp, 'bang');
  await rp.waitForSelector('#bangBoard .tile:not(.gone)');
  await rp.waitForTimeout(80);
  await rreset();
  await rp.evaluate(() => document.querySelector('#bangBoard .tile:not(.gone)').click());
  await rp.waitForTimeout(600);
  const earlyResultShown = await rp.evaluate(() => !document.querySelector('#result').hidden);
  assert.strictEqual(earlyResultShown, false, '宝箱開封中（600ms時点）に結果画面が出てはならない');
  const lid = await rp.evaluate(() => {
    const el = document.querySelector('.open-fx .lid');
    if (!el) return null;
    const m = new DOMMatrix(getComputedStyle(el).transform);
    return { tx: m.e, ty: m.f, deg: (Math.atan2(m.b, m.a) * 180) / Math.PI };
  });
  assert(
    lid && Math.abs(lid.tx + 6) < 0.5 && Math.abs(lid.ty + 26) < 0.5 && Math.abs(lid.deg + 28) < 0.5,
    `視差効果を減らす設定で宝箱の蓋が開いた状態で表示される: ${JSON.stringify(lid)}`,
  );
  await rp.waitForSelector('#result:not([hidden])', { timeout: 3000 });
  await rp.waitForTimeout(200);
  const chestEv = await revents();
  const chestPrize = chestEv.osc.filter((t) => t < 100).length;
  const chestClear = chestEv.osc.filter((t) => t >= 1000).length;
  assert(chestPrize >= 20 && chestClear >= 20, `宝箱開封 calm 発音順・待機が不正: ${JSON.stringify(chestEv)}`);
  await rp.click('#resultBtns button:first-child');
  await rp.waitForTimeout(100);

  // 6g. マインスイーパー 失敗（#56）：error が先（< 100ms）に鳴り、lose は 240ms 以上遅れて鳴る
  await rp.evaluate(() => {
    localStorage.setItem(
      'puzzle-box:v1:mine',
      JSON.stringify({
        lv: 2,
        cols: 5,
        rows: 5,
        total: 1,
        first: 0,
        mines: [24],
        st: Array(25).fill(0),
        miss: 2,
      }),
    );
  });
  await rp.goto('about:blank');
  await rp.goto('http://localhost:5173/');
  await play(rp, 'mine');
  await rp.waitForSelector('#mineBoard .mcell');
  await rp.waitForTimeout(80);
  await rreset();
  await rp.click('#mineBoard .mcell[data-i="24"]');
  await rp.waitForSelector('#result:not([hidden])');
  await rp.waitForTimeout(500);
  const mineFailEv = await revents();
  const mineEarlyErr = mineFailEv.osc.filter((t) => t < 100).length;
  const mineLateLose = mineFailEv.osc.filter((t) => t >= 240).length;
  assert(mineEarlyErr >= 4 && mineLateLose >= 10, `mine fail calm 発音順・遅延が不正: ${JSON.stringify(mineFailEv)}`);
  await rp.click('#resultBtns button:first-child');
  await rp.waitForTimeout(100);

  // 6h. ボムスコ「色を消す」クリア（#57）：pop が先（< 100ms）に鳴り、clear は 260ms 以上遅れて鳴る
  await rp.evaluate(() => {
    localStorage.setItem(
      'puzzle-box:items:ball',
      JSON.stringify({ n: { undo: 1, rewind: 1, tube: 1, erase: 1 }, plan: null, turn: 0 }),
    );
    localStorage.setItem(
      'puzzle-box:v1:ball',
      JSON.stringify({
        tubes: [[0, 0, 0], [0], []],
        hist: [],
        lv: 1,
        diff: 1,
        used: false,
        first: [[0, 0, 0], [0], []],
      }),
    );
  });
  await rp.goto('about:blank');
  await rp.goto('http://localhost:5173/');
  await play(rp, 'ball');
  await rp.waitForSelector('#ballBoard .flask');
  await rp.click('#ballErase');
  await rp.waitForTimeout(60);
  await rreset();
  await rp.click('#ballBoard .flask:nth-child(1)');
  await rp.waitForSelector('#result:not([hidden])');
  await rp.waitForTimeout(520);
  const eraseEv = await revents();
  const eraseEarlyPop = eraseEv.buf.filter((t) => t < 100).length;
  const eraseLateClear = eraseEv.osc.filter((t) => t >= 260).length;
  assert(eraseEarlyPop >= 1 && eraseLateClear >= 10, `ball erase calm 発音順・遅延が不正: ${JSON.stringify(eraseEv)}`);
  await rp.click('#resultBtns button:first-child');
  await rp.waitForTimeout(100);
  await rp.goBack();
  await rp.waitForTimeout(150);

  // 6i. 雀牌BANG 満杯敗退（#58）：tap が先（< 100ms）に鳴り、lose は 90ms 以上遅れて鳴る
  await rp.evaluate(() => {
    localStorage.setItem('puzzle-box:items:bang', JSON.stringify({ n: { undo: 0, shuffle: 0 }, plan: null, turn: 0 }));
    localStorage.setItem(
      'puzzle-box:v1:bang',
      JSON.stringify({
        C: 4,
        R: 2,
        tiles: [
          [0, 0, 0, 0],
          [1, 0, 0, 1],
          [2, 0, 0, 2],
          [3, 0, 0, 3],
        ],
        gone: [0, 1, 2],
        tray: [0, 1, 2],
        stack: [0, 1, 2],
        combo: 0,
        score: 0,
        stuck: false,
      }),
    );
  });
  await rp.goto('about:blank');
  await rp.goto('http://localhost:5173/');
  await play(rp, 'bang');
  await rp.waitForSelector('#bangBoard .tile:not(.gone)');
  await rp.waitForTimeout(80);
  await rreset();
  await rp.evaluate(() => document.querySelector('#bangBoard .tile:not(.gone)').click());
  await rp.waitForSelector('#result:not([hidden])');
  await rp.waitForTimeout(320);
  const bangLoseEv = await revents();
  const bangEarlyTap = bangLoseEv.osc.filter((t) => t < 100).length;
  const bangLateLose = bangLoseEv.osc.filter((t) => t >= 90).length;
  assert(bangEarlyTap >= 2 && bangLateLose >= 10, `bang defeat calm 発音順・遅延が不正: ${JSON.stringify(bangLoseEv)}`);
  await rp.click('#resultBtns button:first-child');
  await rp.waitForTimeout(100);

  // 6j. ブロックバスター 全消し＋ルーレット同時発生（#59 / PR #60 中-1）：
  //     match / gaugeFull → clear → shuffle の順になり、clear が後続の shuffle を途中で切らないこと
  await rp.evaluate(() => {
    const grid = Array(64).fill(0);
    for (let x = 0; x < 7; x++) grid[7 * 8 + x] = 1;
    localStorage.setItem(
      'puzzle-box:v1:block',
      JSON.stringify({
        grid,
        tray: [{ id: '1', at: [[0, 0]], w: 1, h: 1, c: 1 }, null, null],
        score: 0,
        combo: 0,
        cleared: false,
        gauge: 11,
        twice: 0,
        gold: false,
        small: false,
        spin: null,
        chance: null,
      }),
    );
  });
  await rp.goto('about:blank');
  await rp.goto('http://localhost:5173/');
  await play(rp, 'block');
  await rp.waitForSelector('#block .bk-slot .bk-piece');
  await rp.waitForTimeout(120);
  const blockDrag = await rp.evaluate(() => {
    const r = document.querySelector('#blockBoard').getBoundingClientRect();
    const cs = (r.width - 12) / 8;
    const f = document.querySelectorAll('#block .bk-slot')[0].getBoundingClientRect();
    const x0 = f.left + f.width / 2;
    const y0 = f.top + f.height / 2;
    return [x0, y0, x0 + (r.left + 6 + 7.5 * cs - x0) / 1.15, y0 + (r.top + 6 + 8 * cs + 50 - y0) / 1.15];
  });
  await rp.mouse.move(blockDrag[0], blockDrag[1]);
  await rp.mouse.down();
  await rp.mouse.move(blockDrag[2], blockDrag[3], { steps: 4 });
  await rreset();
  await rp.mouse.up();
  await rp.waitForTimeout(750);
  const blockEv = await revents();
  // クラスタごとに集計（15ms 以内の同時発火を 1 回の SE 呼び出しとみなす）
  const clusters = [];
  for (const t of blockEv.osc) {
    const last = clusters[clusters.length - 1];
    if (last && t - last.at <= 15) last.n++;
    else clusters.push({ at: t, n: 1 });
  }
  const clearCluster = clusters.find((c) => c.n >= 25);
  assert(clearCluster, `block clear が検出できない: ${JSON.stringify(clusters)}`);
  const earlyMatch = clusters.some((c) => c.at < 150);
  const shuffleAfterClear = clusters.some((c) => c.at > clearCluster.at + 40 && c.n >= 8);
  assert(
    earlyMatch && clearCluster.at >= 200 && shuffleAfterClear,
    `block 全消し＋ルーレットの発音順が不正: ${JSON.stringify(clusters)}`,
  );

  console.log('reduced-motion 発音順・遅延・キャンセル OK:', {
    bang: { early: bangEarly, late: bangLate },
    ball: { earlyBoom: ballEarlyBoom, lateClear: ballLateClear },
    parkWin: { earlyBoom: parkEarlyBoom, lateClear: parkLateClear },
    parkFail: { earlyErr: parkEarlyErr, lateLose: parkLateLose },
    cancelLate,
    chest: { prize: chestPrize, clear: chestClear },
    mineFail: { earlyErr: mineEarlyErr, lateLose: mineLateLose },
    ballErase: { earlyPop: eraseEarlyPop, lateClear: eraseLateClear },
    bangLose: { earlyTap: bangEarlyTap, lateLose: bangLateLose },
    blockClearSpin: { clearAt: clearCluster.at, clusters: clusters.map((c) => `${c.at}:${c.n}`) },
  });

  assert.deepStrictEqual(rerrs, []);
  await rctx.close();
  await b.close();
  console.log('e2e/sound.cjs ALL OK!');
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
