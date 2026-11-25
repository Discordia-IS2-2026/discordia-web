import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError, AuthContext, messagesApi } from '@discordia/core';
import type * as Core from '@discordia/core';
import type { Message, MessageEvent } from '@discordia/core';

import { ToastProvider } from '../../state/ToastProvider';
import { ChannelView } from './ChannelView';

const mocks = vi.hoisted(() => ({
  timeout: { timedOutUntil: null as string | null, isTimedOut: false },
  live: null as null | ((event: unknown) => void),
}));

vi.mock('@discordia/core', async (importOriginal) => {
  const actual = await importOriginal<typeof Core>();
  return {
    ...actual,
    // Conversación real; solo se reemplaza el socket.
    useChannelRealtime: (...args: Parameters<typeof actual.useChannelConversation>) => {
      const conversation = actual.useChannelConversation(...args);
      mocks.live = conversation.applyMessageEvent as (event: unknown) => void;
      return {
        ...conversation,
        isConnected: true,
        connectionError: null,
        typingUserIds: [],
        notifyTyping: () => {},
      };
    },
    useMyMemberTimeout: () => ({
      ...mocks.timeout,
      isLoading: false,
      error: null,
      reload: vi.fn(),
    }),
    useServerMembers: () => ({ members: [] }),
    useServerRoles: () => ({ roles: [] }),
    useServerPermissions: () => ({ permissions: null }),
    useUserProfiles: () => ({ bruno: { id: 'bruno', name: 'Bruno', avatar_url: null } }),
    useUnread: () => ({ setActiveChannel: vi.fn(), markChannelRead: vi.fn() }),
  };
});

const message = (messageId: string, authorId: string, content: string): Message => ({
  messageId,
  channelId: 'channel-1',
  authorId,
  content,
  mentions: [],
  edited: false,
  deleted: false,
  createdAt: '2026-10-23T12:00:00Z',
  reactionsCount: 0,
});
const own = message('message-1', 'ana', 'Mi mensaje');
const foreign = message('message-2', 'bruno', 'Mensaje de Bruno');
const auth = {
  user: { id: 'ana', name: 'Ana', email: '', role: 'user' as const, created_at: '' },
  accessToken: null,
  isAuthenticated: true,
  login: vi.fn(),
  logout: vi.fn(),
  updateUser: vi.fn(),
};
const deletedEvent = (byModerator?: boolean) =>
  ({
    eventId: 'e1',
    type: 'message.deleted',
    channelId: 'channel-1',
    bucket: 1,
    messageId: foreign.messageId,
    authorId: 'bruno',
    deletedBy: byModerator ? 'mod' : 'bruno',
    ...(byModerator === undefined ? {} : { byModerator }),
    content: '',
    edited: false,
    deleted: true,
    createdAt: foreign.createdAt,
  }) as MessageEvent;

const open = async (permissions: string[], items: Message[] = [own, foreign]) => {
  vi.spyOn(messagesApi, 'getHistory').mockResolvedValue({
    items,
    nextCursor: null,
    prevCursor: null,
  });
  render(
    <AuthContext.Provider value={auth}>
      <ToastProvider>
        <ChannelView
          channel={{
            id: 'channel-1',
            serverId: 'server-1',
            name: 'general',
            type: 'TEXT',
            topic: null,
            categoryId: null,
            position: 0,
            createdAt: '',
            effectivePermissions: permissions,
          }}
          channelId="channel-1"
          serverId="server-1"
        />
      </ToastProvider>
    </AuthContext.Provider>,
  );
  await waitFor(() => expect(document.querySelector('[data-message-row]')).not.toBeNull());
};
const openMenu = async (content: string) => {
  const row = (await screen.findByText(content)).closest('article')!;
  fireEvent.click(within(row).getByRole('button', { name: 'Acciones del mensaje' }));
  await screen.findByRole('menu');
};
const option = (name: string) => screen.queryByRole('menuitem', { name });

beforeEach(() => {
  mocks.timeout = { timedOutUntil: null, isTimedOut: false };
});
afterEach(() => vi.restoreAllMocks());

describe('eliminar mensajes ajenos', () => {
  it.each(['MANAGE_MESSAGES', 'ADMINISTRATOR'])(
    'con %s se ofrece Eliminar en uno ajeno, nunca Editar',
    async (permission) => {
      await open(['VIEW_CHANNEL', 'SEND_MESSAGES', permission]);
      await openMenu('Mensaje de Bruno');
      expect(option('Eliminar')).toBeInTheDocument();
      expect(option('Editar')).toBeNull();
    },
  );

  it('sin el permiso no se ofrece; en el propio, sí', async () => {
    await open(['VIEW_CHANNEL', 'SEND_MESSAGES', 'PIN_MESSAGES']);
    await openMenu('Mensaje de Bruno');
    expect(option('Eliminar')).toBeNull();
    expect(option('Editar')).toBeNull();
    fireEvent.keyDown(document, { key: 'Escape' });
    await openMenu('Mi mensaje');
    expect(option('Eliminar')).toBeInTheDocument();
    expect(option('Editar')).toBeInTheDocument();
  });

  it('un moderador aislado lo conserva', async () => {
    mocks.timeout = { timedOutUntil: '2099-01-01T00:00:00Z', isTimedOut: true };
    await open(['VIEW_CHANNEL', 'MANAGE_MESSAGES']);
    await openMenu('Mensaje de Bruno');
    expect(option('Eliminar')).toBeInTheDocument();
  });

  it('la confirmación aclara de quién es y el mensaje queda eliminado por un moderador', async () => {
    const remove = vi.spyOn(messagesApi, 'remove').mockResolvedValue(undefined);
    await open(['VIEW_CHANNEL', 'MANAGE_MESSAGES']);
    await openMenu('Mensaje de Bruno');
    fireEvent.click(option('Eliminar')!);
    expect(await screen.findByText('¿Eliminar el mensaje de otra persona?')).toBeInTheDocument();
    expect(screen.getByText(/Es un mensaje de Bruno\./)).toBeInTheDocument();
    expect(remove).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole('button', { name: 'Eliminar' }));
    expect(await screen.findByText('Mensaje eliminado por un moderador.')).toBeInTheDocument();
    expect(remove).toHaveBeenCalledWith('channel-1', 'message-2');
    expect(screen.queryByText('Mensaje de Bruno')).toBeNull();
  });

  it('el propio mantiene su confirmación y queda como eliminado, sin moderador', async () => {
    vi.spyOn(messagesApi, 'remove').mockResolvedValue(undefined);
    await open(['VIEW_CHANNEL', 'MANAGE_MESSAGES']);
    await openMenu('Mi mensaje');
    fireEvent.click(option('Eliminar')!);
    expect(await screen.findByText('¿Eliminar este mensaje?')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Eliminar' }));
    expect(await screen.findByText('Mensaje eliminado.')).toBeInTheDocument();
  });

  it('si le sacaron el permiso, el 403 se explica en español y el mensaje sigue', async () => {
    vi.spyOn(messagesApi, 'remove').mockRejectedValue(
      new ApiError('user x is not the author', 403, { error: { code: 'forbidden' } }),
    );
    await open(['VIEW_CHANNEL', 'MANAGE_MESSAGES']);
    await openMenu('Mensaje de Bruno');
    fireEvent.click(option('Eliminar')!);
    fireEvent.click(await screen.findByRole('button', { name: 'Eliminar' }));
    expect(await screen.findByText('No tienes permiso para hacer esto.')).toBeInTheDocument();
    expect(screen.getByText('Mensaje de Bruno')).toBeInTheDocument();
  });
});

describe('cómo se ve un mensaje eliminado', () => {
  it.each([
    [true, 'Mensaje eliminado por un moderador.'],
    [false, 'Mensaje eliminado.'],
    [undefined, 'Mensaje eliminado.'],
  ])('message.deleted en vivo con byModerator %s', async (byModerator, text) => {
    await open(['VIEW_CHANNEL']);
    act(() => mocks.live!(deletedEvent(byModerator)));
    expect(screen.getByText(text)).toBeInTheDocument();
    expect(screen.queryByText('Mensaje de Bruno')).toBeNull();
  });

  it('al recargar, el historial lo conserva', async () => {
    await open(
      ['VIEW_CHANNEL'],
      [
        { ...own, content: '', deleted: true },
        { ...foreign, content: '', deleted: true, byModerator: true },
      ],
    );
    expect(screen.getByText('Mensaje eliminado por un moderador.')).toBeInTheDocument();
    expect(screen.getByText('Mensaje eliminado.')).toBeInTheDocument();
  });
});
