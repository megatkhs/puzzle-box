// ホーム画面のアイコンを作る：node icons.cjs
// 2つのゲームが箱に入っている絵：傾けた中のパイ（雀牌BANG）と、小さな盤面（ソーシャルディスタンス）。
// パイは盤面と同じ見た目（style.css の .tile と同じ重なり・影）。ステージング（public/pwa-dev）は右上に「開発」のリボンを付ける
const { chromium } = require('playwright');
const fs = require('fs');

const data = (f, type) => `data:${type};base64,` + fs.readFileSync(`${__dirname}/src/assets/${f}`).toString('base64');
const chun = data('tiles/Chun.svg', 'image/svg+xml'), smile = data('face-smile.png', 'image/png');
const html = dev => `<!doctype html><meta charset="utf-8"><style>
body { margin: 0; }
.icon { width: 512px; height: 512px; background: #f3ede2; position: relative; overflow: hidden; }
.tile { --tw: 236px; --th: 295px; position: absolute; left: 70px; top: 91px; rotate: -8deg; width: var(--tw); height: var(--th); border-radius: calc(var(--tw) * .12);
  background: url(${chun}) no-repeat center / auto 84%, linear-gradient(160deg, #fffdf6, #f1ead8); border: 3px solid #cbbf9f;
  box-shadow: inset 0 0 0 3px #fff8, calc(var(--tw) * .03) calc(var(--tw) * .04) 0 #e6dcc2, calc(var(--tw) * .06) calc(var(--tw) * .09) 0 #2e7a57,
    calc(var(--tw) * .1) calc(var(--tw) * .14) calc(var(--tw) * .14) #3b334630; }
.grid { position: absolute; left: 270px; top: 250px; rotate: 6deg; display: grid; gap: 8px; grid-template-columns: repeat(2, 86px); grid-auto-rows: 86px;
  padding: 10px; background: #fff; border-radius: 26px; box-shadow: 6px 10px 20px #3b334630; }
.grid i { border-radius: 22%; display: grid; place-items: center; }
.grid img { width: 80%; }
.ribbon { position: absolute; right: -98px; top: 78px; width: 420px; rotate: 45deg; padding: 10px 0; text-align: center;
  background: #2f62c4; color: #fff; font: 700 48px/1 "Hiragino Sans", sans-serif; letter-spacing: 8px; box-shadow: 0 6px 12px #3b334640; }
</style><div class="icon">
  <div class="tile"></div>
  <div class="grid"><i style="background:#f7a39a"><img src="${smile}"></i><i style="background:#8fbcf0"></i><i style="background:#9fd6a0"></i><i style="background:#f6d57a"><img src="${smile}"></i></div>
  ${dev ? '<div class="ribbon">開発</div>' : ''}
</div>`;

(async () => {
  const b = await chromium.launch({ channel: 'chrome' });
  for (const [dir, dev] of [['pwa', false], ['pwa-dev', true]]) {
    for (const n of [180, 192, 512]) {
      const p = await b.newPage({ viewport: { width: 512, height: 512 }, deviceScaleFactor: n / 512 });
      await p.setContent(html(dev)); await p.evaluate(() => document.fonts.ready);
      await p.screenshot({ path: `${__dirname}/public/${dir}/icon-${n}.png` });
      await p.close();
    }
  }
  await b.close();
})();
