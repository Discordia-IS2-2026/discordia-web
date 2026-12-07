import { beforeEach, describe, expect, it, vi } from 'vitest';

import { configureDiscordia } from '../config';
import { createMemoryStorage } from '../storage';
import { AUTH_SESSION_KEY } from '../auth/authStorage';
import { isAccessTokenExpired, keepSocketTokenFresh } from './socketToken';

const refreshAccessToken = vi.fn<() => Promise<string | null>>();
const refresh = () => refreshAccessToken();

const NOW = Date.UTC(2026, 10, 20, 12);

function jwt(expSeconds: number): string {
  const encode = (value: object) =>
    btoa(JSON.stringify(value)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  return `${encode({ alg: 'HS256' })}.${encode({ sub: 'u', exp: expSeconds })}.firma`;
}
const valid = () => jwt(NOW / 1000 + 3600);
const expired = () => jwt(NOW / 1000 - 60);

type Handler = (...args: unknown[]) => void;
function fakeSocket(token: string, { active = true } = {}) {
  const socketHandlers = new Map<string, Handler>();
  const managerHandlers = new Map<string, Handler>();
  const socket = {
    active,
    auth: { token, userId: 'u' } as Record<string, unknown>,
    connect: vi.fn(),
    on: vi.fn((event: string, handler: Handler) => socketHandlers.set(event, handler)),
    off: vi.fn((event: string) => socketHandlers.delete(event)),
    io: {
      opts: { query: { channelId: 'c', token } as Record<string, string> },
      on: vi.fn((event: string, handler: Handler) => managerHandlers.set(event, handler)),
      off: vi.fn((event: string) => managerHandlers.delete(event)),
    },
  };
  return {
    socket,
    emit: (event: string) => socketHandlers.get(event)?.(new Error('websocket error')),
    emitManager: (event: string) => managerHandlers.get(event)?.(),
  };
}

function storeToken(token: string | null) {
  const storage = createMemoryStorage();
  if (token) storage.setItem(AUTH_SESSION_KEY, JSON.stringify({ access_token: token, refresh_token: 'r' }));
  configureDiscordia({ apiUrl: '/api', messagingUrl: '/messaging', storage });
}

const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

beforeEach(() => {
  vi.useFakeTimers({ now: NOW, toFake: ['Date'] });
  refreshAccessToken.mockReset();
});

describe('isAccessTokenExpired', () => {
  it('distingue vigente, vencido, a punto de vencer e ilegible', () => {
    expect(isAccessTokenExpired(valid(), NOW)).toBe(false);
    expect(isAccessTokenExpired(expired(), NOW)).toBe(true);
    expect(isAccessTokenExpired(jwt(NOW / 1000 + 10), NOW)).toBe(true); // margen de 30 s
    expect(isAccessTokenExpired('no-es-un-jwt', NOW)).toBe(true);
  });
});

describe('keepSocketTokenFresh', () => {
  it('cada reintento usa el último token guardado, sin perder el resto del query ni del auth', () => {
    const fresh = valid();
    storeToken(fresh);
    const { socket, emitManager } = fakeSocket(expired());
    keepSocketTokenFresh(socket as never, () => 'viejo', { refresh });

    emitManager('reconnect_attempt');

    expect(socket.auth).toEqual({ token: fresh, userId: 'u' });
    expect(socket.io.opts.query).toEqual({ channelId: 'c', token: fresh });
  });

  it('si el gateway rechaza con el token vencido, renueva y el reintento usa el nuevo', async () => {
    storeToken(expired());
    const renewed = valid();
    refreshAccessToken.mockResolvedValue(renewed);
    const { socket, emit } = fakeSocket(expired());
    keepSocketTokenFresh(socket as never, () => null, { refresh });

    emit('connect_error');
    await flush();

    expect(refreshAccessToken).toHaveBeenCalledTimes(1);
    expect(socket.io.opts.query.token).toBe(renewed);
    // El Manager sigue reintentando (active): no hace falta forzar connect().
    expect(socket.connect).not.toHaveBeenCalled();
  });

  it('si el servidor rechazó el handshake (socket inactivo), reconecta tras renovar', async () => {
    storeToken(expired());
    refreshAccessToken.mockResolvedValue(valid());
    const { socket, emit } = fakeSocket(expired(), { active: false });
    keepSocketTokenFresh(socket as never, () => null, { refresh });

    emit('connect_error');
    await flush();

    expect(socket.connect).toHaveBeenCalledTimes(1);
  });

  it('con reconnectRejected=false renueva pero no reconecta', async () => {
    storeToken(expired());
    refreshAccessToken.mockResolvedValue(valid());
    const { socket, emit } = fakeSocket(expired(), { active: false });
    keepSocketTokenFresh(socket as never, () => null, { reconnectRejected: false, refresh });

    emit('connect_error');
    await flush();

    expect(socket.connect).not.toHaveBeenCalled();
  });

  it('con el token vigente (corte de red) no renueva', async () => {
    const token = valid();
    storeToken(token);
    const { socket, emit } = fakeSocket(token);
    keepSocketTokenFresh(socket as never, () => null, { refresh });

    emit('connect_error');
    await flush();

    expect(refreshAccessToken).not.toHaveBeenCalled();
  });

  it('si otra pestaña ya renovó, usa ese token sin pedir otro', async () => {
    const renewedElsewhere = valid();
    storeToken(renewedElsewhere);
    const { socket, emit } = fakeSocket(expired(), { active: false });
    keepSocketTokenFresh(socket as never, () => null, { refresh });

    emit('connect_error');
    await flush();

    expect(refreshAccessToken).not.toHaveBeenCalled();
    expect(socket.auth.token).toBe(renewedElsewhere);
    expect(socket.connect).toHaveBeenCalledTimes(1);
  });

  it('después de dejar de escuchar no reconecta un socket descartado', async () => {
    storeToken(expired());
    let resolve: (token: string) => void = () => undefined;
    refreshAccessToken.mockReturnValue(new Promise((r) => (resolve = r)));
    const { socket, emit } = fakeSocket(expired(), { active: false });
    const stop = keepSocketTokenFresh(socket as never, () => null, { refresh });

    emit('connect_error');
    stop();
    resolve(valid());
    await flush();

    expect(socket.connect).not.toHaveBeenCalled();
  });
});
