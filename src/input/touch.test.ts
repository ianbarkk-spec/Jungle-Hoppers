// @vitest-environment jsdom
import { describe, it, expect, beforeEach } from 'vitest';
import { TouchControls } from './touch';

type T = { identifier: number; clientX: number; clientY: number; target: EventTarget };
function fire(el: Element, type: string, touches: T[]) {
  const e = new Event(type, { bubbles: true, cancelable: true });
  Object.defineProperty(e, 'changedTouches', { value: touches });
  el.dispatchEvent(e);
}
let root: HTMLElement, tc: TouchControls;
const W = 1000;
beforeEach(() => {
  document.body.innerHTML = '';
  Object.defineProperty(window, 'innerWidth', { value: W, configurable: true });
  Object.defineProperty(window, 'innerHeight', { value: 500, configurable: true });
  root = document.createElement('div'); document.body.appendChild(root);
  tc = new TouchControls(root);
});
const btn = (name: string) => root.querySelector(`[data-btn="${name}"]`)!;

describe('TouchControls', () => {
  it('has the five buttons, each at least 64 px', () => {
    for (const n of ['hop', 'attack', 'slide', 'grab', 'dog', 'fire']) {
      const b = btn(n) as HTMLElement;
      expect(b).toBeTruthy();
      expect(parseInt(b.style.width)).toBeGreaterThanOrEqual(64);
    }
  });
  it('a left touch dragged 60 px right is full right', () => {
    fire(root, 'touchstart', [{ identifier: 1, clientX: 100, clientY: 300, target: root }]);
    fire(root, 'touchmove', [{ identifier: 1, clientX: 160, clientY: 300, target: root }]);
    expect(tc.read().moveX).toBeCloseTo(1, 5); expect(tc.read().moveZ).toBeCloseTo(0, 5);
  });
  it('dragging up is forward, and past the edge is still 1', () => {
    fire(root, 'touchstart', [{ identifier: 1, clientX: 100, clientY: 300, target: root }]);
    fire(root, 'touchmove', [{ identifier: 1, clientX: 100, clientY: 100, target: root }]);
    expect(tc.read().moveZ).toBeCloseTo(1, 5);
  });
  it('inside the dead zone is zero', () => {
    fire(root, 'touchstart', [{ identifier: 1, clientX: 100, clientY: 300, target: root }]);
    fire(root, 'touchmove', [{ identifier: 1, clientX: 105, clientY: 303, target: root }]);
    expect(tc.read().moveX).toBe(0); expect(tc.read().moveZ).toBe(0);
  });
  it('stick and camera work together, and lifting one keeps the other', () => {
    fire(root, 'touchstart', [{ identifier: 1, clientX: 100, clientY: 300, target: root }]);
    fire(root, 'touchstart', [{ identifier: 2, clientX: 700, clientY: 150, target: root }]);
    fire(root, 'touchmove', [{ identifier: 1, clientX: 160, clientY: 300, target: root }, { identifier: 2, clientX: 800, clientY: 150, target: root }]);
    expect(tc.read().moveX).toBeCloseTo(1, 5);
    expect(tc.read().camYaw).toBeCloseTo(-100 * 0.005, 5);
    fire(root, 'touchend', [{ identifier: 2, clientX: 800, clientY: 150, target: root }]);
    expect(tc.read().moveX).toBeCloseTo(1, 5);
    fire(root, 'touchend', [{ identifier: 1, clientX: 160, clientY: 300, target: root }]);
    expect(tc.read().moveX).toBe(0);
    expect(tc.read().camYaw).toBeCloseTo(-0.5, 5);
  });
  it('a touch that starts on Hop and slides off keeps hop until that finger lifts', () => {
    fire(btn('hop'), 'touchstart', [{ identifier: 5, clientX: 900, clientY: 400, target: btn('hop') }]);
    expect(tc.read().hop).toBe(true);
    fire(root, 'touchmove', [{ identifier: 5, clientX: 500, clientY: 100, target: btn('hop') }]);
    expect(tc.read().hop).toBe(true);
    expect(tc.read().camYaw).toBe(0); // and it does not turn the camera
    fire(root, 'touchend', [{ identifier: 5, clientX: 500, clientY: 100, target: btn('hop') }]);
    expect(tc.read().hop).toBe(false);
  });
  it('two buttons can be held at once', () => {
    fire(btn('hop'), 'touchstart', [{ identifier: 5, clientX: 900, clientY: 400, target: btn('hop') }]);
    fire(btn('attack'), 'touchstart', [{ identifier: 6, clientX: 800, clientY: 420, target: btn('attack') }]);
    expect(tc.read().hop && tc.read().attack).toBe(true);
    fire(root, 'touchend', [{ identifier: 5, clientX: 900, clientY: 400, target: btn('hop') }]);
    expect(tc.read().hop).toBe(false); expect(tc.read().attack).toBe(true);
  });
  it('touchcancel releases everything', () => {
    fire(root, 'touchstart', [{ identifier: 1, clientX: 100, clientY: 300, target: root }]);
    fire(root, 'touchmove', [{ identifier: 1, clientX: 160, clientY: 300, target: root }]);
    fire(btn('grab'), 'touchstart', [{ identifier: 2, clientX: 900, clientY: 300, target: btn('grab') }]);
    fire(root, 'touchcancel', [{ identifier: 1, clientX: 0, clientY: 0, target: root }, { identifier: 2, clientX: 0, clientY: 0, target: btn('grab') }]);
    const r = tc.read();
    expect(r.moveX).toBe(0); expect(r.grab).toBe(false);
  });
  it('camera pitch is clamped', () => {
    fire(root, 'touchstart', [{ identifier: 2, clientX: 700, clientY: 100, target: root }]);
    fire(root, 'touchmove', [{ identifier: 2, clientX: 700, clientY: 5000, target: root }]);
    expect(tc.camPitch).toBeLessThanOrEqual(1.0); expect(tc.camPitch).toBeGreaterThanOrEqual(-0.2);
  });
  it('the controls sit inside the safe area', () => {
    const pad = (root.querySelector('.tc-layer') as HTMLElement).style.cssText;
    expect(pad).toContain('safe-area-inset');
  });
});

describe('touches on menus and the pause button', () => {
  it('are left alone so the tap still clicks, and never move the camera', () => {
    const b = document.createElement('button'); b.dataset.ui = '1'; root.appendChild(b);
    const e = new Event('touchstart', { bubbles: true, cancelable: true });
    Object.defineProperty(e, 'changedTouches', { value: [{ identifier: 9, clientX: 700, clientY: 100, target: b }] });
    b.dispatchEvent(e);
    expect(e.defaultPrevented).toBe(false);
    fire(root, 'touchmove', [{ identifier: 9, clientX: 600, clientY: 100, target: b }]);
    expect(tc.read().camYaw).toBe(0);
  });
  it('game touches are default-prevented so the page never scrolls or zooms', () => {
    const e = new Event('touchstart', { bubbles: true, cancelable: true });
    Object.defineProperty(e, 'changedTouches', { value: [{ identifier: 3, clientX: 700, clientY: 100, target: root }] });
    root.dispatchEvent(e);
    expect(e.defaultPrevented).toBe(true);
  });
});

describe('FIRE button', () => {
  it('shoots while held, and dragging the same finger turns the aim', () => {
    const f = btn('fire') as HTMLElement;
    expect(parseInt(f.style.width)).toBeGreaterThanOrEqual(80);
    fire(f, 'touchstart', [{ identifier: 4, clientX: 600, clientY: 330, target: f }]);
    expect(tc.read().fire).toBe(true);
    fire(root, 'touchmove', [{ identifier: 4, clientX: 500, clientY: 330, target: f }]);
    expect(tc.read().camYaw).toBeCloseTo(100 * 0.005, 5);
    expect(tc.read().fire).toBe(true);
    fire(root, 'touchend', [{ identifier: 4, clientX: 500, clientY: 330, target: f }]);
    expect(tc.read().fire).toBe(false);
    fire(root, 'touchmove', [{ identifier: 4, clientX: 300, clientY: 330, target: f }]);
    expect(tc.read().camYaw).toBeCloseTo(0.5, 5);
  });
});
