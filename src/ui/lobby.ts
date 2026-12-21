import type { Roster } from '../net/protocol';
import { normaliseCode } from '../net/protocol';
import { COATS } from '../render/toon';
import { button, el, screen } from './dom';

/** turn a refusal reason or an error message into words a player can act on */
export function joinMessage(reason: string): string {
  switch (reason) {
    case 'full': return 'That room is full';
    case 'version': return 'That room is on a different version — close the game on both devices and open it again, then check the version numbers on the menu match';
    case 'duplicate': return 'You are already in that room';
    case 'No game found with that code': return reason;
  }
  if (/reach the game service/.test(reason)) return reason;
  return 'Could not join. Check the code and try again';
}

export type LobbyView = { setRoster(r: Roster, myId: string | null): void; setStatus(t: string): void; close(): void };

export function showLobby(root: HTMLElement, opts: { code: string; host: boolean; onStart?: () => void; onLeave: () => void }): LobbyView {
  const s = screen(root, 'lobby');
  const card = el('div', 'card');
  card.append(el('div', 'lobby-label', opts.host ? 'Tell your friends this code' : 'Room'), el('div', 'code', opts.code));
  const list = el('div', 'roster');
  const status = el('div', 'status', opts.host ? 'Waiting for friends… you can also start now.' : 'Waiting for the host to start…');
  const row = el('div', 'row');
  row.appendChild(button('Leave', () => { s.remove(); opts.onLeave(); }, 'ghost'));
  if (opts.host && opts.onStart) row.appendChild(button('Start', opts.onStart, 'big start'));
  card.append(list, status, row); s.appendChild(card);
  return {
    setRoster(r, myId) {
      list.replaceChildren(...r.map((p, i) => {
        const d = el('div', 'player');
        const sw = el('span', 'dot'); sw.style.background = '#' + COATS[p.appearance.coat % COATS.length].toString(16).padStart(6, '0');
        d.append(sw, el('span', '', `Hopper ${i + 1}` + (p.id === myId ? ' (you)' : '') + (i === 0 ? ' — host' : '')));
        return d;
      }));
      for (let i = r.length; i < 4; i++) list.appendChild(el('div', 'player empty', 'empty'));
    },
    setStatus(t) { status.textContent = t; },
    close() { s.remove(); },
  };
}

/** four big letter boxes */
export function showJoin(root: HTMLElement, onJoin: (code: string) => void, onBack: () => void): { setError(t: string | null): void; setBusy(b: boolean): void; close(): void } {
  const s = screen(root, 'join');
  const card = el('div', 'card');
  card.appendChild(el('div', 'lobby-label', 'Type the room code'));
  const input = el('input', 'code-input');
  input.type = 'text'; input.maxLength = 4; input.autocapitalize = 'characters'; input.autocomplete = 'off'; input.spellcheck = false;
  input.setAttribute('autocorrect', 'off'); input.setAttribute('inputmode', 'text'); input.setAttribute('aria-label', 'Room code'); input.dataset.ui = '1';
  input.addEventListener('input', () => { input.value = normaliseCode(input.value); err.hidden = true; go.disabled = input.value.length !== 4; });
  const err = el('div', 'error'); err.hidden = true;
  const row = el('div', 'row');
  let busy = false;
  const submit = () => { if (!busy && input.value.length === 4) onJoin(input.value); };
  const go = button('Join', submit, 'big');
  go.disabled = true;
  row.append(button('Back', () => { s.remove(); onBack(); }, 'ghost'), go);
  card.append(input, err, row); s.appendChild(card);
  input.addEventListener('keydown', (e) => { if (e.key === 'Enter') submit(); });
  setTimeout(() => input.focus(), 50);
  return {
    setError(t) { err.hidden = !t; err.textContent = t ?? ''; },
    setBusy(b) { busy = b; go.disabled = b || input.value.length !== 4; go.textContent = b ? 'Joining…' : 'Join'; },
    close() { s.remove(); },
  };
}
