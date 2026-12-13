import bombUrl from '../assets/bomb.png';
import boomUrl from '../assets/boom.png';
import { rnd, range, distGenerate } from '../gen.ts';
import { makeItems } from '../items.ts';
import { praise, result, goHome, confirmNew, $, div, buzz, flash, TICK, TAP, THUD, store, streak, tryResume, must, CLEAR, type Game } from '../ui.ts';

// ── BOMB BOOM BANG（各行・列・色に爆弾を1つ。縦横は爆風の通り道、斜めも含めた隣は誘爆するので置けない） ──
// やわらかめの10色。色の系統がかぶらないように並べてある
export const DIST_COLORS = ['#f7a39a', '#f6d57a', '#9fd6a0', '#8fbcf0', '#c3a8ec', '#f4b0d2', '#86d3c8', '#d1a57e', '#d3e48a', '#bdbdcb'];
export const X_SVG = '<svg viewBox="0 0 24 24"><path d="M7 7l10 10M17 7 7 17"/></svg>'; // 線の端が丸い ×
export const Dist: Game = (() => {
  const el = $('#distBoard');
  const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
  const EMPTY = 0, MARK = 1, PERSON = 2;
  let n = 8, reg: number[] = [], sol: number[] = [], st: number[] = [];
  // ミス：正解でない場所に爆弾を置くと1回。LIVES 回で失敗
  const LIVES = 3;
  let miss = 0, busy = false;
  const wrong = new Set<number>(); // ミスの演出中のマス（爆発の絵を見せてから×にする）
  interface Save { n: number; reg: number[]; sol: number[]; st: number[]; miss?: number }

  const items = makeItems('dist', { hint: 'ヒント' }, () => ['hint']);
  function start() {
    if (streak.get('dist').playing) items.drop();
    streak.abandoned('dist');
    ({ reg, sol } = distGenerate(n));
    reset();
    items.plan();
  }
  const resume = () => tryResume<Save>('dist', d => {
    must(d.reg.length === d.n * d.n && d.st.length === d.n * d.n && d.sol.length === d.n);
    ({ n, reg, sol } = d);
    miss = d.miss ?? 0;
    build(d.st);
  });
  const reset = () => { miss = 0; build(Array(n * n).fill(EMPTY)); enter(); };
  // ── 新しい盤面の波。毎回どれかひとつ。各マスの「波の出どころからの距離」の順にポンと現れる ──
  const WAVE_STEP = 45, WAVE_MS = 550; // style.css の .enter と合わせる（距離1あたりの遅れ・1マスの動き）
  const dist2 = (r: number, c: number, [r2, c2]: number[]) => Math.hypot(r - r2, c - c2);
  const WAVES: ((r: number, c: number) => number)[] = [
    (r, c) => dist2(r, c, [(n - 1) / 2, (n - 1) / 2]), // 真ん中から波紋
    (r, c) => r + c, // 左上から斜めに
    (r, c) => (n - 1 - r) + c, // 左下から斜めに
    r => r * 1.5, // 上から順に（行ごと）
  ];
  // 波を1つ選んで各マスの遅れ（--d）を決め、cls のアニメーションを始める。全部終わるまでの ms を返す
  function wave(cls: string) {
    if (calm()) return 0;
    const f = WAVES[rnd(WAVES.length)];
    let max = 0;
    [...el.children].forEach((d, i) => {
      const v = f(...rc(i) as [number, number]);
      max = Math.max(max, v);
      (d as HTMLElement).style.setProperty('--d', v.toFixed(2));
    });
    el.classList.remove('enter'); void el.offsetWidth; // 続けて呼ばれても最初から動かす
    el.classList.add(cls);
    return max * WAVE_STEP + WAVE_MS;
  }
  function enter() { const ms = wave('enter'); setTimeout(() => el.classList.remove('enter'), ms); }
  function build(state: number[]) {
    st = state; busy = false; wrong.clear();
    for (const b of $('#distSizes').querySelectorAll('button')) b.classList.toggle('on', Number(b.dataset.n) === n);
    el.style.setProperty('--n', String(n));
    el.replaceChildren(...st.map((_, i) => {
      const d = div('cell');
      d.style.setProperty('--c', DIST_COLORS[reg[i]]);
      d.dataset.i = String(i);
      return d;
    }));
    render();
  }
  const rc = (i: number) => [i / n | 0, i % n];
  // 爆弾は置いた瞬間に正解か判定され、違えばミスで×になる。なので盤面に残る爆弾は全部正解の場所にあり、ぶつかり合うことはない
  function render(checkWin = false) { // 揃ったら true
    const people = st.flatMap((v, i) => v === PERSON ? [i] : []);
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
    const left = LIVES - miss, lives = $('#distLives');
    lives.replaceChildren(...range(LIVES).map(k => { const e = document.createElement('i'); e.textContent = '♥'; e.classList.toggle('lost', k >= left); return e; }));
    lives.append(Object.assign(document.createElement('span'), { textContent: left > 0 ? `ミスあと${left}回` : 'ミス' }));
    lives.classList.toggle('last', left === 1);
    const won = people.length === n;
    if (won) store.clear('dist'); else store.save('dist', { n, reg, sol, st, miss } satisfies Save);
    if (checkWin && won) {
      buzz(CLEAR);
      const c = streak.won('dist');
      const got = items.claim();
      const ms = blast(); // 爆弾が順に爆発し、爆風が縦横に走る。結果は最後の爆発が始まったら重ねる
      setTimeout(() => result(true, praise(), ['ぜんぶ BOOM！', `${c}連勝`, got], [['タイトルへ', goHome], ['次の盤面', start, 'primary']]), ms);
    }
    return won;
  }
  const right = (i: number) => sol[i / n | 0] === i % n;
  // クリア：爆弾がひとつずつ爆発し、その行と列に爆風が十字に走る。結果を出すまでの ms を返す
  function blast() {
    if (calm()) return 0;
    const stage = el.parentElement!, s = stage.getBoundingClientRect(), b = el.getBoundingClientRect(), GAP = 130;
    const bombs = range(n * n).filter(i => st[i] === PERSON);
    bombs.forEach((i, k) => setTimeout(() => {
      const cell = el.children[i] as HTMLElement, a = cell.getBoundingClientRect(), cx = a.left + a.width / 2 - s.left, cy = a.top + a.height / 2 - s.top;
      const img = cell.querySelector('img');
      if (img) { img.src = boomUrl; img.animate([{ scale: .6, opacity: 1 }, { scale: 1.5, opacity: 1, offset: .3 }, { scale: 1.2, opacity: 0 }], { duration: 520, easing: 'ease-out', fill: 'forwards' }); }
      for (const h of [true, false]) {
        const f = div('blast');
        f.style.cssText = h
          ? `left:${b.left - s.left}px;width:${b.width}px;top:${cy - a.height * .3}px;height:${a.height * .6}px;transform-origin:${cx - (b.left - s.left)}px 50%`
          : `top:${b.top - s.top}px;height:${b.height}px;left:${cx - a.width * .3}px;width:${a.width * .6}px;transform-origin:50% ${cy - (b.top - s.top)}px;--a:0deg`;
        stage.append(f);
        f.animate([{ transform: h ? 'scaleX(0)' : 'scaleY(0)', opacity: 1 }, { transform: 'none', opacity: 1, offset: .4 }, { transform: h ? 'scaleY(.3)' : 'scaleX(.3)', opacity: 0 }], { duration: 560, easing: 'cubic-bezier(.2, .8, .3, 1)' }).finished.then(() => f.remove());
      }
      stage.animate([{ translate: '0' }, { translate: '0 4px' }, { translate: '-3px -2px' }, { translate: '0' }], { duration: 200 });
    }, k * GAP));
    return (bombs.length - 1) * GAP + 300;
  }
  // ミス：困った顔を少し見せてから×にする（正解でないと分かったマスなので）。ハートがなくなったら失敗
  function mistake(cells: number[]) {
    if (!cells.length) return;
    busy = true; buzz('error');
    for (const i of cells) { st[i] = PERSON; wrong.add(i); }
    render();
    setTimeout(() => {
      for (const i of cells) { st[i] = MARK; wrong.delete(i); }
      miss = Math.min(LIVES, miss + cells.length); busy = false;
      flash($('#distLives'), 'hit');
      render();
      if (miss >= LIVES) fail();
    }, 450);
  }
  function fail() {
    const s = streak.get('dist');
    streak.abandoned('dist'); items.drop(); store.clear('dist');
    busy = true; // 終わった盤面は触れない
    result(false, '失敗…', [`ミスが${LIVES}回`, s.cur ? `${s.cur}連勝でストップ` : ''], [['タイトルへ', goHome], ['新しい盤面', start, 'primary']]);
  }

  function hint() {
    if (busy) return;
    const rows = range(n).filter(r => st[r * n + sol[r]] !== PERSON);
    if (!rows.length || !items.use('hint')) return;
    const r = rows[rnd(rows.length)], j = r * n + sol[r];
    st[j] = PERSON;
    streak.played('dist');
    render(true);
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
    const [r0, c0] = rc(a), [r1, c1] = rc(b), steps = Math.max(Math.abs(r1 - r0), Math.abs(c1 - c0));
    let changed = false;
    for (let k = 0; k <= steps; k++) {
      const i = Math.round(r0 + (r1 - r0) * k / steps) * n + Math.round(c0 + (c1 - c0) * k / steps);
      if (st[i] === from) { st[i] = to; changed = true; }
    }
    return changed;
  }
  el.onpointerdown = e => {
    const i = cellAt(e);
    if (i < 0 || busy) return;
    const erase = st[i] === MARK;
    drag = { start: i, last: i, moved: false, from: erase ? MARK : EMPTY, to: erase ? EMPTY : MARK };
    el.setPointerCapture(e.pointerId);
  };
  el.onpointermove = e => {
    const i = cellAt(e);
    if (!drag || i < 0 || i === drag.last) return;
    drag.moved = true;
    if (paintLine(drag.last, i, drag.from, drag.to)) { buzz(TICK); streak.played('dist'); render(); }
    drag.last = i;
  };
  el.onpointerup = e => {
    if (drag && !drag.moved) {
      const i = drag.start, double = lastTap.i === i && e.timeStamp - lastTap.at < DOUBLE_TAP_MS;
      lastTap = double ? { i: -1, at: 0 } : { i, at: e.timeStamp }; // 3回目は新しい1回目として扱う
      streak.played('dist');
      drag = null;
      if (double && !right(i)) return mistake([i]); // 置いた人をその場で判定
      st[i] = double ? PERSON : st[i] === EMPTY ? MARK : EMPTY;
      if (!render(true)) buzz(st[i] !== PERSON ? TAP : THUD);
    }
    drag = null;
  };
  el.onpointercancel = () => { drag = null; };

  $('#distSizes').append(...[7, 8, 9, 10].map(s => {
    const b = document.createElement('button');
    b.textContent = `${s}×${s}`; b.dataset.n = String(s);
    b.onclick = () => confirmNew('dist', () => { n = s; start(); });
    return b;
  }));
  $('#distLives').onanimationend = e => { if (e.animationName === 'hit') $('#distLives').classList.remove('hit'); }; // 揺れ終わったら、あと1回の脈打ちに戻す
  $('#distHint').onclick = hint;
  $('#distNew').onclick = () => confirmNew('dist', start);
  return { start, resume, layout() {} };
})();
