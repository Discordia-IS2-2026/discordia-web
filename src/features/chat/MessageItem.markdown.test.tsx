import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { MessageItem } from './MessageItem';
import type { Message } from '@discordia/core';

const USER = '11111111-1111-4111-8111-111111111111';

const message: Message = {
  messageId: 'msg-1',
  channelId: 'channel-1',
  authorId: 'otra',
  content: '',
  mentions: [],
  edited: false,
  deleted: false,
  createdAt: '2026-11-24T10:00:00Z',
  reactionsCount: 0,
};

const renderContent = (content: string, props: Partial<Message> = {}) =>
  render(
    <MessageItem
      currentUserId="yo"
      message={{ ...message, content, ...props }}
      onEdit={vi.fn()}
      onLoadReactions={vi.fn()}
      onRemove={vi.fn()}
      onToggleReaction={vi.fn()}
      reactionDetail={{}}
    />,
  );

describe('MessageItem: markdown', () => {
  it('negrita, cursiva, tachado y código en línea', () => {
    const { container } = renderContent('**fuerte** *suave* ~~viejo~~ `x = 1`');
    expect(container.querySelector('strong')).toHaveTextContent('fuerte');
    expect(container.querySelector('em')).toHaveTextContent('suave');
    expect(container.querySelector('s')).toHaveTextContent('viejo');
    expect(container.querySelector('code')).toHaveTextContent('x = 1');
    expect(screen.queryByText(/\*\*/)).not.toBeInTheDocument();
  });

  it('bloque de código con resaltado según el lenguaje', () => {
    const { container } = renderContent('```python\ndef hola():\n    return "**no**"\n```');
    const pre = container.querySelector('pre');
    expect(pre).toHaveAttribute('data-language', 'python');
    expect(pre).toHaveTextContent('def hola(): return "**no**"');
    expect(container.querySelector('strong')).not.toBeInTheDocument();
    expect(screen.getByText('def')).toHaveClass('text-premium-400');
    expect(screen.getByText('"**no**"')).toHaveClass('text-success-300');
  });

  it('las citas se muestran como blockquote', () => {
    const { container } = renderContent('> esto dijo\nyo respondo');
    expect(container.querySelector('blockquote')).toHaveTextContent('esto dijo');
    expect(container.querySelector('blockquote')).not.toHaveTextContent('yo respondo');
  });

  it('el spoiler está tapado hasta que se hace clic', () => {
    const { container } = renderContent('el final: ||muere||');
    const spoiler = screen.getByRole('button', { name: 'Spoiler: hacé clic para verlo' });
    expect(container.querySelector('[data-spoiler="hidden"]')).toBe(spoiler);
    fireEvent.click(spoiler);
    expect(container.querySelector('[data-spoiler="revealed"]')).toHaveTextContent('muere');
    expect(screen.queryByRole('button', { name: /Spoiler/ })).not.toBeInTheDocument();
  });

  it('menciones y links siguen andando adentro del formato', () => {
    renderContent(`**hola <@${USER}>** mirá _https://x.com/a_b_`, { mentions: [USER] });
    expect(screen.getByRole('link', { name: 'https://x.com/a_b' })).toHaveAttribute(
      'href',
      'https://x.com/a_b',
    );
    expect(document.querySelector('strong [data-mention="user"]')).toBeInTheDocument();
  });
});
