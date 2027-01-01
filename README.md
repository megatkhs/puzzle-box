# ばくだんばこ（puzzle-box）

7つのパズルゲームをまとめた、モバイル向けの PWA ゲームコレクションです。

- **プレイ URL**: https://games.megatkhs.com

## 収録ゲーム

| ゲーム | 内容 |
|---|---|
| **BOMB BOOM BANG** | 各行・列・色に爆弾を1つずつ置くパズル。縦横は爆風、斜めを含む隣は誘爆するため置けません。Lv.1〜20（レベルに応じて 5×5〜10×10、難易度は かんたん／ふつう／むずかしい／じっくり の4段階）。 |
| **雀牌BANG** | 取れるパイをタップしてトレイに入れ、同じパイを2枚そろえて消すパズル。Lv.1〜20。 |
| **ボムスコ** | フラスコ内のボールを同じ色で4つそろえて爆発させる仕分けパズル。Lv.1〜20。マップでレベルと難易度（空のフラスコの本数で変化）を選びます。 |
| **ダイナマイト駐車場** | 矢印の向きにダイナマイトを走らせて、ぜんぶ外で爆破するパズル。Lv.1〜30。 |
| **マインスイーパー** | 数字をたよりに爆弾を避けてすべて開ける論理パズル（推測不要）。Lv.1〜20。 |
| **マインクロス** | 周囲8マスの数字と各行・各列の爆弾数で解く論理パズル（推測不要）。色領域・隣り合わせ禁止つき。Lv.1〜20＋フリープレイ。 |
| **ブロックバスター** | 8×8 にブロックを置いて列を消し、最高点をねらうゲーム。12列消すごとにルーレットが回り、金賞が当たると盤面をまるごと空にできる「一掃チャンス」に挑戦できます。コンボを1回守る「コンボガード」など、ハズレなしの5賞を収録。 |

## 主な特徴

- 初回プレイ時は各ゲームの **Lv.1 が練習盤面** になり、吹き出しの案内に沿って操作できます。
- 起動時は最後に遊んだゲームのタイトル画面が開き、左上の「ほかのゲーム」シートから切り替えられます。
- プレイデータ（進行・連勝・アイテム・統計・設定）は端末の `localStorage` に保存されます。
- PWA 対応（オフラインキャッシュ・更新通知あり）。

## 技術スタック

- **フロントエンド**: TypeScript / Vite（`vite-plugin-pwa`）
- **ホスティング**: Cloudflare Workers（`cf`）
- **静的解析・整形**: TypeScript（`tsc`） / Biome
- **テスト**: 盤面生成チェック（`check.ts`） / E2E（Playwright）

## 開発

Node.js / pnpm のバージョンは [mise.toml](./mise.toml) および [package.json](./package.json) を参照してください。

```bash
# 依存関係のインストール
pnpm install

# 開発サーバーの起動（http://localhost:5173/）
pnpm dev

# 型チェック・Biome CI・盤面生成の自己チェック
pnpm check

# Lint / フォーマット
pnpm lint
pnpm format:check
pnpm format

# E2E テスト（事前に pnpm dev を起動しておくこと）
pnpm e2e
```

開発サーバー起動中は、`http://localhost:5173/tools/sound-preview/` で開発用の効果音試聴ツール、`http://localhost:5173/tools/stage-select-proto/` でステージセレクトの 2D / 3D 比較試作を開けます（どちらも本番ビルドには含まれません）。

> `e2e/lib/nav.cjs` の `launch()` は Linux の既定パスにある Chrome / Chromium を優先的に探し、見つからない環境では Playwright 同梱版 Chromium にフォールバックします。同梱版を使う場合は、初回に `pnpm exec playwright install chromium` を実行してください。

## ディレクトリ構成

```text
.
├── check.ts              # 全ゲームの盤面生成・ソルバー自己チェック
├── cloudflare.config.ts  # Cloudflare Workers 設定
├── e2e/                  # Playwright E2E テスト（共通ヘルパー: e2e/lib/nav.cjs）
├── icons.cjs             # PWA アイコン生成スクリプト
├── index.html            # 画面マークアップ
├── public/               # PWA マニフェスト・ライセンス表記
├── tools/                # 開発用ツール（本番ビルドには含まれない）
│   ├── sound-preview/    # 効果音・ハプティクス試聴ツール
│   └── stage-select-proto/ # ステージセレクトの 2D vs 3D 比較試作
├── vite.config.ts        # Vite・PWA・ステージング切り替え設定
└── src/
    ├── assets/           # 画像・アイコン・牌 SVG
    ├── games/            # 各ゲームの UI・進行制御（dist / bang / ball / park / mine / cross / block）
    ├── gen/              # 各ゲームの盤面生成・ソルバー（DOM なし。src/gen.ts から re-export）
    ├── help/             # 各ゲームの遊び方・Tips・デモ（src/help.ts から制御）
    ├── items.ts          # お助けアイテム管理
    ├── main.ts           # 画面遷移・ポーズシート・Service Worker 更新確認
    ├── records.ts        # 「きろく」画面・実績スタンプ導出
    ├── settings.ts       # 設定シート
    ├── sound.ts          # 効果音エンジン・サウンドパック定義
    ├── stats.ts          # プレイ統計の保存・読み込み
    ├── style.css         # スタイル
    ├── styles/           # 画面別の分割スタイル（records.css など）
    ├── title.ts          # タイトル画面・ゲーム切り替えシート
    ├── tutor.ts          # 練習盤面の案内・進捗管理
    └── ui.ts             # 共通 UI ヘルパー・保存・連勝・レベル・ハート描画
```

## ブランチ運用とデプロイ

- **`develop`**: ステージング環境（Workers Builds のプレビュー URL）
- **`main`**: 本番環境（`https://games.megatkhs.com`）

手動で本番へデプロイする場合は以下を実行します。手元の作業ツリーの内容が、ブランチに関係なく本番へデプロイされるため、必ず `main` の最新を取得した状態で行ってください。

```bash
pnpm deploy
```

## クレジット・ライセンス

このリポジトリのコードは [MIT License](./LICENSE) のもとで公開しています。同梱している第三者のフォント・アイコン・牌の絵柄は、それぞれのライセンスに従います。

各サードパーティ素材のライセンス文は [`public/licenses/`](./public/licenses/) および [`src/assets/tiles/LICENSE.md`](./src/assets/tiles/LICENSE.md) に収録しています。

- [M PLUS Rounded 1c](https://fonts.google.com/specimen/M+PLUS+Rounded+1c)（SIL Open Font License 1.1）
- [Baloo 2](https://fonts.google.com/specimen/Baloo+2)（SIL Open Font License 1.1）
- [Mochiy Pop One](https://fonts.google.com/specimen/Mochiy+Pop+One)（SIL Open Font License 1.1）
- [Fluent UI Emoji](https://github.com/microsoft/fluentui-emoji)（MIT License）
- [riichi-mahjong-tiles](https://github.com/FluffyStuff/riichi-mahjong-tiles)（牌の絵柄、CC0 1.0）
