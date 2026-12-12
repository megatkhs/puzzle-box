import { defineConfig } from 'vite';
import { cloudflare } from '@cloudflare/vite-plugin';
import { VitePWA } from 'vite-plugin-pwa';

export default defineConfig({
  plugins: [
    cloudflare(),
    VitePWA({
      registerType: 'autoUpdate',
      injectRegister: false, // src/main.js で登録する
      manifest: false, // public/pwa/manifest.json を使う（Access の bypass 対象）
      workbox: { globPatterns: ['**/*.{html,js,css,png,json}'] },
    }),
  ],
});
