const { chromium, devices } = require('playwright');
const assert = require('assert');
(async () => {
  const b = await chromium.launch({ channel: 'chrome' });
  const p = await (await b.newContext({ ...devices['iPhone 13'] })).newPage();
  const errs = []; p.on('pageerror', e => errs.push(e.message));
  await p.goto('http://localhost:5173/'); await p.evaluate(() => localStorage.clear()); await p.reload();
  const open = () => p.evaluate(() => document.querySelector('#help').open);
  const state = () => p.evaluate(() => [document.querySelector('#helpPrev').textContent, document.querySelector('#helpNext').textContent, [...document.querySelectorAll('#helpDots i')].findIndex(d => d.classList.contains('on'))].join(' / '));
  for (const id of ['dist', 'sh', 'tr']) {
    await p.click(`[data-go=${id}]`); await p.waitForTimeout(300);
    assert(await open(), id + ': 初回に出ない');
    const shots = [];
    for (let i = 0; ; i++) {
      shots.push(await state());
      if ((await state()).includes('はじめる')) break;
      await p.click('#helpNext'); await p.waitForTimeout(500);
    }
    await p.click('#helpNext'); await p.waitForTimeout(200);
    console.log(id, '初回に表示 →', shots.join(' | '), '→ 閉じた:', !(await open()));
    await p.goBack(); await p.waitForTimeout(200);
    await p.click(`[data-go=${id}]`); await p.waitForTimeout(300);
    assert(!(await open()), id + ': 2回目も出た'); 
    await p.click(`#${id} .help`); await p.waitForTimeout(300);
    assert(await open(), id + ': ？で出ない');
    // スワイプ（横スクロール）でもページが進むか
    await p.evaluate(() => { const e = document.querySelector('#helpPages'); e.scrollLeft = e.clientWidth; }); await p.waitForTimeout(300);
    console.log(id, '2回目は出ない・？で再表示・スワイプで2ページ目:', await state());
    await p.click('#helpPrev'); await p.waitForTimeout(400); await p.click('#helpPrev'); await p.waitForTimeout(200);
    assert(!(await open())); await p.goBack(); await p.waitForTimeout(200);
  }
  console.log('errors:', errs); assert.deepStrictEqual(errs, []);
  await b.close();
})();
