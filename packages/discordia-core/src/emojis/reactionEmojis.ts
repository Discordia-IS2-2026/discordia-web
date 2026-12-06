import { ApiError } from '../api/client';
import { forgetDeletedEmoji, getCachedEmoji } from './emojiCache';
import { parseCustomEmojiToken } from './customEmojis';

export type ReactionEmojiAccess = 'allowed' | 'unavailable' | 'premium';
export const reactionEmojiAccess = (
  token: string,
  emojis: readonly { id: string; serverId: string }[],
  currentServerId: string | null,
  isPremium: boolean,
): ReactionEmojiAccess => {
  const custom = parseCustomEmojiToken(token);
  if (!custom) return 'allowed';
  const emoji = emojis.find((item) => item.id === custom.id);
  if (!emoji || getCachedEmoji(custom.id)?.available === false) return 'unavailable';
  return !isPremium && emoji.serverId !== currentServerId ? 'premium' : 'allowed';
};

export const reactionEmojiAccessMessage = (access: ReactionEmojiAccess): string =>
  access === 'premium'
    ? 'Necesitás Premium para usar emojis de otros servidores o en mensajes directos.'
    : 'Ese emoji ya no está disponible o no tenés acceso a su servidor.';

export const reactionErrorCode = (error: unknown): string | undefined => {
  if (!(error instanceof ApiError)) return undefined;
  const body = error.body as { code?: string; error?: { code?: string } } | null;
  return body?.code ?? body?.error?.code;
};

/** A rejection invalidates selection, without discarding the historical image. */
export const rememberReactionRejection = (token: string, error: unknown): void => {
  if (reactionErrorCode(error) !== 'unknown_emoji') return;
  const custom = parseCustomEmojiToken(token);
  const known = custom && getCachedEmoji(custom.id);
  if (custom && known) forgetDeletedEmoji(known.serverId, custom.id);
};

export const reactionErrorMessage = (error: unknown): string => {
  const code = reactionErrorCode(error);
  if (code === 'unknown_emoji') return reactionEmojiAccessMessage('unavailable');
  if (code === 'premium_required') return reactionEmojiAccessMessage('premium');
  if (code === 'premium_verification_unavailable')
    return 'No pudimos comprobar Premium. Intentá de nuevo en unos segundos.';
  if (!(error instanceof ApiError) || error.status >= 500 || code === 'emoji_lookup_unavailable')
    return 'No se pudieron comprobar las reacciones. Revisá tu conexión e intentá de nuevo.';
  return 'No se pudo reaccionar. Comprobá tus permisos e intentá de nuevo.';
};
