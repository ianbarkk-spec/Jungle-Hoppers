import type { PlayerInput } from '../core/types';

type Btn = 'hop' | 'attack' | 'slide' | 'grab' | 'dog' | 'fire';
const BUTTONS: { name: Btn; label: string; size: number; right: number; bottom: number; color: string }[] = [
  { name: 'hop', label: 'HOP', size: 96, right: 24, bottom: 24, color: '#3fbf6a' },
  { name: 'attack', label: 'HIT', size: 78, right: 132, bottom: 18, color: '#d9534f' },
  { name: 'slide', label: 'SLIDE', size: 68, right: 122, bottom: 108, color: '#d99a2b' },
  { name: 'grab', label: 'GRAB', size: 68, right: 30, bottom: 134, color: '#4a90d9' },
  { name: 'dog', label: 'DOG', size: 64, right: 128, bottom: 188, color: '#9a7b4f' },
  { name: 'fire', label: 'FIRE', size: 90, right: 228, bottom: 20, color: '#f08a24' },
];
const STICK_RADIUS = 60;
const DEAD_ZONE = 0.15;
const CAM_SENS = 0.005;

type TouchLike = { identifier: number; clientX: number; clientY: number; target: EventTarget | null };

/** On-screen stick (left 40% of the screen), camera drag (anywhere else) and five buttons. */
export class TouchControls {
  camPitch = 0.35;
  private root: HTMLElement;
  private layer: HTMLElement;
  private stickBase: HTMLElement;
  private stickKnob: HTMLElement;
  private stickId: number | null = null;
  private stickOrigin = { x: 0, y: 0 };
  private move = { x: 0, z: 0 };
  private camId: number | null = null;
  private camLast = { x: 0, y: 0 };
  private fireId: number | null = null;   // the finger on FIRE also aims: drag it to turn
  private fireLast = { x: 0, y: 0 };
  private camYaw = 0;
  private held = new Map<number, Btn>();
  private els = new Map<Btn, HTMLElement>();
  private handlers: [string, (e: Event) => void][] = [];

  constructor(root: HTMLElement) {
    this.root = root;
    const layer = this.layer = document.createElement('div');
    layer.className = 'tc-layer';
    layer.style.cssText = 'position:absolute;inset:0;touch-action:none;box-sizing:border-box;' +
      'padding:env(safe-area-inset-top) env(safe-area-inset-right) env(safe-area-inset-bottom) env(safe-area-inset-left);';
    const inner = document.createElement('div');
    inner.style.cssText = 'position:relative;width:100%;height:100%;';
    layer.appendChild(inner);
    for (const b of BUTTONS) {
      const el = document.createElement('div');
      el.dataset.btn = b.name;
      el.textContent = b.label;
      el.style.cssText = `position:absolute;right:${b.right}px;bottom:${b.bottom}px;border-radius:50%;` +
        `background:${b.color};opacity:.62;color:#fff;font:700 ${b.size > 80 ? 18 : 13}px -apple-system,system-ui,sans-serif;` +
        'display:flex;align-items:center;justify-content:center;border:3px solid rgba(255,255,255,.75);box-sizing:border-box;' +
        'text-shadow:0 1px 2px rgba(0,0,0,.6);touch-action:none;';
      el.style.width = b.size + 'px'; el.style.height = b.size + 'px';
      inner.appendChild(el);
      this.els.set(b.name, el);
    }
    const base = this.stickBase = document.createElement('div');
    base.style.cssText = `position:fixed;width:${STICK_RADIUS * 2}px;height:${STICK_RADIUS * 2}px;margin:-${STICK_RADIUS}px 0 0 -${STICK_RADIUS}px;` +
      'border-radius:50%;border:3px solid rgba(255,255,255,.5);background:rgba(255,255,255,.12);display:none;pointer-events:none;';
    const knob = this.stickKnob = document.createElement('div');
    knob.style.cssText = 'position:absolute;left:50%;top:50%;width:52px;height:52px;margin:-26px 0 0 -26px;border-radius:50%;background:rgba(255,255,255,.7);';
    base.appendChild(knob);
    layer.appendChild(base);
    root.appendChild(layer);

    const on = (type: string, fn: (ts: TouchLike[]) => void) => {
      const h = (e: Event) => {
        // touches on menus, the pause button and text boxes belong to the browser: preventing them would stop the tap from clicking
        const tgt = e.target as Element | null;
        if (tgt && !this.layer.contains(tgt) && tgt.closest?.('[data-ui]')) return;
        if (e.cancelable) e.preventDefault();
        fn(Array.from((e as unknown as { changedTouches: ArrayLike<TouchLike> }).changedTouches ?? []));
      };
      root.addEventListener(type, h, { passive: false });
      this.handlers.push([type, h]);
    };
    on('touchstart', ts => ts.forEach(t => this.start(t)));
    on('touchmove', ts => ts.forEach(t => this.moveTouch(t)));
    on('touchend', ts => ts.forEach(t => this.end(t)));
    on('touchcancel', ts => ts.forEach(t => this.end(t)));
  }

  private start(t: TouchLike) {
    const el = (t.target as Element | null)?.closest?.('[data-btn]') as HTMLElement | null;
    if (el && this.layer.contains(el)) {
      this.held.set(t.identifier, el.dataset.btn as Btn);
      el.style.opacity = '1';
      if (el.dataset.btn === 'fire') { this.fireId = t.identifier; this.fireLast = { x: t.clientX, y: t.clientY }; }
      return;
    }
    // touches that begin on other UI (menus, pause button) are not ours
    const tgt = t.target as Element | null;
    if (tgt && tgt !== this.root && !this.layer.contains(tgt) && tgt.closest?.('[data-ui]')) return;
    if (t.clientX < window.innerWidth * 0.4 && this.stickId === null) {
      this.stickId = t.identifier;
      this.stickOrigin = { x: t.clientX, y: t.clientY };
      this.move = { x: 0, z: 0 };
      this.stickBase.style.display = 'block';
      this.stickBase.style.left = t.clientX + 'px'; this.stickBase.style.top = t.clientY + 'px';
      this.stickKnob.style.transform = '';
    } else if (this.camId === null) {
      this.camId = t.identifier;
      this.camLast = { x: t.clientX, y: t.clientY };
    }
  }

  private moveTouch(t: TouchLike) {
    if (t.identifier === this.stickId) {
      let dx = (t.clientX - this.stickOrigin.x) / STICK_RADIUS, dy = (t.clientY - this.stickOrigin.y) / STICK_RADIUS;
      const m = Math.hypot(dx, dy);
      if (m > 1) { dx /= m; dy /= m; }
      this.stickKnob.style.transform = `translate(${dx * STICK_RADIUS}px,${dy * STICK_RADIUS}px)`;
      if (m < DEAD_ZONE) this.move = { x: 0, z: 0 };
      else this.move = { x: dx, z: -dy };
    } else if (t.identifier === this.fireId) {
      this.camYaw -= (t.clientX - this.fireLast.x) * CAM_SENS;
      this.camPitch = Math.max(-0.2, Math.min(1.0, this.camPitch + (t.clientY - this.fireLast.y) * CAM_SENS));
      this.fireLast = { x: t.clientX, y: t.clientY };
    } else if (t.identifier === this.camId) {
      this.camYaw -= (t.clientX - this.camLast.x) * CAM_SENS;
      this.camPitch = Math.max(-0.2, Math.min(1.0, this.camPitch + (t.clientY - this.camLast.y) * CAM_SENS));
      this.camLast = { x: t.clientX, y: t.clientY };
    }
  }

  private end(t: TouchLike) {
    if (t.identifier === this.stickId) {
      this.stickId = null; this.move = { x: 0, z: 0 }; this.stickBase.style.display = 'none';
    } else if (t.identifier === this.camId) {
      this.camId = null;
    }
    if (t.identifier === this.fireId) this.fireId = null;
    const b = this.held.get(t.identifier);
    if (b) {
      this.held.delete(t.identifier);
      if (![...this.held.values()].includes(b)) this.els.get(b)!.style.opacity = '.62';
    }
  }

  private down(b: Btn): boolean { for (const v of this.held.values()) if (v === b) return true; return false; }

  read(): PlayerInput {
    return {
      moveX: this.move.x, moveZ: this.move.z, camYaw: this.camYaw,
      hop: this.down('hop'), attack: this.down('attack'), slide: this.down('slide'), grab: this.down('grab'), dog: this.down('dog'), fire: this.down('fire'),
    };
  }

  /** drop every finger, e.g. when the game pauses */
  releaseAll(): void {
    this.held.clear(); this.stickId = null; this.camId = null; this.fireId = null; this.move = { x: 0, z: 0 };
    this.stickBase.style.display = 'none';
    for (const el of this.els.values()) el.style.opacity = '.62';
  }

  /** start a new game looking straight ahead */
  resetCamera(): void { this.camYaw = 0; this.camPitch = 0.35; }

  /** the FIRE button only appears once Hopper has a blaster */
  setFireVisible(v: boolean): void { const f = this.els.get('fire'); if (f) f.style.display = v ? 'flex' : 'none'; }

  setVisible(v: boolean): void { this.layer.style.display = v ? 'block' : 'none'; if (!v) this.releaseAll(); }

  dispose(): void {
    for (const [type, h] of this.handlers) this.root.removeEventListener(type, h);
    this.layer.remove();
  }
}
