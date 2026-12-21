import { button, el, screen } from './dom';

/** Story pages, one at a time, along the bottom of the screen so the scene shows behind them. */
export function showStory(root: HTMLElement, pages: string[], onDone: () => void, lastLabel = 'Go!'): () => void {
  if (pages.length === 0) { onDone(); return () => {}; }
  const s = screen(root, 'story');
  const box = el('div', 'story-box');
  const text = el('p', 'story-text');
  const count = el('span', 'story-count');
  let i = 0;
  const finish = () => { s.remove(); onDone(); };
  const next = button('Next', () => { if (i >= pages.length - 1) finish(); else { i++; show(); } }, 'big');
  const skip = button('Skip', finish, 'ghost');
  const show = () => { text.textContent = pages[i]; count.textContent = `${i + 1} / ${pages.length}`; next.textContent = i >= pages.length - 1 ? lastLabel : 'Next'; skip.hidden = i >= pages.length - 1; };
  const row = el('div', 'story-row');
  row.append(skip, count, next);
  box.append(text, row); s.appendChild(box);
  show();
  return () => s.remove();
}
