// ホーム画面のアイコンを作る：node icons.cjs
// 盤面のパイと同じ見た目（style.css の .tile と同じ重なり・影）で描き、PNG に書き出す。
// 本番（public/pwa）は中のパイ、ステージング（public/pwa-dev）は縦書きの「開発」
const { chromium } = require('playwright');
const fs = require('fs');

const chun = 'data:image/svg+xml;base64,' + fs.readFileSync(__dirname + '/src/assets/tiles/Chun.svg').toString('base64');
const html = face => `<!doctype html><meta charset="utf-8"><style>
body { margin: 0; }
.icon { width: 512px; height: 512px; background: #f3ede2; position: relative; }
.tile { --tw: 236px; --th: 295px; position: absolute; left: 128px; top: 91px; width: var(--tw); height: var(--th); border-radius: calc(var(--tw) * .12);
  background: var(--face, none) no-repeat center / auto 84%, linear-gradient(160deg, #fffdf6, #f1ead8); border: 3px solid #cbbf9f;
  box-shadow: inset 0 0 0 3px #fff8, calc(var(--tw) * .03) calc(var(--tw) * .04) 0 #e6dcc2, calc(var(--tw) * .06) calc(var(--tw) * .09) 0 #2e7a57,
    calc(var(--tw) * .1) calc(var(--tw) * .14) calc(var(--tw) * .14) #3b334630;
  display: grid; place-items: center; }
.tile b { writing-mode: vertical-rl; font: 600 100px/1 "Hiragino Mincho ProN", serif; color: #2f62c4; letter-spacing: 6px; }
</style><div class="icon">${face}</div>`;

(async () => {
  const b = await chromium.launch({ channel: 'chrome' });
  for (const [dir, face] of [['pwa', `<div class="tile" style="--face:url(${chun})"></div>`], ['pwa-dev', '<div class="tile"><b>開発</b></div>']]) {
    for (const n of [180, 192, 512]) {
      const p = await b.newPage({ viewport: { width: 512, height: 512 }, deviceScaleFactor: n / 512 });
      await p.setContent(html(face)); await p.evaluate(() => document.fonts.ready);
      await p.screenshot({ path: `${__dirname}/public/${dir}/icon-${n}.png` });
      await p.close();
    }
  }
  await b.close();
})();
