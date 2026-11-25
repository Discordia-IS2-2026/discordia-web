import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AuthContext, messagesApi } from '@discordia/core';
import type * as Core from '@discordia/core';
import type { Message } from '@discordia/core';

import { ChannelView } from './ChannelView';

const timeout = vi.hoisted(() => ({ isTimedOut: false }));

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
    useMyMemberTimeout: () => ({
      timedOutUntil: timeout.isTimedOut ? new Date(Date.now() + 600_000).toISOString() : null,
      isTimedOut: timeout.isTimedOut,
      isLoading: false,
      error: null,
      reload: vi.fn(),
    }),
    useServerMembers: () => ({ members: [{ userId: 'ana', membershipId: 'm', joinedAt: '' }] }),
    useServerRoles: () => ({ roles: [] }),
    useServerPermissions: () => ({ permissions: null }),
    useUserProfiles: () => ({ ana: { id: 'ana', name: 'Ana', avatar_url: null } }),
    useUnread: () => ({ setActiveChannel: vi.fn(), markChannelRead: vi.fn() }),
  };
});

const fromAna: Message = {
  messageId: 'original',
  channelId: 'channel-1',
  authorId: 'ana',
  content: '¿Quién juega hoy?',
  mentions: [],
  edited: false,
  deleted: false,
  createdAt: '2026-11-21T12:00:00Z',
  reactionsCount: 0,
};
const auth = {
  user: { id: 'yo', name: 'Yo', email: '', role: 'user' as const, created_at: '' },
  accessToken: null,
  isAuthenticated: true,
  login: vi.fn(),
  logout: vi.fn(),
  updateUser: vi.fn(),
};
const view = () => (
  <AuthContext.Provider value={auth}>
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
        effectivePermissions: ['VIEW_CHANNEL', 'SEND_MESSAGES'],
      }}
      channelId="channel-1"
      serverId="server-1"
    />
  </AuthContext.Provider>
);
const editor = () => screen.getByRole('textbox', { name: 'Mensaje para #general' });
const type = (value: string) => {
  const node = document.createTextNode(value);
  editor().replaceChildren(node);
  const range = document.createRange();
  range.setStart(node, value.length);
  range.collapse(true);
  window.getSelection()?.removeAllRanges();
  window.getSelection()?.addRange(range);
  fireEvent.input(editor());
};

beforeEach(() => {
  timeout.isTimedOut = false;
  vi.spyOn(messagesApi, 'getHistory').mockResolvedValue({
    items: [fromAna],
    nextCursor: null,
    prevCursor: null,
  });
});
afterEach(() => vi.restoreAllMocks());

describe('responder desde el canal', () => {
  it('Responder → "Respondiendo a Ana" → el envío lleva la cita y menciona a Ana', async () => {
    const send = vi.spyOn(messagesApi, 'send').mockImplementation(async (_channel, input) => ({
      ...fromAna,
      messageId: 'respuesta',
      authorId: 'yo',
      content: input.content,
      mentions: ['ana'],
      replyTo: { ...fromAna, deleted: false },
    }));
    render(view());
    await screen.findByText('¿Quién juega hoy?');

    fireEvent.click(screen.getByRole('button', { name: 'Responder' }));
    expect(screen.getByText(/Respondiendo a/)).toHaveTextContent('Respondiendo a Ana');

    type('Yo!');
    fireEvent.keyDown(editor(), { key: 'Enter' });

    await waitFor(() =>
      expect(send).toHaveBeenCalledWith('channel-1', {
        clientMsgId: expect.any(String),
        content: 'Yo!',
        replyToMessageId: 'original',
        mentionReplied: true,
      }),
    );
    // La barra se cierra al enviar y la respuesta aparece con la cita.
    expect(screen.queryByText(/Respondiendo a/)).toBeNull();
    await waitFor(() =>
      expect(
        document.querySelector('[data-message-id="respuesta"] [data-reply-preview]'),
      ).toHaveTextContent('@Ana'),
    );
  });

  it('con la mención apagada, mentionReplied=false', async () => {
    const send = vi.spyOn(messagesApi, 'send').mockResolvedValue({ ...fromAna, messageId: 'r' });
    render(view());
    await screen.findByText('¿Quién juega hoy?');

    fireEvent.click(screen.getByRole('button', { name: 'Responder' }));
    fireEvent.click(screen.getByRole('button', { name: 'Mención a Ana activada' }));
    expect(screen.getByRole('button', { name: 'Mención a Ana desactivada' })).toBeInTheDocument();

    type('dale');
    fireEvent.keyDown(editor(), { key: 'Enter' });
    await waitFor(() => expect(send.mock.calls[0]?.[1]).toMatchObject({ mentionReplied: false }));
  });

  it('cancelar con la ✕ envía un mensaje normal', async () => {
    const send = vi.spyOn(messagesApi, 'send').mockResolvedValue({ ...fromAna, messageId: 'r' });
    render(view());
    await screen.findByText('¿Quién juega hoy?');

    fireEvent.click(screen.getByRole('button', { name: 'Responder' }));
    fireEvent.click(screen.getByRole('button', { name: 'Cancelar respuesta' }));
    type('normal');
    fireEvent.keyDown(editor(), { key: 'Enter' });

    await waitFor(() =>
      expect(send.mock.calls[0]?.[1]).toEqual({
        clientMsgId: expect.any(String),
        content: 'normal',
      }),
    );
  });

  it('aislado temporalmente no puede responder', async () => {
    timeout.isTimedOut = true;
    render(view());
    await screen.findByText('¿Quién juega hoy?');
    expect(screen.queryByRole('button', { name: 'Responder' })).toBeNull();
  });
});
