import type { User } from '@ultodo/shared/types';
import { useEffect, useState } from 'react';
import { Logo } from '../brand/Logo';
import { claimSignIn, startSignIn, type SignInStart } from './api';
import './auth.css';

const pollEveryMs = 2000;

type Phase =
  | { step: 'preparing' }
  | { step: 'ready'; link: SignInStart }
  | { step: 'waiting'; link: SignInStart }
  | { step: 'unreachable' };

// The link is fetched before the tap so the button is a real anchor. A popup opened
// from an async callback is blocked on phones, which is where sign-in happens.
export function SignIn({ onSignedIn }: { onSignedIn: (user: User) => void }) {
  const [phase, setPhase] = useState<Phase>({ step: 'preparing' });

  useEffect(() => {
    let live = true;

    startSignIn()
      .then((link) => live && setPhase({ step: 'ready', link }))
      .catch(() => live && setPhase({ step: 'unreachable' }));

    return () => {
      live = false;
    };
  }, []);

  useEffect(() => {
    if (phase.step !== 'waiting') return undefined;

    const nonce = phase.link.nonce;
    let live = true;

    const ask = async () => {
      const result = await claimSignIn(nonce).catch(() => ({ state: 'waiting' }) as const);
      if (!live) return;

      if (result.state === 'signed-in') onSignedIn(result.user);
      if (result.state === 'expired') {
        const fresh = await startSignIn().catch(() => null);
        if (live) setPhase(fresh ? { step: 'ready', link: fresh } : { step: 'unreachable' });
      }
    };

    const timer = setInterval(() => void ask(), pollEveryMs);
    return () => {
      live = false;
      clearInterval(timer);
    };
  }, [phase, onSignedIn]);

  return (
    <main className="signin">
      <h1 className="signin-mark">
        <Logo size={56} />
      </h1>
      <p className="signin-pitch">Every task sits on a day. Nothing hides in a list.</p>

      {phase.step === 'preparing' && <p className="signin-note">Preparing your link…</p>}

      {phase.step === 'unreachable' && (
        <>
          <p className="signin-note" role="alert">
            Cannot reach the server. Check your connection and reload.
          </p>
          <button type="button" className="signin-button" onClick={() => location.reload()}>
            Try again
          </button>
        </>
      )}

      {(phase.step === 'ready' || phase.step === 'waiting') && (
        <>
          <a
            className="signin-button"
            href={phase.link.url}
            target="_blank"
            rel="noreferrer"
            onClick={() => setPhase({ step: 'waiting', link: phase.link })}
          >
            Sign in with Telegram
          </a>
          <p className="signin-note">
            {phase.step === 'waiting'
              ? 'Waiting for Telegram. Press Start in the chat, then come back.'
              : 'No password, no email. Your Telegram account is the account.'}
          </p>
        </>
      )}
    </main>
  );
}
