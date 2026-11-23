import { ApiError } from '../api/client';
import { directMessagesApi } from '../api/directMessages';
import { messagesApi } from '../api/messages';
import { getUserErrorMessage } from '../api/userError';
import { memberTimedOutMessage } from '../servers/memberTimeout';
import type { DirectMessage } from '../types/direct';
import type { ForwardMessageInput, ForwardSource, Message } from '../types/message';
import { newUUID } from '../uuid';

/** Etiqueta de un mensaje reenviado (como en Discord). */
export const FORWARDED_LABEL = 'Reenviado';

/** Dónde está el mensaje que se reenvía. */
export type ForwardOrigin =
  { kind: 'channel'; channelId: string } | { kind: 'dm'; conversationId: string };

/** A dónde se reenvía: un canal de texto (o hilo) o un usuario por mensaje directo. */
export type ForwardTarget =
  | {
      kind: 'channel';
      channelId: string;
      channelName: string;
      serverId: string;
      serverName: string;
      serverIconUrl: string | null;
      isThread: boolean;
    }
  | {
      kind: 'dm';
      recipientId: string;
      name: string;
      avatarUrl: string | null;
    };

/** Clave estable de un destino (para listas y selección). */
export const forwardTargetKey = (target: ForwardTarget): string =>
  target.kind === 'channel' ? `channel:${target.channelId}` : `dm:${target.recipientId}`;

/** Avisos del sistema, encuestas y borrados no se reenvían (el backend tampoco los acepta). */
export const canForwardMessage = (message: Pick<Message, 'deleted' | 'system' | 'poll'>): boolean =>
  !message.deleted && !message.system && !message.poll;

/**
 * Elegir si se muestra de dónde viene solo tiene sentido si el original es de un
 * canal: el origen de un chat privado nunca se muestra.
 */
export const canShowForwardSource = (origin: ForwardOrigin): boolean => origin.kind === 'channel';

/** Lo que va al backend para reenviar `messageId` desde `origin`. */
export const buildForwardInput = (
  messageId: string,
  origin: ForwardOrigin,
  showSource: boolean,
  clientMsgId: string = newUUID(),
): ForwardMessageInput => ({
  clientMsgId,
  forward: {
    messageId,
    ...(origin.kind === 'channel'
      ? { channelId: origin.channelId }
      : { conversationId: origin.conversationId }),
    showSource: canShowForwardSource(origin) && showSource,
  },
});

/** Reenvía el mensaje al destino. Devuelve el mensaje creado. */
export const forwardMessage = ({
  messageId,
  origin,
  target,
  showSource,
}: {
  messageId: string;
  origin: ForwardOrigin;
  target: ForwardTarget;
  showSource: boolean;
}): Promise<Message | DirectMessage> => {
  const input = buildForwardInput(messageId, origin, showSource);
  return target.kind === 'channel'
    ? messagesApi.forward(target.channelId, input)
    : directMessagesApi.forward(target.recipientId, input);
};

/** "#general · Discordia" (o lo que se conozca); null si no hay nada que mostrar. */
export const forwardedSourceLabel = (source: ForwardSource | null | undefined): string | null => {
  if (!source) return null;
  const channel = source.channelName ? `#${source.channelName}` : null;
  if (channel && source.serverName) return `${channel} · ${source.serverName}`;
  return channel ?? source.serverName ?? null;
};

/** Busca por nombre de canal, de servidor o de usuario. */
export const filterForwardTargets = (
  targets: readonly ForwardTarget[],
  query: string,
): ForwardTarget[] => {
  const normalized = query.trim().toLowerCase();
  if (!normalized) return [...targets];
  return targets.filter((target) =>
    (target.kind === 'channel' ? [target.channelName, target.serverName] : [target.name]).some(
      (text) => text.toLowerCase().includes(normalized),
    ),
  );
};

const errorCode = (error: ApiError): string | null => {
  const nested = error.body?.error;
  return typeof nested === 'object' &&
    nested !== null &&
    typeof (nested as { code?: unknown }).code === 'string'
    ? (nested as { code: string }).code
    : null;
};

/** Mensaje en castellano para un error al reenviar. */
export const forwardErrorMessage = (
  error: unknown,
  fallback = 'No se pudo reenviar el mensaje.',
): string => {
  const timedOut = memberTimedOutMessage(error);
  if (timedOut) return timedOut;
  if (!(error instanceof ApiError)) return error instanceof Error ? error.message : fallback;
  switch (errorCode(error)) {
    case 'forward_source_not_found':
      return 'El mensaje ya no está disponible.';
    case 'message_not_forwardable':
      return 'Este mensaje no se puede reenviar.';
    case 'blocked_words':
      return 'El mensaje tiene palabras prohibidas en ese servidor.';
    case 'direct_message_blocked':
      return 'No podés enviarle mensajes a este usuario.';
    case 'forbidden':
      return 'No tenés permiso para escribir en ese canal.';
    case 'media_unavailable':
      return 'No se pudieron copiar los archivos. Probá de nuevo.';
  }
  return getUserErrorMessage(error, fallback);
};
