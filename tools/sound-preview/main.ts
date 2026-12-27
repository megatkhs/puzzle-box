import '@fontsource/m-plus-rounded-1c/400.css';
import '@fontsource/m-plus-rounded-1c/700.css';
import '@fontsource/m-plus-rounded-1c/800.css';
import './style.css';
import { WebHaptics } from 'web-haptics';
import {
  getAudioState,
  getSfxHaptic,
  getSoundPack,
  getSoundVolume,
  listSoundPacks,
  onAudioStateChange,
  playSfx,
  type SfxName,
  type SfxOptions,
  setSoundPack,
  setSoundVolume,
  stopAllSfx,
  unlockAudio,
} from '../../src/sound.ts';

const PACK_LIST = listSoundPacks();

const VOLUME_LIST: { val: number; label: string }[] = [
  { val: 0, label: 'オフ' },
  { val: 0.45, label: '小 (45%)' },
  { val: 0.75, label: '標準 (75%)' },
  { val: 1, label: '大 (100%)' },
];

const haptics = new WebHaptics();
let hapticsOn = true;

function buzzPreview(name: SfxName, opts?: SfxOptions): boolean {
  if (!hapticsOn) return false;
  void haptics.trigger(getSfxHaptic(name, opts), { intensity: 1 });
  return true;
}

interface SoundDef {
  name: SfxName;
  label: string;
  desc: string;
  opts?: SfxOptions;
}

interface DemoStep {
  wait: number;
  sfx: SfxName;
  opts?: SfxOptions;
  label?: string;
}

let demoRun = 0;
let activeDemoBtn: HTMLButtonElement | null = null;

function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls = '', text = ''): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  if (cls) node.className = cls;
  if (text) node.textContent = text;
  return node;
}

const root = document.getElementById('app');
if (!root) throw new Error('#app が見つかりません');

const wrap = el('div', 'sp-wrap');
const top = el('header', 'sp-top');
const head = el('div', 'sp-head');
head.append(el('h1', '', '効果音試聴ツール'), Object.assign(el('a', 'sp-back', '← ゲームへ'), { href: '/' }));

const controls = el('div', 'sp-controls');
const presetRow = el('div', 'sp-row');
presetRow.append(el('span', 'sp-label', '音色'));
const presetSeg = el('div', 'sp-seg');
presetSeg.setAttribute('role', 'group');
presetSeg.setAttribute('aria-label', 'テーマパック');
const presetBtns = new Map<string, HTMLButtonElement>();

const volRow = el('div', 'sp-row');
volRow.append(el('span', 'sp-label', '音量'));
const volSeg = el('div', 'sp-seg');
volSeg.setAttribute('role', 'group');
volSeg.setAttribute('aria-label', '音量');
const volBtns = new Map<number, HTMLButtonElement>();

const vibRow = el('div', 'sp-row');
vibRow.append(el('span', 'sp-label', '振動'));
const vibSeg = el('div', 'sp-seg');
vibSeg.setAttribute('role', 'group');
vibSeg.setAttribute('aria-label', '振動');
const vibBtns = new Map<boolean, HTMLButtonElement>();

const statusBar = el('div', 'sp-status');
const audioBadge = el('span', 'sp-badge');
const dot = el('span', 'sp-dot');
const stateText = el('span', '', 'Audio: suspended');
audioBadge.append(dot, stateText);
const stopBtn = el('button', 'sp-stop', '■ 停止');
stopBtn.type = 'button';
stopBtn.hidden = true;
stopBtn.onclick = () => {
  cancelDemo();
  updateAudioStatus('停止しました');
};
const lastText = el('span', 'sp-last', 'ボタンを押すと再生します');
statusBar.append(audioBadge, stopBtn, lastText);

controls.append(presetRow, volRow, vibRow);
top.append(head, controls, statusBar);

const note = el(
  'p',
  'sp-note',
  '開発用の効果音試聴ツールです（本番ビルドには含まれません）。登録済みサウンドパックの音色・音量・振動（ハプティクス）のオン／オフを切り替えて確認できます（iPhone ではサイレントスイッチがオンだと無音になり、連続デモの途中ステップでは振動が省略される場合があります）。',
);

wrap.append(top, note);
root.append(wrap);

function updateAudioStatus(playedLabel?: string) {
  const st = getAudioState();
  dot.classList.toggle('running', st.state === 'running');
  const session = st.audioSession ? ` · ${st.audioSession}` : '';
  stateText.textContent = `Audio: ${st.state}${session}`;
  if (playedLabel) lastText.textContent = `♪ ${playedLabel}`;
}

const flashTimers = new WeakMap<HTMLButtonElement, number>();

function cancelDemo() {
  demoRun++;
  stopAllSfx(0.02);
  haptics.cancel();
  if (activeDemoBtn) {
    activeDemoBtn.classList.remove('playing');
    activeDemoBtn = null;
  }
  stopBtn.hidden = true;
}

function flashBtn(btn: HTMLButtonElement) {
  const prevTimer = flashTimers.get(btn);
  if (prevTimer !== undefined) clearTimeout(prevTimer);
  btn.classList.remove('flash');
  void btn.offsetWidth;
  btn.classList.add('flash');
  const id = window.setTimeout(() => {
    btn.classList.remove('flash');
    flashTimers.delete(btn);
  }, 160);
  flashTimers.set(btn, id);
}

function tailMsOf(name: SfxName): number {
  if (name === 'clearBig') return 1400;
  if (name === 'clear' || name === 'prizeGold' || name === 'lose') return 1050;
  return 650;
}

function trigger(name: SfxName, opts?: SfxOptions, label?: string, btn?: HTMLButtonElement) {
  cancelDemo();
  // iOS Safari のユーザージェスチャー文脈を保ったまま、音と振動を同期で発火させる
  const vibOk = buzzPreview(name, opts);
  const ok = playSfx(name, opts);
  if (btn) flashBtn(btn);
  const tag = label ?? name;
  const suffix = ok ? (vibOk ? ' + 振動' : '') : vibOk ? '（振動のみ）' : '（オフ）';
  updateAudioStatus(`${tag}${suffix}`);
  void unlockAudio();
}

function runDemo(btn: HTMLButtonElement, title: string, steps: DemoStep[]) {
  cancelDemo();
  const my = demoRun;
  activeDemoBtn = btn;
  btn.classList.add('playing');
  stopBtn.hidden = false;
  updateAudioStatus(title);

  const fire = (s: DemoStep) => {
    const vibOk = buzzPreview(s.sfx, s.opts);
    const ok = playSfx(s.sfx, s.opts);
    const tag = s.label ?? `${title}: ${s.sfx}`;
    const suffix = ok ? (vibOk ? ' + 振動' : '') : vibOk ? '（振動のみ）' : '（オフ）';
    updateAudioStatus(`${tag}${suffix}`);
  };

  for (const s of steps) {
    if (s.wait <= 0) {
      // 先頭ステップはクリックハンドラ内で同期実行（iOS のハプティクス文脈を維持）
      fire(s);
    } else {
      setTimeout(() => {
        if (my !== demoRun) return;
        fire(s);
      }, s.wait);
    }
  }
  void unlockAudio();

  const endMs = steps.reduce((mx, s) => Math.max(mx, s.wait + tailMsOf(s.sfx)), 0);
  setTimeout(() => {
    if (my !== demoRun) return;
    btn.classList.remove('playing');
    if (activeDemoBtn === btn) activeDemoBtn = null;
    stopBtn.hidden = true;
  }, endMs);
}

function makeCard(title: string, sub: string) {
  const card = el('section', 'sp-card');
  card.append(el('h2', '', title), el('p', 'sp-sub', sub));
  wrap.append(card);
  return card;
}

function makeSoundBtn(def: SoundDef): HTMLButtonElement {
  const btn = el('button', 'sp-btn');
  btn.type = 'button';
  btn.append(el('strong', '', def.label), el('small', '', def.desc));
  btn.onclick = () => trigger(def.name, def.opts, def.label, btn);
  return btn;
}

function makeDemoBtn(label: string, desc: string, stepsFactory: () => DemoStep[]): HTMLButtonElement {
  const btn = el('button', 'sp-btn demo');
  btn.type = 'button';
  btn.append(el('strong', '', label), el('small', '', desc));
  btn.onclick = () => runDemo(btn, label, stepsFactory());
  return btn;
}

function syncPresetButtons() {
  const cur = getSoundPack().id;
  for (const [id, b] of presetBtns) {
    const on = id === cur;
    b.classList.toggle('on', on);
    b.setAttribute('aria-pressed', String(on));
  }
}

function syncVolButtons() {
  const cur = getSoundVolume();
  for (const [val, b] of volBtns) {
    const on = Math.abs(val - cur) < 0.01;
    b.classList.toggle('on', on);
    b.setAttribute('aria-pressed', String(on));
  }
}

for (const p of PACK_LIST) {
  const b = el('button', '', p.label);
  b.type = 'button';
  b.onclick = () => {
    setSoundPack(p.id);
    syncPresetButtons();
    trigger('match', { combo: 3 }, `パック: ${p.label}`, b);
  };
  presetBtns.set(p.id, b);
  presetSeg.append(b);
}
presetRow.append(presetSeg);
if (PACK_LIST.length <= 1) presetRow.hidden = true;
syncPresetButtons();

for (const v of VOLUME_LIST) {
  const b = el('button', '', v.label);
  b.type = 'button';
  b.onclick = () => {
    setSoundVolume(v.val);
    syncVolButtons();
    trigger('tap', undefined, `音量: ${v.label}`, b);
  };
  volBtns.set(v.val, b);
  volSeg.append(b);
}
volRow.append(volSeg);
syncVolButtons();

function syncVibButtons() {
  for (const [val, b] of vibBtns) {
    const on = val === hapticsOn;
    b.classList.toggle('on', on);
    b.setAttribute('aria-pressed', String(on));
  }
}

for (const [val, label] of [
  [true, 'オン'],
  [false, 'オフ'],
] as const) {
  const b = el('button', '', label);
  b.type = 'button';
  b.onclick = () => {
    hapticsOn = val;
    syncVibButtons();
    trigger('tap', undefined, `振動: ${label}`, b);
    if (!val) haptics.cancel();
  };
  vibBtns.set(val, b);
  vibSeg.append(b);
}
vibRow.append(vibSeg);
syncVibButtons();

// 1. 基本操作
{
  const card = makeCard('1. 基本操作', '軽快なおもちゃ風ベースで鳴らします');
  const grid = el('div', 'sp-grid');
  grid.append(
    makeSoundBtn({ name: 'tick', label: 'tick', desc: '軽いクリック（なぞり・旗・スナップ）' }),
    makeDemoBtn('tick ×8 連打デモ', 'なぞり塗りやルーレットの連続感', () =>
      Array.from({ length: 8 }, (_, i) => ({
        wait: i * 68,
        sfx: 'tick' as const,
        label: `tick (${i + 1}/8)`,
      })),
    ),
    makeSoundBtn({ name: 'tap', label: 'tap', desc: '丸いポコッ（選択・発射・ヒント）' }),
    makeSoundBtn({ name: 'place', label: 'place', desc: '少し重いトンッ（爆弾配置・衝突）' }),
  );
  card.append(grid);
}

// 2. 爽快・コンボ・爆破
{
  const card = makeCard('2. 爽快・コンボ・爆破', 'コンボ 1〜9 の音階上昇と、10+ の高速シャララーン無限上昇');
  const combos = el('div', 'sp-combos');
  for (const c of [1, 3, 5, 7, 9, 10, 12, 15, 20, 25]) {
    const btn = el('button', 'sp-btn compact');
    btn.type = 'button';
    btn.append(el('strong', '', `${c}`), el('small', '', 'combo'));
    btn.onclick = () => trigger('match', { combo: c }, `match (combo ${c})`, btn);
    combos.append(btn);
  }
  const grid = el('div', 'sp-grid');
  grid.append(
    makeDemoBtn('1→10 連続コンボ', '音階が上がっていく気持ちよさ', () =>
      Array.from({ length: 10 }, (_, i) => ({
        wait: i * 260,
        sfx: 'match' as const,
        opts: { combo: i + 1 },
        label: `match (combo ${i + 1})`,
      })),
    ),
    makeDemoBtn('1→25 連続コンボ', '10から高速シャララーンが半音ずつ無限上昇', () =>
      Array.from({ length: 25 }, (_, i) => ({
        wait: i * 280,
        sfx: 'match' as const,
        opts: { combo: i + 1 },
        label: `match (combo ${i + 1})`,
      })),
    ),
    makeSoundBtn({ name: 'boom', label: 'boom (小)', desc: 'フラスコ爆発・通常ダイナマイト', opts: { scale: 1 } }),
    makeSoundBtn({ name: 'boom', label: 'boom (大)', desc: '太いダイナマイトの大爆破', opts: { scale: 2 } }),
    makeSoundBtn({ name: 'pop', label: 'pop', desc: 'シュポンッ（色を消す）' }),
    makeSoundBtn({ name: 'sweep', label: 'sweep', desc: 'おそうじホウキ' }),
    makeSoundBtn({ name: 'shuffle', label: 'shuffle', desc: 'カラカラと混ざる（シャッフル）' }),
  );
  card.append(combos, grid);
}

// 3. ごほうび・演出・クリア
function rouletteSteps(winSfx: 'prize' | 'prizeGold', winLabel: string): DemoStep[] {
  const steps: DemoStep[] = [];
  let t = 0;
  let gap = 58;
  for (let i = 0; i < 16; i++) {
    steps.push({ wait: Math.round(t), sfx: 'tick', label: `ルーレットピン (${i + 1})` });
    t += gap;
    gap *= 1.11;
  }
  steps.push({ wait: Math.round(t + 160), sfx: winSfx, label: winLabel });
  return steps;
}

{
  const card = makeCard('3. ごほうび・演出・クリア', 'ルーレットの減速ピン、宝箱、クリアジングル');
  const grid = el('div', 'sp-grid');
  grid.append(
    makeSoundBtn({ name: 'guard', label: 'guard', desc: 'コンボガード発動' }),
    makeSoundBtn({ name: 'gaugeFull', label: 'gaugeFull', desc: 'ルーレットゲージ満タン' }),
    makeDemoBtn('ルーレット → 通常賞', 'ピン減速から通常賞当選まで', () => rouletteSteps('prize', 'prize（通常賞）')),
    makeDemoBtn('ルーレット → 金賞', 'ピン減速から金賞当選まで', () => rouletteSteps('prizeGold', 'prizeGold（金賞）')),
    makeSoundBtn({ name: 'prize', label: 'prize', desc: '通常賞ファンファーレ' }),
    makeSoundBtn({ name: 'prizeGold', label: 'prizeGold', desc: '金賞・宝箱開封' }),
    makeSoundBtn({ name: 'tense', label: 'tense', desc: '一掃チャンス判定待ち' }),
    makeSoundBtn({ name: 'clear', label: 'clear', desc: '全ゲーム共通クリアジングル' }),
    makeSoundBtn({ name: 'clearBig', label: 'clearBig', desc: 'ブロックバスター全消し大成功' }),
  );
  card.append(grid);
}

// 4. ミス・失敗
{
  const card = makeCard('4. ミス・失敗', '耳障りにしすぎず、すぐ状況が伝わる低いトーン');
  const grid = el('div', 'sp-grid');
  grid.append(
    makeSoundBtn({ name: 'error', label: 'error', desc: '不可・満杯・爆弾ミス・衝突' }),
    makeSoundBtn({ name: 'lose', label: 'lose', desc: 'ゲームオーバー・敗北確定' }),
  );
  card.append(grid);
}

// 5. ゲーム別シチュエーション連続デモ
{
  const card = makeCard('5. ゲーム別シチュエーション連続デモ', '実際のプレイの流れで音のバランスを確認できます');
  const list = el('div', 'sp-list');
  list.append(
    makeDemoBtn('雀牌BANG', '牌タップ → 1〜5コンボ → 宝箱 → クリア', () => [
      { wait: 0, sfx: 'tap', label: '牌タップ' },
      { wait: 220, sfx: 'tap', label: '牌タップ' },
      { wait: 420, sfx: 'match', opts: { combo: 1 }, label: '1コンボ' },
      { wait: 740, sfx: 'match', opts: { combo: 2 }, label: '2コンボ' },
      { wait: 1060, sfx: 'match', opts: { combo: 3 }, label: '3コンボ' },
      { wait: 1380, sfx: 'match', opts: { combo: 4 }, label: '4コンボ' },
      { wait: 1700, sfx: 'match', opts: { combo: 5 }, label: '5コンボ' },
      { wait: 2150, sfx: 'prizeGold', label: '宝箱開封！' },
      { wait: 3000, sfx: 'clear', label: 'クリア！' },
    ]),
    makeDemoBtn('ブロックバスター', '持ち上げ → スナップ → 列消し → ルーレット → 金賞', () => [
      { wait: 0, sfx: 'tick', label: '持ち上げ' },
      { wait: 190, sfx: 'tick', label: 'スナップ' },
      { wait: 360, sfx: 'tick', label: 'スナップ' },
      { wait: 540, sfx: 'place', label: '配置' },
      { wait: 720, sfx: 'match', opts: { combo: 3 }, label: '列消し (3コンボ)' },
      { wait: 1080, sfx: 'gaugeFull', label: 'ゲージ満タン！' },
      ...rouletteSteps('prizeGold', '金賞！一掃チャンス').map((s) => ({ ...s, wait: s.wait + 1550 })),
    ]),
    makeDemoBtn('ボムスコ', '選択 → 移動 → 爆発 → クリア', () => [
      { wait: 0, sfx: 'tap', label: 'フラスコ選択' },
      { wait: 260, sfx: 'tap', label: 'ボール移動' },
      { wait: 520, sfx: 'boom', opts: { scale: 1 }, label: '4つ揃って爆発！' },
      { wait: 1020, sfx: 'pop', label: '色を消す（アイテム）' },
      { wait: 1420, sfx: 'clear', label: 'クリア！' },
    ]),
    makeDemoBtn('BOMB BOOM BANG / マイン', 'なぞり → 配置 → ミス → ヒント → クリア', () => [
      { wait: 0, sfx: 'tick', label: 'なぞり 1' },
      { wait: 90, sfx: 'tick', label: 'なぞり 2' },
      { wait: 180, sfx: 'tick', label: 'なぞり 3' },
      { wait: 360, sfx: 'place', label: '爆弾を置く' },
      { wait: 720, sfx: 'error', label: 'ミス！' },
      { wait: 1200, sfx: 'tap', label: 'ヒント' },
      { wait: 1550, sfx: 'place', label: '爆弾を置く' },
      { wait: 1920, sfx: 'clear', label: 'クリア！' },
    ]),
    makeDemoBtn('ダイナマイト駐車場', '発射 → 衝突ミス → 発射 → 大爆破 → クリア', () => [
      { wait: 0, sfx: 'tap', label: '発射！' },
      { wait: 240, sfx: 'error', label: '衝突ミス！' },
      { wait: 660, sfx: 'tap', label: '発射！' },
      { wait: 940, sfx: 'boom', opts: { scale: 2 }, label: '画面端で大爆破！' },
      { wait: 1560, sfx: 'clear', label: 'クリア！' },
    ]),
  );
  card.append(list);
}

onAudioStateChange(() => updateAudioStatus());
document.addEventListener('visibilitychange', () => {
  if (document.hidden) cancelDemo();
  updateAudioStatus();
});
updateAudioStatus();
