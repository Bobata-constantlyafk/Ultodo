// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from 'vitest';
import { applyTheme, defaultColorMode, defaultTheme, resolveMode } from './theme';

describe('defaults', () => {
  it('starts on Synthwave (R11.11)', () => {
    expect(defaultTheme).toBe('synthwave');
  });

  it('follows the system for light or dark until told otherwise', () => {
    expect(defaultColorMode).toBe('system');
  });
});

describe('resolveMode', () => {
  it('follows the system when set to system', () => {
    expect(resolveMode('system', true)).toBe('dark');
    expect(resolveMode('system', false)).toBe('light');
  });

  it('ignores the system once a mode is chosen', () => {
    expect(resolveMode('light', true)).toBe('light');
    expect(resolveMode('dark', false)).toBe('dark');
  });
});

describe('applyTheme', () => {
  let root: HTMLElement;

  beforeEach(() => {
    root = document.createElement('div');
  });

  it('sets the theme and the resolved mode', () => {
    applyTheme(root, 'chrome', 'light', false);

    expect(root.dataset.theme).toBe('chrome');
    expect(root.dataset.mode).toBe('light');
  });

  it('resolves a system mode to a concrete one, so CSS never has to', () => {
    applyTheme(root, 'synthwave', 'system', true);

    expect(root.dataset.mode).toBe('dark');
  });

  // The contract: switching a theme sets variables, nothing else.
  it('adds no class and no inline style', () => {
    applyTheme(root, 'chrome', 'dark', false);

    expect(root.className).toBe('');
    expect(root.getAttribute('style')).toBeNull();
  });

  it('changes nothing but the two attributes it owns', () => {
    applyTheme(root, 'synthwave', 'dark', false);
    applyTheme(root, 'chrome', 'light', false);

    expect(root.getAttributeNames().sort()).toEqual(['data-mode', 'data-theme']);
  });

  it('is idempotent', () => {
    applyTheme(root, 'chrome', 'dark', false);
    const before = root.outerHTML;
    applyTheme(root, 'chrome', 'dark', false);

    expect(root.outerHTML).toBe(before);
  });
});
