import { useMemo, useRef, useState } from 'react';
import { Link, Navigate, useNavigate } from 'react-router-dom';
import type { CSSProperties, FormEvent } from 'react';

import {
  ApiError,
  authApi,
  googleAuthErrorMessage,
  useAuth,
  useUsernameAvailability,
} from '@discordia/core';

import { clearPendingGoogleSignup, getPendingGoogleSignup } from '../auth/pendingGoogleSignup';

const TITLE = '¿Cuál será tu nombre de usuario?';
// Tiempo de la animación de bienvenida antes de entrar a la app.
const CELEBRATION_MS = 900;
const CONFETTI = Array.from({ length: 14 }, (_, index) => index);

/** CA1: después del primer login con Google se elige el nombre y recién ahí se crea la cuenta. */
export function ChooseUsernamePage() {
  const { isAuthenticated, login } = useAuth();
  const navigate = useNavigate();
  const signup = useMemo(() => getPendingGoogleSignup(), []);
  const [name, setName] = useState(signup?.suggested_name ?? '');
  const [error, setError] = useState<string | null>(null);
  const [expired, setExpired] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [celebrating, setCelebrating] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const availability = useUsernameAvailability(signup?.signup_token ?? '', name);

  if (isAuthenticated && !celebrating) {
    return <Navigate to="/app" replace />;
  }

  if (!signup) {
    return <Navigate to="/login" replace />;
  }

  const trimmed = name.trim();
  const canSubmit = trimmed.length > 0 && availability !== 'taken' && !isSubmitting && !celebrating;

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!signup || !canSubmit) return;

    setError(null);
    setIsSubmitting(true);
    try {
      const session = await authApi.googleComplete({
        signup_token: signup.signup_token,
        name: trimmed,
      });
      clearPendingGoogleSignup();
      setCelebrating(true);
      window.setTimeout(() => {
        login(session);
        navigate('/app', { replace: true });
      }, CELEBRATION_MS);
    } catch (caught) {
      if (caught instanceof ApiError && caught.status === 409) {
        setError('Ese nombre ya está en uso. Probá con otro.');
        inputRef.current?.focus();
      } else if (caught instanceof ApiError && caught.status === 401) {
        clearPendingGoogleSignup();
        setExpired(true);
      } else {
        setError(googleAuthErrorMessage(caught));
      }
    } finally {
      setIsSubmitting(false);
    }
  }

  const initial = (trimmed || signup.email).charAt(0).toUpperCase();

  return (
    <main className={`welcome-page${celebrating ? ' is-celebrating' : ''}`}>
      <div aria-hidden className="welcome-aurora">
        <span />
        <span />
        <span />
      </div>

      <section className="welcome-card" aria-labelledby="welcome-title">
        <div className="welcome-avatar">
          {signup.avatar_url ? (
            <img alt="" referrerPolicy="no-referrer" src={signup.avatar_url} />
          ) : (
            <span>{initial}</span>
          )}
          {celebrating && (
            <div aria-hidden className="welcome-confetti">
              {CONFETTI.map((index) => (
                <i key={index} style={{ '--i': index } as CSSProperties} />
              ))}
            </div>
          )}
        </div>

        <p className="eyebrow welcome-eyebrow">Te damos la bienvenida a Discordia</p>
        <h1 aria-label={TITLE} className="welcome-title" id="welcome-title">
          {TITLE.split(' ').map((word, index) => (
            <span aria-hidden key={index} style={{ '--i': index } as CSSProperties}>
              {word}
            </span>
          ))}
        </h1>
        <p className="welcome-subtitle">
          Entraste con <strong>{signup.email}</strong>. Elegí cómo te van a ver los demás; podés
          cambiarlo después desde tu perfil.
        </p>

        {expired ? (
          <div className="welcome-expired" role="alert">
            <p>Pasó demasiado tiempo y la sesión con Google venció.</p>
            <Link to="/login">Volver a iniciar sesión</Link>
          </div>
        ) : (
          <form className="welcome-form" onSubmit={handleSubmit}>
            <label className="visually-hidden" htmlFor="username">
              Nombre de usuario
            </label>
            <div className={`welcome-input is-${error ? 'taken' : availability}`}>
              <span aria-hidden className="welcome-input-at">
                @
              </span>
              <input
                aria-describedby="username-status"
                aria-invalid={availability === 'taken' || Boolean(error)}
                autoComplete="username"
                autoFocus
                disabled={celebrating}
                id="username"
                maxLength={255}
                onChange={(event) => {
                  setName(event.target.value);
                  setError(null);
                }}
                ref={inputRef}
                spellCheck={false}
                type="text"
                value={name}
              />
              <span aria-hidden className="welcome-input-icon" />
            </div>

            <p
              aria-live="polite"
              className={`welcome-status is-${error ? 'taken' : availability}`}
              id="username-status"
            >
              {error ?? statusText(availability)}
            </p>

            <button className="welcome-submit" disabled={!canSubmit} type="submit">
              {celebrating
                ? '¡Listo!'
                : isSubmitting
                  ? 'Creando tu cuenta...'
                  : 'Entrar a Discordia'}
            </button>
          </form>
        )}
      </section>
    </main>
  );
}

function statusText(availability: ReturnType<typeof useUsernameAvailability>): string {
  switch (availability) {
    case 'checking':
      return 'Buscando...';
    case 'available':
      return '¡Está libre!';
    case 'taken':
      return 'Ese nombre ya está en uso.';
    case 'error':
      return 'No pudimos comprobarlo, pero podés intentar igual.';
    default:
      return 'Escribí un nombre para empezar.';
  }
}
