import { useCallback, useState } from 'react';
import { useNavigate } from 'react-router-dom';

import {
  authApi,
  GOOGLE_LOGIN_FAILED_MESSAGE,
  GOOGLE_UNAVAILABLE_MESSAGE,
  googleAuthErrorMessage,
  useAuth,
} from '@discordia/core';

import { POST_LOGIN_PATH } from '../routes/paths';
import { mfaLoginState } from './mfaLoginState';
import { storePendingGoogleSignup } from './pendingGoogleSignup';

interface UseGoogleLoginOptions {
  /** La pantalla ya tiene el paso del código; sin esto se va a /login con el desafío. */
  onMfaRequired?: (mfaToken: string) => void;
}

/** Flujo compartido por login y registro después de que Google devuelve el ID token. */
export function useGoogleLogin({ onMfaRequired }: UseGoogleLoginOptions = {}) {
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
        switch (result.status) {
          case 'authenticated':
            // CA2 (o un login posterior): sesión activa directo.
            login(result.session);
            navigate(POST_LOGIN_PATH, { replace: true });
            break;
          case 'username_required':
            // CA1: falta elegir el nombre de usuario antes de crear la cuenta.
            storePendingGoogleSignup(result);
            navigate('/welcome/username', { replace: true });
            break;
          case 'mfa_required':
            if (onMfaRequired) {
              onMfaRequired(result.mfa_token);
            } else {
              navigate('/login', { replace: true, state: mfaLoginState(result.mfa_token) });
            }
            break;
          default:
            setError(GOOGLE_LOGIN_FAILED_MESSAGE);
        }
      } catch (caught) {
        setError(googleAuthErrorMessage(caught));
      } finally {
        setIsSubmitting(false);
      }
    },
    [login, navigate, onMfaRequired],
  );

  const handleUnavailable = useCallback(() => setError(GOOGLE_UNAVAILABLE_MESSAGE), []);

  return { error, isSubmitting, handleCredential, handleUnavailable };
}
