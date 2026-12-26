// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { actionsFor, TaskActions, type ActionContext } from './TaskActions';

const regularToday: ActionContext = { kind: 'regular', done: false, isToday: true };

function open(context: ActionContext) {
  const onAction = vi.fn();
  render(<TaskActions open context={context} onAction={onAction} />);
  return onAction;
}

function entries() {
  return screen.getAllByRole('button').map((button) => button.textContent);
}

afterEach(cleanup);

describe('which actions a task offers', () => {
  it('gives a regular task on today the full set', () => {
    expect(actionsFor(regularToday)).toEqual([
      'addStep',
      'changeDate',
      'changeType',
      'makeCarryOn',
      'delete',
    ]);
  });

  it('offers stop to a daily task, and never delete', () => {
    const daily = actionsFor({ kind: 'daily', done: false, isToday: true });

    expect(daily).toContain('stop');
    expect(daily).not.toContain('delete');
  });

  it('offers delete to a task that is not daily, and never stop', () => {
    const regular = actionsFor(regularToday);

    expect(regular).toContain('delete');
    expect(regular).not.toContain('stop');
  });

  it('never offers to change the type of a daily task', () => {
    expect(actionsFor({ kind: 'daily', done: false, isToday: true })).not.toContain('changeType');
  });

  it('offers carry-on only on today, and only to a regular task', () => {
    expect(actionsFor(regularToday)).toContain('makeCarryOn');
    expect(actionsFor({ ...regularToday, isToday: false })).not.toContain('makeCarryOn');
    expect(actionsFor({ kind: 'daily', done: false, isToday: true })).not.toContain('makeCarryOn');
  });

  it('lets a carry-on go by turning it back into a regular task', () => {
    const carryOn = actionsFor({ kind: 'carryon', done: false, isToday: true });

    expect(carryOn).toContain('makeRegular');
    expect(carryOn).not.toContain('makeCarryOn');
  });

  it('will not move an unfinished carry-on to another date', () => {
    expect(actionsFor({ kind: 'carryon', done: false, isToday: true })).not.toContain(
      'changeDate',
    );
  });

  it('will move a finished one, which is settled where it landed', () => {
    expect(actionsFor({ kind: 'carryon', done: true, isToday: true })).toContain('changeDate');
  });
});

describe('the drop-down', () => {
  it('shows nothing at all while closed', () => {
    const onAction = vi.fn();
    const { container } = render(
      <TaskActions open={false} context={regularToday} onAction={onAction} />,
    );

    expect(container.firstChild).toBeNull();
  });

  it('reports the action that was chosen', () => {
    const onAction = open(regularToday);

    fireEvent.click(screen.getByRole('button', { name: 'Add step' }));

    expect(onAction).toHaveBeenCalledWith('addStep');
  });

  it('asks before deleting, and says it is every date', () => {
    const onAction = open(regularToday);

    fireEvent.click(screen.getByRole('button', { name: 'Delete' }));

    expect(screen.getByText(/delete this task from every date\?/i)).toBeTruthy();
    expect(onAction).not.toHaveBeenCalled();
  });

  it('deletes once that is confirmed', () => {
    const onAction = open(regularToday);

    fireEvent.click(screen.getByRole('button', { name: 'Delete' }));
    fireEvent.click(screen.getByRole('button', { name: /delete from every date/i }));

    expect(onAction).toHaveBeenCalledWith('delete');
  });

  it('backs out of the confirmation and leaves the task alone', () => {
    const onAction = open(regularToday);

    fireEvent.click(screen.getByRole('button', { name: 'Delete' }));
    fireEvent.click(screen.getByRole('button', { name: 'Keep it' }));

    expect(onAction).not.toHaveBeenCalled();
    expect(entries()).toContain('Delete');
  });

  it('forgets a half-asked confirmation when it closes', () => {
    const onAction = vi.fn();
    const { rerender } = render(
      <TaskActions open context={regularToday} onAction={onAction} />,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Delete' }));

    rerender(<TaskActions open={false} context={regularToday} onAction={onAction} />);
    rerender(<TaskActions open context={regularToday} onAction={onAction} />);

    expect(screen.queryByText(/every date\?/i)).toBeNull();
  });

  it('stops a daily task without an interrogation, because undo covers it', () => {
    const onAction = open({ kind: 'daily', done: false, isToday: true });

    fireEvent.click(screen.getByRole('button', { name: 'Stop' }));

    expect(onAction).toHaveBeenCalledWith('stop');
  });
});
