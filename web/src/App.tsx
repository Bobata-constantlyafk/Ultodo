import { useEffect, useState } from 'react';
import type { ColorMode, ThemeName } from '@ultodo/shared/types';
import { NavShell, type Destination } from './nav/NavShell';
import { applyTheme, defaultColorMode, defaultTheme, prefersDarkNow } from './theme/theme';

const themeOrder: ThemeName[] = ['synthwave', 'chrome'];
const modeOrder: ColorMode[] = ['system', 'light', 'dark'];

function next<T>(values: T[], current: T): T {
  const index = values.indexOf(current);
  return values[(index + 1) % values.length] ?? current;
}

export function App() {
  const [theme, setTheme] = useState<ThemeName>(defaultTheme);
  const [mode, setMode] = useState<ColorMode>(defaultColorMode);
  const [current, setCurrent] = useState<Destination>('daily'); // R5.25

  useEffect(() => {
    applyTheme(document.documentElement, theme, mode, prefersDarkNow());
  }, [theme, mode]);

  return (
    <NavShell
      current={current}
      onNavigate={setCurrent}
      onOpenSettings={() => setMode((value) => next(modeOrder, value))}
    >
      <h1>ULTODO</h1>
      <p>
        No data yet. The shell, the themes and the fonts are in place; the views arrive in
        Wave 4.
      </p>

      <p>
        Showing <strong>{current}</strong>.
      </p>

      <button type="button" onClick={() => setTheme((value) => next(themeOrder, value))}>
        Theme: {theme}
      </button>
      <button type="button" onClick={() => setMode((value) => next(modeOrder, value))}>
        Mode: {mode}
      </button>
    </NavShell>
  );
}
