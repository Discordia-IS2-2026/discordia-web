import { useEffect, useState } from 'react';

import { authApi } from '../api/auth';

export type UsernameAvailabilityState = 'idle' | 'checking' | 'available' | 'taken' | 'error';

/**
 * Chequea en vivo (con debounce) si el nombre elegido despues del primer login
 * con Google esta libre. Solo informa: el alta vuelve a validarlo (409).
 */
export function useUsernameAvailability(
  signupToken: string,
  name: string,
  delayMs = 400,
): UsernameAvailabilityState {
  const [state, setState] = useState<UsernameAvailabilityState>('idle');
  const trimmed = name.trim();

  useEffect(() => {
    if (!trimmed) {
      setState('idle');
      return;
    }

    let cancelled = false;
    setState('checking');
    const timer = setTimeout(() => {
      authApi
        .googleUsernameCheck({ signup_token: signupToken, name: trimmed })
        .then((result) => {
          if (!cancelled) setState(result.available ? 'available' : 'taken');
        })
        .catch(() => {
          if (!cancelled) setState('error');
        });
    }, delayMs);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [signupToken, trimmed, delayMs]);

  return state;
}
