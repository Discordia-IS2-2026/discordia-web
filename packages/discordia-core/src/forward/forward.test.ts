import { afterEach, describe, expect, it, vi } from 'vitest';

import { ApiError } from '../api/client';
import { directMessagesApi } from '../api/directMessages';
import { messagesApi } from '../api/messages';
import {
  buildForwardInput,
  canForwardMessage,
  filterForwardTargets,
  forwardErrorMessage,
  forwardMessage,
  forwardedSourceLabel,
  type ForwardTarget,
} from './forward';
import { writableChannels } from './useForwardTargets';

const MESSAGE = '581d3c50-bccb-11f1-8de9-0242ac120002';
const CHANNEL = '11111111-2222-3333-4444-555555555555';
const CONVERSATION = '33333333-4444-5555-6666-777777777777';

const channelTarget: ForwardTarget = {
  kind: 'channel',
  channelId: 'c-1',
  channelName: 'general',
  serverId: 's-1',
  serverName: 'Discordia',
  serverIconUrl: null,
  isThread: false,
};
const dmTarget: ForwardTarget = { kind: 'dm', recipientId: 'u-2', name: 'Ana', avatarUrl: null };

afterEach(() => vi.restoreAllMocks());

const apiError = (code: string, status = 400) =>
  new ApiError('error', status, { error: { code, message: code } });

describe('buildForwardInput', () => {
  it('desde un canal respeta la elección de mostrar el origen', () => {
    expect(
      buildForwardInput(MESSAGE, { kind: 'channel', channelId: CHANNEL }, true, 'c-1'),
    ).toEqual({
      clientMsgId: 'c-1',
      forward: { messageId: MESSAGE, channelId: CHANNEL, showSource: true },
    });
    expect(
      buildForwardInput(MESSAGE, { kind: 'channel', channelId: CHANNEL }, false, 'c-1').forward
        .showSource,
    ).toBe(false);
  });

  it('desde un chat privado nunca pide mostrar el origen', () => {
    expect(
      buildForwardInput(MESSAGE, { kind: 'dm', conversationId: CONVERSATION }, true, 'c-1'),
    ).toEqual({
      clientMsgId: 'c-1',
      forward: { messageId: MESSAGE, conversationId: CONVERSATION, showSource: false },
    });
  });
});

describe('forwardMessage', () => {
  it('a un canal usa el envío del canal; a un usuario, el de DMs', async () => {
    const toChannel = vi.spyOn(messagesApi, 'forward').mockResolvedValue({} as never);
    const toUser = vi.spyOn(directMessagesApi, 'forward').mockResolvedValue({} as never);
    const origin = { kind: 'channel' as const, channelId: CHANNEL };

    await forwardMessage({ messageId: MESSAGE, origin, target: channelTarget, showSource: true });
    await forwardMessage({ messageId: MESSAGE, origin, target: dmTarget, showSource: false });

    expect(toChannel).toHaveBeenCalledWith(
      'c-1',
      expect.objectContaining({
        forward: { messageId: MESSAGE, channelId: CHANNEL, showSource: true },
      }),
    );
    expect(toUser).toHaveBeenCalledWith(
      'u-2',
      expect.objectContaining({
        forward: { messageId: MESSAGE, channelId: CHANNEL, showSource: false },
      }),
    );
  });
});

describe('canForwardMessage', () => {
  it('no reenvía borrados, avisos del sistema ni encuestas', () => {
    expect(canForwardMessage({ deleted: false })).toBe(true);
    expect(canForwardMessage({ deleted: true })).toBe(false);
    expect(
      canForwardMessage({ deleted: false, system: { type: 'pin', pinnedMessageId: MESSAGE } }),
    ).toBe(false);
    expect(canForwardMessage({ deleted: false, poll: null })).toBe(true);
    expect(
      canForwardMessage({
        deleted: false,
        poll: { question: '?', answers: [], allowMultiselect: false, expiresAt: '', endedAt: null },
      }),
    ).toBe(false);
  });
});

describe('forwardedSourceLabel', () => {
  it('canal y servidor, lo que se conozca, o null', () => {
    const base = { channelId: CHANNEL, messageId: MESSAGE };
    expect(forwardedSourceLabel({ ...base, channelName: 'general', serverName: 'Discordia' })).toBe(
      '#general · Discordia',
    );
    expect(forwardedSourceLabel({ ...base, serverName: 'Discordia' })).toBe('Discordia');
    expect(forwardedSourceLabel({ ...base, channelName: 'general' })).toBe('#general');
    expect(forwardedSourceLabel(base)).toBeNull();
    expect(forwardedSourceLabel(null)).toBeNull();
  });
});

describe('filterForwardTargets', () => {
  it('busca por canal, servidor o usuario, sin distinguir mayúsculas', () => {
    const targets = [channelTarget, dmTarget];
    expect(filterForwardTargets(targets, '')).toEqual(targets);
    expect(filterForwardTargets(targets, 'GEN')).toEqual([channelTarget]);
    expect(filterForwardTargets(targets, 'discordia')).toEqual([channelTarget]);
    expect(filterForwardTargets(targets, 'ana')).toEqual([dmTarget]);
  });
});

describe('writableChannels', () => {
  it('texto, chat de voz o hilos sin archivar, con permiso de ver y escribir', () => {
    const channel = (overrides: Record<string, unknown>) =>
      ({
        id: 'x',
        serverId: 's',
        name: 'x',
        type: 'TEXT',
        topic: null,
        categoryId: null,
        position: 0,
        createdAt: '',
        effectivePermissions: ['VIEW_CHANNEL', 'SEND_MESSAGES'],
        ...overrides,
      }) as never;
    const ok = channel({ id: 'ok' });
    const thread = channel({ id: 'thread', type: 'THREAD' });
    const voice = channel({ id: 'voice', type: 'VOICE' });
    expect(
      writableChannels([
        ok,
        thread,
        voice,
        channel({ id: 'archived', type: 'THREAD', archived: true }),
        channel({ id: 'readonly', effectivePermissions: ['VIEW_CHANNEL'] }),
      ]),
    ).toEqual([ok, thread, voice]);
  });
});

describe('forwardErrorMessage', () => {
  it.each([
    ['forward_source_not_found', 'El mensaje ya no está disponible.'],
    ['message_not_forwardable', 'Este mensaje no se puede reenviar.'],
    ['blocked_words', 'El mensaje tiene palabras prohibidas en ese servidor.'],
    ['direct_message_blocked', 'No podés enviarle mensajes a este usuario.'],
    ['forbidden', 'No tenés permiso para escribir en ese canal.'],
  ])('%s', (code, message) => {
    expect(forwardErrorMessage(apiError(code))).toBe(message);
  });
});
