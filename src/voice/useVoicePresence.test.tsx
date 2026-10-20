import { renderHook } from '@testing-library/react';
import type { PropsWithChildren } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { AuthContext, configureDiscordia, createWebStorage, useVoicePresence } from '@discordia/core';
import type { AuthContextValue } from '@discordia/core';

// Fabrica de sockets inyectada: solo nos interesa CON QUE argumentos se conecta.
const io = vi.fn();

// Sesion real via el AuthContext del core (mas fiel que mockear una ruta interna).
const session = {
  user: { id: 'user-1', name: 'Ana', email: 'a@x.com', role: 'user', created_at: '' },
  accessToken: 'jwt-123',
  isAuthenticated: true,
  login: vi.fn(),
  logout: vi.fn(),
  updateUser: vi.fn(),
} as AuthContextValue;
const wrapper = ({ children }: PropsWithChildren) => (
  <AuthContext.Provider value={session}>{children}</AuthContext.Provider>
);

const fakeSocket = () => ({ on: vi.fn(), off: vi.fn(), emit: vi.fn(), disconnect: vi.fn() });
const CHANNEL = '11111111-1111-4111-8111-111111111111';

beforeEach(() => {
  io.mockReset();
  io.mockImplementation(() => fakeSocket());
});

describe('useVoicePresence — conexion del socket', () => {
  it('produccion: conecta a la URL del gateway configurada (no al origen del sitio estatico)', () => {
    configureDiscordia({
      apiUrl: 'https://gw.example.com',
      messagingUrl: 'https://gw.example.com',
      voiceSocketUrl: 'https://gw.example.com',
      storage: createWebStorage(),
    });

    renderHook(() => useVoicePresence([CHANNEL], io as never), { wrapper });

    expect(io).toHaveBeenCalledTimes(1);
    const [url, options] = io.mock.calls[0];
    expect(url).toBe('https://gw.example.com');
    expect(options).toMatchObject({
      path: '/voice-socket', // distinto de /socket.io (mensajeria): el gateway rutea por path
      transports: ['websocket'], // sin long-polling => sin sticky sessions
      auth: { token: 'jwt-123' }, // voz vuelve a verificar el JWT
      query: { token: 'jwt-123' }, // el gateway autentica el upgrade con ?token=
    });
  });

  it('desarrollo: sin voiceSocketUrl conecta al mismo origen (lo proxea Vite)', () => {
    configureDiscordia({ apiUrl: '/api', messagingUrl: '/messaging', storage: createWebStorage() });

    renderHook(() => useVoicePresence([CHANNEL], io as never), { wrapper });

    expect(io.mock.calls[0][0]).toBeUndefined();
  });

  it('sin canales de voz no abre ningun socket', () => {
    configureDiscordia({ apiUrl: '/api', messagingUrl: '/messaging', storage: createWebStorage() });

    renderHook(() => useVoicePresence([], io as never), { wrapper });

    expect(io).not.toHaveBeenCalled();
  });

  it('al desmontar cierra el socket', () => {
    configureDiscordia({ apiUrl: '/api', messagingUrl: '/messaging', storage: createWebStorage() });
    const socket = fakeSocket();
    io.mockImplementation(() => socket);

    const { unmount } = renderHook(() => useVoicePresence([CHANNEL], io as never), { wrapper });
    unmount();

    expect(socket.disconnect).toHaveBeenCalled();
  });
});
