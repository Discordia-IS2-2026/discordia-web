import type { PublicUser } from '../types/user';

/**
 * Utilidades de menciones compartidas por web y mobile. El token de mención de
 * usuario es `<@userId>` (userId UUID), el mismo que parsea `discordia-messaging`.
 * Los tokens reservados (`<@&roleId>`, `@everyone`) se dejan intactos como texto.
 */

const UUID_SOURCE = '[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}';

const mentionTokenPattern = (): RegExp => new RegExp(`<@(${UUID_SOURCE})>`, 'g');

export type MessageSegment = { type: 'text'; value: string } | { type: 'mention'; userId: string };

/** Candidato para el autocompletado del composer: a quién se puede mencionar. */
export interface MentionCandidate {
  userId: string;
  name: string;
  /** Foto de perfil (si se conoce) para el preview del autocompletado. */
  avatarUrl?: string | null;
}

/** Arma el token de mención que viaja en `content`. */
export const buildMentionToken = (userId: string): string => `<@${userId}>`;

/**
 * Parte el contenido en segmentos de texto y menciones `<@userId>`. Sólo reconoce
 * UUIDs: `<@&roleId>` y `@everyone` quedan como texto sin romper el parseo.
 *
 * Si se pasa `mentions` (los ids validados por el backend), un token cuyo userId no
 * esté ahí se deja como **texto plano** (no-miembro / id inexistente).
 *
 * `authorId` cubre la auto-mención: el backend excluye al autor de `mentions`, pero
 * un token `<@authorId>` sigue siendo una mención válida y debe verse como tal (sin
 * notificar ni resaltar).
 */
export const splitMessageContent = (
  content: string,
  mentions?: readonly string[],
  authorId?: string | null,
): MessageSegment[] => {
  const valid = mentions ? new Set(mentions) : null;
  const selfId = authorId?.toLowerCase() ?? null;
  const segments: MessageSegment[] = [];
  let lastIndex = 0;

  for (const match of content.matchAll(mentionTokenPattern())) {
    const userId = match[1]!.toLowerCase();
    const isSelfMention = selfId !== null && userId === selfId;
    if (valid && !valid.has(userId) && !isSelfMention) continue;
    const index = match.index ?? 0;
    if (index > lastIndex) {
      segments.push({ type: 'text', value: content.slice(lastIndex, index) });
    }
    segments.push({ type: 'mention', userId });
    lastIndex = index + match[0].length;
  }

  if (lastIndex < content.length) {
    segments.push({ type: 'text', value: content.slice(lastIndex) });
  }

  return segments;
};

/**
 * Extrae los userIds mencionados en `content` (dedup, orden de aparición). Se usa en
 * el cliente para renderizar el mensaje optimista antes de que el backend confirme.
 */
export const extractMentionedUserIds = (content: string): string[] => {
  const ids: string[] = [];
  for (const match of content.matchAll(mentionTokenPattern())) {
    const userId = match[1]!.toLowerCase();
    if (!ids.includes(userId)) ids.push(userId);
  }
  return ids;
};

/** true si `userId` está entre las menciones del mensaje. */
export const isMentioned = (
  mentions: readonly string[] | undefined,
  userId: string | null | undefined,
): boolean => Boolean(userId && mentions?.includes(userId));

/**
 * true si el mensaje menciona a `userId`, contando la **auto-mención**: el backend
 * excluye al autor de `mentions`, pero un token `<@authorId>` sigue siendo una
 * mención válida (y por lo tanto debe resaltar).
 */
export const mentionsUser = (
  content: string,
  mentions: readonly string[] | undefined,
  authorId: string | null | undefined,
  userId: string | null | undefined,
): boolean => {
  if (!userId) return false;
  const target = userId.toLowerCase();
  if (isMentioned(mentions, target)) return true;
  if (!authorId || authorId.toLowerCase() !== target) return false;
  return extractMentionedUserIds(content).includes(target);
};

/** Nombre visible de una mención; cae al id corto mientras no se resuelve el perfil. */
export const mentionLabel = (userId: string, profiles: Record<string, PublicUser>): string =>
  profiles[userId]?.name ?? userId.slice(0, 8);

/**
 * Consulta de mención activa antes del cursor (el `@algo` que se está escribiendo),
 * o `null` si no hay una. `start` es el índice del `@` en el texto.
 */
export const activeMentionQuery = (
  value: string,
  cursor: number,
): { start: number; query: string } | null => {
  const before = value.slice(0, cursor);
  const match = /(^|\s)@([^\s@]*)$/.exec(before);
  if (!match) return null;
  const query = match[2] ?? '';
  return { start: before.length - query.length - 1, query };
};

/** Filtra los candidatos por nombre o por prefijo del userId. */
export const filterMentionCandidates = (
  candidates: readonly MentionCandidate[],
  query: string,
  limit = 8,
): MentionCandidate[] => {
  const needle = query.trim().toLowerCase();
  const matches = needle
    ? candidates.filter(
        (candidate) =>
          candidate.name.toLowerCase().includes(needle) ||
          candidate.userId.toLowerCase().startsWith(needle),
      )
    : [...candidates];
  return matches.slice(0, limit);
};

/** Inserta un token de mención reemplazando la consulta activa. Devuelve el texto y el caret. */
export const applyMention = (
  value: string,
  start: number,
  cursor: number,
  candidate: MentionCandidate,
): { value: string; caret: number } => {
  const token = `${buildMentionToken(candidate.userId)} `;
  const next = `${value.slice(0, start)}${token}${value.slice(cursor)}`;
  return { value: next, caret: start + token.length };
};
