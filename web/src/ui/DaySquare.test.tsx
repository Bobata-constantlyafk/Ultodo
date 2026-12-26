// @vitest-environment jsdom
import type { ResolvedTask } from '@ultodo/shared/day';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { toISODate } from '@ultodo/shared/types';
import type { RegularTask } from '@ultodo/shared/types';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { DaySquare } from './DaySquare';

const d = toISODate;
const stamp = '2026-12-07T08:00:00.000Z';

function resolved(id: string, title: string, extra: Partial<RegularTask> = {}): ResolvedTask {
  const task: RegularTask = {
    kind: 'regular',
    id,
    userId: 'u1',
    title,
    description: '',
    type: 'B',
    date: d('2026-12-07'),
    doneDate: null,
    createdAt: stamp,
    updatedAt: stamp,
    deletedAt: null,
    ...extra,
  };
  return { task, date: d('2026-12-07'), done: false, missed: false, subtasks: [] };
}

function renderSquare(tasks: ResolvedTask[], limit = 3) {
  const onOpen = vi.fn();
  render(
    <DaySquare date={d('2026-12-07')} label="7" tasks={tasks} limit={limit} onOpen={onOpen} />,
  );
  return onOpen;
}

afterEach(cleanup);

describe('the day square', () => {
  it('shows the day and its tasks', () => {
    renderSquare([resolved('t1', 'Pay the bill')]);

    expect(screen.getByText('7')).toBeTruthy();
    expect(screen.getByText('Pay the bill')).toBeTruthy();
  });

  it('keeps the order it was given, which is already day order', () => {
    const { container } = render(
      <DaySquare
        date={d('2026-12-07')}
        label="7"
        limit={5}
        tasks={[resolved('t1', 'First'), resolved('t2', 'Second'), resolved('t3', 'Third')]}
        onOpen={() => {}}
      />,
    );

    const titles = [...container.querySelectorAll('.square-task')].map((n) => n.textContent);
    expect(titles).toEqual(['First', 'Second', 'Third']);
  });

  it('counts what it had to hide', () => {
    renderSquare(
      ['a', 'b', 'c', 'd', 'e'].map((id) => resolved(id, `Task ${id}`)),
      3,
    );

    expect(screen.getByText('+2 more')).toBeTruthy();
    expect(screen.queryByText('Task d')).toBeNull();
  });

  it('says nothing about overflow when everything fits', () => {
    renderSquare([resolved('t1', 'Pay the bill')], 3);

    expect(screen.queryByText(/more/)).toBeNull();
  });

  it('is quiet when the day is empty - no caption, no illustration', () => {
    const { container } = render(
      <DaySquare date={d('2026-12-07')} label="7" tasks={[]} limit={3} onOpen={() => {}} />,
    );

    expect(container.querySelectorAll('.square-task')).toHaveLength(0);
    expect(screen.getByRole('button').textContent).toBe('7');
  });

  it('opens the day rather than touching a task', () => {
    const onOpen = renderSquare([resolved('t1', 'Pay the bill')]);

    fireEvent.click(screen.getByRole('button'));

    expect(onOpen).toHaveBeenCalledWith('2026-12-07');
  });

  it('holds no controls of its own, so a week cannot tick anything', () => {
    renderSquare([resolved('t1', 'Pay the bill'), resolved('t2', 'Ring the bank')]);

    expect(screen.queryByRole('checkbox')).toBeNull();
    expect(screen.getAllByRole('button')).toHaveLength(1);
  });

  it('marks today, so the eye finds it', () => {
    render(
      <DaySquare
        date={d('2026-12-07')}
        label="7"
        tasks={[]}
        limit={3}
        isToday
        onOpen={() => {}}
      />,
    );

    expect(screen.getByRole('button').getAttribute('aria-current')).toBe('date');
  });
});
