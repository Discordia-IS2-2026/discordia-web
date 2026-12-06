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
  content: 'bocaaa',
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

describe('MessageItem', () => {
  it('muestra el nombre del autor cuando el perfil esta resuelto', () => {
    render(
      <MessageItem
        {...handlers}
        author={{ id: AUTHOR_ID, name: 'Beto Gomez', avatar_url: null }}
        currentUserId="otro-usuario"
        message={message}
        reactionDetail={{}}
      />,
    );

    expect(screen.getByText('Beto Gomez')).toBeInTheDocument();
    expect(screen.getByText('B')).toBeInTheDocument();
    expect(screen.queryByText('95bba880')).not.toBeInTheDocument();
  });

  it('usa un fallback legible mientras el perfil no esta disponible', () => {
    render(
      <MessageItem
        {...handlers}
        currentUserId="otro-usuario"
        message={message}
        reactionDetail={{}}
      />,
    );

    expect(screen.getByText('Usuario desconocido')).toBeInTheDocument();
    expect(screen.queryByText(AUTHOR_ID)).not.toBeInTheDocument();
    expect(screen.queryByText('95bba880')).not.toBeInTheDocument();
  });

  it('sigue mostrando "Tú" para los mensajes propios', () => {
    render(
      <MessageItem
        {...handlers}
        author={{ id: AUTHOR_ID, name: 'Beto Gomez', avatar_url: null }}
        currentUserId={AUTHOR_ID}
        message={message}
        reactionDetail={{}}
      />,
    );

    expect(screen.getByText('Tú')).toBeInTheDocument();
  });

  it('renderiza la mención con el nombre y resalta el mensaje propio', () => {
    const mentionedId = 'aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee';
    render(
      <MessageItem
        {...handlers}
        author={{ id: AUTHOR_ID, name: 'Beto Gomez', avatar_url: null }}
        currentUserId={mentionedId}
        mentionedUsers={{ [mentionedId]: { id: mentionedId, name: 'Ana', avatar_url: null } }}
        message={{ ...message, content: `hola <@${mentionedId}>`, mentions: [mentionedId] }}
        reactionDetail={{}}
      />,
    );

    const mention = screen.getByText('@Ana');
    expect(mention).toBeInTheDocument();
    expect(mention).toHaveAttribute('data-mention', 'own');
    expect(document.querySelector('[data-message-row][data-mentioned]')).not.toBeNull();
  });

  it('no resalta el mensaje cuando la mención es a otro usuario', () => {
    const mentionedId = 'aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee';
    render(
      <MessageItem
        {...handlers}
        currentUserId="otro-usuario"
        mentionedUsers={{ [mentionedId]: { id: mentionedId, name: 'Ana', avatar_url: null } }}
        message={{ ...message, content: `hola <@${mentionedId}>`, mentions: [mentionedId] }}
        reactionDetail={{}}
      />,
    );

    expect(screen.getByText('@Ana')).toBeInTheDocument();
    expect(document.querySelector('[data-message-row][data-mentioned]')).toBeNull();
  });

  it('renderiza y resalta la auto-mención (aunque no esté en `mentions`)', () => {
    render(
      <MessageItem
        {...handlers}
        author={{ id: AUTHOR_ID, name: 'Beto Gomez', avatar_url: null }}
        currentUserId={AUTHOR_ID}
        mentionedUsers={{ [AUTHOR_ID]: { id: AUTHOR_ID, name: 'Beto Gomez', avatar_url: null } }}
        message={{ ...message, content: `hola <@${AUTHOR_ID}>`, mentions: [] }}
        reactionDetail={{}}
      />,
    );

    const mention = screen.getByText('@Beto Gomez');
    expect(mention).toHaveAttribute('data-mention', 'own');
    expect(screen.queryByText(`<@${AUTHOR_ID}>`)).not.toBeInTheDocument();
    expect(document.querySelector('[data-message-row][data-mentioned]')).not.toBeNull();
  });

  it('deja como texto los tokens malformados y @everyone sin validar', () => {
    render(
      <MessageItem
        {...handlers}
        currentUserId="otro-usuario"
        message={{ ...message, content: 'hola <@&role-1> @everyone', mentions: [] }}
        reactionDetail={{}}
      />,
    );

    expect(screen.getByText('hola <@&role-1> @everyone')).toBeInTheDocument();
  });

  it('renderiza @everyone validado como chip y resalta al miembro (CA3)', () => {
    render(
      <MessageItem
        {...handlers}
        currentUserId={AUTHOR_ID}
        message={{
          ...message,
          content: 'hola @everyone',
          mentions: [AUTHOR_ID],
          mentionsEveryone: true,
        }}
        reactionDetail={{}}
      />,
    );

    const chip = screen.getByText('@everyone');
    expect(chip).toHaveAttribute('data-mention', 'everyone');
    expect(document.querySelector('[data-message-row][data-mentioned]')).not.toBeNull();
  });

  it('renderiza una mención de rol validada como chip con su nombre', () => {
    const roleId = 'dddddddd-1111-2222-3333-444444444444';
    render(
      <MessageItem
        {...handlers}
        currentUserId="otro-usuario"
        message={{
          ...message,
          content: `hola <@&${roleId}>`,
          mentions: [],
          mentionedRoles: [roleId],
        }}
        reactionDetail={{}}
        roleNames={{ [roleId]: 'Moderadores' }}
      />,
    );

    const chip = screen.getByText('@Moderadores');
    expect(chip).toHaveAttribute('data-mention', 'role');
    expect(screen.queryByText(`<@&${roleId}>`)).not.toBeInTheDocument();
    // La mención a un rol no resalta el mensaje: el backend expande a los miembros
    // en `mentions`, así que el resaltado sigue siendo por usuario.
    expect(document.querySelector('[data-message-row][data-mentioned]')).toBeNull();
  });

  it('usa el id corto si todavía no se cargaron los roles', () => {
    const roleId = 'dddddddd-1111-2222-3333-444444444444';
    render(
      <MessageItem
        {...handlers}
        currentUserId="otro-usuario"
        message={{
          ...message,
          content: `hola <@&${roleId}>`,
          mentions: [],
          mentionedRoles: [roleId],
        }}
        reactionDetail={{}}
      />,
    );

    expect(screen.getByText('@dddddddd')).toHaveAttribute('data-mention', 'role');
  });

  it('muestra como texto plano un rol que el backend no validó', () => {
    const roleId = 'dddddddd-1111-2222-3333-444444444444';
    render(
      <MessageItem
        {...handlers}
        currentUserId="otro-usuario"
        message={{
          ...message,
          content: `hola <@&${roleId}>`,
          mentions: [],
          mentionedRoles: [],
        }}
        reactionDetail={{}}
        roleNames={{ [roleId]: 'Moderadores' }}
      />,
    );

    expect(screen.getByText(`hola <@&${roleId}>`)).toBeInTheDocument();
    expect(document.querySelector('[data-mention="role"]')).toBeNull();
  });

  it('muestra como texto plano un token que el backend no validó (no-miembro)', () => {
    const outsiderId = 'cccccccc-bbbb-cccc-dddd-eeeeeeeeeeee';
    render(
      <MessageItem
        {...handlers}
        currentUserId="otro-usuario"
        message={{ ...message, content: `hola <@${outsiderId}>`, mentions: [] }}
        reactionDetail={{}}
      />,
    );

    expect(screen.getByText(`hola <@${outsiderId}>`)).toBeInTheDocument();
    expect(document.querySelector('[data-mention]')).toBeNull();
    expect(document.querySelector('[data-message-row][data-mentioned]')).toBeNull();
  });

  it('ofrece "Reportar mensaje" solo en mensajes ajenos de un canal de servidor', async () => {
    const user = userEvent.setup();
    const onReport = vi.fn();
    const { rerender } = render(
      <MessageItem
        {...handlers}
        currentUserId="otro-usuario"
        message={message}
        onReport={onReport}
        reactionDetail={{}}
      />,
    );

    await user.click(screen.getByRole('button', { name: 'Acciones del mensaje' }));
    expect(screen.queryByRole('menuitem', { name: 'Editar' })).not.toBeInTheDocument();
    await user.click(screen.getByRole('menuitem', { name: 'Reportar mensaje' }));
    expect(onReport).toHaveBeenCalledWith(message);

    // Propio: editar y eliminar, pero no reportar.
    rerender(
      <MessageItem
        {...handlers}
        currentUserId={AUTHOR_ID}
        message={message}
        onReport={onReport}
        reactionDetail={{}}
      />,
    );
    await user.click(screen.getByRole('button', { name: 'Acciones del mensaje' }));
    expect(screen.getByRole('menuitem', { name: 'Editar' })).toBeInTheDocument();
    expect(screen.queryByRole('menuitem', { name: 'Reportar mensaje' })).not.toBeInTheDocument();
  });

  it('sin onReport (MDs) no muestra acciones sobre mensajes ajenos', () => {
    render(
      <MessageItem
        {...handlers}
        currentUserId="otro-usuario"
        message={message}
        reactionDetail={{}}
      />,
    );
    expect(screen.queryByRole('button', { name: 'Acciones del mensaje' })).not.toBeInTheDocument();
  });
});
