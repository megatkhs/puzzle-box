import broomUrl from '../assets/icons/prize-broom.png';
import crownUrl from '../assets/icons/prize-crown.png';
import pieceUrl from '../assets/icons/prize-piece.png';
import shieldUrl from '../assets/icons/prize-shield.svg';
import {
  BLOCK_FULL,
  BLOCK_GOLD,
  BLOCK_N,
  BLOCK_PRIZES,
  type BlockPiece,
  type BlockPrize,
  blockCells,
  blockDeal,
  blockFits,
  blockLines,
  blockOdds,
  blockRoll,
  blockSpots,
  blockStamp,
  blockSweep,
  blockTidy,
  blockWipe,
  range,
} from '../gen.ts';
import { recordCount } from '../stats.ts';
import { makeTutor } from '../tutor.ts';
import {
  $,
  CLEAR,
  div,
  type Game,
  goHome,
  innerSize,
  kv,
  must,
  popup,
  result,
  type SfxName,
  type SfxOptions,
  sfx,
  store,
  TAP,
  THUD,
  TICK,
  tryResume,
  buzz as vibrate,
} from '../ui.ts';

// ── ブロックバスター（ブロックを置いて列を消す。12列でルーレット、金賞なら盤面を一掃できる） ──
// 進み方：3つ置く → （ゲージが満タンなら）ルーレット → 次の3つを配る。どれも置けなくなったら終わり
// 盤面・得点は先に進めて保存し、演出はあとから追いかける。演出の途中で閉じても、結果は変わらない
const N = BLOCK_N;
// 番号は gen/block.ts の色（0 は空き、最後が金）
export const BLOCK_COLORS = [
  '',
  '#ef7d76',
  '#f2a65a',
  '#ecc94b',
  '#74c27a',
  '#55bab4',
  '#6ba3e8',
  '#a98add',
  '#ffc21f',
];
const PRIZE: Record<BlockPrize, { name: string; note: string; color: string; icon: string }> = {
  gold: { name: '金賞！', note: 'まるごと一掃チャンス', color: '#ffc21f', icon: `<img src="${crownUrl}" alt="">` },
  tidy: { name: 'おそうじ', note: '多い2列をまとめて消す', color: '#74c27a', icon: `<img src="${broomUrl}" alt="">` },
  twice: { name: '得点2倍', note: '次の6手ずっと2倍', color: '#ef7d76', icon: '<b>×2</b>' },
  small: {
    name: 'ミニブロック',
    note: '次の3つが小さくなる',
    color: '#6ba3e8',
    icon: `<img src="${pieceUrl}" alt="">`,
  },
  guard: {
    name: 'コンボガード',
    note: '1回だけコンボを守る',
    color: '#4ecbc4',
    icon: `<img src="${shieldUrl}" alt="">`,
  },
};
const TWICE = 6, // 得点2倍が続く手数
  SWEEP = 1000, // 一掃チャンスで空にした得点
  CLEAN = 500; // チャンスでないときに、自力で空にした得点

/** ブロックの絵。s は1マスの大きさ（px） */
export function blockPieceEl(p: Pick<BlockPiece, 'at' | 'w' | 'h' | 'c'>, s: number) {
  const e = div(`bk-piece${p.c === BLOCK_GOLD ? ' gold' : ''}`);
  e.style.cssText = `--c:${BLOCK_COLORS[p.c]};width:${p.w * s}px;height:${p.h * s}px`;
  for (const [x, y] of p.at) {
    const c = div('bk-cell filled');
    c.style.cssText = `position:absolute;left:${x * s}px;top:${y * s}px;width:${s}px;height:${s}px`;
    e.append(c);
  }
  return e;
}
/** ルーレットの盤。odds は BLOCK_PRIZES の順の確率（合計 100） */
export function drawWheel(e: HTMLElement, odds: number[]) {
  let from = 0;
  const parts = BLOCK_PRIZES.map((k, i) => {
    const a = from;
    from += odds[i];
    return { k, a, size: odds[i] };
  });
  e.style.background = `conic-gradient(${parts.map(({ k, a, size }) => `${PRIZE[k].color} ${a * 3.6}deg ${(a + size) * 3.6}deg`).join(',')})`;
  e.innerHTML =
    range(12)
      .map((i) => `<i class="peg" style="rotate:${i * 30}deg"></i>`)
      .join('') +
    parts
      .filter(({ size }) => size >= 5)
      .map(({ k, a, size }) => `<span class="ico-at" style="rotate:${(a + size / 2) * 3.6}deg">${PRIZE[k].icon}</span>`)
      .join('');
}

interface Placed {
  i: number;
  p: BlockPiece;
  x: number;
  y: number;
}
interface Chance {
  /** 答えの一例（tray の順の左上）。画面には出さない。E2E がこのとおりに置いて確かめる */
  to: [number, number][];
  /** 盤面に置いた金ブロック。3つ目を置くまでは動かし直せる */
  placed: Placed[];
}
interface Save {
  grid: number[];
  tray: (BlockPiece | null)[];
  score: number;
  combo: number;
  /** 今の手札で、もう1列消したか（手札ごとに1列消せばコンボが続く） */
  cleared: boolean;
  /** 記録がまだない、初めてのゲームか */
  first: boolean;
  gauge: number;
  twice: number;
  guard?: number;
  gold: boolean;
  small: boolean;
  /** 回し始めたルーレットの当たり（BLOCK_PRIZES の番号）。止まる前に閉じても引き直しにしない */
  spin: number | null;
  chance: Chance | null;
}

export const Block: Game = (() => {
  const screen = $('#block'),
    el = $('#blockBoard'),
    trayEl = $('#blockTray'),
    scoreEl = $('#blockScore'),
    twiceEl = $('#blockTwice'),
    comboEl = $('#blockCombo'),
    guardEl = $('#blockGuard'),
    pips = $('#blockPips'),
    noteEl = $('#blockNote'),
    spinEl = $('#blockSpin'),
    wheel = $('#blockWheel'),
    dim = $('#blockDim'),
    pin = $('#blockPin'),
    won = $('#blockWon'),
    prizeEl = $('#blockPrize');
  const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
  const sleep = (ms: number) => new Promise<void>((ok) => setTimeout(ok, calm() ? Math.min(ms, 80) : ms));

  // ── 記録（最高点・金賞を外した回数。どちらもゲームをまたいで続く） ──
  const bests = kv('puzzle-box:best:'),
    luck = kv('puzzle-box:luck:');
  const int = (v: unknown, min: number, max: number) => Number.isInteger(v) && Number(v) >= min && Number(v) <= max;
  const loadInt = (s: ReturnType<typeof kv>) => {
    const v = s.load<number>('block');
    return int(v, 0, 1e9) ? v! : 0;
  };
  let best = loadInt(bests),
    missed = loadInt(luck);
  function showBest() {
    for (const e of document.querySelectorAll('[data-best=block]')) e.textContent = best ? `ベスト ${best}` : '';
  }

  // ── 今のゲーム ──
  let grid: number[] = [],
    tray: (BlockPiece | null)[] = [null, null, null],
    score = 0,
    combo = 0,
    cleared = false,
    first = false,
    gauge = 0,
    twice = 0,
    guard = 0,
    gold = false,
    small = false,
    pending: number | null = null,
    chance: Chance | null = null;
  let over = false,
    locked = false, // 演出中で、ブロックを動かせない
    record = false, // このゲームで最高点を更新したか
    run = 0; // ゲームごとの番号。演出の途中で新しいゲームにしたら、前の演出の続きを捨てる
  let cs = 40,
    tcs = 20; // 盤面・手元の1マスの大きさ

  const cells = range(N * N).map((i) => {
    const c = div('bk-cell');
    c.dataset.i = String(i);
    return c;
  });
  el.replaceChildren(...cells);
  const slots = range(3).map(() => div('bk-slot'));
  trayEl.replaceChildren(...slots);
  pips.replaceChildren(...range(BLOCK_FULL).map(() => document.createElement('i')));

  const tut = makeTutor(
    'block',
    'block',
    {
      start: '下のブロックを<b>つまんで運ぼう</b>。光っているすき間に置くと…？',
      free: 'ナイス！縦か横に<b>8マスそろえる</b>と消えるよ',
      line: 'すっきり！<b>まとめて消す</b>ほど高得点。毎ターン消すとコンボが続くよ',
      gauge: `消した列はゲージにたまるよ。<b>${BLOCK_FULL}列でルーレット</b>！金賞なら盤面を一掃するチャンス`,
    },
    (step) => (step === 'start' ? [cells[59], cells[60]] : []),
  );

  function save() {
    if (!over)
      store.save('block', {
        grid,
        tray,
        score,
        combo,
        cleared,
        first,
        gauge,
        twice,
        guard,
        gold,
        small,
        spin: pending,
        chance,
      } satisfies Save);
  }

  function start() {
    grid = new Array<number>(N * N).fill(0);
    score = combo = gauge = twice = guard = 0;
    first = !best;
    cleared = gold = small = false;
    pending = null;
    chance = null;
    const practice = tut.eligible();
    if (!practice) tut.end();
    if (practice) {
      // 下の列があと2マスでそろう
      for (const k of [0, 1, 2]) grid[56 + k] = 6;
      for (const k of [5, 6, 7]) grid[56 + k] = 4;
      const piece = (at: [number, number][], w: number, h: number, c: number): BlockPiece => ({
        id: 'tut',
        at,
        w,
        h,
        c,
      });
      tray = [
        piece(
          [
            [0, 0],
            [1, 0],
          ],
          2,
          1,
          1,
        ),
        piece(
          [
            [0, 0],
            [1, 0],
            [0, 1],
            [1, 1],
          ],
          2,
          2,
          7,
        ),
        piece(
          [
            [0, 0],
            [0, 1],
            [1, 1],
          ],
          2,
          2,
          2,
        ),
      ];
    } else tray = blockDeal(grid);
    turns = 0;
    mount();
    save();
    if (practice) tut.begin('start');
    intro();
  }

  const resume = () =>
    tryResume<Save>('block', (d) => {
      const piece = (p: BlockPiece) =>
        typeof p?.id === 'string' &&
        int(p.w, 1, 5) &&
        int(p.h, 1, 5) &&
        int(p.c, 1, BLOCK_GOLD) &&
        Array.isArray(p.at) &&
        p.at.length > 0 &&
        p.at.every((q) => Array.isArray(q) && int(q[0], 0, p.w - 1) && int(q[1], 0, p.h - 1));
      must(Array.isArray(d.grid) && d.grid.length === N * N && d.grid.every((v) => int(v, 0, BLOCK_GOLD)));
      must(Array.isArray(d.tray) && d.tray.length === 3 && d.tray.every((p) => p === null || piece(p)));
      must([d.score, d.combo, d.gauge, d.twice].every((v) => int(v, 0, 1e9)));
      must(d.guard === undefined || int(d.guard, 0, 1e9));
      must(d.spin === null || int(d.spin, 0, BLOCK_PRIZES.length - 1));
      const c = d.chance;
      if (c) {
        must(Array.isArray(c.to) && Array.isArray(c.placed) && c.placed.length < 3);
        // 手元の3つと、盤面に置いた金ブロックで、ちょうど3つ
        must(c.placed.every((q) => piece(q.p) && int(q.i, 0, 2) && d.tray[q.i] === null));
        must(new Set(c.placed.map((q) => q.i)).size === c.placed.length);
        must(d.tray.filter(Boolean).length + c.placed.length === 3);
        for (const q of c.placed) {
          must(int(q.x, 0, N - q.p.w) && int(q.y, 0, N - q.p.h));
          must(blockCells(q.p, q.x, q.y).every((i) => d.grid[i] === BLOCK_GOLD));
        }
      }
      ({ grid, tray, score, combo, gauge, twice } = d);
      guard = d.guard ?? 0;
      cleared = !!d.cleared;
      first = !!d.first;
      gold = !!d.gold;
      small = !!d.small;
      pending = d.spin;
      chance = c;
      mount();
      tut.show();
      if (tray.every((p) => !p) && !chance)
        void settle(400); // 次の3つを配る前（演出の途中）で閉じていた
      else checkEnd(400);
    });

  /** 演出はタイトルへ戻っても裏で最後まで進むので、見えていない間は震わせず音も鳴らさない */
  const buzz: typeof vibrate = (p) => {
    if (!screen.hidden) vibrate(p);
  };
  const sound = (name: SfxName, opts?: SfxOptions) => {
    if (!screen.hidden) sfx(name, opts);
  };
  function mount() {
    run++;
    counting++; // 前のゲームの数え上げを止める
    over = locked = record = false;
    drag?.el.remove();
    drag = null;
    popping.clear();
    for (const e of screen.querySelectorAll('.bk-fx')) e.remove();
    screen.classList.remove('ending', 'tense');
    spinEl.hidden = true;
    for (const a of spinEl.getAnimations()) a.cancel();
    earn(0); // 得点を数える前に閉じていても、最高点に入れる
    showBest();
    shownScore = score;
    scoreEl.textContent = String(score);
    scoreEl.classList.toggle('long', score > 9999);
    shownGauge = Math.min(gauge, BLOCK_FULL);
    broken = 0;
    layout();
    render();
    drawTray();
    drawTop();
  }
  /** 新しいゲーム：マスが左上から順に現れ、続いてブロックが配られる */
  function intro() {
    if (calm()) return;
    cells.forEach((c, i) =>
      c.animate(
        [
          { scale: 0.3, opacity: 0 },
          { scale: 1, opacity: 1 },
        ],
        {
          duration: 320,
          delay: ((i % N) + ((i / N) | 0)) * 22,
          easing: 'cubic-bezier(.3,1.5,.5,1)',
          fill: 'backwards',
        },
      ),
    );
    dealIn(330);
  }

  function layout() {
    const { w, h } = innerSize(el.parentElement!),
      topEl = el.previousElementSibling as HTMLElement,
      topH = topEl.offsetHeight + (parseFloat(getComputedStyle(topEl).marginBottom) || 0);
    // 上の HUD＋進捗バー（実測＋下余白）と、盤面の余白（12px）・影（3px）を除いた領域に収める
    cs = Math.floor(Math.min(58, Math.max(160, w - 12) / N, Math.max(160, h - topH - 15) / N));
    tcs = Math.floor(Math.min(cs * 0.58, 25, ((trayEl.clientWidth || 300) / 3 - 10) / 5));
    el.style.setProperty('--cs', `${cs}px`);
    screen.style.setProperty('--bw', `${cs * N + 12}px`);
    slots.forEach((s, i) => {
      s.replaceChildren();
      slotted[i] = null;
    });
    drawTray();
  }

  // ── 描く ──
  const popping = new Map<number, { v: number }>(); // もう消えているが、演出で消えるのを待っているマス
  function render() {
    const g = grid.map((v, i) => popping.get(i)?.v ?? v),
      held = new Set(chance ? blockLines(grid).flat() : []),
      ghost = new Set<number>(),
      will = new Set<number>();
    if (drag?.to) {
      const h = blockStamp(grid, drag.p, ...drag.to);
      for (const i of blockCells(drag.p, ...drag.to)) ghost.add(i);
      // 離すと消える列。チャンス中は3つ目を置くまで消えない
      if (!chance || chance.placed.length === 2) for (const i of blockLines(h).flat()) will.add(i);
    }
    cells.forEach((c, i) => {
      const v = will.has(i) || ghost.has(i) ? drag!.p.c : g[i];
      c.classList.toggle('filled', !!g[i] || will.has(i));
      c.classList.toggle('ghost', ghost.has(i) && !will.has(i));
      c.classList.toggle('will', will.has(i));
      c.classList.toggle('held', held.has(i));
      if (v) c.style.setProperty('--c', BLOCK_COLORS[v]); // 空きになっても色は残し、消える動きの途中で灰色にならないようにする
    });
  }
  const slotted: (BlockPiece | null)[] = [null, null, null];
  function drawTray() {
    slots.forEach((s, i) => {
      const p = drag?.i === i ? null : tray[i];
      if (slotted[i] !== p) {
        slotted[i] = p;
        s.replaceChildren(...(p ? [blockPieceEl(p, tcs)] : []));
      }
      s.classList.toggle('no', !!p && !chance && !blockSpots(grid, p).length);
    });
  }
  /** 配られたブロックが、左から順に下から弾んで入ってくる */
  function dealIn(delay = 0) {
    if (calm()) return;
    slots.forEach((s, i) => {
      s.firstElementChild?.animate(
        [
          { translate: '0 60px', scale: 0.5, opacity: 0 },
          { translate: '0 -6px', scale: 1.08, opacity: 1, offset: 0.65 },
          { translate: '0', scale: 1, opacity: 1 },
        ],
        { duration: 380, delay: delay + i * 80, easing: 'ease-out', fill: 'backwards' },
      );
    });
  }

  // 得点・ゲージ・ひとこと。数字は、得点の札が届いてから数え上げる
  let shownScore = 0,
    shownGauge = 0,
    counting = 0;
  function count(ms = 350) {
    const id = ++counting,
      from = shownScore,
      to = score,
      t0 = performance.now();
    const tick = () => {
      if (id !== counting) return;
      const t = calm() ? 1 : Math.min(1, (performance.now() - t0) / ms);
      shownScore = Math.round(from + (to - from) * (1 - (1 - t) ** 3));
      scoreEl.textContent = String(shownScore);
      scoreEl.classList.toggle('long', shownScore > 9999);
      if (t < 1) requestAnimationFrame(tick);
      else showBest(); // 最高点の表示も、数え終わってから変える（先に結果がわからないように）
    };
    tick();
  }
  function drawTop() {
    [...pips.children].forEach((p, i) => p.classList.toggle('filled', i < shownGauge));
    pips.classList.toggle('full', shownGauge >= BLOCK_FULL);
    pips.setAttribute('aria-label', `ルーレットまであと${Math.max(0, BLOCK_FULL - gauge)}列`);
    screen.classList.toggle('chance', !!chance);
    drawCombo();
    twiceEl.hidden = !twice;
    twiceEl.textContent = `×2 あと${twice}手`;
    const text = chance
      ? '3つ目を置いたら、まとめて消える'
      : gold
        ? 'まもなく一掃チャンス！'
        : shownGauge >= BLOCK_FULL
          ? '次はルーレット！'
          : `あと${BLOCK_FULL - shownGauge}列`;
    if (noteEl.textContent === text) return;
    noteEl.textContent = text;
    if (!calm())
      noteEl.animate(
        [
          { opacity: 0, translate: '0 4px' },
          { opacity: 1, translate: '0' },
        ],
        250,
      );
  }

  /** コンボの札（続いている間だけ出す）。あと1手で途切れるときは赤、途切れたら灰色になって消える */
  let shownCombo = 0,
    broken = 0; // 途切れたことを見せている間だけ、途切れる前の数
  function drawCombo() {
    comboEl.dataset.tier = !combo ? '0' : combo < 3 ? '1' : combo < 6 ? '2' : combo < 10 ? '3' : '4';
    comboEl.classList.toggle('last', combo > 0 && !guard && !cleared && tray.filter((p) => p).length === 1);
    comboEl.classList.toggle('broken', broken > 0);
    comboEl.classList.toggle('guarded', guard > 0);
    comboEl.querySelector('b')!.textContent = String(broken || combo);
    guardEl.hidden = !guard;
    guardEl.innerHTML = guard ? `<img src="${shieldUrl}" alt="ガード">${guard > 1 ? `<em>${guard}</em>` : ''}` : '';
    if (combo > shownCombo) bump(comboEl, 1.25);
    shownCombo = combo;
  }
  function breakCombo() {
    if (!combo) return;
    if (guard > 0) {
      guard--;
      buzz([20, 30, 40]);
      sound('guard');
      void shout('ガード！', cellAt(3.5, 3.2), 'guard', 900);
      bump(comboEl, 1.3);
      return;
    }
    const my = run;
    broken = combo;
    combo = 0;
    setTimeout(() => {
      if (my !== run || !broken) return;
      broken = 0;
      drawTop();
    }, 1300);
  }

  // ── 演出の部品。画面（#block）の中に置くので、タイトルへ戻ればいっしょに隠れる ──
  type Pt = [x: number, y: number];
  const mid = (e: Element): Pt => {
    const r = e.getBoundingClientRect();
    return [r.left + r.width / 2, r.top + r.height / 2];
  };
  /** マスの真ん中（アニメの途中でもずれないよう、レイアウト上の位置で測る） */
  const cellAt = (x: number, y: number): Pt => {
    const o = origin();
    return [o.left + (x + 0.5) * cs, o.top + (y + 0.5) * cs];
  };
  const cellMid = (i: number) => cellAt(i % N, (i / N) | 0);
  function origin() {
    // 画面はスクロールしないので、offset の合計がそのまま画面上の位置になる
    let left = 6,
      top = 6;
    for (let e: HTMLElement | null = el; e; e = e.offsetParent as HTMLElement | null) {
      left += e.offsetLeft;
      top += e.offsetTop;
    }
    return { left, top };
  }
  function fx(cls: string, [x, y]: Pt, html = '') {
    const e = div(`bk-fx ${cls}`);
    e.innerHTML = html;
    e.style.left = `${x}px`;
    e.style.top = `${y}px`;
    screen.append(e);
    return e;
  }
  /** 出す → 動かす → 片付ける */
  async function play(e: HTMLElement, frames: Keyframe[], opt: KeyframeAnimationOptions) {
    if (!calm()) await e.animate(frames, { fill: 'both', ...opt }).finished.catch(() => {});
    e.remove();
  }
  /** 文字をその場でふくらませて見せる */
  const shout = (html: string, at: Pt, cls = '', ms = 1100) =>
    play(
      fx(`bk-shout ${cls}`, at, html),
      [
        { scale: 0.4, opacity: 0 },
        { scale: 1.12, opacity: 1, offset: 0.16 },
        { scale: 1, opacity: 1, offset: 0.26 },
        { scale: 1, opacity: 1, offset: 0.8 },
        { scale: 1.06, opacity: 0 },
      ],
      { duration: ms, easing: 'ease-out' },
    );
  /** 得点の札：消えた場所に出て、少し見せてから上の得点へ飛んでいき、届いたら数え上げる */
  async function pay(html: string, at: Pt, cls = '', hold = 420) {
    const my = run,
      [x, y] = mid(scoreEl);
    const e = fx(`bk-shout ${cls}`, at, html),
      dx = x - at[0],
      dy = y - at[1],
      all = 200 + hold + 320;
    await play(
      e,
      [
        { scale: 0.4, opacity: 0 },
        { scale: 1.12, opacity: 1, offset: 150 / all },
        { scale: 1, opacity: 1, offset: 200 / all },
        {
          scale: 1,
          opacity: 1,
          translate: '-50% -50%',
          offset: (200 + hold) / all,
          easing: 'cubic-bezier(.5,0,.8,.5)',
        },
        { scale: 0.45, opacity: 0.6, translate: `calc(-50% + ${dx}px) calc(-50% + ${dy}px)` },
      ],
      { duration: all },
    );
    if (my !== run) return;
    count();
    bump(scoreEl);
  }
  const bump = (e: Element, k = 1.18) => {
    if (!calm()) e.animate([{ scale: 1 }, { scale: k }, { scale: 1 }], { duration: 240, easing: 'ease-out' });
  };
  function burst([x, y]: Pt, color: string, n = 4) {
    if (calm()) return;
    for (let k = 0; k < n; k++) {
      const t = Math.random() * Math.PI * 2,
        d = cs * (0.6 + Math.random()),
        e = fx('bk-bit', [x, y]);
      e.style.background = color;
      void play(
        e,
        [
          { transform: 'scale(1.5)', opacity: 1 },
          {
            transform: `translate(${Math.cos(t) * d}px, ${Math.sin(t) * d + cs * 0.7}px) rotate(200deg) scale(.3)`,
            opacity: 0,
          },
        ],
        { duration: 420 + Math.random() * 160, easing: 'cubic-bezier(.2,.7,.4,1)' },
      );
    }
  }
  /** もう空きになったマス（was は消える前の盤面）を、delay(i) ms 後に1つずつ弾けさせる。全部終わるまでの時間を返す */
  function pop(list: Iterable<number>, was: number[], delay: (i: number) => number, color?: string) {
    if (calm()) {
      for (const i of list) popping.delete(i);
      render();
      return 0;
    }
    let end = 0;
    for (const i of new Set(list)) {
      if (!was[i]) continue;
      const mark = { v: was[i] },
        ms = delay(i);
      end = Math.max(end, ms);
      popping.set(i, mark);
      // 弾ける前に、白く光ってふくらむ
      cells[i].animate([{ filter: 'none' }, { filter: 'brightness(1.35)', scale: 1.08 }], {
        duration: 110,
        delay: Math.max(0, ms - 110),
        fill: 'none',
      });
      setTimeout(() => {
        if (popping.get(i) !== mark) return; // 先に次のブロックが置かれた・新しいゲームになった
        popping.delete(i);
        render();
        burst(cellMid(i), color ?? BLOCK_COLORS[mark.v]);
      }, ms);
    }
    render();
    return end + 220;
  }

  // ── 置く ──
  /** from は、離したときのブロックの位置と置く位置のずれ（px）。そこから吸い込まれるように収まる */
  function put(i: number, x: number, y: number, from: Pt = [0, 0]) {
    const p = tray[i]!,
      into = blockCells(p, x, y);
    tray[i] = null;
    grid = blockStamp(grid, p, x, y);
    for (const c of into) popping.delete(c);
    if (!calm())
      for (const c of into)
        cells[c].animate(
          [
            { translate: `${from[0]}px ${from[1]}px`, scale: 1.04 },
            { translate: '0', scale: 0.94, offset: 0.6 },
            { translate: '0', scale: 1 },
          ],
          { duration: 190, easing: 'ease-out' },
        );
    if (chance) {
      chance.placed.push({ i, p, x, y });
      if (chance.placed.length === 3) return void decide(into);
      buzz(THUD);
      sound('place');
      save();
      render();
      drawTop();
      return drawTray();
    }
    const n = clearLines(p.at.length, [x + p.w / 2 - 0.5, y + p.h / 2 - 0.5]);
    if (!n.lines) {
      buzz(TAP);
      sound('place');
    }
    save();
    if (tut.on) {
      if (tray.every((q) => !q)) {
        if (turns++ > 0) tut.end();
        else tut.say('gauge');
      } else if (n.lines) tut.say('line', true);
      else tut.say('free', true);
    }
    void settle(n.ms, n.clean ? n.gain : 0);
  }
  let turns = 0; // 練習中に使い切った回数。2回目で説明を終える

  /** そろった列を消して得点を足す。at は置いた場所（マス）で、そこから波のように消えていく */
  function clearLines(size: number, at: Pt): { lines: number; ms: number; clean: boolean; gain: number } {
    const lines = blockLines(grid),
      n = lines.length,
      was = grid,
      hit = new Set(lines.flat());
    if (n) {
      combo++;
      cleared = true;
      broken = 0;
    } else if (!cleared && tray.every((p) => !p)) breakCombo(); // 手札を使い切るまでに1列も消せなかった
    let gain = size + n * n * 10 * combo;
    if (twice) {
      twice--;
      gain *= 2;
    }
    earn(gain);
    if (!n) {
      count(180);
      render();
      drawTop();
      return { lines: 0, ms: 160, clean: false, gain };
    }
    grid = blockWipe(grid, hit);
    const clean = grid.every((v) => !v) && !tut.on; // 練習の1列目は必ず空になるので、お祝いしない
    const wave = (i: number) => 130 + Math.hypot((i % N) - at[0], ((i / N) | 0) - at[1]) * 32;
    const ms = pop(hit, was, wave);
    buzz([30, 20, 30 + Math.min(n, 5) * 30]);
    sound('match', { combo });
    if ((n > 1 || combo > 2) && !calm())
      el.animate([{ translate: '0' }, { translate: '-4px 2px' }, { translate: '4px -2px' }, { translate: '0' }], {
        duration: 220,
        delay: 130,
      });
    // 得点の札は、消える波が過ぎたあとに読める高さで（盤面の端では内側に寄せる）
    const [, y] = cellAt(0, Math.min(N - 2, Math.max(1, at[1])));
    // 空になったときは、お祝いの札にまとめて出す
    if (!clean)
      void pay(
        `+${gain}${combo > 1 ? `<small>${combo}コンボ</small>` : ''}`,
        [cellAt(3.5, 0)[0], y],
        n > 1 || combo > 2 ? 'big' : '',
      );
    if (!gold && !chance) charge(lines);
    drawTop();
    return { lines: n, ms: Math.max(ms, 480), clean, gain };
  }
  function earn(n: number) {
    score += n;
    if (score <= best) return;
    record = !first; // 初めてのゲームは、比べる記録がないので新記録にしない
    best = score;
    bests.save('block', best);
  }
  /** 消した列ごとに光の玉がゲージへ飛び、届くたびに1つともる */
  function charge(lines: number[][]) {
    const my = run,
      before = gauge;
    gauge += lines.length;
    lines.forEach((l, k) => {
      const at = Math.min(before + k, BLOCK_FULL - 1),
        light = () => {
          if (my !== run) return;
          shownGauge = Math.min(BLOCK_FULL, Math.max(shownGauge, before + k + 1));
          drawTop();
          bump(pips.children[at], 1.6);
          if (shownGauge === BLOCK_FULL && before + k + 1 === BLOCK_FULL) {
            buzz([20, 30, 20, 30, 40]);
            sound('gaugeFull');
            bump(pips, 1.1);
          }
        };
      if (calm()) return light();
      const from = cellAt((l[0] % N) / 2 + (l[N - 1] % N) / 2, ((l[0] / N) | 0) / 2 + ((l[N - 1] / N) | 0) / 2),
        to = mid(pips.children[at]),
        orb = fx('bk-orb', from),
        [dx, dy] = [to[0] - from[0], to[1] - from[1]];
      void play(
        orb,
        [
          { transform: 'scale(0)', opacity: 0 },
          { transform: 'scale(1.3)', opacity: 1, offset: 0.25, easing: 'ease-in' },
          { transform: `translate(${dx * 0.35 + (k % 2 ? 40 : -40)}px, ${dy * 0.55}px)`, offset: 0.65 },
          { transform: `translate(${dx}px, ${dy}px) scale(.6)`, opacity: 1 },
        ],
        { duration: 560, delay: 160 + k * 90 },
      ).then(light);
    });
  }

  // ── 流れ ──
  /** 置いた動きが落ち着くのを待って、使い切っていれば次へ進む。clean：今の1手で自力で盤面を空にしたら、その手の得点 */
  async function settle(ms: number, clean = 0) {
    const my = run,
      used = tray.every((p) => !p);
    if (!clean && !used) return checkEnd(ms);
    locked = true;
    if (clean) {
      earn(CLEAN);
      save();
      recordCount('block', 'cleans');
    }
    await sleep(clean ? ms * 0.6 : ms + 80);
    if (my !== run) return;
    if (clean) await celebrate(CLEAN, clean);
    if (my !== run) return;
    if (used) return turn(my);
    locked = false;
    checkEnd(0);
  }

  /** 次の3つを配る。その前に、ゲージが満タンならルーレット、金賞なら一掃チャンス */
  async function turn(my: number) {
    if (pending !== null || (gauge >= BLOCK_FULL && !gold)) {
      tut.end();
      await spin(my);
      if (my !== run) return;
    }
    cleared = false;
    if (gold && grid.some(Boolean)) {
      await beginChance(my);
      if (my !== run) return;
    } else {
      tray = blockDeal(grid, small);
      small = false;
      drawTray();
      drawTop();
      dealIn();
    }
    locked = false;
    save();
    checkEnd(500);
  }

  /** どれも置けなければ終わり */
  function checkEnd(ms: number) {
    render();
    drawTray();
    if (chance || tray.every((p) => !p) || tray.some((p) => p && blockSpots(grid, p).length)) return;
    over = locked = true;
    store.clear('block');
    recordCount('block', 'games');
    void finish(ms);
  }
  async function finish(ms: number) {
    const my = run;
    await sleep(ms + 450); // 置けないブロックが薄くなったのを見せる
    if (my !== run) return;
    buzz([40, 60, 40, 60, 120]);
    sound('lose');
    // 下の段から順に色が抜けていく
    cells.forEach((c, i) => c.style.setProperty('--late', `${(N - 1 - ((i / N) | 0)) * 70}ms`));
    screen.classList.add('ending');
    await sleep(1150);
    if (my !== run || screen.hidden) return; // タイトルへ戻っていたら、結果は出さない
    result(
      record,
      record ? '新記録！' : 'ここまで！',
      [`${score}点`, record ? '' : `ベスト ${best}`],
      [
        ['タイトルへ', goHome],
        ['もう1回', start, 'primary'],
      ],
    );
  }

  // ── ルーレット ──
  let hurry = false; // 押すと早送り
  spinEl.onpointerdown = () => {
    hurry = true;
  };
  const beat = async (ms: number) => {
    for (let t = 0; t < ms && !hurry; t += 40) await sleep(40);
  };
  async function spin(my: number) {
    pending ??= blockRoll(missed);
    save();
    const k = pending,
      key = BLOCK_PRIZES[k],
      now = blockOdds(missed),
      old = missed ? blockOdds(missed - 1) : now;
    hurry = false;
    // 1. ゲージが左から順に跳ねて、そこから盤が出てくる
    if (!calm())
      [...pips.children].forEach((p, i) =>
        p.animate([{ translate: '0' }, { translate: '0 -9px' }, { translate: '0' }], {
          duration: 260,
          delay: i * 45,
          easing: 'ease-out',
        }),
      );
    buzz([15, 40, 15, 40, 15, 40, 30]);
    sound('shuffle');
    await sleep(520);
    if (my !== run) return;
    drawWheel(wheel, old);
    wheel.style.rotate = '0deg';
    dim.style.opacity = '0';
    won.replaceChildren();
    prizeEl.innerHTML = `ルーレット！<small>金賞の枠 ${Math.round(old[0])}%</small>`;
    spinEl.className = 'bk-spin';
    spinEl.hidden = false;
    const box = $('#blockWheelBox'),
      tilt = $('#blockWheelTilt');
    if (!calm()) {
      const [gx, gy] = mid(pips),
        [wx, wy] = mid(box);
      prizeEl.animate(
        [
          { opacity: 0, translate: '0 10px' },
          { opacity: 1, translate: '0' },
        ],
        {
          duration: 260,
          delay: 260,
          fill: 'backwards',
        },
      );
      tilt.animate(
        [
          { transform: 'rotateX(58deg) rotateZ(-190deg)' },
          { transform: 'rotateX(16deg) rotateZ(12deg)', offset: 0.65 },
          { transform: 'rotateX(30deg) rotateZ(-4deg)', offset: 0.85 },
          { transform: 'rotateX(26deg) rotateZ(0deg)' },
        ],
        { duration: 660, easing: 'ease-out' },
      );
      await box.animate(
        [
          { translate: `${gx - wx}px ${gy - wy}px`, scale: 0.08 },
          { translate: '0', scale: 1.1, offset: 0.65 },
          { translate: '0', scale: 0.96, offset: 0.85 },
          { translate: '0', scale: 1 },
        ],
        { duration: 660, easing: 'ease-out' },
      ).finished;
      if (my !== run) return;
    }
    shownGauge = 0;
    drawTop();
    // 2. 前に外した分だけ、金賞の枠が広がるのを見せる
    await beat(missed ? 200 : 450);
    if (missed && my === run) {
      await tween(600, (t) => {
        drawWheel(
          wheel,
          now.map((v, i) => old[i] + (v - old[i]) * t),
        );
        prizeEl.querySelector('small')!.textContent = `金賞の枠 ${Math.round(old[0] + (now[0] - old[0]) * t)}%`;
      });
      if (my !== run) return;
      buzz(TAP);
      await beat(350);
    }
    if (my !== run) return;
    // 3. 少し後ろに引いてから回る。釘を越えるたびに針が鳴る
    const from = now.slice(0, k).reduce((a, b) => a + b, 0) * 3.6,
      goal = 360 * 6 - (from + now[k] * 3.6 * (0.12 + Math.random() * 0.76));
    let peg = 0,
      last = 0;
    await tween(
      3300,
      (t) => {
        const a =
          t < 0.07
            ? -14 * Math.sin((t / 0.07) * (Math.PI / 2))
            : -14 + (goal + 14) * (1 - (1 - (t - 0.07) / 0.93) ** 2.7);
        wheel.style.rotate = `${a}deg`;
        const q = Math.floor(a / 30);
        if (q <= peg) return;
        peg = q;
        if (performance.now() - last < 55) return; // 速いうちは間引く
        last = performance.now();
        buzz(TICK);
        sound('tick');
        if (!calm()) pin.animate([{ rotate: '0deg' }, { rotate: '-30deg' }, { rotate: '0deg' }], 125);
      },
      true,
    );
    if (my !== run) return;
    wheel.style.rotate = `${goal}deg`;
    hurry = false;
    await sleep(260); // 止まってから、ひと呼吸
    if (my !== run) return;
    // 4. 当たった枠だけ残して暗くし、賞が真ん中に飛び出す
    dim.style.background = `conic-gradient(#3b3346b8 ${from}deg, transparent ${from}deg ${from + now[k] * 3.6}deg, #3b3346b8 ${from + now[k] * 3.6}deg)`;
    dim.style.rotate = `${goal}deg`;
    dim.style.opacity = '1';
    won.innerHTML = PRIZE[key].icon;
    prizeEl.innerHTML = `${PRIZE[key].name}<small>${PRIZE[key].note}</small>`;
    spinEl.classList.add(key === 'gold' ? 'is-gold' : 'is-won');
    if (!calm()) {
      won.animate(
        [
          { scale: 0, rotate: '-30deg' },
          { scale: 1.25, rotate: '6deg', offset: 0.6 },
          { scale: 1, rotate: '0deg' },
        ],
        {
          duration: 420,
          easing: 'ease-out',
        },
      );
      prizeEl.animate([{ scale: 0.6, opacity: 0 }, { scale: 1.08, opacity: 1 }, { scale: 1 }], { duration: 320 });
    }
    buzz(key === 'gold' ? CLEAR : [40, 40, 60]);
    sound(key === 'gold' ? 'prizeGold' : 'prize');
    // 結果はここで確定させて保存する
    const was = grid,
      lines = key === 'tidy' ? blockTidy(grid) : [];
    pending = null;
    gauge = 0;
    missed = key === 'gold' ? 0 : missed + 1;
    luck.save('block', missed);
    if (key === 'gold') gold = true;
    if (key === 'small') small = true;
    if (key === 'twice') twice = TWICE;
    if (key === 'guard') guard++;
    grid = blockWipe(grid, lines.flat());
    for (const i of lines.flat()) popping.set(i, { v: was[i] }); // ほうきが通るまでは見せておく
    save();
    await beat(key === 'gold' ? 1300 : 1050);
    if (my !== run) return;
    // 5. 金賞は金色があふれて次の場面へ。ほかの賞は、アイコンが効き目のある場所へ飛んでいく
    if (key === 'gold' && grid.some(Boolean)) return flood(my);
    const target: Pt =
      key === 'tidy' && lines[0].length
        ? cellMid(lines[0][0])
        : key === 'small'
          ? mid(trayEl)
          : key === 'gold'
            ? mid(noteEl)
            : key === 'guard'
              ? mid(comboEl)
              : mid(scoreEl);
    const at = mid(won),
      fly = fx('bk-fly', at, PRIZE[key].icon);
    won.replaceChildren();
    if (!calm())
      void spinEl.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 320, fill: 'forwards' }).finished.then(
        (a) => {
          spinEl.hidden = true;
          a.cancel();
        },
        () => {}, // 新しいゲームになって取り消された
      );
    else spinEl.hidden = true;
    await play(
      fly,
      [
        { transform: 'none' },
        { transform: 'translate(0, -18px) scale(1.1)', offset: 0.25, easing: 'ease-in' },
        { transform: `translate(${target[0] - at[0]}px, ${target[1] - at[1]}px) scale(.45)` },
      ],
      { duration: 520 },
    );
    if (my !== run) return;
    buzz(TAP);
    if (key === 'tidy') await tidy(lines, was, my);
    else if (key === 'twice') {
      drawTop();
      bump(twiceEl, 1.4);
      await sleep(350);
    } else if (key === 'guard') {
      drawTop();
      bump(comboEl, 1.35);
      await sleep(350);
    }
  }
  /** t が 0 → 1 になるまで、毎フレーム step を呼ぶ。skip なら、押されたときに早送りする */
  function tween(ms: number, step: (t: number) => void, skip = false) {
    return new Promise<void>((ok) => {
      if (calm()) {
        step(1);
        return ok();
      }
      const my = run;
      let t = 0,
        prev = performance.now();
      const tick = () => {
        if (my !== run) return ok(); // 新しいゲームになった
        const now = performance.now();
        t = Math.min(1, t + (Math.min(50, now - prev) / ms) * (skip && hurry ? 5 : 1));
        prev = now;
        step(t);
        if (t < 1) requestAnimationFrame(tick);
        else ok();
      };
      requestAnimationFrame(tick);
    });
  }
  /** おそうじ：ほうきが列をなぞり、通ったマスから消えていく */
  async function tidy(lines: number[][], was: number[], my: number) {
    for (const l of lines) {
      if (!l.length) continue;
      const a = cellMid(l[0]),
        b = cellMid(l[l.length - 1]),
        broom = fx('bk-fly', a, PRIZE.tidy.icon),
        ms = 110 + l.length * 55;
      buzz([20, 40, 20, 40, 20]);
      sound('sweep');
      pop(l, was, (i) => 60 + l.indexOf(i) * 55);
      await play(
        broom,
        [
          { transform: 'scale(.6) rotate(-16deg)', opacity: 0 },
          { transform: 'scale(.6) rotate(12deg)', opacity: 1, offset: 0.12 },
          {
            transform: `translate(${(b[0] - a[0]) / 2}px, ${(b[1] - a[1]) / 2}px) scale(.6) rotate(-14deg)`,
            offset: 0.55,
          },
          {
            transform: `translate(${b[0] - a[0]}px, ${b[1] - a[1]}px) scale(.6) rotate(14deg)`,
            opacity: 1,
            offset: 0.9,
          },
          { transform: `translate(${b[0] - a[0]}px, ${b[1] - a[1]}px) scale(.3)`, opacity: 0 },
        ],
        { duration: ms + 160 },
      );
      if (my !== run) return;
    }
    await sleep(220);
  }

  // ── 一掃チャンス ──
  /** 金賞の盤から金色が画面いっぱいに広がり、引いていくとチャンスの画面になっている */
  async function flood(my: number) {
    if (calm()) {
      spinEl.hidden = true;
      return;
    }
    const e = fx('bk-flood', mid(won));
    await e.animate([{ scale: 0 }, { scale: 1 }], {
      duration: 480,
      easing: 'cubic-bezier(.6,0,.8,.6)',
      fill: 'forwards',
    }).finished;
    if (my !== run) return;
    spinEl.hidden = true;
    screen.classList.add('chance');
    void play(e, [{ opacity: 1 }, { opacity: 0 }], { duration: 520, easing: 'ease-out' });
    await sleep(260);
  }
  async function beginChance(my: number) {
    const was = grid,
      s = blockSweep(grid)!;
    grid = blockWipe(grid, s.dust);
    gold = false;
    tray = [...s.pieces];
    chance = { to: s.to, placed: [] };
    save();
    // じゃまなブロックがあれば、先に金の粉になって消える
    const ms = pop(s.dust, was, (i) => 200 + s.dust.indexOf(i) * 70, BLOCK_COLORS[BLOCK_GOLD]);
    drawTop();
    render();
    if (!calm())
      for (const c of cells)
        c.animate([{ filter: 'none' }, { filter: 'brightness(1.25)' }, { filter: 'none' }], {
          duration: 420,
          delay: (((Number(c.dataset.i) % N) + Number(c.dataset.i) / N) | 0) * 35,
        });
    await Promise.all([
      sleep(ms),
      shout('一掃チャンス！<small>金の3つで盤面を空にしよう</small>', cellAt(3.5, 3.2), 'huge gold', 1500),
    ]);
    if (my !== run) return;
    buzz([20, 60, 20, 60, 40]);
    sound('shuffle');
    drawTray();
    drawTop();
    dealIn();
  }
  /** 3つ目を置いた：息をのむ間をおいて、そろった列をまとめて消す */
  async function decide(into: number[]) {
    const my = run,
      placed = chance!.placed,
      size = placed.reduce((s, q) => s + q.p.at.length, 0),
      last = placed[2],
      at: Pt = [last.x + last.p.w / 2 - 0.5, last.y + last.p.h / 2 - 0.5];
    locked = true;
    const lined = blockLines(grid),
      after = blockWipe(grid, lined.flat()),
      swept = after.every((v) => !v);
    // 結果を先に確定させて保存する。外したら、残った金ブロックはただのブロックになる
    const before = grid;
    let n = { lines: 0, ms: 0, clean: false, gain: 0 };
    const settleBoard = () => {
      grid = before;
      n = clearLines(size, at);
      grid = grid.map((v) => (v === BLOCK_GOLD ? 3 : v));
      chance = null;
      if (swept) earn(SWEEP);
      save();
    };
    render();
    drawTray();
    for (const c of into) cells[c].classList.add('filled');
    screen.classList.add('tense');
    buzz([10, 50, 10, 45, 10, 40, 15, 35, 15, 30, 20, 25, 25]);
    sound('tense');
    // 途中で閉じても引き直せないよう、待つ前に「決まったあと」を保存しておく
    saveDecided(after, size, lined.length, swept);
    if (swept) recordCount('block', 'sweeps');
    await sleep(620);
    if (my !== run) return;
    screen.classList.remove('tense');
    settleBoard();
    if (swept) {
      await sleep(n.ms * 0.55);
      if (my !== run) return;
      await celebrate(SWEEP, n.gain);
    } else {
      render();
      drawTop();
      await shout(n.lines ? 'おしい！' : '不発…', cellAt(3.5, n.lines ? 5.5 : 3.5), '', 1000);
    }
    if (my !== run) return;
    await turn(my);
  }
  function saveDecided(after: number[], size: number, n: number, swept: boolean) {
    const gain = (size + n * n * 10 * (n ? combo + 1 : 0)) * (twice ? 2 : 1),
      guarded = !n && combo > 0 && guard > 0;
    store.save('block', {
      grid: after.map((v) => (v === BLOCK_GOLD ? 3 : v)),
      tray: [null, null, null],
      score: score + gain + (swept ? SWEEP : 0),
      combo: n ? combo + 1 : guarded ? combo : 0,
      cleared: n > 0,
      first,
      gauge,
      twice: Math.max(0, twice - 1),
      guard: guarded ? guard - 1 : guard,
      gold,
      small,
      spin: null,
      chance: null,
    } satisfies Save);
  }
  /** 盤面が空になったお祝い：輪が広がり、マスが虹色に波打ち、得点の札が上へ飛んでいく */
  async function celebrate(bonus: number, gain: number) {
    const my = run,
      big = bonus === SWEEP;
    // 「視差効果を減らす」設定では、sleep() 短縮（最大 80ms）で直前の match 余韻が切れないよう
    // celebrate() 自体を待ってから鳴らし、後続のルーレット（shuffle）と順序が逆転・中断するのを防ぐ
    if (calm()) {
      await new Promise<void>((ok) => setTimeout(ok, 240));
      if (my !== run) return;
    }
    buzz(big ? [60, 40, 60, 40, 60, 40, 400] : CLEAR);
    sound(big ? 'clearBig' : 'clear');
    if (!calm()) {
      for (const k of big ? [0, 1, 2] : [0])
        void play(
          fx('bk-ring', cellAt(3.5, 3.5)),
          [
            { scale: 0, opacity: 1 },
            { scale: 1, opacity: 0 },
          ],
          {
            duration: 800,
            delay: k * 170,
            easing: 'cubic-bezier(.1,.6,.3,1)',
          },
        );
      cells.forEach((_, i) => {
        const d = Math.hypot((i % N) - 3.5, ((i / N) | 0) - 3.5);
        for (const k of big ? [0, 1] : [0]) {
          const e = fx('bk-tile', cellMid(i));
          e.style.cssText += `;width:${cs - 3}px;height:${cs - 3}px;background:hsl(${d * 55 + k * 180} 85% 66%)`;
          void play(
            e,
            [
              { scale: 0, opacity: 1 },
              { scale: 1.12, opacity: 1, offset: 0.4 },
              { scale: 0, opacity: 0 },
            ],
            { duration: 460, delay: 60 + d * 70 + k * 420, easing: 'ease-out' },
          );
        }
      });
      if (big) {
        el.animate(
          [
            { translate: '0' },
            { translate: '-7px 4px' },
            { translate: '7px -5px' },
            { translate: '-4px 3px' },
            { translate: '0' },
          ],
          { duration: 420 },
        );
        for (const i of [9, 14, 27, 36, 49, 54]) burst(cellMid(i), BLOCK_COLORS[BLOCK_GOLD], 5);
      }
    }
    await sleep(180);
    if (my !== run) return;
    await pay(
      `${big ? '一掃！！' : '全消し！'}<small>+${bonus + gain}</small>`,
      cellAt(3.5, 3.2),
      big ? 'huge rainbow' : 'huge',
      big ? 1150 : 700,
    );
    await sleep(250);
  }

  // ── 操作（つまむとブロックは指の上に浮き、指より少し速く動く。盤面の端まで届きやすくする） ──
  let drag: {
    i: number;
    p: BlockPiece;
    id: number;
    x0: number;
    y0: number;
    at: Pt;
    to: [number, number] | null;
    el: HTMLElement;
  } | null = null;
  const LIFT = 50,
    FAST = 1.15,
    SNAP = 0.85; // このマス数より近ければ吸いつく
  function grab(i: number, p: BlockPiece, e: PointerEvent, zoom: number) {
    const box = fx('bk-drag', [0, 0]),
      body = blockPieceEl(p, cs);
    box.append(body);
    drag = { i, p, id: e.pointerId, x0: e.clientX, y0: e.clientY, at: [0, 0], to: null, el: box };
    buzz(TICK);
    sound('tap');
    if (!calm())
      body.animate(
        [
          { translate: `0 ${LIFT + (p.h * cs) / 2}px`, scale: zoom },
          { translate: '0', scale: 1 },
        ],
        { duration: 140, easing: 'cubic-bezier(.2,.8,.3,1)' },
      );
    drawTray();
    move(e);
  }
  function move(e: PointerEvent) {
    const d = drag!,
      o = origin(),
      left = d.x0 + (e.clientX - d.x0) * FAST - (d.p.w * cs) / 2,
      top = d.y0 + (e.clientY - d.y0) * FAST - d.p.h * cs - LIFT;
    d.at = [left, top];
    d.el.style.transform = `translate(${left}px, ${top}px)`;
    const fxx = (left - o.left) / cs,
      fyy = (top - o.top) / cs;
    let to: [number, number] | null = null,
      near = SNAP;
    for (const y of [Math.floor(fyy), Math.ceil(fyy)])
      for (const x of [Math.floor(fxx), Math.ceil(fxx)]) {
        const far = Math.hypot(x - fxx, y - fyy);
        if (far < near && blockFits(grid, d.p, x, y)) {
          near = far;
          to = [x, y];
        }
      }
    if (String(to) === String(d.to)) return;
    d.to = to;
    if (to) buzz(TICK);
    render();
  }
  function drop(e: PointerEvent) {
    if (!drag || drag.id !== e.pointerId) return;
    const { i, p, to, at, el: box } = drag;
    drag = null;
    if (to && e.type === 'pointerup') {
      box.remove();
      const o = origin();
      return put(i, to[0], to[1], [at[0] - o.left - to[0] * cs, at[1] - o.top - to[1] * cs]);
    }
    // 置けない所で離した：手元へすっと戻る
    render();
    drawTray();
    const home = slots[i].firstElementChild as HTMLElement | null;
    if (calm() || !home) return box.remove();
    const [x, y] = mid(slots[i]),
      k = tcs / cs;
    home.style.visibility = 'hidden';
    void box
      .animate(
        [
          { transform: `translate(${at[0]}px, ${at[1]}px)` },
          { transform: `translate(${x - (p.w * cs) / 2}px, ${y - (p.h * cs) / 2}px) scale(${k})` },
        ],
        { duration: 190, easing: 'cubic-bezier(.3,.7,.3,1)', fill: 'forwards' },
      )
      .finished.catch(() => {})
      .then(() => {
        box.remove();
        home.style.visibility = '';
      });
    box.style.transformOrigin = `${(p.w * cs) / 2}px ${(p.h * cs) / 2}px`;
  }
  slots.forEach((s, i) => {
    s.onpointerdown = (e) => {
      const p = tray[i];
      if (over || locked || drag || !p || e.button !== 0) return;
      s.setPointerCapture(e.pointerId);
      grab(i, p, e, tcs / cs);
    };
  });
  // チャンス中は、盤面に置いた金ブロックをつまみ直せる（盤面の外で離すと手元に戻る）
  el.onpointerdown = (e) => {
    if (!chance || over || locked || drag || e.button !== 0) return;
    const o = origin(),
      x = Math.floor((e.clientX - o.left) / cs),
      y = Math.floor((e.clientY - o.top) / cs);
    if (x < 0 || y < 0 || x >= N || y >= N) return; // 盤面の余白
    const k = chance.placed.findIndex((q) => blockCells(q.p, q.x, q.y).includes(y * N + x));
    if (k < 0) return;
    const [q] = chance.placed.splice(k, 1);
    grid = blockWipe(grid, blockCells(q.p, q.x, q.y));
    tray[q.i] = q.p;
    save();
    drawTop();
    el.setPointerCapture(e.pointerId);
    grab(q.i, q.p, e, 1);
    render();
  };
  screen.addEventListener('pointermove', (e) => {
    if (drag?.id === e.pointerId) move(e);
  });
  screen.addEventListener('pointerup', drop);
  screen.addEventListener('pointercancel', drop);
  screen.oncontextmenu = (e) => e.preventDefault();

  const renew = () => {
    if (!score || over) return start();
    popup(`いまのゲーム（${score}点）をやめて、最初から始めます`, [['やめる'], ['最初から始める', start, 'primary']]);
  };
  showBest();
  return { start, resume, layout, renew, sync: showBest };
})();
