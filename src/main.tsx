import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';

import { AuthProvider, configureDiscordia, createWebStorage } from '@discordia/core';

import { AppRoutes } from './routes/AppRoutes';
import './styles/global.css';

configureDiscordia({
  apiUrl: import.meta.env.DEV ? '/api' : import.meta.env.VITE_API_URL,
  messagingUrl: import.meta.env.DEV ? '/messaging' : import.meta.env.VITE_MESSAGING_URL,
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