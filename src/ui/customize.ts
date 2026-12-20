import type { Appearance } from '../core/save';
import { BODIES, COATS, HAIR_COLORS, HAIR_STYLES, SKIN } from '../render/blocky';
import { button, el, screen } from './dom';

const hex = (c: number) => '#' + c.toString(16).padStart(6, '0');

/** five rows of choices down the left; the live Hopper shows through on the right */
export function showCustomize(root: HTMLElement, start: Appearance, onChange: (a: Appearance) => void, onDone: (a: Appearance) => void): () => void {
  const a: Appearance = { ...start };
  const s = screen(root, 'custom');
  const panel = el('div', 'custom-panel');
  const rows: { key: keyof Appearance; label: string; n: number; colors?: number[]; names?: string[] }[] = [
    { key: 'skin', label: 'Skin', n: SKIN.length, colors: SKIN },
    { key: 'hair', label: 'Hair', n: HAIR_STYLES, names: ['Short', 'None', 'Long', 'Bun', 'Stripe'] },
    { key: 'hairColor', label: 'Hair colour', n: HAIR_COLORS.length, colors: HAIR_COLORS },
    { key: 'coat', label: 'Coat', n: COATS.length, colors: COATS },
    { key: 'body', label: 'Build', n: BODIES.length, names: ['Slim', 'Medium', 'Broad'] },
  ];
  for (const r of rows) {
    const row = el('div', 'custom-row');
    row.appendChild(el('div', 'custom-label', r.label));
    const opts = el('div', 'custom-opts');
    const btns: HTMLElement[] = [];
    for (let i = 0; i < r.n; i++) {
      const b = button(r.names ? r.names[i] : '', () => { a[r.key] = i; btns.forEach((x, j) => x.classList.toggle('on', j === i)); onChange({ ...a }); }, r.colors ? 'swatch' : 'chip');
      if (r.colors) b.style.background = hex(r.colors[i]);
      if (a[r.key] === i) b.classList.add('on');
      btns.push(b); opts.appendChild(b);
    }
    row.appendChild(opts); panel.appendChild(row);
  }
  panel.appendChild(button('Done', () => { s.remove(); onDone({ ...a }); }, 'big'));
  s.appendChild(panel);
  return () => s.remove();
}
