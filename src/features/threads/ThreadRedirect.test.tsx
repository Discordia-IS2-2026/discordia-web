import { cleanup, render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { ApiError, clearThreadCache, serversApi } from '@discordia/core';
import type { ThreadChannel } from '@discordia/core';

import { ThreadRedirect } from './ThreadRedirect';

function Location() {
  const location = useLocation();
  return <span data-testid="location">{location.pathname + location.search}</span>;
}

const renderAt = (messageId?: string) =>
  render(
    <MemoryRouter initialEntries={['/servers/s1/channels/t1']}>
      <Routes>
        <Route
          path="/servers/s1/channels/t1"
          element={<ThreadRedirect channelId="t1" messageId={messageId} serverId="s1" />}
        />
        <Route path="*" element={<Location />} />
      </Routes>
    </MemoryRouter>,
  );

beforeEach(() => clearThreadCache());
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe('ThreadRedirect', () => {
  it('a thread opens its parent channel with the thread and the message', async () => {
    vi.spyOn(serversApi, 'getThread').mockResolvedValue({
      id: 't1',
      parentChannelId: 'c1',
      name: 'Plan',
    } as ThreadChannel);
    renderAt('m1');
    expect(screen.getByRole('status')).toHaveTextContent('Abriendo');
    expect(await screen.findByTestId('location')).toHaveTextContent(
      '/servers/s1/channels/c1?thread=t1&threadMessage=m1',
    );
  });

  it('without a message, just the thread', async () => {
    vi.spyOn(serversApi, 'getThread').mockResolvedValue({
      id: 't1',
      parentChannelId: 'c1',
      name: 'Plan',
    } as ThreadChannel);
    renderAt();
    expect(await screen.findByTestId('location')).toHaveTextContent(
      '/servers/s1/channels/c1?thread=t1',
    );
  });

  it('not a thread (or it no longer exists): to the server, as before', async () => {
    vi.spyOn(serversApi, 'getThread').mockRejectedValue(new ApiError('not found', 404, null));
    renderAt('m1');
    expect(await screen.findByTestId('location')).toHaveTextContent(/^\/servers\/s1$/);
  });
});
