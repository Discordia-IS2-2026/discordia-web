import type { PublicUser } from '../types/user';
import { customEmojisAsText } from '../emojis/customEmojis';
import { mentionLabel, roleMentionLabel } from '../mentions/mentions';

/**
 * Texto de una línea para la cita de una respuesta: los tokens de mención
 * (`<@userId>`, `<@&roleId>`) pasan a `@Nombre` / `@Rol`, los emojis
 * personalizados (`<:nombre:id>`) a `:nombre:` y los saltos de línea a espacios. El recorte visual lo hace la UI (truncate / numberOfLines).
 */
export function replyExcerpt(
  content: string,
  profiles: Record<string, PublicUser>,
  roleNames: Readonly<Record<string, string>> = {},
): string {
  return customEmojisAsText(content)
    .replace(
      /<@&([^>\s]+)>/g,
      (_token, roleId: string) => `@${roleMentionLabel(roleId, roleNames)}`,
    )
    .replace(/<@([^>&\s]+)>/g, (_token, userId: string) => `@${mentionLabel(userId, profiles)}`)
    .replace(/\s+/g, ' ')
    .trim();
}
