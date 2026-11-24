import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { ApiError, mediaApi, serversApi } from '@discordia/core';
import type { ServerEmoji, ServerEmojiList } from '@discordia/core';

import { toCustomEmojis } from '../../features/premium/customEmojis';
import type { CustomEmojiPickerOptions } from '../../features/premium/customEmojis';
import { ServerEmojiPanel } from './ServerEmojiPanel';

const ID = (n: number) => `00000000-0000-4000-8000-00000000000${n}`;
const emoji = (n: number, serverId: string, name: string, animated = false): ServerEmoji => ({
  id: ID(n),
  serverId,
  name,
  url: `http://media/emoji/${n}.png`,
  animated,
  createdBy: 'owner',
  createdAt: '2026-11-23T00:00:00.000Z',
});
const servers = [
  { id: 's1', name: 'Night Coders' },
  { id: 's2', name: 'Juegos' },
];
const png = (name = 'Party Blob.png', size = 1024, type = 'image/png') =>
  new File([new Uint8Array(size)], name, { type });

function setup({
  canManage = false,
  isPremium = false,
  capacity = 50,
  own = [emoji(1, 's1', 'gg'), emoji(2, 's1', 'dance', true)],
}: { canManage?: boolean; isPremium?: boolean; capacity?: number; own?: ServerEmoji[] } = {}) {
  const lists: ServerEmojiList[] = [
    { serverId: 's1', emojis: own, capacity, canManage },
    { serverId: 's2', emojis: [emoji(3, 's2', 'rocket')], capacity: 50, canManage: false },
  ];
  const custom: CustomEmojiPickerOptions = {
    emojis: toCustomEmojis(lists, servers, 's1'),
    currentServerId: 's1',
    isPremium,
    onLocked: vi.fn(),
    currentList: lists[0],
  };
  const onSelect = vi.fn();
  const onClose = vi.fn();
  render(<ServerEmojiPanel custom={custom} onClose={onClose} onSelect={onSelect} />);
  return { custom, onSelect, onClose, user: userEvent.setup({ applyAccept: false }) };
}

beforeEach(() => {
  vi.stubGlobal(
    'URL',
    Object.assign(URL, { createObjectURL: () => 'blob:preview', revokeObjectURL: () => {} }),
  );
});
afterEach(() => vi.restoreAllMocks());

describe('panel de emojis del servidor (botón al lado de GIF)', () => {
  it('un miembro común inserta un emoji del servidor y no ve cargar ni eliminar (CA4)', async () => {
    const { onSelect, user } = setup();
    expect(screen.queryByRole('button', { name: 'Cargar' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Eliminar' })).toBeNull();
    await user.click(screen.getByRole('option', { name: ':gg:' }));
    expect(onSelect).toHaveBeenCalledWith(`<:gg:${ID(1)}>`);
  });

  it('sin Premium, los de otros servidores se ven con candado y abren Premium', async () => {
    const { custom, onSelect, onClose, user } = setup();
    const others = screen.getByRole('listbox', { name: 'Emojis de otros servidores' });
    await user.click(within(others).getByRole('option', { name: ':rocket:, requiere Premium' }));
    expect(custom.onLocked).toHaveBeenCalledOnce();
    expect(onClose).toHaveBeenCalledOnce();
    // Los animados del propio servidor se usan sin Premium.
    expect(screen.getByRole('option', { name: ':dance: (animado)' })).toBeInTheDocument();
    expect(onSelect).not.toHaveBeenCalled();
  });

  it('con Premium se pueden usar los de otros servidores', async () => {
    const { onSelect, user } = setup({ isPremium: true });
    await user.click(screen.getByRole('option', { name: ':rocket:' }));
    expect(onSelect).toHaveBeenCalledWith(`<:rocket:${ID(3)}>`);
  });

  it('CA1: con permiso carga un PNG desde el panel', async () => {
    vi.spyOn(mediaApi, 'presign').mockResolvedValue({
      upload_url: 'http://minio/put',
      public_url: 'http://media/emoji/k.png',
      object_key: 'emoji/k.png',
      expires_in_seconds: 300,
    });
    vi.spyOn(mediaApi, 'uploadToPresignedUrl').mockResolvedValue();
    const create = vi
      .spyOn(serversApi, 'createEmoji')
      .mockResolvedValue(emoji(4, 's1', 'Party_Blob'));
    const { user } = setup({ canManage: true });

    expect(screen.getByText('2 de 50')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Cargar' }));
    await user.upload(screen.getByTestId('emoji-file-input'), png());
    expect(screen.getByLabelText('Nombre del emoji')).toHaveValue('Party_Blob');
    await user.click(screen.getByRole('button', { name: 'Cargar emoji' }));
    await waitFor(() => expect(create).toHaveBeenCalledWith('s1', 'Party_Blob', 'emoji/k.png'));
    expect(await screen.findByText(/ya está disponible/)).toBeInTheDocument();
  });

  it('CA2: rechaza formato, tamaño y nombre repetido sin subir nada', async () => {
    const presign = vi.spyOn(mediaApi, 'presign');
    const { user } = setup({ canManage: true });
    await user.click(screen.getByRole('button', { name: 'Cargar' }));
    await user.upload(screen.getByTestId('emoji-file-input'), png('foto.jpg', 10, 'image/jpeg'));
    expect(screen.getByRole('alert')).toHaveTextContent('PNG, WebP o GIF');
    await user.upload(screen.getByTestId('emoji-file-input'), png('big.png', 5 * 1024 * 1024 + 1));
    expect(screen.getByRole('alert')).toHaveTextContent('5 MB');
    await user.upload(screen.getByTestId('emoji-file-input'), png('GG.png'));
    await user.click(screen.getByRole('button', { name: 'Cargar emoji' }));
    expect(screen.getByRole('alert')).toHaveTextContent('Ya hay un emoji con ese nombre');
    expect(presign).not.toHaveBeenCalled();
  });

  it('CA2: sin lugares disponibles no deja abrir la carga', () => {
    setup({ canManage: true, capacity: 2 });
    expect(screen.getByRole('button', { name: 'Cargar' })).toBeDisabled();
  });

  it('CA2: muestra el error del backend (capacidad llena por una carga simultánea)', async () => {
    vi.spyOn(mediaApi, 'presign').mockResolvedValue({
      upload_url: 'u',
      public_url: 'p',
      object_key: 'emoji/k.png',
      expires_in_seconds: 300,
    });
    vi.spyOn(mediaApi, 'uploadToPresignedUrl').mockResolvedValue();
    vi.spyOn(serversApi, 'createEmoji').mockRejectedValue(
      new ApiError('x', 422, { code: 'emoji_capacity_reached' } as never),
    );
    const { user } = setup({ canManage: true });
    await user.click(screen.getByRole('button', { name: 'Cargar' }));
    await user.upload(screen.getByTestId('emoji-file-input'), png());
    await user.click(screen.getByRole('button', { name: 'Cargar emoji' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('no tiene más lugar');
  });

  it('CA3: con permiso elimina un emoji después de confirmar', async () => {
    const remove = vi.spyOn(serversApi, 'deleteEmoji').mockResolvedValue();
    const { onSelect, user } = setup({ canManage: true });
    await user.click(screen.getByRole('button', { name: 'Eliminar' }));
    await user.click(screen.getByRole('option', { name: 'Eliminar :gg:' }));
    const confirm = screen.getByRole('alertdialog', { name: 'Eliminar emoji' });
    expect(confirm).toHaveTextContent('siguen mostrando');
    await user.click(within(confirm).getByRole('button', { name: 'Eliminar emoji' }));
    await waitFor(() => expect(remove).toHaveBeenCalledWith('s1', ID(1)));
    expect(onSelect).not.toHaveBeenCalled();
  });
});

describe('pestaña Personalizados (embebida en el popup del composer)', () => {
  const dmCustom = (emojis: CustomEmojiPickerOptions['emojis'], isPremium = false) => ({
    emojis,
    currentServerId: null,
    isPremium,
    onLocked: vi.fn(),
  });

  it('en un MD muestra los de tus servidores, con candado sin Premium y sin gestión', async () => {
    const lists: ServerEmojiList[] = [
      { serverId: 's1', emojis: [emoji(1, 's1', 'gg')], capacity: 50, canManage: true },
    ];
    const custom = dmCustom(toCustomEmojis(lists, servers, null));
    render(<ServerEmojiPanel custom={custom} embedded onClose={vi.fn()} onSelect={vi.fn()} />);

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(screen.getByText('Emojis personalizados')).toBeInTheDocument();
    expect(screen.getByText('Tus servidores')).toBeInTheDocument();
    expect(screen.queryByText('Este servidor')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Cargar' })).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole('option', { name: ':gg:, requiere Premium' }));
    expect(custom.onLocked).toHaveBeenCalledOnce();
  });

  it('en un MD sin emojis en ningún servidor lo dice', () => {
    render(
      <ServerEmojiPanel custom={dmCustom([])} embedded onClose={vi.fn()} onSelect={vi.fn()} />,
    );
    expect(
      screen.getByText('Tus servidores todavía no tienen emojis personalizados.'),
    ).toBeInTheDocument();
  });
});
