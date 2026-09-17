import { useState } from 'react';
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom';

import { PageShell } from '../components/PageShell';
import { useAuth } from '../hooks/useAuth';

interface LocationState {
  from?: {
    pathname: string;
  };
}

export function LoginPage() {
  const [token, setToken] = useState('');
  const { isAuthenticated, login } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const destination = (location.state as LocationState | null)?.from?.pathname ?? '/app';

  if (isAuthenticated) {
    return <Navigate to="/app" replace />;
  }

  return (
    <PageShell title="Log in" description="Authentication UI will be implemented here.">
      <form
        className="stack"
        onSubmit={(event) => {
          event.preventDefault();
          const nextToken = token.trim();

          if (nextToken) {
            login(nextToken);
            navigate(destination, { replace: true });
          }
        }}
      >
        <label htmlFor="token">Development token</label>
        <input
          id="token"
          onChange={(event) => setToken(event.target.value)}
          placeholder="Paste an access token"
          type="text"
          value={token}
        />
        <button type="submit">Continue</button>
      </form>
      <p>
        Need an account? <Link to="/register">Register</Link>
      </p>
    </PageShell>
  );
}
