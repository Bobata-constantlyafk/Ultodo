// Guards the theme contract against the CSS itself: every theme must exist in both
// modes, and all four must declare the same variables, so no combination can be
// missing a colour. Also keeps the font budget honest.

import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const themeDir = import.meta.dirname;
const fontDir = join(themeDir, '../fonts');

const tokens = readFileSync(join(themeDir, 'tokens.css'), 'utf8');
const fontFaces = readFileSync(join(themeDir, 'fonts.css'), 'utf8');

const combinations = [
  ['synthwave', 'dark'],
  ['synthwave', 'light'],
  ['chrome', 'light'],
  ['chrome', 'dark'],
] as const;

function variablesOf(theme: string, mode: string): string[] {
  const selector = `[data-theme='${theme}'][data-mode='${mode}']`;
  const start = tokens.indexOf(selector);
  if (start === -1) return [];

  const block = tokens.slice(tokens.indexOf('{', start) + 1, tokens.indexOf('}', start));
  return [...block.matchAll(/(--[a-z-]+)\s*:/g)].map((match) => match[1] ?? '').sort();
}

describe('themes', () => {
  it.each(combinations)('declares %s in %s mode', (theme, mode) => {
    expect(variablesOf(theme, mode).length).toBeGreaterThan(0);
  });

  it('declares the same variables in every theme and mode', () => {
    const [first, ...rest] = combinations.map(([theme, mode]) => variablesOf(theme, mode));

    for (const other of rest) {
      // --grid-texture is deliberately dark-only; it falls back to none in :root.
      expect(other.filter((name) => name !== '--grid-texture')).toEqual(
        first?.filter((name) => name !== '--grid-texture'),
      );
    }
  });

  it('gives each task kind its own colour (R4.10)', () => {
    for (const [theme, mode] of combinations) {
      const names = variablesOf(theme, mode);
      expect(names).toContain('--primary');
      expect(names).toContain('--secondary');
      expect(names).toContain('--accent');
    }
  });

  it('keeps the brand green out of the themes (DECISIONS #19)', () => {
    for (const [theme, mode] of combinations) {
      expect(variablesOf(theme, mode)).not.toContain('--brand-green');
    }
    expect(tokens).toContain('--brand-green');
  });

  it('puts the grid texture on dark grounds only', () => {
    expect(variablesOf('synthwave', 'dark')).toContain('--grid-texture');
    expect(variablesOf('synthwave', 'light')).not.toContain('--grid-texture');
    expect(variablesOf('chrome', 'dark')).toContain('--grid-texture');
    expect(variablesOf('chrome', 'light')).not.toContain('--grid-texture');
  });

  it('uses no blur anywhere (R11.18)', () => {
    expect(tokens).not.toMatch(/blur\(/);
  });
});

describe('fonts', () => {
  const files = readdirSync(fontDir).filter((name) => name.endsWith('.woff2'));

  it('ships all three faces', () => {
    expect(fontFaces).toContain("font-family: 'Unbounded'");
    expect(fontFaces).toContain("font-family: 'Onest'");
    expect(fontFaces).toContain("font-family: 'JetBrains Mono'");
  });

  it('carries Cyrillic as well as Latin', () => {
    expect(files.filter((name) => name.includes('cyrillic')).length).toBe(3);
    expect(files.filter((name) => name.includes('latin')).length).toBe(3);
  });

  it('declares a face for every file it ships', () => {
    expect(fontFaces.match(/@font-face/g)).toHaveLength(files.length);
  });

  it.each([
    ['jetbrains-mono', 2],
    ['onest', 2],
    ['unbounded', 2],
  ])('has %s in %i slices', (family, count) => {
    expect(files.filter((name) => name.startsWith(family))).toHaveLength(count);
  });

  // Onest carries the body text, where the weight actually varies, so it ships as a
  // variable face rather than one static file per weight.
  it('declares the whole weight axis for the variable body face', () => {
    expect(fontFaces).toMatch(/font-family: 'Onest';[\s\S]*?font-weight: 100 900;/);
  });

  it('ships no duplicate font files', () => {
    const sizes = files.map((name) => statSync(join(fontDir, name)).size);
    expect(new Set(sizes).size).toBe(sizes.length);
  });

  it('keeps every file under 40KB', () => {
    const oversized = files
      .map((name) => ({ name, kb: statSync(join(fontDir, name)).size / 1024 }))
      .filter((file) => file.kb >= 40);

    expect(oversized).toEqual([]);
  });

  it('is served from the repo, not a CDN', () => {
    expect(fontFaces).not.toContain('https://');
  });
});
