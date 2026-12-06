import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  ApiError,
  AuthContext,
  messagesApi,
  storeSession,
  removeStoredSession,
} from '@discordia/core';
import type * as Core from '@discordia/core';
import type { Message } from '@discordia/core';
import { ChannelView } from './ChannelView';

// Exercise the real conversation/HTTP handling, without opening a socket.
vi.mock('@discordia/core', async (importOriginal) => {
  const actual = await importOriginal<typeof Core>();
  return {
    ...actual,
    useChannelRealtime: (...args: Parameters<typeof actual.useChannelConversation>) => ({
      ...actual.useChannelConversation(...args),
      isConnected: true,
      connectionError: null,
      typingUserIds: [],
      notifyTyping: () => {},
    }),
    useServerMembers: () => ({ members: [] }),
    useServerRoles: () => ({ roles: [] }),
    useServerPermissions: () => ({ permissions: null }),
    useUserProfiles: () => ({}),
    useUnread: () => ({ setActiveChannel: vi.fn(), markChannelRead: vi.fn() }),
  };
});

const message: Message = {
  messageId: 'message-1',
  channelId: 'channel-1',
  authorId: 'author',
  content: 'Historial confirmado',
  mentions: [],
  edited: false,
  deleted: false,
  createdAt: '2026-10-23T12:00:00Z',
  reactionsCount: 0,
};
const page = { items: [message], nextCursor: null, prevCursor: null };
const forbidden = () =>
  new ApiError('technical backend detail', 403, { error: { code: 'forbidden' } });
const channel = {
  id: 'channel-1',
  serverId: 'server-1',
  name: 'general',
  type: 'TEXT' as const,
  topic: null,
  categoryId: null,
  position: 0,
  createdAt: '',
  effectivePermissions: ['VIEW_CHANNEL', 'SEND_MESSAGES'],
};
const auth = {
  user: { id: 'user-1', name: 'Usuario', email: '', role: 'user' as const, created_at: '' },
  accessToken: null,
  isAuthenticated: true,
  login: vi.fn(),
  logout: vi.fn(),
  updateUser: vi.fn(),
};
const mount = (onAccessDenied = vi.fn()) =>
  render(
    <AuthContext.Provider value={auth}>
      <ChannelView
        channelId={channel.id}
        channel={channel}
        serverId={channel.serverId}
        onAccessDenied={onAccessDenied}
      />
    </AuthContext.Provider>,
  );
const editor = () => screen.getByRole('textbox', { name: 'Mensaje para #general' });
const typeText = (content: string) => {
  editor().append(document.createTextNode(content));
  fireEvent.input(editor());
};

beforeEach(() => {
  vi.spyOn(messagesApi, 'getHistory').mockResolvedValue(page);
  vi.spyOn(messagesApi, 'send').mockResolvedValue({
    ...message,
    messageId: 'sent',
    authorId: 'user-1',
  });
});
afterEach(() => vi.restoreAllMocks());

describe('channel delivery restrictions', () => {
  it('lets you type and send while the history loads, and sends it when it finishes', async () => {
    let release!: (value: typeof page) => void;
    vi.mocked(messagesApi.getHistory).mockImplementation(
      () => new Promise((resolve) => (release = resolve)),
    );
    mount();
    expect(editor()).not.toHaveAttribute('aria-disabled', 'true');
    typeText('Escrito antes de cargar');
    fireEvent.keyDown(editor(), { key: 'Enter' });
    await screen.findByText('Escrito antes de cargar');
    expect(messagesApi.send).not.toHaveBeenCalled();

    await act(async () => release(page));
    await waitFor(() =>
      expect(messagesApi.send).toHaveBeenCalledWith(
        'channel-1',
        expect.objectContaining({ content: 'Escrito antes de cargar' }),
      ),
    );
  });

  it('opens and highlights the message selected in search', async () => {
    const scrollIntoView = vi.fn();
    const previous = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'scrollIntoView');
    Object.defineProperty(HTMLElement.prototype, 'scrollIntoView', {
      configurable: true,
      value: scrollIntoView,
    });
    try {
      render(
        <MemoryRouter>
          <AuthContext.Provider value={auth}>
            <ChannelView
              channelId={channel.id}
              channel={channel}
              serverId={channel.serverId}
              initialMessageId={message.messageId}
            />
          </AuthContext.Provider>
        </MemoryRouter>,
      );
      await screen.findByText(message.content);
      expect(messagesApi.getHistory).toHaveBeenCalledWith(
        'channel-1',
        { around: 'message-1' },
        expect.any(AbortSignal),
      );
      expect(document.querySelector('[data-message-id="message-1"]')).toHaveClass(
        'ring-primary-400/50',
      );
      expect(scrollIntoView).toHaveBeenCalledWith({ block: 'center' });
    } finally {
      if (previous) Object.defineProperty(HTMLElement.prototype, 'scrollIntoView', previous);
      else Reflect.deleteProperty(HTMLElement.prototype, 'scrollIntoView');
    }
  });
  it('shows history and preserves the normal send flow when Messaging accepts', async () => {
    mount();
    await screen.findByText(message.content);
    typeText('Mensaje permitido');
    fireEvent.keyDown(editor(), { key: 'Enter' });
    await waitFor(() => expect(messagesApi.send).toHaveBeenCalledTimes(1));
    expect(messagesApi.send).toHaveBeenCalledWith(
      'channel-1',
      expect.objectContaining({ content: 'Mensaje permitido' }),
    );
  });

  it('blocks sending after 403, preserves the draft and keeps history visible without a technical failed row', async () => {
    vi.mocked(messagesApi.send).mockRejectedValue(forbidden());
    mount();
    await screen.findByText(message.content);
    typeText('Mi borrador');
    fireEvent.click(screen.getByRole('button', { name: 'Enviar' }));
    // El borrador vuelve en un efecto, un render después del bloqueo: se esperan los dos.
    await waitFor(() => {
      expect(editor()).toHaveAttribute('data-placeholder', 'No podés enviar mensajes en #general');
      expect(editor()).toHaveTextContent('Mi borrador');
    });
    expect(editor()).toHaveAccessibleDescription(
      'No tenés permiso para enviar mensajes en este canal',
    );
    expect(screen.getByText(message.content)).toBeInTheDocument();
    expect(editor()).toHaveAttribute('contenteditable', 'false');
    expect(editor()).toHaveAttribute('aria-disabled', 'true');
    expect(screen.getByRole('button', { name: 'Enviar' })).toBeDisabled();
    expect(screen.queryByText('No enviado')).not.toBeInTheDocument();
    expect(screen.queryByText(/technical backend/)).not.toBeInTheDocument();
    fireEvent.keyDown(editor(), { key: 'Enter' });
    fireEvent.submit(editor().closest('form')!);
    expect(messagesApi.send).toHaveBeenCalledTimes(1);
  });

  it('does not overwrite text typed while the rejected send was in flight', async () => {
    let reject!: (error: unknown) => void;
    vi.mocked(messagesApi.send).mockReturnValue(
      new Promise((_, fail) => {
        reject = fail;
      }),
    );
    mount();
    await screen.findByText(message.content);
    typeText('Primer texto');
    fireEvent.click(screen.getByRole('button', { name: 'Enviar' }));
    typeText('Texto nuevo');
    await act(async () => reject(forbidden()));
    expect(editor().textContent).toBe('Primer texto\nTexto nuevo');
  });

  it('disables retries of older failed messages after a send denial', async () => {
    vi.mocked(messagesApi.send)
      .mockRejectedValueOnce(new Error('offline'))
      .mockRejectedValueOnce(forbidden());
    mount();
    await screen.findByText(message.content);
    typeText('Falló por red');
    fireEvent.click(screen.getByRole('button', { name: 'Enviar' }));
    const retry = await screen.findByRole('button', { name: 'Reintentar' });
    expect(retry).toBeEnabled();
    typeText('Otro texto');
    fireEvent.click(screen.getByRole('button', { name: 'Enviar' }));
    await waitFor(() =>
      expect(editor()).toHaveAttribute('data-placeholder', 'No podés enviar mensajes en #general'),
    );
    expect(editor()).toHaveAccessibleDescription(
      'No tenés permiso para enviar mensajes en este canal',
    );
    expect(retry).toBeDisabled();
    fireEvent.click(retry);
    expect(messagesApi.send).toHaveBeenCalledTimes(2);
  });

  it('handles a 403 on a failed-message retry with the same policy', async () => {
    vi.mocked(messagesApi.send)
      .mockRejectedValueOnce(new Error('offline'))
      .mockRejectedValueOnce(forbidden());
    mount();
    await screen.findByText(message.content);
    typeText('Borrador reintentado');
    fireEvent.click(screen.getByRole('button', { name: 'Enviar' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Reintentar' }));
    await waitFor(() =>
      expect(editor()).toHaveAttribute('data-placeholder', 'No podés enviar mensajes en #general'),
    );
    expect(editor()).toHaveAccessibleDescription(
      'No tenés permiso para enviar mensajes en este canal',
    );
    await waitFor(() => expect(editor()).toHaveTextContent('Borrador reintentado'));
    expect(screen.queryByRole('button', { name: 'Reintentar' })).not.toBeInTheDocument();
  });

  it('does not show the composer or history after an initial read denial', async () => {
    vi.mocked(messagesApi.getHistory).mockRejectedValue(forbidden());
    const onDenied = vi.fn();
    mount(onDenied);
    await screen.findByText('No tenés permiso para ver este canal.');
    expect(onDenied).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole('textbox')).not.toBeInTheDocument();
    expect(screen.queryByText(message.content)).not.toBeInTheDocument();
  });

  it('rechecks only the active channel on foreground and hides a revoked history', async () => {
    const onDenied = vi.fn();
    mount(onDenied);
    await screen.findByText(message.content);
    vi.mocked(messagesApi.getHistory).mockRejectedValue(forbidden());
    fireEvent(window, new Event('focus'));
    await screen.findByText('No tenés permiso para ver este canal.');
    expect(onDenied).toHaveBeenCalledTimes(1);
    expect(screen.queryByText(message.content)).not.toBeInTheDocument();
    expect(messagesApi.getHistory).toHaveBeenLastCalledWith(
      'channel-1',
      { limit: 1 },
      expect.any(AbortSignal),
    );
  });

  it('keeps the same editable composer and draft during a coalesced foreground revalidation', async () => {
    mount();
    await screen.findByText(message.content);
    typeText('Conservar borrador');
    const input = editor();
    const footer = document.querySelector('[data-composer-footer]');
    let resolve!: (value: typeof page) => void;
    vi.mocked(messagesApi.getHistory).mockReturnValueOnce(
      new Promise((done) => {
        resolve = done;
      }),
    );
    fireEvent(window, new Event('focus'));
    fireEvent(document, new Event('visibilitychange'));
    expect(messagesApi.getHistory).toHaveBeenCalledTimes(2);
    expect(editor()).toBe(input);
    expect(input).toHaveAttribute('contenteditable', 'true');
    expect(screen.getByRole('button', { name: 'Enviar' })).toBeEnabled();
    expect(
      screen.queryByText('El envío está deshabilitado hasta comprobar el acceso al canal.'),
    ).toBeNull();
    expect(document.querySelector('[data-composer-footer]')).toBe(footer);
    typeText(' y seguir escribiendo');
    await act(async () => resolve(page));
    expect(editor()).toBe(input);
    expect(input).toHaveTextContent('Conservar borrador y seguir escribiendo');
    fireEvent.click(screen.getByRole('button', { name: 'Enviar' }));
    await waitFor(() =>
      expect(messagesApi.send).toHaveBeenCalledWith(
        'channel-1',
        expect.objectContaining({ content: 'Conservar borrador y seguir escribiendo' }),
      ),
    );
  });

  it('preserves an inline message edit across foreground checks', async () => {
    vi.mocked(messagesApi.getHistory).mockResolvedValue({
      ...page,
      items: [{ ...message, authorId: auth.user.id }],
    });
    mount();
    await screen.findByText(message.content);
    fireEvent.click(screen.getByRole('button', { name: 'Acciones del mensaje' }));
    fireEvent.click(await screen.findByRole('menuitem', { name: 'Editar' }));
    const editing = screen.getByRole('textbox', { name: 'Editar mensaje' });
    fireEvent.change(editing, { target: { value: 'Edición sin guardar' } });
    let resolve!: (value: typeof page) => void;
    vi.mocked(messagesApi.getHistory).mockReturnValueOnce(
      new Promise((done) => {
        resolve = done;
      }),
    );
    fireEvent(window, new Event('focus'));
    expect(screen.getByRole('textbox', { name: 'Editar mensaje' })).toBe(editing);
    expect(editing).toHaveValue('Edición sin guardar');
    await act(async () => resolve(page));
    expect(screen.getByRole('textbox', { name: 'Editar mensaje' })).toBe(editing);
    expect(editing).toHaveValue('Edición sin guardar');
  });

  it('keeps drafts through access-token renewal but clears them for another login or actor', async () => {
    const session = {
      user: auth.user,
      access_token: 'access-a',
      refresh_token: 'refresh-a',
      expires_in: 3600,
    };
    const view = (user: typeof auth.user, accessToken: string) => (
      <AuthContext.Provider value={{ ...auth, user, accessToken }}>
        <ChannelView channelId={channel.id} channel={channel} serverId={channel.serverId} />
      </AuthContext.Provider>
    );
    storeSession(session);
    try {
      const { rerender } = render(view(auth.user, 'access-a'));
      await screen.findByText(message.content);
      typeText('Borrador de esta sesión');
      const original = editor();
      storeSession({ ...session, access_token: 'renewed' });
      rerender(view(auth.user, 'renewed'));
      expect(editor()).toBe(original);
      expect(editor()).toHaveTextContent('Borrador de esta sesión');
      storeSession({ ...session, access_token: 'new-login', refresh_token: 'refresh-b' });
      rerender(view(auth.user, 'new-login'));
      expect(editor()).not.toBe(original);
      expect(editor()).toBeEmptyDOMElement();
      typeText('Borrador de otro login');
      rerender(view({ ...auth.user, id: 'another-user' }, 'another-access'));
      expect(editor()).toBeEmptyDOMElement();
    } finally {
      removeStoredSession();
    }
  });

  it('fails closed on read revalidation errors and permits recovery without clearing the draft', async () => {
    mount();
    await screen.findByText(message.content);
    typeText('Conservar borrador');
    vi.mocked(messagesApi.getHistory).mockRejectedValueOnce(new Error('offline'));
    fireEvent(window, new Event('focus'));
    const alert = await screen.findByRole('alert');
    expect(screen.getByRole('button', { name: 'Enviar' })).toBeDisabled();
    expect(editor()).toHaveTextContent('Conservar borrador');
    fireEvent.click(within(alert).getByRole('button', { name: 'Reintentar comprobación' }));
    await waitFor(() => expect(screen.getByRole('button', { name: 'Enviar' })).toBeEnabled());
    expect(editor()).toHaveTextContent('Conservar borrador');
  });

  it('never interprets a successful history recheck as a new SEND_MESSAGES grant', async () => {
    vi.mocked(messagesApi.send).mockRejectedValue(forbidden());
    mount();
    await screen.findByText(message.content);
    typeText('Mi texto');
    fireEvent.click(screen.getByRole('button', { name: 'Enviar' }));
    await waitFor(() =>
      expect(editor()).toHaveAttribute('data-placeholder', 'No podés enviar mensajes en #general'),
    );
    expect(editor()).toHaveAccessibleDescription(
      'No tenés permiso para enviar mensajes en este canal',
    );
    fireEvent(window, new Event('focus'));
    await waitFor(() => expect(messagesApi.getHistory).toHaveBeenCalledTimes(3));
    expect(screen.getByRole('button', { name: 'Enviar' })).toBeDisabled();
    expect(editor()).toHaveTextContent('Mi texto');
  });
});
