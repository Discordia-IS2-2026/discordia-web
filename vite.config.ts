import { fileURLToPath } from 'node:url';
import { defineConfig, loadEnv } from 'vite';
import type { ProxyOptions } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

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

    // Socket de discordia-notifications: el gateway lo rutea por este path.
    proxy['/notifications/socket.io'] = {
      target: apiTarget,
      changeOrigin: true,
      ws: true,
    };

    // El gateway autentica el upgrade y rutea /voice-socket hacia discordia-voice.
    // Sin rewrite: el path tiene que llegar tal cual.
    proxy['/voice-socket'] = {
      target: apiTarget,
      changeOrigin: true,
      ws: true,
    };

    // El gateway autentica el upgrade y rutea /presence-socket hacia discordia-presence.
    proxy['/presence-socket'] = {
      target: apiTarget,
      changeOrigin: true,
      ws: true,
    };
  }

  return {
    plugins: [react(), tailwindcss()],
    resolve: {
      alias: {
        '@discordia/core': fileURLToPath(
          new URL('./packages/discordia-core/src/index.ts', import.meta.url),
        ),
      },
      dedupe: ['react', 'react-dom'],
    },
    server: Object.keys(proxy).length > 0 ? { proxy } : undefined,
    test: {
      environment: 'jsdom',
      setupFiles: ['./src/test/setup.ts'],
      globals: true,
    },
  };
});
