import { defineConfig, loadEnv } from 'vite';
import type { ProxyOptions } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, '.', '');
  const apiTarget = env.VITE_API_URL;
  const messagingTarget = env.VITE_MESSAGING_URL;
  const serversTarget = env.VITE_SERVERS_URL;

  const proxy: Record<string, ProxyOptions> = {};

  if (serversTarget) {
    proxy['/api/servers'] = {
      target: serversTarget,
      changeOrigin: true,
      rewrite: (path: string) => path.replace(/^\/api/, ''),
    };

    proxy['/api/invites'] = {
      target: serversTarget,
      changeOrigin: true,
      rewrite: (path: string) => path.replace(/^\/api/, ''),
    };

    proxy['/api/ownership-transfers'] = {
      target: serversTarget,
      changeOrigin: true,
      rewrite: (path: string) => path.replace(/^\/api/, ''),
    };
  }

  if (apiTarget) {
    proxy['/api'] = {
      target: apiTarget,
      changeOrigin: true,
      rewrite: (path: string) => path.replace(/^\/api/, ''),
    };
  }

  if (messagingTarget) {
    proxy['/messaging'] = {
      target: messagingTarget,
      changeOrigin: true,
      rewrite: (path: string) => path.replace(/^\/messaging/, ''),
    };

    proxy['/socket.io'] = {
      target: messagingTarget,
      changeOrigin: true,
      ws: true,
    };
  }

  return {
    plugins: [react()],
    server: Object.keys(proxy).length > 0 ? { proxy } : undefined,
    test: {
      environment: 'jsdom',
      setupFiles: ['./src/test/setup.ts'],
      globals: true,
    },
  };
});
