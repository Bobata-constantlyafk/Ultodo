// @vitest-environment jsdom
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { TickBox } from './TickBox';

afterEach(cleanup);

describe('the tick box', () => {
  it('says what it ticks', () => {
    render(<TickBox done={false} label="Pay the bill" onToggle={() => {}} />);

    expect(screen.getByRole('checkbox', { name: 'Pay the bill' })).toBeTruthy();
  });

  it('shows whether the task is done', () => {
    const { rerender } = render(<TickBox done={false} label="Pay" onToggle={() => {}} />);
    expect(screen.getByRole<HTMLInputElement>('checkbox').checked).toBe(false);

    rerender(<TickBox done label="Pay" onToggle={() => {}} />);
    expect(screen.getByRole<HTMLInputElement>('checkbox').checked).toBe(true);
  });

  it('reports the state it was moved to, both ways', () => {
    const toggled = vi.fn();
    const { rerender } = render(<TickBox done={false} label="Pay" onToggle={toggled} />);

    fireEvent.click(screen.getByRole('checkbox'));
    expect(toggled).toHaveBeenLastCalledWith(true);

    rerender(<TickBox done label="Pay" onToggle={toggled} />);
    fireEvent.click(screen.getByRole('checkbox'));
    expect(toggled).toHaveBeenLastCalledWith(false);
  });

  it('keeps a 44px target so a thumb can hit it', () => {
    const css = readFileSync(join(import.meta.dirname, 'TickBox.css'), 'utf8');

    expect(css).toMatch(/min-width:\s*44px/);
    expect(css).toMatch(/min-height:\s*44px/);
  });
});
