import type { PublicUser } from '../types/user';

/**
 * Utilidades de menciones compartidas por web y mobile.
 *
 * Tokens (los mismos que parsea `discordia-messaging`):
 * - usuario: `<@userId>` (UUID)
 * - rol: `<@&roleId>` (UUID, CA2)
 * - `@everyone` (CA3) se renderiza solo si el backend confirmó `mentionsEveryone`.
 */

const UUID_SOURCE = '[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}';

/** Captura 1 = `&` si es un rol; captura 2 = el UUID. */
const mentionTokenPattern = (): RegExp => new RegExp(`<@(&)?(${UUID_SOURCE})>`, 'g');

const roleTokenPattern = (): RegExp => new RegExp(`<@&(${UUID_SOURCE})>`, 'g');

export type MessageSegment =
  | { type: 'text'; value: string }
  | { type: 'mention'; userId: string }
  | { type: 'role'; roleId: string }
  | { type: 'everyone' };

/** Candidato usuario para el autocompletado del composer. */
export interface MentionCandidate {
  userId: string;
  name: string;
  /** Foto de perfil (si se conoce) para el preview del autocompletado. */
  avatarUrl?: string | null;
}

/** Candidato rol para el autocompletado del composer (CA2). */
export interface RoleMentionCandidate {
  roleId: string;
  name: string;
}

/** Arma el token de mención de usuario que viaja en `content`. */
export const buildMentionToken = (userId: string): string => `<@${userId}>`;

/** Arma el token de mención de rol que viaja en `content`. */
export const buildRoleMentionToken = (roleId: string): string => `<@&${roleId}>`;

/**
 * Parte el contenido en segmentos de texto, menciones `<@userId>`, roles
 * `<@&roleId>` y `@everyone` (CA3). Los tokens malformados quedan como texto.
 *
 * Si se pasa `mentions` (los userIds validados por el backend), un token cuyo userId
 * no esté ahí se deja como **texto plano** (no-miembro / id inexistente). Con
 * `mentionedRoles` pasa lo mismo para los roles: solo se renderizan los aceptados
 * (CA2). Pasar `undefined` significa "sin validación conocida" (render optimista).
 *
 * `authorId` cubre la auto-mención: el backend excluye al autor de `mentions`, pero
 * un token `<@authorId>` sigue siendo una mención válida y debe verse como tal (sin
 * notificar ni resaltar).
 *
 * `mentionsEveryone` es el flag validado por el backend (CA3): solo entonces
 * `@everyone` se muestra como mención; sin el flag queda como texto (intento sin
 * permiso o mensaje optimista).
 */
export const splitMessageContent = (
  content: string,
  mentions?: readonly string[],
  authorId?: string | null,
  mentionedRoles?: readonly string[],
  mentionsEveryone?: boolean,
): MessageSegment[] => {
  const validUsers = mentions ? new Set(mentions) : null;
  const validRoles = mentionedRoles ? new Set(mentionedRoles) : null;
  const selfId = authorId?.toLowerCase() ?? null;
  const segments: MessageSegment[] = [];
  let lastIndex = 0;

  for (const match of content.matchAll(mentionTokenPattern())) {
    const isRole = match[1] === '&';
    const id = match[2]!.toLowerCase();
    let segment: MessageSegment;
    if (isRole) {
      if (validRoles && !validRoles.has(id)) continue;
      segment = { type: 'role', roleId: id };
    } else {
      const isSelfMention = selfId !== null && id === selfId;
      if (validUsers && !validUsers.has(id) && !isSelfMention) continue;
      segment = { type: 'mention', userId: id };
    }

    const index = match.index ?? 0;
    if (index > lastIndex) {
      segments.push({ type: 'text', value: content.slice(lastIndex, index) });
    }
    segments.push(segment);
    lastIndex = index + match[0].length;
  }

  if (lastIndex < content.length) {
    segments.push({ type: 'text', value: content.slice(lastIndex) });
  }

  if (!mentionsEveryone) return segments;
  return segments.flatMap((segment) =>
    segment.type === 'text' ? splitEveryoneText(segment.value) : [segment],
  );
};

/** Parte un texto plano en `@everyone` (palabra completa) y el resto. */
const splitEveryoneText = (value: string): MessageSegment[] => {
  const segments: MessageSegment[] = [];
  let lastIndex = 0;
  for (const match of value.matchAll(/\B@everyone\b/gi)) {
    const index = match.index ?? 0;
    if (index > lastIndex) {
      segments.push({ type: 'text', value: value.slice(lastIndex, index) });
    }
    segments.push({ type: 'everyone' });
    lastIndex = index + match[0].length;
  }
  if (lastIndex < value.length) {
    segments.push({ type: 'text', value: value.slice(lastIndex) });
  }
  return segments.length > 0 ? segments : [{ type: 'text', value }];
};

/**
 * Extrae los userIds mencionados en `content` (dedup, orden de aparición). Se usa en
 * el cliente para renderizar el mensaje optimista antes de que el backend confirme.
 */
export const extractMentionedUserIds = (content: string): string[] => {
  const ids: string[] = [];
  for (const match of content.matchAll(mentionTokenPattern())) {
    if (match[1] === '&') continue;
    const userId = match[2]!.toLowerCase();
    if (!ids.includes(userId)) ids.push(userId);
  }
  return ids;
};

/** Extrae los roleIds de `<@&roleId>` (dedup, orden de aparición). */
export const extractMentionedRoleIds = (content: string): string[] => {
  const ids: string[] = [];
  for (const match of content.matchAll(roleTokenPattern())) {
    const roleId = match[1]!.toLowerCase();
    if (!ids.includes(roleId)) ids.push(roleId);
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
 *
 * Las menciones a roles no se evalúan acá: el backend ya expandió el rol a sus
 * miembros en `mentions`, así que un miembro del rol queda cubierto.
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
  profiles[userId]?.name?.trim() || 'Usuario desconocido';

/** Nombre visible de un rol; cae al id corto si todavía no se cargaron los roles. */
export const roleMentionLabel = (roleId: string, roles: Readonly<Record<string, string>>): string =>
  roles[roleId] ?? roleId.slice(0, 8);

/**
 * `true` si la consulta activa puede completarse con `@everyone` (CA3). Se
 * compara por prefijo y sin distinguir mayúsculas: `@`, `@ev` y `@Everyone`
 * matchean; `@everyonefoo` no. El composer además exige `MENTION_EVERYONE`.
 */
export const isEveryoneMentionQuery = (query: string): boolean => {
  const needle = query.trim().toLowerCase();
  return needle.length <= 'everyone'.length && 'everyone'.startsWith(needle);
};

/**
 * Consulta de mención activa antes del cursor (el `@algo` que se está escribiendo),
 * o `null` si no hay una. `start` es el índice del `@` en el texto. Aplica tanto a
 * usuarios como a roles: el usuario escribe `@` y el composer ofrece ambos.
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

/** Filtra los roles por nombre o por prefijo del roleId (CA2). */
export const filterRoleCandidates = (
  candidates: readonly RoleMentionCandidate[],
  query: string,
  limit = 8,
): RoleMentionCandidate[] => {
  const needle = query.trim().toLowerCase();
  const matches = needle
    ? candidates.filter(
        (candidate) =>
          candidate.name.toLowerCase().includes(needle) ||
          candidate.roleId.toLowerCase().startsWith(needle),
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

/** Igual que `applyMention`, para un rol (CA2). */
export const applyRoleMention = (
  value: string,
  start: number,
  cursor: number,
  candidate: RoleMentionCandidate,
): { value: string; caret: number } => {
  const token = `${buildRoleMentionToken(candidate.roleId)} `;
  const next = `${value.slice(0, start)}${token}${value.slice(cursor)}`;
  return { value: next, caret: start + token.length };
};
