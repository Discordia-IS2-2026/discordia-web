import { useState } from 'react';
import { Link, Navigate, useNavigate } from 'react-router-dom';
import type { FormEvent } from 'react';

import { GoogleSignInButton } from '../auth/GoogleSignInButton';
import { useGoogleLogin } from '../auth/useGoogleLogin';
import { PageShell } from '../components/PageShell';
import { POST_LOGIN_PATH } from '../routes/paths';
import { PasswordRequirements } from '../components/PasswordRequirements';
import { authApi } from '@discordia/core';
import { ApiError } from '@discordia/core';
import { useAuth } from '@discordia/core';

export function RegisterPage() {
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const { isAuthenticated, login } = useAuth();
  const navigate = useNavigate();
  const google = useGoogleLogin();

  if (isAuthenticated) {
    return <Navigate to={POST_LOGIN_PATH} replace />;
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setIsSubmitting(true);

    try {
      const session = await authApi.register({
        name: name.trim(),
        email: email.trim(),
        password,
      });

      // CA1: el registro deja al usuario logueado de una.
      login(session);
      navigate(POST_LOGIN_PATH, { replace: true });
    } catch (caughtError) {
      // ApiError ya trae el `detail` del Problem+json del backend
      // (CA2: email ya registrado; CA3/CA4: formato/fuerza invalidos).
      if (caughtError instanceof ApiError) {
        setError(caughtError.message);
      } else {
        setError('No pudimos crear la cuenta. Intenta de nuevo en unos minutos.');
      }
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <PageShell title="Crear una cuenta" description="Únete a servidores, canales y conversaciones.">
      <form
        aria-describedby={error ? 'register-error' : undefined}
        className="stack"
        onSubmit={handleSubmit}
      >
        <label htmlFor="name">Nombre</label>
        <input
          autoComplete="name"
          id="name"
          onChange={(event) => setName(event.target.value)}
          placeholder="Cómo te van a ver los demás"
          required
          type="text"
          value={name}
        />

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
            autoComplete="new-password"
            id="password"
            onChange={(event) => setPassword(event.target.value)}
            placeholder="Crea una contraseña segura"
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

        <PasswordRequirements password={password} />

        {error && (
          <span className="form-error" id="register-error" role="alert">
            {error}
          </span>
        )}

        <button disabled={isSubmitting} type="submit">
          {isSubmitting ? 'Creando cuenta...' : 'Continuar'}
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
        ¿Ya tienes una cuenta? <Link to="/login">Iniciar sesión</Link>
      </p>

      {/* Decorativo, igual que el link de "olvidaste tu contrasena" en
          login: no hay paginas de Terminos/Privacidad todavia. */}
      <p className="field-help">
        Al crear una cuenta, aceptas nuestros{' '}
        <a href="#" onClick={(event) => event.preventDefault()}>
          Términos
        </a>{' '}
        y{' '}
        <a href="#" onClick={(event) => event.preventDefault()}>
          Política de Privacidad
        </a>
        .
      </p>
    </PageShell>
  );
}