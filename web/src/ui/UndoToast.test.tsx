// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { UndoToast } from './UndoToast';

function renderToast(message = 'Task deleted') {
  const onUndo = vi.fn();
  const onDismiss = vi.fn();
  render(<UndoToast message={message} onUndo={onUndo} onDismiss={onDismiss} />);
  return { onUndo, onDismiss };
}

beforeEach(() => vi.useFakeTimers());

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe('the undo toast', () => {
  it('announces itself without stealing focus', () => {
    renderToast();

    expect(screen.getByRole('status').textContent).toContain('Task deleted');
    expect(document.activeElement).toBe(document.body);
  });

  it('undoes once and then gets out of the way', () => {
    const { onUndo, onDismiss } = renderToast();

    fireEvent.click(screen.getByRole('button', { name: 'Undo' }));

    expect(onUndo).toHaveBeenCalledTimes(1);
    expect(onDismiss).toHaveBeenCalledTimes(1);
  });

  it('leaves on its own if nobody touches it', () => {
    const { onDismiss } = renderToast();

    expect(onDismiss).not.toHaveBeenCalled();
    act(() => void vi.advanceTimersByTime(6000));

    expect(onDismiss).toHaveBeenCalledTimes(1);
  });

  it('gives a new message its own full time rather than the leftovers', () => {
    const onDismiss = vi.fn();
    const { rerender } = render(
      <UndoToast message="Task deleted" onUndo={() => {}} onDismiss={onDismiss} />,
    );

    act(() => void vi.advanceTimersByTime(5000));
    rerender(<UndoToast message="Daily task stopped" onUndo={() => {}} onDismiss={onDismiss} />);
    act(() => void vi.advanceTimersByTime(5000));

    expect(onDismiss).not.toHaveBeenCalled();
    act(() => void vi.advanceTimersByTime(1000));
    expect(onDismiss).toHaveBeenCalledTimes(1);
  });

  it('is undone by a button, never by a gesture', () => {
    renderToast();

    expect(screen.getByRole('button', { name: 'Undo' }).tagName).toBe('BUTTON');
  });
});
