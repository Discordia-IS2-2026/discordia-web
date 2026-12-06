import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError, resetEmojiCache, serversApi } from '@discordia/core';
import { rememberReaction } from '../../components/messaging/recentEmojis';

import { ToastProvider } from '../../state/ToastProvider';
import type { CustomEmoji } from '../premium/customEmojis';
import type * as CustomEmojiModule from '../premium/customEmojis';

const picker = vi.hoisted(() => ({
  emojis: [] as CustomEmoji[],
  currentServerId: 'server' as string | null,
  isPremium: false,
  onLocked: vi.fn(),
}));
vi.mock('../premium/customEmojis', async (original) => ({
  ...(await original<typeof CustomEmojiModule>()),
  useCustomEmojiPicker: () => picker,
}));

import { MessageItem } from './MessageItem';
import type { Message } from '@discordia/core';

const AUTHOR_ID = '95bba880-1111-2222-3333-444444444444';

beforeEach(() => {
  window.localStorage.clear();
  resetEmojiCache();
  picker.emojis = [];
  picker.currentServerId = 'server';
  picker.isPremium = false;
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.useRealTimers();
  resetEmojiCache();
});

const message: Message = {
  messageId: 'msg-1',
  channelId: 'channel-1',
  authorId: AUTHOR_ID,
  content: 'hola',
  mentions: [],
  mentionedRoles: [],
  mentionsEveryone: false,
  edited: false,
  deleted: false,
  createdAt: '2026-09-25T16:32:00Z',
  reactionsCount: 0,
};

const renderItem = (overrides: Partial<React.ComponentProps<typeof MessageItem>> = {}) => {
  const onToggleReaction = vi.fn().mockResolvedValue(undefined);
  render(
    <ToastProvider>
      <MessageItem
        currentUserId="otro-usuario"
        message={message}
        onEdit={vi.fn()}
        onLoadReactions={vi.fn()}
        onRemove={vi.fn()}
        onToggleReaction={onToggleReaction}
        reactionDetail={{}}
        {...overrides}
      />
    </ToastProvider>,
  );
  return { onToggleReaction };
};

describe('MessageItem · reacciones', () => {
  it.each([false, true])(
    'renders custom quick reactions as images, including animated=%s, and sends the original token',
    async (animated) => {
      const id = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
      const token = `<${animated ? 'a' : ''}:party_blob:${id}>`;
      const url = `https://media.test/emoji.${animated ? 'gif' : 'png'}`;
      picker.emojis = [
        { id, serverId: 'server', serverName: 'Servidor', name: 'party_blob', url, animated },
      ];
      rememberReaction(token);
      const { onToggleReaction } = renderItem();
      const quick = screen.getByRole('button', { name: 'Reaccionar con :party_blob:' });
      expect(quick).toHaveAttribute('title', 'party_blob');
      expect(quick).not.toHaveTextContent(token);
      expect(await screen.findByAltText(':party_blob:')).toHaveAttribute('src', url);
      await userEvent.click(quick);
      expect(onToggleReaction).toHaveBeenCalledWith('msg-1', token);
    },
  );

  it('reports a stale Premium rejection as a toast and locks further additions', async () => {
    const id = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
    const token = `<:party_blob:${id}>`;
    picker.emojis = [
      {
        id,
        serverId: 'other',
        serverName: 'Otro',
        name: 'party_blob',
        url: 'https://media.test/party.png',
        animated: false,
      },
    ];
    picker.isPremium = true;
    rememberReaction(token);
    const onToggleReaction = vi
      .fn()
      .mockRejectedValue(new ApiError('forbidden', 403, { error: { code: 'premium_required' } }));
    renderItem({ onToggleReaction });
    const quick = screen.getByRole('button', { name: 'Reaccionar con :party_blob:' });
    expect(quick).toHaveAttribute('title', 'party_blob');
    expect(quick).not.toHaveTextContent(token);
    await userEvent.click(quick);
    expect(
      await screen.findByText(
        'Necesitás Premium para usar emojis de otros servidores o en mensajes directos.',
      ),
    ).toBeInTheDocument();
    expect(onToggleReaction).toHaveBeenCalledExactlyOnceWith('msg-1', token);
  });
  it('filters unavailable recents, locks external emojis and sends no known unauthorized additions', async () => {
    const id = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
    const missing = '<:deleted:bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb>';
    const token = `<:party_blob:${id}>`;
    picker.emojis = [
      {
        id,
        serverId: 'other',
        serverName: 'Otro',
        name: 'party_blob',
        url: 'https://media.test/party.gif',
        animated: true,
      },
    ];
    rememberReaction(token);
    rememberReaction(missing);
    const { onToggleReaction } = renderItem();
    expect(screen.queryByRole('button', { name: /Reaccionar con :deleted:/ })).toBeNull();
    const locked = screen.getByRole('button', {
      name: 'Reaccionar con :party_blob:, requiere Premium',
    });
    expect(locked).toBeDisabled();
    expect(locked.querySelector('svg')).not.toBeNull();
    await userEvent.click(locked);
    expect(onToggleReaction).not.toHaveBeenCalled();
    expect(screen.getByRole('group', { name: 'Reacciones rápidas' }).children).toHaveLength(3);
  });

  it('keeps historical deleted images and allows removing an own unavailable reaction', async () => {
    const id = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
    const token = `<a:party_blob:${id}>`;
    vi.spyOn(serversApi, 'resolveEmojis').mockResolvedValue({
      emojis: [
        {
          id,
          serverId: 'other',
          name: 'party_blob',
          animated: true,
          available: false,
          url: 'https://media.test/party.gif',
        },
      ],
    });
    const { onToggleReaction } = renderItem({ reactionDetail: { [token]: ['otro-usuario'] } });
    const image = await screen.findByAltText(':party_blob:');
    expect(image).toHaveAttribute('src', 'https://media.test/party.gif');
    const chip = image.closest('button')!;
    expect(chip).not.toBeDisabled();
    await userEvent.click(chip);
    expect(onToggleReaction).toHaveBeenCalledExactlyOnceWith('msg-1', token);
  });

  it('replaces duplicate error toasts and dismisses them after three seconds without inline errors', async () => {
    const onToggleReaction = vi.fn().mockRejectedValue(new Error('offline'));
    renderItem({ onToggleReaction });
    fireEvent.click(screen.getByRole('button', { name: 'Reaccionar con 👍' }));
    await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent('Revisá tu conexión'));
    vi.useFakeTimers();
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Reaccionar con 👍' }));
    });
    expect(screen.getAllByRole('alert')).toHaveLength(1);
    expect(screen.getByRole('alert').parentElement).toHaveClass('fixed');
    act(() => vi.advanceTimersByTime(3000));
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('does not send concurrent requests for repeated taps of the same reaction', async () => {
    let finish!: () => void;
    const onToggleReaction = vi.fn().mockReturnValue(
      new Promise<void>((resolve) => {
        finish = resolve;
      }),
    );
    renderItem({ onToggleReaction });
    const quick = screen.getByRole('button', { name: 'Reaccionar con 👍' });
    fireEvent.click(quick);
    fireEvent.click(quick);
    expect(onToggleReaction).toHaveBeenCalledTimes(1);
    await act(async () => finish());
  });

  it('usa un botón gris (sin emoji) para agregar una reacción', () => {
    renderItem();
    const add = screen.getByRole('button', { name: 'Agregar reacción' });
    expect(add).toBeInTheDocument();
    // El icono es un SVG, no un emoji a color.
    expect(add.querySelector('svg')).not.toBeNull();
  });

  it('abre el selector completo y reacciona al elegir un emoji', async () => {
    const user = userEvent.setup();
    const { onToggleReaction } = renderItem();

    await user.click(screen.getByRole('button', { name: 'Agregar reacción' }));
    // Wait for React.lazy's actual module load before asserting the picker UI.
    await act(async () => {
      await vi.dynamicImportSettled();
    });
    const search = await screen.findByLabelText('Buscar emoji');
    await user.type(search, 'pizza');

    const options = await screen.findAllByRole('option', { name: /pizza/i });
    await user.click(options[0]);

    expect(onToggleReaction).toHaveBeenCalledWith('msg-1', expect.any(String));
  });

  it('ofrece reacciones rápidas sugeridas', async () => {
    const user = userEvent.setup();
    const { onToggleReaction } = renderItem();

    await user.click(screen.getByRole('button', { name: 'Reaccionar con 👍' }));
    expect(onToggleReaction).toHaveBeenCalledWith('msg-1', '👍');
  });
});
