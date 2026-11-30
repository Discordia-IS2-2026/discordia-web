import { createEvent, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';
import type { Category, Channel } from '@discordia/core';
import type * as CoreNamespace from '@discordia/core';
import { ChannelSidebar as ServerSidebar } from '../features/layout/sidebar/ChannelSidebar';

const voiceActions = vi.hoisted(() => ({ join: vi.fn() }));
vi.mock('@discordia/core', async (importOriginal) => ({
  ...(await importOriginal<typeof CoreNamespace>()),
  useAuth: () => ({ logout: vi.fn() }),
  useVoicePresence: () => ({ presence: {}, isConnected: false }),
}));
// La voz (VoiceProvider / presencia por socket) se prueba en sus propios tests.
vi.mock('../voice/useVoice', () => ({
  useVoice: () => ({
    status: 'idle',
    activeChannel: null,
    isMuted: false,
    liveMuted: {},
    speaking: {},
    error: null,
    micError: null,
    join: voiceActions.join,
    leave: vi.fn(),
    toggleMute: vi.fn(),
    dismissError: vi.fn(),
  }),
}));

const categories: Category[] = [0, 1].map((position) => ({
  id: `category-${position}`,
  serverId: 'server',
  name: `Category ${position}`,
  position,
  createdAt: '2026-01-01T00:00:00Z',
}));
const channels: Channel[] = [0, 1, 2].map((position) => ({
  id: `channel-${position}`,
  serverId: 'server',
  name: `Channel ${position}`,
  categoryId: categories[0]!.id,
  position,
  type: 'TEXT',
  topic: null,
  createdAt: '2026-01-01T00:00:00Z',
}));

function setup(canManage = true) {
  const onMoveChannel = vi.fn().mockResolvedValue(undefined);
  const onMoveCategory = vi.fn().mockResolvedValue(undefined);
  render(
    <MemoryRouter>
      <ServerSidebar
        server={{ name: 'Server' }}
        serverId="server"
        categories={categories}
        channels={channels}
        isLoading={false}
        error={null}
        onRetry={vi.fn()}
        onCreateChannel={vi.fn()}
        onMoveChannel={canManage ? onMoveChannel : undefined}
        onMoveCategory={canManage ? onMoveCategory : undefined}
      />
    </MemoryRouter>,
  );
  const dataTransfer = { setData: vi.fn(), effectAllowed: '', dropEffect: '' };
  return { onMoveChannel, onMoveCategory, dataTransfer };
}

describe('sidebar reordering', () => {
  it('places a later channel before the target within its category', async () => {
    const { onMoveChannel, dataTransfer } = setup();
    fireEvent.dragStart(screen.getByRole('link', { name: 'Channel 2' }), { dataTransfer });
    const row = screen.getByRole('link', { name: 'Channel 0' }).closest('[data-channel-row]')!;
    vi.spyOn(row, 'getBoundingClientRect').mockReturnValue({ top: 100, height: 40 } as DOMRect);
    const hover = createEvent.dragOver(row, { dataTransfer });
    Object.defineProperty(hover, 'clientY', { value: 105 });
    fireEvent(row, hover);
    expect(row).toHaveAttribute('data-drop', 'before');
    expect(screen.getByRole('status')).toHaveTextContent('Antes de #Channel 0');
    const drop = createEvent.drop(row, { dataTransfer });
    Object.defineProperty(drop, 'clientY', { value: 105 });
    fireEvent(row, drop);
    await waitFor(() =>
      expect(onMoveChannel).toHaveBeenCalledWith(channels[2], categories[0]!.id, 0),
    );
    expect(onMoveChannel).toHaveBeenCalledTimes(1);
    expect(row).not.toHaveAttribute('data-drop', 'before');
  });

  it('adjusts the insertion position when moving an earlier channel after a later one', async () => {
    const { onMoveChannel, dataTransfer } = setup();
    fireEvent.dragStart(screen.getByRole('link', { name: 'Channel 0' }), { dataTransfer });
    const row = screen.getByRole('link', { name: 'Channel 2' }).closest('[data-channel-row]')!;
    vi.spyOn(row, 'getBoundingClientRect').mockReturnValue({ top: 100, height: 40 } as DOMRect);
    const drop = createEvent.drop(row, { dataTransfer });
    Object.defineProperty(drop, 'clientY', { value: 135 });
    fireEvent(row, drop);
    await waitFor(() =>
      expect(onMoveChannel).toHaveBeenCalledWith(channels[0], categories[0]!.id, 2),
    );
  });

  it('moves a channel to an empty category', async () => {
    const { onMoveChannel, dataTransfer } = setup();
    fireEvent.dragStart(screen.getByRole('link', { name: 'Channel 0' }), { dataTransfer });
    fireEvent.drop(screen.getByRole('button', { name: 'Category 1' }).closest('section')!, {
      dataTransfer,
    });
    await waitFor(() =>
      expect(onMoveChannel).toHaveBeenCalledWith(channels[0], categories[1]!.id, 0),
    );
  });

  it('persists the target category position when dragging a category', async () => {
    const { onMoveCategory, onMoveChannel, dataTransfer } = setup();
    fireEvent.dragStart(screen.getByRole('button', { name: 'Category 1' }), {
      dataTransfer,
    });
    fireEvent.drop(screen.getByRole('button', { name: 'Category 0' }).closest('section')!, {
      dataTransfer,
    });
    await waitFor(() => expect(onMoveCategory).toHaveBeenCalledWith(categories[1], 0));
    expect(onMoveChannel).not.toHaveBeenCalled();
  });

  it('prevents dragging for members without management permission', () => {
    const { onMoveChannel, dataTransfer } = setup(false);
    const channel = screen.getByRole('link', { name: 'Channel 0' });
    expect(channel).toHaveAttribute('draggable', 'false');
    expect(screen.getByRole('button', { name: 'Category 1' })).toHaveAttribute(
      'draggable',
      'false',
    );
    fireEvent.dragStart(channel, { dataTransfer });
    fireEvent.drop(screen.getByRole('button', { name: 'Category 1' }).closest('section')!, {
      dataTransfer,
    });
    expect(onMoveChannel).not.toHaveBeenCalled();
  });

  it('shows a save failure and enables another attempt', async () => {
    const { onMoveChannel, dataTransfer } = setup();
    onMoveChannel.mockRejectedValueOnce(new Error('Network unavailable'));
    fireEvent.dragStart(screen.getByRole('link', { name: 'Channel 0' }), { dataTransfer });
    fireEvent.drop(screen.getByRole('button', { name: 'Category 1' }).closest('section')!, {
      dataTransfer,
    });
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'No se pudo guardar el nuevo orden.',
    );
    await waitFor(() =>
      expect(screen.getByRole('link', { name: 'Channel 0' })).toHaveAttribute('draggable', 'true'),
    );
  });
});

describe('channel settings menu', () => {
  function open(canEdit = true) {
    voiceActions.join.mockClear();
    const onEditChannel = vi.fn();
    const onMoveChannel = vi.fn();
    const props = {
      server: { name: 'Server' },
      serverId: 'server',
      channels: [
        ...channels,
        { ...channels[0], id: 'voice', name: 'Sala de voz', type: 'VOICE' as const },
      ],
      categories,
      isLoading: false,
      error: null,
      onRetry: vi.fn(),
      onCreateChannel: vi.fn(),
      onEditChannel: canEdit ? onEditChannel : undefined,
      onMoveChannel,
    };
    const view = render(
      <MemoryRouter>
        <ServerSidebar {...props} />
      </MemoryRouter>,
    );
    return { ...view, props, onEditChannel, onMoveChannel };
  }

  it.each(['Channel 0', 'Sala de voz'])(
    'offers both settings sections for %s without navigating or joining',
    (name) => {
      const { onEditChannel, onMoveChannel } = open();
      const item =
        name === 'Sala de voz'
          ? screen.getByRole('button', { name: `Unirse al canal de voz ${name}` })
          : screen.getByRole('link', { name });
      item.focus();
      fireEvent.contextMenu(item, { clientX: 100, clientY: 100 });
      expect(voiceActions.join).not.toHaveBeenCalled();
      // Editar canal, Editar permisos y Notificaciones (y "Silenciar canal", checkbox),
      // también en los de voz: su chat avisa igual que un canal de texto.
      expect(screen.getAllByRole('menuitem')).toHaveLength(3);
      expect(screen.getByRole('menuitemcheckbox', { name: 'Silenciar canal' })).toBeInTheDocument();
      expect(screen.getByRole('menuitem', { name: 'Editar canal' })).toHaveFocus();
      fireEvent.click(screen.getByRole('menuitem', { name: 'Editar permisos' }));
      expect(onEditChannel).toHaveBeenCalledWith(expect.objectContaining({ name }), 'permissions');
      expect(screen.queryByRole('menu')).not.toBeInTheDocument();
      expect(item).toHaveFocus();
      expect(onMoveChannel).not.toHaveBeenCalled();
      fireEvent.click(screen.getByRole('button', { name: `Opciones de ${name}` }));
      fireEvent.click(screen.getByRole('menuitem', { name: 'Editar canal' }));
      expect(onEditChannel).toHaveBeenLastCalledWith(expect.objectContaining({ name }), 'general');
    },
  );

  it('supports keyboard opening, arrow navigation, Escape and focus restoration', () => {
    open();
    const channel = screen.getByRole('link', { name: 'Channel 0' });
    channel.focus();
    fireEvent.keyDown(channel, { key: 'F10', shiftKey: true });
    fireEvent.keyDown(document.activeElement!, { key: 'ArrowDown' });
    expect(screen.getByRole('menuitem', { name: 'Editar permisos' })).toHaveFocus();
    fireEvent.keyDown(document.activeElement!, { key: 'Home' });
    expect(screen.getByRole('menuitem', { name: 'Editar canal' })).toHaveFocus();
    fireEvent.keyDown(document.activeElement!, { key: 'Escape' });
    expect(screen.queryByRole('menu')).not.toBeInTheDocument();
    expect(channel).toHaveFocus();
  });

  it('preserves normal voice joining and the existing channel topic action', () => {
    open();
    fireEvent.click(screen.getByRole('button', { name: 'Unirse al canal de voz Sala de voz' }));
    expect(voiceActions.join).toHaveBeenCalledWith({
      id: 'voice',
      name: 'Sala de voz',
      serverId: 'server',
    });
    expect(screen.queryByRole('menu')).not.toBeInTheDocument();
    HTMLDialogElement.prototype.showModal = vi.fn(function (this: HTMLDialogElement) {
      this.setAttribute('open', '');
    });
    HTMLDialogElement.prototype.close = vi.fn();
    fireEvent.click(screen.getByRole('button', { name: 'Ver tema de Channel 0' }));
    expect(screen.getByRole('dialog', { name: /Channel 0/ })).toBeInTheDocument();
  });

  it('offers members without the editing capability only the notification options', () => {
    open(false);
    fireEvent.contextMenu(screen.getByRole('link', { name: 'Channel 0' }));
    expect(screen.getByRole('menu', { name: 'Opciones de Channel 0' })).toBeInTheDocument();
    expect(screen.queryByRole('menuitem', { name: 'Editar canal' })).not.toBeInTheDocument();
    expect(screen.queryByRole('menuitem', { name: 'Editar permisos' })).not.toBeInTheDocument();
    expect(screen.getByRole('menuitemcheckbox', { name: 'Silenciar canal' })).toHaveFocus();
    fireEvent.keyDown(document.activeElement!, { key: 'Escape' });
    expect(screen.getByRole('button', { name: 'Opciones de Channel 0' })).toBeInTheDocument();
  });

  it('without the editing capability voice channels still offer their notification options', () => {
    open(false);
    fireEvent.contextMenu(
      screen.getByRole('button', { name: 'Unirse al canal de voz Sala de voz' }),
    );
    expect(voiceActions.join).not.toHaveBeenCalled();
    const menu = screen.getByRole('menu', { name: 'Opciones de Sala de voz' });
    expect(within(menu).queryByRole('menuitem', { name: 'Editar canal' })).toBeNull();
    expect(within(menu).getByRole('menuitemcheckbox', { name: 'Silenciar canal' })).toBeVisible();
    expect(screen.getByRole('button', { name: 'Opciones de Sala de voz' })).toBeInTheDocument();
  });

  it('clamps the menu at viewport edges, closes on outside click, drag and server changes', () => {
    const { props, rerender } = open();
    const channel = screen.getByRole('link', { name: 'Channel 0' });
    const bounds = vi
      .spyOn(HTMLElement.prototype, 'getBoundingClientRect')
      .mockReturnValue({ width: 188, height: 88 } as DOMRect);
    fireEvent.contextMenu(channel, { clientX: window.innerWidth, clientY: window.innerHeight });
    expect(screen.getByRole('menu')).toHaveStyle({
      left: `${window.innerWidth - 196}px`,
      top: `${window.innerHeight - 96}px`,
    });
    bounds.mockRestore();
    fireEvent.mouseDown(document.body);
    expect(screen.queryByRole('menu')).not.toBeInTheDocument();
    fireEvent.contextMenu(channel);
    fireEvent.dragStart(channel, { dataTransfer: { setData: vi.fn() } });
    expect(screen.queryByRole('menu')).not.toBeInTheDocument();
    fireEvent.dragEnd(channel);
    fireEvent.contextMenu(channel);
    rerender(
      <MemoryRouter>
        <ServerSidebar {...props} serverId="other" channels={[]} />
      </MemoryRouter>,
    );
    expect(screen.queryByRole('menu')).not.toBeInTheDocument();
  });
});

describe('chat de texto de los canales de voz', () => {
  function Location() {
    return <output aria-label="ruta">{useLocation().pathname}</output>;
  }

  it('el botón # abre el chat del canal de voz sin unirse a la llamada', () => {
    voiceActions.join.mockClear();
    render(
      <MemoryRouter initialEntries={['/servers/server']}>
        <Routes>
          <Route
            path="*"
            element={
              <>
                <ServerSidebar
                  categories={categories}
                  channels={[
                    ...channels,
                    { ...channels[0], id: 'voice', name: 'Sala de voz', type: 'VOICE' as const },
                  ]}
                  error={null}
                  isLoading={false}
                  onCreateChannel={vi.fn()}
                  onMoveChannel={vi.fn()}
                  onRetry={vi.fn()}
                  server={{ name: 'Server' }}
                  serverId="server"
                />
                <Location />
              </>
            }
          />
        </Routes>
      </MemoryRouter>,
    );

    fireEvent.click(screen.getByRole('button', { name: 'Abrir el chat de Sala de voz' }));
    expect(screen.getByRole('status', { name: 'ruta' })).toHaveTextContent(
      '/servers/server/channels/voice',
    );
    expect(voiceActions.join).not.toHaveBeenCalled();
    expect(screen.queryByRole('button', { name: 'Abrir el chat de Channel 0' })).toBeNull();
  });
});

describe('galería multimedia', () => {
  it('"Archivos multimedia" aparece solo si se puede abrir, y la abre', () => {
    const onOpenMedia = vi.fn();
    const props = {
      categories,
      channels,
      error: null,
      isLoading: false,
      onCreateChannel: vi.fn(),
      onRetry: vi.fn(),
      server: { name: 'Server' },
      serverId: 'server',
    };
    const { rerender } = render(
      <MemoryRouter>
        <ServerSidebar {...props} />
      </MemoryRouter>,
    );
    expect(screen.queryByRole('button', { name: 'Archivos multimedia' })).toBeNull();

    rerender(
      <MemoryRouter>
        <ServerSidebar {...props} onOpenMedia={onOpenMedia} />
      </MemoryRouter>,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Archivos multimedia' }));
    expect(onOpenMedia).toHaveBeenCalledTimes(1);
  });
});
