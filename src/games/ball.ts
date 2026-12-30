import {
  BALL_CAP,
  BALL_COLORS,
  BALL_EMPTY,
  BALL_MAX_LV,
  ballAnyMove,
  ballCanMove,
  ballColors,
  ballDone,
  ballGenerate,
  ballHopeless,
  ballKey,
  ballSolve,
  range,
  type Tubes,
  topRun,
} from '../gen.ts';
import { makeItems } from '../items.ts';
import { recordClear } from '../stats.ts';
import { makeTutor } from '../tutor.ts';
import {
  $,
  buzz,
  CLEAR,
  div,
  flash,
  type Game,
  go,
  goHome,
  innerSize,
  kv,
  must,
  popup,
  praise,
  result,
  sfx,
  sfxAfterResult,
  store,
  TAP,
  THUD,
  tryResume,
} from '../ui.ts';

// ── ボムスコ（フラスコの中のボールを、同じ色どうしにまとめる） ──
// 色ごとに違う模様を入れて、色が似ていても見分けられるようにする（白で描く。viewBox 0 0 24 24）
export const BALL_COLOR = [
  '#e5534b',
  '#f08c3a',
  '#f2c43d',
  '#4caf6a',
  '#26a69a',
  '#4aa3e8',
  '#3d5bd9',
  '#9b51e0',
  '#ef6fa6',
  '#9b6a43',
  '#8a8a96',
];
const MARK = [
  '<circle cx="12" cy="12" r="6"/>',
  '<path d="M12 3l2.6 5.6 6.1.7-4.5 4.2 1.2 6L12 16.6 6.6 19.5l1.2-6-4.5-4.2 6.1-.7z"/>',
  '<path d="M12 4l8 15H4z"/>',
  '<rect x="5" y="5" width="14" height="14" rx="2"/>',
  '<path d="M12 3l8 9-8 9-8-9z"/>',
  '<path d="M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.6-7 10-7 10z"/>',
  '<path d="M9 4h6v5h5v6h-5v5H9v-5H4V9h5z"/>',
  '<path d="M15 3a9 9 0 1 0 6 15A8 8 0 0 1 15 3z"/>',
  '<path d="M12 3c4 5 6 8 6 11a6 6 0 0 1-12 0c0-3 2-6 6-11z"/>',
  '<path fill-rule="evenodd" d="M12 5a7 7 0 1 1 0 14a7 7 0 1 1 0-14zm0 3.5a3.5 3.5 0 1 0 0 7a3.5 3.5 0 1 0 0-7z"/>',
  '<path d="M13 2L4 14h6l-1 8 9-12h-6z"/>',
];
if (BALL_COLOR.length !== BALL_COLORS || MARK.length !== BALL_COLORS) throw new Error('色と模様の数が合わない');
/** ボール1個（色 c）。遊び方の図でも使う */
export function ballEl(c: number) {
  const b = div('ball');
  b.style.setProperty('--c', BALL_COLOR[c]);
  b.dataset.c = String(c);
  b.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true">${MARK[c]}</svg>`;
  return b;
}
/** フラスコ1本（中身は下から順の色）。遊び方の図でも使う */
export function flaskEl(t: number[]) {
  const f = div('flask');
  t.forEach((c, i) => {
    const b = ballEl(c);
    b.style.setProperty('--i', String(i));
    f.append(b);
  });
  f.classList.toggle('done', t.length === BALL_CAP && t.every((c) => c === t[0])); // そろった：導火線に火がつく
  return f;
}
const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
/** そろったフラスコの爆発（演出だけ。消すのは呼び出し側）。導火線が燃えてから、ボールが飛び散り、フラスコがはじける */
export async function boomFx(f: HTMLElement, onBurst?: () => void) {
  if (calm()) {
    onBurst?.();
    return;
  }
  f.classList.add('done');
  await f.animate(
    [
      { translate: '0' },
      { translate: '-1.5px 0' },
      { translate: '1.5px -1px' },
      { translate: '-1px 1px' },
      { translate: '0' },
    ],
    { duration: 110, iterations: 4 },
  ).finished;
  onBurst?.();
  const d = f.getBoundingClientRect().width;
  const burst = div('boom');
  f.append(burst);
  burst.animate(
    [
      { scale: 0.2, opacity: 1 },
      { scale: 1.7, opacity: 1, offset: 0.35 },
      { scale: 2.6, opacity: 0 },
    ],
    { duration: 560, easing: 'cubic-bezier(.2, .8, .3, 1)', fill: 'forwards' },
  );
  f.parentElement?.animate(
    [
      { translate: '0' },
      { translate: '0 5px' },
      { translate: '-4px -3px' },
      { translate: '3px 2px' },
      { translate: '0' },
    ],
    { duration: 260 },
  ); // 盤面ごと揺れる
  [...f.querySelectorAll('.ball')].forEach((b, k) => {
    const dx = (Math.random() - 0.5) * d * 3,
      dy = -d * (0.6 + Math.random() * 1.6) + k * 4;
    b.animate(
      [
        { transform: 'none', opacity: 1 },
        { transform: `translate(${dx}px, ${dy}px) rotate(${(Math.random() - 0.5) * 540}deg) scale(.4)`, opacity: 0 },
      ],
      { duration: 480, easing: 'cubic-bezier(.2, .7, .4, 1)', fill: 'forwards' },
    );
  });
  f.classList.add('gone'); // ガラスだけ消える（飛び散るボールと光は残す）
  await new Promise((r) => setTimeout(r, 480));
}
/** 並び（el の子）を mutate で組み替え、removed 番目が抜けたぶん、残りがなめらかに詰まる */
export function reflow(el: HTMLElement, removed: number, mutate: () => void) {
  const before = [...el.children].map((c) => c.getBoundingClientRect());
  mutate();
  if (calm()) return;
  [...el.children].forEach((c, j) => {
    const a = before[j < removed ? j : j + 1],
      b = c.getBoundingClientRect();
    if (!a) return;
    c.animate(
      [
        {
          transform: `translate(${a.left + a.width / 2 - b.left - b.width / 2}px, ${a.top + a.height / 2 - b.top - b.height / 2}px) scale(${a.width / b.width})`,
        },
        { transform: 'none' },
      ],
      { duration: 320, easing: 'cubic-bezier(.3, .8, .4, 1)' },
    );
  });
}

type Move = [from: number, to: number, n: number];
interface Step {
  t: Tubes;
  m: Move;
} // 動かす前の盤面と、その手（爆発で消えたフラスコも1手戻すで戻せるように、盤面ごと残す）
/** 難易度の名前（空のフラスコの数は BALL_EMPTY）。ゲキムズは、そのレベルをむずかしいでクリアすると選べる */
export const DIFF_NAME = ['かんたん', 'ふつう', 'むずかしい', 'ゲキムズ'];
const HARD = 2,
  GEKI = 3;
export const Ball: Game & { map(): void } = (() => {
  const el = $('#ballBoard'),
    screen = $('#ball');
  let tubes: Tubes = [],
    hist: Step[] = [],
    sel = -1,
    busy = false,
    picking = false,
    warned = false,
    used = false; // used：この盤面でアイテムを使った
  // 爆発中のフラスコ（中身の配列 → 要素）。爆発の間も盤面は触れるので、描き直しても同じ要素を使い続け、消えるまで中身は tubes に残す
  const booming = new Map<number[], HTMLElement>();
  const full = (t: number[]) => t.length === BALL_CAP && t.every((c) => c === t[0]);
  interface Save {
    tubes: Tubes;
    hist: Step[];
    lv: number;
    diff: number;
    used: boolean;
    first: Tubes;
  } // first：最初の盤面（最初からやり直す用）
  let first: Tubes = [];

  // レベル（1〜20）× 難易度。マップで選ぶ。どの難易度でもクリアすると次のレベルが開く
  // marks[`${lv}:${diff}`]：1 クリア、2 アイテムを使わずにクリア
  interface Progress {
    open: number;
    marks: Record<string, number>;
    lv: number;
    diff: number;
  }
  const progress = kv('puzzle-box:map:');
  const okLv = (n: unknown) => Number.isInteger(n) && (n as number) >= 1 && (n as number) <= BALL_MAX_LV;
  const okDiff = (n: unknown) => Number.isInteger(n) && (n as number) >= 0 && (n as number) < DIFF_NAME.length;
  const p0 = progress.load<Partial<Progress>>('ball') ?? {};
  const old = kv('puzzle-box:level:').load<number>('ball'); // 以前の版のレベルまでは開いている
  const prog: Progress = {
    open: okLv(p0.open) ? p0.open! : okLv(old) ? old! : 1,
    marks: Object.fromEntries(Object.entries(p0.marks ?? {}).filter(([, v]) => v === 1 || v === 2)),
    lv: okLv(p0.lv) ? p0.lv! : 1,
    diff: okDiff(p0.diff) ? p0.diff! : 1,
  };
  let { lv, diff } = prog;
  const mark = (l: number, d: number) => prog.marks[`${l}:${d}`] ?? 0;
  const canPlay = (l: number, d: number) => l <= prog.open && (d !== GEKI || mark(l, HARD) > 0);
  function saveProg() {
    progress.save('ball', prog);
    for (const e of document.querySelectorAll('[data-level=ball]')) e.textContent = `Lv.${lv}`;
    const tag = $('#ballDiff');
    tag.textContent = DIFF_NAME[diff];
    tag.dataset.tier = String(diff === GEKI ? 5 : diff + 1);
  }
  saveProg();
  // マップで選んだレベル・難易度で始める
  function pick(l: number, d: number) {
    lv = prog.lv = l;
    diff = prog.diff = d;
    saveProg();
    start();
  }

  // お助けアイテム：盤面ごとに1回ずつ使える（持ち越さない）。1手戻すはアイテムではなく何度でも使える
  const ALLOW = { rewind: 1, tube: 1, erase: 1 };
  const items = makeItems('ball', { rewind: '巻き戻し', tube: 'フラスコ追加', erase: '色を消す' }, () => []);
  const use = (k: string) => items.use(k) && (used = true); // 使うと、クリアの印がアイテムなしにならない

  // ── 練習盤面（初めての人の Lv.1）。2色・4本。赤の上の橙を空きへ移すと、赤と橙が順にそろう ──
  const TUT: Tubes = [[0, 0, 0, 1], [1, 1, 1, 0], [], []];
  const tut = makeTutor(
    'ball',
    'ball',
    {
      start:
        'フラスコをタップして選び、別のフラスコをタップすると、<b>上のボール</b>が移るよ。光っているフラスコを選んでみよう',
      picked: '移せるのは、<b>同じ色のボールの上</b>か、<b>空のフラスコ</b>だけ。移したいフラスコをタップ！',
      moved: '<b>同じ色を4つ</b>そろえると、爆発して消えるよ',
      boom: 'その調子！ぜんぶ爆発させたらクリア',
      no: 'そこには移せないよ。同じ色の上か、空のフラスコへ',
    },
    (step) => (step === 'start' && tubes.length ? [el.children[0]] : []),
  );
  function tutStep() {
    if (!tut.on) return;
    const left = new Set(tubes.filter((t) => !booming.has(t)).flat()).size;
    tut.say(left < 2 ? 'boom' : hist.length ? 'moved' : sel >= 0 ? 'picked' : 'start');
  }
  function start() {
    if (lv === 1 && tut.eligible() && !Object.keys(prog.marks).length) {
      first = TUT.map((t) => [...t]);
      restart();
      tut.begin('start');
      return;
    }
    tut.end();
    first = ballGenerate(lv, BALL_EMPTY[diff]);
    restart();
  }
  // 最初から：同じ盤面を、アイテムも配り直してやり直す
  function restart() {
    tubes = first.map((t) => [...t]);
    hist = [];
    used = false;
    items.refill(ALLOW);
    mount();
    deal();
  }
  // 保存された盤面として正しいか（色ごとにちょうど BALL_CAP 個）
  function valid(ts: unknown): ts is Tubes {
    if (
      !Array.isArray(ts) ||
      !ts.every(
        (t) =>
          Array.isArray(t) && t.length <= BALL_CAP && t.every((c) => Number.isInteger(c) && c >= 0 && c < BALL_COLORS),
      )
    )
      return false;
    const per = new Map<number, number>();
    for (const c of (ts as Tubes).flat()) per.set(c, (per.get(c) ?? 0) + 1);
    return [...per.values()].every((n) => n === BALL_CAP);
  }
  const resume = () =>
    tryResume<Save>('ball', (d) => {
      must(valid(d.tubes));
      tubes = d.tubes;
      hist = Array.isArray(d.hist) && d.hist.every((h) => Array.isArray(h?.t) && Array.isArray(h?.m)) ? d.hist : [];
      if (okLv(d.lv) && okDiff(d.diff)) {
        lv = prog.lv = d.lv;
        diff = prog.diff = d.diff;
        saveProg();
      } // マップも遊んでいる難易度にする。以前の版の保存にはないので、今の選択のまま
      used = d.used === true;
      first = valid(d.first) ? d.first : tubes.map((t) => [...t]); // 以前の版の保存にはないので、今の盤面を最初にする
      mount();
      check(); // 詰んだまま閉じていたら同じ画面にする
    });
  function mount() {
    sel = -1;
    busy = false;
    warned = false;
    booming.clear();
    setPicking(false);
    screen.classList.remove('full', 'hopeless');
    render();
    layout();
  }
  const save = () => store.save('ball', { tubes, hist, lv, diff, used, first } satisfies Save);

  // ── 描く ──
  function render() {
    el.replaceChildren(
      ...tubes.map((t, i) => {
        const f = booming.get(t) ?? flaskEl(t);
        f.dataset.i = String(i);
        f.onclick = () => tap(i);
        if (i === sel && !booming.has(t)) {
          // 選んだフラスコは、上に続く同じ色のボールをフラスコの口の上まで持ち上げる
          f.classList.add('sel');
          const run = topRun(t);
          [...f.children]
            .slice(t.length - run)
            .forEach((b) => (b as HTMLElement).style.setProperty('--up', String(BALL_CAP - t.length + 0.7)));
        }
        return f;
      }),
    );
    $<HTMLButtonElement>('#ballUndo').disabled = !hist.length;
    $('#ballRewind').toggleAttribute('data-idle', !hist.length); // 戻す記録がなければ、巻き戻しに変わらない
    save();
    tutStep(); // フラスコを描き直したので、説明と光らせるフラスコも付け直す
  }
  // 画面の大きさに合わせて、ボールの大きさとフラスコの並び（1段か2段）を決める
  function layout() {
    if (!tubes.length) return;
    const { w, h } = innerSize(el.parentElement!);
    // 1〜3段のうち、ボールが一番大きくなる並べ方を選ぶ。フラスコ1本の幅は ボール+10px、すき間はボールの 0.45 倍。高さはボール4個＋口の上に持ち上げる分
    let best = { d: 0, per: tubes.length };
    for (let rows = 1; rows <= 3; rows++) {
      const per = Math.ceil(tubes.length / rows);
      const d = Math.min(
        54,
        (w - 4 - 10 * per) / (per * 1.45 - 0.45),
        (h - 16) / (rows * (BALL_CAP + 1.7) + (rows - 1) * 0.4),
      );
      if (d > best.d) best = { d, per };
    }
    const { d, per } = best;
    el.style.cssText = `--d:${d.toFixed(1)}px;width:${Math.ceil(per * (d + 10) + (per - 1) * d * 0.45 + 1)}px`; // 1段に per 本ちょうど並ぶ幅
  }

  // ── 操作 ──
  function tap(i: number) {
    if (busy || booming.has(tubes[i])) return;
    if (picking) return erase(i);
    if (screen.classList.contains('full')) return;
    if (sel < 0) {
      if (tubes[i].length) {
        sel = i;
        buzz(TAP);
        sfx('tap');
        render();
      }
      return;
    }
    if (sel === i) {
      sel = -1;
      render();
      return;
    }
    const n = ballCanMove(tubes, sel, i);
    if (!n) {
      // 動かせない：行き先を揺らして、選び直す（そのフラスコにボールがあればそれを選ぶ）
      buzz('error');
      sfx('error');
      flash(el.children[i] as HTMLElement, 'no');
      sel = tubes[i].length ? i : -1;
      render();
      tut.say('no');
      return;
    }
    move(sel, i, n, true);
  }
  // from の上 n 個を to へ。ボールは持ち上がった位置から、行き先の口の上を通って落ちる
  function move(from: number, to: number, n: number, record: boolean) {
    const fromRects = [...el.children[from].children].slice(-n).map((b) => b.getBoundingClientRect());
    if (record) hist.push({ t: tubes.map((t) => [...t]), m: [from, to, n] });
    tubes[to].push(...tubes[from].splice(tubes[from].length - n));
    sel = -1;
    render();
    const dest = el.children[to] as HTMLElement,
      moved = [...dest.children].slice(-n) as HTMLElement[];
    const top = dest.getBoundingClientRect().top;
    if (!calm())
      moved.forEach((b, k) => {
        const r = b.getBoundingClientRect(),
          a = fromRects[k];
        const over = top - r.height * (1.2 + (n - 1 - k)) - r.top; // 行き先の口の上（まとめて動くときは縦に並んだまま）
        b.animate(
          [
            { transform: `translate(${a.left - r.left}px, ${a.top - r.top}px)` },
            { transform: `translate(0, ${over}px)`, offset: 0.55 },
            { transform: 'none' },
          ],
          { duration: 340, easing: 'ease-in-out' },
        );
      });
    busy = true;
    setTimeout(
      () => {
        busy = false;
        buzz(TAP);
        if (!screen.hidden) sfx('tap');
        check();
      },
      calm() ? 0 : 340,
    );
  }
  // 揃ったか・詰んだかを見る。そろったフラスコは爆発して消え、ボールがなくなればクリア
  function check() {
    for (const t of tubes) if (full(t) && !booming.has(t)) void explode(t);
    if (booming.size) return; // クリア・詰みは、爆発が終わってから見る
    if (ballDone(tubes)) return win();
    if (ballAnyMove(tubes)) {
      // 手はあるが、もうそろえられない：取り上げず（ロックせず）、前と同じ並びに戻ってきたら（ぐるぐる回り始めたら）そっと知らせる
      const k = ballKey(tubes);
      warned = (warned || hist.some((h) => ballKey(h.t) === k)) && ballHopeless(tubes);
      screen.classList.remove('full');
      screen.classList.toggle('hopeless', warned);
      return;
    }
    screen.classList.remove('hopeless');
    // 詰み：アイテムが残っていれば、盤面を暗くしてアイテムだけ押せるようにする（雀牌BANG の満杯と同じ）
    if (hist.length || items.count('tube') > 0 || items.count('erase') > 0) {
      buzz('error');
      if (!screen.hidden) sfx('error');
      screen.classList.add('full');
    } else defeat();
  }
  async function explode(t: number[]) {
    const f = el.children[tubes.indexOf(t)] as HTMLElement;
    booming.set(t, f);
    buzz(THUD);
    await boomFx(f, () => {
      if (booming.get(t) === f && !screen.hidden) sfx('boom', { scale: 1 });
    });
    if (booming.get(t) !== f) return; // 爆発の間に盤面を捨てた
    booming.delete(t);
    const k = tubes.indexOf(t);
    buzz([40, 30, 90]);
    // 爆発の間に動かした手の記録からも、このフラスコを抜く（1手戻したときに、爆発したはずのフラスコが出てこないように）
    for (const h of hist)
      if (h.t.length === tubes.length && full(h.t[k])) {
        h.t.splice(k, 1);
        h.m = h.m.map((x, j) => (j < 2 && x > k ? x - 1 : x)) as Move;
      }
    if (sel > k) sel--;
    reflow(el, k, () => {
      tubes.splice(k, 1);
      render();
      layout();
    });
    check();
  }
  function win() {
    const practice = tut.on;
    tut.end();
    busy = true; // 結果が出る前にアイテムを使って、もう一度クリアにならないようにする
    store.clear('ball');
    buzz(CLEAR);
    const delayClear = calm();
    if (!delayClear && !screen.hidden) sfx('clear');
    // 練習盤面（2色）のクリアは「かんたん」として記録し、ゲキムズ解放判定には使わない
    const recDiff = practice ? 0 : diff;
    // クリアの印を付け、次のレベルを開く。むずかしいで初めてクリアすると、そのレベルのゲキムズが出る
    const geki = !practice && diff === HARD && !mark(lv, HARD),
      opened = lv === prog.open && lv < BALL_MAX_LV;
    prog.marks[`${lv}:${recDiff}`] = Math.max(mark(lv, recDiff), used ? 1 : 2);
    if (opened) prog.open++;
    saveProg();
    recordClear('ball', { noItem: !used });
    const next = lv + 1,
      nextDiff = canPlay(next, diff) ? diff : HARD; // ゲキムズが出ていないレベルへは、むずかしいで進む
    if (!calm())
      [...el.children].forEach((f, i) =>
        f.animate([{ transform: 'none' }, { transform: 'translateY(-14%)', offset: 0.35 }, { transform: 'none' }], {
          duration: 500,
          delay: i * 60,
          easing: 'cubic-bezier(.3, .7, .4, 1)',
        }),
      );
    setTimeout(
      () => {
        result(
          true,
          praise(),
          [
            `Lv.${lv} ${DIFF_NAME[recDiff]}${used ? '' : '　👑 アイテムなし'}`,
            opened ? `Lv.${next} が開きました` : '',
            geki ? `Lv.${lv} のゲキムズが出ました` : '',
          ],
          lv < BALL_MAX_LV
            ? [
                ['マップへ', goHome],
                ['もう一度', start],
                [`Lv.${next} へ`, () => pick(next, nextDiff), 'primary'],
              ]
            : [
                ['マップへ', goHome],
                ['もう一度', start, 'primary'],
              ],
        );
        // 「視差効果を減らす」設定で、直前の boom / pop が即カットされないよう clear 音だけ少し遅らせる
        if (delayClear) sfxAfterResult(screen, 'clear', 320);
      },
      calm() ? 0 : 600,
    );
  }
  function defeat() {
    store.clear('ball');
    const delayLose = calm();
    if (!delayLose && !screen.hidden) sfx('lose');
    result(
      false,
      '失敗…',
      ['もう動かせません'],
      [
        ['マップへ', goHome],
        ['最初から', restart],
        ['新しい盤面', start, 'primary'],
      ],
    );
    // 「視差効果を減らす」設定で、直前の boom / pop が即カットされないよう lose 音だけ少し遅らせる
    if (delayLose) sfxAfterResult(screen, 'lose', 320);
  }
  // 新しい盤面：ボールが上から落ちてきて、下から順に積もる
  function deal() {
    if (calm()) return;
    [...el.children].forEach((f, i) =>
      [...f.children].forEach((b, k) =>
        b.animate(
          [
            { opacity: 0, transform: 'translateY(-160%)' },
            { opacity: 1, transform: 'none' },
          ],
          { duration: 300, delay: i * 50 + k * 70, easing: 'cubic-bezier(.3, 1.3, .5, 1)', fill: 'backwards' },
        ),
      ),
    );
  }

  // ── アイテム ──
  function undo() {
    if (busy || booming.size || !hist.length) return; // 戻すのは爆発が終わってから
    const {
      t,
      m: [from, to, n],
    } = hist.pop()!;
    setPicking(false);
    if (t.length === tubes.length) return move(to, from, n, false);
    restore(t, [to]); // 爆発したフラスコごと戻す
  }
  // 巻き戻し：もう動かせない・もうそろえられないみたい、と出ている間だけ。解けなくなった手の直前まで一気に戻す
  function rewind() {
    if (busy || booming.size || !hist.length || !screen.matches('.full, .hopeless') || !use('rewind')) return;
    setPicking(false);
    let { t } = hist.pop()!;
    while (hist.length && ballSolve(t) === null) ({ t } = hist.pop()!);
    restore(t, range(t.length));
  }
  // 盤面ごと戻す：flasks 番目のフラスコが元の場所にふくらんで戻る
  function restore(t: Tubes, flasks: number[]) {
    tubes = t;
    sel = -1;
    render();
    layout();
    buzz(TAP);
    sfx('tap');
    if (!calm())
      for (const i of flasks)
        el.children[i].animate(
          [
            { scale: 0.3, opacity: 0 },
            { scale: 1, opacity: 1 },
          ],
          { duration: 300, easing: 'cubic-bezier(.3, 1.4, .5, 1)' },
        );
    check();
  }
  function addTube() {
    if (busy || booming.size || !use('tube')) return;
    setPicking(false);
    sel = -1;
    tubes.push([]);
    sfx('tap');
    for (const h of hist) h.t.push([]); // 1手戻しても、足したフラスコは残す
    render();
    layout();
    if (!calm())
      el.lastElementChild!.animate(
        [
          { opacity: 0, transform: 'translateY(30%) scale(.8)' },
          { opacity: 1, transform: 'none' },
        ],
        { duration: 300, easing: 'cubic-bezier(.3, 1.4, .5, 1)' },
      );
    check();
  }
  // 色を消す：押してから、消したい色のボールが一番上にあるフラスコをタップ。その色のボールが全部はじけて消える（取り消しはできない）
  function setPicking(on: boolean) {
    picking = on;
    screen.classList.toggle('picking', on);
    $('#ballErase').classList.toggle('on', on);
  }
  function erase(i: number) {
    const t = tubes[i];
    if (!t.length) return;
    const c = t[t.length - 1];
    if (!use('erase')) return setPicking(false);
    setPicking(false);
    sel = -1;
    busy = true;
    const pops = [...el.querySelectorAll<HTMLElement>(`.ball[data-c="${c}"]`)];
    buzz([30, 30, 60]);
    sfx('pop');
    if (!calm())
      pops.forEach((b, k) =>
        b.animate(
          [
            { transform: 'none', opacity: 1 },
            { transform: 'scale(1.5)', opacity: 0 },
          ],
          { duration: 280, delay: k * 50, easing: 'ease-out', fill: 'forwards' },
        ),
      );
    setTimeout(
      () => {
        tubes = tubes.map((t) => t.filter((x) => x !== c));
        hist = [];
        busy = false;
        render();
        check();
      },
      calm() ? 0 : 280 + pops.length * 50,
    );
  }

  $('#ballUndo').onclick = undo;
  $('#ballRewind').onclick = rewind;
  $('#ballTube').onclick = addTube;
  $('#ballErase').onclick = () => {
    if (busy || booming.size || items.count('erase') <= 0) return;
    sel = -1;
    render();
    setPicking(!picking);
  };
  const renew = () =>
    screen.classList.contains('full') && !picking
      ? defeat()
      : hist.length
        ? popup('いまの盤面を捨てて、新しい盤面にします', [['やめる'], ['新しい盤面にする', start, 'primary']])
        : start();
  $('#ballNew').onclick = defeat;

  // ── マップ：Lv.1〜20 を蛇行する道でつないで並べる（4列×5段）。上で難易度を切り替える ──
  const COLS = 4,
    ROWS = BALL_MAX_LV / COLS;
  const cell = (i: number) => {
    const r = Math.floor(i / COLS),
      c = r % 2 ? COLS - 1 - (i % COLS) : i % COLS;
    return { r, c };
  };
  function map() {
    // 難易度：ゲキムズは、どれかのレベルをむずかしいでクリアしてから出る
    const shown = DIFF_NAME.flatMap((name, d) =>
      d !== GEKI || range(BALL_MAX_LV).some((i) => canPlay(i + 1, GEKI)) ? [{ name, d }] : [],
    );
    if (!shown.some((s) => s.d === prog.diff)) prog.diff = HARD;
    $('#ballDiffs').replaceChildren(
      ...shown.map(({ name, d }) => {
        const b = document.createElement('button');
        b.textContent = name;
        b.classList.toggle('on', d === prog.diff);
        b.onclick = () => {
          prog.diff = d;
          progress.save('ball', prog);
          map();
        };
        return b;
      }),
    );
    const s = store.load<Save>('ball'),
      cont = $('#ballContinue');
    cont.hidden = !s;
    if (s) {
      cont.textContent = `つづきから　Lv.${s.lv ?? lv} ${DIFF_NAME[s.diff ?? diff]}`;
      cont.onclick = () => go('ball');
    }
    const line = range(BALL_MAX_LV)
      .map((i) => {
        const { r, c } = cell(i);
        return `${c + 0.5},${r + 0.5}`;
      })
      .join(' ');
    const svg = `<svg viewBox="0 0 ${COLS} ${ROWS}" preserveAspectRatio="none" aria-hidden="true"><polyline points="${line}"/></svg>`;
    $('#ballMap').innerHTML = svg;
    const goal = range(BALL_MAX_LV)
      .map((i) => i + 1)
      .find((l) => canPlay(l, prog.diff) && !mark(l, prog.diff)); // 次に遊ぶレベル
    $('#ballMap').append(
      ...range(BALL_MAX_LV).map((i) => {
        const l = i + 1,
          d = prog.diff,
          { r, c } = cell(i),
          m = mark(l, d),
          b = document.createElement('button');
        b.className = 'node';
        b.dataset.lv = String(l);
        b.style.gridArea = `${r + 1} / ${c + 1}`;
        b.classList.toggle('locked', !canPlay(l, d));
        b.classList.toggle('next', l === goal);
        b.innerHTML = `<b>${l}</b><small>${ballColors(l)}色</small>${m ? `<span class="mark">${m === 2 ? '👑' : '✓'}</span>` : ''}`;
        b.setAttribute(
          'aria-label',
          `Lv.${l}${canPlay(l, d) ? '' : '（まだ遊べない）'}${m === 2 ? '・アイテムなしでクリア' : m ? '・クリア' : ''}`,
        );
        b.onclick = () => {
          if (!canPlay(l, d)) {
            buzz('error');
            sfx('error');
            flash(b, 'no');
            return;
          }
          const begin = () => {
            pick(l, d);
            go('ball');
          };
          // 遊びかけ（1手でも動かした盤面）を捨てるときだけ確かめる
          if (s?.hist?.length)
            popup(
              `遊びかけの盤面（Lv.${s.lv ?? lv} ${DIFF_NAME[s.diff ?? diff]}）を捨てて、Lv.${l} ${DIFF_NAME[d]}を始めます`,
              [['やめる'], ['始める', begin, 'primary']],
            );
          else begin();
        };
        return b;
      }),
    );
  }
  return { start, resume, layout, map, renew, restart };
})();
