import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { EmojiPicker } from '../../components/messaging/EmojiPicker';
import { isCustomEmojiLocked, mockCustomEmojis } from './customEmojis';
import type { CustomEmojiPickerOptions } from './customEmojis';

const servers = [
  { id: 's1', name: 'Diseño' },
  { id: 's2', name: 'Juegos' },
] as Parameters<typeof mockCustomEmojis>[0];

describe('isCustomEmojiLocked', () => {
  const still = { animated: false, serverId: 's1' };
  const animated = { animated: true, serverId: 's1' };

  it('sin Premium: solo los estáticos del servidor actual', () => {
    expect(isCustomEmojiLocked(still, 's1', false)).toBe(false);
    expect(isCustomEmojiLocked(animated, 's1', false)).toBe(true);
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
      emojis: mockCustomEmojis(servers),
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
    // party_blob es animado: pide Premium aunque sea del servidor actual.
    await userEvent.click(
      screen.getByRole('option', { name: ':party_blob: (animado), requiere Premium' }),
    );
    expect(custom.onLocked).toHaveBeenCalledOnce();
    expect(onClose).toHaveBeenCalledOnce();
    expect(onSelect).not.toHaveBeenCalled();
  });

  it('un estático del servidor actual se inserta como :nombre:', async () => {
    const { onSelect } = setup(false);
    await userEvent.click(screen.getByRole('tab', { name: 'Emojis de tus servidores' }));
    await userEvent.click(screen.getByRole('option', { name: ':gg:' }));
    expect(onSelect).toHaveBeenCalledWith(':gg:');
  });

  it('con Premium no hay candados y se puede buscar por nombre', async () => {
    const { onSelect } = setup(true);
    expect(document.querySelector('[data-locked]')).toBeNull();
    await userEvent.type(screen.getByRole('searchbox', { name: 'Buscar emoji' }), 'rocket');
    await userEvent.click(screen.getByRole('option', { name: ':rocket_go: (animado)' }));
    expect(onSelect).toHaveBeenCalledWith(':rocket_go:');
  });

  it('sin la prop no aparece la pestaña', () => {
    render(<EmojiPicker onClose={vi.fn()} onSelect={vi.fn()} recentEmojis={[]} />);
    expect(screen.queryByRole('tab', { name: 'Emojis de tus servidores' })).toBeNull();
  });
});
