import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { MockInstance } from 'vitest';
import {
  ApiError,
  clearUserProfilesCache,
  messagesApi,
  serversApi,
  usersApi,
} from '@discordia/core';
import type { MessageSearchPage } from '@discordia/core';
import { SearchPanel as MessageSearchPanel } from './SearchPanel';

const SERVER = 'server-a';
const AUTHOR = 'author-a';
const result = {
  messageId: 'message-a',
  channelId: 'channel-a',
  authorId: AUTHOR,
  content: 'La entrega es mañana',
  edited: false,
  createdAt: '2026-10-16T12:00:00Z',
};
const page = { items: [result], nextCursor: null };
const panel = (serverId = SERVER) => (
  <MemoryRouter>
    <MessageSearchPanel serverId={serverId} channels={[]} />
  </MemoryRouter>
);
let search: MockInstance<typeof messagesApi.search>;

beforeEach(() => {
  clearUserProfilesCache();
  search = vi.spyOn(messagesApi, 'search').mockResolvedValue(page);
  vi.spyOn(serversApi, 'listMembers').mockResolvedValue({
    data: [{ membershipId: 'membership', userId: AUTHOR, joinedAt: '' }],
    nextCursor: null,
  });
  vi.spyOn(usersApi, 'getByIds').mockResolvedValue([{ id: AUTHOR, name: 'Ana', avatar_url: null }]);
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  clearUserProfilesCache();
});

describe('Web server message search', () => {
  it('shows member photos and initials, filters authors by name and clears the selection', async () => {
    vi.mocked(serversApi.listMembers).mockResolvedValue({
      data: [AUTHOR, 'author-b'].map((userId) => ({ membershipId: userId, userId, joinedAt: '' })),
      nextCursor: null,
    });
    vi.mocked(usersApi.getByIds).mockResolvedValue([
      { id: AUTHOR, name: 'Ana', avatar_url: 'https://example.com/ana.png' },
      { id: 'author-b', name: 'Bruno', avatar_url: null },
    ]);
    render(panel());
    fireEvent.click(screen.getByRole('button', { name: 'Elegir autor' }));
    const popup = screen.getByRole('dialog', { name: 'Filtrar por autor' });
    const ana = await within(popup).findByRole('button', { name: 'Ana' });
    expect(within(ana).getByAltText('')).toHaveAttribute('src', 'https://example.com/ana.png');
    expect(
      within(within(popup).getByRole('button', { name: 'Bruno' })).getByText('B'),
    ).toBeInTheDocument();
    fireEvent.change(within(popup).getByRole('searchbox', { name: 'Buscar autor' }), {
      target: { value: 'ANA' },
    });
    expect(within(popup).queryByRole('button', { name: 'Bruno' })).not.toBeInTheDocument();
    fireEvent.click(ana);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(
      within(screen.getByRole('button', { name: 'Elegir autor' })).getByText('Ana'),
    ).toBeInTheDocument();
    expect(search).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Elegir autor' }));
    fireEvent.click(
      within(screen.getByRole('dialog')).getByRole('button', { name: 'Todos los autores' }),
    );
    expect(screen.getByRole('button', { name: 'Aplicar filtro' })).toBeDisabled();
  });

  it('falls back to an initial on image failure and closes the author list with Escape or an outside click', async () => {
    vi.mocked(usersApi.getByIds).mockResolvedValue([
      { id: AUTHOR, name: 'Ana', avatar_url: 'https://example.com/ana.png' },
    ]);
    render(panel());
    const trigger = screen.getByRole('button', { name: 'Elegir autor' });
    fireEvent.click(trigger);
    const popup = screen.getByRole('dialog');
    const ana = await within(popup).findByRole('button', { name: 'Ana' });
    fireEvent.error(within(ana).getByAltText(''));
    expect(within(ana).getByText('A')).toBeInTheDocument();
    fireEvent.keyDown(within(popup).getByRole('searchbox'), { key: 'Escape' });
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(trigger).toHaveFocus();
    fireEvent.click(trigger);
    fireEvent.pointerDown(document.body);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('clears earlier results if access is revoked during pagination', async () => {
    search
      .mockResolvedValueOnce({ ...page, nextCursor: 'next' })
      .mockRejectedValueOnce(new ApiError('Ya no tenés acceso al servidor.', 403, null));
    render(panel());
    fireEvent.change(screen.getByLabelText('Texto a buscar'), { target: { value: 'entrega' } });
    fireEvent.click(screen.getByRole('button', { name: 'Aplicar filtro' }));
    await screen.findByText(result.content);
    fireEvent.click(screen.getByRole('button', { name: 'Cargar más resultados' }));
    await screen.findByRole('alert');
    expect(screen.queryByText(result.content)).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Cargar más resultados' })).not.toBeInTheDocument();
  });
  it('submits text and renders the message, author and channel link', async () => {
    render(panel());
    fireEvent.change(screen.getByLabelText('Texto a buscar'), {
      target: { value: ' entrega ' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Aplicar filtro' }));
    expect(await screen.findByText(result.content)).toBeInTheDocument();
    expect(search).toHaveBeenCalledWith(
      SERVER,
      { q: 'entrega', authorId: undefined, cursor: undefined },
      expect.any(AbortSignal),
    );
    expect(await within(screen.getByRole('list')).findByText('Ana')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Ver mensaje' })).toHaveAttribute(
      'href',
      '/servers/server-a/channels/channel-a?messageId=message-a',
    );
  });
  it('supports author-only and combined filters with real member names', async () => {
    render(panel());
    fireEvent.click(screen.getByRole('button', { name: 'Elegir autor' }));
    fireEvent.click(
      await within(screen.getByRole('dialog', { name: 'Filtrar por autor' })).findByRole('button', {
        name: 'Ana',
      }),
    );
    fireEvent.click(screen.getByRole('button', { name: 'Aplicar filtro' }));
    await waitFor(() =>
      expect(search).toHaveBeenCalledWith(
        SERVER,
        { q: undefined, authorId: AUTHOR, cursor: undefined },
        expect.any(AbortSignal),
      ),
    );
    fireEvent.change(screen.getByLabelText('Texto a buscar'), { target: { value: 'entrega' } });
    fireEvent.click(screen.getByRole('button', { name: 'Aplicar filtro' }));
    await waitFor(() =>
      expect(search).toHaveBeenLastCalledWith(
        SERVER,
        { q: 'entrega', authorId: AUTHOR, cursor: undefined },
        expect.any(AbortSignal),
      ),
    );
  });
  it('shows a normal empty state only after an executed search', async () => {
    search.mockResolvedValue({ items: [], nextCursor: null });
    render(panel());
    expect(screen.queryByText('No se encontraron mensajes.')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Aplicar filtro' })).toBeDisabled();
    fireEvent.change(screen.getByLabelText('Texto a buscar'), {
      target: { value: 'inexistente' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Aplicar filtro' }));
    expect(await screen.findByText('No se encontraron mensajes.')).toBeInTheDocument();
  });
  it('follows empty continuation pages before showing results', async () => {
    search.mockResolvedValueOnce({ items: [], nextCursor: 'continue' }).mockResolvedValueOnce(page);
    render(panel());
    fireEvent.change(screen.getByLabelText('Texto a buscar'), { target: { value: 'entrega' } });
    fireEvent.click(screen.getByRole('button', { name: 'Aplicar filtro' }));
    expect(await screen.findByText(result.content)).toBeInTheDocument();
    expect(search).toHaveBeenCalledTimes(2);
    expect(search.mock.calls[1]![1].cursor).toBe('continue');
    expect(screen.queryByText('No se encontraron mensajes.')).not.toBeInTheDocument();
  });
  it('keeps original submitted filters on pagination, retains results on failure and retries', async () => {
    search
      .mockResolvedValueOnce({ ...page, nextCursor: 'next' })
      .mockRejectedValueOnce(new Error('No se pudo continuar'))
      .mockResolvedValueOnce({
        items: [{ ...result, messageId: 'message-b', content: 'Otra entrega' }],
        nextCursor: null,
      });
    render(panel());
    fireEvent.change(screen.getByLabelText('Texto a buscar'), { target: { value: 'entrega' } });
    fireEvent.click(screen.getByRole('button', { name: 'Aplicar filtro' }));
    await screen.findByText(result.content);
    fireEvent.change(screen.getByLabelText('Texto a buscar'), {
      target: { value: 'otro borrador' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Cargar más resultados' }));
    expect(await screen.findByRole('alert')).toBeInTheDocument();
    expect(screen.getByText(result.content)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Reintentar' }));
    expect(await screen.findByText('Otra entrega')).toBeInTheDocument();
    expect(search.mock.calls[2]![1]).toMatchObject({ q: 'entrega', cursor: 'next' });
  });
  it('ignores late responses after a new search or a server change', async () => {
    let resolveOld!: (page: MessageSearchPage) => void;
    search
      .mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            resolveOld = resolve;
          }),
      )
      .mockResolvedValueOnce({ items: [], nextCursor: null });
    const view = render(panel());
    fireEvent.change(screen.getByLabelText('Texto a buscar'), { target: { value: 'primera' } });
    fireEvent.click(screen.getByRole('button', { name: 'Aplicar filtro' }));
    fireEvent.change(screen.getByLabelText('Texto a buscar'), { target: { value: 'segunda' } });
    fireEvent.click(screen.getByRole('button', { name: 'Aplicar filtro' }));
    await screen.findByText('No se encontraron mensajes.');
    await act(async () => resolveOld(page));
    expect(screen.queryByText(result.content)).not.toBeInTheDocument();
    await act(async () => {
      view.rerender(panel('server-b'));
    });
    expect(screen.queryByText('No se encontraron mensajes.')).not.toBeInTheDocument();
  });
  it('shows a dependency error with retry instead of the empty state', async () => {
    search.mockRejectedValueOnce(new Error('Servicio no disponible')).mockResolvedValueOnce(page);
    render(panel());
    fireEvent.change(screen.getByLabelText('Texto a buscar'), { target: { value: 'entrega' } });
    fireEvent.click(screen.getByRole('button', { name: 'Aplicar filtro' }));
    await screen.findByRole('alert');
    expect(screen.queryByText('No se encontraron mensajes.')).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Reintentar' }));
    expect(await screen.findByText(result.content)).toBeInTheDocument();
  });
});
