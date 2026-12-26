// @vitest-environment jsdom
import type { ResolvedSubtask } from '@ultodo/shared/day';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { Subtasks } from './Subtasks';

const stamp = '2026-12-07T08:00:00.000Z';

function step(id: string, title: string, done: boolean): ResolvedSubtask {
  return {
    subtask: {
      id,
      taskId: 'task-1',
      title,
      position: 0,
      doneDate: null,
      tickedByParent: false,
      updatedAt: stamp,
      deletedAt: null,
    },
    done,
  };
}

function renderSteps(options: Partial<Parameters<typeof Subtasks>[0]> = {}) {
  const handlers = {
    onToggleSubtask: vi.fn(),
    onAddSubtask: vi.fn(),
    onDoneAdding: vi.fn(),
  };
  render(<Subtasks subtasks={[]} adding={false} {...handlers} {...options} />);
  return handlers;
}

afterEach(cleanup);

describe('the step list', () => {
  it('shows each step by its title', () => {
    renderSteps({ subtasks: [step('s1', 'Find the number', false)] });

    expect(screen.getByRole('button', { name: 'Find the number' })).toBeTruthy();
  });

  it('carries nothing on a step but its text', () => {
    renderSteps({ subtasks: [step('s1', 'Find the number', false)] });

    expect(screen.queryByRole('checkbox')).toBeNull();
    expect(screen.getByRole('button', { name: 'Find the number' }).textContent).toBe(
      'Find the number',
    );
  });

  it('marks a done step as pressed, so it reads as done rather than just looking it', () => {
    renderSteps({ subtasks: [step('s1', 'Done one', true), step('s2', 'Open one', false)] });

    expect(screen.getByRole('button', { name: 'Done one' }).getAttribute('aria-pressed')).toBe(
      'true',
    );
    expect(screen.getByRole('button', { name: 'Open one' }).getAttribute('aria-pressed')).toBe(
      'false',
    );
  });

  it('ticks and unticks from the bullet itself', () => {
    const handlers = renderSteps({
      subtasks: [step('s1', 'Open one', false), step('s2', 'Done one', true)],
    });

    fireEvent.click(screen.getByRole('button', { name: 'Open one' }));
    expect(handlers.onToggleSubtask).toHaveBeenLastCalledWith('s1', true);

    fireEvent.click(screen.getByRole('button', { name: 'Done one' }));
    expect(handlers.onToggleSubtask).toHaveBeenLastCalledWith('s2', false);
  });

  it('shows nothing at all when there are no steps and nothing is being added', () => {
    renderSteps();

    expect(screen.queryByRole('button')).toBeNull();
    expect(screen.queryByRole('textbox')).toBeNull();
  });
});

describe('adding a step', () => {
  it('offers an input only once adding has started', () => {
    renderSteps();
    expect(screen.queryByRole('textbox')).toBeNull();

    cleanup();
    renderSteps({ adding: true });
    expect(screen.getByRole('textbox', { name: 'Add a step' })).toBeTruthy();
  });

  it('adds on Enter and clears, ready for the next one', () => {
    const handlers = renderSteps({ adding: true });
    const input = screen.getByRole<HTMLInputElement>('textbox');

    fireEvent.change(input, { target: { value: 'Find the number' } });
    fireEvent.keyDown(input, { key: 'Enter' });

    expect(handlers.onAddSubtask).toHaveBeenCalledWith('Find the number');
    expect(input.value).toBe('');
    expect(document.activeElement).toBe(input);
  });

  it('adds one after another without closing', () => {
    const handlers = renderSteps({ adding: true });
    const input = screen.getByRole('textbox');

    for (const title of ['One', 'Two']) {
      fireEvent.change(input, { target: { value: title } });
      fireEvent.keyDown(input, { key: 'Enter' });
    }

    expect(handlers.onAddSubtask.mock.calls).toEqual([['One'], ['Two']]);
    expect(handlers.onDoneAdding).not.toHaveBeenCalled();
  });

  it('ignores an empty step', () => {
    const handlers = renderSteps({ adding: true });

    fireEvent.change(screen.getByRole('textbox'), { target: { value: '   ' } });
    fireEvent.keyDown(screen.getByRole('textbox'), { key: 'Enter' });

    expect(handlers.onAddSubtask).not.toHaveBeenCalled();
  });

  it('gives up on Escape', () => {
    const handlers = renderSteps({ adding: true });

    fireEvent.keyDown(screen.getByRole('textbox'), { key: 'Escape' });

    expect(handlers.onDoneAdding).toHaveBeenCalled();
  });
});
