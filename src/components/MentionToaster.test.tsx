import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';

import { MentionToaster } from './MentionToaster';
import type { MentionNotification } from '@discordia/core';

const mention: MentionNotification = {
  serverId: 'server-1',
  channelId: 'channel-1',
  messageId: 'msg-1',
  authorId: 'aaaaaaaa-1111-2222-3333-444444444444',
  receivedAt: '2026-10-16T10:00:00.000Z',
};

describe('MentionToaster', () => {
  it('no renderiza nada sin menciones', () => {
    const { container } = render(
      <MemoryRouter>
        <MentionToaster mentions={[]} onDismiss={vi.fn()} />
      </MemoryRouter>,
    );

    expect(container).toBeEmptyDOMElement();
  });

  it('muestra el aviso y lo descarta', async () => {
    const user = userEvent.setup();
    const onDismiss = vi.fn();
    render(
      <MemoryRouter>
        <MentionToaster mentions={[mention]} onDismiss={onDismiss} />
      </MemoryRouter>,
    );

    expect(screen.getByText('Te mencionaron')).toBeInTheDocument();
    await user.click(screen.getByLabelText('Descartar notificación'));

    expect(onDismiss).toHaveBeenCalledWith('msg-1');
  });
});
