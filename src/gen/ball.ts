import { range, shuffle } from './common.ts';

// ── ボムスコ：フラスコ（下から BALL_CAP 個まで）に色のボールを仕分ける ──
// 動かすと、一番上に続いている同じ色がまとめて、入るだけ移る。行き先は空か、一番上が同じ色のときだけ
export const BALL_CAP = 4,
  BALL_MAX_LV = 20,
  BALL_COLORS = 11;
export type Tubes = number[][]; // フラスコごとに、下から順のボールの色
/** Lv ごとの色の数。3色（Lv.1）〜 11色（Lv.20）を20段に割り振る（同じ色の数が2〜3段続く） */
export const ballColors = (lv: number) =>
  3 + Math.floor(((Math.min(Math.max(lv, 1), BALL_MAX_LV) - 1) * (BALL_COLORS - 2)) / BALL_MAX_LV);
/** 難易度ごとの空のフラスコの数（かんたん・ふつう・むずかしい・ゲキムズ） */
export const BALL_EMPTY = [4, 3, 2, 1];
/** 一番上に続いている同じ色の数 */
export const topRun = (t: number[]) => {
  let n = 0;
  while (n < t.length && t[t.length - 1 - n] === t[t.length - 1]) n++;
  return n;
};
/** from から to へ動かせる数（動かせなければ 0） */
export function ballCanMove(tubes: Tubes, from: number, to: number, cap = BALL_CAP) {
  const a = tubes[from],
    b = tubes[to];
  if (from === to || !a.length || b.length >= cap || (b.length && b[b.length - 1] !== a[a.length - 1])) return 0;
  return Math.min(topRun(a), cap - b.length);
}
/** 動かせる手が1つでもあるか（なければ詰み） */
export const ballAnyMove = (tubes: Tubes, cap = BALL_CAP) =>
  tubes.some((_, i) => tubes.some((_, j) => ballCanMove(tubes, i, j, cap) > 0));
/** 並び（フラスコの順番は問わない） */
export const ballKey = (tubes: Tubes) =>
  tubes
    .map((t) => t.join(','))
    .sort()
    .join('|');
const ballFull = (t: number[], cap = BALL_CAP) => t.length === cap && t.every((c) => c === t[0]);
export const ballDone = (tubes: Tubes, cap = BALL_CAP) => tubes.every((t) => !t.length || ballFull(t, cap));
/** goal（既定はクリア）にたどり着く手順を返す。たどり着けなければ null、budget 局面を調べても分からなければ undefined */
export function ballSolve(
  start: Tubes,
  cap = BALL_CAP,
  budget = 200000,
  goal = (ts: Tubes) => ballDone(ts, cap),
): [number, number][] | null | undefined {
  const seen = new Set<string>(),
    path: [number, number][] = [];
  let left = budget;
  const go = (ts: Tubes): boolean => {
    if (goal(ts)) return true;
    const k = ballKey(ts);
    if (seen.has(k) || --left < 0) return false;
    seen.add(k);
    const moves: [number, number, number][] = [];
    for (let i = 0; i < ts.length; i++)
      for (let j = 0; j < ts.length; j++) {
        const n = ballCanMove(ts, i, j, cap);
        if (!n) continue;
        const a = ts[i],
          b = ts[j];
        if (!b.length && a.every((c) => c === a[0])) continue; // 1色だけのフラスコを空へ移しても意味がない
        // 同じ色の上へ積む手・フラスコを1色で満たす手を先に試す
        moves.push([
          i,
          j,
          (b.length ? 2 : 0) +
            (b.length + n === cap && b.every((c) => c === a[a.length - 1]) ? 2 : 0) +
            (n === a.length ? 1 : 0),
        ]);
      }
    moves.sort((x, y) => y[2] - x[2]);
    for (const [i, j] of moves) {
      const n = ballCanMove(ts, i, j, cap),
        next = ts.map((t) => [...t]);
      next[j].push(...next[i].splice(next[i].length - n));
      path.push([i, j]);
      if (go(next)) return true;
      path.pop();
    }
    return false;
  };
  return go(start) ? path : left < 0 ? undefined : null;
}
/** 見込みなし：手は残っていても、どう動かしても、もう1本もそろえられない。調べきれなければ見込みなしとしない */
export const ballHopeless = (tubes: Tubes, cap = BALL_CAP) =>
  ballSolve(tubes, cap, 20000, (ts) => ts.some((t) => ballFull(t, cap))) === null;
/** 盤面の易しさの目安：コツ（同じ色の上に積む手を先に、同じ並びには戻らない）だけで打って、runs 回のうち何割クリアできるか */
export function ballEase(start: Tubes, runs = 20) {
  let won = 0;
  for (let r = 0; r < runs; r++) {
    let ts = start.map((t) => [...t]);
    const seen = new Set([ballKey(ts)]);
    for (;;) {
      ts = ts.filter((t) => !ballFull(t));
      if (ts.every((t) => !t.length)) {
        won++;
        break;
      }
      let best: [number, number, number] | null = null,
        top = -1;
      for (let i = 0; i < ts.length; i++)
        for (let j = 0; j < ts.length; j++) {
          const n = ballCanMove(ts, i, j);
          if (!n || (!ts[j].length && ts[i].every((c) => c === ts[i][0]))) continue;
          const next = ts.map((t) => [...t]);
          next[j].push(...next[i].splice(next[i].length - n));
          if (seen.has(ballKey(next))) continue;
          const score = (ts[j].length ? 10 : 0) + (n === ts[i].length ? 3 : 0) + Math.random(); // 同じ点はでたらめに選ぶ
          if (score > top) {
            top = score;
            best = [i, j, n];
          }
        }
      if (!best) break;
      const [i, j, n] = best;
      ts[j].push(...ts[i].splice(ts[i].length - n));
      seen.add(ballKey(ts));
    }
  }
  return won / runs;
}
/** Lv・空のフラスコ empty 本の盤面を作る。最初から1色で埋まったフラスコはなく、必ず解ける。
 *  同じ色の数の段のうち、後の段ほど難しい（コツだけでは解けにくい）盤面を選ぶ */
export function ballGenerate(lv: number, empty = 2): Tubes {
  const k = ballColors(lv);
  const same = range(BALL_MAX_LV)
    .map((i) => i + 1)
    .filter((l) => ballColors(l) === k);
  const pos = same.indexOf(lv) / Math.max(1, same.length - 1); // 0（易しめを選ぶ）〜 1（難しめを選ぶ）
  // ponytail: 候補は5枚までを時間で区切る（空1本・11色は1枚 0.3 秒かかる）。遅い端末では候補が減って、選ぶ幅が狭まるだけ
  const cands: { t: Tubes; e: number }[] = [],
    t0 = performance.now();
  while (!cands.length || (cands.length < 5 && performance.now() - t0 < 300)) {
    const balls = shuffle(range(k).flatMap((c) => Array(BALL_CAP).fill(c) as number[]));
    const tubes: Tubes = [
      ...range(k).map((i) => balls.slice(i * BALL_CAP, (i + 1) * BALL_CAP)),
      ...range(empty).map(() => []),
    ];
    if (tubes.some((t) => t.length && t.every((c) => c === t[0]))) continue;
    if (tubes.some((t) => topRun(t) >= 3)) continue; // 最初から3個並んでいると簡単すぎる
    if (ballSolve(tubes)) cands.push({ t: tubes, e: ballEase(tubes) });
  }
  cands.sort((a, b) => b.e - a.e); // 易しい順
  return cands[Math.round(pos * (cands.length - 1))].t;
}
