import { defineConfig } from 'vite';
import { cloudflare } from '@cloudflare/vite-plugin';
import { VitePWA } from 'vite-plugin-pwa';
import { execSync } from 'node:child_process';

// メニューに出すバージョン（コミット・ビルド日時）。index.html の %VITE_VERSION% に入る
function version(dev: boolean) {
  if (dev) return 'dev';
  const sha = execSync('git rev-parse --short HEAD').toString().trim();
  const at = new Date().toLocaleString('ja-JP', { timeZone: 'Asia/Tokyo', dateStyle: 'short', timeStyle: 'short' });
  return `${sha} · ${at}`;
}

export default defineConfig(({ command }) => {
  process.env.VITE_VERSION = version(command === 'serve');
  return {
    plugins: [
      cloudflare(),
      VitePWA({
        registerType: 'autoUpdate',
        injectRegister: false, // src/main.js で登録する
        manifest: false, // public/pwa/manifest.json を使う（Access の bypass 対象）
        workbox: {
        globPatterns: ['**/*.{html,js,css,png,json}'],
        // 新しい版を待機させずにすぐ有効にする（autoUpdate でも既定では待機したままになる）
        skipWaiting: true,
        clientsClaim: true,
      },
      }),
    ],
  };
});
