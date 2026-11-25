import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import type * as CoreNamespace from '@discordia/core';

const mocks = vi.hoisted(() => ({ listChannels: vi.fn() }));
vi.mock('@discordia/core', async (importOriginal) => {
  const actual = await importOriginal<typeof CoreNamespace>();
  return { ...actual, serversApi: { ...actual.serversApi, listChannels: mocks.listChannels } };
});
vi.mock('../chat/ChannelView', () => ({
  ChannelView: ({ channel }: { channel: { id: string; effectivePermissions: string[] } }) => (
    <div data-testid="channel-view">{`${channel.id}:${channel.effectivePermissions.join(',')}`}</div>
  ),
}));

import { VoiceChatPanel } from './VoiceChatPanel';

const voiceChannel = {
  id: 'voice',
  serverId: 'server',
  name: 'Sala',
  type: 'VOICE',
  topic: null,
  categoryId: null,
  position: 0,
  createdAt: '2026-11-01T00:00:00.000Z',
  effectivePermissions: ['VIEW_CHANNEL', 'SEND_MESSAGES'],
};

const renderPanel = (onClose = vi.fn()) =>
  render(
    <VoiceChatPanel channelId="voice" channelName="Sala" onClose={onClose} serverId="server" />,
  );

describe('VoiceChatPanel', () => {
  beforeEach(() => mocks.listChannels.mockReset());

  it('abre el chat del canal de voz con sus permisos efectivos', async () => {
    mocks.listChannels.mockResolvedValue([voiceChannel]);
    const onClose = vi.fn();
    renderPanel(onClose);

    expect(await screen.findByTestId('channel-view')).toHaveTextContent(
      'voice:VIEW_CHANNEL,SEND_MESSAGES',
    );
    expect(mocks.listChannels).toHaveBeenCalledWith('server', expect.anything());
    await userEvent.click(screen.getByRole('button', { name: 'Cerrar chat' }));
    expect(onClose).toHaveBeenCalled();
  });

  it('sin acceso al canal lo avisa y deja reintentar', async () => {
    mocks.listChannels.mockResolvedValueOnce([]).mockResolvedValueOnce([voiceChannel]);
    renderPanel();

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Ya no tenés acceso al chat de este canal.',
    );
    await userEvent.click(screen.getByRole('button', { name: 'Reintentar' }));
    expect(await screen.findByTestId('channel-view')).toBeInTheDocument();
  });
});
