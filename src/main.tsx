import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';

import {
  AuthProvider,
  configureDiscordia,
  createWebStorage,
  PresenceProvider,
} from '@discordia/core';

import { AppRoutes } from './routes/AppRoutes';
import { DirectMessagesRealtimeProvider } from './realtime/DirectMessagesRealtimeProvider';
import { PresenceActivityTracker } from './presence/PresenceActivityTracker';
import { resolvePresenceSocketUrl } from './presence/presenceSocketUrl';
import { resolveVoiceSocketUrl } from './voice/voiceSocketUrl';
import { applyAppearance, readCachedAppearance } from './theme/applyTheme';
import { ThemeProvider } from './theme/ThemeProvider';
import { installMobileViewportFixes } from './pwa/mobileViewport';
import './styles/index.css';

configureDiscordia({
  apiUrl: import.meta.env.DEV ? '/api' : import.meta.env.VITE_API_URL,
  messagingUrl: import.meta.env.DEV ? '/messaging' : import.meta.env.VITE_MESSAGING_URL,
  // El gateway solo autentica el upgrade del WebSocket (routes/upgrade.ts), no
  // proxya el polling HTTP de /socket.io: forzamos WebSocket para el socket.
  socketOptions: { transports: ['websocket'] },
  // En dev los sockets quedan undefined (mismo origen, proxy de Vite). En prod
  // van al gateway: por defecto VITE_API_URL, salvo que se indique otra URL.
  messagingSocketUrl: import.meta.env.DEV
    ? undefined
    : import.meta.env.VITE_MESSAGING_SOCKET_URL || import.meta.env.VITE_API_URL,
  notificationsSocketUrl: import.meta.env.DEV
    ? undefined
    : import.meta.env.VITE_NOTIFICATIONS_SOCKET_URL || import.meta.env.VITE_API_URL,
  rabbitmqWsUrl: import.meta.env.VITE_RABBITMQ_WS_URL,
  // Presencia de voz: en produccion va directo al gateway (ver voiceSocketUrl.ts).
  voiceSocketUrl: resolveVoiceSocketUrl(import.meta.env.DEV, import.meta.env.VITE_API_URL),
  // Presencia de usuario (CA1): mismo criterio que voz, va al gateway en producción.
  presenceSocketUrl: resolvePresenceSocketUrl(import.meta.env.DEV, import.meta.env.VITE_API_URL),
  storage: createWebStorage(),
});

// iPhone/iPad: sin zoom con los dedos y la app entera visible con el teclado abierto.
installMobileViewportFixes();

// Último tema de este navegador antes del primer render, para no parpadear.
applyAppearance(readCachedAppearance());

const root = document.getElementById('root');

if (!root) {
  throw new Error('Root element not found');
}

createRoot(root).render(
  <StrictMode>
    <BrowserRouter>
      <AuthProvider>
        <ThemeProvider>
          <PresenceProvider>
            <PresenceActivityTracker />
            <DirectMessagesRealtimeProvider>
              <AppRoutes />
            </DirectMessagesRealtimeProvider>
          </PresenceProvider>
        </ThemeProvider>
      </AuthProvider>
    </BrowserRouter>
  </StrictMode>,
);
