import { stickEl } from '../games/park.ts';
import { DIRS, type Stick } from '../gen.ts';
import { ITEM_ICON } from '../ui.ts';
import { finger, h, itemBtn, type Page, scene } from './common.ts';

// ダイナマイト駐車場の部品：小さな駐車場・図の外まで走って端で爆発・ぶつかって戻る
const CS = 34;
const lot = (C: number, R: number, ss: Stick[]) => {
  const l = h('lot');
  l.style.cssText = `--cs:${CS}px;width:${C * CS}px;height:${R * CS}px`;
  const es = ss.map((s) => stickEl(s));
  l.append(...es);
  return { l, es };
};
function boomAt(root: HTMLElement, x: number, y: number) {
  const b = h('edge-boom demo-boom');
  b.style.cssText = `left:${x}px;top:${y}px`;
  root.append(b);
  b.animate(
    [
      { scale: 0.2, opacity: 1 },
      { scale: 1.2, opacity: 1, offset: 0.3 },
      { scale: 1.8, opacity: 0 },
    ],
    { duration: 600, easing: 'cubic-bezier(.2, .8, .3, 1)', fill: 'forwards' },
  );
}
async function runOut(root: HTMLElement, e: HTMLElement, dir: number, keys?: Keyframe[]) {
  const r = root.getBoundingClientRect(),
    a = e.getBoundingClientRect(),
    [dx, dy] = DIRS[dir];
  const dist = [a.bottom - r.top + 10, r.right - a.left + 10, r.bottom - a.top + 10, a.right - r.left + 10][dir];
  const cx = a.left - r.left + a.width / 2,
    cy = a.top - r.top + a.height / 2;
  e.classList.add('lit');
  await e.animate(keys ?? [{ transform: 'none' }, { transform: `translate(${dx * dist}px, ${dy * dist}px)` }], {
    duration: keys ? 760 : 420,
    easing: keys ? 'ease-in' : 'cubic-bezier(.5, 0, .9, .6)',
    fill: 'forwards',
  }).finished;
  boomAt(root, [cx, r.width, cx, 0][dir], [0, cy, r.height, cy][dir]);
}
const bump = (e: HTMLElement, dir: number, gap: number) => {
  const [dx, dy] = DIRS[dir],
    d = gap * CS + CS * 0.12;
  return e.animate(
    [
      { transform: 'none', easing: 'ease-in' },
      { transform: `translate(${dx * d}px, ${dy * d}px)`, offset: 0.35, easing: 'cubic-bezier(.3, 1.4, .5, 1)' },
      { transform: 'none' },
    ],
    { duration: 420 },
  ).finished;
};

export const parkPages: Page[] = [
  {
    title: 'ルール',
    text: 'ダイナマイトをタップすると、矢印の向きへ走ります。前が空いていれば駐車場の外へ出て、画面の外でドカン！全部出すとクリアです。',
    demo: () =>
      scene((root) => {
        const { l, es } = lot(3, 3, [
          { x: 0, y: 1, len: 2, dir: 1 },
          { x: 2, y: 0, len: 3, dir: 0 },
          { x: 0, y: 2, len: 2, dir: 3 },
        ]);
        root.append(l);
        const f = finger(root);
        return async (w) => {
          await w(300);
          for (const [k, d] of [
            [1, 0],
            [0, 1],
            [2, 3],
          ]) {
            await f.tap(es[k], w);
            await runOut(root, es[k], d);
            await w(250);
          }
          await w(1000);
        };
      }),
  },
  {
    title: 'ぶつかるとミス',
    text: '前がふさがっていると、ぶつかって戻ってきます。これがミスで、ミスが3回（ハート3つ）で失敗です。',
    demo: () =>
      scene((root) => {
        const lives = h('lives');
        lives.innerHTML = '<i>♥</i><i>♥</i><i>♥</i><span>ミスあと3回</span>';
        const { l, es } = lot(4, 3, [
          { x: 0, y: 1, len: 2, dir: 1 },
          { x: 3, y: 0, len: 3, dir: 0 },
        ]);
        root.append(lives, l);
        const f = finger(root);
        return async (w) => {
          await w(300);
          await f.tap(es[0], w);
          await bump(es[0], 1, 1);
          lives.querySelectorAll('i')[2].classList.add('lost');
          lives.querySelector('span')!.textContent = 'ミスあと2回';
          lives.classList.remove('hit');
          void lives.offsetWidth;
          lives.classList.add('hit');
          await w(600);
          await f.tap(es[1], w);
          await runOut(root, es[1], 0);
          await w(200);
          await f.tap(es[0], w);
          await runOut(root, es[0], 1);
          await w(1000);
        };
      }),
  },
  {
    title: '太いダイナマイト',
    text: 'Lv.11 からは、2列ぶんの幅がある太いダイナマイトが出てきます。前の2列のどちらかがふさがっていると、ぶつかってしまいます。',
    demo: () =>
      scene((root) => {
        const { l, es } = lot(4, 3, [
          { x: 0, y: 0, len: 3, dir: 1, wd: 2 },
          { x: 3, y: 1, len: 2, dir: 2 },
        ]);
        root.append(l);
        const f = finger(root);
        return async (w) => {
          await w(300);
          await f.tap(es[0], w);
          await bump(es[0], 1, 0);
          await w(400);
          await f.tap(es[1], w);
          await runOut(root, es[1], 2);
          await w(200);
          await f.tap(es[0], w);
          await runOut(root, es[0], 1);
          await w(1000);
        };
      }),
  },
  {
    title: 'お助けアイテム',
    text: 'ヒント：いま出られる1本が光ります。放り投げ：押してからダイナマイトをタップすると、ふさがっていても画面の外へ放り投げます。最初は3個ずつ。3連勝ごとに1つもらえます。',
    demo: () =>
      scene((root) => {
        const { l, es } = lot(4, 3, [
          { x: 0, y: 1, len: 2, dir: 1 },
          { x: 3, y: 0, len: 3, dir: 0 },
        ]);
        const btn = itemBtn(ITEM_ICON.toss, '放り投げ', 3);
        root.append(l, btn.el);
        const f = finger(root);
        return async (w) => {
          await w(300);
          await f.tap(btn.el, w);
          btn.el.classList.add('on');
          await w(300);
          await f.tap(es[0], w);
          btn.el.classList.remove('on');
          btn.set(2);
          await runOut(root, es[0], 0, [
            { transform: 'none' },
            { transform: 'translateY(-12%) scale(1.15)', offset: 0.25 },
            { transform: 'translate(20px, -80px) rotate(200deg) scale(1.1)', offset: 0.6 },
            { transform: 'translate(40px, -200px) rotate(420deg) scale(.9)' },
          ]);
          await w(1400);
        };
      }),
  },
  {
    title: 'レベル',
    text: 'クリアするとレベルが1つ上がり（Lv.30まで）、駐車場が広く、ダイナマイトが多くなります。Lv.11 からは太いダイナマイトも出てきて、5レベルごとに増えます。動かした盤面を捨てたり、失敗したりすると1つ下がります。',
    demo: () =>
      scene((root) => {
        root.append(h('demo-lv', 'Lv.2 へ'));
        return async (w) => {
          await w(3000);
        };
      }),
  },
];
