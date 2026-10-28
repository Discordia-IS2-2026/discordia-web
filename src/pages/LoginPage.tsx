import { useState } from 'react';
import { Link, Navigate, useNavigate } from 'react-router-dom';
import type { FormEvent } from 'react';

import { GoogleSignInButton } from '../auth/GoogleSignInButton';
import { useGoogleLogin } from '../auth/useGoogleLogin';
import { PageShell } from '../components/PageShell';
import { authApi } from '@discordia/core';
import { ApiError } from '@discordia/core';
import { useAuth } from '@discordia/core';

export function LoginPage() {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const { isAuthenticated, login } = useAuth();
  const navigate = useNavigate();
  // CA3: si Google falla, el formulario de email y contraseña sigue disponible.
  const google = useGoogleLogin();

  if (isAuthenticated) {
    return <Navigate to="/app" replace />;
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setIsSubmitting(true);

    try {
      const session = await authApi.login({ email: email.trim(), password });
      login(session);
      navigate('/app', { replace: true });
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