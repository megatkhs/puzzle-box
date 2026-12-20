import { boomFx, flaskEl, reflow } from '../games/ball.ts';
import { ITEM_ICON } from '../ui.ts';
import { finger, h, itemBtn, type Page, scene, shake } from './common.ts';

// ボール仕分けの部品：フラスコの上の n 個を口の上へ持ち上げる・a の上の n 個を b へ移す（本物と同じく、行き先の口の上を通って落ちる）
const lift = (f: HTMLElement, n: number) =>
  [...f.children]
    .slice(-n)
    .forEach((b) => (b as HTMLElement).style.setProperty('--up', String(4 - f.children.length + 0.7)));
async function pour(a: HTMLElement, b: HTMLElement, n: number) {
  const balls = [...a.children].slice(-n) as HTMLElement[],
    rs = balls.map((x) => x.getBoundingClientRect()),
    base = b.children.length;
  balls.forEach((x, k) => {
    x.style.transition = 'none';
    x.style.setProperty('--i', String(base + k));
    x.style.removeProperty('--up');
    b.append(x);
  });
  const top = b.getBoundingClientRect().top;
  await Promise.all(
    balls.map((x, k) => {
      const r = x.getBoundingClientRect(),
        o = rs[k],
        over = top - r.height * (1.2 + (n - 1 - k)) - r.top;
      return x.animate(
        [
          { transform: `translate(${o.left - r.left}px, ${o.top - r.top}px)` },
          { transform: `translate(0, ${over}px)`, offset: 0.55 },
          { transform: 'none' },
        ],
        { duration: 420, easing: 'ease-in-out' },
      ).finished;
    }),
  );
  balls.forEach((x) => {
    x.style.transition = '';
  });
  const cs = [...b.children].map((x) => (x as HTMLElement).dataset.c);
  b.classList.toggle('done', cs.length === 4 && cs.every((c) => c === cs[0]));
}
const flasks = (...ts: number[][]) => {
  const fs = ts.map((t) => flaskEl(t));
  return { row: h('flasks demo-flasks', ...fs), fs };
};
// ダイナマイト駐車場の部品：小さな駐車場・図の外まで走って端で爆発・ぶつかって戻る

export const ballPages: Page[] = [
  {
    title: 'ルール',
    text: 'フラスコをタップすると、一番上のボールが持ち上がります。別のフラスコをタップすると、そこへ移ります。同じ色が4つそろうと、フラスコごと爆発！全部消すとクリアです。',
    demo: () =>
      scene((root) => {
        const { row, fs } = flasks([0, 1], [0, 0, 0], [1, 1, 1]);
        root.append(row);
        const f = finger(root);
        const boom = async (k: number) => {
          await boomFx(row.children[k] as HTMLElement);
          reflow(row, k, () => row.children[k].remove());
        };
        return async (w) => {
          await w(300);
          await f.tap(fs[0], w);
          lift(fs[0], 1);
          await w(250);
          await f.tap(fs[2], w);
          await pour(fs[0], fs[2], 1);
          await boom(2);
          await w(300);
          await f.tap(fs[0], w);
          lift(fs[0], 1);
          await w(250);
          await f.tap(fs[1], w);
          await pour(fs[0], fs[1], 1);
          await boom(1);
          await w(1400);
        };
      }),
  },
  {
    title: 'まとめて移る',
    text: '一番上に同じ色が続いていれば、入るだけまとめて移ります。移せるのは、空のフラスコか、一番上が同じ色のフラスコだけです。',
    demo: () =>
      scene((root) => {
        const { row, fs } = flasks([2, 1, 1], [3], [1]);
        root.append(row);
        const f = finger(root);
        return async (w) => {
          await w(300);
          await f.tap(fs[0], w);
          lift(fs[0], 2);
          await w(300);
          await f.tap(fs[1], w);
          await shake(fs[1]);
          await w(300);
          await f.tap(fs[2], w);
          await pour(fs[0], fs[2], 2);
          await w(1400);
        };
      }),
  },
  {
    title: 'もう動かせない',
    text: 'どこにも移せなくなると、1手戻すとアイテムしか押せなくなります。戻せる手も使えるアイテムもなければ失敗です。手が残っていても、もう1本もそろえられないときは、同じ並びに戻ってきたところで知らせます。',
    demo: () =>
      scene((root) => {
        const { row } = flasks([0, 1, 2, 3], [1, 2, 3, 0], [2, 3, 0, 1]);
        const msg = h('demo-stuck', 'もう動かせません…');
        root.append(msg, row);
        return async (w) => {
          await w(3000);
        };
      }),
  },
  {
    title: 'お助けアイテム',
    text: '巻き戻し（もう動かせない・もうそろえられないときに、まだ解けた所まで一気に戻す）・空のフラスコを1本足す・選んだ色のボールを全部消す、の3つです。どれも盤面ごとに1回ずつ使えます。1手戻すはアイテムではなく、何度でも使えます。',
    demo: () =>
      scene((root) => {
        const { row, fs } = flasks([0, 1, 2, 1], [2, 1, 0, 0], [2, 0, 2]),
          btn = itemBtn(ITEM_ICON.erase, '色を消す', 1);
        root.append(row, btn.el);
        const f = finger(root);
        return async (w) => {
          await w(300);
          await f.tap(btn.el, w);
          btn.el.classList.add('on');
          await w(300);
          await f.tap(fs[0], w);
          btn.el.classList.remove('on');
          btn.set(0);
          const pops = [...row.querySelectorAll<HTMLElement>('.ball[data-c="1"]')];
          await Promise.all(
            pops.map(
              (b, k) =>
                b.animate(
                  [
                    { transform: 'none', opacity: 1 },
                    { transform: 'scale(1.5)', opacity: 0 },
                  ],
                  { duration: 280, delay: k * 60, fill: 'forwards' },
                ).finished,
            ),
          );
          // 消えたぶん、上のボールが下に詰まる
          for (const fl of fs)
            [...fl.children]
              .filter((b) => !pops.includes(b as HTMLElement))
              .forEach((b, i) => (b as HTMLElement).style.setProperty('--i', String(i)));
          pops.forEach((b) => b.remove());
          await w(1500);
        };
      }),
  },
  {
    title: 'レベルと難易度',
    text: 'マップでレベル（Lv.1〜20）と難易度を選びます。どの難易度でもクリアすると、次のレベルが開きます。難易度は空のフラスコの数で、かんたん4本・ふつう3本・むずかしい2本。むずかしいでクリアしたレベルは、空1本のゲキムズも選べます。アイテムを使わずにクリアすると👑が付きます。',
    demo: () =>
      scene((root) => {
        root.append(h('demo-lv', 'Lv.2 が開きました'));
        return async (w) => {
          await w(3000);
        };
      }),
  },
];
