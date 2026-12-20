import { $, div, kv, records, store } from './ui.ts';

// ── 練習盤面（各ゲームの Lv.1。そのゲームを遊んだことがない人だけ） ──
// 盤面は固定。操作は自由で、要所で盤面の上に吹き出しを出して説明する。練習中のミスは数えない
// 今どの説明を出しているか（step）は端末に保存し、途中で閉じても同じ説明から続ける。練習でない盤面を始めたら消す
const steps = kv('puzzle-box:tutorial:');
const helpSeen = kv('puzzle-box:seen:'); // 遊び方を見た（＝そのゲームに入ったことがある）

export interface Tutor {
  /** 練習盤面を出すか：そのゲームを遊んだことがない（遊び方を見ていない・途中の盤面も連勝の記録もない） */
  eligible(): boolean;
  /** 練習中か */
  readonly on: boolean;
  /** 練習を始める。以後、遊び方は自動では開かない */
  begin(step: string): void;
  /** 説明を出す（練習中だけ）。once なら、その説明をもう出したことがあれば出さない */
  say(step: string, once?: boolean): void;
  /** 今の説明を出し直す（盤面を描き直したあと。光らせるマスも付け直す） */
  show(): void;
  /** 練習を終える（クリアした・ほかの盤面にした） */
  end(): void;
}

/**
 * id：ゲーム（保存の名前）、screen：画面の id、texts：説明の文、spots：その説明で光らせる要素
 */
export function makeTutor(
  id: string,
  screen: string,
  texts: Record<string, string>,
  spots: (step: string) => Element[] = () => [],
): Tutor {
  let st = steps.load<{ step: string; said: string[] }>(id);
  const el = div('tutor');
  el.setAttribute('role', 'status');
  const save = () => {
    if (st) steps.save(id, st);
  };
  const relayout = () => dispatchEvent(new Event('resize')); // 吹き出しの分、盤面の大きさが変わる
  function unspot() {
    for (const e of document.querySelectorAll(`#${screen} .tut-spot`)) e.classList.remove('tut-spot');
  }
  function show() {
    unspot();
    if (!st) return void (el.isConnected && (el.remove(), relayout()));
    const text = texts[st.step] ?? '';
    const changed = el.dataset.step !== st.step;
    el.dataset.step = st.step;
    el.innerHTML = `<b class="tutor-tag">れんしゅう</b><span>${text}</span>`;
    if (!el.isConnected) {
      $(`#${screen} .stage`).before(el);
      relayout();
    }
    if (changed && !matchMedia('(prefers-reduced-motion: reduce)').matches)
      el.animate(
        [
          { opacity: 0, translate: '0 -6px' },
          { opacity: 1, translate: '0' },
        ],
        { duration: 250, easing: 'ease-out' },
      );
    for (const e of spots(st.step)) e.classList.add('tut-spot');
  }
  return {
    eligible: () => !helpSeen.load(id) && !store.load(id) && !records.load(id),
    get on() {
      return st !== null;
    },
    begin(step) {
      helpSeen.save(id, 1);
      st = { step, said: [step] };
      save();
      show();
    },
    say(step, once = false) {
      if (!st || (once && st.said.includes(step))) return;
      st.step = step;
      if (!st.said.includes(step)) st.said.push(step);
      save();
      show();
    },
    show,
    end() {
      if (!st && !el.isConnected) return;
      st = null;
      steps.clear(id);
      show();
    },
  };
}
