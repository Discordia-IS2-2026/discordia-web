import { useEffect, useState } from 'react';
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom';
import type { FormEvent } from 'react';

import { GoogleSignInButton } from '../auth/GoogleSignInButton';
import { readMfaLoginToken } from '../auth/mfaLoginState';
import { useGoogleLogin } from '../auth/useGoogleLogin';
import { PageShell } from '../components/PageShell';
import { POST_LOGIN_PATH } from '../routes/paths';
import {
  INVALID_MFA_CODE_MESSAGE,
  MFA_TOKEN_INVALID_MESSAGE,
  retryAfterMessage,
} from '../components/twoFactorMessages';
import { ApiError, classifyTwoFactorLoginError, looksLikeRecoveryCode } from '@discordia/core';
import { useAuth, useTwoFactorLogin } from '@discordia/core';

type CodeMode = 'totp' | 'recovery';

interface CodeError {
  message: string;
  // 503 o red: el mismo código puede servir si se reintenta.
  canRetry: boolean;
}

const TOTP_LENGTH = 6;
const RECOVERY_CODE_MAX_LENGTH = 19; // XXXX-XXXX-XXXX-XXXX

export function LoginPage() {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  // Segundo paso: existe mientras haya un mfa_token sin usar.
  const location = useLocation();
  // Llega en la navegación cuando el login con Google empezó en otra pantalla.
  const [mfaToken, setMfaToken] = useState(() => readMfaLoginToken(location.state));
  const [codeMode, setCodeMode] = useState<CodeMode>('totp');
  const [code, setCode] = useState('');
  const [codeError, setCodeError] = useState<CodeError | null>(null);
  const { isAuthenticated } = useAuth();
  const { signIn, completeMfaLogin } = useTwoFactorLogin();
  const navigate = useNavigate();

  function startCodeStep(token: string) {
    setError(null);
    setPassword('');
    setShowPassword(false);
    setCode('');
    setCodeMode('totp');
    setCodeError(null);
    setMfaToken(token);
  }

  // CA3: si Google falla, el formulario de email y contraseña sigue disponible.
  const google = useGoogleLogin({ onMfaRequired: startCodeStep });

  // El token no queda en el historial: al recargar se vuelve a las credenciales.
  useEffect(() => {
    if (readMfaLoginToken(location.state)) {
      navigate(location.pathname, { replace: true, state: null });
    }
  }, [location.pathname, location.state, navigate]);

  if (isAuthenticated) {
    return <Navigate to={POST_LOGIN_PATH} replace />;
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setIsSubmitting(true);

    try {
      const result = await signIn({ email: email.trim(), password });
      if (result.status === 'mfa_required') {
        startCodeStep(result.mfaToken);
        return;
      }
      navigate(POST_LOGIN_PATH, { replace: true });
    } catch (caughtError) {
      if (caughtError instanceof ApiError && caughtError.status === 429) {
      setError('Demasiados intentos. Espera unos minutos antes de volver a intentar.');
    } else if (caughtError instanceof ApiError) {
        setError(caughtError.message);
      } else {
        setError('No pudimos iniciar sesión. Intenta de nuevo en unos minutos.');
      }
    } finally {
      setIsSubmitting(false);
    }
  }

  function backToCredentials(message: string | null = null) {
    setMfaToken(null);
    setCode('');
    setCodeError(null);
    setError(message);
  }

  async function verifyCode() {
    if (!mfaToken) return;
    setCodeError(null);
    setIsSubmitting(true);

    try {
      await completeMfaLogin(mfaToken, code.trim());
      navigate(POST_LOGIN_PATH, { replace: true });
    } catch (caughtError) {
      const failure = classifyTwoFactorLoginError(caughtError);
      switch (failure.kind) {
        case 'invalid-code':
          setCodeError({
            message: INVALID_MFA_CODE_MESSAGE,
            canRetry: false,
          });
          break;
        case 'mfa-token-invalid':
          backToCredentials(MFA_TOKEN_INVALID_MESSAGE);
          break;
        case 'too-many-attempts':
          setCodeError({ message: retryAfterMessage(failure.retryAfterSeconds), canRetry: false });
          break;
        case 'account-suspended':
          setCodeError({ message: failure.message, canRetry: false });
          break;
        case 'unavailable':
          setCodeError({
            message: 'No pudimos verificar el código. Revisá tu conexión e intentá de nuevo.',
            canRetry: true,
          });
          break;
      }
    } finally {
      setIsSubmitting(false);
    }
  }

  function handleCodeSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void verifyCode();
  }

  function changeCode(value: string) {
    setCode(value);
    setCodeError(null);
  }

  function switchCodeMode(mode: CodeMode) {
    setCodeMode(mode);
    setCode('');
    setCodeError(null);
  }

  if (mfaToken) {
    const isTotp = codeMode === 'totp';
    const isCodeComplete = isTotp ? code.length === TOTP_LENGTH : looksLikeRecoveryCode(code);

    return (
      <PageShell
        title="Verificación en dos pasos"
        description={
          isTotp
            ? 'Ingresá el código de 6 dígitos que muestra tu app autenticadora.'
            : 'Ingresá uno de los códigos de recuperación que guardaste al activar la verificación.'
        }
      >
        <form
          aria-describedby={codeError ? 'mfa-code-error' : undefined}
          className="stack"
          onSubmit={handleCodeSubmit}
        >
          {isTotp ? (
            <>
              <label htmlFor="mfa-code">Código de verificación</label>
              <input
                aria-invalid={codeError ? true : undefined}
                autoComplete="one-time-code"
                autoFocus
                id="mfa-code"
                inputMode="numeric"
                key="totp"
                maxLength={TOTP_LENGTH}
                onChange={(event) =>
                  changeCode(event.target.value.replace(/\D/g, '').slice(0, TOTP_LENGTH))
                }
                pattern="[0-9]{6}"
                placeholder="123456"
                required
                type="text"
                value={code}
              />
            </>
          ) : (
            <>
              <label htmlFor="mfa-recovery-code">Código de recuperación</label>
              <input
                aria-invalid={codeError ? true : undefined}
                autoCapitalize="characters"
                autoComplete="off"
                autoFocus
                id="mfa-recovery-code"
                key="recovery"
                maxLength={RECOVERY_CODE_MAX_LENGTH}
                onChange={(event) => changeCode(event.target.value.toUpperCase())}
                placeholder="XXXX-XXXX-XXXX-XXXX"
                required
                spellCheck={false}
                type="text"
                value={code}
              />
            </>
          )}

          <button
            className="auth-link-button"
            onClick={() => switchCodeMode(isTotp ? 'recovery' : 'totp')}
            type="button"
          >
            {isTotp ? 'Usar un código de recuperación' : 'Volver a usar la app autenticadora'}
          </button>

          {codeError && (
            <span className="form-error" id="mfa-code-error" role="alert">
              {codeError.message}
            </span>
          )}

          {codeError?.canRetry ? (
            <button disabled={isSubmitting} onClick={() => void verifyCode()} type="button">
              {isSubmitting ? 'Verificando...' : 'Reintentar'}
            </button>
          ) : (
            <button disabled={isSubmitting || !isCodeComplete} type="submit">
              {isSubmitting ? 'Verificando...' : 'Verificar'}
            </button>
          )}
        </form>

        <button
          className="auth-link-button"
          disabled={isSubmitting}
          onClick={() => backToCredentials()}
          type="button"
        >
          Volver al inicio de sesión
        </button>
      </PageShell>
    );
  }

  return (
    <PageShell
      title="Te damos la bienvenida de nuevo"
      description="Nos alegra mucho volver a verte."
    >
      <form aria-describedby={error ? 'login-error' : undefined} className="stack" onSubmit={handleSubmit}>
        <label htmlFor="email">Correo electrónico</label>
        <input
          autoComplete="email"
          id="email"
          onChange={(event) => setEmail(event.target.value)}
          placeholder="ejemplo@correo.com"
          required
          type="email"
          value={email}
        />

        <label htmlFor="password">Contraseña</label>
        <div className="password-field">
          <input
            autoComplete="current-password"
            id="password"
            onChange={(event) => setPassword(event.target.value)}
            placeholder="••••••••••••"
            required
            type={showPassword ? 'text' : 'password'}
            value={password}
          />
          <button
            aria-label={showPassword ? 'Ocultar contraseña' : 'Mostrar contraseña'}
            className="password-toggle"
            onClick={() => setShowPassword((current) => !current)}
            type="button"
          >
            {showPassword ? 'Ocultar' : 'Mostrar'}
          </button>
        </div>

        <Link className="field-help" to="/forgot-password">
          ¿Has olvidado tu contraseña?
        </Link>

        {error && (
          <span className="form-error" id="login-error" role="alert">
            {error}
          </span>
        )}

        <button disabled={isSubmitting} type="submit">
          {isSubmitting ? 'Iniciando sesión...' : 'Iniciar sesión'}
        </button>
      </form>

      <div className="auth-divider">o</div>
      <GoogleSignInButton
        disabled={google.isSubmitting}
        onCredential={google.handleCredential}
        onUnavailable={google.handleUnavailable}
      />
      {google.error && (
        <span className="form-error" role="alert">
          {google.error}
        </span>
      )}

      <p className="field-help">
        ¿Necesitas una cuenta? <Link to="/register">Registrarse</Link>
      </p>
    </PageShell>
  );
}
