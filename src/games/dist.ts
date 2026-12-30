import bombUrl from '../assets/bomb.png';
import boomUrl from '../assets/boom.png';
import { DIST_MAX_LV, type DistTier, distGenerate, distLevel, distLevelOf, distRate, range, rnd } from '../gen.ts';
import { makeItems } from '../items.ts';
import { recordClear, recordLevel } from '../stats.ts';
import { makeTutor } from '../tutor.ts';
import {
  $,
  buzz,
  CLEAR,
  confirmNew,
  div,
  flash,
  type Game,
  goHome,
  makeLevel,
  must,
  praise,
  renderLives,
  result,
  sfx,
  showStreaks,
  store,
  streak,
  TAP,
  THUD,
  TICK,
  tryResume,
} from '../ui.ts';

// ── BOMB BOOM BANG（各行・列・色に爆弾を1つ。縦横は爆風の通り道、斜めも含めた隣は誘爆するので置けない） ──
// やわらかめの10色。色の系統がかぶらないように並べてある
export const DIST_COLORS = [
  '#f7a39a',
  '#f6d57a',
  '#9fd6a0',
  '#8fbcf0',
  '#c3a8ec',
  '#f4b0d2',
  '#86d3c8',
  '#d1a57e',
  '#d3e48a',
  '#bdbdcb',
];
export const X_SVG = '<svg viewBox="0 0 24 24"><path d="M7 7l10 10M17 7 7 17"/></svg>'; // 線の端が丸い ×
export const Dist: Game = (() => {
  const el = $('#distBoard');
  const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
  const EMPTY = 0,
    MARK = 1,
    PERSON = 2;
  let n = 8,
    reg: number[] = [],
    sol: number[] = [],
    st: number[] = [];
  // ミス：正解でない場所に爆弾を置くと1回。LIVES 回で失敗
  const LIVES = 3;
  let miss = 0,
    used = false, // この盤面でアイテムを使った
    busy = false,
    curTier: DistTier | null = null;
  const wrong = new Set<number>(); // ミスの演出中のマス（爆発の絵を見せてから×にする）
  interface Save {
    n: number;
    reg: number[];
    sol: number[];
    st: number[];
    miss?: number;
    used?: boolean;
  }

  // レベル：クリアで +1、動かした盤面を捨てたり失敗したりで -1（ほかのゲームと同じ）。レベルで盤面の大きさが決まる
  const DIFF_NAME = ['', 'かんたん', 'ふつう', 'むずかしい', 'じっくり'];
  // 前の版（大きさを選ぶ方式）で遊んでいた人は、遊びかけの盤面の大きさ、なければ前の標準の 8×8 のレベルから
  const old =
    store.load<Save>('dist')?.n ??
    (localStorage.getItem('puzzle-box:seen:dist') || localStorage.getItem('puzzle-box:streak:dist') ? 8 : 0);
  const showDiff = (tier: DistTier) => {
    const tag = $('#distDiff');
    tag.textContent = DIFF_NAME[tier];
    tag.dataset.tier = String(tier);
  };
  const level = makeLevel('dist', DIST_MAX_LV, old ? distLevelOf(old) : 1, (k) =>
    showDiff(curTier ?? distLevel(k).tier),
  );
  const showLv = (tier?: DistTier) => {
    level.show();
    if (tier) showDiff(tier);
  };
  const setLv = level.set;
  const items = makeItems('dist', { hint: 'ヒント' }, () => ['hint']);
  function lose(draw = true) {
    if (!streak.get('dist').playing) return;
    recordLevel('dist', level.get());
    setLv(level.get() - 1, draw);
    streak.abandoned('dist', draw);
    items.drop();
  }
  // ── 練習盤面（初めての人の最初の盤面）。5×5 で、1マスだけの色（左上の段の真ん中）から順に決まっていく ──
  const TUT = {
      n: 5,
      reg: [2, 2, 0, 3, 1, 2, 2, 2, 3, 1, 4, 2, 2, 3, 3, 4, 2, 4, 3, 3, 4, 4, 4, 4, 4],
      sol: [2, 4, 1, 3, 0],
    },
    TUT_ONE = 2;
  const tut = makeTutor(
    'dist',
    'dist',
    {
      start:
        '各行・各列・各色に、爆弾を1つずつ置くパズル。<b>1マスしかない色</b>は、そこに置くしかないね。光ったマスを<b>すばやく2回タップ</b>！',
      placed:
        '爆弾のまわり（ななめも）と、同じ行・列・色には、もう置けないよ。置けないマスは<b>1回タップで×</b>をつけてメモしよう',
      marked: '<b>なぞる</b>と×をまとめてつけられるよ。×でうめていくと、爆弾を置ける場所が見えてくる',
      more: 'その調子！どの行・列・色にも1つずつになるように、残りの爆弾も置こう',
      miss: 'そこには置けないみたい。練習なので、ミスには数えないよ',
    },
    (step) => (step === 'start' ? [el.children[TUT_ONE]] : []),
  );
  // 盤面の進み具合に合わせて説明を進める
  function tutStep() {
    if (!tut.on) return;
    const bombs = st.filter((v) => v === PERSON).length,
      marks = st.filter((v) => v === MARK).length;
    tut.say(bombs >= 2 ? 'more' : bombs && marks ? 'marked' : bombs ? 'placed' : 'start');
  }
  function start() {
    lose();
    curTier = null;
    showLv();
    showStreaks();
    if (level.get() === 1 && tut.eligible()) {
      ({ n, reg, sol } = TUT);
      reset(1);
      items.plan();
      tut.begin('start');
      return;
    }
    tut.end();
    const cfg = distLevel(level.get());
    n = cfg.n;
    ({ reg, sol } = distGenerate(n, cfg.tier));
    reset();
    items.plan();
  }
  const resume = () =>
    tryResume<Save>('dist', (d) => {
      must(d.reg.length === d.n * d.n && d.st.length === d.n * d.n && d.sol.length === d.n);
      ({ n, reg, sol } = d);
      miss = d.miss ?? 0;
      used = d.used !== false; // 以前の版の保存は使ったか分からないので、アイテムなしに数えない
      build(d.st);
      tut.show();
    });
  const reset = (tier?: DistTier) => {
    miss = 0;
    used = false;
    build(Array(n * n).fill(EMPTY), tier);
    enter();
  };
  // ── 新しい盤面の波。毎回どれかひとつ。各マスの「波の出どころからの距離」の順にポンと現れる ──
  const WAVE_STEP = 45,
    WAVE_MS = 550; // style.css の .enter と合わせる（距離1あたりの遅れ・1マスの動き）
  const dist2 = (r: number, c: number, [r2, c2]: number[]) => Math.hypot(r - r2, c - c2);
  const WAVES: ((r: number, c: number) => number)[] = [
    (r, c) => dist2(r, c, [(n - 1) / 2, (n - 1) / 2]), // 真ん中から波紋
    (r, c) => r + c, // 左上から斜めに
    (r, c) => n - 1 - r + c, // 左下から斜めに
    (r) => r * 1.5, // 上から順に（行ごと）
  ];
  // 波を1つ選んで各マスの遅れ（--d）を決め、cls のアニメーションを始める。全部終わるまでの ms を返す
  function wave(cls: string) {
    if (calm()) return 0;
    const f = WAVES[rnd(WAVES.length)];
    let max = 0;
    [...el.children].forEach((d, i) => {
      const v = f(...(rc(i) as [number, number]));
      max = Math.max(max, v);
      (d as HTMLElement).style.setProperty('--d', v.toFixed(2));
    });
    el.classList.remove('enter');
    void el.offsetWidth; // 続けて呼ばれても最初から動かす
    el.classList.add(cls);
    return max * WAVE_STEP + WAVE_MS;
  }
  function enter() {
    const ms = wave('enter');
    setTimeout(() => el.classList.remove('enter'), ms);
  }
  function build(state: number[], tier?: DistTier) {
    st = state;
    busy = false;
    wrong.clear();
    el.style.setProperty('--n', String(n));
    el.replaceChildren(
      ...st.map((_, i) => {
        const d = div('cell');
        d.style.setProperty('--c', DIST_COLORS[reg[i]]);
        d.dataset.i = String(i);
        return d;
      }),
    );
    curTier = tier ?? (tut.on ? 1 : distRate(n, reg)); // 実際に生成された盤面の難易度を覚えてタグに出す
    showLv(curTier);
    render();
  }
  const rc = (i: number) => [(i / n) | 0, i % n];
  // 爆弾は置いた瞬間に正解か判定され、違えばミスで×になる。なので盤面に残る爆弾は全部正解の場所にあり、ぶつかり合うことはない
  function render(checkWin = false) {
    // 揃ったら true
    const people = st.flatMap((v, i) => (v === PERSON ? [i] : []));
    [...el.children].forEach((d, i) => {
      if (st[i] === PERSON) {
        const src = wrong.has(i) ? boomUrl : bombUrl; // ミスの爆弾は誘爆の絵
        if (d.querySelector('img')?.getAttribute('src') !== src) d.innerHTML = `<img src="${src}" alt="">`;
      } else if (st[i] === MARK) {
        if (!d.querySelector('svg')) d.innerHTML = X_SVG;
      } else d.textContent = '';
      d.classList.toggle('x', st[i] === MARK);
      d.classList.toggle('bad', wrong.has(i));
    });
    // ハートと「あと何回ミスできるか」。最後の1回は赤く目立たせる
    renderLives($('#distLives'), LIVES - miss, LIVES);
    const won = people.length === n;
    // 色の進捗表示：色ごとのチップ（爆弾を置いた色は ✓）と完了数
    const done = new Set(people.filter((i) => !wrong.has(i)).map((i) => reg[i]));
    const prog = $('#distProg');
    const chips = range(n).map((g) => {
      const c = div('dp-chip');
      c.style.setProperty('--c', DIST_COLORS[g]);
      c.classList.toggle('done', done.has(g));
      if (done.has(g)) c.innerHTML = '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M3.5 8.5l3 3 6-6.5"/></svg>';
      return c;
    });
    const cnt = Object.assign(document.createElement('span'), {
      className: 'dp-cnt',
      textContent: `${done.size}/${n}`,
    });
    prog.replaceChildren(...chips, cnt);
    prog.setAttribute('aria-label', `爆弾 ${done.size}/${n}`);
    if (won) store.clear('dist');
    else store.save('dist', { n, reg, sol, st, miss, used } satisfies Save);
    if (checkWin && won) {
      tut.end();
      busy = true; // 爆発の間に置き直して、もう一度クリアにならないようにする
      buzz(CLEAR);
      sfx('clear');
      const c = streak.won('dist', false);
      const got = items.claim(false);
      curTier = null;
      setLv(level.get() + 1, false);
      recordClear('dist', { noMiss: miss === 0, noItem: !used, lv: level.get() });
      const ms = blast(); // 爆弾が順に爆発し、爆風が縦横に走る。結果は最後の爆発が始まったら重ねる
      setTimeout(
        () =>
          result(
            true,
            praise(),
            ['ぜんぶ BOOM！', `${c}連勝`, got],
            [
              ['タイトルへ', goHome],
              ['次の盤面', start, 'primary'],
            ],
          ),
        ms,
      );
    }
    return won;
  }
  const right = (i: number) => sol[(i / n) | 0] === i % n;
  // クリア：爆弾がひとつずつ爆発し、その行と列に爆風が十字に走る。結果を出すまでの ms を返す
  function blast() {
    if (calm()) return 0;
    const stage = el.parentElement!,
      s = stage.getBoundingClientRect(),
      b = el.getBoundingClientRect(),
      GAP = 130;
    const bombs = range(n * n).filter((i) => st[i] === PERSON);
    bombs.forEach((i, k) =>
      setTimeout(() => {
        const cell = el.children[i] as HTMLElement,
          a = cell.getBoundingClientRect(),
          cx = a.left + a.width / 2 - s.left,
          cy = a.top + a.height / 2 - s.top;
        const img = cell.querySelector('img');
        if (img) {
          img.src = boomUrl;
          img.animate(
            [
              { scale: 0.6, opacity: 1 },
              { scale: 1.5, opacity: 1, offset: 0.3 },
              { scale: 1.2, opacity: 0 },
            ],
            { duration: 520, easing: 'ease-out', fill: 'forwards' },
          );
        }
        for (const h of [true, false]) {
          const f = div('blast');
          f.style.cssText = h
            ? `left:${b.left - s.left}px;width:${b.width}px;top:${cy - a.height * 0.3}px;height:${a.height * 0.6}px;transform-origin:${cx - (b.left - s.left)}px 50%`
            : `top:${b.top - s.top}px;height:${b.height}px;left:${cx - a.width * 0.3}px;width:${a.width * 0.6}px;transform-origin:50% ${cy - (b.top - s.top)}px;--a:0deg`;
          stage.append(f);
          f.animate(
            [
              { transform: h ? 'scaleX(0)' : 'scaleY(0)', opacity: 1 },
              { transform: 'none', opacity: 1, offset: 0.4 },
              { transform: h ? 'scaleY(.3)' : 'scaleX(.3)', opacity: 0 },
            ],
            { duration: 560, easing: 'cubic-bezier(.2, .8, .3, 1)' },
          ).finished.then(() => f.remove());
        }
        stage.animate([{ translate: '0' }, { translate: '0 4px' }, { translate: '-3px -2px' }, { translate: '0' }], {
          duration: 200,
        });
      }, k * GAP),
    );
    return (bombs.length - 1) * GAP + 300;
  }
  // ミス：困った顔を少し見せてから×にする（正解でないと分かったマスなので）。ハートがなくなったら失敗
  function mistake(cells: number[]) {
    if (!cells.length) return;
    busy = true;
    buzz('error');
    sfx('error');
    for (const i of cells) {
      st[i] = PERSON;
      wrong.add(i);
    }
    render();
    setTimeout(() => {
      for (const i of cells) {
        st[i] = MARK;
        wrong.delete(i);
      }
      busy = false;
      if (tut.on) {
        render();
        return tut.say('miss');
      } // 練習中はミスに数えない
      miss = Math.min(LIVES, miss + cells.length);
      flash($('#distLives'), 'hit');
      render();
      if (miss >= LIVES) fail();
    }, 450);
  }
  function fail() {
    const s = streak.get('dist'),
      was = level.get();
    lose(false);
    store.clear('dist');
    const cur = level.get();
    busy = true; // 終わった盤面は触れない
    const msg = `${s.cur ? `${s.cur}連勝でストップ` : ''}${s.cur && was > cur ? '・' : ''}${was > cur ? `Lv.${cur} に下がります` : ''}`;
    if (!$('#dist').hidden) sfx('lose');
    result(
      false,
      '失敗…',
      [`ミスが${LIVES}回`, msg],
      [
        ['タイトルへ', goHome],
        ['新しい盤面', start, 'primary'],
      ],
    );
  }

  function hint() {
    if (busy) return;
    const rows = range(n).filter((r) => st[r * n + sol[r]] !== PERSON);
    if (!rows.length || !items.use('hint')) return;
    const r = rows[rnd(rows.length)],
      j = r * n + sol[r];
    used = true;
    st[j] = PERSON;
    sfx('tap');
    streak.played('dist');
    if (!render(true)) tutStep();
  }

  // タップ：空 ⇄ ×、人 → 空。同じマスを素早く2回タップで人を置く
  // なぞる：空きマスから始めたら通った空きマスを ×、× から始めたら通った × を空にする（人は変えない）
  const DOUBLE_TAP_MS = 300;
  let drag: { start: number; last: number; moved: boolean; from: number; to: number } | null = null;
  let lastTap = { i: -1, at: 0 };
  const cellAt = (e: PointerEvent) => {
    const c = document.elementFromPoint(e.clientX, e.clientY)?.closest<HTMLElement>('#distBoard .cell');
    return c ? Number(c.dataset.i) : -1;
  };
  // 指が速くて飛ばしたマスも塗るよう、前の位置から一直線に埋める
  function paintLine(a: number, b: number, from: number, to: number) {
    const [r0, c0] = rc(a),
      [r1, c1] = rc(b),
      steps = Math.max(Math.abs(r1 - r0), Math.abs(c1 - c0));
    let changed = false;
    for (let k = 0; k <= steps; k++) {
      const i = Math.round(r0 + ((r1 - r0) * k) / steps) * n + Math.round(c0 + ((c1 - c0) * k) / steps);
      if (st[i] === from) {
        st[i] = to;
        changed = true;
      }
    }
    return changed;
  }
  el.onpointerdown = (e) => {
    const i = cellAt(e);
    if (i < 0 || busy) return;
    const erase = st[i] === MARK;
    drag = { start: i, last: i, moved: false, from: erase ? MARK : EMPTY, to: erase ? EMPTY : MARK };
    el.setPointerCapture(e.pointerId);
  };
  el.onpointermove = (e) => {
    const i = cellAt(e);
    if (!drag || i < 0 || i === drag.last) return;
    drag.moved = true;
    if (paintLine(drag.last, i, drag.from, drag.to)) {
      buzz(TICK);
      streak.played('dist');
      render();
      tutStep();
    }
    drag.last = i;
  };
  el.onpointerup = (e) => {
    if (drag && !drag.moved) {
      const i = drag.start,
        double = lastTap.i === i && e.timeStamp - lastTap.at < DOUBLE_TAP_MS;
      lastTap = double ? { i: -1, at: 0 } : { i, at: e.timeStamp }; // 3回目は新しい1回目として扱う
      streak.played('dist');
      drag = null;
      if (double && !right(i)) return mistake([i]); // 置いた人をその場で判定
      st[i] = double ? PERSON : st[i] === EMPTY ? MARK : EMPTY;
      if (!render(true)) {
        buzz(st[i] !== PERSON ? TAP : THUD);
        sfx(st[i] !== PERSON ? 'tap' : 'place');
        tutStep();
      }
    }
    drag = null;
  };
  el.onpointercancel = () => {
    drag = null;
  };

  const renew = () =>
    confirmNew('dist', start, level.get() > 1 ? `\nLv.${level.get()} → Lv.${level.get() - 1} に下がります` : '');
  $('#distLives').onanimationend = (e) => {
    if (e.animationName === 'hit') $('#distLives').classList.remove('hit');
  }; // 揺れ終わったら、あと1回の脈打ちに戻す
  $('#distHint').onclick = hint;
  return { start, resume, layout() {}, renew, sync: () => showLv() };
})();
