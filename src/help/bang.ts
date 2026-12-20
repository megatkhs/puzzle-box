import { comboWord } from '../games/bang.ts';
import { range } from '../gen.ts';
import { div, faceUrl, giftEl, ITEM_ICON, tileEl } from '../ui.ts';
import { center, finger, h, img, itemBtn, label, moveTo, type Page, pop, scene, shake } from './common.ts';

// 雀牌BANG の部品：パイ・トレイ・パイを置く場所・得点欄
const tile = (k: number, ...cls: string[]) => {
  const e = tileEl(k);
  e.classList.add('flat', ...cls);
  return e;
};
const tray = (ks: number[] = []) => {
  const slots = range(4).map((i) => {
    const s = div('slot');
    if (ks[i] !== undefined) s.append(tile(ks[i]));
    return s;
  });
  return { box: h('traybox', ...slots), slots };
};
const spots = (ks: number[]) => {
  const ts = ks.map((k) => tile(k));
  return { row: h('demo-row', ...ts.map((t) => h('spot', t))), tiles: ts };
};
const emptySlot = (t: ReturnType<typeof tray>) => t.slots.find((s) => !s.firstChild)!;
// ゲームと同じ：取ったパイ（b、盤面のまま）がトレイのパイ（a）めがけて飛び、a も b へまっすぐ飛び出して迎え撃つ。
// ぶつかったら左右にはじけ飛び、その場に BANG! が出る
async function bang(root: HTMLElement, a: HTMLElement, b: HTMLElement) {
  const ca = center(a, root),
    cb = center(b, root),
    r = a.getBoundingClientRect(),
    d = r.width * 1.6;
  const d0 = Math.hypot(cb.x - ca.x, cb.y - ca.y) || 1,
    mx = ca.x + ((cb.x - ca.x) / d0) * r.height * 1.1,
    my = ca.y + ((cb.y - ca.y) / d0) * r.height * 1.1; // 迎え撃つ位置：b へまっすぐ、トレイを出たところ
  const len = Math.hypot(cb.x - mx, cb.y - my) || 1,
    hx = mx + ((cb.x - mx) / len) * r.width * 0.8,
    hy = my + ((cb.y - my) / len) * r.height * 0.8;
  const ta = `translate(${mx - ca.x}px, ${my - ca.y}px)`,
    tb = `translate(${hx - cb.x}px, ${hy - cb.y}px)`;
  b.style.cssText += ';position:relative;z-index:5';
  a.animate([{ transform: 'none' }, { transform: 'none', offset: 0.3 }, { transform: ta }], {
    duration: 230,
    easing: 'ease-in',
    fill: 'forwards',
  });
  await b.animate([{ transform: 'none' }, { transform: tb }], { duration: 230, easing: 'ease-in', fill: 'forwards' })
    .finished;
  const side = cb.x < ca.x ? -1 : 1,
    x = (mx + hx) / 2,
    y = (my + hy) / 2;
  label(root, 'BANG!', x, y, 'demo-bang');
  const fly = (e: HTMLElement, t: string, k: number) =>
    e.animate(
      [
        { transform: t, opacity: 1 },
        { transform: `${t} translate(${k * d}px, ${d * 0.5}px) rotate(${k * 40}deg) scale(.6)`, opacity: 0 },
      ],
      { duration: 330, easing: 'cubic-bezier(.2, .7, .4, 1)', fill: 'forwards' },
    ).finished;
  await Promise.all([fly(a, ta, -side), fly(b, tb, side)]);
  a.remove();
  b.remove();
  return { x, y };
}
// コンボ（トレイの右）と得点（トレイの上）。点は BANG の場所から飛んできて、着いたら足す
function scoreBox() {
  const e = h('demo-score'),
    line = h('demo-scoreline');
  let combo = 0,
    score = 0;
  const draw = () => {
    e.innerHTML = `<b>${combo}</b><small>${[...'COMBO'].map((ch, i) => `<span style="--i:${i}">${ch}</span>`).join('')}</small>`;
    line.textContent = score.toLocaleString('ja-JP');
  };
  draw();
  return {
    el: e,
    line,
    async add(root: HTMLElement, n: number, at: { x: number; y: number }, bonus = '') {
      combo++;
      draw();
      comboWord(e.querySelector('small')!, combo);
      const p = label(root, (bonus ? `<small>${bonus}</small>` : '') + `+${n}`, at.x, at.y, 'demo-pts', 1100),
        below = bonus ? 32 : 24;
      const to = center(line, root);
      p.animate(
        [
          { translate: '0 0' },
          { translate: `0 ${below}px`, offset: 0.15 },
          { translate: `0 ${below}px`, offset: 0.5 },
          { translate: `${to.x - at.x}px ${to.y - at.y}px` },
        ],
        { duration: 1100, easing: 'ease-in', composite: 'add' },
      );
      await new Promise((r) => setTimeout(r, 1050));
      score += n;
      draw();
      line.animate([{ scale: 1.5 }, { scale: 1 }], { duration: 300 });
    },
  };
}

export const bangPages: Page[] = [
  {
    title: 'ルール',
    text: 'パイをタップすると上のトレイに入ります。同じパイが2枚そろうと BANG！で消えます。全部消せたらクリアです。',
    demo: () =>
      scene((root) => {
        const t = tray(),
          s = spots([33, 4, 33]);
        root.append(t.box, s.row);
        const f = finger(root);
        return async (w) => {
          await w(300);
          await f.tap(s.tiles[0], w);
          await moveTo(s.tiles[0], emptySlot(t));
          await w(200);
          await f.tap(s.tiles[2], w);
          await w(100);
          await bang(root, s.tiles[0], s.tiles[2]);
          await w(1000);
        };
      }),
  },
  {
    title: '取れないパイ',
    text: '上に重なっているパイや、左右の両方をはさまれたパイは取れません。Lv.6 までは暗く表示されます（設定でずっと暗くもできます）。',
    demo: () =>
      scene((root) => {
        const t = tray();
        const under = tileEl(9),
          under2 = tileEl(13),
          top = tileEl(5);
        under.classList.add('blocked');
        under2.classList.add('blocked');
        const stack = h('demo-stack', under, under2, top);
        const side = [tile(18), tile(27, 'blocked'), tile(22)];
        root.append(t.box, h('demo-row wide', stack, h('demo-row tight', ...side)));
        const f = finger(root);
        return async (w) => {
          await w(300);
          await f.tap(side[1], w);
          await shake(side[1]);
          await w(200);
          await f.tap(under, w, 1, -0.25);
          await shake(under);
          await w(300);
          await f.tap(top, w);
          await moveTo(top, emptySlot(t));
          under.classList.remove('blocked');
          under2.classList.remove('blocked');
          await w(1200);
        };
      }),
  },
  {
    title: 'トレイがいっぱい',
    text: 'トレイの4マスが埋まると負けです。1手戻すが残っていれば、取り消して続けられます。',
    demo: () =>
      scene((root) => {
        const t = tray([0, 9, 18]),
          s = spots([27, 5]),
          btn = itemBtn(ITEM_ICON.undo, '1手戻す', 1);
        root.append(t.box, h('demo-row', s.row, btn.el));
        const f = finger(root);
        return async (w) => {
          await w(300);
          const spot = s.tiles[0].parentElement!;
          await f.tap(s.tiles[0], w);
          await moveTo(s.tiles[0], emptySlot(t));
          t.box.animate([{ background: '#e0554a' }, { background: '#e6dcc9' }], { duration: 500, iterations: 2 });
          label(root, 'いっぱい！', center(t.box, root).x, center(t.box, root).y - 34, 'demo-label', 1000);
          await w(1100);
          await f.tap(btn.el, w);
          btn.set(0);
          await moveTo(s.tiles[0], spot);
          await w(1200);
        };
      }),
  },
  {
    title: 'コンボと得点',
    text: '続けてそろえるとコンボが伸び、そろえるたびに「100 × コンボ数」の得点が入ります。取れないパイをタップすると切れます。',
    demo: () =>
      scene((root) => {
        const t = tray(),
          sc = scoreBox(),
          s = spots([4, 4, 22, 22, 33, 33]);
        root.append(sc.line, h('demo-row', t.box, sc.el), s.row);
        const f = finger(root);
        return async (w) => {
          for (let i = 0; i < 6; i += 2) {
            await w(150);
            await f.tap(s.tiles[i], w);
            await moveTo(s.tiles[i], emptySlot(t), 250);
            await f.tap(s.tiles[i + 1], w);
            const at = await bang(root, s.tiles[i], s.tiles[i + 1]);
            void sc.add(root, 100 * (i / 2 + 1), at);
          }
          await w(1800);
        };
      }, '--tw:34px;--th:43px'),
  },
  {
    title: 'ボーナス',
    text: 'トレイを空にすると 1.5 倍。2手以内にそろえられないピンチになってから、抜け出してそろえると 2 倍です。',
    demo: () =>
      scene((root) => {
        // 前半：トレイすっきり。後半：ピンチを回避（組み立て直して続ける）
        const part = (ks: number[], stacked?: [number, number]) => {
          root.replaceChildren();
          const t = tray(ks),
            sc = scoreBox(),
            s = spots(stacked ? [5] : [33, 33]);
          // 下の段のもう1枚（18）はトレイの東とも盤面の萬とも組まないので、上をどけてもピンチのまま
          const under = tileEl(stacked?.[1] ?? 0),
            under2 = tileEl(18),
            top = tileEl(stacked?.[0] ?? 0);
          under.classList.add('blocked');
          under2.classList.add('blocked');
          root.append(
            sc.line,
            h('demo-row', t.box, sc.el),
            h('demo-row', ...(stacked ? [h('demo-stack', under, under2, top)] : []), s.row),
          );
          return { t, sc, s, under, under2, top, f: finger(root) };
        };
        part([]);
        return async (w) => {
          let p = part([]);
          await w(300);
          await p.f.tap(p.s.tiles[0], w);
          await moveTo(p.s.tiles[0], emptySlot(p.t), 250);
          await p.f.tap(p.s.tiles[1], w);
          await p.sc.add(root, 150, await bang(root, p.s.tiles[0], p.s.tiles[1]), 'トレイすっきり');
          await w(1000);
          // ピンチ：トレイの東は盤面になく、筒をどけても出てくるのは萬。2手ではそろわない
          p = part([27], [9, 5]);
          await w(300);
          label(root, 'ピンチ！', center(p.t.box, root).x, center(p.t.box, root).y - 34, 'demo-label', 1200);
          await w(1000);
          await p.f.tap(p.top, w);
          await moveTo(p.top, emptySlot(p.t), 250);
          p.under.classList.remove('blocked');
          p.under2.classList.remove('blocked');
          await p.f.tap(p.under, w);
          await moveTo(p.under, emptySlot(p.t), 250);
          await p.f.tap(p.s.tiles[0], w);
          await p.sc.add(root, 200, await bang(root, p.under, p.s.tiles[0]), 'ピンチを回避！');
          await w(1000);
        };
      }, '--tw:38px;--th:48px'),
  },
  {
    title: '宝箱と鍵',
    text: 'ときどき混ざる宝箱パイ・鍵パイをそろえると、宝箱と鍵がもらえます。1つずつそろうと開いて、お助けアイテムが出てきます。',
    demo: () =>
      scene((root) => {
        const chest = h('demo-pill'),
          key = h('demo-pill');
        chest.innerHTML = `${img(faceUrl(35)!)}<b>0</b>`;
        key.innerHTML = `${img(faceUrl(34)!)}<b>0</b>`;
        const t = tray(),
          s = spots([35, 35, 34, 34]);
        root.append(h('demo-row', h('demo-pills', chest, key), t.box), s.row);
        const f = finger(root);
        const got = async (pill: HTMLElement, n: string) => {
          pill.querySelector('b')!.textContent = n;
          await pill.animate([{ scale: 1.4 }, { scale: 1 }], { duration: 300 }).finished;
        };
        return async (w) => {
          for (const [i, pill] of [
            [0, chest],
            [2, key],
          ] as const) {
            await w(150);
            await f.tap(s.tiles[i], w);
            await moveTo(s.tiles[i], emptySlot(t), 250);
            await f.tap(s.tiles[i + 1], w);
            await bang(root, s.tiles[i], s.tiles[i + 1]);
            await got(pill, '1');
          }
          await w(400);
          void got(chest, '0');
          void got(key, '0');
          const gift = h('demo-gift', giftEl([{ icon: ITEM_ICON.undo, label: '1手戻す' }]));
          root.append(gift);
          await pop(gift, 350);
          await w(1800);
        };
      }),
  },
  {
    title: 'レベルと記録',
    text: 'クリアするとレベルが1つ上がり（Lv.20まで）、得点は今日のベスト・自己ベストとして記録されます。動かした盤面を「新しい盤面」で捨てると1つ下がります。',
    demo: () =>
      scene((root) => {
        const card = h('score-card');
        card.style.cssText = '--n:0;--i:0';
        card.innerHTML =
          '<small>得点</small><b>12,300</b><i class="new">自己ベスト更新！</i><span>今日のベスト 12,300・自己ベスト 12,300</span>';
        root.append(card, h('demo-lv', 'Lv.2 へ'));
        return async (w) => {
          await w(3000);
        };
      }),
  },
];
