import { ballGenerate, ballCanMove, ballDone, ballAnyMove, topRun, BALL_CAP, BALL_MAX_LV, BALL_COLORS, type Tubes } from '../gen.ts';
import { makeItems } from '../items.ts';
import { praise, result, goHome, confirmNew, $, div, buzz, flash, TAP, THUD, CLEAR, store, streak, tryResume, must, kv, innerSize, type Game } from '../ui.ts';

// ── ボール仕分けパズルくん通（フラスコの中のボールを、同じ色どうしにまとめる） ──
// 色ごとに違う模様を入れて、色が似ていても見分けられるようにする（白で描く。viewBox 0 0 24 24）
export const BALL_COLOR = ['#e5534b', '#f08c3a', '#f2c43d', '#4caf6a', '#26a69a', '#4aa3e8', '#3d5bd9', '#9b51e0', '#ef6fa6', '#9b6a43', '#8a8a96'];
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
  t.forEach((c, i) => { const b = ballEl(c); b.style.setProperty('--i', String(i)); f.append(b); });
  f.classList.toggle('done', t.length === BALL_CAP && t.every(c => c === t[0]));
  return f;
}

type Move = [from: number, to: number, n: number];
export const Ball: Game = (() => {
  const el = $('#ballBoard'), screen = $('#ball');
  const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
  let tubes: Tubes = [], hist: Move[] = [], sel = -1, busy = false, picking = false;
  interface Save { tubes: Tubes; hist: Move[] }

  // レベル：クリアで +1、1手でも動かした盤面を捨てたら -1（雀牌BANG と同じ）
  const levels = kv('puzzle-box:level:');
  let lv = 1;
  function setLv(n: number) {
    lv = Math.min(Math.max(Math.round(n) || 1, 1), BALL_MAX_LV);
    levels.save('ball', lv);
    for (const e of document.querySelectorAll('[data-level=ball]')) e.textContent = `Lv.${lv}`;
  }
  setLv(levels.load<number>('ball') ?? 1);

  // お助けアイテム：最初は3個ずつ。連勝が3の倍数になる盤面をクリアすると、順番に1つもらえる
  const NAMES = ['undo', 'tube', 'erase'];
  const items = makeItems('ball', { undo: '1手戻す', tube: 'フラスコ追加', erase: '色を消す' }, turn => [NAMES[turn % NAMES.length]]);
  function lose() {
    if (!streak.get('ball').playing) return;
    setLv(lv - 1); streak.abandoned('ball'); items.drop();
  }

  function start() {
    lose();
    tubes = ballGenerate(lv); hist = [];
    items.plan();
    mount();
    deal();
  }
  const resume = () => tryResume<Save>('ball', d => {
    must(Array.isArray(d.tubes) && d.tubes.every(t => Array.isArray(t) && t.length <= BALL_CAP && t.every(c => Number.isInteger(c) && c >= 0 && c < BALL_COLORS)));
    const per = new Map<number, number>(); for (const c of d.tubes.flat()) per.set(c, (per.get(c) ?? 0) + 1);
    must([...per.values()].every(n => n === BALL_CAP));
    tubes = d.tubes; hist = Array.isArray(d.hist) ? d.hist : [];
    mount();
    check(); // 詰んだまま閉じていたら同じ画面にする
  });
  function mount() { sel = -1; busy = false; setPicking(false); screen.classList.remove('full'); render(); layout(); }
  const save = () => store.save('ball', { tubes, hist } satisfies Save);

  // ── 描く ──
  function render() {
    el.replaceChildren(...tubes.map((t, i) => {
      const f = flaskEl(t);
      f.dataset.i = String(i);
      f.onclick = () => tap(i);
      if (i === sel) {
        // 選んだフラスコは、上に続く同じ色のボールをフラスコの口の上まで持ち上げる
        f.classList.add('sel');
        const run = topRun(t);
        [...f.children].slice(t.length - run).forEach(b => (b as HTMLElement).style.setProperty('--up', String(BALL_CAP - t.length + .7)));
      }
      return f;
    }));
    $('#ballUndo').toggleAttribute('data-idle', !hist.length); // 戻す手がない（詰みの間に光らせない）
    save();
  }
  // 画面の大きさに合わせて、ボールの大きさとフラスコの並び（1段か2段）を決める
  function layout() {
    if (!tubes.length) return;
    const { w, h } = innerSize(el.parentElement!);
    // 1〜3段のうち、ボールが一番大きくなる並べ方を選ぶ。フラスコ1本の幅は ボール+10px、すき間はボールの 0.45 倍。高さはボール4個＋口の上に持ち上げる分
    let best = { d: 0, per: tubes.length };
    for (let rows = 1; rows <= 3; rows++) {
      const per = Math.ceil(tubes.length / rows);
      const d = Math.min(54, (w - 4 - 10 * per) / (per * 1.45 - .45), (h - 16) / (rows * (BALL_CAP + 1.7) + (rows - 1) * .4));
      if (d > best.d) best = { d, per };
    }
    const { d, per } = best;
    el.style.cssText = `--d:${d.toFixed(1)}px;width:${Math.ceil(per * (d + 10) + (per - 1) * d * .45 + 1)}px`; // 1段に per 本ちょうど並ぶ幅
  }

  // ── 操作 ──
  function tap(i: number) {
    if (busy) return;
    if (picking) return erase(i);
    if (screen.classList.contains('full')) return;
    if (sel < 0) { if (tubes[i].length) { sel = i; buzz(TAP); render(); } return; }
    if (sel === i) { sel = -1; render(); return; }
    const n = ballCanMove(tubes, sel, i);
    if (!n) {
      // 動かせない：行き先を揺らして、選び直す（そのフラスコにボールがあればそれを選ぶ）
      buzz('error'); flash(el.children[i] as HTMLElement, 'no');
      sel = tubes[i].length ? i : -1; render();
      return;
    }
    move(sel, i, n, true);
  }
  // from の上 n 個を to へ。ボールは持ち上がった位置から、行き先の口の上を通って落ちる
  function move(from: number, to: number, n: number, record: boolean) {
    const fromRects = [...el.children[from].children].slice(-n).map(b => b.getBoundingClientRect());
    tubes[to].push(...tubes[from].splice(tubes[from].length - n));
    if (record) { hist.push([from, to, n]); streak.played('ball'); }
    sel = -1; render();
    const dest = el.children[to] as HTMLElement, moved = [...dest.children].slice(-n) as HTMLElement[];
    const top = dest.getBoundingClientRect().top;
    if (!calm()) moved.forEach((b, k) => {
      const r = b.getBoundingClientRect(), a = fromRects[k];
      const over = top - r.height * (1.2 + (n - 1 - k)) - r.top; // 行き先の口の上（まとめて動くときは縦に並んだまま）
      b.animate([
        { transform: `translate(${a.left - r.left}px, ${a.top - r.top}px)` },
        { transform: `translate(0, ${over}px)`, offset: .55 },
        { transform: 'none' },
      ], { duration: 340, easing: 'ease-in-out' });
    });
    busy = true;
    setTimeout(() => {
      busy = false;
      const t = tubes[to];
      if (record && t.length === BALL_CAP && t.every(c => c === t[0])) { buzz(THUD); if (!calm()) dest.animate([{ transform: 'none' }, { transform: 'translateY(-8%) scale(1.04)' }, { transform: 'none' }], { duration: 300, easing: 'cubic-bezier(.3, 1.6, .5, 1)' }); }
      else buzz(TAP);
      check();
    }, calm() ? 0 : 340);
  }
  // 揃ったか・詰んだかを見る
  function check() {
    if (ballDone(tubes)) return win();
    if (ballAnyMove(tubes)) { screen.classList.remove('full'); return; }
    // 詰み：アイテムが残っていれば、盤面を暗くしてアイテムだけ押せるようにする（雀牌BANG の満杯と同じ）
    if (items.count('undo') > 0 && hist.length || items.count('tube') > 0 || items.count('erase') > 0) { buzz('error'); screen.classList.add('full'); }
    else defeat();
  }
  function win() {
    store.clear('ball'); buzz(CLEAR);
    const c = streak.won('ball'), up = lv < BALL_MAX_LV, got = items.claim();
    setLv(lv + 1);
    if (!calm()) [...el.children].forEach((f, i) => f.animate([{ transform: 'none' }, { transform: 'translateY(-14%)', offset: .35 }, { transform: 'none' }], { duration: 500, delay: i * 60, easing: 'cubic-bezier(.3, .7, .4, 1)' }));
    setTimeout(() => result(true, praise(), [`${c}連勝`, up ? `Lv.${lv} へ` : '', got], [['タイトルへ', goHome], ['次の盤面', start, 'primary']]), calm() ? 0 : 600);
  }
  function defeat() {
    const s = streak.get('ball'), was = lv;
    lose(); store.clear('ball');
    const msg = !s.playing ? '' : `${s.cur ? `${s.cur}連勝でストップ` : ''}${s.cur && was > lv ? '・' : ''}${was > lv ? `Lv.${lv} に下がります` : ''}`;
    result(false, '失敗…', ['もう動かせません', msg], [['タイトルへ', goHome], ['新しい盤面', start, 'primary']]);
  }
  // 新しい盤面：ボールが上から落ちてきて、下から順に積もる
  function deal() {
    if (calm()) return;
    [...el.children].forEach((f, i) => [...f.children].forEach((b, k) => b.animate(
      [{ opacity: 0, transform: 'translateY(-160%)' }, { opacity: 1, transform: 'none' }],
      { duration: 300, delay: i * 50 + k * 70, easing: 'cubic-bezier(.3, 1.3, .5, 1)', fill: 'backwards' })));
  }

  // ── アイテム ──
  function undo() {
    if (busy || !hist.length || !items.use('undo')) return;
    const [from, to, n] = hist.pop()!;
    setPicking(false);
    move(to, from, n, false);
  }
  function addTube() {
    if (busy || !items.use('tube')) return;
    setPicking(false); sel = -1;
    tubes.push([]); render(); layout();
    if (!calm()) el.lastElementChild!.animate([{ opacity: 0, transform: 'translateY(30%) scale(.8)' }, { opacity: 1, transform: 'none' }], { duration: 300, easing: 'cubic-bezier(.3, 1.4, .5, 1)' });
    check();
  }
  // 色を消す：押してから、消したい色のボールが一番上にあるフラスコをタップ。その色のボールが全部はじけて消える（取り消しはできない）
  function setPicking(on: boolean) { picking = on; screen.classList.toggle('picking', on); $('#ballErase').classList.toggle('on', on); }
  function erase(i: number) {
    const t = tubes[i];
    if (!t.length) return;
    const c = t[t.length - 1];
    if (!items.use('erase')) return setPicking(false);
    setPicking(false); sel = -1; busy = true;
    const pops = [...el.querySelectorAll<HTMLElement>(`.ball[data-c="${c}"]`)];
    buzz([30, 30, 60]);
    if (!calm()) pops.forEach((b, k) => b.animate([{ transform: 'none', opacity: 1 }, { transform: 'scale(1.5)', opacity: 0 }], { duration: 280, delay: k * 50, easing: 'ease-out', fill: 'forwards' }));
    setTimeout(() => {
      tubes = tubes.map(t => t.filter(x => x !== c)); hist = []; streak.played('ball');
      busy = false; render(); check();
    }, calm() ? 0 : 280 + pops.length * 50);
  }

  $('#ballUndo').onclick = undo;
  $('#ballTube').onclick = addTube;
  $('#ballErase').onclick = () => { if (busy || items.count('erase') <= 0) return; sel = -1; render(); setPicking(!picking); };
  $('#ballNew').onclick = () => screen.classList.contains('full') && !picking ? defeat() : confirmNew('ball', start, lv > 1 ? `\nLv.${lv} → Lv.${lv - 1} に下がります` : '');
  return { start, resume, layout };
})();
