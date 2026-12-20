import { button, el, screen } from './dom';

export function showResults(root: HTMLElement, r: { bugs: number; relics: boolean[]; newMove: boolean; canReplay: boolean; onReplay(): void; onMenu(): void }): () => void {
  const s = screen(root, 'results');
  const card = el('div', 'card');
  card.append(el('h2', '', 'Old Scar is beaten'), el('p', 'big-line', `✦ ${r.bugs} glow-bugs`),
    el('p', 'big-line', 'Relics  ' + r.relics.map(x => x ? '◆' : '◇').join(' ')));
  if (r.newMove) card.appendChild(el('p', 'reward', 'New move: Long Leap'));
  card.appendChild(el('p', 'reward', 'A tiger stripe is sewn onto your coat'));
  const row = el('div', 'row');
  if (r.canReplay) row.appendChild(button('Play Again', () => { s.remove(); r.onReplay(); }, 'big'));
  row.appendChild(button('Main Menu', () => { s.remove(); r.onMenu(); }, 'big'));
  card.appendChild(row); s.appendChild(card);
  return () => s.remove();
}
