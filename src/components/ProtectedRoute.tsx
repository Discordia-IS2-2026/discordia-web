import { Navigate, Outlet, useLocation } from 'react-router-dom';

import { useAuth } from '@discordia/core';

import { rememberInviteForLogin } from '../routes/returnAfterLogin';

export function ProtectedRoute() {
  const { isAuthenticated } = useAuth();
  const location = useLocation();

  if (!isAuthenticated) {
    // Un link de invitación abierto sin sesión: PostLoginRedirect lo retoma después del login.
    rememberInviteForLogin(location.pathname);
    return <Navigate to="/login" replace state={{ from: location }} />;
  }

  return <Outlet />;
}
