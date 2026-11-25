import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { MessageItem } from './MessageItem';
import type { Message } from '@discordia/core';

const AUTHOR_ID = '95bba880-1111-2222-3333-444444444444';

const message: Message = {
  messageId: 'msg-1',
  channelId: 'channel-1',
  authorId: AUTHOR_ID,
  content: 'reglas del canal',
  mentions: [],
  mentionedRoles: [],
  mentionsEveryone: false,
  edited: false,
  deleted: false,
  createdAt: '2026-09-25T16:32:00Z',
  reactionsCount: 0,
};

const handlers = {
  onEdit: vi.fn(),
  onRemove: vi.fn(),
  onToggleReaction: vi.fn(),
  onLoadReactions: vi.fn(),
};

const openMenu = async () => {
  await userEvent.click(screen.getByRole('button', { name: 'Acciones del mensaje' }));
};

describe('MessageItem: hilos y fijados', () => {
  it('ofrece crear un hilo desde el mensaje de otra persona', async () => {
    const onCreateThread = vi.fn();
    render(
      <MessageItem
        {...handlers}
        currentUserId="otro-usuario"
        message={message}
        onCreateThread={onCreateThread}
        reactionDetail={{}}
      />,
    );

    await userEvent.click(screen.getByRole('button', { name: 'Crear hilo' }));
    expect(onCreateThread).toHaveBeenCalledWith(message);

    await openMenu();
    await userEvent.click(screen.getByRole('menuitem', { name: 'Crear hilo' }));
    expect(onCreateThread).toHaveBeenCalledTimes(2);
  });

  it('con permiso fija el mensaje de otra persona desde el menú', async () => {
    const onTogglePin = vi.fn().mockResolvedValue(undefined);
    render(
      <MessageItem
        {...handlers}
        currentUserId="otro-usuario"
        message={message}
        onTogglePin={onTogglePin}
        reactionDetail={{}}
      />,
    );

    await openMenu();
    await userEvent.click(screen.getByRole('menuitem', { name: 'Fijar mensaje' }));
    expect(onTogglePin).toHaveBeenCalledWith(message);
  });

  it('un mensaje fijado muestra la marca y ofrece desfijarlo', async () => {
    const onTogglePin = vi.fn().mockRejectedValue(new Error('sin red'));
    render(
      <MessageItem
        {...handlers}
        currentUserId="otro-usuario"
        message={{ ...message, pinned: true }}
        onTogglePin={onTogglePin}
        reactionDetail={{}}
      />,
    );

    expect(screen.getByTitle('Mensaje fijado')).toBeInTheDocument();
    await openMenu();
    await userEvent.click(screen.getByRole('menuitem', { name: 'Desfijar mensaje' }));
    expect(await screen.findByText('sin red')).toBeInTheDocument();
  });

  it('sin permiso no aparece la opción de fijar', async () => {
    render(
      <MessageItem {...handlers} currentUserId={AUTHOR_ID} message={message} reactionDetail={{}} />,
    );

    await openMenu();
    expect(screen.queryByRole('menuitem', { name: /fijar/i })).not.toBeInTheDocument();
  });

  it('quien inició el hilo puede marcar un mensaje como respuesta', async () => {
    const onToggleAcceptedAnswer = vi.fn();
    render(
      <MessageItem
        {...handlers}
        currentUserId="otro-usuario"
        message={message}
        onToggleAcceptedAnswer={onToggleAcceptedAnswer}
        reactionDetail={{}}
      />,
    );

    await openMenu();
    await userEvent.click(screen.getByRole('menuitem', { name: 'Marcar como respuesta' }));
    expect(onToggleAcceptedAnswer).toHaveBeenCalledWith(message);
  });

  it('la respuesta aceptada queda destacada y ofrece quitarla', async () => {
    const onToggleAcceptedAnswer = vi.fn();
    render(
      <MessageItem
        {...handlers}
        acceptedAnswer
        currentUserId="otro-usuario"
        message={message}
        onToggleAcceptedAnswer={onToggleAcceptedAnswer}
        reactionDetail={{}}
      />,
    );

    expect(screen.getByText('Respuesta aceptada')).toBeInTheDocument();
    expect(screen.getByRole('article')).toHaveAttribute('data-accepted-answer', 'true');
    await openMenu();
    await userEvent.click(screen.getByRole('menuitem', { name: 'Quitar como respuesta' }));
    expect(onToggleAcceptedAnswer).toHaveBeenCalledWith(message);
  });

  it('sin ser quien inició el hilo no aparece la opción de respuesta', async () => {
    render(
      <MessageItem
        {...handlers}
        currentUserId="otro-usuario"
        message={message}
        reactionDetail={{}}
      />,
    );

    // Sin otras acciones ni siquiera aparece el menú del mensaje.
    expect(screen.queryByRole('button', { name: 'Acciones del mensaje' })).not.toBeInTheDocument();
    expect(screen.queryByText('Respuesta aceptada')).not.toBeInTheDocument();
  });
});
