import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { clearUserProfilesCache, usersApi } from '@discordia/core';
import type { ConversationView, Message, PendingMessage } from '@discordia/core';

import { MessageInput } from './composer/MessageInput';
import { MessageList } from './MessageList';

const ME = 'aaaaaaaa-0000-4000-8000-000000000001';
const ANA = 'aaaaaaaa-0000-4000-8000-000000000002';

const message = (overrides: Partial<Message>): Message => ({
  messageId: 'm',
  channelId: 'c',
  authorId: ANA,
  content: 'hola',
  mentions: [],
  edited: false,
  deleted: false,
  createdAt: '2026-11-21T12:00:00.000Z',
  reactionsCount: 0,
  ...overrides,
});

const original = message({ messageId: 'original', content: 'el original' });
const answer = message({
  messageId: 'answer',
  authorId: ME,
  content: 'te respondo',
  mentions: [ANA],
  replyTo: {
    messageId: 'original',
    authorId: ANA,
    content: 'texto viejo del backend',
    mentions: [],
    deleted: false,
  },
});

const conversation = (messages: Message[], pending: PendingMessage[] = []): ConversationView => ({
  messages,
  pending,
  isLoading: false,
  error: null,
  isLoadingOlder: false,
  olderError: null,
  hasMore: false,
  reactionDetails: {},
  send: vi.fn(),
  retry: vi.fn(),
  edit: vi.fn(),
  remove: vi.fn(),
  toggleReaction: vi.fn(),
  loadOlder: vi.fn(),
  loadReactions: vi.fn(),
  reload: vi.fn(),
});

beforeEach(() => {
  vi.spyOn(usersApi, 'getByIds').mockResolvedValue([
    { id: ANA, name: 'Ana', avatar_url: null },
    { id: ME, name: 'Yo', avatar_url: null },
  ]);
});
afterEach(() => {
  vi.restoreAllMocks();
  clearUserProfilesCache();
});

const preview = (row: HTMLElement) => row.querySelector<HTMLElement>('[data-reply-preview]');
const row = (id: string) =>
  document.querySelector<HTMLElement>(`[data-message-id="${id}"]`) as HTMLElement;

describe('MessageList con respuestas', () => {
  it('muestra la cita con el autor y prefiere el original cargado (edición en vivo)', async () => {
    render(<MessageList conversation={conversation([original, answer])} currentUserId={ME} />);

    await waitFor(() => expect(preview(row('answer'))).toHaveTextContent('@Ana'));
    expect(preview(row('answer'))).toHaveTextContent('el original');
    expect(preview(row('answer'))).not.toHaveTextContent('texto viejo');
    expect(preview(row('original'))).toBeNull();
  });

  it('usa la cita del backend si el original no está cargado', async () => {
    render(<MessageList conversation={conversation([answer])} currentUserId={ME} />);
    await waitFor(() =>
      expect(preview(row('answer'))).toHaveTextContent('texto viejo del backend'),
    );
  });

  it('original borrado: "Mensaje original eliminado", sin link', () => {
    render(
      <MessageList
        conversation={conversation(
          [original, answer].map((item) =>
            item.messageId === 'original' ? { ...item, deleted: true, content: '' } : item,
          ),
        )}
        currentUserId={ME}
      />,
    );
    expect(preview(row('answer'))).toHaveTextContent('Mensaje original eliminado');
    expect(within(preview(row('answer'))!).queryByRole('button')).toBeNull();
  });

  it('click en la cita: scroll al original cargado y lo resalta', async () => {
    const scrollIntoView = vi.fn();
    Element.prototype.scrollIntoView = scrollIntoView;
    const onJump = vi.fn();
    render(
      <MessageList
        conversation={conversation([original, answer])}
        currentUserId={ME}
        onJumpToMessage={onJump}
      />,
    );

    await userEvent.click(within(preview(row('answer'))!).getByRole('button'));

    expect(scrollIntoView).toHaveBeenCalled();
    expect(row('original').className).toContain('ring-primary-400');
    expect(onJump).not.toHaveBeenCalled();
  });

  it('click en la cita de un original no cargado: pide abrirlo', async () => {
    const onJump = vi.fn();
    render(
      <MessageList
        conversation={conversation([answer])}
        currentUserId={ME}
        onJumpToMessage={onJump}
      />,
    );

    await userEvent.click(within(preview(row('answer'))!).getByRole('button'));
    expect(onJump).toHaveBeenCalledWith('original');
  });

  it('"Responder" en la barra del mensaje y el mensaje respondido queda resaltado', async () => {
    const onReply = vi.fn();
    const { rerender } = render(
      <MessageList conversation={conversation([original])} currentUserId={ME} onReply={onReply} />,
    );

    await userEvent.click(within(row('original')).getByRole('button', { name: 'Responder' }));
    expect(onReply).toHaveBeenCalledWith(original);

    rerender(
      <MessageList
        conversation={conversation([original])}
        currentUserId={ME}
        onReply={onReply}
        replyingToId="original"
      />,
    );
    expect(row('original').className).toContain('bg-primary-500/[0.07]');
  });

  it('sin onReply (MDs o sin permiso de enviar) no hay botón Responder', () => {
    render(<MessageList conversation={conversation([original])} currentUserId={ME} />);
    expect(within(row('original')).queryByRole('button', { name: 'Responder' })).toBeNull();
  });

  it('un envío pendiente que responde muestra la cita', async () => {
    render(
      <MessageList
        conversation={conversation(
          [original],
          [
            {
              clientMsgId: 'p1',
              content: 'ya va',
              status: 'pending',
              error: null,
              replyTo: { reply: answer.replyTo!, mentionReplied: true },
            },
          ],
        )}
        currentUserId={ME}
      />,
    );
    const pendingRow = document.querySelector<HTMLElement>('[data-pending]')!;
    await waitFor(() => expect(preview(pendingRow)).toHaveTextContent('@Ana'));
  });
});

describe('MessageInput respondiendo', () => {
  const replyingTo = {
    messageId: 'original',
    authorName: 'Ana',
    canMention: true,
    mentionReplied: true,
  };

  it('muestra "Respondiendo a", alterna la mención y cancela con la ✕', async () => {
    const onToggle = vi.fn();
    const onCancel = vi.fn();
    render(
      <MessageInput
        channelName="general"
        onCancelReply={onCancel}
        onSend={vi.fn()}
        onToggleMentionReplied={onToggle}
        replyingTo={replyingTo}
      />,
    );

    expect(screen.getByText(/Respondiendo a/)).toHaveTextContent('Respondiendo a Ana');
    const toggle = screen.getByRole('button', { name: 'Mención a Ana activada' });
    expect(toggle).toHaveAttribute('aria-pressed', 'true');
    await userEvent.click(toggle);
    expect(onToggle).toHaveBeenCalled();
    await userEvent.click(screen.getByRole('button', { name: 'Cancelar respuesta' }));
    expect(onCancel).toHaveBeenCalled();
  });

  it('pone el foco en el campo y Escape cancela la respuesta', () => {
    const onCancel = vi.fn();
    render(
      <MessageInput
        channelName="general"
        onCancelReply={onCancel}
        onSend={vi.fn()}
        replyingTo={replyingTo}
      />,
    );
    const editor = screen.getByLabelText('Mensaje para #general');
    expect(editor).toHaveFocus();
    fireEvent.keyDown(editor, { key: 'Escape' });
    expect(onCancel).toHaveBeenCalled();
  });

  it('respondiéndose a uno mismo no ofrece la mención', () => {
    render(
      <MessageInput
        channelName="general"
        onCancelReply={vi.fn()}
        onSend={vi.fn()}
        replyingTo={{ ...replyingTo, canMention: false }}
      />,
    );
    expect(screen.queryByRole('button', { name: /Mención a/ })).toBeNull();
  });
});
