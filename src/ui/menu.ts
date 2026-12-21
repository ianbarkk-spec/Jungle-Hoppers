import { button, el, screen } from './dom';

export function showInstallCard(root: HTMLElement, onDone: () => void): void {
  const s = screen(root, 'install');
  const card = el('div', 'card');
  card.append(
    el('h1', '', 'Jungle Hoppers'),
    el('p', '', 'Put the game on your Home Screen first. It plays full screen and keeps your save safe.'),
    el('ol', ''),
  );
  const ol = card.querySelector('ol')!;
  for (const t of ['Tap the Share button (the square with an arrow).', 'Tap "Add to Home Screen".', 'Open Jungle Hoppers from your Home Screen.']) ol.appendChild(el('li', '', t));
  card.appendChild(button('Play anyway', () => { s.remove(); onDone(); }, 'ghost'));
  s.appendChild(card);
}

export function showMenu(root: HTMLElement, h: { solo(): void; host(): void; join(): void; look(): void }, info: { bugs: number; relics: number; trophies: number; version: string }): () => void {
  const s = screen(root, 'menu');
  const box = el('div', 'menu-box');
  const title = el('h1', 'title'); title.append(el('span', '', 'JUNGLE'), el('span', 'title2', 'HOPPERS'));
  box.append(title,
    button('Play Alone', h.solo, 'big'), button('Start a Room', h.host, 'big'), button('Join a Room', h.join, 'big'), button('Change Look', h.look, 'ghost'),
    el('div', 'menu-info', `✦ ${info.bugs}   ◆ ${info.relics}   stripes ${info.trophies}`),
    el('div', 'menu-version', `version ${info.version}`));
  s.appendChild(box);
  return () => s.remove();
}

export function showMessage(root: HTMLElement, title: string, text: string, buttons: { label: string; go(): void }[]): () => void {
  const s = screen(root, 'message');
  const card = el('div', 'card');
  card.append(el('h2', '', title), el('p', '', text));
  const row = el('div', 'row');
  for (const b of buttons) row.appendChild(button(b.label, () => { s.remove(); b.go(); }, 'big'));
  card.appendChild(row); s.appendChild(card);
  return () => s.remove();
}
