// @vitest-environment jsdom
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { Check } from './Check';
import { Logo } from './Logo';

const publicDir = join(import.meta.dirname, '../../public');

afterEach(cleanup);

describe('the mark', () => {
  it('thickens below the size where a thin stroke breaks up', () => {
    const { container, rerender } = render(<Check size={40} />);
    const large = container.querySelector('svg')?.getAttribute('stroke-width');

    rerender(<Check size={17} />);
    const small = container.querySelector('svg')?.getAttribute('stroke-width');

    expect(Number(small)).toBeGreaterThan(Number(large));
  });

  it('stays angular - no rounded joins', () => {
    const { container } = render(<Check size={40} />);
    const svg = container.querySelector('svg');

    expect(svg?.getAttribute('stroke-linejoin')).toBe('miter');
    expect(svg?.getAttribute('stroke-linecap')).toBe('butt');
  });

  it('has a short left arm and a long right arm, not a symmetrical tick', () => {
    const { container } = render(<Check size={40} />);
    const [x0 = 0, y0 = 0, x1 = 0, y1 = 0, x2 = 0, y2 = 0] =
      (container.querySelector('path')?.getAttribute('d') ?? '').match(/[\d.]+/g)?.map(Number) ??
      [];

    const left = Math.hypot(x1 - x0, y1 - y0);
    const right = Math.hypot(x2 - x1, y2 - y1);

    expect(right).toBeGreaterThan(left * 1.8);
  });
});

describe('the logo', () => {
  it('reads as ULTODO to a screen reader', () => {
    render(<Logo />);

    expect(screen.getByRole('img', { name: 'ULTODO' })).toBeTruthy();
  });

  it('never spells a letter U - the mark stands in for it', () => {
    const { container } = render(<Logo />);

    expect(container.textContent).toBe('LTODO');
  });

  it('runs the green down the mark, the O of TO and the D of DO', () => {
    const { container } = render(<Logo />);
    const green = [...container.querySelectorAll('.logo-green')].map((node) => node.textContent);

    expect(green).toEqual(['O', 'D']);
    expect(container.querySelector('.logo-line svg')).toBeTruthy();
  });
});

describe('the installable icon', () => {
  const manifest = JSON.parse(
    readFileSync(join(publicDir, 'manifest.webmanifest'), 'utf8'),
  ) as { name: string; display: string; icons: Array<{ src: string; sizes: string }> };

  it('is a standalone app named ULTODO', () => {
    expect(manifest.name).toBe('ULTODO');
    expect(manifest.display).toBe('standalone');
  });

  it('ships every icon it promises', () => {
    for (const icon of manifest.icons) {
      expect(() => readFileSync(join(publicDir, icon.src.replace('/', '')))).not.toThrow();
    }
  });

  it('carries the 180px icon iOS asks for by name', () => {
    const png = readFileSync(join(publicDir, 'apple-touch-icon.png'));

    // PNG header: width and height are big-endian at bytes 16 and 20.
    expect(png.readUInt32BE(16)).toBe(180);
    expect(png.readUInt32BE(20)).toBe(180);
  });

  it('declares a maskable icon, so Android does not box the mark', () => {
    const maskable = JSON.parse(readFileSync(join(publicDir, 'manifest.webmanifest'), 'utf8')) as {
      icons: Array<{ purpose?: string }>;
    };

    expect(maskable.icons.some((icon) => icon.purpose === 'maskable')).toBe(true);
  });
});
