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

import { ServerRail } from '../features/layout/ServerRail';
import { ChannelSidebar as ServerSidebar } from '../features/layout/sidebar/ChannelSidebar';

vi.mock('@discordia/core', async (importOriginal) => ({
  ...(await importOriginal<typeof CoreNamespace>()),
  useAuth: () => ({ logout: vi.fn() }),
  useVoicePresence: () => ({ presence: {}, isConnected: false }),
}));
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
const channels: Channel[] = [
  ...['general', 'random'].map((name, position) => ({
    id: name,
    serverId: 'server',
    name,
    categoryId: 'category',
    position,
    type: 'TEXT' as const,
    topic: null,
    createdAt: '2026-01-01T00:00:00Z',
  })),
  {
    id: 'sala',
    serverId: 'server',
    name: 'sala',
    categoryId: 'category',
    position: 2,
    type: 'VOICE',
    topic: null,
    createdAt: '2026-01-01T00:00:00Z',
  },
];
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

  it('mutes a channel optimistically: only the icon shows, nothing is dimmed', async () => {
    const { api } = setup();
    await waitFor(() => expect(api.list).toHaveBeenCalled());

    openChannelMenu('general');
    const mute = screen.getByRole('menuitemcheckbox', { name: 'Silenciar canal' });
    expect(mute).toHaveAttribute('aria-checked', 'false');
    fireEvent.click(mute);

    expect(api.putChannel).toHaveBeenCalledWith('server', 'general', { level: null, muted: true });
    expect(screen.queryByRole('menu')).not.toBeInTheDocument();
    const link = screen.getByRole('link', { name: /general/ });
    // Silenciar no atenúa la fila: solo agrega el ícono.
    expect(link.className).not.toMatch(/opacity|grayscale/);
    const icon = within(link).getByRole('img', { name: 'Silenciado' });
    // Ícono SVG del tema, no el emoji.
    expect(icon.tagName.toLowerCase()).toBe('svg');
    expect(link).not.toHaveTextContent('🔕');
    expect(screen.getByRole('link', { name: 'random' })).toBeInTheDocument();

    openChannelMenu('general');
    expect(screen.getByRole('menuitemcheckbox', { name: 'Silenciar canal' })).toHaveAttribute(
      'aria-checked',
      'true',
    );
  });

  it('voice channels (their chat) offer the same notification options, even without edit rights', async () => {
    const { api } = setup({
      servers: [],
      channels: [{ serverId: 'server', channelId: 'sala', level: null, muted: true }],
    });
    await waitFor(() => expect(api.list).toHaveBeenCalled());
    const voice = screen.getByRole('button', { name: 'Unirse al canal de voz sala' });
    // Silenciado se ve igual que en uno de texto: solo el ícono.
    await waitFor(() =>
      expect(within(voice).getByRole('img', { name: 'Silenciado' })).toBeInTheDocument(),
    );
    expect(voice.className).not.toMatch(/opacity|grayscale/);

    // Sin permisos de edición: solo las opciones de notificación, con clic derecho o el botón.
    fireEvent.contextMenu(voice);
    const menu = screen.getByRole('menu', { name: 'Opciones de sala' });
    expect(within(menu).queryByRole('menuitem', { name: 'Editar canal' })).toBeNull();
    expect(within(menu).getByRole('menuitemcheckbox', { name: 'Silenciar canal' })).toHaveAttribute(
      'aria-checked',
      'true',
    );
    expect(within(menu).getByRole('menuitem', { name: /Notificaciones/ })).toBeInTheDocument();
    fireEvent.keyDown(document, { key: 'Escape' });
    openChannelMenu('sala');
    expect(screen.getByRole('menu', { name: 'Opciones de sala' })).toBeInTheDocument();
  });

  it('mutes and unmutes a voice channel', async () => {
    const { api } = setup();
    await waitFor(() => expect(api.list).toHaveBeenCalled());
    const voice = screen.getByRole('button', { name: 'Unirse al canal de voz sala' });

    openChannelMenu('sala');
    fireEvent.click(screen.getByRole('menuitemcheckbox', { name: 'Silenciar canal' }));
    expect(api.putChannel).toHaveBeenCalledWith('server', 'sala', { level: null, muted: true });
    expect(within(voice).getByRole('img', { name: 'Silenciado' })).toBeInTheDocument();

    openChannelMenu('sala');
    fireEvent.click(screen.getByRole('menuitemcheckbox', { name: 'Silenciar canal' }));
    // Sin nivel propio, quitar el silencio vuelve a heredar del servidor.
    await waitFor(() => expect(api.deleteChannel).toHaveBeenCalledWith('sala'));
    expect(within(voice).queryByRole('img', { name: 'Silenciado' })).toBeNull();
  });

  it('picks a level for a voice channel', async () => {
    const { api } = setup({
      servers: [{ serverId: 'server', level: 'mentions', muted: false }],
      channels: [],
    });
    await waitFor(() => expect(api.list).toHaveBeenCalled());

    openChannelMenu('sala');
    openLevels();
    expect(screen.getAllByRole('menuitemradio').map((item) => item.textContent)).toEqual([
      'Todos',
      'Solo menciones',
      'Ninguno',
      'Usar la del servidor (Solo menciones)●',
    ]);
    fireEvent.click(screen.getByRole('menuitemradio', { name: 'Todos' }));
    expect(api.putChannel).toHaveBeenCalledWith('server', 'sala', { level: 'all', muted: false });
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
    expect(
      within(screen.getByRole('link', { name: /general/ })).queryByRole('img', {
        name: 'Silenciado',
      }),
    ).toBeInTheDocument();

    await act(async () => reject(new Error('offline')));
    expect(
      within(screen.getByRole('link', { name: /general/ })).queryByRole('img', {
        name: 'Silenciado',
      }),
    ).not.toBeInTheDocument();
    expect(screen.getByRole('alert')).toHaveTextContent(
      /No se pudo guardar la preferencia de notificaciones/,
    );
  });

  it('mutes the whole server from its header: only the header and the rail show the icon', async () => {
    const { api } = setup();
    await waitFor(() => expect(api.list).toHaveBeenCalled());

    const header = screen.getByRole('button', { name: 'Opciones de Server' });
    fireEvent.click(header);
    expect(header).toHaveAttribute('aria-expanded', 'true');
    fireEvent.click(screen.getByRole('menuitemcheckbox', { name: 'Silenciar servidor' }));

    expect(api.putServer).toHaveBeenCalledWith('server', { level: null, muted: true });
    expect(within(header).getByRole('img', { name: 'Silenciado' }).tagName.toLowerCase()).toBe(
      'svg',
    );
    // Los canales no heredan el ícono: el servidor silenciado se ve en el rail y el encabezado.
    for (const name of ['general', 'random']) {
      expect(screen.getByRole('link', { name })).toBeInTheDocument();
    }
    const railLink = screen.getByRole('link', { name: /^Server/ });
    expect(railLink.className).not.toMatch(/grayscale|opacity-40/);
    const railBadge = within(railLink).getByRole('img', { name: 'Silenciado' });
    expect(railBadge).toHaveAttribute('data-muted-badge');
    expect(railBadge.querySelector('svg')).not.toBeNull();
    expect(railLink).not.toHaveTextContent('🔕');
    expect(
      within(screen.getByRole('link', { name: /^Other/ })).queryByRole('img', {
        name: 'Silenciado',
      }),
    ).not.toBeInTheDocument();

    fireEvent.click(header);
    openLevels();
    fireEvent.click(screen.getByRole('menuitemradio', { name: 'Todos' }));
    expect(api.putServer).toHaveBeenLastCalledWith('server', { level: 'all', muted: true });
  });

  it('the server menu has no "use the default": no setting shows Solo menciones, and picking it saves null', async () => {
    const { api } = setup({
      servers: [{ serverId: 'server', level: 'all', muted: false }],
      channels: [],
    });
    await waitFor(() => expect(api.list).toHaveBeenCalled());
    const header = screen.getByRole('button', { name: 'Opciones de Server' });

    fireEvent.click(header);
    openLevels();
    expect(
      screen
        .getAllByRole('menuitemradio')
        .map((item) => item.getAttribute('aria-label') ?? item.textContent),
    ).toEqual(['Todos●', 'Solo menciones', 'Ninguno']);
    expect(screen.queryByRole('menuitemradio', { name: /predeterminada/ })).not.toBeInTheDocument();

    // Solo menciones es el default: no se guarda como nivel; sin silenciar, la fila se borra.
    fireEvent.click(screen.getByRole('menuitemradio', { name: 'Solo menciones' }));
    expect(api.deleteServer).toHaveBeenCalledWith('server');
    expect(api.putServer).not.toHaveBeenCalled();

    fireEvent.click(header);
    openLevels();
    expect(screen.getByRole('menuitemradio', { name: 'Solo menciones' })).toHaveAttribute(
      'aria-checked',
      'true',
    );
    // Silenciado y en el default: level null, muted true.
    fireEvent.click(screen.getByRole('menuitemcheckbox', { name: 'Silenciar servidor' }));
    expect(api.putServer).toHaveBeenLastCalledWith('server', { level: null, muted: true });
  });

  it('explains Silenciar servidor and Ninguno in the server menu, but not in the channel one', async () => {
    const { api } = setup();
    await waitFor(() => expect(api.list).toHaveBeenCalled());

    fireEvent.click(screen.getByRole('button', { name: 'Opciones de Server' }));
    openLevels();
    expect(
      screen.getByRole('menuitemcheckbox', { name: 'Silenciar servidor' }),
    ).toHaveAccessibleDescription(
      'No te avisa de nada en este servidor hasta que lo vuelvas a activar',
    );
    expect(screen.getByRole('menuitemradio', { name: 'Ninguno' })).toHaveAccessibleDescription(
      'Sin avisos, salvo en los canales que configures aparte',
    );
    expect(screen.getByRole('menuitemradio', { name: 'Todos' })).toHaveAccessibleDescription('');
    fireEvent.mouseDown(document.body);

    openChannelMenu('general');
    openLevels();
    expect(screen.getByRole('menuitemradio', { name: 'Ninguno' })).toHaveAccessibleDescription('');
    expect(
      screen.getByRole('menuitemradio', { name: 'Usar la del servidor (Solo menciones)' }),
    ).toBeInTheDocument();
  });

  describe('server menu from a right click or a long press', () => {
    const railLink = (name: string) => screen.getByRole('link', { name: new RegExp(`^${name}`) });
    const longPress = (element: Element) => {
      fireEvent.touchStart(element, { touches: [{ clientX: 30, clientY: 40 }] });
      act(() => vi.advanceTimersByTime(500));
    };

    it('right click on a rail server opens its notification menu and saves for that server', async () => {
      const { api } = setup();
      await waitFor(() => expect(api.list).toHaveBeenCalled());

      const link = railLink('Other');
      // preventDefault: sin el menú nativo del navegador.
      expect(fireEvent.contextMenu(link, { clientX: 20, clientY: 60 })).toBe(false);
      const menu = screen.getByRole('menu', { name: 'Opciones de Other' });
      expect(link).toHaveAttribute('aria-expanded', 'true');
      fireEvent.click(within(menu).getByRole('menuitemcheckbox', { name: 'Silenciar servidor' }));

      expect(api.putServer).toHaveBeenCalledWith('other', { level: null, muted: true });
      expect(screen.queryByRole('menu')).not.toBeInTheDocument();
      expect(within(railLink('Other')).getByRole('img', { name: 'Silenciado' })).toBeVisible();
    });

    it('a long press on a rail server opens the menu and releasing does not enter the server', async () => {
      const { api } = setup();
      await waitFor(() => expect(api.list).toHaveBeenCalled());
      vi.useFakeTimers();
      try {
        const link = railLink('Other');
        longPress(link);
        expect(screen.getByRole('menu', { name: 'Opciones de Other' })).toBeInTheDocument();

        // Al soltar: sin mouse de compatibilidad ni navegación.
        expect(fireEvent.touchEnd(link)).toBe(false);
        expect(fireEvent.click(link)).toBe(false);
        expect(screen.getByRole('menu', { name: 'Opciones de Other' })).toBeInTheDocument();
      } finally {
        vi.useRealTimers();
      }
    });

    it('a short tap or a scroll does not open the menu, and the tap still navigates', async () => {
      const { api } = setup();
      await waitFor(() => expect(api.list).toHaveBeenCalled());
      vi.useFakeTimers();
      try {
        const link = railLink('Other');
        fireEvent.touchStart(link, { touches: [{ clientX: 30, clientY: 40 }] });
        act(() => vi.advanceTimersByTime(200));
        expect(fireEvent.touchEnd(link)).toBe(true);
        act(() => vi.advanceTimersByTime(500));
        expect(screen.queryByRole('menu')).not.toBeInTheDocument();
        // El click llega al NavLink (que hace su propio preventDefault para navegar).
        fireEvent.click(link);
        expect(screen.queryByRole('menu')).not.toBeInTheDocument();

        fireEvent.touchStart(link, { touches: [{ clientX: 30, clientY: 40 }] });
        fireEvent.touchMove(link, { touches: [{ clientX: 30, clientY: 80 }] });
        act(() => vi.advanceTimersByTime(600));
        expect(screen.queryByRole('menu')).not.toBeInTheDocument();
      } finally {
        vi.useRealTimers();
      }
    });

    it('a long press on a channel opens its menu (also on iPhone) and releasing does not enter it', async () => {
      const { api } = setup();
      await waitFor(() => expect(api.list).toHaveBeenCalled());
      vi.useFakeTimers();
      try {
        const link = screen.getByRole('link', { name: /general/ });
        longPress(link);
        const menu = screen.getByRole('menu', { name: 'Opciones de general' });
        expect(
          within(menu).getByRole('menuitemcheckbox', { name: 'Silenciar canal' }),
        ).toBeVisible();

        // Al soltar: sin mouse de compatibilidad, sin entrar al canal y el menú sigue abierto.
        expect(fireEvent.touchEnd(link)).toBe(false);
        expect(fireEvent.click(link)).toBe(false);
        expect(link).not.toHaveAttribute('aria-current');
        expect(screen.getByRole('menu', { name: 'Opciones de general' })).toBeInTheDocument();

        fireEvent.click(screen.getByRole('menuitemcheckbox', { name: 'Silenciar canal' }));
        expect(api.putChannel).toHaveBeenCalledWith('server', 'general', {
          level: null,
          muted: true,
        });

        // Un toque corto entra al canal, como siempre.
        fireEvent.touchStart(link, { touches: [{ clientX: 30, clientY: 40 }] });
        act(() => vi.advanceTimersByTime(200));
        expect(fireEvent.touchEnd(link)).toBe(true);
        fireEvent.click(link);
        expect(screen.queryByRole('menu')).not.toBeInTheDocument();
        expect(link).toHaveAttribute('aria-current', 'page');
      } finally {
        vi.useRealTimers();
      }
    });

    it('right click and the Menu key on a channel work as before', async () => {
      const { api } = setup();
      await waitFor(() => expect(api.list).toHaveBeenCalled());

      const link = screen.getByRole('link', { name: /random/ });
      expect(fireEvent.contextMenu(link, { clientX: 40, clientY: 50 })).toBe(false);
      expect(screen.getByRole('menu', { name: 'Opciones de random' })).toBeInTheDocument();
      fireEvent.keyDown(screen.getByRole('menu'), { key: 'Escape' });
      expect(screen.queryByRole('menu')).not.toBeInTheDocument();

      fireEvent.keyDown(link, { key: 'ContextMenu' });
      expect(screen.getByRole('menu', { name: 'Opciones de random' })).toBeInTheDocument();
    });

    it('right click or long press on the header name opens the same menu; the chevron still toggles it', async () => {
      const { api } = setup();
      await waitFor(() => expect(api.list).toHaveBeenCalled());

      const header = screen.getByRole('button', { name: 'Opciones de Server' });
      expect(fireEvent.contextMenu(header, { clientX: 50, clientY: 20 })).toBe(false);
      expect(screen.getByRole('menu', { name: 'Opciones de Server' })).toBeInTheDocument();
      expect(header).toHaveAttribute('aria-expanded', 'true');
      fireEvent.click(screen.getByRole('menuitemcheckbox', { name: 'Silenciar servidor' }));
      expect(api.putServer).toHaveBeenCalledWith('server', { level: null, muted: true });

      // La flechita (el click normal) sigue abriendo y cerrando el menú.
      fireEvent.click(header);
      expect(screen.getByRole('menu', { name: 'Opciones de Server' })).toBeInTheDocument();
      fireEvent.click(header);
      expect(screen.queryByRole('menu')).not.toBeInTheDocument();

      vi.useFakeTimers();
      try {
        longPress(header);
        expect(screen.getByRole('menu', { name: 'Opciones de Server' })).toBeInTheDocument();
        // Soltar no lo alterna (no lo cierra).
        fireEvent.touchEnd(header);
        fireEvent.click(header);
        expect(screen.getByRole('menu', { name: 'Opciones de Server' })).toBeInTheDocument();
      } finally {
        vi.useRealTimers();
      }
    });
  });
});
