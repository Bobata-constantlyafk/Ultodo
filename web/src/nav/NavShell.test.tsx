// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { NavShell, type Destination } from './NavShell';

afterEach(cleanup);

function renderShell(current: Destination = 'daily') {
  const onNavigate = vi.fn();
  const onOpenSettings = vi.fn();

  render(
    <NavShell current={current} onNavigate={onNavigate} onOpenSettings={onOpenSettings}>
      <p>today</p>
    </NavShell>,
  );

  return { onNavigate, onOpenSettings };
}

describe('the nav shell', () => {
  it('offers the three calendar views, Notes and Settings', () => {
    renderShell();

    for (const name of ['Daily', 'Weekly', 'Monthly', 'Notes', 'Settings']) {
      expect(screen.getByRole('button', { name })).toBeTruthy();
    }
  });

  it('keeps the views in a fixed order (R5.22)', () => {
    renderShell();
    const labels = screen
      .getAllByRole('button')
      .map((button) => button.textContent)
      .slice(0, 3);

    expect(labels).toEqual(['Daily', 'Weekly', 'Monthly']);
  });

  it('marks the current destination for screen readers', () => {
    renderShell('weekly');

    expect(screen.getByRole('button', { name: 'Weekly' }).getAttribute('aria-current')).toBe(
      'page',
    );
    expect(screen.getByRole('button', { name: 'Daily' }).getAttribute('aria-current')).toBeNull();
  });

  it('marks Notes when Notes is open', () => {
    renderShell('notes');

    expect(screen.getByRole('button', { name: 'Notes' }).getAttribute('aria-current')).toBe('page');
  });

  it('reports where the user wants to go', () => {
    const { onNavigate } = renderShell();

    screen.getByRole('button', { name: 'Monthly' }).click();

    expect(onNavigate).toHaveBeenCalledWith('monthly');
  });

  it('reports Notes separately from the calendar views', () => {
    const { onNavigate } = renderShell();

    screen.getByRole('button', { name: 'Notes' }).click();

    expect(onNavigate).toHaveBeenCalledWith('notes');
  });

  it('opens settings without navigating', () => {
    const { onNavigate, onOpenSettings } = renderShell();

    screen.getByRole('button', { name: 'Settings' }).click();

    expect(onOpenSettings).toHaveBeenCalledOnce();
    expect(onNavigate).not.toHaveBeenCalled();
  });

  it('renders the page inside a main landmark', () => {
    renderShell();

    expect(screen.getByRole('main').textContent).toBe('today');
  });

  it('labels the navigation so it is reachable as a landmark', () => {
    renderShell();

    expect(screen.getByRole('navigation', { name: 'Views' })).toBeTruthy();
  });

  it('reaches every control by keyboard', () => {
    renderShell();
    const buttons = screen.getAllByRole('button');

    for (const button of buttons) {
      expect(button.tagName).toBe('BUTTON');
      expect(button.getAttribute('disabled')).toBeNull();
    }
    expect(buttons).toHaveLength(5);
  });
});
