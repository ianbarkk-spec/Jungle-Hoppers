// @vitest-environment jsdom
import { describe, it, expect, beforeEach } from 'vitest';
import { installRotateCard, onViewportChange } from './rotate';
import { Hud } from './hud';
import { joinMessage } from './lobby';

function size(w: number, h: number) {
  Object.defineProperty(window, 'innerWidth', { value: w, configurable: true });
  Object.defineProperty(window, 'innerHeight', { value: h, configurable: true });
  window.dispatchEvent(new Event('resize'));
}
beforeEach(() => { document.body.innerHTML = ''; });

describe('rotate card', () => {
  it('shows in portrait and hides in landscape', () => {
    const root = document.createElement('div'); document.body.appendChild(root);
    size(844, 390);
    const card = installRotateCard(root);
    expect(card.el.hidden).toBe(true);
    size(390, 844); expect(card.el.hidden).toBe(false);
    expect(card.el.textContent).toMatch(/turn/i);
    size(844, 390); expect(card.el.hidden).toBe(true);
  });
  it('viewport changes fire on resize and on orientationchange', () => {
    let n = 0; const off = onViewportChange(() => n++);
    window.dispatchEvent(new Event('resize')); window.dispatchEvent(new Event('orientationchange'));
    expect(n).toBe(2);
    off(); window.dispatchEvent(new Event('resize')); expect(n).toBe(2);
  });
});

describe('HUD', () => {
  it('shows hearts, glow-bugs, relics, boss bar and subtitles', () => {
    const root = document.createElement('div'); document.body.appendChild(root);
    const hud = new Hud(root, () => {});
    hud.setHearts(3);
    expect(root.querySelectorAll('.heart.full').length).toBe(3); expect(root.querySelectorAll('.heart').length).toBe(5);
    hud.setBugs(42); expect(root.querySelector('.bugs')!.textContent).toContain('42');
    hud.setRelics([true, false, true]); expect(root.querySelectorAll('.relic.found').length).toBe(2);
    hud.setBoss(null); expect((root.querySelector('.boss') as HTMLElement).hidden).toBe(true);
    hud.setBoss(0.5); expect((root.querySelector('.boss') as HTMLElement).hidden).toBe(false);
    expect(root.querySelector('.boss')!.textContent).toContain('OLD SCAR');
    expect((root.querySelector('.boss .fill') as HTMLElement).style.width).toBe('50%');
    hud.subtitle('Tigers.'); expect(root.querySelector('.subtitle')!.textContent).toBe('Tigers.');
    hud.subtitle(null); expect((root.querySelector('.subtitle') as HTMLElement).hidden).toBe(true);
    hud.setTeam([{ name: 'Hopper 2', hearts: 2, down: false }]);
    expect(root.querySelectorAll('.mate').length).toBe(1);
    expect(root.querySelector('.hud')!.getAttribute('style') ?? '').toContain('safe-area-inset');
  });
});

describe('join messages are in plain words', () => {
  it('covers every refusal', () => {
    expect(joinMessage('full')).toBe('That room is full');
    expect(joinMessage('No game found with that code')).toBe('No game found with that code');
    expect(joinMessage('version')).toMatch(/different version/);
    expect(joinMessage('duplicate')).toMatch(/already/i);
    expect(joinMessage('whatever else')).toMatch(/try again/i);
  });
});

import { showJoin } from './lobby';
import { latestOnly } from './attempt';
describe('joining', () => {
  it('pressing Return twice only joins once', () => {
    const root = document.createElement('div'); document.body.appendChild(root);
    let joins = 0;
    const j = showJoin(root, () => { joins++; j.setBusy(true); }, () => {});
    const input = root.querySelector('input')!;
    input.value = 'ABCD'; input.dispatchEvent(new Event('input'));
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }));
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }));
    (root.querySelector('.btn.big') as HTMLButtonElement).click();
    expect(joins).toBe(1);
    j.setBusy(false);
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }));
    expect(joins).toBe(2);
  });
  it('an attempt that was cancelled or replaced knows it is stale', () => {
    const a = latestOnly();
    const first = a.begin(); expect(first()).toBe(true);
    const second = a.begin(); expect(first()).toBe(false); expect(second()).toBe(true);
    a.cancel(); expect(second()).toBe(false);
  });
});

import { showStory } from './story';
describe('story pages', () => {
  it('shows one page at a time, then calls done; Skip jumps to the end', () => {
    const root = document.createElement('div'); document.body.appendChild(root);
    let done = 0;
    showStory(root, ['one', 'two', 'three'], () => done++);
    const text = () => root.querySelector('.story-text')!.textContent;
    const tap = (label: string) => ([...root.querySelectorAll('button')].find(b => b.textContent === label) as HTMLButtonElement).click();
    expect(text()).toBe('one'); tap('Next'); expect(text()).toBe('two'); tap('Next'); expect(text()).toBe('three');
    expect(root.querySelector('.story-count')!.textContent).toBe('3 / 3');
    tap('Go!'); expect(done).toBe(1); expect(root.querySelector('.story')).toBeNull();
    showStory(root, ['a', 'b'], () => done++); tap('Skip'); expect(done).toBe(2);
    showStory(root, [], () => done++); expect(done).toBe(3);
  });
});

import { showLevels } from './levels';
describe('level map', () => {
  it('lists every built level, locks the ones not reached yet, and says how many are still to come', () => {
    const root = document.createElement('div'); document.body.appendChild(root);
    let picked = 0;
    showLevels(root, { levels: [{ id: 1, name: 'Jungle Edge', boss: 'OLD SCAR' }, { id: 2, name: 'The Mangrove Front', boss: 'MUDJAW' }, { id: 3, name: 'The Bamboo Road', boss: 'SERGEANT RATTLE' }], unlocked: 2, total: 22, beaten: [1] }, (id) => { picked = id; }, () => {});
    const cards = [...root.querySelectorAll('.level-card')] as HTMLButtonElement[];
    expect(cards.length).toBe(3);
    expect(cards[0].disabled).toBe(false); expect(cards[1].disabled).toBe(false); expect(cards[2].disabled).toBe(true);
    expect(cards[0].textContent).toContain('Jungle Edge'); expect(cards[0].classList.contains('beaten')).toBe(true);
    expect(root.textContent).toMatch(/19 more lands/);
    cards[2].click(); expect(picked).toBe(0);
    cards[1].click(); expect(picked).toBe(2);
  });
});
