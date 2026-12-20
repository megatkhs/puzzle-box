import { div } from '../ui.ts';

// 遊び方デモの共通型・DOM/アニメ小道具
export type Wait = (ms: number) => Promise<void>;
export type Play = (w: Wait) => Promise<void>;
export interface Demo {
  el: HTMLElement;
  play(w: Wait, again?: boolean): Promise<void>;
}
export interface Page {
  title: string;
  text: string;
  demo?: () => Demo;
}

export const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
export const h = (cls: string, ...kids: (Node | string)[]) => {
  const e = div(cls);
  e.append(...kids);
  return e;
};
export const img = (src: string) => `<img src="${src}" alt="">`;
// 本物と同じアイテムボタン（.sq）。押せない飾り。0個になると本物と同じく灰色の数字になる
export const itemBtn = (icon: string, label: string, n: number) => {
  const b = document.createElement('button');
  b.className = 'sq';
  b.inert = true;
  b.innerHTML = `<img class="ico" src="${icon}" alt="">${label}<span class="count">${n}</span>`;
  return {
    el: b,
    set: (v: number) => {
      b.querySelector('.count')!.textContent = String(v);
      b.disabled = v <= 0;
    },
  };
};
// ── デモの仕組み ──
// scene(build)：build が図を組み立てて、動かし方（play）を返す。ループのたびに組み立て直すので、毎回同じ所から始まる
export function scene(build: (root: HTMLElement) => Play | void, style = ''): Demo {
  const el = div('demo');
  el.style.cssText = style;
  const reset = () => {
    el.replaceChildren();
    return build(el);
  };
  reset();
  // 始めるたびに、前の回の消える動き（途中でページを移った場合も）を取り消す。繰り返しで消えたあとだけ、組み直した場面をふわっと出す（ページを開いたときはそのまま）
  return {
    el,
    play: async (w, again = false) => {
      el.getAnimations().forEach((a) => a.cancel());
      const go = reset();
      if (again) el.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 250 });
      if (go) await go(w);
    },
  };
}
// ── デモの部品 ──
export const center = (e: Element, root: Element) => {
  const a = e.getBoundingClientRect(),
    r = root.getBoundingClientRect();
  return { x: a.left - r.left + a.width / 2, y: a.top - r.top + a.height / 2 };
};
// e を dest に移し、元の位置から飛ばす（FLIP。大きさの違いも中心どうしで合わせる）
export async function moveTo(e: HTMLElement, dest: HTMLElement, ms = 300) {
  const a = e.getBoundingClientRect();
  e.classList.add('flat');
  dest.append(e);
  const b = e.getBoundingClientRect(); // 重なりの中の牌（位置指定）も、移った先では並べて置く
  e.style.cssText += ';position:relative;z-index:5'; // 動いている間は、盤面の重なったパイ（位置指定あり）より前に描く
  await e.animate(
    [
      {
        transform: `translate(${a.left + a.width / 2 - b.left - b.width / 2}px, ${a.top + a.height / 2 - b.top - b.height / 2}px) scale(${a.width / b.width})`,
      },
      { transform: 'none' },
    ],
    { duration: ms, easing: 'ease-out' },
  ).finished;
  e.style.position = e.style.zIndex = '';
}
// 指（丸い印）。移動中は見せず、操作する場所にふわっと現れて、少しためてから押す（これから操作する、という間）。押したら消える
export function finger(root: HTMLElement) {
  const f = div('finger');
  root.append(f);
  // dx：真ん中から横にずらす量（幅に対する割合）。半分隠れたパイは見えている側を押す
  const at = (e: Element, dx = 0) => {
    const c = center(e, root);
    f.style.translate = `${c.x + e.getBoundingClientRect().width * dx}px ${c.y + 6}px`;
  };
  const show = async (e: Element, w: Wait, dx = 0) => {
    at(e, dx);
    f.animate(
      [
        { scale: 1.8, opacity: 0 },
        { scale: 1, opacity: 1 },
      ],
      { duration: 300, easing: 'ease-out', fill: 'forwards' },
    );
    await w(450); // 現れてから押すまでの余韻
  };
  const press = async (w: Wait) => {
    f.animate([{ scale: 1 }, { scale: 0.7 }, { scale: 1 }], { duration: 200, composite: 'add' });
    await w(200);
  };
  const hide = () => f.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 200, fill: 'forwards' });
  return {
    // times 回タップ（2回なら、消えずに続けて押す）
    async tap(e: Element, w: Wait, times = 1, dx = 0) {
      await show(e, w, dx);
      for (let i = 0; i < times; i++) {
        await press(w);
        if (i < times - 1) await w(60);
      }
      hide();
      await w(150);
    },
    // なぞる：最初のマスで現れて押し、指を見せたまま順にマスを通る。通るたびに onPass
    async drag(path: Element[], w: Wait, onPass: (e: Element) => void) {
      await show(path[0], w);
      await press(w);
      onPass(path[0]);
      f.style.transition = 'translate .28s linear';
      for (const e of path.slice(1)) {
        at(e);
        await w(280);
        onPass(e);
      }
      f.style.transition = '';
      await w(150);
      hide();
      await w(150);
    },
  };
}
export const pop = (e: Element, ms = 300) =>
  e.animate([{ scale: 0, opacity: 0 }, { scale: 1.15, opacity: 1, offset: 0.6 }, { scale: 1 }], {
    duration: ms,
    easing: 'ease-out',
  }).finished;
export const shake = (e: Element) =>
  e.animate([{ translate: '0' }, { translate: '-4px' }, { translate: '4px' }, { translate: '0' }], { duration: 250 })
    .finished;
// ボール仕分けの部品：フラスコの上の n 個を口の上へ持ち上げる・a の上の n 個を b へ移す（本物と同じく、行き先の口の上を通って落ちる）
// 文字を出して消す（BANG! やボーナスの名前）
export function label(root: HTMLElement, text: string, x: number, y: number, cls = 'demo-label', ms = 900) {
  const e = div(cls);
  e.innerHTML = text;
  e.style.cssText = `left:${x}px;top:${y}px`;
  root.append(e);
  e.animate(
    [
      { scale: 0, opacity: 0 },
      { scale: 1.2, opacity: 1, offset: 0.2 },
      { scale: 1, opacity: 1, offset: 0.75 },
      { scale: 1, opacity: 0 },
    ],
    { duration: ms, easing: 'ease-out' },
  ).onfinish = () => e.remove();
  return e;
}
