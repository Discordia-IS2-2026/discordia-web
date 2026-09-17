import { Link, Outlet } from 'react-router-dom';

import { useAuth } from '../hooks/useAuth';

export function AppLayout() {
  const { logout } = useAuth();

  return (
    <div className="app-layout">
      <header className="app-header">
        <Link className="brand" to="/app">
          Discordia
        </Link>
        <nav aria-label="Main navigation">
          <Link to="/app">Home</Link>
          <button className="link-button" onClick={logout} type="button">
            Log out
          </button>
        </nav>
      </header>
      <Outlet />
    </div>
  );
}
