import { button, el, screen } from './dom';

export function showPause(root: HTMLElement, o: { muted: boolean; note?: string; onResume(): void; onMute(m: boolean): void; onQuit(): void }): () => void {
  const s = screen(root, 'pause-screen');
  const card = el('div', 'card');
  card.appendChild(el('h2', '', 'Paused'));
  if (o.note) card.appendChild(el('p', '', o.note));
  let muted = o.muted;
  const snd = button(muted ? 'Sound: off' : 'Sound: on', () => { muted = !muted; snd.textContent = muted ? 'Sound: off' : 'Sound: on'; o.onMute(muted); }, 'ghost');
  card.append(button('Resume', () => { s.remove(); o.onResume(); }, 'big'), snd, button('Quit to Menu', () => { s.remove(); o.onQuit(); }, 'ghost'));
  s.appendChild(card);
  return () => s.remove();
}
