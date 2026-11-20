import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { PropsWithChildren } from 'react';
import type { io } from 'socket.io-client';

import { AuthContext } from '../auth/AuthContext';
import { storeSession } from '../auth/authStorage';
import { configureDiscordia, getDiscordiaConfig } from '../config';
import { createMemoryStorage } from '../storage';
import type { AuthContextValue, RegisteredUser } from '../types/auth';
import { PresenceProvider } from './PresenceProvider';
import { useUserPresence } from './useUserPresence';
import { usePresenceControls } from './usePresenceControls';

const ME = '11111111-1111-4111-8111-111111111111';
const ALICE = '22222222-2222-4222-8222-222222222222';
const BOB = '33333333-3333-4333-8333-333333333333';
const CAROL = '44444444-4444-4444-8444-444444444444';

const user: RegisteredUser = {
  id: ME,
  name: 'Yo',
  email: 'yo@discordia.test',
  role: 'user',
  created_at: '2026-01-01T00:00:00.000Z',
};

/** Socket.IO falso: registra handlers, emite eventos del servidor y responde los acks. */
class FakeSocket {
  connected = false;
  handlers = new Map<string, Set<(...args: unknown[]) => void>>();
  emitted: { event: string; payload?: unknown }[] = [];
  /** Estado que el servidor responde a cada usuario en el snapshot. */
  serverStatus: Record<string, 'online' | 'offline'> = {};
  /** Actividad que el servidor manda en el snapshot (solo los que tienen). */
  serverActivities: Record<string, unknown> = {};
  auth: Record<string, unknown>;
  /** Manager de Socket.IO: eventos de reconexión (ver reconnect_attempt en el provider). */
  managerHandlers = new Map<string, () => void>();
  io = {
    opts: { query: {} as Record<string, unknown> },
    on: (event: string, handler: () => void) => {
      this.managerHandlers.set(event, handler);
    },
    off: (event: string) => {
      this.managerHandlers.delete(event);
    },
  };
  constructor(public url: string | undefined, public options: Record<string, unknown>) {
    this.auth = (options.auth as Record<string, unknown>) ?? {};
    this.io.opts.query = (options.query as Record<string, unknown>) ?? {};
  }

  on(event: string, handler: (...args: unknown[]) => void) {
    if (!this.handlers.has(event)) this.handlers.set(event, new Set());
    this.handlers.get(event)!.add(handler);
    return this;
  }
  off(event: string, handler: (...args: unknown[]) => void) {
    this.handlers.get(event)?.delete(handler);
    return this;
  }
  connect() {
    return this;
  }
  disconnect() {
    this.connected = false;
    return this;
  }
  emit(event: string, payload?: unknown, ack?: (res: unknown) => void) {
    this.emitted.push({ event, payload });
    if (event === 'presence:subscribe' && ack) {
      const ids = (payload as { userIds: string[] }).userIds;
      const users = Object.fromEntries(ids.map((id) => [id, this.serverStatus[id] ?? 'offline']));
      const activities = Object.fromEntries(
        ids.filter((id) => id in this.serverActivities).map((id) => [id, this.serverActivities[id]]),
      );
      ack({ users, activities });
    }
    return this;
  }

  /** Simula la conexión establecida (dispara `connect`). */
  open() {
    this.connected = true;
    this.fire('connect');
  }
  /** Simula la caída de la conexión. */
  drop() {
    this.connected = false;
    this.fire('disconnect');
  }
  /** Llega un evento del servidor (p. ej. presence:changed). */
  serverEmit(event: string, payload: unknown) {
    act(() => this.fire(event, payload));
  }
  private fire(event: string, payload?: unknown) {
    act(() => {
      this.handlers.get(event)?.forEach((handler) => handler(payload));
    });
  }
  subscribeCalls() {
    return this.emitted.filter((e) => e.event === 'presence:subscribe').map((e) => (e.payload as { userIds: string[] }).userIds);
  }
}

let sockets: FakeSocket[];
const createSocket = vi.fn((url: string | undefined, options: Record<string, unknown>) => {
  const socket = new FakeSocket(url, options);
  sockets.push(socket);
  return socket as unknown as ReturnType<typeof io>;
});

function wrapper({ children }: PropsWithChildren) {
  const value: AuthContextValue = {
    user,
    accessToken: 'token-1',
    isAuthenticated: true,
    login: vi.fn(),
    logout: vi.fn(),
    updateUser: vi.fn(),
  };
  return (
    <AuthContext.Provider value={value}>
      <PresenceProvider createSocket={createSocket as unknown as typeof io}>{children}</PresenceProvider>
    </AuthContext.Provider>
  );
}

function Member({ id }: { id: string }) {
  const { presence } = useUserPresence([id]);
  return <span data-testid={`status-${id}`}>{presence[id] ?? 'desconocido'}</span>;
}

function Listening({ id }: { id: string }) {
  const { activities } = useUserPresence([id]);
  const activity = activities[id];
  return <span data-testid={`activity-${id}`}>{activity ? `${activity.title}|${activity.isPlaying}` : 'nada'}</span>;
}

const SONG = {
  kind: 'spotify' as const,
  title: 'Persiana americana',
  artist: 'Soda Stereo',
  album: 'Signos',
  albumArtUrl: 'https://i.scdn.co/image/abc',
  trackUrl: 'https://open.spotify.com/track/abc',
  isPlaying: true,
  updatedAt: '2026-11-20T12:00:00.000Z',
};

beforeEach(() => {
  sockets = [];
  createSocket.mockClear();
  configureDiscordia({
    apiUrl: 'http://localhost:3000',
    messagingUrl: 'http://localhost:4030',
    presenceSocketUrl: 'https://gw.example.com',
    storage: createMemoryStorage(),
  });
});

afterEach(() => {
  vi.clearAllMocks();
});

describe('PresenceProvider (CA1)', () => {
  it('conecta a /presence-socket con el token de la sesión y la URL configurada', () => {
    render(<Member id={ALICE} />, { wrapper });

    expect(createSocket).toHaveBeenCalledTimes(1);
    const [url, options] = createSocket.mock.calls[0];
    expect(url).toBe('https://gw.example.com');
    expect(options).toMatchObject({
      path: '/presence-socket',
      auth: { token: 'token-1' },
      query: { token: 'token-1' },
      transports: ['websocket'],
    });
    expect(getDiscordiaConfig().presenceSocketUrl).toBe('https://gw.example.com');
  });

  it('al conectar suscribe a los usuarios mirados y muestra el snapshot', () => {
    render(
      <>
        <Member id={ALICE} />
        <Member id={BOB} />
      </>,
      { wrapper },
    );
    const socket = sockets[0];
    socket.serverStatus = { [ALICE]: 'online' };

    socket.open();

    expect(socket.subscribeCalls()).toEqual([[ALICE, BOB]]);
    expect(screen.getByTestId(`status-${ALICE}`).textContent).toBe('online');
    expect(screen.getByTestId(`status-${BOB}`).textContent).toBe('offline');
  });

  it('un delta presence:changed actualiza al usuario en tiempo real', () => {
    render(<Member id={ALICE} />, { wrapper });
    const socket = sockets[0];
    socket.open();
    expect(screen.getByTestId(`status-${ALICE}`).textContent).toBe('offline');

    socket.serverEmit('presence:changed', { userId: ALICE, status: 'online', occurredAt: '2026-10-25T12:00:00.000Z' });

    expect(screen.getByTestId(`status-${ALICE}`).textContent).toBe('online');
  });

  it('tras reconectarse vuelve a suscribir todo lo mirado (las rooms se pierden)', () => {
    render(<Member id={ALICE} />, { wrapper });
    const socket = sockets[0];
    socket.open();
    socket.drop();
    socket.serverStatus = { [ALICE]: 'online' };

    socket.open();

    expect(socket.subscribeCalls()).toEqual([[ALICE], [ALICE]]);
    expect(screen.getByTestId(`status-${ALICE}`).textContent).toBe('online');
  });

  it('al dejar de mirar a un usuario envía presence:unsubscribe (el provider sigue montado)', () => {
    const { rerender } = render(<Member id={ALICE} />, { wrapper });
    const socket = sockets[0];
    socket.open();

    rerender(<></>);

    expect(socket.emitted).toContainEqual({ event: 'presence:unsubscribe', payload: { userIds: [ALICE] } });
  });

  it('con dos componentes mirando al mismo usuario, no se deja de suscribir hasta que se vayan los dos', () => {
    const { rerender } = render(
      <>
        <Member id={ALICE} />
        <Member id={ALICE} />
      </>,
      { wrapper },
    );
    const socket = sockets[0];
    socket.open();

    rerender(<Member id={ALICE} />);
    expect(socket.emitted.filter((e) => e.event === 'presence:unsubscribe')).toHaveLength(0);

    rerender(<></>);
    expect(socket.emitted.filter((e) => e.event === 'presence:unsubscribe')).toEqual([
      { event: 'presence:unsubscribe', payload: { userIds: [ALICE] } },
    ]);
  });

  it('un componente que empieza a mirar después de conectar suscribe enseguida', () => {
    const { rerender } = render(<Member id={ALICE} />, { wrapper });
    const socket = sockets[0];
    socket.open();

    rerender(
      <>
        <Member id={ALICE} />
        <Member id={CAROL} />
      </>,
    );

    expect(socket.subscribeCalls()).toEqual([[ALICE], [CAROL]]);
  });

  it('sin PresenceProvider el hook no suscribe nada y muestra desconocido', () => {
    render(<Member id={ALICE} />);
    expect(screen.getByTestId(`status-${ALICE}`).textContent).toBe('desconocido');
    expect(createSocket).not.toHaveBeenCalled();
  });

  it('ignora ids que no son UUID y no los envía al servidor', () => {
    render(<Member id="no-uuid" />, { wrapper });
    const socket = sockets[0];
    socket.open();
    expect(socket.subscribeCalls()).toEqual([]);
  });
});

function Controls() {
  const { choice, setChoice, reportActivity } = usePresenceControls();
  return (
    <>
      <span data-testid="choice">{choice}</span>
      <button onClick={() => setChoice('dnd')} type="button">
        dnd
      </button>
      <button onClick={() => setChoice('invisible')} type="button">
        invisible
      </button>
      <button onClick={() => reportActivity()} type="button">
        actividad
      </button>
    </>
  );
}

const countEvents = (socket: FakeSocket, event: string) => socket.emitted.filter((e) => e.event === event).length;

describe('PresenceProvider: estado manual y actividad (CA2 / CA3)', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('CA3: elegir no molestar lo envía al servidor y lo muestra', () => {
    render(<Controls />, { wrapper });
    const socket = sockets[0];
    socket.open();

    fireEvent.click(screen.getByRole('button', { name: 'dnd' }));

    expect(socket.emitted).toContainEqual({ event: 'presence:set-status', payload: { status: 'dnd' } });
    expect(screen.getByTestId('choice').textContent).toBe('dnd');
  });

  it('CA3: al reconectar reenvía la elección manual (vive solo en la sesión)', () => {
    render(<Controls />, { wrapper });
    const socket = sockets[0];
    socket.open();
    fireEvent.click(screen.getByRole('button', { name: 'invisible' }));

    socket.drop();
    socket.open();

    expect(countEvents(socket, 'presence:set-status')).toBe(2);
    expect(socket.emitted.filter((e) => e.event === 'presence:set-status').at(-1)?.payload).toEqual({ status: 'invisible' });
  });

  it('con elección automática no envía set-status al conectar', () => {
    render(<Controls />, { wrapper });
    const socket = sockets[0];

    socket.open();

    expect(countEvents(socket, 'presence:set-status')).toBe(0);
  });

  it('CA2: reportar actividad envía presence:activity, limitado a uno por intervalo', () => {
    const now = vi.spyOn(Date, 'now').mockReturnValue(1_000_000);
    render(<Controls />, { wrapper });
    const socket = sockets[0];
    socket.open();
    const activity = () => fireEvent.click(screen.getByRole('button', { name: 'actividad' }));

    activity();
    activity();
    expect(countEvents(socket, 'presence:activity')).toBe(1);

    now.mockReturnValue(1_000_000 + 30_000);
    activity();
    expect(countEvents(socket, 'presence:activity')).toBe(2);
  });

  it('sin conexión no reporta actividad (la reenvía el próximo uso con conexión)', () => {
    vi.spyOn(Date, 'now').mockReturnValue(1_000_000);
    render(<Controls />, { wrapper });
    const socket = sockets[0];

    fireEvent.click(screen.getByRole('button', { name: 'actividad' }));
    expect(countEvents(socket, 'presence:activity')).toBe(0);

    socket.open();
    fireEvent.click(screen.getByRole('button', { name: 'actividad' }));
    expect(countEvents(socket, 'presence:activity')).toBe(1);
  });
});

describe('PresenceProvider: token vigente (access token de 15 min)', () => {
  it('conecta con el token guardado si el estado de React quedó vencido', () => {
    storeSession({ user, access_token: 'token-renovado', refresh_token: 'r', expires_in: 900 });
    render(<Member id={ALICE} />, { wrapper });

    expect(sockets[0].auth).toEqual({ token: 'token-renovado' });
    expect(sockets[0].io.opts.query).toEqual({ token: 'token-renovado' });
  });

  it('en cada reintento de conexión usa el último token guardado', () => {
    storeSession({ user, access_token: 'token-1', refresh_token: 'r', expires_in: 900 });
    render(<Member id={ALICE} />, { wrapper });
    const socket = sockets[0];

    storeSession({ user, access_token: 'token-2', refresh_token: 'r', expires_in: 900 });
    act(() => socket.managerHandlers.get('reconnect_attempt')?.());

    expect(socket.auth).toEqual({ token: 'token-2' });
    expect(socket.io.opts.query).toEqual({ token: 'token-2' });
  });
});

describe('PresenceProvider: actividad de Spotify', () => {
  it('el snapshot trae lo que escucha cada usuario mirado', () => {
    render(
      <>
        <Listening id={ALICE} />
        <Listening id={BOB} />
      </>,
      { wrapper },
    );
    const socket = sockets[0];
    socket.serverStatus = { [ALICE]: 'online', [BOB]: 'online' };
    socket.serverActivities = { [ALICE]: SONG };

    socket.open();

    expect(screen.getByTestId(`activity-${ALICE}`).textContent).toBe('Persiana americana|true');
    expect(screen.getByTestId(`activity-${BOB}`).textContent).toBe('nada');
  });

  it('presence:activity-changed cambia la canción, la pausa y la borra con null', () => {
    render(<Listening id={ALICE} />, { wrapper });
    const socket = sockets[0];
    socket.open();
    expect(screen.getByTestId(`activity-${ALICE}`).textContent).toBe('nada');

    socket.serverEmit('presence:activity-changed', { userId: ALICE, activity: SONG, occurredAt: SONG.updatedAt });
    expect(screen.getByTestId(`activity-${ALICE}`).textContent).toBe('Persiana americana|true');

    socket.serverEmit('presence:activity-changed', {
      userId: ALICE,
      activity: { ...SONG, isPlaying: false },
      occurredAt: SONG.updatedAt,
    });
    expect(screen.getByTestId(`activity-${ALICE}`).textContent).toBe('Persiana americana|false');

    socket.serverEmit('presence:activity-changed', { userId: ALICE, activity: null, occurredAt: SONG.updatedAt });
    expect(screen.getByTestId(`activity-${ALICE}`).textContent).toBe('nada');
  });

  it('al reconectar, el snapshot nuevo reemplaza la actividad vieja', () => {
    render(<Listening id={ALICE} />, { wrapper });
    const socket = sockets[0];
    socket.serverActivities = { [ALICE]: SONG };
    socket.open();
    expect(screen.getByTestId(`activity-${ALICE}`).textContent).toBe('Persiana americana|true');

    socket.drop();
    socket.serverActivities = {};
    socket.open();

    expect(screen.getByTestId(`activity-${ALICE}`).textContent).toBe('nada');
  });

  it('deja de escuchar presence:activity-changed al desmontar', () => {
    const { unmount } = render(<Listening id={ALICE} />, { wrapper });
    const socket = sockets[0];
    socket.open();
    expect(socket.handlers.get('presence:activity-changed')?.size).toBe(1);

    unmount();

    expect(socket.handlers.get('presence:activity-changed')?.size ?? 0).toBe(0);
  });
});
