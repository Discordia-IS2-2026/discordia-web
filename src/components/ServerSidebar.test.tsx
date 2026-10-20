import { createEvent, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';
import type { Category, Channel } from '@discordia/core';
import type * as CoreNamespace from '@discordia/core';
import { ServerSidebar } from './ServerSidebar';

vi.mock('@discordia/core', async (importOriginal) => ({
  ...(await importOriginal<typeof CoreNamespace>()),
  useAuth: () => ({ logout: vi.fn() }),
  useVoicePresence: () => ({ presence: {}, isConnected: false }),
}));
vi.mock('./UserProfileMenu', () => ({ UserProfileMenu: () => null }));
// La voz (VoiceProvider / presencia por socket) se prueba en sus propios tests.
vi.mock('../voice/useVoice', () => ({
  useVoice: () => ({
    status: 'idle',
    activeChannel: null,
    isMuted: false,
    liveMuted: {},
    speaking: {},
    error: null,
    micError: null,
    join: vi.fn(),
    leave: vi.fn(),
    toggleMute: vi.fn(),
    dismissError: vi.fn(),
  }),
}));

const categories: Category[] = [0, 1].map((position) => ({
  id: `category-${position}`,
  serverId: 'server',
  name: `Category ${position}`,
  position,
  createdAt: '2026-01-01T00:00:00Z',
}));
const channels: Channel[] = [0, 1, 2].map((position) => ({
  id: `channel-${position}`,
  serverId: 'server',
  name: `Channel ${position}`,
  categoryId: categories[0]!.id,
  position,
  type: 'TEXT',
  topic: null,
  createdAt: '2026-01-01T00:00:00Z',
}));

function setup(canManage = true) {
  const onMoveChannel = vi.fn().mockResolvedValue(undefined);
  const onMoveCategory = vi.fn().mockResolvedValue(undefined);
  render(
    <MemoryRouter>
      <ServerSidebar
        server={{ name: 'Server' }}
        serverId="server"
        categories={categories}
        channels={channels}
        isLoading={false}
        error={null}
        onRetry={vi.fn()}
        onCreateChannel={vi.fn()}
        onMoveChannel={canManage ? onMoveChannel : undefined}
        onMoveCategory={canManage ? onMoveCategory : undefined}
      />
    </MemoryRouter>,
  );
  const dataTransfer = { setData: vi.fn(), effectAllowed: '', dropEffect: '' };
  return { onMoveChannel, onMoveCategory, dataTransfer };
}

describe('sidebar reordering', () => {
  it('places a later channel before the target within its category', async () => {
    const { onMoveChannel, dataTransfer } = setup();
    fireEvent.dragStart(screen.getByRole('link', { name: 'Channel 2' }), { dataTransfer });
    const row = screen.getByRole('link', { name: 'Channel 0' }).closest('.channel-row')!;
    vi.spyOn(row, 'getBoundingClientRect').mockReturnValue({ top: 100, height: 40 } as DOMRect);
    const hover = createEvent.dragOver(row, { dataTransfer });
    Object.defineProperty(hover, 'clientY', { value: 105 });
    fireEvent(row, hover);
    expect(row).toHaveClass('reorder-drop-before');
    expect(screen.getByRole('status')).toHaveTextContent('Antes de #Channel 0');
    const drop = createEvent.drop(row, { dataTransfer });
    Object.defineProperty(drop, 'clientY', { value: 105 });
    fireEvent(row, drop);
    await waitFor(() =>
      expect(onMoveChannel).toHaveBeenCalledWith(channels[2], categories[0]!.id, 0),
    );
    expect(onMoveChannel).toHaveBeenCalledTimes(1);
    expect(row).not.toHaveClass('reorder-drop-before');
  });

  it('adjusts the insertion position when moving an earlier channel after a later one', async () => {
    const { onMoveChannel, dataTransfer } = setup();
    fireEvent.dragStart(screen.getByRole('link', { name: 'Channel 0' }), { dataTransfer });
    const row = screen.getByRole('link', { name: 'Channel 2' }).closest('.channel-row')!;
    vi.spyOn(row, 'getBoundingClientRect').mockReturnValue({ top: 100, height: 40 } as DOMRect);
    const drop = createEvent.drop(row, { dataTransfer });
    Object.defineProperty(drop, 'clientY', { value: 135 });
    fireEvent(row, drop);
    await waitFor(() =>
      expect(onMoveChannel).toHaveBeenCalledWith(channels[0], categories[0]!.id, 2),
    );
  });

  it('moves a channel to an empty category', async () => {
    const { onMoveChannel, dataTransfer } = setup();
    fireEvent.dragStart(screen.getByRole('link', { name: 'Channel 0' }), { dataTransfer });
    fireEvent.drop(screen.getByRole('button', { name: 'Category 1' }).closest('section')!, {
      dataTransfer,
    });
    await waitFor(() =>
      expect(onMoveChannel).toHaveBeenCalledWith(channels[0], categories[1]!.id, 0),
    );
  });

  it('persists the target category position when dragging a category', async () => {
    const { onMoveCategory, onMoveChannel, dataTransfer } = setup();
    fireEvent.dragStart(screen.getByRole('button', { name: 'Category 1' }), {
      dataTransfer,
    });
    fireEvent.drop(screen.getByRole('button', { name: 'Category 0' }).closest('section')!, {
      dataTransfer,
    });
    await waitFor(() => expect(onMoveCategory).toHaveBeenCalledWith(categories[1], 0));
    expect(onMoveChannel).not.toHaveBeenCalled();
  });

  it('prevents dragging for members without management permission', () => {
    const { onMoveChannel, dataTransfer } = setup(false);
    const channel = screen.getByRole('link', { name: 'Channel 0' });
    expect(channel).toHaveAttribute('draggable', 'false');
    expect(screen.getByRole('button', { name: 'Category 1' })).toHaveAttribute(
      'draggable',
      'false',
    );
    fireEvent.dragStart(channel, { dataTransfer });
    fireEvent.drop(screen.getByRole('button', { name: 'Category 1' }).closest('section')!, {
      dataTransfer,
    });
    expect(onMoveChannel).not.toHaveBeenCalled();
  });

  it('shows a save failure and enables another attempt', async () => {
    const { onMoveChannel, dataTransfer } = setup();
    onMoveChannel.mockRejectedValueOnce(new Error('Network unavailable'));
    fireEvent.dragStart(screen.getByRole('link', { name: 'Channel 0' }), { dataTransfer });
    fireEvent.drop(screen.getByRole('button', { name: 'Category 1' }).closest('section')!, {
      dataTransfer,
    });
    expect(await screen.findByRole('alert')).toHaveTextContent('No se pudo guardar el nuevo orden.');
    await waitFor(() =>
      expect(screen.getByRole('link', { name: 'Channel 0' })).toHaveAttribute('draggable', 'true'),
    );
  });
});
