import { button, el, screen } from './dom';

export function showResults(root: HTMLElement, r: { bugs: number; relics: boolean[]; newMove: boolean; boss: string; canReplay: boolean; next: string | null; onReplay(): void; onNext(): void; onMenu(): void }): () => void {
  const s = screen(root, 'results');
  const card = el('div', 'card');
  card.append(el('h2', '', `${r.boss} is beaten`), el('p', 'big-line', `✦ ${r.bugs} glow-bugs`),
    el('p', 'big-line', 'Relics  ' + r.relics.map(x => x ? '◆' : '◇').join(' ')));
  if (r.newMove) card.appendChild(el('p', 'reward', 'A new tiger stripe is sewn onto your coat'));
  if (r.next) card.appendChild(el('p', 'reward', `Unlocked: ${r.next}`));
  const row = el('div', 'row');
  if (r.canReplay && r.next) row.appendChild(button('Next Land', () => { s.remove(); r.onNext(); }, 'big start'));
  if (r.canReplay) row.appendChild(button('Play Again', () => { s.remove(); r.onReplay(); }, 'ghost'));
  row.appendChild(button('Main Menu', () => { s.remove(); r.onMenu(); }, 'big'));
  card.appendChild(row); s.appendChild(card);
  return () => s.remove();
}
