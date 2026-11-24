import { fireEvent, render, screen, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { MessageItem } from './MessageItem';
import type { Message } from '@discordia/core';

const message: Message = {
  messageId: 'msg-1',
  channelId: 'channel-1',
  authorId: 'otra',
  content: 'mirá https://github.com/discordia, está bueno',
  mentions: [],
  edited: false,
  deleted: false,
  createdAt: '2026-11-24T10:00:00Z',
  reactionsCount: 0,
};

const renderItem = (props: Partial<Message> = {}) =>
  render(
    <MessageItem
      currentUserId="yo"
      message={{ ...message, ...props }}
      onEdit={vi.fn()}
      onLoadReactions={vi.fn()}
      onRemove={vi.fn()}
      onToggleReaction={vi.fn()}
      reactionDetail={{}}
    />,
  );

describe('MessageItem: links y vistas previas', () => {
  it('las URLs del texto son links que se abren en otra pestaña', () => {
    renderItem();
    const link = screen.getByRole('link', { name: 'https://github.com/discordia' });
    expect(link).toHaveAttribute('href', 'https://github.com/discordia');
    expect(link).toHaveAttribute('target', '_blank');
    expect(link.getAttribute('rel')).toContain('noopener');
    expect(screen.getByText(/está bueno/)).toBeInTheDocument();
  });

  it('sin embeds no muestra tarjetas', () => {
    renderItem();
    expect(screen.queryByRole('list', { name: 'Vistas previas de links' })).not.toBeInTheDocument();
  });

  it('muestra la tarjeta con sitio, título, descripción e imagen', () => {
    renderItem({
      embeds: [
        {
          type: 'link',
          url: 'https://github.com/discordia',
          siteName: 'GitHub',
          title: 'discordia',
          description: 'Mensajería por comunidades',
          image: { url: 'https://img.example.com/cover.png', width: 1200, height: 630 },
        },
      ],
    });
    const card = screen.getByRole('article', { name: 'Vista previa: discordia' });
    expect(within(card).getByText('GitHub')).toBeInTheDocument();
    expect(within(card).getByRole('link', { name: 'discordia' })).toHaveAttribute(
      'href',
      'https://github.com/discordia',
    );
    expect(within(card).getByText('Mensajería por comunidades')).toBeInTheDocument();
    const image = card.querySelector('img')!;
    expect(image).toHaveAttribute('src', 'https://img.example.com/cover.png');
    expect(image).toHaveAttribute('referrerpolicy', 'no-referrer');
  });

  it('una imagen que no carga no deja un hueco roto', () => {
    renderItem({
      embeds: [
        { type: 'link', url: 'https://a.com/', title: 'A', image: { url: 'https://a.com/x.png' } },
      ],
    });
    const card = screen.getByRole('article', { name: 'Vista previa: A' });
    fireEvent.error(card.querySelector('img')!);
    expect(card.querySelector('img')).toBeNull();
  });

  it('una URL que es una imagen se muestra como imagen', () => {
    renderItem({
      content: 'https://a.com/cat.png',
      embeds: [
        { type: 'image', url: 'https://a.com/cat.png', image: { url: 'https://a.com/cat.png' } },
      ],
    });
    expect(screen.getByRole('img', { name: 'Imagen del link' })).toHaveAttribute(
      'src',
      'https://a.com/cat.png',
    );
  });

  it('un mensaje borrado no muestra tarjetas', () => {
    renderItem({
      deleted: true,
      content: '',
      embeds: [{ type: 'link', url: 'https://a.com/', title: 'A' }],
    });
    expect(screen.queryByRole('article', { name: /Vista previa/ })).not.toBeInTheDocument();
  });
});
