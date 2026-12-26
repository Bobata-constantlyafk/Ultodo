// @vitest-environment jsdom
import type { ResolvedTask } from '@ultodo/shared/day';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { toISODate } from '@ultodo/shared/types';
import type { Task } from '@ultodo/shared/types';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { TaskPage, type TaskPageProps } from './TaskPage';

const d = toISODate;
const stamp = '2026-12-07T08:00:00.000Z';

const regular: Task = {
  kind: 'regular',
  id: 'task-1',
  userId: 'u1',
  title: 'Pay the bill',
  description: 'The electricity one',
  type: 'B',
  date: d('2026-12-07'),
  doneDate: null,
  createdAt: stamp,
  updatedAt: stamp,
  deletedAt: null,
};

const daily: Task = {
  kind: 'daily',
  id: 'task-2',
  userId: 'u1',
  title: 'Stretch',
  description: '',
  type: 'C',
  repeat: { kind: 'weekdays', days: [1, 4] },
  startDate: d('2026-12-01'),
  endDate: null,
  createdAt: stamp,
  updatedAt: stamp,
  deletedAt: null,
};

function resolve(task: Task): ResolvedTask {
  return { task, date: d('2026-12-07'), done: false, missed: false, subtasks: [] };
}

function renderPage(task: Task = regular, overrides: Partial<TaskPageProps> = {}) {
  const spies = {
    onBack: vi.fn(),
    onTitleChange: vi.fn(),
    onDescriptionChange: vi.fn(),
    onCycleType: vi.fn(),
    onDelete: vi.fn(),
    onToggleSubtask: vi.fn(),
    onAddSubtask: vi.fn(),
  };

  render(<TaskPage resolved={resolve(task)} timezone="Europe/Sofia" {...spies} {...overrides} />);
  return spies;
}

afterEach(cleanup);

describe('what the task page holds', () => {
  it('shows the type, the kind, the title and the description', () => {
    renderPage();

    expect(screen.getByLabelText('Type B, change')).toBeTruthy();
    expect(screen.getByText('Regular')).toBeTruthy();
    expect(screen.getByLabelText<HTMLInputElement>('Title').value).toBe('Pay the bill');
    expect(screen.getByLabelText<HTMLTextAreaElement>('Description').value).toBe(
      'The electricity one',
    );
  });

  it('shows the date and the day it was created', () => {
    renderPage();

    expect(screen.getByText(/7 December 2026|December 7, 2026/)).toBeTruthy();
    expect(screen.getByText('Created')).toBeTruthy();
  });

  it('shows a daily task\u2019s rule in words instead of a date', () => {
    renderPage(daily);

    expect(screen.getByText('Repeats')).toBeTruthy();
    expect(screen.getByText('Mondays, Thursdays')).toBeTruthy();
    expect(screen.queryByText('Date')).toBeNull();
  });

  it('will not change a daily task\u2019s type', () => {
    renderPage(daily);

    expect(screen.queryByLabelText(/type c, change/i)).toBeNull();
    expect(screen.getByLabelText('Type C')).toBeTruthy();
  });

  it('keeps Delete at the bottom', () => {
    renderPage();

    expect(screen.getByRole('button', { name: 'Delete' })).toBeTruthy();
  });
});

describe('editing on the task page', () => {
  it('puts the cursor at the end rather than selecting the text', () => {
    renderPage();
    const title = screen.getByLabelText<HTMLInputElement>('Title');

    fireEvent.focus(title);

    expect(title.selectionStart).toBe('Pay the bill'.length);
    expect(title.selectionEnd).toBe('Pay the bill'.length);
  });

  it('reports a changed title and description', () => {
    const { onTitleChange, onDescriptionChange } = renderPage();

    fireEvent.change(screen.getByLabelText('Title'), { target: { value: 'Pay the gas' } });
    fireEvent.change(screen.getByLabelText('Description'), { target: { value: 'Quarterly' } });

    expect(onTitleChange).toHaveBeenCalledWith('Pay the gas');
    expect(onDescriptionChange).toHaveBeenCalledWith('Quarterly');
  });

  it('offers a clear button on text there is text to clear', () => {
    const { onTitleChange } = renderPage();

    fireEvent.click(screen.getByRole('button', { name: 'Clear title' }));

    expect(onTitleChange).toHaveBeenCalledWith('');
  });

  it('offers no clear button on an empty field', () => {
    renderPage(daily);

    expect(screen.queryByRole('button', { name: 'Clear description' })).toBeNull();
  });

  it('adds a step from the page', () => {
    const { onAddSubtask } = renderPage();

    fireEvent.click(screen.getByRole('button', { name: 'Add step' }));
    const input = screen.getByRole('textbox', { name: 'Add a step' });
    fireEvent.change(input, { target: { value: 'Find the number' } });
    fireEvent.keyDown(input, { key: 'Enter' });

    expect(onAddSubtask).toHaveBeenCalledWith('Find the number');
  });
});

describe('leaving and deleting', () => {
  it('goes back from a button, so a keyboard can do it too', () => {
    const { onBack } = renderPage();
    const back = screen.getByRole('button', { name: 'Back' });

    fireEvent.click(back);

    expect(back.tagName).toBe('BUTTON');
    expect(onBack).toHaveBeenCalled();
  });

  it('asks before deleting, and says it is every date', () => {
    const { onDelete } = renderPage();

    fireEvent.click(screen.getByRole('button', { name: 'Delete' }));

    expect(screen.getByText(/delete this task from every date\?/i)).toBeTruthy();
    expect(onDelete).not.toHaveBeenCalled();
  });

  it('deletes once that is confirmed', () => {
    const { onDelete } = renderPage();

    fireEvent.click(screen.getByRole('button', { name: 'Delete' }));
    fireEvent.click(screen.getByRole('button', { name: /delete from every date/i }));

    expect(onDelete).toHaveBeenCalled();
  });

  it('backs out and leaves the task alone', () => {
    const { onDelete } = renderPage();

    fireEvent.click(screen.getByRole('button', { name: 'Delete' }));
    fireEvent.click(screen.getByRole('button', { name: 'Keep it' }));

    expect(onDelete).not.toHaveBeenCalled();
    expect(screen.getByRole('button', { name: 'Delete' })).toBeTruthy();
  });
});
