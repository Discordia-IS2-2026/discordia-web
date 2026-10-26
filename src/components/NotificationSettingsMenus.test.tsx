import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AuthContext, NotificationSettingsProvider } from '@discordia/core';
import type {
  AuthContextValue,
  Category,
  Channel,
  NotificationSettingsProviderProps,
  NotificationSettingsResponse,
  ServerSummary,
} from '@discordia/core';
import type * as CoreNamespace from '@discordia/core';

import { ServerRail } from './ServerRail';
import { ServerSidebar } from './ServerSidebar';

vi.mock('@discordia/core', async (importOriginal) => ({
  ...(await importOriginal<typeof CoreNamespace>()),
  useAuth: () => ({ logout: vi.fn() }),
  useVoicePresence: () => ({ presence: {}, isConnected: false }),
}));
vi.mock('./UserProfileMenu', () => ({ UserProfileMenu: () => null }));
vi.mock('../voice/useVoice', () => ({
  useVoice: () => ({
    status: 'idle',
    activeChannel: null,
    isMuted: false,
    liveMuted: {},
    speaking: {},
    error: null,
    micError: null,
    join: vi.fn(),
    leave: vi.fn(),
    toggleMute: vi.fn(),
    dismissError: vi.fn(),
  }),
}));

const categories: Category[] = [
  {
    id: 'category',
    serverId: 'server',
    name: 'Texto',
    position: 0,
    createdAt: '2026-01-01T00:00:00Z',
  },
];
const channels: Channel[] = ['general', 'random'].map((name, position) => ({
  id: name,
  serverId: 'server',
  name,
  categoryId: 'category',
  position,
  type: 'TEXT',
  topic: null,
  createdAt: '2026-01-01T00:00:00Z',
}));
const servers = [
  { id: 'server', name: 'Server', status: 'active' },
  { id: 'other', name: 'Other', status: 'active' },
] as ServerSummary[];

const auth = {
  user: { id: 'me', name: 'Me', email: 'me@x.test', role: 'user', created_at: '' },
  accessToken: 'token',
} as unknown as AuthContextValue;

function setup(initial: NotificationSettingsResponse = { servers: [], channels: [] }) {
  const api = {
    list: vi.fn(async () => initial),
    putServer: vi.fn(async () => ({})),
    deleteServer: vi.fn(async () => undefined),
    putChannel: vi.fn(async () => ({})),
    deleteChannel: vi.fn(async () => undefined),
  };
  render(
    <AuthContext.Provider value={auth}>
      <NotificationSettingsProvider
        api={api as unknown as NonNullable<NotificationSettingsProviderProps['api']>}
      >
        <MemoryRouter>
          <ServerRail
            servers={servers}
            isLoading={false}
            error={null}
            onCreateServer={vi.fn()}
            onRetry={vi.fn()}
          />
          <ServerSidebar
            server={{ name: 'Server' }}
            serverId="server"
            categories={categories}
            channels={channels}
            isLoading={false}
            error={null}
            onRetry={vi.fn()}
            onCreateChannel={vi.fn()}
          />
        </MemoryRouter>
      </NotificationSettingsProvider>
    </AuthContext.Provider>,
  );
  return { api };
}

const openChannelMenu = (name: string) =>
  fireEvent.click(screen.getByRole('button', { name: `Opciones de ${name}` }));
const openLevels = () => fireEvent.click(screen.getByRole('menuitem', { name: /Notificaciones/ }));

describe('notification settings menus', () => {
  beforeEach(() => vi.spyOn(console, 'warn').mockImplementation(() => undefined));
  afterEach(() => vi.restoreAllMocks());

  it('mutes a channel optimistically: dimmed with an icon, badges untouched', async () => {
    const { api } = setup();
    await waitFor(() => expect(api.list).toHaveBeenCalled());

    openChannelMenu('general');
    const mute = screen.getByRole('menuitemcheckbox', { name: 'Silenciar canal' });
    expect(mute).toHaveAttribute('aria-checked', 'false');
    fireEvent.click(mute);

    expect(api.putChannel).toHaveBeenCalledWith('server', 'general', { level: null, muted: true });
    expect(screen.queryByRole('menu')).not.toBeInTheDocument();
    const link = screen.getByRole('link', { name: /general/ });
    expect(link).toHaveClass('muted');
    expect(within(link).getByRole('img', { name: 'silenciado' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'random' })).not.toHaveClass('muted');

    openChannelMenu('general');
    expect(screen.getByRole('menuitemcheckbox', { name: 'Silenciar canal' })).toHaveAttribute(
      'aria-checked',
      'true',
    );
  });

  it('picks a level for the channel, or goes back to the server one', async () => {
    const { api } = setup({
      servers: [{ serverId: 'server', level: 'all', muted: false }],
      channels: [{ serverId: 'server', channelId: 'general', level: 'none', muted: false }],
    });
    await waitFor(() => expect(api.list).toHaveBeenCalled());

    openChannelMenu('general');
    openLevels();
    const levels = screen.getAllByRole('menuitemradio');
    expect(levels.map((item) => item.textContent)).toEqual([
      'Todos',
      'Solo menciones',
      'Ninguno●',
      'Usar la del servidor (Todos)',
    ]);
    expect(screen.getByRole('menuitemradio', { name: 'Ninguno' })).toHaveAttribute(
      'aria-checked',
      'true',
    );
    fireEvent.click(screen.getByRole('menuitemradio', { name: 'Solo menciones' }));
    expect(api.putChannel).toHaveBeenCalledWith('server', 'general', {
      level: 'mentions',
      muted: false,
    });

    openChannelMenu('general');
    openLevels();
    fireEvent.click(screen.getByRole('menuitemradio', { name: 'Usar la del servidor (Todos)' }));
    expect(api.deleteChannel).toHaveBeenCalledWith('general');
  });

  it('opens the levels with the keyboard and closes them with ArrowLeft', async () => {
    const { api } = setup();
    await waitFor(() => expect(api.list).toHaveBeenCalled());
    openChannelMenu('general');
    const toggle = screen.getByRole('menuitem', { name: /Notificaciones/ });
    toggle.focus();

    fireEvent.keyDown(toggle, { key: 'ArrowRight' });
    expect(toggle).toHaveAttribute('aria-expanded', 'true');
    await waitFor(() => expect(screen.getByRole('menuitemradio', { name: 'Todos' })).toHaveFocus());
    fireEvent.keyDown(document.activeElement!, { key: 'ArrowLeft' });
    expect(toggle).toHaveFocus();
    expect(screen.queryByRole('menuitemradio')).not.toBeInTheDocument();
  });

  it('rolls back and shows an error when saving fails', async () => {
    const { api } = setup();
    await waitFor(() => expect(api.list).toHaveBeenCalled());
    let reject!: (error: Error) => void;
    api.putChannel.mockReturnValueOnce(
      new Promise((_, rejectPromise) => {
        reject = rejectPromise;
      }),
    );

    openChannelMenu('general');
    fireEvent.click(screen.getByRole('menuitemcheckbox', { name: 'Silenciar canal' }));
    expect(screen.getByRole('link', { name: /general/ })).toHaveClass('muted');

    await act(async () => reject(new Error('offline')));
    expect(screen.getByRole('link', { name: 'general' })).not.toHaveClass('muted');
    expect(screen.getByRole('alert')).toHaveTextContent(
      /No se pudo guardar la preferencia de notificaciones/,
    );
  });

  it('mutes the whole server from its header: every channel and the rail icon are dimmed', async () => {
    const { api } = setup();
    await waitFor(() => expect(api.list).toHaveBeenCalled());

    const header = screen.getByRole('button', { name: 'Opciones de Server' });
    fireEvent.click(header);
    expect(header).toHaveAttribute('aria-expanded', 'true');
    fireEvent.click(screen.getByRole('menuitemcheckbox', { name: 'Silenciar servidor' }));

    expect(api.putServer).toHaveBeenCalledWith('server', { level: null, muted: true });
    expect(screen.getByRole('link', { name: 'general' })).toHaveClass('muted');
    expect(screen.getByRole('link', { name: 'random' })).toHaveClass('muted');
    const railLink = screen.getByRole('link', { name: /^Server/ });
    expect(railLink).toHaveClass('server-button-muted');
    expect(within(railLink).getByRole('img', { name: 'silenciado' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /^Other/ })).not.toHaveClass('server-button-muted');

    fireEvent.click(header);
    openLevels();
    expect(
      screen.getByRole('menuitemradio', { name: 'Usar la predeterminada (Solo menciones)' }),
    ).toHaveAttribute('aria-checked', 'true');
    fireEvent.click(screen.getByRole('menuitemradio', { name: 'Todos' }));
    expect(api.putServer).toHaveBeenLastCalledWith('server', { level: 'all', muted: true });
  });
});
