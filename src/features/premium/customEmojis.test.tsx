import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { forgetDeletedEmoji, rememberCreatedEmoji, resetEmojiCache } from '@discordia/core';
afterEach(resetEmojiCache);

import { EmojiPicker } from '../../components/messaging/EmojiPicker';
import { isCustomEmojiLocked, toCustomEmojis } from './customEmojis';
import type { CustomEmojiPickerOptions } from './customEmojis';

const servers = [
  { id: 's1', name: 'Diseño' },
  { id: 's2', name: 'Juegos' },
];
const ID = (n: number) => `00000000-0000-4000-8000-00000000000${n}`;
const emoji = (n: number, serverId: string, name: string, animated = false) => ({
  id: ID(n),
  serverId,
  name,
  animated,
  url: `http://localhost:9000/discordia-media/emoji/${n}.png`,
  createdBy: 'u',
  createdAt: '2026-11-23T00:00:00.000Z',
});
const lists = [
  {
    serverId: 's2',
    capacity: 50,
    canManage: false,
    emojis: [emoji(3, 's2', 'rocket_go', true)],
  },
  {
    serverId: 's1',
    capacity: 50,
    canManage: false,
    emojis: [emoji(1, 's1', 'party_blob', true), emoji(2, 's1', 'gg')],
  },
];

describe('isCustomEmojiLocked', () => {
  const still = { animated: false, serverId: 's1' };
  const animated = { animated: true, serverId: 's1' };

  it('sin Premium: todos los del servidor actual, también los animados', () => {
    expect(isCustomEmojiLocked(still, 's1', false)).toBe(false);
    expect(isCustomEmojiLocked(animated, 's1', false)).toBe(false);
    expect(isCustomEmojiLocked(still, 's2', false)).toBe(true);
    // En un DM no hay servidor actual.
    expect(isCustomEmojiLocked(still, null, false)).toBe(true);
  });

  it('con Premium: todos, en cualquier lado', () => {
    expect(isCustomEmojiLocked(animated, 's2', true)).toBe(false);
    expect(isCustomEmojiLocked(still, null, true)).toBe(false);
  });
});

describe('emojis personalizados en el selector', () => {
  function setup(isPremium: boolean) {
    const custom: CustomEmojiPickerOptions = {
      emojis: toCustomEmojis(lists, servers, 's1'),
      currentServerId: 's1',
      isPremium,
      onLocked: vi.fn(),
    };
    const onSelect = vi.fn();
    const onClose = vi.fn();
    render(<EmojiPicker custom={custom} onClose={onClose} onSelect={onSelect} recentEmojis={[]} />);
    return { custom, onSelect, onClose };
  }

  it('un emoji bloqueado cierra el selector y abre Premium', async () => {
    const { custom, onSelect, onClose } = setup(false);
    await userEvent.click(screen.getByRole('tab', { name: 'Emojis de tus servidores' }));
    // rocket_go es de otro servidor: pide Premium.
    await userEvent.click(
      screen.getByRole('option', { name: ':rocket_go: (animado), requiere Premium' }),
    );
    expect(custom.onLocked).toHaveBeenCalledOnce();
    expect(onClose).toHaveBeenCalledOnce();
    expect(onSelect).not.toHaveBeenCalled();
  });

  it('un estático del servidor actual se inserta como token <:nombre:id>', async () => {
    const { onSelect } = setup(false);
    await userEvent.click(screen.getByRole('tab', { name: 'Emojis de tus servidores' }));
    await userEvent.click(screen.getByRole('option', { name: ':gg:' }));
    expect(onSelect).toHaveBeenCalledWith(`<:gg:${ID(2)}>`);
  });

  it('muestra la imagen real y el servidor actual primero', async () => {
    setup(false);
    await userEvent.click(screen.getByRole('tab', { name: 'Emojis de tus servidores' }));
    const groups = screen.getAllByRole('listbox', { name: /Emojis de / });
    expect(groups[0]).toHaveAccessibleName('Emojis de Diseño');
    expect(
      screen.getByRole('option', { name: ':gg:' }).querySelector('img')?.getAttribute('src'),
    ).toBe('http://localhost:9000/discordia-media/emoji/2.png');
  });

  it('con Premium no hay candados y se puede buscar por nombre', async () => {
    const { onSelect } = setup(true);
    expect(document.querySelector('[data-locked]')).toBeNull();
    await userEvent.type(screen.getByRole('searchbox', { name: 'Buscar emoji' }), 'rocket');
    await userEvent.click(screen.getByRole('option', { name: ':rocket_go: (animado)' }));
    expect(onSelect).toHaveBeenCalledWith(`<a:rocket_go:${ID(3)}>`);
  });

  it('sin la prop no aparece la pestaña', () => {
    render(<EmojiPicker onClose={vi.fn()} onSelect={vi.fn()} recentEmojis={[]} />);
    expect(screen.queryByRole('tab', { name: 'Emojis de tus servidores' })).toBeNull();
  });
});

it('filters deleted emojis and servers outside the current membership directory', () => {
  const deleted = emoji(1, 's1', 'party_blob', true);
  rememberCreatedEmoji(deleted);
  forgetDeletedEmoji('s1', deleted.id);
  const visible = toCustomEmojis(lists, [{ id: 's1', name: 'Diseño' }], 's1');
  expect(visible.map((item) => item.name)).toEqual(['gg']);
});
