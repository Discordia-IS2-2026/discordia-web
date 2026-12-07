import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { clearThreadCache, serversApi } from '@discordia/core';
import type { MentionNotification, ThreadChannel, VisibleChannel } from '@discordia/core';
import { MentionToaster } from './MentionToaster';

const mention: MentionNotification = {
  serverId: 'server-1',
  channelId: 'channel-1',
  messageId: 'msg-1',
  authorId: 'aaaaaaaa-1111-2222-3333-444444444444',
  createdAt: '2026-10-16T10:00:00.000Z',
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

  it('muestra los mensajes de canales con nivel Todos aparte de las menciones', async () => {
    const user = userEvent.setup();
    const onDismissMessage = vi.fn();
    render(
      <MemoryRouter>
        <MentionToaster
          mentions={[]}
          onDismiss={vi.fn()}
          messages={[{ ...mention, messageId: 'msg-2' }]}
          onDismissMessage={onDismissMessage}
        />
      </MemoryRouter>,
    );

    expect(screen.getByText('Mensaje nuevo')).toBeInTheDocument();
    expect(screen.queryByText('Te mencionaron')).not.toBeInTheDocument();
    await user.click(screen.getByLabelText('Descartar notificación'));

    expect(onDismissMessage).toHaveBeenCalledWith('msg-2');
  });
});

describe('MentionToaster: mentions in threads', () => {
  const parent = {
    id: 'c1',
    serverId: 'server-1',
    name: 'general',
    type: 'TEXT',
  } as VisibleChannel;
  const thread = {
    id: 'thread-1',
    serverId: 'server-1',
    name: 'Plan',
    type: 'THREAD',
    parentChannelId: 'c1',
  } as ThreadChannel;

  beforeEach(() => {
    clearThreadCache();
    vi.spyOn(serversApi, 'listChannels').mockResolvedValue([parent]);
    vi.spyOn(serversApi, 'getThread').mockResolvedValue(thread);
  });
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  function Location() {
    const location = useLocation();
    return <span data-testid="location">{location.pathname + location.search}</span>;
  }

  it('says "Hilo · #padre" and opens the parent with the thread and the message', async () => {
    const user = userEvent.setup();
    render(
      <MemoryRouter>
        <Routes>
          <Route
            path="*"
            element={
              <>
                <MentionToaster
                  mentions={[{ ...mention, channelId: 'thread-1' }]}
                  onDismiss={vi.fn()}
                />
                <Location />
              </>
            }
          />
        </Routes>
      </MemoryRouter>,
    );

    expect(await screen.findByText(/te mencionó en Plan · #general\./)).toBeInTheDocument();
    await user.click(screen.getByText('Te mencionaron'));
    expect(screen.getByTestId('location')).toHaveTextContent(
      '/servers/server-1/channels/c1?thread=thread-1&threadMessage=msg-1',
    );
  });
});
