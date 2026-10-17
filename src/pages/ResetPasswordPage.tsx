import { useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import type { FormEvent } from 'react';

import { PageShell } from '../components/PageShell';
import { PasswordRequirements } from '../components/PasswordRequirements';
import { authApi } from '@discordia/core';
import { ApiError } from '@discordia/core';
import { useAuth } from '@discordia/core';

export function ResetPasswordPage() {
  const [searchParams] = useSearchParams();
  const token = searchParams.get('token');
  const { logout } = useAuth();

  const [newPassword, setNewPassword] = useState('');
  const [confirmation, setConfirmation] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);
  const [tokenInvalid, setTokenInvalid] = useState(!token);
  const [isSubmitting, setIsSubmitting] = useState(false);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!token) {
      setTokenInvalid(true);
      return;
    }

    setError(null);
    setIsSubmitting(true);

    try {
      const response = await authApi.resetPassword({
        token,
        new_password: newPassword,
        new_password_confirmation: confirmation,
      });

      // La contraseña nueva invalida cualquier sesion vieja que este
      // navegador tuviera guardada .
      logout();
      setSuccessMessage(response.message);
    } catch (caughtError) {
      if (caughtError instanceof ApiError && caughtError.status === 410) {
        setTokenInvalid(true);
      } else if (caughtError instanceof ApiError) {
        setError(caughtError.message);
      } else {
        setError('No pudimos actualizar tu contraseña. Intenta de nuevo en unos minutos.');
      }
    } finally {
      setIsSubmitting(false);
    }
  }

  if (tokenInvalid) {
    return (
      <PageShell
        title="Este enlace ya no es válido"
        description="El enlace de recuperación expiró, ya fue usado o no existe."
      >
        <p className="field-help">
          <Link to="/forgot-password">Pedir un nuevo enlace de recuperación</Link>
        </p>
      </PageShell>
    );
  }

  if (successMessage) {
    return (
      <PageShell title="Contraseña actualizada" description={successMessage}>
        <p className="field-help">
          <Link to="/login">Ir a iniciar sesión</Link>
        </p>
      </PageShell>
    );
  }

  return (
    <PageShell title="Define tu nueva contraseña" description="Elige una contraseña segura para tu cuenta.">
      <form
        aria-describedby={error ? 'reset-password-error' : undefined}
        className="stack"
        onSubmit={handleSubmit}
      >
        <label htmlFor="new-password">Nueva contraseña</label>
        <div className="password-field">
          <input
            autoComplete="new-password"
            id="new-password"
            onChange={(event) => setNewPassword(event.target.value)}
            placeholder="Crea una contraseña segura"
            required
            type={showPassword ? 'text' : 'password'}
            value={newPassword}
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

        <PasswordRequirements password={newPassword} />

        <label htmlFor="new-password-confirmation">Confirma tu nueva contraseña</label>
        <input
          autoComplete="new-password"
          id="new-password-confirmation"
          onChange={(event) => setConfirmation(event.target.value)}
          placeholder="Repite la contraseña"
          required
          type={showPassword ? 'text' : 'password'}
          value={confirmation}
        />

        {error && (
          <span className="form-error" id="reset-password-error" role="alert">
            {error}
          </span>
        )}

        <button disabled={isSubmitting} type="submit">
          {isSubmitting ? 'Actualizando...' : 'Actualizar contraseña'}
        </button>
      </form>
    </PageShell>
  );
}
