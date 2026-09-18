import { useState } from 'react';
import { Link, Navigate, useNavigate } from 'react-router-dom';
import type { FormEvent } from 'react';

import { PageShell } from '../components/PageShell';
import { authApi } from '../api/auth';
import { ApiError } from '../api/client';
import { useAuth } from '../hooks/useAuth';

type PasswordStrengthLabel = 'Muy debil' | 'Debil' | 'Media' | 'Fuerte';

function getPasswordStrengthLabel(password: string): PasswordStrengthLabel | null {
  if (password.length === 0) {
    return null;
  }

  let score = 0;
  if (password.length >= 8) score += 1;
  if (password.length >= 12) score += 1;
  if (/[A-Z]/.test(password) && /[a-z]/.test(password)) score += 1;
  if (/[0-9]/.test(password)) score += 1;

  if (score <= 1) return 'Muy debil';
  if (score === 2) return 'Debil';
  if (score === 3) return 'Media';
  return 'Fuerte';
}

export function RegisterPage() {
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const { isAuthenticated, login } = useAuth();
  const navigate = useNavigate();

  const strengthLabel = getPasswordStrengthLabel(password);

  if (isAuthenticated) {
    return <Navigate to="/app" replace />;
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
      login(session);
      navigate('/app', { replace: true });
    } catch (caughtError) {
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
    <PageShell title="Crear una cuenta" description="Unite a servidores, canales y conversaciones.">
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
          placeholder="Como te van a ver los demas"
          required
          type="text"
          value={name}
        />

        <label htmlFor="email">Correo electronico</label>
        <input
          autoComplete="email"
          id="email"
          onChange={(event) => setEmail(event.target.value)}
          placeholder="ejemplo@correo.com"
          required
          type="email"
          value={email}
        />

        <label htmlFor="password">Contrasena</label>
        <input
          autoComplete="new-password"
          id="password"
          onChange={(event) => setPassword(event.target.value)}
          placeholder="Minimo 8 caracteres"
          required
          type="password"
          value={password}
        />
        <span className="field-help">
          {strengthLabel ? `Seguridad: ${strengthLabel}. ` : ''}
          Minimo 8 caracteres, con mayuscula, minuscula y numero.
        </span>

        {error && (
          <span className="form-error" id="register-error" role="alert">
            {error}
          </span>
        )}

        <button disabled={isSubmitting} type="submit">
          {isSubmitting ? 'Creando cuenta...' : 'Continuar'}
        </button>
      </form>

      <p className="field-help">
        Ya tenes una cuenta? <Link to="/login">Iniciar sesion</Link>
      </p>
    </PageShell>
  );
}