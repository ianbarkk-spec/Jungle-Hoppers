import { button, el } from './dom';

export type Mate = { name: string; hearts: number; down: boolean };

/** Hearts, glow-bugs, relics, teammates, boss bar, subtitles and prompts. */
export class Hud {
  readonly el: HTMLElement;
  private hearts: HTMLElement[] = [];
  private bugs: HTMLElement;
  private relics: HTMLElement[] = [];
  private team: HTMLElement;
  private boss: HTMLElement;
  private bossFill: HTMLElement;
  private bossName: HTMLElement;
  private sub: HTMLElement;
  private prompt: HTMLElement;
  private toastEl: HTMLElement;
  private toastTimer: ReturnType<typeof setTimeout> | null = null;
  private cross: HTMLElement;
  private ammo: HTMLElement;

  constructor(root: HTMLElement, onPause: () => void) {
    const h = this.el = el('div', 'hud');
    h.setAttribute('style', 'padding:calc(env(safe-area-inset-top) + 8px) calc(env(safe-area-inset-right) + 10px) calc(env(safe-area-inset-bottom) + 8px) calc(env(safe-area-inset-left) + 10px)');
    const top = el('div', 'hud-top');
    const left = el('div', 'hud-left');
    const hr = el('div', 'hearts');
    for (let i = 0; i < 5; i++) { const x = el('span', 'heart full', '♥'); hr.appendChild(x); this.hearts.push(x); }
    const row = el('div', 'hud-row');
    this.bugs = el('span', 'bugs', '✦ 0');
    const rl = el('span', 'relics');
    for (let i = 0; i < 3; i++) { const x = el('span', 'relic', '◆'); rl.appendChild(x); this.relics.push(x); }
    row.append(this.bugs, rl);
    this.team = el('div', 'team');
    left.append(hr, row, this.team);
    const pause = button('II', onPause, 'pause');
    top.append(left, pause);
    this.boss = el('div', 'boss'); this.boss.hidden = true;
    this.bossName = el('div', 'boss-name', 'OLD SCAR'); this.boss.append(this.bossName);
    const bar = el('div', 'bar'); this.bossFill = el('div', 'fill'); bar.appendChild(this.bossFill); this.boss.appendChild(bar);
    this.prompt = el('div', 'prompt'); this.prompt.hidden = true;
    this.toastEl = el('div', 'toast'); this.toastEl.hidden = true;
    this.sub = el('div', 'subtitle'); this.sub.hidden = true;
    this.cross = el('div', 'cross'); this.cross.hidden = true;
    this.ammo = el('div', 'ammo'); this.ammo.hidden = true;
    h.append(top, this.boss, this.toastEl, this.prompt, this.sub, this.cross, this.ammo);
    root.appendChild(h);
  }

  setHearts(n: number) { this.hearts.forEach((h, i) => h.classList.toggle('full', i < n)); }
  setBugs(n: number) { this.bugs.textContent = '✦ ' + n; }
  setRelics(found: boolean[]) { this.relics.forEach((r, i) => r.classList.toggle('found', !!found[i])); }
  setTeam(mates: Mate[]) {
    this.team.replaceChildren(...mates.map(m => {
      const d = el('div', 'mate' + (m.down ? ' down' : ''));
      d.append(el('span', 'mate-name', m.name), el('span', 'mate-hearts', m.down ? 'DOWN' : '♥'.repeat(Math.max(0, m.hearts))));
      return d;
    }));
  }
  setBossName(name: string) { this.bossName.textContent = name; }
  /** fraction of health left, or null to hide the bar */
  setBoss(frac: number | null) {
    this.boss.hidden = frac === null;
    if (frac !== null) this.bossFill.style.width = Math.round(Math.max(0, Math.min(1, frac)) * 100) + '%';
  }
  subtitle(text: string | null) { this.sub.hidden = !text; this.sub.textContent = text ?? ''; }
  setPrompt(text: string | null) { this.prompt.hidden = !text; if (text) this.prompt.textContent = text; }
  toast(text: string, ms = 2200) {
    this.toastEl.textContent = text; this.toastEl.hidden = false;
    if (this.toastTimer) clearTimeout(this.toastTimer);
    this.toastTimer = setTimeout(() => { this.toastEl.hidden = true; }, ms);
  }
  /** blaster read-out: null hides it; `locked` turns the crosshair red when the aim has found a target */
  setBlaster(b: { ammo: number; max: number; reloading: boolean; locked: boolean } | null) {
    this.cross.hidden = !b; this.ammo.hidden = !b;
    if (!b) return;
    this.cross.classList.toggle('locked', b.locked);
    this.ammo.textContent = b.reloading ? 'reloading…' : '●'.repeat(b.ammo) + '○'.repeat(Math.max(0, b.max - b.ammo));
  }
  setVisible(v: boolean) { this.el.hidden = !v; }
  dispose() { if (this.toastTimer) clearTimeout(this.toastTimer); this.el.remove(); }
}
