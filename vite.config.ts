import { defineConfig, loadEnv } from 'vite';
import type { ProxyOptions } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, '.', '');
  const apiTarget = env.VITE_API_URL;

  const proxy: Record<string, ProxyOptions> = {};

  if (apiTarget) {
    proxy['/api'] = {
      target: apiTarget,
      changeOrigin: true,
      rewrite: (path: string) => path.replace(/^\/api/, ''),
    };

    proxy['/socket.io'] = {
      target: apiTarget,
      changeOrigin: true,
      ws: true,
    };

    // Socket.IO de discordia-notifications (path propio, ver routes/upgrade.ts del gateway).
    proxy['/notifications/socket.io'] = {
      target: apiTarget,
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
