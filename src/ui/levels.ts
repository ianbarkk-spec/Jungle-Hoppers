import { button, el, screen } from './dom';

export type LevelCard = { id: number; name: string; boss: string };

/** the map: one card per land, locked until the land before it is won */
export function showLevels(root: HTMLElement, o: { levels: LevelCard[]; unlocked: number; total: number; beaten: number[] }, onPick: (id: number) => void, onBack: () => void): () => void {
  const s = screen(root, 'levels');
  const card = el('div', 'card wide');
  card.appendChild(el('h2', '', 'Choose a land'));
  const grid = el('div', 'level-grid');
  for (const l of o.levels) {
    const locked = l.id > o.unlocked;
    const b = button('', () => { if (!locked) { s.remove(); onPick(l.id); } }, 'level-card' + (o.beaten.includes(l.id) ? ' beaten' : ''));
    b.disabled = locked;
    b.append(el('span', 'level-num', String(l.id)), el('span', 'level-name', l.name), el('span', 'level-boss', locked ? 'Beat the land before it first' : (o.beaten.includes(l.id) ? '★ ' : '') + l.boss));
    grid.appendChild(b);
  }
  card.appendChild(grid);
  const left = o.total - o.levels.length;
  if (left > 0) card.appendChild(el('p', 'level-more', `${left} more lands lie between here and the Tyrant’s hall. They are still being built.`));
  card.appendChild(button('Back', () => { s.remove(); onBack(); }, 'ghost'));
  s.appendChild(card);
  return () => s.remove();
}
