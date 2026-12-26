// @vitest-environment jsdom
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { TypeBadge } from './TypeBadge';

afterEach(cleanup);

describe('the type badge', () => {
  it('shows the letter', () => {
    render(<TypeBadge type="A" onCycle={() => {}} />);

    expect(screen.getByRole('button', { name: /type a/i }).textContent).toBe('A');
  });

  it('cycles A to B to C and back to A', () => {
    const cycled = vi.fn();
    const { rerender } = render(<TypeBadge type="A" onCycle={cycled} />);

    for (const [from, to] of [
      ['A', 'B'],
      ['B', 'C'],
      ['C', 'A'],
    ] as const) {
      rerender(<TypeBadge type={from} onCycle={cycled} />);
      fireEvent.click(screen.getByRole('button'));
      expect(cycled).toHaveBeenLastCalledWith(to);
    }
  });

  it('is inert text when the type cannot change, not a dead button', () => {
    render(<TypeBadge type="C" />);

    expect(screen.queryByRole('button')).toBeNull();
    expect(screen.getByLabelText('Type C').textContent).toBe('C');
  });

  it('keeps a 44px target so a thumb can hit it', () => {
    const css = readFileSync(join(import.meta.dirname, 'TypeBadge.css'), 'utf8');

    expect(css).toMatch(/min-width:\s*44px/);
    expect(css).toMatch(/min-height:\s*44px/);
  });
});
