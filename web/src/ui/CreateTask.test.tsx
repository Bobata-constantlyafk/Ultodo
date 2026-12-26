// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { CreateTask } from './CreateTask';

function renderCreate(isToday = true) {
  const onCreate = vi.fn();
  render(<CreateTask isToday={isToday} onCreate={onCreate} />);
  return onCreate;
}

function type(title: string) {
  const input = screen.getByRole<HTMLInputElement>('textbox', { name: 'Add a task' });
  input.focus(); // a real user is typing into it, so it already has focus
  fireEvent.change(input, { target: { value: title } });
  return input;
}

function add(title: string) {
  const input = type(title);
  fireEvent.keyDown(input, { key: 'Enter' });
  return input;
}

function press(name: string | RegExp) {
  fireEvent.click(screen.getByRole('button', { name }));
}

afterEach(cleanup);

describe('creating a task', () => {
  it('starts on B and Regular', () => {
    const onCreate = renderCreate();

    add('Pay the bill');

    expect(onCreate).toHaveBeenCalledWith({
      title: 'Pay the bill',
      type: 'B',
      kind: 'regular',
      repeat: null,
    });
  });

  it('clears and keeps focus, ready for the next one', () => {
    renderCreate();

    const input = add('Pay the bill');

    expect(input.value).toBe('');
    expect(document.activeElement).toBe(input);
  });

  it('trims the title and refuses an empty one', () => {
    const onCreate = renderCreate();

    add('   ');
    expect(onCreate).not.toHaveBeenCalled();

    add('  Pay the bill  ');
    expect(onCreate).toHaveBeenCalledWith(expect.objectContaining({ title: 'Pay the bill' }));
  });

  it('takes the type from the chips', () => {
    const onCreate = renderCreate();

    press('A');
    add('Pay the bill');

    expect(onCreate).toHaveBeenCalledWith(expect.objectContaining({ type: 'A' }));
  });

  it('offers carry-on on today', () => {
    const onCreate = renderCreate(true);

    press('Carry-on');
    add('Ring the bank');

    expect(onCreate).toHaveBeenCalledWith(expect.objectContaining({ kind: 'carryon' }));
  });

  it('does not offer carry-on on any other day', () => {
    renderCreate(false);

    expect(screen.queryByRole('button', { name: 'Carry-on' })).toBeNull();
  });
});

describe('creating a daily task', () => {
  it('hides the type chips, because a daily task is always C', () => {
    renderCreate();
    expect(screen.getByRole('group', { name: 'Type' })).toBeTruthy();

    press('Daily');

    expect(screen.queryByRole('group', { name: 'Type' })).toBeNull();
  });

  it('is born as type C whatever was chosen before', () => {
    const onCreate = renderCreate();

    press('A');
    press('Daily');
    add('Stretch');

    expect(onCreate).toHaveBeenCalledWith(
      expect.objectContaining({ type: 'C', kind: 'daily' }),
    );
  });

  it('defaults to every day', () => {
    const onCreate = renderCreate();

    press('Daily');
    add('Stretch');

    expect(onCreate).toHaveBeenCalledWith(
      expect.objectContaining({ repeat: { kind: 'everyDay' } }),
    );
  });

  it('takes chosen weekdays, in order', () => {
    const onCreate = renderCreate();

    press('Daily');
    press('Weekdays');
    press('Thursday');

    add('Stretch');

    expect(onCreate).toHaveBeenCalledWith(
      expect.objectContaining({ repeat: { kind: 'weekdays', days: [1, 4] } }),
    );
  });

  it('refuses to leave the weekday rule with no days in it', () => {
    const onCreate = renderCreate();

    press('Daily');
    press('Weekdays');
    press('Monday');

    add('Stretch');

    expect(onCreate).toHaveBeenCalledWith(
      expect.objectContaining({ repeat: { kind: 'weekdays', days: [1] } }),
    );
  });

  it('takes an interval in days', () => {
    const onCreate = renderCreate();

    press('Daily');
    press('Every N days');
    fireEvent.change(screen.getByRole('spinbutton'), { target: { value: '10' } });

    add('Water the plants');

    expect(onCreate).toHaveBeenCalledWith(
      expect.objectContaining({ repeat: { kind: 'everyNDays', n: 10 } }),
    );
  });

  it('will not let the interval drop below two days', () => {
    const onCreate = renderCreate();

    press('Daily');
    press('Every N days');
    fireEvent.change(screen.getByRole('spinbutton'), { target: { value: '0' } });

    add('Water the plants');

    expect(onCreate).toHaveBeenCalledWith(
      expect.objectContaining({ repeat: { kind: 'everyNDays', n: 2 } }),
    );
  });

  it('sends no repeat rule when the task is not daily', () => {
    const onCreate = renderCreate();

    press('Daily');
    press('Regular');
    add('Pay the bill');

    expect(onCreate).toHaveBeenCalledWith(expect.objectContaining({ repeat: null }));
  });
});
