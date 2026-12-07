import { useMemo, useRef, useState } from 'react';
import { Link, Navigate, useNavigate } from 'react-router-dom';
import type { CSSProperties, FormEvent } from 'react';

import {
  ApiError,
  authApi,
  googleAuthErrorMessage,
  isMfaChallenge,
  useAuth,
  useUsernameAvailability,
} from '@discordia/core';

import { mfaLoginState } from '../auth/mfaLoginState';
import { clearPendingGoogleSignup, getPendingGoogleSignup } from '../auth/pendingGoogleSignup';
import { POST_LOGIN_PATH } from '../routes/paths';
import { AnimatedTitle } from '../features/auth/AnimatedTitle';
import { Aurora } from '../features/auth/Aurora';
import { cx } from '../ui/cx';
import { useReducedMotion } from '../ui/useReducedMotion';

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
  const reducedMotion = useReducedMotion();

  if (isAuthenticated && !celebrating) {
    return <Navigate to={POST_LOGIN_PATH} replace />;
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
      const response = await authApi.googleComplete({
        signup_token: signup.signup_token,
        name: trimmed,
      });
      clearPendingGoogleSignup();
      if (isMfaChallenge(response)) {
        // La cuenta ya existía y tiene 2FA: no hay sesión ni cuenta nueva que celebrar.
        navigate('/login', { replace: true, state: mfaLoginState(response.mfa_token) });
        return;
      }
      setCelebrating(true);
      // Con movimiento reducido no hay celebración que esperar.
      window.setTimeout(
        () => {
          login(response);
          navigate(POST_LOGIN_PATH, { replace: true });
        },
        reducedMotion ? 0 : CELEBRATION_MS,
      );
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

  const state = error ? 'taken' : availability;

  return (
    <main className="relative grid min-h-dvh place-items-center overflow-hidden bg-surface-base px-4 py-6">
      <Aurora />

      <section
        aria-labelledby="welcome-title"
        className={cx(
          'relative w-full max-w-[30rem] animate-card-in-slow rounded-[1.2rem] border border-white/10 bg-surface/80 px-8 pt-9 pb-8 text-center shadow-[0_2rem_5rem_rgb(0_0_0/45%)] backdrop-blur-[14px] transition-[transform,box-shadow] duration-500 max-sm:px-5',
          celebrating &&
            'scale-[1.03] shadow-[0_2rem_6rem_color-mix(in_oklab,var(--color-primary-500)_40%,transparent)]',
        )}
        data-celebrating={celebrating || undefined}
      >
        <div className="relative mx-auto mb-4 grid h-[84px] w-[84px] animate-pop-slow place-items-center rounded-full tone-cta [animation-delay:150ms]">
          <span
            aria-hidden="true"
            className="absolute -inset-1.5 animate-ring-pulse rounded-full border-2 border-primary-300/60 [animation-delay:900ms]"
          />
          {signup.avatar_url ? (
            <img
              alt=""
              className="h-[78px] w-[78px] rounded-full object-cover"
              referrerPolicy="no-referrer"
              src={signup.avatar_url}
            />
          ) : (
            <span className="grid h-[78px] w-[78px] place-items-center rounded-full bg-surface-header text-3xl font-extrabold">
              {initial}
            </span>
          )}
          {celebrating && (
            <div aria-hidden="true" className="absolute inset-1/2">
              {CONFETTI.map((index) => (
                <i
                  className="absolute h-2 w-2 animate-burst rounded-sm"
                  key={index}
                  style={
                    {
                      '--angle': `${index * 25.7}deg`,
                      background: `hsl(${index * 26}deg 85% 65%)`,
                    } as CSSProperties
                  }
                />
              ))}
            </div>
          )}
        </div>

        <p className="eyebrow animate-fade-in [animation-delay:250ms]">
          Te damos la bienvenida a Discordia
        </p>
        <AnimatedTitle
          className="mt-2 mb-2.5 text-[clamp(1.45rem,4.5vw,1.9rem)] leading-tight font-extrabold"
          id="welcome-title"
          text={TITLE}
        />
        <p className="mx-auto mb-6 max-w-96 animate-fade-in text-sm leading-normal text-fg-muted [animation-delay:900ms]">
          Entraste con <strong className="font-semibold text-fg-soft">{signup.email}</strong>. Elegí
          cómo te van a ver los demás; podés cambiarlo después desde tu perfil.
        </p>

        {expired ? (
          <div className="grid gap-2 text-sm text-danger-300" role="alert">
            <p>Pasó demasiado tiempo y la sesión con Google venció.</p>
            <Link className="font-bold text-primary-300" to="/login">
              Volver a iniciar sesión
            </Link>
          </div>
        ) : (
          <form
            className="grid animate-word-in gap-2.5 [animation-delay:1s]"
            onSubmit={handleSubmit}
          >
            <label className="sr-only" htmlFor="username">
              Nombre de usuario
            </label>
            <div
              className="field flex items-center gap-1.5 bg-surface-sunken px-3.5"
              data-state={
                state === 'available' ? 'valid' : state === 'taken' ? 'invalid' : undefined
              }
            >
              <span aria-hidden="true" className="text-lg font-bold text-fg-faint">
                @
              </span>
              <input
                aria-describedby="username-status"
                aria-invalid={availability === 'taken' || Boolean(error)}
                autoComplete="username"
                autoFocus
                className="min-w-0 flex-1 bg-transparent py-3 text-lg font-semibold text-fg outline-none"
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
              <AvailabilityIcon state={state} />
            </div>

            <p
              aria-live="polite"
              className={cx(
                'min-h-[1.2em] text-left text-xs transition-colors',
                state === 'available'
                  ? 'text-success-400'
                  : state === 'taken'
                    ? 'text-danger-300'
                    : 'text-fg-subtle',
              )}
              id="username-status"
            >
              {error ?? statusText(availability)}
            </p>

            <button
              className="tone-cta button-cta mt-1.5 rounded-xl px-4 py-3.5 text-base font-bold disabled:cursor-not-allowed disabled:opacity-60"
              disabled={!canSubmit}
              type="submit"
            >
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

/** Ícono del campo: buscando (gira), libre (✓) o tomado (✕), con un "pop" al cambiar. */
function AvailabilityIcon({ state }: { state: string }) {
  if (state === 'checking')
    return (
      <span
        aria-hidden="true"
        className="h-[22px] w-[22px] shrink-0 animate-spin rounded-full border-2 border-white/20 border-t-primary-300"
      />
    );
  if (state !== 'available' && state !== 'taken')
    return <span aria-hidden="true" className="h-[22px] w-[22px] shrink-0" />;
  return (
    <span
      aria-hidden="true"
      className={cx(
        'grid h-[22px] w-[22px] shrink-0 animate-pop place-items-center rounded-full text-xs font-black text-fg',
        state === 'available' ? 'bg-success-500' : 'bg-danger-500',
      )}
    >
      {state === 'available' ? '✓' : '✕'}
    </span>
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
