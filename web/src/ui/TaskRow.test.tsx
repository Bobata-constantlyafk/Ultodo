// @vitest-environment jsdom
import type { ResolvedTask } from '@ultodo/shared/day';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { toISODate } from '@ultodo/shared/types';
import type { Subtask, Task } from '@ultodo/shared/types';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { TaskRow, type TaskRowProps } from './TaskRow';

const d = toISODate;
const stamp = '2026-12-07T08:00:00.000Z';

const regular: Task = {
  kind: 'regular',
  id: 'task-1',
  userId: 'u1',
  title: 'Pay the bill',
  description: '',
  type: 'B',
  date: d('2026-12-07'),
  doneDate: null,
  createdAt: stamp,
  updatedAt: stamp,
  deletedAt: null,
};

const carryOn: Task = {
  kind: 'carryon',
  id: 'task-2',
  userId: 'u1',
  title: 'Ring the bank',
  description: '',
  type: 'B',
  placedDate: d('2026-12-07'),
  doneDate: null,
  createdAt: stamp,
  updatedAt: stamp,
  deletedAt: null,
};

const daily: Task = {
  kind: 'daily',
  id: 'task-3',
  userId: 'u1',
  title: 'Stretch',
  description: '',
  type: 'C',
  repeat: { kind: 'everyDay' },
  startDate: d('2026-12-01'),
  endDate: null,
  createdAt: stamp,
  updatedAt: stamp,
  deletedAt: null,
};

function step(id: string, title: string, done: boolean) {
  const subtask: Subtask = {
    id,
    taskId: 'task-1',
    title,
    position: 0,
    doneDate: null,
    tickedByParent: false,
    updatedAt: stamp,
    deletedAt: null,
  };
  return { subtask, done };
}

function resolve(task: Task, extra: Partial<ResolvedTask> = {}): ResolvedTask {
  return { task, date: d('2026-12-07'), done: false, missed: false, subtasks: [], ...extra };
}

function renderRow(resolved: ResolvedTask, overrides: Partial<TaskRowProps> = {}) {
  const spies = {
    onToggleDone: vi.fn(),
    onCycleType: vi.fn(),
    onToggleSubtasks: vi.fn(),
    onToggleActions: vi.fn(),
    onOpenTask: vi.fn(),
    onAction: vi.fn(),
    onToggleSubtask: vi.fn(),
    onAddSubtask: vi.fn(),
  };

  const view = render(
    <TaskRow
      resolved={resolved}
      isToday
      subtasksOpen={false}
      actionsOpen={false}
      {...spies}
      {...overrides}
    />,
  );
  return { ...spies, view };
}

function swipe(dx: number, dy = 0) {
  const row = document.querySelector('.row') as HTMLElement;
  fireEvent.pointerDown(row, { clientX: 0, clientY: 0 });
  fireEvent.pointerMove(row, { clientX: dx, clientY: dy });
  fireEvent.pointerUp(row);
}

afterEach(cleanup);

describe('what a row shows', () => {
  it('carries the badge, the tick box, the title and an action button', () => {
    renderRow(resolve(regular));

    expect(screen.getByLabelText('Type B, change')).toBeTruthy();
    expect(screen.getByRole('checkbox', { name: 'Pay the bill' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Pay the bill' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Task actions' })).toBeTruthy();
  });

  it('shows no step counter when there are no steps', () => {
    renderRow(resolve(regular));

    expect(screen.queryByText('0/0')).toBeNull();
  });

  it('counts the steps that are done', () => {
    renderRow(
      resolve(regular, { subtasks: [step('s1', 'One', true), step('s2', 'Two', false)] }),
    );

    expect(screen.getByText('1/2')).toBeTruthy();
    expect(screen.getByRole('button', { name: '1 of 2 steps done' })).toBeTruthy();
  });

  it('marks a done task done', () => {
    renderRow(resolve(regular, { done: true }));

    expect(screen.getByRole<HTMLInputElement>('checkbox').checked).toBe(true);
  });

  it('shows the kind through colour, not through an extra label', () => {
    const { view } = renderRow(resolve(carryOn));

    expect(view.container.querySelector('.row-group')?.getAttribute('data-kind')).toBe('carryon');
    expect(screen.queryByText(/carry/i)).toBeNull();
  });

  it('marks a missed task without shouting about it', () => {
    const { view } = renderRow(resolve(regular, { missed: true }));

    expect(view.container.querySelector('.row')?.hasAttribute('data-missed')).toBe(true);
    expect(screen.queryByText(/missed|overdue|late/i)).toBeNull();
  });

  it('never offers to change a daily task\u2019s type', () => {
    renderRow(resolve(daily));

    expect(screen.queryByLabelText(/type c, change/i)).toBeNull();
    expect(screen.getByLabelText('Type C')).toBeTruthy();
  });

  it('keeps the actions off the row until they are asked for', () => {
    renderRow(resolve(regular));

    expect(screen.queryByRole('button', { name: 'Delete' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Change date' })).toBeNull();
  });
});

describe('what a row does', () => {
  it('ticks the task', () => {
    const { onToggleDone } = renderRow(resolve(regular));

    fireEvent.click(screen.getByRole('checkbox'));

    expect(onToggleDone).toHaveBeenCalledWith(true);
  });

  it('cycles the type from the badge', () => {
    const { onCycleType } = renderRow(resolve(regular));

    fireEvent.click(screen.getByLabelText('Type B, change'));

    expect(onCycleType).toHaveBeenCalledWith('C');
  });

  it('opens the task page from the title', () => {
    const { onOpenTask } = renderRow(resolve(regular));

    fireEvent.click(screen.getByRole('button', { name: 'Pay the bill' }));

    expect(onOpenTask).toHaveBeenCalled();
  });

  it('drops the steps down under the row', () => {
    renderRow(resolve(regular, { subtasks: [step('s1', 'Find the number', false)] }), {
      subtasksOpen: true,
    });

    expect(screen.getByRole('button', { name: 'Find the number' })).toBeTruthy();
  });

  it('drops the actions down under the row', () => {
    renderRow(resolve(regular), { actionsOpen: true });

    expect(screen.getByRole('button', { name: 'Change date' })).toBeTruthy();
  });

  it('opens the step input and the step list together on add step', () => {
    const { onToggleSubtasks, onAction } = renderRow(resolve(regular), { actionsOpen: true });

    fireEvent.click(screen.getByRole('button', { name: 'Add step' }));

    expect(onToggleSubtasks).toHaveBeenCalled();
    expect(onAction).toHaveBeenCalledWith('addStep');
  });
});

describe('swiping a row', () => {
  it('makes a regular task on today a carry-on', () => {
    const { onAction } = renderRow(resolve(regular));

    swipe(80);

    expect(onAction).toHaveBeenCalledWith('makeCarryOn');
  });

  it('lets a carry-on go the same way it was made', () => {
    const { onAction } = renderRow(resolve(carryOn));

    swipe(80);

    expect(onAction).toHaveBeenCalledWith('makeRegular');
  });

  it('does nothing on a daily task', () => {
    const { onAction } = renderRow(resolve(daily));

    swipe(80);

    expect(onAction).not.toHaveBeenCalled();
  });

  it('does nothing on a regular task on a day that is not today', () => {
    const { onAction } = renderRow(resolve(regular), { isToday: false });

    swipe(80);

    expect(onAction).not.toHaveBeenCalled();
  });

  it('does nothing when swiped left - no gesture is destructive', () => {
    const { onAction } = renderRow(resolve(regular));

    swipe(-120);

    expect(onAction).not.toHaveBeenCalled();
  });

  it('ignores a nudge that never reaches the threshold', () => {
    const { onAction } = renderRow(resolve(regular));

    swipe(20);

    expect(onAction).not.toHaveBeenCalled();
  });

  it('gives way to a vertical scroll', () => {
    const { onAction } = renderRow(resolve(regular));

    swipe(80, 120);

    expect(onAction).not.toHaveBeenCalled();
  });
});
