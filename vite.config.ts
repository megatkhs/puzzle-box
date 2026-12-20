import { execSync } from 'node:child_process';
import { cloudflare } from '@cloudflare/vite-plugin';
import { defineConfig } from 'vite';
import { VitePWA } from 'vite-plugin-pwa';

// develop ブランチ（ステージング）のビルドか。Workers Builds がブランチ名を入れてくれる
const staging = process.env.WORKERS_CI_BRANCH === 'develop';

// 設定シートに出すバージョン（コミット・ビルド日時）。index.html の %VITE_VERSION% に入る
function version(dev: boolean) {
  if (dev) return 'dev';
  const sha = execSync('git rev-parse --short HEAD').toString().trim();
  const at = new Date().toLocaleString('ja-JP', { timeZone: 'Asia/Tokyo', dateStyle: 'short', timeStyle: 'short' });
  return `${staging ? 'dev · ' : ''}${sha} · ${at}`;
}

export default defineConfig(({ command }) => {
  process.env.VITE_VERSION = version(command === 'serve');
  return {
    plugins: [
      cloudflare(),
      // ステージングは名前とアイコンを dev 用（public/pwa-dev）にして、ホーム画面で本番と見分けられるようにする
      staging && {
        name: 'staging-pwa',
        transformIndexHtml: (html: string) =>
          html
            .replaceAll('/pwa/', '/pwa-dev/')
            .replace('<title>ばくだんばこ</title>', '<title>ばくだんばこ dev</title>'),
      },
      VitePWA({
        injectRegister: false, // src/main.js で登録する
        manifest: false, // public/pwa/manifest.json を使う（Access の bypass 対象）
        workbox: {
          globPatterns: ['**/*.{html,js,css,png,svg,json}'],
          // フォントは文字の範囲ごとに数百ファイルあるので先には全部取らず、使った分をその都度ためておく（次からはオフラインでも出る）
          runtimeCaching: [
            {
              urlPattern: ({ request }) => request.destination === 'font',
              handler: 'CacheFirst',
              options: { cacheName: 'fonts', expiration: { maxEntries: 600 } },
            },
          ],
        },
      }),
    ],
  };
});
