import { Route, Routes } from 'react-router-dom';

import { AppShell } from '../components/AppShell';
import { ProtectedRoute } from '../components/ProtectedRoute';
import { AccountSecurityPage } from '../pages/AccountSecurityPage';
import { AppearancePage } from '../pages/AppearancePage';
import { SoundsPage } from '../pages/SoundsPage';
import { PlatformStatusPage } from '../pages/PlatformStatusPage';
import { ChooseUsernamePage } from '../pages/ChooseUsernamePage';
import { ForgotPasswordPage } from '../pages/ForgotPasswordPage';
import { FriendInvitePage } from '../pages/FriendInvitePage';
import { InvitePage } from '../pages/InvitePage';
import { LandingPage } from '../pages/LandingPage';
import { LoginPage } from '../pages/LoginPage';
import { NotFoundPage } from '../pages/NotFoundPage';
import { RegisterPage } from '../pages/RegisterPage';
import { ResetPasswordPage } from '../pages/ResetPasswordPage';
import { ServerPage } from '../pages/ServerPage';
import { DirectMessagesPage } from '../pages/DirectMessagesPage';
import { PremiumReturnPage } from '../pages/PremiumReturnPage';
import { PointsPage } from '../pages/PointsPage';
import { AccountSettingsLayout } from '../features/settings/AccountSettingsLayout';
import {
  ACCOUNT_SECURITY_PATH,
  APPEARANCE_PATH,
  PLATFORM_STATUS_PATH,
  POINTS_PATH,
  POINTS_RETURN_PATH,
  POST_LOGIN_PATH,
  PREMIUM_RETURN_PATHS,
  SOUNDS_PATH,
} from './paths';
import { PostLoginRedirect } from './PostLoginRedirect';
import type { PremiumReturnKind } from './paths';

export function AppRoutes() {
  return (
    <Routes>
      <Route index element={<LandingPage />} />
      <Route path="login" element={<LoginPage />} />
      <Route path="register" element={<RegisterPage />} />
      <Route path="forgot-password" element={<ForgotPasswordPage />} />
      <Route path="reset-password" element={<ResetPasswordPage />} />
      {/* Primer login con Google: elegir el nombre de usuario antes de crear la cuenta. */}
      <Route path="welcome/username" element={<ChooseUsernamePage />} />
      <Route element={<ProtectedRoute />}>
        {/* Destino del login (y la URL vieja de Explorar): invitación pendiente o /messages. */}
        <Route path={POST_LOGIN_PATH.slice(1)} element={<PostLoginRedirect />} />
        <Route element={<AppShell />}>
          <Route path="messages" element={<DirectMessagesPage />} />
          <Route path="friends" element={<DirectMessagesPage view="friends" />} />
          <Route path="messages/new/:recipientId" element={<DirectMessagesPage />} />
          <Route path="messages/:conversationId" element={<DirectMessagesPage />} />
          <Route path="invite/:code" element={<InvitePage />} />
          {/* Link de invitación de amistad: adentro de ProtectedRoute, el login vuelve acá. */}
          <Route path="friend-invite/:code" element={<FriendInvitePage />} />
          <Route path="servers/:serverId" element={<ServerPage />} />
          <Route path="servers/:serverId/channels/:channelId" element={<ServerPage />} />
          {/* Administración del servidor: panel a pantalla completa sobre la página del servidor. */}
          <Route path="servers/:serverId/settings/:tab" element={<ServerPage />} />
          {/* Ajustes de la cuenta: pantalla completa como Administrar servidor, mismas URLs. */}
          <Route element={<AccountSettingsLayout />}>
            <Route path={ACCOUNT_SECURITY_PATH.slice(1)} element={<AccountSecurityPage />} />
            <Route path={APPEARANCE_PATH.slice(1)} element={<AppearancePage />} />
            <Route path={SOUNDS_PATH.slice(1)} element={<SoundsPage />} />
            <Route path={POINTS_PATH.slice(1)} element={<PointsPage />} />
            <Route path={POINTS_RETURN_PATH.slice(1)} element={<PointsPage returning />} />
            <Route path={PLATFORM_STATUS_PATH.slice(1)} element={<PlatformStatusPage />} />
          </Route>
          {(Object.keys(PREMIUM_RETURN_PATHS) as PremiumReturnKind[]).map((kind) => (
            <Route
              element={<PremiumReturnPage key={kind} kind={kind} />}
              key={kind}
              path={PREMIUM_RETURN_PATHS[kind].slice(1)}
            />
          ))}
        </Route>
      </Route>
      <Route path="*" element={<NotFoundPage />} />
    </Routes>
  );
}
