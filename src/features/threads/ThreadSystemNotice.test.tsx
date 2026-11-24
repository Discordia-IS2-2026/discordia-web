import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { ThreadSystemNotice } from './ThreadSystemNotice';

const actor = { id: 'ana', name: 'Ana', avatar_url: null };
const base = { id: 'e', actorId: 'ana', createdAt: '2026-11-05T10:00:00.000Z' };

describe('ThreadSystemNotice: resoluciones', () => {
  it('avisa cuando el hilo se resuelve y cuando se reabre', () => {
    const { rerender } = render(
      <ThreadSystemNotice actor={actor} event={{ ...base, kind: 'thread-resolved' }} />,
    );
    expect(screen.getByRole('status')).toHaveTextContent('Ana marcó el hilo como resuelto.');

    rerender(<ThreadSystemNotice actor={actor} event={{ ...base, kind: 'thread-reopened' }} />);
    expect(screen.getByRole('status')).toHaveTextContent('Ana reabrió el hilo.');
  });

  it('el aviso de respuesta destacada salta al mensaje', async () => {
    const onJump = vi.fn();
    render(
      <ThreadSystemNotice
        actor={actor}
        event={{ ...base, kind: 'thread-answer-accepted', messageId: 'answer' }}
        onJump={onJump}
      />,
    );
    expect(screen.getByRole('status')).toHaveTextContent('Ana destacó una respuesta.');
    await userEvent.click(screen.getByRole('button', { name: 'una respuesta' }));
    expect(onJump).toHaveBeenCalledWith('answer');
  });
});
