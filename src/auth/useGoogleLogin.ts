import { useCallback, useState } from 'react';
import { useNavigate } from 'react-router-dom';

import {
  authApi,
  GOOGLE_UNAVAILABLE_MESSAGE,
  googleAuthErrorMessage,
  useAuth,
} from '@discordia/core';

import { storePendingGoogleSignup } from './pendingGoogleSignup';

/** Flujo compartido por login y registro después de que Google devuelve el ID token. */
export function useGoogleLogin() {
  const { login } = useAuth();
  const navigate = useNavigate();
  const [error, setError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const handleCredential = useCallback(
    async (idToken: string) => {
      setError(null);
      setIsSubmitting(true);
      try {
        const result = await authApi.google({ id_token: idToken });
        if (result.status === 'authenticated') {
          // CA2 (o un login posterior): sesión activa directo.
          login(result.session);
          navigate('/app', { replace: true });
        } else {
          // CA1: falta elegir el nombre de usuario antes de crear la cuenta.
          storePendingGoogleSignup(result);
          navigate('/welcome/username', { replace: true });
        }
      } catch (caught) {
        setError(googleAuthErrorMessage(caught));
      } finally {
        setIsSubmitting(false);
      }
    },
    [login, navigate],
  );

  const handleUnavailable = useCallback(() => setError(GOOGLE_UNAVAILABLE_MESSAGE), []);

  return { error, isSubmitting, handleCredential, handleUnavailable };
}
