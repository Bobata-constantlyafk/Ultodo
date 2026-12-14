import type { UltodoStore } from '@ultodo/shared/storage';
import type { ColorMode, ThemeName } from '@ultodo/shared/types';
import { useState } from 'react';
import { SignIn } from './auth/SignIn';
import { useSession } from './auth/useSession';
import { NavShell, type Destination } from './nav/NavShell';

const themeOrder: ThemeName[] = ['synthwave', 'chrome'];
const modeOrder: ColorMode[] = ['system', 'light', 'dark'];

function next<T>(values: T[], current: T): T {
  const index = values.indexOf(current);
  return values[(index + 1) % values.length] ?? current;
}

interface ShellProps {
  store: UltodoStore;
  theme: ThemeName;
  mode: ColorMode;
  onTheme: (theme: ThemeName) => void;
  onMode: (mode: ColorMode) => void;
}

export function Shell({ store, theme, mode, onTheme, onMode }: ShellProps) {
  const session = useSession(store);
  const [current, setCurrent] = useState<Destination>('daily');

  if (session.state.status === 'loading') {
    return <p className="app-state">Opening ULTODO…</p>;
  }

  if (session.state.status === 'signed-out') {
    return <SignIn onSignedIn={session.arrive} />;
  }

  return (
    <NavShell
      current={current}
      onNavigate={setCurrent}
      onOpenSettings={() => onMode(next(modeOrder, mode))}
    >
      <h1>ULTODO</h1>
      <p>
        Signed in as <strong>{session.state.user.displayName}</strong>. The views arrive in
        Wave 4.
      </p>

      <p>
        Showing <strong>{current}</strong>.
      </p>

      <button type="button" onClick={() => onTheme(next(themeOrder, theme))}>
        Theme: {theme}
      </button>
      <button type="button" onClick={() => onMode(next(modeOrder, mode))}>
        Mode: {mode}
      </button>
      <button type="button" onClick={() => void session.leave()}>
        Sign out
      </button>
    </NavShell>
  );
}
