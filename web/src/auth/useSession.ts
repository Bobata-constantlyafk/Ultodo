// The cached user comes first so a reload shows the app, not a sign-in screen.
// Only the server saying 401 signs someone out; a dead network never does.

import type { UltodoStore } from '@ultodo/shared/storage';
import type { User } from '@ultodo/shared/types';
import { useCallback, useEffect, useState } from 'react';
import { currentUser, signOut as signOutOnServer } from './api';

export type SessionState =
  | { status: 'loading' }
  | { status: 'signed-out' }
  | { status: 'signed-in'; user: User };

export interface Session {
  state: SessionState;
  arrive: (user: User) => void;
  leave: () => Promise<void>;
}

export function useSession(store: UltodoStore): Session {
  const [state, setState] = useState<SessionState>({ status: 'loading' });

  const arrive = useCallback(
    (user: User) => {
      setState({ status: 'signed-in', user });
      void store.saveUser(user);
    },
    [store],
  );

  const leave = useCallback(async () => {
    await signOutOnServer();
    setState({ status: 'signed-out' });
  }, []);

  useEffect(() => {
    let live = true;

    const settle = async () => {
      const cached = await store.getUser();
      if (!live) return;
      if (cached) setState({ status: 'signed-in', user: cached });

      try {
        const confirmed = await currentUser();
        if (!live) return;

        if (confirmed) {
          setState({ status: 'signed-in', user: confirmed });
          await store.saveUser(confirmed);
        } else {
          setState({ status: 'signed-out' });
        }
      } catch {
        // Offline. Whatever was cached stands until the server can be reached.
        if (live && !cached) setState({ status: 'signed-out' });
      }
    };

    void settle();
    return () => {
      live = false;
    };
  }, [store]);

  return { state, arrive, leave };
}
