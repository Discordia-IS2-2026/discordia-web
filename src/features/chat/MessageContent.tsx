import { mentionLabel, roleMentionLabel, splitMessageContent } from '@discordia/core';
import type { PublicUser } from '@discordia/core';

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
}

/** Texto del mensaje con las menciones (`@usuario`, `@rol`, `@everyone`) como chips. */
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
}: MessageContentProps) {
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
          return <span key={`text-${index}`}>{segment.value}</span>;
        },
      )}
    </p>
  );
}
