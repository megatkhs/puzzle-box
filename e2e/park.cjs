const { devices } = require('playwright');
const assert = require('assert');
const { launch, play } = require('./lib/nav.cjs');
// ダイナマイト駐車場：出られる1本は外へ・ふさがっているとミス・全部出してクリア・3ミスで失敗・ヒント・放り投げ・再開・太いダイナマイト
(async () => {
  const b = await launch();
  const p = await (await b.newContext({ ...devices['Pixel 7'], reducedMotion: 'reduce' })).newPage(); // 動きなしで、操作の結果だけを見る
  const errs = [];
  p.on('pageerror', (e) => errs.push(e.message));
  const U = 'http://localhost:5173/';
  const set = (k, v) => p.evaluate(([k, v]) => localStorage.setItem('puzzle-box:' + k, JSON.stringify(v)), [k, v]);
  const get = (k) => p.evaluate((k) => JSON.parse(localStorage.getItem('puzzle-box:' + k)), k);
  // A：横向き・右へ（B にふさがれている）、B：縦・上へ（出られる）
  const A = { x: 0, y: 1, len: 2, dir: 1 },
    B = { x: 3, y: 0, len: 3, dir: 0 };
  const open = async (sticks, miss = 0) => {
    if (sticks) await set('v1:park', { C: 4, R: 3, sticks, miss });
    await p.goto('about:blank');
    await p.goto(U);
    if (await p.isVisible('#title')) await play(p, 'park');
    await p.waitForTimeout(200);
  };
  const n = () => p.locator('#parkBoard .stick').count();
  const tap = async (i) => {
    await p.click(`#parkBoard .stick >> nth=${i}`);
    await p.waitForTimeout(80);
  };
  const livesText = () => p.getAttribute('#parkLives', 'aria-label');
  const res = () =>
    p.evaluate(() =>
      document.querySelector('#result').hidden
        ? null
        : [
            document.querySelector('#result h2').getAttribute('aria-label'),
            ...[...document.querySelectorAll('#result .line')].map((e) => e.textContent),
          ].join(' / '),
    );
  const assertRibbonVisible = async (label) => {
    const r = await p.evaluate(() => ({
      band: getComputedStyle(document.querySelector('.rb-band')).clipPath,
      tails: [...document.querySelectorAll('.rb-tail')].map((e) => getComputedStyle(e).opacity),
      chars: [...document.querySelectorAll('.rb-ch')].map((e) => {
        const s = getComputedStyle(e);
        return { scale: s.scale, opacity: s.opacity };
      }),
    }));
    assert.strictEqual(r.band, 'inset(0px)', `${label}: リボン帯が表示されている`);
    assert(r.tails.length === 2 && r.tails.every((o) => o === '1'), `${label}: リボンの尾が表示されている`);
    assert(
      r.chars.length > 0 && r.chars.every((c) => c.scale === '1' && c.opacity === '1'),
      `${label}: リボン文字が表示されている`,
    );
  };
  const count = (id) => p.textContent(`#${id} .count`);

  await p.goto(U);
  await p.evaluate(() => (localStorage.clear(), localStorage.setItem('puzzle-box:seen:park', '1')));
  await open();
  assert((await n()) >= 4, 'Lv.1 の盤面にダイナマイトがない');

  // ふさがっている A → ミス1回（その場に残る）。B は外へ。A も出られるようになり、全部出てクリア
  await open([A, B]);
  await tap(0);
  assert.strictEqual(await n(), 2);
  assert.strictEqual(await livesText(), 'ミスあと2回');
  // 再開：ミスの数ごと戻る
  await open();
  assert.strictEqual(await livesText(), 'ミスあと2回');
  assert.strictEqual(await n(), 2);
  await tap(1);
  assert.strictEqual(await n(), 1);
  await tap(0);
  await p.waitForTimeout(200);
  const won = await res();
  console.log('クリア:', won);
  assert.match(won, /ぜんぶ爆破！ \/ 1連勝$/);
  await assertRibbonVisible('クリア');
  assert.strictEqual(await get('level:park'), 2);
  assert.strictEqual(await get('v1:park'), null);

  // ヒント：出られる1本（B）が光る
  await open([A, B]);
  await p.click('#parkHint');
  assert.strictEqual(await count('parkHint'), '2');
  assert.strictEqual(await p.getAttribute('#parkBoard .stick >> nth=1', 'class'), 'stick hint');
  // 放り投げ：ふさがっている A でも外へ。ミスにならない
  await p.click('#parkToss');
  assert(await p.isVisible('#park .if-pick'));
  await tap(0);
  assert.strictEqual(await n(), 1);
  assert.strictEqual(await count('parkToss'), '2');
  assert.strictEqual(await livesText(), 'ミスあと3回');
  assert(!(await p.isVisible('#park .if-pick')));
  console.log('ヒント・放り投げ OK');

  // 3回ぶつかると失敗。連勝が途切れ、レベルが下がる
  await open([A, B]);
  for (let k = 0; k < 3; k++) await tap(0);
  await p.waitForTimeout(100);
  const lost = await res();
  console.log('失敗:', lost);
  assert.match(lost, /失敗… \/ ミスが3回 \/ 1連勝でストップ・Lv\.1 に下がります/);
  await assertRibbonVisible('失敗');
  assert.strictEqual(await get('level:park'), 1);

  // 太いダイナマイト（2列ぶん）：前の2列のうち1列でもふさがっているとミス。ふさいでいる1本を出せば出られる
  await open([
    { x: 0, y: 0, len: 3, dir: 1, wd: 2 },
    { x: 3, y: 1, len: 2, dir: 2 },
  ]);
  assert.strictEqual(await p.getAttribute('#parkBoard .stick >> nth=0', 'class'), 'stick big');
  await tap(0);
  assert.strictEqual(await n(), 2);
  assert.strictEqual(await livesText(), 'ミスあと2回');
  await tap(1);
  assert.strictEqual(await n(), 1);
  await tap(0);
  await p.waitForTimeout(200);
  assert.match(await res(), /ぜんぶ爆破！/);
  console.log('太いダイナマイト OK');

  console.log('errors:', errs);
  assert.deepStrictEqual(errs, []);
  await b.close();
})();
