const { devices } = require('playwright');
const assert = require('assert');
const { launch, play, pause } = require('./lib/nav.cjs');
// ブロックバスター：練習・置く・消す・手元に戻す・中断復元・ルーレットの各賞・一掃チャンス（動かし直し・成功・失敗）・終わり
(async () => {
  const b = await launch();
  const U = 'http://localhost:5173/';
  const errs = [];
  const open = async (size) => {
    const p = await (await b.newContext({ ...devices['Pixel 7'], ...size })).newPage();
    p.on('pageerror', (e) => errs.push(e.message));
    const set = (k, v) => p.evaluate(([k, v]) => localStorage.setItem('puzzle-box:' + k, JSON.stringify(v)), [k, v]);
    const get = (k) => p.evaluate((k) => JSON.parse(localStorage.getItem('puzzle-box:' + k)), k);
    const reopen = async () => {
      await p.goto('about:blank');
      await p.goto(U);
      await play(p, 'block');
    };
    await p.goto(U);
    await p.evaluate(() => localStorage.clear());
    await set('seen:title', 1);
    await set('last', 'block');
    // 手元の i 番目（board なら盤面のマス）をつまんで、盤面の [x, y] へ運ぶ。運ぶブロックの大きさは w×h
    const carry = async (from, [x, y], w, h, drop = true) => {
      const q = await p.evaluate(
        ([from, x, y, w, h]) => {
          const mid = (e) => {
            const r = e.getBoundingClientRect();
            return [r.left + r.width / 2, r.top + r.height / 2];
          };
          const el = document.querySelector('#blockBoard'),
            r = el.getBoundingClientRect(),
            cs = parseFloat(el.style.getPropertyValue('--cs'));
          const [x0, y0] = mid(
            document.querySelectorAll(typeof from === 'number' ? '.bk-slot' : '#blockBoard .bk-cell')[
              typeof from === 'number' ? from : from.cell
            ],
          );
          return [
            x0,
            y0,
            x0 + (r.left + 6 + (x + w / 2) * cs - x0) / 1.15,
            y0 + (r.top + 6 + (y + h) * cs + 50 - y0) / 1.15,
          ];
        },
        [from, x, y, w, h],
      );
      await p.mouse.move(q[0], q[1]);
      await p.mouse.down();
      await p.mouse.move(q[2], q[3], { steps: 4 });
      if (drop) await p.mouse.up();
    };
    const ready = () =>
      p.waitForFunction(
        () =>
          JSON.parse(localStorage.getItem('puzzle-box:v1:block'))?.tray.every(Boolean) &&
          document.querySelector('#blockSpin').hidden &&
          document.querySelectorAll('.bk-slot .bk-piece').length === 3,
        null,
        { timeout: 12000 },
      );
    return { p, set, get, reopen, carry, ready };
  };
  const dot = (c = 1) => ({ id: '1', at: [[0, 0]], w: 1, h: 1, c });
  const bar = (n, c = 1) => ({ id: 'bar', at: Array.from({ length: n }, (_, k) => [k, 0]), w: n, h: 1, c });
  const base = {
    tray: [dot(), dot(), dot()],
    score: 0,
    combo: 0,
    cleared: false,
    gauge: 0,
    twice: 0,
    gold: false,
    small: false,
    spin: null,
    chance: null,
  };
  /** 行ごとの文字（.＝空き）から盤面を作る */
  const grid = (rows) => Array.from({ length: 64 }, (_, i) => Number((rows[(i / 8) | 0] ?? '')[i % 8] ?? 0) || 0);
  const low = (...rows) => grid([...Array(8 - rows.length).fill(''), ...rows]);

  // 練習：すき間に入れると列が消え、説明が進む。2回使い切ると終わる
  const tutorial = async () => {
    const { p, get, reopen, carry, ready } = await open();
    const step = () => p.evaluate(() => document.querySelector('#block .tutor')?.dataset.step ?? null);
    await reopen();
    await p.waitForTimeout(900);
    assert(!(await p.evaluate(() => document.querySelector('#help').open)), '遊び方が自動で開いた');
    assert.strictEqual(await step(), 'start');
    assert.strictEqual(await p.locator('#block .tut-spot').count(), 2);
    await carry(0, [3, 7], 2, 1);
    await p.waitForTimeout(100);
    assert.strictEqual(await step(), 'line');
    assert(
      (await get('v1:block')).grid.every((v) => !v),
      '列が消えていない',
    );
    await p.waitForTimeout(900);
    await carry(1, [0, 0], 2, 2);
    await p.waitForTimeout(250);
    await carry(2, [4, 0], 2, 2);
    await ready();
    assert.strictEqual(await step(), 'gauge');
    console.log('練習 OK');
  };

  // 置く・戻す・まとめ消し・ゲージ・中断復元・やめる
  const basics = async () => {
    const { p, set, get, reopen, carry } = await open();
    await set('seen:block', 1);
    await set('v1:block', {
      ...base,
      grid: low('1111111.', '2222222.', '3.......'),
      tray: [
        {
          id: 'v',
          at: [
            [0, 0],
            [0, 1],
          ],
          w: 1,
          h: 2,
          c: 5,
        },
        dot(),
        bar(5),
      ],
    });
    await reopen();
    await p.waitForTimeout(300);
    // 離す前に、消える2列が光る
    await carry(0, [7, 5], 1, 2, false);
    await p.waitForTimeout(100);
    assert.strictEqual(await p.locator('#blockBoard .will').count(), 16);
    await p.mouse.up();
    await p.waitForTimeout(80);
    const s = await get('v1:block');
    assert.strictEqual(s.score, 2 + 2 * 2 * 10);
    assert.strictEqual(s.gauge, 2);
    assert.strictEqual(s.grid.filter(Boolean).length, 1);
    await p.waitForTimeout(1500); // 札が届いて数え終わる・玉がゲージに届く
    assert.strictEqual(await p.textContent('#blockScore'), '42');
    assert.strictEqual(await p.locator('#blockPips .filled').count(), 2);
    assert.strictEqual(await p.locator('#block .bk-fx').count(), 0, '演出の部品が残っている');
    assert.strictEqual(await p.locator('#blockBoard .filled').count(), 1);
    // 置けない所で離すと手元に戻る
    const box = await p.locator('.bk-slot').nth(1).boundingBox();
    await p.mouse.move(box.x + 30, box.y + 60);
    await p.mouse.down();
    await p.mouse.move(box.x + 40, box.y + 90);
    await p.mouse.up();
    await p.waitForTimeout(300);
    assert.strictEqual(await p.locator('.bk-slot .bk-piece').count(), 2);
    // 四隅に届く。画面の外までは運ばない
    for (const [x, y] of [
      [0, 0],
      [7, 0],
      [0, 6],
      [7, 7],
    ]) {
      await set('v1:block', { ...base, grid: low('3') });
      await reopen();
      await carry(0, [x, y], 1, 1);
      assert.strictEqual((await get('v1:block')).grid[y * 8 + x], 1, `(${x}, ${y}) に置けない`);
    }
    await reopen();
    assert.strictEqual((await get('v1:block')).tray.filter(Boolean).length, 2);
    // ポーズ → 新しい盤面：得点があるときは確かめる
    await pause(p, 'block', '#pauseNew');
    assert.match(await p.textContent('#dlgMsg'), /1点/);
    await p.click('#dlgBtns .primary');
    assert.strictEqual((await get('v1:block')).score, 0);
    // 壊れた保存は捨てる
    await set('v1:block', { ...base, grid: [1, 2, 3] });
    await reopen();
    assert.strictEqual((await get('v1:block')).grid.length, 64);
    console.log('置く・消す・戻す・四隅・中断復元・やめる・壊れた保存 OK');
  };

  // 使い切ると、満タンのゲージからルーレットへ。賞ごとの効き目
  const prizes = (ks) => async () => {
    const { p, set, get, reopen, ready } = await open();
    await set('seen:block', 1);
    for (const k of ks) {
      await set('luck:block', 2);
      await set('v1:block', {
        ...base,
        grid: low('5', '111111..', '22222...'),
        tray: [null, null, null],
        gauge: 13,
        spin: k,
        score: 7,
      });
      await reopen();
      await p.waitForSelector('#blockSpin:not([hidden])');
      // 止まった所の枠が、当たった賞になっている（盤の色で確かめる）
      await p.waitForSelector('#blockSpin.is-won, #blockSpin.is-gold', { timeout: 9000 });
      const hit = await p.evaluate(() => {
        const w = document.querySelector('#blockWheel'),
          a = (360 - (parseFloat(w.style.rotate) % 360)) % 360;
        const stops = [...getComputedStyle(w).backgroundImage.matchAll(/([\d.]+)deg(?: ([\d.]+)deg)?/g)].flatMap((m) =>
          m.slice(1).filter(Boolean).map(Number),
        );
        for (let i = 0; i < stops.length; i += 2) if (a >= stops[i] && a < stops[i + 1]) return i / 2;
        return -1;
      });
      assert.strictEqual(hit, k, '止まった枠と賞が違う');
      await ready();
      const s = await get('v1:block');
      assert.strictEqual(s.gauge, 0);
      assert.strictEqual(s.spin, null);
      assert.strictEqual(await get('luck:block'), k ? 3 : 0);
      const n = s.grid.filter(Boolean).length;
      assert(
        [
          !!s.chance,
          n === 1,
          s.twice === 6,
          s.tray.length === 3 && s.tray.every((q) => q.at.length <= 3),
          s.guard === 1,
        ][k],
        `賞 ${k} の効き目: ${JSON.stringify(s)}`,
      );
      await p.waitForTimeout(700);
      assert.strictEqual(await p.locator('#blockBoard .filled').count(), n);
      assert.strictEqual(await p.locator('#block .bk-fx').count(), 0, '演出の部品が残っている');
    }
    console.log(`ルーレット ${ks} OK`);
  };

  // 一掃チャンス：途中では消えない・動かし直せる・3つ目で空になる・空にならなければ続く
  const sweep = async () => {
    const { p, set, get, reopen, carry, ready } = await open();
    await set('seen:block', 1);
    await set('v1:block', {
      ...base,
      grid: low('5....55.', '111..11.', '2.2222..'),
      tray: [null, null, null],
      gold: true,
    });
    await reopen();
    await ready();
    const s = await get('v1:block'),
      left = s.grid.filter(Boolean).length;
    await p.waitForTimeout(700);
    assert(await p.locator('#block.chance').count());
    await carry(2, s.chance.to[2], s.tray[2].w, s.tray[2].h);
    await p.waitForTimeout(300);
    assert.strictEqual((await get('v1:block')).grid.filter(Boolean).length, left + s.tray[2].at.length);
    // つまみ直して、盤面の外で離す
    const [ax, ay] = s.tray[2].at[0],
      [tx, ty] = s.chance.to[2];
    const c = await p
      .locator('#blockBoard .bk-cell')
      .nth((ty + ay) * 8 + tx + ax)
      .boundingBox();
    await p.mouse.move(c.x + c.width / 2, c.y + c.height / 2);
    await p.mouse.down();
    await p.mouse.move(200, 830, { steps: 3 });
    await p.mouse.up();
    await p.waitForTimeout(300);
    assert((await get('v1:block')).tray.every(Boolean), '手元に戻らない');
    assert.strictEqual((await get('v1:block')).grid.filter(Boolean).length, left);
    // 1つ置いて閉じても、続きから
    await carry(0, s.chance.to[0], s.tray[0].w, s.tray[0].h);
    await reopen();
    await p.waitForTimeout(300);
    assert.strictEqual((await get('v1:block')).chance.placed.length, 1);
    await carry(1, s.chance.to[1], s.tray[1].w, s.tray[1].h);
    await p.waitForTimeout(250);
    await carry(2, s.chance.to[2], s.tray[2].w, s.tray[2].h);
    await p.waitForTimeout(150);
    const mid = await get('v1:block'); // 息をのむ間に閉じても、結果は決まっている
    assert(mid.grid.every((v) => !v) && mid.score > 1000);
    await ready();
    const e = await get('v1:block');
    assert.strictEqual(e.score, mid.score);
    assert(e.grid.every((v) => !v) && !e.chance);
    await p.waitForTimeout(900);
    assert.strictEqual(await p.textContent('#blockScore'), String(e.score));
    assert(!(await p.locator('#block.chance').count()));
    assert.strictEqual(await get('best:block'), e.score);
    console.log('一掃チャンス: 動かし直し・中断・成功 OK');

    // 外した：残った金はただのブロックになって続く
    const g = [dot(8), dot(8), dot(8)];
    await set('v1:block', {
      ...base,
      grid: low('5'),
      tray: g,
      chance: {
        to: [
          [1, 7],
          [2, 7],
          [3, 7],
        ],
        placed: [],
      },
    });
    await reopen();
    await p.waitForTimeout(300);
    for (const i of [0, 1, 2]) {
      await carry(i, [i * 2, 0], 1, 1);
      await p.waitForTimeout(250);
    }
    await ready();
    const f = await get('v1:block');
    assert(!f.chance && f.grid.filter(Boolean).length === 4 && !f.grid.includes(8), JSON.stringify(f.grid));
    console.log('一掃チャンス: 失敗 OK');
  };

  // どれも置けなくなったら終わり。もう1回で新しいゲーム。小さい画面でも収まる
  const end = async () => {
    const { p, set, get, reopen, carry } = await open({ viewport: { width: 320, height: 568 } });
    await set('seen:block', 1);
    await set('best:block', 50);
    const chk = Array.from({ length: 64 }, (_, i) => (((i % 8) + ((i / 8) | 0)) % 2 ? 3 : 0));
    await set('v1:block', { ...base, grid: chk, score: 60, tray: [dot(), bar(3), null] });
    await reopen();
    await p.waitForTimeout(300);
    assert.strictEqual(await p.locator('.bk-slot.no').count(), 1);
    const fit = await p.evaluate(() => {
      const b = document.querySelector('#blockBoard').getBoundingClientRect(),
        t = document.querySelector('#blockTray').getBoundingClientRect(),
        top = document.querySelector('.bk-top').getBoundingClientRect();
      return (
        b.left >= 0 && b.right <= innerWidth && b.top >= top.bottom && b.bottom <= t.top && t.bottom <= innerHeight
      );
    });
    assert(fit, '小さい画面で重なる・はみ出す');
    await carry(0, [0, 0], 1, 1);
    await p.waitForSelector('#result:not([hidden])');
    assert.strictEqual(await p.getAttribute('#result h2', 'aria-label'), '新記録！');
    assert.match(await p.textContent('#resultBody'), /61点/);
    assert.strictEqual(await get('v1:block'), null);
    await p.click('#resultBtns .primary');
    await p.waitForTimeout(200);
    assert((await get('v1:block')).grid.every((v) => !v));
    await pause(p, 'block', '#pauseHome');
    assert.match(await p.textContent('.title-card[data-game=block] .pill'), /ベスト 61/);
    // 終わる演出の途中でタイトルへ戻っても、結果がタイトルに重ならない
    await set('v1:block', { ...base, grid: chk, score: 9, tray: [dot(), bar(3), null] });
    await reopen();
    await carry(0, [0, 0], 1, 1);
    await p.goBack();
    await p.waitForTimeout(2200);
    assert(await p.isVisible('#title'));
    assert(await p.isHidden('#result'));
    console.log('終わり・もう1回・小さい画面 OK');
  };

  // コンボの札：続いている間だけ出て、あと1手で赤くなり、途切れると灰色になって消える
  const combo = async () => {
    const { p, set, get, reopen, carry, ready } = await open();
    // [数, 見えているか, 赤か, 灰色か]
    const tag = () =>
      p.evaluate(() => {
        const e = document.querySelector('#blockCombo'),
          c = e.classList;
        return [
          e.querySelector('b').textContent,
          getComputedStyle(e).visibility === 'visible',
          c.contains('last'),
          c.contains('broken'),
        ];
      });
    await set('seen:block', 1);
    await set('v1:block', { ...base, grid: low('3', '1111111.'), tray: [dot(), dot(), dot()] });
    await reopen();
    assert.deepStrictEqual(await tag(), ['0', false, false, false]);
    await carry(0, [7, 7], 1, 1);
    await p.waitForTimeout(150);
    assert.deepStrictEqual(await tag(), ['1', true, false, false]);
    // もう1列消した手札なら、残りで消えなくても続く
    await carry(1, [0, 0], 1, 1);
    await p.waitForTimeout(250);
    await carry(2, [2, 0], 1, 1);
    await ready();
    assert.strictEqual((await get('v1:block')).combo, 1);
    assert.deepStrictEqual(await tag(), ['1', true, false, false]);
    // 3つとも消さずに置くと途切れる
    await set('v1:block', { ...base, grid: low('3'), combo: 4, tray: [dot(), dot(), dot()] });
    await reopen();
    assert.deepStrictEqual(await tag(), ['4', true, false, false]);
    await carry(0, [0, 0], 1, 1);
    await p.waitForTimeout(250);
    await carry(1, [2, 0], 1, 1);
    await p.waitForTimeout(250);
    assert.deepStrictEqual(await tag(), ['4', true, true, false]);
    await carry(2, [4, 0], 1, 1);
    await p.waitForTimeout(250);
    assert.deepStrictEqual(await tag(), ['4', true, false, true]);
    assert.strictEqual((await get('v1:block')).combo, 0);
    await p.waitForTimeout(1800);
    assert.deepStrictEqual(await tag(), ['0', false, false, false]);
    console.log('コンボの札 OK');
  };

  // 「動きを減らす」設定でも、おそうじで消えたブロックが画面に残らない
  const reduced = async () => {
    const { p, set, get, reopen, ready } = await open({ reducedMotion: 'reduce' });
    await set('seen:block', 1);
    await set('v1:block', {
      ...base,
      grid: low('5', '111111..', '22222...'),
      tray: [null, null, null],
      gauge: 13,
      spin: 1,
    });
    await reopen();
    await ready();
    await p.waitForTimeout(500);
    assert.strictEqual((await get('v1:block')).grid.filter(Boolean).length, 1);
    assert.strictEqual(await p.locator('#blockBoard .filled').count(), 1, '消えたブロックが画面に残っている');
    console.log('動きを減らす設定のおそうじ OK');
  };

  // 初めてのゲームは「新記録！」にしない
  const first = async () => {
    const { p, set, get, reopen, carry } = await open();
    await set('seen:block', 1);
    await reopen();
    assert.strictEqual((await get('v1:block')).first, true);
    const chk = Array.from({ length: 64 }, (_, i) => (((i % 8) + ((i / 8) | 0)) % 2 ? 3 : 0));
    await set('v1:block', { ...base, first: true, grid: chk, tray: [dot(), dot(), bar(3)] });
    await reopen();
    await carry(0, [0, 0], 1, 1);
    await p.waitForTimeout(300);
    await carry(1, [2, 0], 1, 1);
    await p.waitForSelector('#result:not([hidden])');
    assert.strictEqual(await p.getAttribute('#result h2', 'aria-label'), 'ここまで！');
    await p.click('#resultBtns .primary');
    await p.waitForTimeout(200);
    assert.strictEqual((await get('v1:block')).first, false);
    console.log('初めてのゲームの結果 OK');
  };

  // 得点を数えている間に新しいゲームにしても、前の得点が残らない
  const recount = async () => {
    const { p, set, get, reopen, carry } = await open();
    await set('seen:block', 1);
    await set('v1:block', { ...base, score: 1000, grid: low('3', '1111111.') });
    await reopen();
    await p.waitForTimeout(300);
    await p.evaluate(() => {
      const click = (q) => document.querySelector(q)?.click();
      const watch = () => {
        if (document.querySelector('#blockScore').textContent === '1000') return requestAnimationFrame(watch);
        click('#block [data-pause]');
        const go = () => {
          if (JSON.parse(localStorage.getItem('puzzle-box:v1:block')).score === 0) return;
          if (document.querySelector('#pause').open) click('#pauseNew');
          else click('#dlgBtns .primary');
          requestAnimationFrame(go);
        };
        go();
      };
      watch();
    });
    await carry(0, [7, 7], 1, 1);
    await p.waitForFunction(() => JSON.parse(localStorage.getItem('puzzle-box:v1:block')).score === 0);
    await p.waitForTimeout(700);
    assert.strictEqual((await get('v1:block')).score, 0);
    assert.strictEqual(await p.textContent('#blockScore'), '0');
    console.log('数え上げ中の新しいゲーム OK');
  };

  // ルーレットの途中でタイトルへ戻る：タイトルでは震えず、戻れば続きから遊べる
  const away = async () => {
    const { p, set, get, reopen, ready } = await open();
    await p.addInitScript(() => {
      window.__v = 0;
      navigator.vibrate = () => (window.__v++, true);
    });
    await set('seen:block', 1);
    await set('v1:block', { ...base, grid: low('5'), tray: [null, null, null], gauge: 13, spin: 4 });
    await reopen();
    await p.waitForSelector('#blockSpin:not([hidden])');
    await p.waitForTimeout(1500);
    assert((await p.evaluate(() => window.__v)) > 0, 'ルーレットで震えていない');
    await p.goBack();
    await p.waitForSelector('#title:not([hidden])');
    await p.evaluate(() => {
      window.__v = 0;
    });
    await ready();
    await p.waitForTimeout(300);
    assert.strictEqual(await p.evaluate(() => window.__v), 0, 'タイトルで震えた');
    await play(p, 'block');
    assert.strictEqual((await get('v1:block')).guard, 1);
    assert.strictEqual(await p.locator('.bk-slot .bk-piece').count(), 3);
    console.log('ルーレット中にタイトルへ OK');
  };

  // 自力の全消し・得点2倍の減り方・運んでいる間の中断・チャンス中に盤面の余白を押す
  const misc = async () => {
    const { p, set, get, reopen, carry } = await open();
    await set('seen:block', 1);
    await set('v1:block', { ...base, grid: low('1111111.'), twice: 3 });
    await reopen();
    await p.waitForTimeout(300);
    await carry(1, [3, 3], 1, 1, false);
    await p.evaluate(() =>
      document
        .querySelector('#block')
        .dispatchEvent(new PointerEvent('pointercancel', { pointerId: 1, bubbles: true })),
    );
    await p.mouse.up();
    await p.waitForTimeout(400);
    let s = await get('v1:block');
    assert(s.tray.every(Boolean) && s.grid.filter(Boolean).length === 7, '中断したのに置かれた');
    assert.strictEqual(await p.locator('.bk-slot .bk-piece').count(), 3);
    await carry(0, [7, 7], 1, 1);
    await p.waitForTimeout(100);
    s = await get('v1:block');
    assert.strictEqual(s.score, (1 + 10) * 2 + 500);
    assert.strictEqual(s.twice, 2);
    assert(s.grid.every((v) => !v));

    await set('v1:block', {
      ...base,
      grid: Array.from({ length: 64 }, (_, i) => (i === 7 ? 8 : i === 60 ? 5 : 0)),
      tray: [null, dot(8), dot(8)],
      chance: {
        to: [
          [7, 0],
          [2, 7],
          [3, 7],
        ],
        placed: [{ i: 0, p: dot(8), x: 7, y: 0 }],
      },
    });
    await reopen();
    await p.waitForTimeout(500);
    const r = await p.locator('#blockBoard').boundingBox(),
      cell = (r.width - 12) / 8;
    await p.mouse.move(r.x + 2, r.y + 6 + cell * 1.5);
    await p.mouse.down();
    await p.waitForTimeout(100);
    assert.strictEqual((await get('v1:block')).chance.placed.length, 1, '余白を押して、隣の段をつかんだ');
    await p.mouse.up();
    console.log('全消し・得点2倍・中断・余白 OK');
  };

  // コンボガード：コンボ0では消費せず持ち越し、コンボ中なら1回だけ途切れず守られる
  const guardTest = async () => {
    const { p, set, get, reopen, carry } = await open();
    await set('seen:block', 1);
    await set('v1:block', { ...base, grid: low('1'), tray: [dot(1), dot(2), dot(3)], combo: 0, guard: 1 });
    await reopen();
    for (let i = 0; i < 3; i++) {
      await carry(i, [i, 0], 1, 1);
      await p.waitForTimeout(260);
    }
    assert.strictEqual((await get('v1:block')).guard, 1, 'コンボ0でガードを消費した');
    assert(await p.isVisible('#blockGuard'), 'コンボ0でも盾が出ていない');

    await set('v1:block', { ...base, grid: low('1'), tray: [dot(1), dot(2), dot(3)], combo: 3, guard: 1 });
    await reopen();
    for (let i = 0; i < 2; i++) {
      await carry(i, [i, 0], 1, 1);
      await p.waitForTimeout(260);
    }
    assert(
      !(await p.locator('#blockCombo').evaluate((e) => e.classList.contains('last'))),
      'ガードがあるのに赤くなっている',
    );
    await carry(2, [2, 0], 1, 1);
    await p.waitForTimeout(350);
    const s = await get('v1:block');
    assert.strictEqual(s.combo, 3, 'ガードでコンボが守られていない');
    assert.strictEqual(s.guard, 0, 'ガードが消費されていない');

    // 一掃チャンス失敗時も saveDecided で guard を消費してコンボを守る
    await set('v1:block', {
      ...base,
      grid: Array.from({ length: 64 }, (_, i) => (i === 0 ? 8 : i === 1 ? 8 : i === 60 ? 5 : 0)),
      tray: [null, null, dot(8)],
      combo: 4,
      guard: 1,
      chance: {
        to: [
          [0, 0],
          [1, 0],
          [2, 0],
        ],
        placed: [
          { i: 0, p: dot(8), x: 0, y: 0 },
          { i: 1, p: dot(8), x: 1, y: 0 },
        ],
      },
    });
    await reopen();
    await carry(2, [2, 0], 1, 1);
    await p.waitForTimeout(100);
    const s2 = await get('v1:block');
    assert.strictEqual(s2.combo, 4, '一掃失敗の保存でコンボが失われた');
    assert.strictEqual(s2.guard, 0, '一掃失敗の保存でガードが消費されていない');
    console.log('コンボガード: 持ち越し・発動・一掃失敗保存 OK');
  };

  await Promise.all([reduced, first, recount, away, misc, guardTest].map((f) => f()));
  await Promise.all([tutorial, basics, combo, prizes([0, 1, 2]), prizes([3, 4]), sweep, end].map((f) => f()));
  console.log('errors:', errs);
  assert.deepStrictEqual(errs, []);
  await b.close();
})();
