// 盤面生成（DOM なし）。check.ts からも使う
export const rnd = (n: number) => (Math.random() * n) | 0;
export const shuffle = <T>(a: T[]): T[] => {
  for (let i = a.length - 1; i > 0; i--) {
    const j = rnd(i + 1);
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
};
export const range = (n: number) => [...Array(n).keys()];
