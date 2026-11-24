import {
  extractCustomEmojiIds,
  mentionLabel,
  roleMentionLabel,
  splitCustomEmojiText,
  splitLinks,
  splitMessageContent,
  useResolvedEmojis,
} from '@discordia/core';
import type { PublicUser } from '@discordia/core';

import { CustomEmojiImage } from '../../components/messaging/CustomEmojiImage';
import { cx } from '../../ui/cx';

const chip = 'rounded px-1 font-medium';

interface MessageContentProps {
  content: string;
  mentions?: string[];
  authorId?: string;
  mentionedRoles?: string[];
  mentionsEveryone?: boolean;
  currentUserId: string | null;
  users: Record<string, PublicUser>;
  roleNames: Record<string, string>;
  className?: string;
  /** `onPrimary`: el mensaje va sobre el color primario (burbuja propia). */
  linkTone?: 'default' | 'onPrimary';
}

/** Un mensaje de solo emojis personalizados (hasta 27, como Discord) los muestra grandes. */
const isOnlyCustomEmojis = (content: string): boolean => {
  const segments = splitCustomEmojiText(content.trim());
  const emojis = segments.filter((segment) => segment.type === 'emoji').length;
  return (
    emojis > 0 &&
    emojis <= 27 &&
    segments.every((segment) => segment.type === 'emoji' || segment.value.trim() === '')
  );
};

/**
 * Texto del mensaje con las menciones (`@usuario`, `@rol`, `@everyone`) como
 * chips, los emojis personalizados (`<:nombre:id>`) como imágenes y las URLs
 * como links (se abren en otra pestaña).
 */
export function MessageContent({
  content,
  mentions,
  authorId,
  mentionedRoles,
  mentionsEveryone,
  currentUserId,
  users,
  roleNames,
  className,
  linkTone = 'default',
}: MessageContentProps) {
  const emojis = useResolvedEmojis(extractCustomEmojiIds(content));
  const jumbo = isOnlyCustomEmojis(content);
  return (
    <p className={cx('break-words whitespace-pre-wrap', className)}>
      {splitMessageContent(content, mentions, authorId, mentionedRoles, mentionsEveryone).map(
        (segment, index) => {
          if (segment.type === 'mention') {
            const own = segment.userId === currentUserId;
            return (
              <span
                className={cx(
                  chip,
                  own ? 'bg-warning-500/20 text-warning-300' : 'bg-primary-500/15 text-primary-200',
                )}
                data-mention={own ? 'own' : 'user'}
                key={`mention-${index}`}
              >
                @{mentionLabel(segment.userId, users)}
              </span>
            );
          }
          if (segment.type === 'role') {
            return (
              <span
                className={cx(chip, 'bg-secondary-500/15 text-primary-200')}
                data-mention="role"
                key={`role-${index}`}
              >
                @{roleMentionLabel(segment.roleId, roleNames)}
              </span>
            );
          }
          if (segment.type === 'everyone') {
            return (
              <span
                className={cx(chip, 'bg-warning-500/15 text-warning-300')}
                data-mention="everyone"
                key={`everyone-${index}`}
              >
                @everyone
              </span>
            );
          }
          return (
            <span key={`text-${index}`}>
              {splitLinks(segment.value).map((piece, pieceIndex) =>
                piece.type === 'link' ? (
                  <a
                    className={cx(
                      'break-all hover:underline',
                      linkTone === 'onPrimary' ? 'text-fg underline' : 'text-primary-300',
                    )}
                    href={piece.url}
                    key={`link-${pieceIndex}`}
                    rel="noopener noreferrer nofollow"
                    target="_blank"
                  >
                    {piece.url}
                  </a>
                ) : (
                  splitCustomEmojiText(piece.value).map((part, partIndex) =>
                    part.type === 'emoji' ? (
                      <CustomEmojiImage
                        emoji={emojis[part.id]}
                        jumbo={jumbo}
                        key={`emoji-${pieceIndex}-${partIndex}`}
                        name={part.name}
                      />
                    ) : (
                      part.value
                    ),
                  )
                ),
              )}
            </span>
          );
        },
      )}
    </p>
  );
}
