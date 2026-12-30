import { DIRS, PARK_MAX_LV, parkGenerate, type Stick, stickCells, stickPath } from '../gen.ts';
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
  innerSize,
  makeLevel,
  must,
  praise,
  renderLives,
  result,
  sfx,
  sfxAfterResult,
  showStreaks,
  store,
  streak,
  TAP,
  THUD,
  tryResume,
} from '../ui.ts';

// ── ダイナマイト駐車場（矢印の向きへ走らせて、駐車場から全部出す。外に出たダイナマイトは画面の外で爆発する） ──
const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
const ARROW =
  '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 4l9 8-9 8" fill="none" stroke="currentColor" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"/></svg>';
// ダイナマイトの色。置かれた場所で決まる（保存しなくても、再開すると同じ色になる）
const COLORS = ['#e5534b', '#f08c3a', '#e9b324', '#4caf6a', '#26a69a', '#4aa3e8', '#5b6be0', '#9b51e0', '#ef6fa6'];
/** ダイナマイト1本。中身は右向きで描き、向きに合わせて回す（後ろに導火線、前に矢印）。遊び方の図でも使う */
export function stickEl(s: Stick) {
  const e = div('stick');
  const wd = s.wd ?? 1;
  e.classList.toggle('big', wd > 1);
  e.style.cssText = `--x:${s.x};--y:${s.y};--w:${s.dir % 2 ? s.len : wd};--h:${s.dir % 2 ? wd : s.len};--len:${s.len};--wd:${wd};--rot:${[-90, 0, 90, 180][s.dir]}deg;--c:${COLORS[(s.x * 4 + s.y * 7 + s.len + (wd - 1) * 5) % COLORS.length]}`;
  e.innerHTML = `<div class="tnt"><i class="fuse"></i><b>${ARROW}</b></div>`;
  return e;
}
/** 画面の端（x, y）での爆発。光が広がり、画面が揺れる。k は大きさ（太いダイナマイトは大きく、強く揺れる） */
export function edgeBoom(x: number, y: number, shake?: HTMLElement, k = 1) {
  buzz(k > 1 ? [60, 30, 140] : [40, 30, 90]);
  if (calm()) return;
  const b = div('edge-boom');
  b.style.cssText = `left:${Math.min(Math.max(x, 0), innerWidth)}px;top:${Math.min(Math.max(y, 0), innerHeight)}px`;
  document.body.append(b);
  b.animate(
    [
      { scale: 0.2 * k, opacity: 1 },
      { scale: 1.2 * k, opacity: 1, offset: 0.3 },
      { scale: 1.8 * k, opacity: 0 },
    ],
    { duration: 600 * Math.sqrt(k), easing: 'cubic-bezier(.2, .8, .3, 1)' },
  ).finished.then(() => b.remove());
  if (shake)
    clipY(
      shake.animate(
        [
          { translate: '0' },
          { translate: `0 ${6 * k}px` },
          { translate: `${-5 * k}px ${-3 * k}px` },
          { translate: `${4 * k}px ${2 * k}px` },
          { translate: '0' },
        ],
        { duration: 280 * Math.sqrt(k) },
      ).finished,
    );
}
/** p が終わるまで、ページの縦スクロールバーを出さない（style.css の html.clip-y）。
 *  画面ごと揺れる間や、ダイナマイトが画面の下の外まで走る間は、ページが縦にはみ出すため。
 *  いくつも重なったときは、最後の1つが終わるまで外さない */
let clipping = 0;
function clipY(p: Promise<unknown>) {
  clipping++;
  document.documentElement.classList.add('clip-y');
  p.catch(() => {}).finally(() => {
    if (!--clipping) document.documentElement.classList.remove('clip-y');
  });
}

export const Park: Game = (() => {
  const el = $('#parkBoard'),
    screen = $('#park');
  const LIVES = 3; // ぶつかると1回ミス。3回で失敗
  let C = 4,
    R = 5,
    sticks: Stick[] = [],
    els: HTMLElement[] = [],
    miss = 0,
    used = false, // この盤面でアイテムを使った
    flying = 0,
    gen = 0,
    over = false,
    picking = false;
  interface Save {
    C: number;
    R: number;
    sticks: Stick[];
    miss: number;
    used?: boolean;
  }

  // レベル：クリアで +1、動かした盤面を捨てたり失敗したりで -1（雀牌BANG と同じ）
  const level = makeLevel('park', PARK_MAX_LV);
  const setLv = level.set,
    showLv = level.show;
  // お助けアイテム：最初は3個ずつ。連勝が3の倍数になる盤面をクリアすると、順番に1つもらえる
  const items = makeItems('park', { hint: 'ヒント', toss: '放り投げ' }, (turn) => [['hint', 'toss'][turn % 2]]);
  function lose(draw = true) {
    if (!streak.get('park').playing) return;
    recordLevel('park', level.get());
    setLv(level.get() - 1, draw);
    streak.abandoned('park', draw);
    items.drop();
  }

  // ── 練習盤面（初めての人の Lv.1）。4×4 に5本。上向きと下向きはすぐ出られる。ほかは前をあけてから ──
  const TUT: Stick[] = [
    { x: 2, y: 0, len: 3, dir: 0 },
    { x: 3, y: 2, len: 2, dir: 2 }, // すぐ出られる
    { x: 3, y: 0, len: 2, dir: 2 }, // 下の1本が出たら
    { x: 0, y: 1, len: 2, dir: 1 }, // 前の2本が出たら
    { x: 0, y: 3, len: 2, dir: 1 }, // 前が1マスあいているけど、その先でふさがっている
  ];
  const tut = makeTutor(
    'park',
    'park',
    {
      start: 'ダイナマイトをタップすると、<b>矢印の向き</b>に走って、外で爆発するよ。光っているのをタップ！',
      out: '前がふさがっていると、<b>ぶつかってミス</b>になる。前をあけてから走らせよう',
      more: 'その調子！ぜんぶ外に出したらクリア',
      bump: 'ぶつかった！練習なので、ミスには数えないよ。先に前をふさいでいるのを出そう',
    },
    (step) =>
      step === 'start'
        ? els.filter((_, i) => stickPath(sticks[i], sticks, C, R).hit < 0).map((e) => e.querySelector('.tnt')!)
        : [],
  ); // 本体（向きに合わせて回してある）を囲む
  const tutStep = () => {
    if (tut.on) tut.say(sticks.length === TUT.length ? 'start' : sticks.length > 2 ? 'out' : 'more');
  };

  function start() {
    lose();
    showLv();
    showStreaks();
    const practice = level.get() === 1 && tut.eligible();
    if (practice) {
      C = 4;
      R = 4;
      sticks = TUT.map((s) => ({ ...s }));
    } else {
      tut.end();
      ({ C, R, sticks } = parkGenerate(level.get()));
    }
    miss = 0;
    used = false;
    items.plan();
    mount();
    if (practice) tut.begin('start');
    if (!calm())
      els.forEach((e, i) =>
        e.animate(
          [
            { opacity: 0, transform: 'translateY(-30%) scale(1.15)' },
            { opacity: 1, transform: 'none' },
          ],
          { duration: 260, delay: i * 25, easing: 'cubic-bezier(.3, 1.3, .5, 1)', fill: 'backwards' },
        ),
      );
  }
  const resume = () =>
    tryResume<Save>('park', (d) => {
      must(
        Number.isInteger(d.C) &&
          Number.isInteger(d.R) &&
          d.C > 1 &&
          d.R > 1 &&
          d.C <= 12 &&
          d.R <= 16 &&
          Array.isArray(d.sticks) &&
          d.sticks.length > 0,
      );
      const taken = new Set<number>();
      for (const s of d.sticks) {
        must(
          [s.x, s.y, s.len, s.dir].every(Number.isInteger) &&
            s.len >= 2 &&
            s.len <= 4 &&
            s.dir >= 0 &&
            s.dir < 4 &&
            (s.wd === undefined || s.wd === 1 || s.wd === 2),
        );
        for (const [x, y] of stickCells(s)) {
          must(x >= 0 && y >= 0 && x < d.C && y < d.R && !taken.has(y * d.C + x));
          taken.add(y * d.C + x);
        }
      }
      ({ C, R, sticks } = d);
      miss = Math.min(LIVES - 1, d.miss | 0);
      used = d.used !== false; // 以前の版の保存は使ったか分からないので、アイテムなしに数えない
      mount();
      tut.show();
    });
  function mount() {
    gen++;
    flying = 0;
    over = false;
    setPicking(false);
    els = sticks.map((s) => {
      const e = stickEl(s);
      e.onclick = () => tap(els.indexOf(e));
      return e;
    });
    el.replaceChildren(...els);
    lives();
    layout();
    save();
  }
  const save = () => {
    if (!over) store.save('park', { C, R, sticks, miss, used } satisfies Save);
  };
  const lives = () => renderLives($('#parkLives'), LIVES - miss, LIVES);
  function layout() {
    const { w, h } = innerSize(el.parentElement!);
    const cs = Math.floor(Math.min(56, (w - 24) / C, (h - 64 - 24) / R));
    el.style.cssText = `--cs:${cs}px;width:${cs * C}px;height:${cs * R}px`;
  }

  // ── 操作 ──
  function tap(i: number) {
    if (over || i < 0 || els[i].classList.contains('bump')) return;
    if (picking) return toss(i);
    streak.played('park');
    const s = sticks[i],
      e = els[i],
      { hit, gap } = stickPath(s, sticks, C, R),
      [dx, dy] = DIRS[s.dir];
    if (hit < 0) {
      away(i);
      return tutStep();
    }
    // ふさがっている：相手にぶつかるまで進んで、跳ね返って戻る。ミス1回
    const cs = parseFloat(el.style.getPropertyValue('--cs')),
      d = gap * cs + cs * 0.12,
      other = els[hit];
    buzz('error');
    sfx('tap');
    e.classList.add('bump');
    const t = calm() ? 0 : 90 + gap * 50;
    if (!calm())
      e.animate(
        [
          { transform: 'none', easing: 'ease-in' },
          {
            transform: `translate(${dx * d}px, ${dy * d}px)`,
            offset: t / (t + 260),
            easing: 'cubic-bezier(.3, 1.4, .5, 1)',
          },
          { transform: 'none' },
        ],
        { duration: t + 260 },
      );
    const myGen = gen;
    setTimeout(() => {
      if (myGen !== gen || over) return;
      buzz(THUD);
      if (!screen.hidden) sfx('error');
      if (!calm())
        other.animate(
          [
            { transform: 'none' },
            { transform: `translate(${dx * cs * 0.1}px, ${dy * cs * 0.1}px)` },
            { transform: 'none' },
          ],
          { duration: 180 },
        );
      if (tut.on) return tut.say('bump'); // 練習中はミスに数えない
      miss = Math.min(LIVES, miss + 1);
      flash($('#parkLives'), 'hit');
      lives();
      save();
      if (miss >= LIVES) fail();
    }, t);
    setTimeout(() => e.classList.remove('bump'), calm() ? 0 : t + 260);
  }
  // 駐車場から外へ：矢印の向きに画面の外まで走り、画面の端で爆発する
  function away(i: number) {
    const s = sticks[i],
      e = takeOut(i),
      [dx, dy] = DIRS[s.dir],
      r = e.getBoundingClientRect();
    buzz(TAP);
    sfx('tap');
    // 画面の外へ出きるまでの距離
    const dist = [r.bottom + 20, innerWidth - r.left + 20, innerHeight - r.top + 20, r.right + 20][s.dir];
    const ex = [r.left + r.width / 2, innerWidth, r.left + r.width / 2, 0][s.dir],
      ey = [0, r.top + r.height / 2, innerHeight, r.top + r.height / 2][s.dir];
    fly(
      e,
      [{ transform: 'none' }, { transform: `translate(${dx * dist}px, ${dy * dist}px)` }],
      { duration: Math.max(280, Math.sqrt(dist) * 22), easing: 'cubic-bezier(.5, 0, .9, .6)' },
      ex,
      ey,
    );
  }
  // 放り投げ：持ち上げて、回りながら画面の上へ放り投げる。上の端で爆発する
  function toss(i: number) {
    if (!items.use('toss')) return setPicking(false);
    used = true;
    setPicking(false);
    streak.played('park');
    const e = takeOut(i),
      r = e.getBoundingClientRect(),
      up = r.bottom + 40,
      side = (innerWidth / 2 - r.left - r.width / 2) * 0.6;
    buzz(TAP);
    sfx('tap');
    fly(
      e,
      [
        { transform: 'none' },
        { transform: 'translateY(-12%) scale(1.15)', offset: 0.25 },
        { transform: `translate(${side * 0.5}px, ${-up * 0.45}px) rotate(200deg) scale(1.1)`, offset: 0.6 },
        { transform: `translate(${side}px, ${-up}px) rotate(420deg) scale(.9)` },
      ],
      { duration: 760, easing: 'ease-in' },
      r.left + r.width / 2 + side,
      0,
    );
    tutStep();
  }
  // 盤面から抜く（以後は触れない。爆発まで飛んでいる要素だけが残る）
  function takeOut(i: number) {
    const e = els[i];
    sticks.splice(i, 1);
    els.splice(i, 1);
    e.classList.remove('hint', 'tut-spot');
    e.classList.add('lit');
    e.onclick = null;
    save();
    return e;
  }
  function fly(e: HTMLElement, keys: Keyframe[], opts: KeyframeAnimationOptions, ex: number, ey: number) {
    const myGen = gen;
    flying++;
    const done = () => {
      e.remove();
      if (myGen !== gen) return; // 前の盤面で飛んでいた分は、今の盤面の演出・判定に影響させない
      const big = e.classList.contains('big');
      edgeBoom(ex, ey, screen, big ? 1.7 : 1);
      if (!screen.hidden) sfx('boom', { scale: big ? 2 : 1 });
      flying = Math.max(0, flying - 1);
      if (!over && !sticks.length && !flying) win();
    };
    if (calm()) return done();
    const run = e.animate(keys, { ...opts, fill: 'forwards' }).finished;
    clipY(run);
    run.then(done);
  }
  function win() {
    tut.end();
    over = true;
    store.clear('park');
    buzz(CLEAR);
    const c = streak.won('park', false),
      got = items.claim(false);
    setLv(level.get() + 1, false);
    recordClear('park', { noMiss: miss === 0, noItem: !used, lv: level.get() });
    setTimeout(
      () => {
        const delayClear = calm();
        if (!delayClear && !screen.hidden) sfx('clear');
        result(
          true,
          praise(),
          ['ぜんぶ爆破！', `${c}連勝`, got],
          [
            ['タイトルへ', goHome],
            ['次の盤面', start, 'primary'],
          ],
        );
        // 「視差効果を減らす」設定で、直前の boom が即カットされないよう clear 音だけ少し遅らせる
        if (delayClear) sfxAfterResult(screen, 'clear', 320);
      },
      calm() ? 0 : 450,
    );
  }
  function fail() {
    const s = streak.get('park'),
      was = level.get();
    lose(false);
    over = true;
    store.clear('park');
    setPicking(false);
    const cur = level.get();
    const msg = `${s.cur ? `${s.cur}連勝でストップ` : ''}${s.cur && was > cur ? '・' : ''}${was > cur ? `Lv.${cur} に下がります` : ''}`;
    setTimeout(
      () => {
        const delayLose = calm();
        if (!delayLose && !screen.hidden) sfx('lose');
        result(
          false,
          '失敗…',
          [`ミスが${LIVES}回`, msg],
          [
            ['タイトルへ', goHome],
            ['新しい盤面', start, 'primary'],
          ],
        );
        // 「視差効果を減らす」設定で、直前の error が即カットされないよう lose 音だけ少し遅らせる
        if (delayLose) sfxAfterResult(screen, 'lose', 300);
      },
      calm() ? 0 : 400,
    );
  }

  // ── アイテム ──
  function hint() {
    if (over || els.some((e) => e.classList.contains('hint'))) return;
    const i = sticks.findIndex((s) => stickPath(s, sticks, C, R).hit < 0);
    if (i < 0 || !items.use('hint')) return;
    used = true;
    save(); // 盤面は変わらないので、ここで残す
    setPicking(false);
    sfx('tap');
    els[i].classList.add('hint');
  }
  function setPicking(on: boolean) {
    picking = on;
    screen.classList.toggle('picking', on);
    $('#parkToss').classList.toggle('on', on);
  }

  $('#parkHint').onclick = hint;
  $('#parkToss').onclick = () => {
    if (over || items.count('toss') <= 0) return;
    setPicking(!picking);
  };
  const renew = () =>
    confirmNew('park', start, level.get() > 1 ? `\nLv.${level.get()} → Lv.${level.get() - 1} に下がります` : '');
  return { start, resume, layout, renew, sync: showLv };
})();
