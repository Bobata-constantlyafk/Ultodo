// Applying a theme sets two attributes on <html>. Nothing else: no classes on
// components, no inline styles, no colour held in JavaScript. Every value comes
// from tokens.css, which is what makes a theme swappable without touching the app.

import type { ColorMode, ThemeName } from '@ultodo/shared/types';

export type ResolvedMode = 'light' | 'dark';

export const defaultTheme: ThemeName = 'synthwave'; // R11.11
export const defaultColorMode: ColorMode = 'system';

export function resolveMode(mode: ColorMode, prefersDark: boolean): ResolvedMode {
  if (mode === 'system') return prefersDark ? 'dark' : 'light';
  return mode;
}

export function applyTheme(
  root: HTMLElement,
  theme: ThemeName,
  mode: ColorMode,
  prefersDark: boolean,
): void {
  root.dataset.theme = theme;
  root.dataset.mode = resolveMode(mode, prefersDark);
}

export function prefersDarkNow(): boolean {
  return window.matchMedia('(prefers-color-scheme: dark)').matches;
}
