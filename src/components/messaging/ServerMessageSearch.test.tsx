import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes, useNavigate, useParams } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { clearUserProfilesCache, messagesApi, serversApi, usersApi } from '@discordia/core';
import type { Channel } from '@discordia/core';

import { AppHeader } from '../../features/layout/AppHeader';
import { SearchPanelSlot } from '../../features/search/SearchPanelSlot';
import { ServerPage } from '../../pages/ServerPage';

vi.mock('../../hooks/useAppShell', () => ({
  useAppShell: () => ({
    servers: [
      { id: 'server-a', name: 'Facultad' },
      { id: 'server-b', name: 'Amigos' },
    ],
    channels: [{ id: 'channel-a', name: 'general', serverId: 'server-a', type: 'TEXT' }],
  }),
}));
vi.mock('../../features/chat/ChannelView', () => ({
  ChannelView: ({ serverId, channelId }: { serverId?: string; channelId: string }) => (
    <p data-server-id={serverId} data-channel-id={channelId}>
      Historial del canal
    </p>
  ),
}));

const result = {
  messageId: 'message-a',
  channelId: 'channel-a',
  authorId: 'author-a',
  content: 'La entrega es mañana',
  edited: false,
  createdAt: '2026-10-18T12:00:00Z',
};

function Header() {
  const { serverId } = useParams();
  return (
    <AppHeader
      channels={[]}
      icon="hash"
      mentionCount={0}
      onOpenOwnershipTransfers={() => {}}
      serverId={serverId}
      servers={[]}
      title="general"
    />
  );
}

function Workspace() {
  const navigate = useNavigate();
  return (
    <>
      <Header />
      <SearchPanelSlot channels={[{ id: 'channel-a', name: 'general' } as Channel]} />
      <button onClick={() => navigate('/servers/server-b')}>Ir a otro servidor</button>
      <ServerPage />
    </>
  );
}

function mount(entry = '/servers/server-a/channels/channel-a') {
  return render(
    <MemoryRouter initialEntries={[entry]}>
      <Routes>
        <Route path="/servers/:serverId" element={<Workspace />} />
        <Route path="/servers/:serverId/channels/:channelId" element={<Workspace />} />
        <Route path="/app" element={<Header />} />
      </Routes>
    </MemoryRouter>,
  );
}

beforeEach(() => {
  clearUserProfilesCache();
  vi.spyOn(messagesApi, 'search').mockResolvedValue({ items: [result], nextCursor: null });
  vi.spyOn(serversApi, 'listMembers').mockResolvedValue({
    data: [{ membershipId: 'membership', userId: 'author-a', joinedAt: '' }],
    nextCursor: null,
  });
  vi.spyOn(usersApi, 'getByIds').mockResolvedValue([
    { id: 'author-a', name: 'Ana', avatar_url: null },
  ]);
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  clearUserProfilesCache();
});

describe('message search from the top navigation', () => {
  it('uses the existing top search, shows channel results and closes back to the same channel', async () => {
    mount();
    expect(screen.getByText('Historial del canal')).toBeInTheDocument();
    expect(screen.getByText('Historial del canal')).toHaveAttribute('data-server-id', 'server-a');
    expect(screen.getByText('Historial del canal')).toHaveAttribute('data-channel-id', 'channel-a');
    expect(
      screen.queryByRole('button', { name: 'Buscar mensajes en este servidor' }),
    ).not.toBeInTheDocument();
    fireEvent.change(screen.getByRole('searchbox', { name: 'Buscar mensajes' }), {
      target: { value: ' entrega ' },
    });
    fireEvent.submit(screen.getByRole('search'));
    expect(await screen.findByText(result.content)).toBeInTheDocument();
    expect(messagesApi.search).toHaveBeenCalledWith(
      'server-a',
      { q: 'entrega', authorId: undefined, cursor: undefined },
      expect.any(AbortSignal),
    );
    expect(screen.getByText('en #general')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Ver mensaje' })).toHaveAttribute(
      'href',
      '/servers/server-a/channels/channel-a?messageId=message-a',
    );
    // El panel no tapa el canal: al cerrarlo, el historial sigue ahí.
    expect(screen.getByText('Historial del canal')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('link', { name: 'Cerrar búsqueda' }));
    await waitFor(() =>
      expect(screen.queryByRole('link', { name: 'Cerrar búsqueda' })).not.toBeInTheDocument(),
    );
    expect(screen.getByText('Historial del canal')).toHaveAttribute('data-server-id', 'server-a');
  });

  it('opens author-only search and combines that author with text submitted at the top', async () => {
    mount('/servers/server-a');
    fireEvent.click(screen.getByRole('button', { name: 'Buscar mensajes o filtrar por autor' }));
    fireEvent.click(screen.getByRole('button', { name: 'Elegir autor' }));
    const author = await screen.findByRole('button', { name: 'Ana' });
    expect(messagesApi.search).not.toHaveBeenCalled();
    fireEvent.click(author);
    fireEvent.click(screen.getByRole('button', { name: 'Aplicar filtro' }));
    await screen.findByText(result.content);
    expect(messagesApi.search).toHaveBeenLastCalledWith(
      'server-a',
      { q: undefined, authorId: 'author-a', cursor: undefined },
      expect.any(AbortSignal),
    );
    fireEvent.change(screen.getByRole('searchbox', { name: 'Buscar mensajes' }), {
      target: { value: 'entrega' },
    });
    fireEvent.submit(screen.getByRole('search'));
    await waitFor(() =>
      expect(messagesApi.search).toHaveBeenLastCalledWith(
        'server-a',
        { q: 'entrega', authorId: 'author-a', cursor: undefined },
        expect.any(AbortSignal),
      ),
    );
  });

  it('shows no results for a completed top-bar search', async () => {
    vi.mocked(messagesApi.search).mockResolvedValue({ items: [], nextCursor: null });
    mount('/servers/server-a?search=messages&q=inexistente');
    expect(await screen.findByText('No se encontraron mensajes.')).toBeInTheDocument();
  });

  it('clears the query and results on switching servers, and searches only the new server', async () => {
    mount('/servers/server-a?search=messages&q=entrega');
    await screen.findByText(result.content);
    fireEvent.click(screen.getByRole('button', { name: 'Ir a otro servidor' }));
    await waitFor(() => expect(screen.queryByText(result.content)).not.toBeInTheDocument());
    expect(screen.getByRole('searchbox', { name: 'Buscar mensajes' })).toHaveValue('');
    fireEvent.change(screen.getByRole('searchbox', { name: 'Buscar mensajes' }), {
      target: { value: 'nuevo' },
    });
    fireEvent.submit(screen.getByRole('search'));
    await waitFor(() =>
      expect(messagesApi.search).toHaveBeenLastCalledWith(
        'server-b',
        { q: 'nuevo', authorId: undefined, cursor: undefined },
        expect.any(AbortSignal),
      ),
    );
  });

  it('requires choosing a server from the home screen', () => {
    mount('/app');
    // Sin servidor no hay búsqueda de mensajes en la cabecera.
    expect(screen.queryByRole('searchbox', { name: 'Buscar mensajes' })).not.toBeInTheDocument();
    expect(messagesApi.search).not.toHaveBeenCalled();
  });
});
