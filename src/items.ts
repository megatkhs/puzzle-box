import { $, kv, streak, giftEl, ITEM_ICON } from './ui.ts';

// ── お助けアイテム。最初は3個ずつ。連勝が3の倍数になる盤面をクリアするともらえる（上限なし） ──
// 盤面の始まりに「この盤面をクリアすると何がもらえるか」を決めて保存し、帯で知らせる
const START = 3,
  EVERY = 3;
interface Bag {
  n: Record<string, number>;
  plan: string[] | null;
  turn: number;
}
const bags = kv('puzzle-box:items:');

export function makeItems(id: string, labels: Record<string, string>, choose: (turn: number) => string[]) {
  const names = Object.keys(labels);
  const saved = bags.load<Partial<Bag>>(id) ?? {};
  const bag: Bag = {
    n: Object.fromEntries(names.map((k) => [k, Number.isInteger(saved.n?.[k]) ? saved.n![k] : START])),
    plan: Array.isArray(saved.plan) ? saved.plan.filter((k) => names.includes(k)) : null,
    turn: saved.turn ?? 0,
  };
  const chip = $(`[data-reward=${id}]`);
  const names2text = (ks: string[]) => ks.map((k) => `${labels[k]} +1`).join('・');

  function show() {
    for (const k of names) {
      const b = $<HTMLButtonElement>(`[data-item="${id}:${k}"]`);
      b.querySelector('.count')!.textContent = String(bag.n[k]);
      b.disabled = bag.n[k] <= 0;
    }
    chip.hidden = !bag.plan;
    chip.textContent = bag.plan ? `🎁 クリアで ${names2text(bag.plan)}` : '';
  }
  const save = (draw = true) => {
    bags.save(id, bag);
    if (draw) show();
  };
  show();

  return {
    count: (k: string) => bag.n[k],
    sync: show,
    /** 1個使う。持っていなければ false */
    use(k: string) {
      if (bag.n[k] <= 0) return false;
      bag.n[k]--;
      save();
      return true;
    },
    /** 新しい盤面の始まりに呼ぶ。この盤面のクリアで連勝が3の倍数になるなら、もらえる物を決めて知らせる */
    plan() {
      bag.plan = (streak.get(id).cur + 1) % EVERY === 0 ? choose(bag.turn) : null;
      save();
      if (bag.plan) {
        chip.classList.remove('get');
        void chip.offsetWidth;
        chip.classList.add('get');
      } // 出てくる演出
    },
    /** クリアしたときに呼ぶ。決めてあった物を渡し、結果に添える表示（アイコン＋名前と「ゲット！」）を返す。draw が false なら保存だけして裏の表示は次までそのまま */
    claim(draw = true) {
      const p = bag.plan;
      if (!p) return '';
      for (const k of p) bag.n[k]++;
      bag.turn++;
      bag.plan = null;
      save(draw);
      return giftEl(p.map((k) => ({ icon: ITEM_ICON[k], label: labels[k] })));
    },
    /** コンボのごほうびなど、その場で1個渡す */
    give(k: string) {
      bag.n[k]++;
      save();
    },
    /** 盤面ごとに配る（持ち越さない）ゲームで、新しい盤面の始まりに呼ぶ。連勝のごほうびは使わない */
    refill(n: Record<string, number>) {
      Object.assign(bag.n, n);
      bag.plan = null;
      save();
    },
    /** 連勝が途切れたら、この盤面のごほうびもなくなる */
    drop() {
      if (bag.plan) {
        bag.plan = null;
        save();
      }
    },
  };
}
