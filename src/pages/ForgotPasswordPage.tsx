import { useState } from 'react';
import { Link } from 'react-router-dom';
import type { FormEvent } from 'react';

import { PageShell } from '../components/PageShell';
import { authApi } from '@discordia/core';
import { ApiError } from '@discordia/core';

export function ForgotPasswordPage() {
  const [email, setEmail] = useState('');
  const [successMessage, setSuccessMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setSuccessMessage(null);
    setIsSubmitting(true);

    try {
      const response = await authApi.forgotPassword({ email: email.trim() });
      setSuccessMessage(response.message);
    } catch (caughtError) {
      if (caughtError instanceof ApiError && caughtError.status === 429) {
        setError('Demasiadas solicitudes de recuperación. Espera una hora antes de volver a intentar.');
      } else if (caughtError instanceof ApiError) {
        setError(caughtError.message);
      } else {
        setError('No pudimos procesar tu solicitud. Intenta de nuevo en unos minutos.');
      }
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <PageShell
      title="Recupera tu contraseña"
      description="Ingresa tu correo y te mandamos instrucciones para definir una nueva contraseña."
    >
      {successMessage ? (
        <p className="field-help" role="status">
          {successMessage}
        </p>
      ) : (
        <form
          aria-describedby={error ? 'forgot-password-error' : undefined}
          className="stack"
          onSubmit={handleSubmit}
        >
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

          {error && (
            <span className="form-error" id="forgot-password-error" role="alert">
              {error}
            </span>
          )}

          <button disabled={isSubmitting} type="submit">
            {isSubmitting ? 'Enviando...' : 'Enviar instrucciones'}
          </button>
        </form>
      )}

      <p className="field-help">
        <Link to="/login">Volver a iniciar sesión</Link>
      </p>
    </PageShell>
  );
}
