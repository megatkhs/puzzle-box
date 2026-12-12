import smileUrl from '../assets/face-smile.png';
import closeUrl from '../assets/face-close.png';
import { rnd, range, distGenerate } from '../gen.ts';
import { makeItems } from '../items.ts';
import { praise, result, goHome, confirmNew, $, div, buzz, flash, TICK, TAP, THUD, store, streak, tryResume, must, CLEAR, type Game } from '../ui.ts';

// ── ソーシャルディスタンス（各行・列・色に1人、斜めも隣接禁止） ──
// やわらかめの10色。色の系統がかぶらないように並べてある
export const DIST_COLORS = ['#f7a39a', '#f6d57a', '#9fd6a0', '#8fbcf0', '#c3a8ec', '#f4b0d2', '#86d3c8', '#d1a57e', '#d3e48a', '#bdbdcb'];
export const X_SVG = '<svg viewBox="0 0 24 24"><path d="M7 7l10 10M17 7 7 17"/></svg>'; // 線の端が丸い ×
export const Dist: Game = (() => {
  const el = $('#distBoard');
  const EMPTY = 0, MARK = 1, PERSON = 2;
  let n = 8, reg: number[] = [], sol: number[] = [], st: number[] = [];
  // ミス：正解でない場所に人を置くと1回。LIVES 回で失敗
  const LIVES = 3;
  let miss = 0, busy = false;
  const wrong = new Set<number>(); // ミスの演出中のマス（困った顔を見せてから×にする）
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
  // ── クリアの波。毎回どれかひとつ。各マスの「波の出どころからの距離」の順に跳ねる ──
  const WAVE_STEP = 45, WAVE_MS = 550; // style.css の .wave と合わせる（距離1あたりの遅れ・1マスの動き）
  const dist2 = (r: number, c: number, [r2, c2]: number[]) => Math.hypot(r - r2, c - c2);
  const WAVES: ((r: number, c: number, faces: number[][]) => number)[] = [
    (r, c, f) => Math.min(...f.map(p => dist2(r, c, p))), // みんなの顔から波紋
    (r, c) => dist2(r, c, [(n - 1) / 2, (n - 1) / 2]), // 真ん中から波紋
    (r, c) => r + c, // 左上から斜めに
    (r, c) => (n - 1 - r) + c, // 左下から斜めに
    r => r * 1.5, // 上から順に（行ごと）
  ];
  // 波を1つ選んで各マスの遅れ（--d）を決め、cls のアニメーションを始める。全部終わるまでの ms を返す
  function wave(cls = 'wave', from = 0) {
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return 0;
    const faces = range(n * n).filter(i => st[i] === PERSON).map(rc);
    const f = WAVES[from + rnd(WAVES.length - from)];
    let max = 0;
    [...el.children].forEach((d, i) => {
      const v = f(...rc(i) as [number, number], faces);
      max = Math.max(max, v);
      (d as HTMLElement).style.setProperty('--d', v.toFixed(2));
    });
    el.classList.remove('wave', 'enter'); void el.offsetWidth; // 続けて呼ばれても最初から動かす
    el.classList.add(cls);
    return max * WAVE_STEP + WAVE_MS;
  }
  // 新しい盤面：マスが波の順にポンと現れる（顔の波紋は顔がないので使わない）
  function enter() { const ms = wave('enter', 1); setTimeout(() => el.classList.remove('enter'), ms); }
  function build(state: number[]) {
    st = state; busy = false; wrong.clear();
    el.classList.remove('wave');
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
  const clash = (a: number, b: number) => {
    const [ra, ca] = rc(a), [rb, cb] = rc(b);
    return ra === rb || ca === cb || reg[a] === reg[b] || (Math.abs(ra - rb) < 2 && Math.abs(ca - cb) < 2);
  };
  function render(checkWin = false) { // 揃ったら true
    const people = st.flatMap((v, i) => v === PERSON ? [i] : []), bad = new Set<number>();
    for (const a of people) for (const b of people) if (a < b && clash(a, b)) bad.add(a).add(b);
    [...el.children].forEach((d, i) => {
      if (st[i] === PERSON) {
        const src = bad.has(i) || wrong.has(i) ? closeUrl : smileUrl; // ルール違反・ミスの人は焦った顔
        if (d.querySelector('img')?.getAttribute('src') !== src) d.innerHTML = `<img src="${src}" alt="">`;
      } else if (st[i] === MARK) {
        if (!d.querySelector('svg')) d.innerHTML = X_SVG;
      } else d.textContent = '';
      d.classList.toggle('x', st[i] === MARK);
      d.classList.toggle('bad', bad.has(i) || wrong.has(i));
    });
    // ハートと「あと何回ミスできるか」。最後の1回は赤く目立たせる
    const left = LIVES - miss, lives = $('#distLives');
    lives.replaceChildren(...range(LIVES).map(k => { const e = document.createElement('i'); e.textContent = '♥'; e.classList.toggle('lost', k >= left); return e; }));
    lives.append(Object.assign(document.createElement('span'), { textContent: left > 0 ? `ミスあと${left}回` : 'ミス' }));
    lives.classList.toggle('last', left === 1);
    const won = people.length === n && !bad.size;
    if (won) store.clear('dist'); else store.save('dist', { n, reg, sol, st, miss } satisfies Save);
    if (checkWin && won) {
      buzz(CLEAR);
      const c = streak.won('dist');
      const got = items.claim();
      wave(); // 盤面が波打つ。結果は波が動き出してすぐ重ねる（波は裏で最後まで続く）
      setTimeout(() => result(true, praise(), ['みんな距離を保てた！', `${c}連勝`, got], [['タイトルへ', goHome], ['次の盤面', start, 'primary']]), 250);
    }
    return won;
  }
  const right = (i: number) => sol[i / n | 0] === i % n;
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
    st.forEach((v, k) => { if (v === PERSON && clash(k, j)) st[k] = EMPTY; });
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
      if (!render(true)) buzz(st[i] !== PERSON ? TAP : el.children[i].classList.contains('bad') ? 'error' : THUD);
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
