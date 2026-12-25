import { BLOCK_COLORS, blockPieceEl, drawWheel } from '../games/block.ts';
import { BLOCK_GOLD, type BlockPiece, blockOdds, range } from '../gen.ts';
import { div } from '../ui.ts';
import { center, finger, label, type Page, scene, type Wait } from './common.ts';

// ブロックバスターの部品：小さな盤面（rows は1文字1マス。.＝空き、1〜8＝色）と、下に置くブロック
const CS = 26;
function mini(rows: string[]) {
  const board = div('bk-board demo-size');
  board.style.cssText = `--cs:${CS}px;grid-template-columns:repeat(${rows[0].length}, ${CS}px)`;
  const cells = [...rows.join('')].map((v) => {
    const c = div('bk-cell');
    set(c, v === '.' ? 0 : Number(v));
    board.append(c);
    return c;
  });
  return { board, cells, cols: rows[0].length };
}
function set(c: HTMLElement, v: number) {
  c.classList.toggle('filled', v > 0);
  if (v) c.style.setProperty('--c', BLOCK_COLORS[v]);
}
const piece = (rows: string[], c: number): BlockPiece => ({
  id: 'demo',
  at: rows.flatMap((r, y) => [...r].flatMap((v, x): [number, number][] => (v === '1' ? [[x, y]] : []))),
  w: rows[0].length,
  h: rows.length,
  c,
});
/** 指でつまんで、盤面の (x, y) に置く */
async function carry(
  root: HTMLElement,
  m: ReturnType<typeof mini>,
  e: HTMLElement,
  p: BlockPiece,
  [x, y]: [number, number],
  w: Wait,
) {
  await finger(root).tap(e, w);
  const a = e.getBoundingClientRect(),
    b = m.cells[y * m.cols + x].getBoundingClientRect();
  await e.animate([{ translate: '0' }, { translate: `${b.left - a.left}px ${b.top - a.top}px` }], {
    duration: 420,
    easing: 'ease-in-out',
    fill: 'forwards',
  }).finished;
  e.style.visibility = 'hidden';
  for (const [dx, dy] of p.at) set(m.cells[(y + dy) * m.cols + x + dx], p.c);
}
const clear = (m: ReturnType<typeof mini>, list: number[]) =>
  Promise.all(
    list.map((i, k) =>
      m.cells[i]
        .animate([{ scale: 1 }, { scale: 1.15, filter: 'brightness(1.3)' }, { scale: 0 }], {
          duration: 300,
          delay: k * 35,
        })
        .finished.then(() => set(m.cells[i], 0)),
    ),
  );

export const blockPages: Page[] = [
  {
    title: 'ルール',
    text: '下のブロックをつまんで盤面に置きます。縦か横に1列そろうと消えます。3つ使い切ると次の3つが配られ、どれも置けなくなったら終わりです。',
    demo: () =>
      scene((root) => {
        const m = mini(['......', '..3...', '66..44']),
          p = piece(['01', '11'], 7),
          e = blockPieceEl(p, CS);
        root.append(m.board, e);
        return async (w) => {
          await w(400);
          await carry(root, m, e, p, [2, 1], w);
          await w(250);
          await clear(
            m,
            range(6).map((k) => 12 + k),
          );
          await w(900);
        };
      }),
  },
  {
    title: 'まとめて消す',
    text: '何列かを一度に消すと、得点が大きく伸びます。配られた3つのうちに1列でも消せばコンボが続き、続くほど得点が増えます。どの3つも、うまく置けば消せる組み合わせです。左上のコンボの札が赤くなったら、次の1手で消さないと途切れます。',
    demo: () =>
      scene((root) => {
        const m = mini(['......', '55.555', '22.222']),
          p = piece(['1', '1'], 1),
          e = blockPieceEl(p, CS);
        root.append(m.board, e);
        return async (w) => {
          await w(400);
          await carry(root, m, e, p, [2, 1], w);
          await w(200);
          const c = center(m.board, root);
          label(root, '+42', c.x, c.y, 'demo-label', 1100);
          await clear(
            m,
            range(12).map((k) => 6 + k),
          );
          await w(900);
        };
      }),
  },
  {
    title: 'ルーレット',
    text: '10列消すとゲージが満タンになり、手元の3つを使い切ったところでルーレットが回ります。枠の大きさがそのまま当たる確率です。金賞の枠は外すたびに広がり、当たるまで次のゲームにも引き継ぎます。コンボガードは途切れそうになったとき1回だけ守ってくれます。回っている間に画面を押すと早送りできます。',
    demo: () =>
      scene((root) => {
        const box = div('bk-wheel-box demo-size'),
          tilt = div('bk-wheel-tilt'),
          body = div('bk-wheel-body'),
          wheel = div('bk-wheel');
        drawWheel(wheel, blockOdds(1));
        body.append(wheel, div('bk-gloss'), div('bk-hub'));
        tilt.append(body);
        box.append(div('bk-wheel-shadow'), tilt, div('bk-pin'));
        root.append(box);
        return async (w) => {
          await w(500);
          const from = blockOdds(1),
            to = blockOdds(2);
          for (let k = 1; k <= 20; k++) {
            drawWheel(
              wheel,
              from.map((v, i) => v + ((to[i] - v) * k) / 20),
            );
            await w(25);
          }
          await w(300);
          await wheel.animate([{ rotate: '0deg' }, { rotate: '1010deg' }], {
            duration: 2400,
            easing: 'cubic-bezier(.15,.6,.2,1)',
            fill: 'forwards',
          }).finished;
          await w(900);
        };
      }),
  },
  {
    title: '一掃チャンス',
    text: '金賞が当たると、盤面をちょうど空にできる金のブロックが3つ配られます。この間は列がそろっても消えず、3つ目を置いた瞬間にまとめて消えます。それまでは、置いた金ブロックを何度でも動かし直せます。外してもゲームは続きます。',
    demo: () =>
      scene((root) => {
        const m = mini(['3.....', '3..665', '..2...']);
        root.append(m.board);
        return async (w) => {
          await w(500);
          // 3つを順に置くと3段ともそろう
          const put = async (list: number[]) => {
            for (const i of list) {
              set(m.cells[i], BLOCK_GOLD);
              m.cells[i].animate([{ scale: 0.6 }, { scale: 1.12 }, { scale: 1 }], 220);
            }
            await w(650);
          };
          await put([1, 2, 3, 4, 5]);
          await put([7, 8]);
          await put([12, 13, 15, 16, 17]);
          m.board.animate([{ scale: 1 }, { scale: 0.96 }, { scale: 1.03 }, { scale: 1 }], 400);
          await w(350);
          const c = center(m.board, root);
          label(root, '一掃！！', c.x, c.y, 'demo-label', 1300);
          await clear(m, range(18));
          await w(1000);
        };
      }),
  },
];
