import { $, buzz, type Settings, saveSettings, settings, TAP } from './ui.ts';

// ── 設定シート（メニューと各ゲームの ⚙ から開く） ──
const dlg = $<HTMLDialogElement>('#settings');
const segs = [...dlg.querySelectorAll<HTMLElement>('.seg')];

function apply() {
  document.documentElement.dataset.edge = settings.edge;
  document.documentElement.dataset.dim = settings.dim;
  for (const seg of segs)
    for (const b of seg.querySelectorAll<HTMLElement>('button'))
      b.classList.toggle('on', settings[seg.dataset.key as keyof Settings] === b.dataset.v);
  dispatchEvent(new Event('resize')); // 余白が変わったので盤面を置き直す
}
for (const seg of segs)
  for (const b of seg.querySelectorAll<HTMLElement>('button'))
    b.onclick = () => {
      Object.assign(settings, { [seg.dataset.key!]: b.dataset.v });
      saveSettings();
      apply();
      if (seg.dataset.key === 'haptics') buzz(TAP); // オンにしたら振動で確かめられる（オフなら鳴らない）
    };
export const openSettings = () => dlg.showModal();
for (const b of document.querySelectorAll<HTMLElement>('[data-settings]')) b.onclick = openSettings;
$('#settingsClose').onclick = () => dlg.close();
apply();
