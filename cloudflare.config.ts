import { defineConfig } from 'cf/config';

export default defineConfig({
  worker: {
    name: 'puzzle-box',
    compatibilityDate: '2026-12-01',
    workersDev: false,
    previewUrls: true, // ステージング：develop ブランチのプレビュー（develop-puzzle-box.….workers.dev）。Access でプレビューだけ自分に限定している
    domains: ['games.megatkhs.com'],
  },
});
