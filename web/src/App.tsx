import type { UltodoStore } from '@ultodo/shared/storage';
import type { ColorMode, ThemeName } from '@ultodo/shared/types';
import { useEffect, useState } from 'react';
import { createIndexedDbStore, openUltodoDb } from './data/idb';
import { Shell } from './Shell';
import { applyTheme, defaultColorMode, defaultTheme, prefersDarkNow } from './theme/theme';

export function App() {
  const [theme, setTheme] = useState<ThemeName>(defaultTheme);
  const [mode, setMode] = useState<ColorMode>(defaultColorMode);
  const [store, setStore] = useState<UltodoStore | null>(null);
  const [storageFailed, setStorageFailed] = useState(false);

  useEffect(() => {
    applyTheme(document.documentElement, theme, mode, prefersDarkNow());
  }, [theme, mode]);

  useEffect(() => {
    let live = true;

    openUltodoDb()
      .then((db) => live && setStore(createIndexedDbStore(db)))
      .catch(() => live && setStorageFailed(true));

    return () => {
      live = false;
    };
  }, []);

  // Private browsing and blocked storage both land here. Without a local store
  // there is nothing to show, so say that rather than render an empty app.
  if (storageFailed) {
    return (
      <p className="app-state" role="alert">
        ULTODO cannot use this browser’s storage. Leaving private browsing usually fixes it.
      </p>
    );
  }

  if (!store) return <p className="app-state">Opening ULTODO…</p>;

  return <Shell store={store} theme={theme} mode={mode} onTheme={setTheme} onMode={setMode} />;
}
