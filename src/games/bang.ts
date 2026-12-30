import {
  animate,
  cleanInlineStyles,
  cubicBezier,
  type JSAnimation,
  remove,
  stagger,
  type WAAPIAnimation,
  waapi,
} from 'animejs';
import CHEST_SVG from '../assets/tiles/Chest.svg?raw';
import { BANG_MAX_LV, bangFree, bangGenerate, CHEST, KEY, MATCH, range, shuffle, type Tile } from '../gen.ts';
import { makeItems } from '../items.ts';
import { recordClear, recordLevel } from '../stats.ts';
import { makeTutor } from '../tutor.ts';
import {
  $,
  buzz,
  CLEAR,
  confirmNew,
  div,
  faceUrl,
  flash,
  type Game,
  giftEl,
  goHome,
  ITEM_ICON,
  indexes,
  innerSize,
  kv,
  makeLevel,
  packTiles,
  pick,
  praise,
  preloadFaces,
  result,
  setFace,
  sfx,
  sfxAfterResult,
  showStreaks,
  store,
  streak,
  TAP,
  THUD,
  type TileRow,
  tileEl,
  tryResume,
  unpackTiles,
} from '../ui.ts';

// 宝箱の絵（開封の演出では、ふた（.lid）だけを動かす）
const CHEST_BIG = CHEST_SVG.replace('<svg ', '<svg class="chest-big" aria-hidden="true" ');

// よく使うイージング（弾む動き）。waapi.animate では CSS 文字列を渡して linear(101点) への変換を避ける
const POP_EASE = cubicBezier(0.3, 1.6, 0.5, 1);
const POP_CSS = 'cubic-bezier(0.3, 1.6, 0.5, 1)';

// ── 雀牌BANG（トレイに同じパイが MATCH 枚そろうと消える） ──
type BangTile = Tile & { el: HTMLDivElement; alive: boolean };
// コンボが増えたときの「COMBO」の文字：左から1文字ずつ跳ねる波と、真ん中から沈み込んで跳ね返るのを交互に（遊び方の図でも使う）
export function comboWord(small: Element, n: number) {
  const ls = [...small.children];
  remove(ls);
  if (n % 2)
    animate(ls, {
      keyframes: {
        '0%': { y: 0, rotate: 0 },
        '40%': { y: -5, rotate: -6 },
        '75%': { y: 1, rotate: 2 },
        '100%': { y: 0, rotate: 0 },
      },
      duration: 420,
      delay: stagger(45),
      ease: 'outQuad',
      onComplete: cleanInlineStyles,
    });
  else
    animate(ls, {
      keyframes: {
        '0%': { y: 0, scaleX: 1, scaleY: 1 },
        '35%': { y: 3, scaleX: 1.15, scaleY: 0.65 },
        '70%': { y: -3, scaleX: 0.9, scaleY: 1.15 },
        '100%': { y: 0, scaleX: 1, scaleY: 1 },
      },
      duration: 460,
      delay: stagger(60, { from: 'center' }),
      ease: 'outQuad',
      onComplete: cleanInlineStyles,
    });
}

export const Bang: Game = (() => {
  const el = $('#bangBoard'),
    trayEl = $('#tray');
  const TRAY = 4;
  const HINT_UNTIL = 6; // このレベルまでは、取れない牌を暗くして教える
  let tiles: BangTile[] = [],
    tray: BangTile[] = [],
    stack: BangTile[] = [];
  let C = 0,
    R = 0,
    maxZ = 0,
    busy = false;
  const screen = $('#bang');
  const aliveTiles = () => tiles.filter((t) => t.alive);
  const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
  // 演出の長さ（ms）。牌がトレイへ飛ぶ・そろった2枚がぶつかる・はじける
  const FLY = 230,
    CRASH = 160,
    HIT = 300;
  const BADGE_W = 72; // トレイの右横の得点・コンボ欄の幅（style.css と合わせる）
  let trayEls = new Map<BangTile, HTMLElement>(); // トレイに今描いている牌の要素
  // コンボ：そろえるたびに +1、取れない牌をタップしたら 0。盤面ごとに 0 から
  let combo = 0;
  // 得点：そろえるたびに 100 × その時のコンボ数。つなぐほど伸びる。盤面ごとに 0 から
  // ボーナス（その BANG の点に倍率）：窮地（2手以内にそろえる手がない）に一度でもなってから BANG したら「ピンチを回避！」×2、
  // そうでなくトレイが空になったら ×1.5。窮地はトレイの枚数ではなく盤面で決めるので、わざとためても稼げない
  // 記録はクリアしたときだけ。全体の最高と、その日の最高（日付が変わったら数え直す）
  let stuck = false; // 前の BANG のあと、窮地になったことがあるか
  let used = false; // この盤面でアイテムを使った
  let score = 0,
    shown = 0,
    countAnim: JSAnimation | null = null,
    dealAnim: WAAPIAnimation | null = null,
    pending = 0; // shown：右上に出している得点。pending：まだ届いていない「+N」の合計。「+N」が届いたら数え上げる（countAnim はそのアニメ）
  const POINT = 100;
  const records = kv('puzzle-box:best:');
  const today = () => new Date().toLocaleDateString('sv'); // 端末の日付で YYYY-MM-DD
  const pts = (n: number) => n.toLocaleString('ja-JP');
  // 宝箱と鍵：盤面をまたいでためておける（連勝が途切れても消えない）。1つずつそろうと開いて、お助けアイテムが1個出る
  // 鍵・宝箱は、それぞれ約 1/5 の盤面に混ざる鍵パイ・宝箱パイ（1組）をそろえるともらえる
  const KEY_RATE = 1 / 5,
    CHEST_RATE = 1 / 5;
  const treasures = kv('puzzle-box:treasure:');
  const loot = { chest: 0, key: 0, ...treasures.load<{ chest: number; key: number }>('bang') };
  const lootEl = $('#bangTreasure');
  function showLoot(got?: 'chest' | 'key') {
    lootEl.innerHTML = `<span class="${loot.chest ? '' : 'none'}"><img src="${faceUrl(CHEST)}" alt="宝箱"><b>${loot.chest}</b></span><span class="${loot.key ? '' : 'none'}"><img src="${faceUrl(KEY)}" alt="鍵"><b>${loot.key}</b></span>`;
    if (got && !calm())
      animate(lootEl.children[got === 'chest' ? 0 : 1], {
        scale: [1.8, 1],
        duration: 450,
        ease: POP_EASE,
        onComplete: cleanInlineStyles,
      });
  }
  showLoot();
  let openUntil = 0,
    fxUntil = 0; // 開封の演出・BANG の演出が終わる時刻（クリアの結果はそのあとに出す）
  function gain(k: 'chest' | 'key') {
    loot[k]++;
    treasures.save('bang', loot);
    showLoot(k);
    if (!loot.chest || !loot.key) return;
    loot.chest--;
    loot.key--;
    treasures.save('bang', loot);
    const it = items.count('undo') <= items.count('shuffle') ? 'undo' : 'shuffle';
    items.give(it);
    setTimeout(() => showLoot(), calm() ? 0 : 900);
    openChest(it);
  }
  // 開封：宝箱が出てきて揺れ、ふたが開いて光が差し、アイテムの名前が出る
  function openChest(it: string) {
    buzz([30, 40, 30, 40, 30, 120, 60, 200]);
    if (!screen.hidden) sfx('prizeGold');
    const fx = div('open-fx');
    fx.innerHTML = `<div class="rays"></div>${CHEST_BIG}`;
    fx.append(giftEl([{ icon: ITEM_ICON[it], label: it === 'undo' ? '1手戻す' : 'シャッフル' }]));
    document.body.append(fx);
    const ms = calm() ? 1200 : 2300;
    openUntil = Date.now() + ms;
    setTimeout(() => fx.remove(), ms);
  }

  // レベル：クリアで +1、1手でも動かした盤面を捨てたら -1（連勝が途切れるのと同じ条件）
  const level = makeLevel('bang', BANG_MAX_LV);
  const setLv = level.set,
    showLv = level.show;

  // お助けアイテム：連勝のごほうびはなし（たまりすぎるので）。増えるのは宝箱を開けたときだけ
  const items = makeItems('bang', { undo: '1手戻す', shuffle: 'シャッフル' }, () => []);
  items.drop(); // 以前の版で決めてあった連勝のごほうびは取り消す
  // 負け（動かした盤面を捨てた・満杯で1手戻せない）：連勝が途切れ、レベルが1つ下がる。2回目以降は何もしない
  function lose(draw = true) {
    if (!streak.get('bang').playing) return;
    recordLevel('bang', level.get());
    setLv(level.get() - 1, draw);
    streak.abandoned('bang', draw);
    items.drop();
  }

  // ── 練習盤面（初めての人の Lv.1）。下の段に3枚×2列、その上に2枚。上の2枚がペアで、取ると下の段の左右の端が取れるようになる
  // 下の段の真ん中は左右をふさがれているので最後。絵柄は4種類だが、どう取ってもトレイに3枚までしかたまらない
  const TUT: Tile[] = [
    { x: 1, y: 1, z: 1, k: 0 },
    { x: 3, y: 1, z: 1, k: 0 },
    { x: 0, y: 0, z: 0, k: 9 },
    { x: 2, y: 0, z: 0, k: 33 },
    { x: 4, y: 0, z: 0, k: 18 },
    { x: 0, y: 2, z: 0, k: 18 },
    { x: 2, y: 2, z: 0, k: 33 },
    { x: 4, y: 2, z: 0, k: 9 },
  ];
  const tut = makeTutor(
    'bang',
    'bang',
    {
      start:
        'パイをタップすると、下のトレイに入るよ。<b>同じパイが2枚</b>そろうと BANG！で消える。光っているパイを取ってみよう',
      one: 'もう1枚の同じパイもタップ！',
      bang: 'ナイス！<b>上に重なっている</b>パイと、<b>左右を両方ふさがれた</b>パイは、まだ取れない（暗くなっているよ）',
      tray: 'トレイは4マス。<b>いっぱいになると負け</b>なので、ペアになるパイから取っていこう',
      last: 'あと少し！ぜんぶ消したらクリア',
      blocked: '暗いパイはまだ取れないよ。上や左右のパイを先に取ろう',
    },
    (step) => {
      const al = aliveTiles();
      if (step === 'start') return al.filter((t) => t.z === 1).map((t) => t.el);
      if (step === 'one') return al.filter((t) => bangFree(t, al) && tray.some((x) => x.k === t.k)).map((t) => t.el);
      return [];
    },
  );
  function tutStep() {
    if (!tut.on) return;
    const al = aliveTiles().length,
      cleared = tiles.length - al - tray.length;
    tut.say(
      !cleared ? (tray.length ? 'one' : 'start') : al + tray.length <= 2 ? 'last' : tray.length ? 'tray' : 'bang',
    );
  }

  // tiles の k は今の絵柄（シャッフル後）
  interface Save {
    C: number;
    R: number;
    tiles: TileRow[];
    gone: number[];
    tray: number[];
    stack: number[];
    combo?: number;
    score?: number;
    stuck?: boolean;
    used?: boolean;
  }

  function start() {
    void preloadFaces();
    lose();
    showLv();
    showStreaks();
    if (level.get() === 1 && tut.eligible()) {
      setup(
        TUT.map((t) => ({ ...t })),
        3,
        2,
      );
      mount();
      deal();
      tut.begin('start');
      return;
    }
    tut.end();
    const L = bangGenerate(level.get(), [
      ...(Math.random() < KEY_RATE ? [KEY] : []),
      ...(Math.random() < CHEST_RATE ? [CHEST] : []),
    ]);
    setup(L.tiles, L.C, L.R);
    mount();
    deal();
  }
  // 新しい盤面：下の段から順に、牌が上から落ちてきて積まれる
  function deal() {
    if (calm()) return;
    const els = [...tiles].sort((a, b) => a.z - b.z || a.y - b.y || a.x - b.x).map((t) => t.el),
      step = Math.min(14, 700 / els.length);
    const anim = waapi.animate(els, {
      opacity: [0, 1],
      transform: ['translateY(-60%) scale(1.15)', 'none'],
      duration: 320,
      delay: stagger(step),
      ease: POP_CSS,
      onComplete: (a) => {
        // waapi.animate は完了時に commitStyles() で opacity:1 / transform:none を焼き付けるため、revert() で消して .gone 等が効くようにする
        a.revert();
        if (dealAnim === a) dealAnim = null;
      },
    });
    dealAnim = anim;
  } // 配っている間も牌は取れる（待たせない）
  const resume = () =>
    tryResume<Save>('bang', (d) => {
      void preloadFaces();
      setup(unpackTiles(d.tiles), d.C, d.R);
      for (const t of pick(tiles, d.gone)) t.alive = false;
      tray = pick(tiles, d.tray);
      stack = pick(tiles, d.stack);
      combo = d.combo ?? 0;
      score = d.score ?? 0;
      stuck = d.stuck ?? false;
      used = d.used !== false; // 以前の版の保存は使ったか分からないので、アイテムなしに数えない
      pending = 0;
      mount();
      tut.show();
      check(); // 満杯で閉じていたら同じ画面を出す
    });
  function setup(ts: Tile[], c: number, r: number) {
    C = c;
    R = r;
    tiles = ts.map((t) => Object.assign(t, { el: div('tile'), alive: true }));
    maxZ = Math.max(...tiles.map((t) => t.z));
    tray = [];
    stack = [];
    busy = false;
    combo = 0;
    score = 0;
    stuck = false;
    used = false;
    pending = 0;
    countAnim?.pause();
    countAnim = null;
    dealAnim?.revert();
    dealAnim = null;
  }
  function mount() {
    for (const t of tiles) {
      t.el = tileEl(t.k);
      t.el.style.zIndex = String(t.z * 1000 + t.y * 20 + t.x);
      t.el.onclick = () => tap(t);
    }
    el.replaceChildren(...tiles.map((t) => t.el));
    el.classList.toggle('nohint', level.get() >= HINT_UNTIL + 1); // 取れない牌を暗くするのは Lv6 まで。Lv7 からは自分で見分ける
    update();
    layout(); // トレイの枠を描いてから盤面の大きさを測る
  }
  function layout() {
    if (!tiles.length) return;
    const { w, h } = innerSize(el.parentElement!);
    const sw = Math.min((w - 16 - 3 * (TRAY - 1) - (BADGE_W + 8) * 2) / TRAY / 1.06, 54); // トレイは中央なので、右横の得点欄の分を左右とも空けて、内側の余白 16・すき間 3px も除いて割る。マスはパイの厚みの分 1.06 倍
    trayEl.style.cssText = `--tw:${sw}px;--th:${sw * 1.25}px`;
    const tw = Math.min(w / (C + maxZ * 0.1 + 0.2), h / (R * 1.25 + maxZ * 0.1 + 0.2), 80),
      th = tw * 1.25,
      d = tw * 0.1; // 枚数の少ない盤面（練習）でも大きくなりすぎないように
    el.style.cssText = `--tw:${tw}px;--th:${th}px;width:${C * tw + maxZ * d + tw * 0.1}px;height:${R * th + maxZ * d + tw * 0.1}px`;
    for (const t of tiles) {
      t.el.style.left = (t.x * tw) / 2 + (maxZ - t.z) * d + 'px';
      t.el.style.top = (t.y * th) / 2 + (maxZ - t.z) * d + 'px';
    }
  }
  function update() {
    const al = aliveTiles();
    for (const t of tiles) {
      t.el.classList.toggle('gone', !t.alive);
      t.el.classList.toggle('blocked', t.alive && !bangFree(t, al));
    }
    trayEls = new Map();
    trayEl.replaceChildren(
      ...range(TRAY).map((i) => {
        const slot = div('slot'),
          t = tray[i];
        if (t) {
          const e = tileEl(t.k);
          e.classList.add('flat');
          slot.append(e);
          trayEls.set(t, e);
        }
        return slot;
      }),
    );
    if (tray.length < TRAY) screen.classList.remove('full'); // 1手戻すで空きができたら、ふだんの画面に戻る
    $('#bangInfo').textContent = `残り ${al.length + tray.length} 枚`;
    comboBadge();
    if (
      al.length &&
      tray.length < TRAY &&
      !tray.some((x, i) => tray.findIndex((y) => y.k === x.k) !== i) &&
      !canBang(al)
    )
      stuck = true;
    // 満杯の案内を待っている間（busy）は保存しない
    if (!busy)
      store.save('bang', {
        C,
        R,
        tiles: packTiles(tiles),
        gone: indexes(
          tiles,
          tiles.filter((t) => !t.alive),
        ),
        tray: indexes(tiles, tray),
        stack: indexes(tiles, stack),
        combo,
        score,
        stuck,
        used,
      } satisfies Save);
  }
  function check(afterMatch = false) {
    if (!tray.length && !tiles.some((t) => t.alive)) {
      tut.end();
      busy = true; // 結果が出る前にシャッフルを押すと、クリア済みの盤面が保存し直され、もう一度クリアになってしまう
      store.clear('bang');
      const opening = openUntil > Date.now();
      if (!opening) buzz(CLEAR);
      const c = streak.won('bang', false),
        rec = record();
      setLv(level.get() + 1, false);
      recordClear('bang', { noItem: !used, lv: level.get() });
      // 最後の BANG や宝箱の開封を見終わってから結果を出す（開封は BANG のあとで始まるので、出す直前に確かめ直す）
      const show = () => {
        const wait = Math.max(fxUntil, openUntil) - Date.now();
        if (wait > 0) return void setTimeout(show, wait);
        if (opening) buzz(CLEAR);
        const delayClear = calm() && afterMatch && !opening;
        if (!delayClear && !screen.hidden) sfx('clear');
        result(
          true,
          praise(),
          [rec, `${c}連勝`],
          [
            ['タイトルへ', goHome],
            ['次の盤面', start, 'primary'],
          ],
        );
        // 「視差効果を減らす」設定で、直前の match が即カットされないよう clear 音だけ少し遅らせる
        if (delayClear) sfxAfterResult(screen, 'clear', 300);
      };
      show();
    } else if (tray.length >= TRAY) {
      buzz('error');
      const n = items.count('undo');
      // 1手戻すが残っていれば、案内は出さずに画面をそのまま使う：盤面は暗くして押せず、画面下の「1手戻す」だけが光る。「新しい盤面」は「あきらめる」に変わる
      if (n > 0) {
        sfx('error');
        screen.classList.add('full');
      } else defeat();
    }
  }
  // クリアの得点を記録して、結果に出す札を作る。全体の最高を超えたら「自己ベスト更新！」、その日の最高なら「今日のベスト更新！」
  function record() {
    const r = { all: 0, day: 0, date: '', ...records.load<{ all: number; day: number; date: string }>('bang') };
    if (r.date !== today()) Object.assign(r, { day: 0, date: today() });
    const all = score > r.all,
      day = score > r.day;
    if (all) r.all = score;
    if (day) r.day = score;
    records.save('bang', r);
    const e = div('score-card');
    e.innerHTML =
      `<small>得点</small><b>${pts(score)}</b>` +
      (all ? '<i class="new">自己ベスト更新！</i>' : day ? '<i class="new">今日のベスト更新！</i>' : '') +
      `<span>今日のベスト ${pts(r.day)}・自己ベスト ${pts(r.all)}</span>`;
    return e;
  }
  function defeat() {
    const s = streak.get('bang'),
      was = level.get();
    lose(false);
    store.clear('bang'); // 終わった盤面は残さない（タイトルに「続きから」を出さない）
    const cur = level.get();
    const msg = !s.playing
      ? ''
      : `${s.cur ? `${s.cur}連勝でストップ` : ''}${s.cur && was > cur ? '・' : ''}${was > cur ? `Lv.${cur} に下がります` : ''}`;
    const delayLose = calm();
    if (!delayLose && !screen.hidden) sfx('lose');
    result(
      false,
      '敗退…',
      ['トレイがいっぱい', msg],
      [
        ['タイトルへ', goHome],
        ['新しい盤面', start, 'primary'],
      ],
    );
    // 「視差効果を減らす」設定で、直前の tap（約68ms）が即カットされないよう lose 音だけ少し遅らせる
    if (delayLose) sfxAfterResult(screen, 'lose', 120);
  }
  function tap(t: BangTile) {
    if (busy || !t.alive) return;
    if (!bangFree(t, aliveTiles())) {
      buzz('error');
      if (!screen.hidden) sfx('error');
      flash(t.el, 'no');
      tut.say('blocked');
      if (combo) {
        combo = 0;
        update();
      } // コンボが切れる
      return;
    }
    // 動かす前の位置を覚えておき、描き直したあと、そこから今の位置へ動かす（FLIP）
    const from = new Map([...trayEls].map(([x, e]) => [x, e.getBoundingClientRect()]));
    from.set(t, t.el.getBoundingClientRect());
    t.alive = false;
    // 配っている途中のアニメ（fill: both）が残っていると .gone の opacity:0 を上書きしてしまうので解除する
    for (const a of t.el.getAnimations()) a.cancel();
    t.el.style.removeProperty('opacity');
    t.el.style.removeProperty('transform');
    streak.played('bang');
    const last = tray.findLastIndex((x) => x.k === t.k);
    tray.splice(last < 0 ? tray.length : last + 1, 0, t);
    stack.push(t);
    const same = tray.filter((x) => x.k === t.k);
    buzz(TAP); // 押した手ごたえ。そろったときも、ぶつかる瞬間の振動とは別に、押した瞬間に返す
    sfx('tap');
    if (same.length < MATCH) {
      update();
      fly(from);
      tutStep();
      if (tray.length < TRAY) return check();
      busy = true;
      return void setTimeout(
        () => {
          busy = false;
          check();
        },
        calm() ? 0 : FLY,
      ); // 満杯の案内は飛び終わってから
    }
    // そろった：2枚は盤面の状態からすぐ消して、次の操作を待たせない。飛んでぶつかる演出は、見た目だけの写し（ghost）で見せる
    update(); // いったんトレイに入れた形で描き、2枚の写しを作る：[トレイにあった牌, 取った牌]
    const other = same.find((x) => x !== t)!;
    const ghosts = calm() ? [] : [ghost(trayEls.get(other)!), ghost(trayEls.get(t)!)];
    tray = tray.filter((x) => !same.includes(x));
    stack = stack.filter((x) => !same.includes(x));
    combo++;
    const bonus = stuck ? 'ピンチを回避！' : !tray.length ? 'トレイすっきり' : '';
    const got = POINT * combo * (stuck ? 2 : !tray.length ? 1.5 : 1);
    stuck = false; // 抜け出した。このあとの update で今の盤面を調べ直す
    score += got;
    if (!calm()) pending += got; // 「+300」が右上に届いてから数え上げる（それまでは前の得点のまま）
    update();
    fly(from);
    tutStep(); // 残ったトレイの牌は詰める
    let hit: [number, number][] = [];
    let crashAnims: WAAPIAnimation[] = [];
    fxUntil = Date.now() + (calm() ? 0 : CRASH + HIT);
    const n = combo,
      gotChest = t.k === CHEST,
      gotKey = t.k === KEY;
    const gift = [gotChest ? '🎉 宝箱ゲット！' : '', gotKey ? '🗝️ 鍵ゲット！' : ''].filter(Boolean).join(' ');
    const fire = () => {
      // persist: true のアニメは完了時に WAAPIAnimationsLookups から自動削除されないため、次に切り替える前に cancel() して解放する
      for (const a of crashAnims) a.cancel();
      // つなぐほど振動が長く強くなる（1・3・6・10 コンボで段階が上がる）
      buzz(n >= 10 ? [60, 30, 60, 30, 60, 30, 120] : n >= 6 ? [50, 30, 50, 30, 80] : n >= 3 ? [40, 30, 60] : THUD);
      if (!screen.hidden) sfx('match', { combo: n });
      const bangAnims = bang(ghosts, hit, n, gift, got, bonus);
      const award = () => {
        for (const a of bangAnims) a.cancel();
        for (const g of ghosts) g.remove();
        if (gotChest) gain('chest');
        if (gotKey) gain('key');
      };
      // calm() 時は check() より前に openUntil を確定させ、開封演出・prizeGold が結果/clear に切られないようにする
      if (calm()) award();
      else setTimeout(award, HIT);
    };
    if (ghosts.length) {
      ({ hit, anims: crashAnims } = crash(ghosts[0], ghosts[1], from.get(t)!));
      // setTimeout の遅延や次フレーム待ちで衝突後に一瞬止まらないよう、1フレーム手前で発火させてキレを優先する
      setTimeout(fire, Math.max(0, CRASH - 16));
    } else if (calm()) fire();
    else setTimeout(fire, 0);
    check(true);
  }
  // トレイの牌の写し。画面上の同じ位置・大きさで body に置く（トレイを描き直しても消えない）
  function ghost(e: HTMLElement) {
    const r = e.getBoundingClientRect(),
      g = e.cloneNode(true) as HTMLElement;
    g.classList.add('ghost');
    // 絵柄（--face）は要素に直接ついているので、上書きせずに足す
    for (const [k, v] of Object.entries({ left: r.left, top: r.top, '--tw': r.width, '--th': r.height }))
      g.style.setProperty(k, v + 'px');
    document.body.append(g);
    return g;
  }
  // 動かす前の位置から今の位置へ動かす（FLIP）。トレイに今ある牌のうち、前の位置を覚えているものだけ
  function fly(from: Map<BangTile, DOMRect>) {
    if (calm()) return;
    for (const [t, e] of trayEls) {
      const a = from.get(t);
      if (a) flyEl(e, a);
    }
  }
  function flyEl(e: HTMLElement, a: DOMRect) {
    // 拡大縮小は要素の中心を軸にかかるので、ずらす量も中心どうしの差で測る（左上の差だと、大きさが違う分だけずれて見える）
    const b = e.getBoundingClientRect(),
      dx = a.left + a.width / 2 - b.left - b.width / 2,
      dy = a.top + a.height / 2 - b.top - b.height / 2,
      s = a.width / b.width;
    if (Math.abs(dx) + Math.abs(dy) < 1) return;
    waapi.animate(e, {
      transform: [`translate(${dx}px, ${dy}px) scale(${s})`, 'none'],
      duration: FLY,
      ease: 'ease-out',
      onComplete: (a) => a.revert(),
    });
  }
  // トレイの右横に今のコンボ、トレイの上に得点（常に出す）。コンボが続くほど賑やかに：
  // 数字が大きくなり、色が BANG! と同じ段階（3・6・10）で変わる。増えた瞬間は強く弾んで傾き、火花が散る。
  // つながっている間（2〜）は、COMBO の文字が1文字ずつうねり、10〜 は数字の後ろでカラフルな後光が回りながら膨らんだり縮んだりする（コンボ数に応じて大きく）
  function comboBadge() {
    const cb = $('#bangCombo'),
      was = Number(cb.dataset.n ?? -1),
      c = Math.min(combo, 10);
    if (!cb.firstChild)
      cb.innerHTML = `<div class="aura"></div><b></b><small>${[...'COMBO'].map((ch, i) => `<span style="--i:${i}">${ch}</span>`).join('')}</small>`;
    const b = cb.querySelector('b')!;
    cb.dataset.n = b.dataset.n = b.textContent = String(combo);
    if (!countAnim && !pending) shown = score; // 新しい盤面・再開・1手戻すなどは、数えずにそのまま出す
    $('#bangScore').textContent = pts(shown);
    cb.className = `combo-badge ${combo >= 10 ? 'c10' : combo >= 6 ? 'c6' : combo >= 3 ? 'c3' : combo ? 'c1' : ''}`;
    cb.style.setProperty('--c', String(c));
    cb.style.setProperty('--h', String(Math.min(combo, 20))); // 後光の大きさは 20 コンボまで育つ
    if (was < 0 || combo <= was || calm()) return;
    const tilt = (combo % 2 ? 1 : -1) * (4 + c);
    remove(b);
    animate(b, {
      scale: [1.3 + c * 0.07, 1],
      rotate: [tilt, 0],
      duration: 380 + c * 20,
      ease: POP_EASE,
      onComplete: cleanInlineStyles,
    });
    comboWord(cb.querySelector('small')!, combo);
    const sparks = div('sparks'),
      k = 6 + c;
    sparks.innerHTML = range(k)
      .map((i) => `<i style="--a:${(i * 360) / k + Math.random() * 20}deg"></i>`)
      .join('');
    cb.append(sparks);
    setTimeout(() => sparks.remove(), 900);
  }
  // 2手以内に BANG できるか。できなければ窮地（ピンチ）。
  // 1手：取れる牌にトレイと同じ柄がある。2手：トレイに空きがあり、取れる牌 a を取ると、取れる牌の中に a と同じ柄がある（a の下から出てくる牌も含む）
  function canBang(al: BangTile[]) {
    const free = al.filter((t) => bangFree(t, al));
    if (free.some((f) => tray.some((x) => x.k === f.k))) return true;
    if (tray.length + 1 >= TRAY) return false; // 1枚取ると満杯になって終わる
    return free.some((a) => {
      const rest = al.filter((t) => t !== a);
      return rest.some((b) => b.k === a.k && bangFree(b, rest));
    });
  }
  // BANG の下に「+300」を出し、少し止まってから得点へ飛んで吸い込まれる。着いたら得点に足して弾ませる
  function points(n: number, bonus: string, x: number, y: number) {
    const e = div('pts');
    e.innerHTML = (bonus ? `<small>${bonus}</small>` : '') + `+${pts(n)}`;
    e.style.cssText = `left:${x}px;top:${y}px`;
    document.body.append(e);
    const below = bonus ? 44 : 34; // BANG! の真ん中から、文字のすぐ下（ボーナス名があればその分も）まで
    const to = $('#bangScore').getBoundingClientRect(),
      dx = to.left + to.width / 2 - x,
      dy = to.top + to.height / 2 - y;
    // 1秒のうち、前半は BANG の下で弾んで止まり、後半で加速して右上へ飛ぶ。届いてから得点を数え上げる
    animate(e, {
      keyframes: {
        '0%': { scale: 0, opacity: 0, x: 0, y: 0, ease: 'outBack' },
        '12%': { scale: 1.15, opacity: 1, x: 0, y: below + 4, ease: 'outQuad' },
        '50%': { scale: 1, opacity: 1, x: 0, y: below, ease: 'inCubic' },
        '100%': { scale: 0.5, opacity: 0.9, x: dx, y: dy },
      },
      duration: 1000,
      onComplete: () => {
        e.remove();
        pending = Math.max(0, pending - n);
        countUp(450); // 着いた分を数え上げる
        const s = $('#bangScore');
        remove(s);
        s.style.removeProperty('color');
        const accent = getComputedStyle(s).getPropertyValue('--accent').trim();
        const ink = getComputedStyle(s).color;
        animate(s, {
          scale: [1.5, 1],
          color: [accent, ink],
          duration: 350,
          ease: POP_EASE,
          onComplete: cleanInlineStyles,
        });
      },
    });
  }
  // 右上の得点を、いま出している数から「届いた分まで」（score − まだ飛んでいない分）D ms で数え上げる。BANG が続いたら、そこから続けて数える
  function countUp(D: number) {
    countAnim?.pause();
    const scoreEl = $('#bangScore'),
      counter = { v: shown };
    const anim = animate(counter, {
      v: score - pending,
      duration: D,
      ease: 'outCubic',
      onUpdate: () => {
        shown = Math.round(counter.v);
        scoreEl.textContent = pts(shown); // 届いた瞬間に勢いよく増え、ゆっくり止まる
      },
      onComplete: () => {
        if (countAnim === anim) countAnim = null;
      },
    });
    countAnim = anim;
  }
  // 取った牌（picked）が、トレイにある同じ牌（target）めがけて飛ぶ。target も picked へまっすぐ飛び出して迎え撃ち、トレイの外でぶつかる
  // （トレイの中でぶつけると、詰めてくる右の牌や次に取った牌と重なるため）。ぶつかった位置の [x, y] を [target, picked] で返す
  function crash(
    target: HTMLElement,
    picked: HTMLElement,
    a: DOMRect,
  ): { hit: [number, number][]; anims: WAAPIAnimation[] } {
    const r = target.getBoundingClientRect();
    picked.style.left = r.left + 'px';
    picked.style.top = r.top + 'px'; // target と同じ位置から、ずらして描く
    const dx = a.left + a.width / 2 - r.left - r.width / 2,
      dy = a.top + a.height / 2 - r.top - r.height / 2;
    // 迎え撃つ位置：取った牌へまっすぐ向かって、トレイを出たところ
    const d0 = Math.hypot(dx, dy) || 1,
      mx = (dx / d0) * r.height * 1.1,
      my = (dy / d0) * r.height * 1.1;
    const vx = dx - mx,
      vy = dy - my,
      len = Math.hypot(vx, vy) || 1;
    const hx = mx + (vx / len) * r.width * 0.8,
      hy = my + (vy / len) * r.height * 0.8; // 飛んできた向きの側で、迎えた牌の縁にちょうど触れる位置
    // 迎え撃つ1枚目・飛んでいく2枚目とも、加速しながらまっすぐ衝突位置まで突っ込む
    const targetAnim = waapi.animate(target, {
      transform: ['none', `translate(${mx}px, ${my}px)`],
      duration: CRASH,
      ease: 'ease-in',
      persist: true,
    });
    const pickedAnim = waapi.animate(picked, {
      transform: [`translate(${dx}px, ${dy}px) scale(${a.width / r.width})`, `translate(${hx}px, ${hy}px) scale(1)`],
      duration: CRASH,
      ease: 'ease-in',
      persist: true,
    });
    return {
      hit: [
        [mx, my],
        [hx, hy],
      ],
      anims: [targetAnim, pickedAnim],
    };
  }
  // ぶつかった2枚がはじけ飛び、その場で BANG! の文字と火花が散る。コンボが続くほど文字も火花も大きく、色が変わる
  function bang(
    els: HTMLElement[],
    hit: [number, number][],
    n: number,
    gift: string,
    got: number,
    bonus: string,
  ): WAAPIAnimation[] {
    if (calm() || !els.length) return [];
    // hit 座標から衝突点と向きを計算する（getBoundingClientRect の再計算を待たずに即弾けさせる）
    const base = els[0];
    const bw = parseFloat(base.style.getPropertyValue('--tw')) || base.offsetWidth;
    const bh = parseFloat(base.style.getPropertyValue('--th')) || base.offsetHeight;
    const bl = parseFloat(base.style.left);
    const bt = parseFloat(base.style.top);
    const ax = bl + bw / 2 + hit[0][0],
      ay = bt + bh / 2 + hit[0][1],
      bx = bl + bw / 2 + hit[1][0],
      by = bt + bh / 2 + hit[1][1];
    const x = (ax + bx) / 2,
      y = (ay + by) / 2,
      ux = bx - ax,
      d = bw * 1.6;
    // 左右に分かれて、回りながら飛び散って消える。取った牌は来た側へ、トレイの牌は反対側へ。上のトレイには戻らないよう、少し下へ落ちる
    const side = ux < 0 ? -1 : 1;
    const anims = els.map((e, i) => {
      const k = (i ? 1 : -1) * side;
      return waapi.animate(e, {
        transform: [
          `translate(${hit[i][0]}px, ${hit[i][1]}px) rotate(0deg) scale(1)`,
          `translate(${hit[i][0] + k * d}px, ${hit[i][1] + d * 0.5}px) rotate(${k * (40 + n * 4)}deg) scale(0.6)`,
        ],
        opacity: [1, 0],
        duration: HIT + 100,
        ease: 'cubic-bezier(0.2, 0.7, 0.4, 1)',
        persist: true,
      });
    });
    const fx = div('bang-fx'),
      c = Math.min(n, 10),
      sparks = 10 + c * 2;
    fx.classList.add(n >= 10 ? 'c10' : n >= 6 ? 'c6' : n >= 3 ? 'c3' : 'c1');
    fx.style.cssText = `left:${x}px;top:${y}px;--c:${c}`;
    fx.innerHTML =
      '<s></s><b>BANG!</b>' +
      (gift ? `<span class="gift">${gift}</span>` : '') +
      range(sparks)
        .map((i) => `<i style="--a:${(i * 360) / sparks}deg"></i>`)
        .join('');
    document.body.append(fx);
    setTimeout(() => fx.remove(), gift ? 1600 : 1000);
    points(got, bonus, x, y); // BANG! の真ん中から出て、すぐ下に止まる
    return anims;
  }
  function undo() {
    if (busy) return;
    if (!stack.length || !items.use('undo')) return;
    used = true;
    const t = stack.pop()!;
    tray.splice(tray.indexOf(t), 1);
    t.alive = true;
    update();
    tutStep();
    buzz(TAP); // 戻した手ごたえ
    sfx('tap');
  }
  // シャッフル：絵柄だけを混ぜ直す。パイは左上から順に1回フリップし、真横になったときに新しい絵柄になる（位置は変わらない）
  function reshuffle() {
    if (busy || !items.use('shuffle')) return;
    used = true;
    const al = aliveTiles(),
      ks = shuffle(al.map((t) => t.k));
    al.forEach((t, i) => {
      t.k = ks[i];
    });
    buzz([20, 40, 20, 40, 20, 40, 50]); // ガラガラと混ざる手ごたえ
    sfx('shuffle');
    update();
    if (calm() || !al.length) return void al.forEach((t) => setFace(t.el, t.k));
    dealAnim?.revert();
    dealAnim = null;
    busy = true;
    const FLIP = 320,
      HALF = FLIP / 2,
      WAVE = 300,
      last = Math.max(...al.map((t) => t.x + t.y)) || 1;
    for (const t of al) {
      const delay = ((t.x + t.y) / last) * WAVE; // 左上から右下へ波のように
      // メインスレッド rAF によるコマ落ちを避けるため、GPU コンポジタ駆動の 1 回フリップにする
      t.el.animate(
        [
          { transform: 'scaleX(1)', easing: 'ease-in' },
          { transform: 'scaleX(0)', easing: 'ease-out' },
          { transform: 'scaleX(1)' },
        ],
        { duration: FLIP, delay },
      );
      setTimeout(() => setFace(t.el, t.k), delay + HALF);
    }
    setTimeout(() => {
      for (const t of al) setFace(t.el, t.k);
      busy = false;
    }, WAVE + FLIP);
  }

  $('#bangUndo').onclick = undo;
  $('#bangShuffle').onclick = reshuffle;
  const renew = () =>
    screen.classList.contains('full')
      ? defeat()
      : confirmNew('bang', start, level.get() > 1 ? `\nLv.${level.get()} → Lv.${level.get() - 1} に下がります` : '');
  $('#bangNew').onclick = defeat;
  return { start, resume, layout, renew, sync: showLv };
})();
