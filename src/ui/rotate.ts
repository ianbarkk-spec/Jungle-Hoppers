import { el } from './dom';

/** calls fn whenever the screen size or orientation changes; returns a function that stops it */
export function onViewportChange(fn: () => void): () => void {
  window.addEventListener('resize', fn);
  window.addEventListener('orientationchange', fn);
  return () => { window.removeEventListener('resize', fn); window.removeEventListener('orientationchange', fn); };
}

/** a card that covers the game while the phone is held upright */
export function installRotateCard(root: HTMLElement): { el: HTMLElement; portrait(): boolean } {
  const card = el('div', 'rotate');
  card.dataset.ui = '1';
  card.append(el('div', 'rotate-icon', '⟳'), el('div', 'rotate-text', 'Turn your phone sideways to play'));
  root.appendChild(card);
  const portrait = () => window.innerHeight > window.innerWidth;
  const update = () => { card.hidden = !portrait(); };
  onViewportChange(update);
  update();
  return { el: card, portrait };
}
