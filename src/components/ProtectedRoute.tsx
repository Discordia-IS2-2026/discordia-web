import { Navigate, Outlet, useLocation } from 'react-router-dom';

import { useAuth } from '@discordia/core';

export function ProtectedRoute() {
  const { isAuthenticated } = useAuth();
  const location = useLocation();

  if (!isAuthenticated) {
    return <Navigate to="/login" replace state={{ from: location }} />;
  }

  return <Outlet />;
}
