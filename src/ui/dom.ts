export function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls = '', text = ''): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text) e.textContent = text;
  return e;
}
/** a big button that works with touch and mouse; marked data-ui so the game controls ignore touches on it */
export function button(label: string, onTap: () => void, cls = ''): HTMLButtonElement {
  const b = el('button', 'btn ' + cls, label);
  b.type = 'button'; b.dataset.ui = '1';
  b.addEventListener('click', (e) => { e.preventDefault(); onTap(); });
  return b;
}
/** a full-screen panel */
export function screen(root: HTMLElement, cls = ''): HTMLDivElement {
  const s = el('div', 'screen ' + cls);
  s.dataset.ui = '1';
  root.appendChild(s);
  return s;
}
