import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import type { Message, MessageReply } from '@discordia/core';

import { ReplyPreview } from './ReplyPreview';

const ANA = 'aaaaaaaa-0000-4000-8000-000000000002';

const reply = (overrides: Partial<MessageReply> = {}): MessageReply => ({
  messageId: 'original',
  authorId: ANA,
  content: '',
  mentions: [],
  deleted: false,
  ...overrides,
});

const original = (overrides: Partial<Message> = {}): Message => ({
  messageId: 'original',
  channelId: 'c',
  authorId: ANA,
  content: '',
  mentions: [],
  edited: false,
  deleted: false,
  createdAt: '2026-11-23T12:00:00.000Z',
  reactionsCount: 0,
  ...overrides,
});

const gif = {
  kind: 'gif' as const,
  url: 'https://media2.giphy.com/media/abc/giphy.mp4',
  name: 'Gato',
  contentType: 'video/mp4',
  sizeBytes: 1,
};
const file = (name: string) => ({
  url: `http://storage/discordia-media/attachment/${name}`,
  name,
  contentType: 'image/png',
  sizeBytes: 1,
});

const profiles = { [ANA]: { id: ANA, name: 'Ana' } } as never;

describe('ReplyPreview con un original sin texto', () => {
  it('responder a un GIF muestra "GIF"', () => {
    render(
      <ReplyPreview
        currentUserId={null}
        original={original({ attachments: [gif] })}
        profiles={profiles}
        reply={reply()}
      />,
    );

    expect(screen.getByText('@Ana')).toBeInTheDocument();
    expect(screen.getByText('GIF')).toHaveClass('italic');
  });

  it('responder a archivos sueltos dice cuántos', () => {
    const { rerender } = render(
      <ReplyPreview
        currentUserId={null}
        original={original({ attachments: [file('a.png')] })}
        profiles={profiles}
        reply={reply()}
      />,
    );
    expect(screen.getByText('Archivo adjunto')).toBeInTheDocument();

    rerender(
      <ReplyPreview
        currentUserId={null}
        original={original({ attachments: [file('a.png'), file('b.png')] })}
        profiles={profiles}
        reply={reply()}
      />,
    );
    expect(screen.getByText('Archivos adjuntos')).toBeInTheDocument();
  });

  it('sin el original cargado (solo la cita del backend) dice "Archivo adjunto"', () => {
    render(<ReplyPreview currentUserId={null} profiles={profiles} reply={reply()} />);

    expect(screen.getByText('Archivo adjunto')).toBeInTheDocument();
  });

  it('con texto muestra el extracto, y si se borró lo dice', () => {
    const { rerender } = render(
      <ReplyPreview
        currentUserId={null}
        original={original({ content: 'mirá esto', attachments: [gif] })}
        profiles={profiles}
        reply={reply()}
      />,
    );
    expect(screen.getByText('mirá esto')).not.toHaveClass('italic');

    rerender(
      <ReplyPreview
        currentUserId={null}
        original={original({ deleted: true })}
        profiles={profiles}
        reply={reply()}
      />,
    );
    expect(screen.getByText('Mensaje original eliminado')).toBeInTheDocument();
    expect(screen.queryByText('Archivo adjunto')).not.toBeInTheDocument();
  });
});
