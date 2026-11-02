import { Navigate, Route, Routes } from 'react-router-dom';

import { AppShell } from '../components/AppShell';
import { ProtectedRoute } from '../components/ProtectedRoute';
import { useAuth } from '@discordia/core';
import { AccountSecurityPage } from '../pages/AccountSecurityPage';
import { AppPage } from '../pages/AppPage';
import { ChooseUsernamePage } from '../pages/ChooseUsernamePage';
import { ForgotPasswordPage } from '../pages/ForgotPasswordPage';
import { InvitePage } from '../pages/InvitePage';
import { LoginPage } from '../pages/LoginPage';
import { NotFoundPage } from '../pages/NotFoundPage';
import { RegisterPage } from '../pages/RegisterPage';
import { ResetPasswordPage } from '../pages/ResetPasswordPage';
import { ServerPage } from '../pages/ServerPage';
import { DirectMessagesPage } from '../pages/DirectMessagesPage';
import { ACCOUNT_SECURITY_PATH } from './paths';

function HomeRedirect() {
  const { isAuthenticated } = useAuth();

  return <Navigate to={isAuthenticated ? '/app' : '/login'} replace />;
}

export function AppRoutes() {
  return (
    <Routes>
      <Route index element={<HomeRedirect />} />
      <Route path="login" element={<LoginPage />} />
      <Route path="register" element={<RegisterPage />} />
      <Route path="forgot-password" element={<ForgotPasswordPage />} />
      <Route path="reset-password" element={<ResetPasswordPage />} />
      {/* Primer login con Google: elegir el nombre de usuario antes de crear la cuenta. */}
      <Route path="welcome/username" element={<ChooseUsernamePage />} />
      <Route element={<ProtectedRoute />}>
        <Route element={<AppShell />}>
          <Route path="app" element={<AppPage />} />
          <Route path="messages" element={<DirectMessagesPage />} />
          <Route path="messages/new/:recipientId" element={<DirectMessagesPage />} />
          <Route path="messages/:conversationId" element={<DirectMessagesPage />} />
          <Route path="invite/:code" element={<InvitePage />} />
          <Route path="servers/:serverId" element={<ServerPage />} />
          <Route path="servers/:serverId/channels/:channelId" element={<ServerPage />} />
          {/* Administración del servidor: panel a pantalla completa sobre la página del servidor. */}
          <Route path="servers/:serverId/settings/:tab" element={<ServerPage />} />
          <Route path={ACCOUNT_SECURITY_PATH.slice(1)} element={<AccountSecurityPage />} />
        </Route>
      </Route>
      <Route path="*" element={<NotFoundPage />} />
    </Routes>
  );
}
