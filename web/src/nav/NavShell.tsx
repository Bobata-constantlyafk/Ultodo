import { Calendar, CalendarDays, CalendarRange, NotebookPen, Settings } from 'lucide-react';
import type { ReactNode } from 'react';
import type { View } from '@ultodo/shared/types';
import './nav.css';

export type Destination = View | 'notes';

// Same icons in the same order wherever the bar sits; CSS decides whether that is
// a left rail or a bottom bar (R5.22).
const calendarViews: Array<{ to: View; label: string; Icon: typeof Calendar }> = [
  { to: 'daily', label: 'Daily', Icon: CalendarDays },
  { to: 'weekly', label: 'Weekly', Icon: CalendarRange },
  { to: 'monthly', label: 'Monthly', Icon: Calendar },
];

interface NavShellProps {
  current: Destination;
  onNavigate: (to: Destination) => void;
  onOpenSettings: () => void;
  children: ReactNode;
}

export function NavShell({ current, onNavigate, onOpenSettings, children }: NavShellProps) {
  return (
    <div className="shell">
      <nav className="shell-nav" aria-label="Views">
        <ul className="shell-nav-group">
          {calendarViews.map(({ to, label, Icon }) => (
            <li key={to}>
              <button
                type="button"
                className="shell-nav-item"
                aria-current={current === to ? 'page' : undefined}
                onClick={() => onNavigate(to)}
              >
                <Icon aria-hidden="true" size={22} />
                <span className="shell-nav-label">{label}</span>
              </button>
            </li>
          ))}
        </ul>

        {/* Notes sits apart from the three calendar views (R5.23). */}
        <ul className="shell-nav-group shell-nav-group-apart">
          <li>
            <button
              type="button"
              className="shell-nav-item"
              aria-current={current === 'notes' ? 'page' : undefined}
              onClick={() => onNavigate('notes')}
            >
              <NotebookPen aria-hidden="true" size={22} />
              <span className="shell-nav-label">Notes</span>
            </button>
          </li>
        </ul>

        <div className="shell-nav-end">
          <button type="button" className="shell-nav-item" onClick={onOpenSettings}>
            <Settings aria-hidden="true" size={22} />
            <span className="shell-nav-label">Settings</span>
          </button>
        </div>
      </nav>

      <main className="shell-main">{children}</main>
    </div>
  );
}
