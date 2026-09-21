import { useState } from 'react';
import { Navigate, useNavigate } from 'react-router-dom';

import { PageShell } from '../components/PageShell';
import { isValidDemoUserId } from '../contexts/authStorage';
import { useAuth } from '../hooks/useAuth';

export function LoginPage() {
  const [userId, setUserId] = useState('');
  const [error, setError] = useState<string | null>(null);
  const { isAuthenticated, login } = useAuth();
  const navigate = useNavigate();

  if (isAuthenticated) {
    return <Navigate to="/app" replace />;
  }

  return (
    <PageShell
      title="Demo login"
      description="Enter a user UUID to start a temporary development session."
    >
      <p className="auth-note">
        Development only — this will be replaced by Users, JWT, and API Gateway authentication.
      </p>
      <form
        className="stack"
        onSubmit={(event) => {
          event.preventDefault();
          const normalizedUserId = userId.trim();

          if (!isValidDemoUserId(normalizedUserId)) {
            setError('Enter a valid UUID in 8-4-4-4-12 format.');
            return;
          }

          login(normalizedUserId);
          navigate('/app', { replace: true });
        }}
      >
        <label htmlFor="user-id">User UUID</label>
        <input
          aria-describedby={error ? 'user-id-help user-id-error' : 'user-id-help'}
          aria-invalid={error ? true : undefined}
          autoCapitalize="none"
          autoComplete="off"
          id="user-id"
          onChange={(event) => {
            setUserId(event.target.value);
            setError(null);
          }}
          placeholder="xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx"
          spellCheck={false}
          type="text"
          value={userId}
        />
        <span className="field-help" id="user-id-help">
          Use a different UUID in each browser session to test multiple users.
        </span>
        {error && (
          <span className="form-error" id="user-id-error" role="alert">
            {error}
          </span>
        )}
        <button type="submit">Enter Discordia</button>
      </form>
    </PageShell>
  );
}
