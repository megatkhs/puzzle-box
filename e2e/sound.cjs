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
  await b.close();
  console.log('e2e/sound.cjs ALL OK!');
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
