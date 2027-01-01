import '@fontsource/m-plus-rounded-1c/400.css';
import '@fontsource/m-plus-rounded-1c/700.css';
import '@fontsource/m-plus-rounded-1c/800.css';
import './style.css';
import { CURVE_VALUES, type CurvePreset, DEFAULT_REACHED, type ProtoState, STAGE_COUNT, STAGES } from './data.ts';
import { createView2D } from './view2d.ts';
import { createView3D } from './view3d.ts';

function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls = '', text = ''): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  if (cls) node.className = cls;
  if (text) node.textContent = text;
  return node;
}

const root = document.getElementById('app');
if (!root) throw new Error('#app が見つかりません');

const state: ProtoState = {
  progress: 0.08,
  reached: DEFAULT_REACHED,
  blurEnabled: true,
  reducedMotion: matchMedia('(prefers-reduced-motion: reduce)').matches,
  showHitboxes: false,
  curve: 'gentle',
  selectedStage: null,
};

let syncScroll = true;
let progress2d = state.progress;
let progress3d = state.progress;
let lastScrolled: '2d' | '3d' = '3d';
let layout: 'split' | '2d' | '3d' = 'split';

const wrap = el('div', 'ss-wrap');
const top = el('header', 'ss-top');
const head = el('div', 'ss-head');
head.append(
  el('h1', '', 'ステージセレクト試作比較（2D vs 3D）'),
  Object.assign(el('a', 'ss-back', '← ゲームへ'), { href: '/' }),
);

const controls = el('div', 'ss-controls');

// 表示切替
const layoutSeg = el('div', 'ss-seg');
layoutSeg.setAttribute('role', 'group');
layoutSeg.setAttribute('aria-label', '表示モード');
const layoutBtns = new Map<'split' | '2d' | '3d', HTMLButtonElement>();
for (const item of [
  { id: 'split' as const, label: '並べて' },
  { id: '2d' as const, label: 'A案 2D' },
  { id: '3d' as const, label: 'B案 3D' },
]) {
  const b = el('button', '', item.label);
  b.type = 'button';
  b.onclick = () => {
    layout = item.id;
    syncUi();
  };
  layoutBtns.set(item.id, b);
  layoutSeg.append(b);
}

// スライダ
const sliderWrap = el('label', 'ss-ctrl ss-ctrl-slider');
sliderWrap.append(el('span', '', '進み'));
const slider = el('input');
slider.type = 'range';
slider.min = '0';
slider.max = '100';
slider.value = String(Math.round(state.progress * 100));
const pct = el('span', 'ss-pct', `${slider.value}%`);
slider.oninput = () => {
  const next = Number(slider.value) / 100;
  state.progress = next;
  progress2d = next;
  progress3d = next;
  syncUi();
};
sliderWrap.append(slider, pct);

// 地面R切替（B案）
const curveSeg = el('div', 'ss-seg');
curveSeg.setAttribute('role', 'group');
curveSeg.setAttribute('aria-label', '地面の丸み');
const curveBtns = new Map<CurvePreset, HTMLButtonElement>();
for (const key of ['flat', 'gentle', 'strong'] as CurvePreset[]) {
  const b = el('button', '', CURVE_VALUES[key].label);
  b.type = 'button';
  b.onclick = () => {
    state.curve = key;
    syncUi();
  };
  curveBtns.set(key, b);
  curveSeg.append(b);
}

const syncBtn = el('button', 'ss-toggle', 'スクロール同期');
syncBtn.type = 'button';
syncBtn.onclick = () => {
  syncScroll = !syncScroll;
  if (syncScroll) {
    // 同期をオンに戻したときは直近に動かした側の位置へ揃える
    const target = lastScrolled === '2d' ? progress2d : progress3d;
    state.progress = target;
    progress2d = target;
    progress3d = target;
  }
  syncUi();
};

const blurBtn = el('button', 'ss-toggle', '手前ボカシ');
blurBtn.type = 'button';
blurBtn.onclick = () => {
  state.blurEnabled = !state.blurEnabled;
  syncUi();
};

const motionBtn = el('button', 'ss-toggle', '視差効果を減らす');
motionBtn.type = 'button';
motionBtn.onclick = () => {
  state.reducedMotion = !state.reducedMotion;
  syncUi();
};

const hitBtn = el('button', 'ss-toggle', 'タップ枠表示');
hitBtn.type = 'button';
hitBtn.onclick = () => {
  state.showHitboxes = !state.showHitboxes;
  syncUi();
};

const advanceBtn = el('button', 'ss-action', '到達 +1');
advanceBtn.type = 'button';
advanceBtn.onclick = () => {
  state.reached = state.reached >= STAGE_COUNT ? 1 : state.reached + 1;
  syncUi();
};

controls.append(layoutSeg, sliderWrap, curveSeg, syncBtn, blurBtn, motionBtn, hitBtn, advanceBtn);
top.append(head, controls);

const note = el('div', 'ss-note');
const noteText = el(
  'span',
  '',
  'ドラッグ／ホイール／「進み」スライダーで比較できます。FPS は「A案 2D」「B案 3D」単独表示で比べると各案の負荷差が見やすくなります（本番ビルド対象外）。',
);
const toast = el('span', 'ss-toast');
toast.hidden = true;
note.append(noteText, toast);

const grid = el('div', 'ss-grid');

function buildPanel(kind: '2d' | '3d', title: string, badge: string, depNote: string, desc: string) {
  const panel = el('section', 'ss-panel');
  panel.dataset.kind = kind;
  const pHead = el('div', 'ss-panel-head');
  pHead.append(el('h2', '', title), el('span', 'ss-badge', badge));

  const phone = el('div', 'ss-phone');
  const hud = el('div', 'ss-hud');
  const stagePill = el('span', 'ss-hud-pill', `到達 ${state.reached}/${STAGE_COUNT}`);
  hud.append(el('span', 'ss-hud-pill', 'おもちゃ箱マップ'), stagePill);
  const hint = el('span', 'ss-hud-hint', '↕ ドラッグでスクロール');
  phone.append(hud, hint);

  const metrics = el('div', 'ss-metrics');
  const mFps = el('div', 'ss-metric');
  mFps.append(el('small', '', 'FPS'), el('strong', '', '--'));
  const mDep = el('div', 'ss-metric');
  mDep.append(el('small', '', '追加ライブラリ'), el('strong', '', depNote));
  const mTap = el('div', 'ss-metric');
  mTap.append(el('small', '', 'タップ判定'), el('strong', '', 'DOMボタン'));
  metrics.append(mFps, mDep, mTap);

  const pDesc = el('p', 'ss-desc', desc);
  panel.append(pHead, phone, metrics, pDesc);
  return { panel, phone, stagePill, fpsVal: mFps.querySelector('strong')! };
}

const p2d = buildPanel(
  '2d',
  'A案：2D 平面',
  'CSS + SVG パララックス',
  '0 KB',
  'SVG のうねうね道＋多層パララックス＋手前ボカシ。軽く作りやすいが、地面の丸みは出せず奥行きは平面寄り。',
);
const p3d = buildPanel(
  '3d',
  'B案：軽量 3D',
  'WebGL 素実装 + 緩いR',
  '0 KB*',
  '依存ゼロの超軽量 WebGL ローポリ。緩いRの地面に道・家・ひよこ・輪投げ・影が密着し、DOM オーバーレイで番号がくっきり。',
);

grid.append(p2d.panel, p3d.panel);

const compare = el('section', 'ss-compare');
compare.append(el('h3', '', '確認・判断ポイント（Issue #89）'));
const tableWrap = el('div', 'ss-table-wrap');
tableWrap.innerHTML = `<table>
  <thead>
    <tr><th>観点</th><th>A案（2D パララックス）</th><th>B案（軽量 3D＋緩いR）</th></tr>
  </thead>
  <tbody>
    <tr><td>ミニチュア感・かわいさ</td><td>絵本・フラットイラスト寄り。奥行きは層のズレと縮小のみ。</td><td>緩いRの地平線へ曲がる道と立体影で「おもちゃ箱をのぞく」感が強い。</td></tr>
    <tr><td>初回ロードサイズ</td><td>追加依存 0 KB（DOM+SVG のみ）。</td><td>素の WebGL なら追加依存 0 KB（*Three.js 採用時は gzip 約150KB〜）。</td></tr>
    <tr><td>スマホ描画・発熱</td><td>非常に軽い。ただし blur フィルタ面積が大きいと多少注意。</td><td>ローポリ数千頂点以内なら軽快。視差軽減時は静止フレーム描画で省電力。</td></tr>
    <tr><td>番号の読みやすさ・タップ判定</td><td>DOM ボタン直配置でくっきり・全幅で 44px 以上のタップ枠を維持（内側円盤のみ縮小）。</td><td>投影 DOM オーバーレイで鮮明さと 44px 以上のタップ枠を両立（奥すぎるノードは誤タップ防止で無効化）。</td></tr>
    <tr><td>視差効果を減らす対応</td><td>雲ドリフト・ひよこ揺れ・ノード弾み・視差ズレを停止。</td><td>ひよこ跳ね・ノード弾みを停止し、rAF ループも止めて省電力。</td></tr>
    <tr><td>アセット制作コスト</td><td>SVG/イラスト制作が直感的。20ステージ背景の差し替えも容易。</td><td>ローポリ図形はプログラム生成でかわいい。複雑なおもちゃを増やす場合は要設計。</td></tr>
  </tbody>
</table>`;
compare.append(tableWrap);

wrap.append(top, note, grid, compare);
root.append(wrap);

function handleSelect(stageId: number, from: '2D' | '3D'): void {
  state.selectedStage = stageId;
  const st = STAGES.find((s) => s.id === stageId);
  const gameName = st?.game === 'ball' ? 'ボムスコ' : 'BOMB BOOM BANG';
  const status = stageId < state.reached ? 'クリア済' : stageId === state.reached ? '現在地' : '未到達';
  toast.textContent = `${from}案: ステージ ${stageId}（${gameName} / ${status}）をタップ`;
  toast.hidden = false;
  syncUi();
}

const view2d = createView2D(
  p2d.phone,
  (id) => handleSelect(id, '2D'),
  (p) => {
    lastScrolled = '2d';
    progress2d = p;
    if (syncScroll) {
      progress3d = p;
      state.progress = p;
    }
    syncUi();
  },
);

const view3d = createView3D(
  p3d.phone,
  (id) => handleSelect(id, '3D'),
  (p) => {
    lastScrolled = '3d';
    progress3d = p;
    if (syncScroll) {
      progress2d = p;
      state.progress = p;
    }
    syncUi();
  },
);

function syncUi(): void {
  grid.dataset.layout = layout;
  for (const [k, b] of layoutBtns) b.classList.toggle('on', k === layout);
  for (const [k, b] of curveBtns) b.classList.toggle('on', k === state.curve);
  syncBtn.classList.toggle('on', syncScroll);
  blurBtn.classList.toggle('on', state.blurEnabled);
  motionBtn.classList.toggle('on', state.reducedMotion);
  hitBtn.classList.toggle('on', state.showHitboxes);

  const sliderVal = syncScroll ? state.progress : lastScrolled === '2d' ? progress2d : progress3d;
  const sliderPct = Math.round(sliderVal * 100);
  slider.value = String(sliderPct);
  pct.textContent = `${sliderPct}%`;

  root!.classList.toggle('blur-on', state.blurEnabled);
  root!.classList.toggle('blur-off', !state.blurEnabled);
  root!.classList.toggle('reduced-motion', state.reducedMotion);
  root!.classList.toggle('show-hitboxes', state.showHitboxes);

  p2d.stagePill.textContent = `到達 ${state.reached}/${STAGE_COUNT}`;
  p3d.stagePill.textContent = `到達 ${state.reached}/${STAGE_COUNT}`;
  advanceBtn.textContent = `到達 ${state.reached} → +1`;

  // 非表示側の描画・rAF を止めて、単独表示時の FPS 計測に他方の負荷を混ぜない
  view2d.update({ ...state, progress: progress2d }, layout !== '3d');
  view3d.update({ ...state, progress: progress3d }, layout !== '2d');
}

setInterval(() => {
  p2d.fpsVal.textContent = layout === '3d' ? '非表示' : state.reducedMotion ? '静止' : `${view2d.getFps()}`;
  p3d.fpsVal.textContent = layout === '2d' ? '非表示' : state.reducedMotion ? '静止' : `${view3d.getFps()}`;
}, 600);

syncUi();
