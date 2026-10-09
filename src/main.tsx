import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';

import { AuthProvider, configureDiscordia, createWebStorage } from '@discordia/core';

import { AppRoutes } from './routes/AppRoutes';
import { resolveVoiceSocketUrl } from './voice/voiceSocketUrl';
import './styles/global.css';

configureDiscordia({
  apiUrl: import.meta.env.DEV ? '/api' : import.meta.env.VITE_API_URL,
  messagingUrl: import.meta.env.DEV ? '/messaging' : import.meta.env.VITE_MESSAGING_URL,
  //El gateway solo autentica el upgrade del WebSocket (routes/upgrade.ts), no
  //proxya el polling HTTP de /socket.io: forzamos WebSocket para el socket.
  //Presencia de voz: en produccion va directo al gateway (ver voiceSocketUrl.ts).
  voiceSocketUrl: resolveVoiceSocketUrl(import.meta.env.DEV, import.meta.env.VITE_API_URL),
  socketOptions: { transports: ['websocket'] },
  storage: createWebStorage(),
});

const root = document.getElementById('root');

if (!root) {
  throw new Error('Root element not found');
}

createRoot(root).render(
  <StrictMode>
    <BrowserRouter>
      <AuthProvider>
        <AppRoutes />
      </AuthProvider>
    </BrowserRouter>
  </StrictMode>,
);