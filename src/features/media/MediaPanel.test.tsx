import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { MockInstance } from 'vitest';
import { ApiError, clearUserProfilesCache, messagesApi, usersApi } from '@discordia/core';
import type { Channel, ServerMediaItem } from '@discordia/core';

import { MediaPanelSlot } from './MediaPanelSlot';

const SERVER = 'server-a';
const AUTHOR = 'author-a';
const channels = [{ id: 'channel-a', name: 'general' }] as Channel[];
const item = (name: string, contentType: string, messageId = `msg-${name}`): ServerMediaItem => ({
  messageId,
  channelId: 'channel-a',
  authorId: AUTHOR,
  createdAt: '2026-11-20T12:00:00Z',
  attachment: { url: `http://media/attachment/${name}`, name, contentType, sizeBytes: 2048 },
});

function Location() {
  const location = useLocation();
  return <output data-testid="location">{`${location.pathname}${location.search}`}</output>;
}
const renderAt = (search: string) =>
  render(
    <MemoryRouter initialEntries={[`/servers/${SERVER}/channels/channel-a${search}`]}>
      <Routes>
        <Route
          element={
            <>
              <MediaPanelSlot channels={channels} serverId={SERVER} />
              <Location />
            </>
          }
          path="/servers/:serverId/channels/:channelId"
        />
      </Routes>
    </MemoryRouter>,
  );

let list: MockInstance<typeof messagesApi.listServerMedia>;
beforeEach(() => {
  clearUserProfilesCache();
  list = vi.spyOn(messagesApi, 'listServerMedia').mockImplementation(async (_server, { kind }) => ({
    items:
      kind === 'image'
        ? [item('foto.png', 'image/png'), item('otra.jpg', 'image/jpeg')]
        : kind === 'video'
          ? [item('clip.mp4', 'video/mp4')]
          : [item('tp.pdf', 'application/pdf')],
    nextCursor: null,
  }));
  vi.spyOn(usersApi, 'getByIds').mockResolvedValue([{ id: AUTHOR, name: 'Ana', avatar_url: null }]);
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  clearUserProfilesCache();
});

describe('Galería multimedia del servidor', () => {
  it('no se muestra sin ?media o con una pestaña inválida', () => {
    renderAt('');
    expect(screen.queryByRole('complementary')).toBeNull();
    cleanup();
    renderAt('?media=gif');
    expect(screen.queryByRole('complementary')).toBeNull();
    expect(list).not.toHaveBeenCalled();
  });

  it('muestra las imágenes en grilla y las abre en el visor con quién la mandó', async () => {
    renderAt('?media=image');

    const panel = screen.getByRole('complementary', { name: 'Archivos multimedia del servidor' });
    const tile = await within(panel).findByRole('button', { name: 'Ver foto.png, de Ana' });
    expect(within(panel).getAllByRole('listitem')).toHaveLength(2);
    expect(within(panel).getByRole('tab', { name: 'Imágenes' })).toHaveAttribute('aria-selected', 'true');
    expect(list).toHaveBeenCalledWith(SERVER, { kind: 'image', cursor: undefined }, expect.any(AbortSignal));

    fireEvent.click(tile);
    const viewer = await screen.findByRole('dialog');
    expect(within(viewer).getByText('Ana')).toBeTruthy();
    expect(within(viewer).getByRole('img', { name: 'foto.png' })).toBeTruthy();
  });

  it('cambiar de pestaña queda en la URL y carga los videos sin precargarlos', async () => {
    renderAt('?media=image');
    await screen.findByRole('button', { name: 'Ver foto.png, de Ana' });

    fireEvent.click(screen.getByRole('tab', { name: 'Videos' }));

    expect(screen.getByTestId('location').textContent).toBe(
      `/servers/${SERVER}/channels/channel-a?media=video`,
    );
    const play = await screen.findByRole('button', { name: 'Reproducir clip.mp4' });
    expect(document.querySelector('aside video')).toBeNull();

    fireEvent.click(play);
    const dialog = await screen.findByRole('dialog', { name: 'clip.mp4' });
    expect(dialog.querySelector('video')?.getAttribute('src')).toBe('http://media/attachment/clip.mp4');
  });

  it('los archivos muestran autor, canal, descarga y el link al mensaje', async () => {
    renderAt('?media=file');

    const row = (await screen.findByText('tp.pdf')).closest('li')!;
    // El nombre llega después (perfiles en lote): se espera.
    expect(await within(row).findByText(/Ana · #general/)).toBeTruthy();
    expect(within(row).getByText('2 KB')).toBeTruthy();
    expect(within(row).getByRole('link', { name: 'Descargar tp.pdf' })).toBeTruthy();
    expect(within(row).getByRole('link', { name: 'Ver el mensaje de tp.pdf' })).toHaveAttribute(
      'href',
      `/servers/${SERVER}/channels/channel-a?messageId=msg-tp.pdf`,
    );
  });

  it('vacío: avisa según la pestaña', async () => {
    list.mockResolvedValue({ items: [], nextCursor: null });
    renderAt('?media=video');
    expect(await screen.findByText('Todavía no se mandaron videos.')).toBeTruthy();
  });

  it('pagina con "Cargar más"', async () => {
    list
      .mockResolvedValueOnce({ items: [item('a.png', 'image/png')], nextCursor: 'c1' })
      .mockResolvedValueOnce({ items: [item('b.png', 'image/png')], nextCursor: null });
    renderAt('?media=image');

    fireEvent.click(await screen.findByRole('button', { name: 'Cargar más' }));

    await screen.findByRole('button', { name: 'Ver b.png, de Ana' });
    expect(screen.getAllByRole('listitem')).toHaveLength(2);
    expect(list.mock.calls[1]![1]).toEqual({ kind: 'image', cursor: 'c1' });
    expect(screen.queryByRole('button', { name: 'Cargar más' })).toBeNull();
  });

  it('un error se puede reintentar', async () => {
    list.mockRejectedValueOnce(new ApiError('caído', 503, null));
    renderAt('?media=file');

    const alert = await screen.findByRole('alert');
    fireEvent.click(within(alert).getByRole('button', { name: 'Reintentar' }));

    await waitFor(() => expect(screen.queryByRole('alert')).toBeNull());
    expect(await screen.findByText('tp.pdf')).toBeTruthy();
  });

  it('la X cierra el panel', async () => {
    renderAt('?media=image');
    fireEvent.click(screen.getByRole('link', { name: 'Cerrar archivos multimedia' }));
    expect(screen.getByTestId('location').textContent).toBe(`/servers/${SERVER}/channels/channel-a`);
    await waitFor(() => expect(screen.queryByRole('complementary')).toBeNull());
  });
});
