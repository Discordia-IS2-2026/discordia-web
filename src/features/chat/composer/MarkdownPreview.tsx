import { useMemo } from 'react';

import { hasMarkdown, parseMarkdown } from '@discordia/core';
import type { MentionCandidate, PublicUser, RoleMentionCandidate } from '@discordia/core';

import { MessageContent } from '../MessageContent';

interface MarkdownPreviewProps {
  text: string;
  mentionCandidates?: MentionCandidate[];
  roleCandidates?: RoleMentionCandidate[];
}

/**
 * Cómo va a quedar el mensaje mientras se escribe: aparece arriba del campo
 * solo si el borrador tiene formato (negrita, código, citas, spoilers...).
 */
export function MarkdownPreview({
  text,
  mentionCandidates = [],
  roleCandidates = [],
}: MarkdownPreviewProps) {
  const users = useMemo(
    () =>
      Object.fromEntries(
        mentionCandidates.map((candidate): [string, PublicUser] => [
          candidate.userId,
          { id: candidate.userId, name: candidate.name, avatar_url: candidate.avatarUrl ?? null },
        ]),
      ),
    [mentionCandidates],
  );
  const roleNames = useMemo(
    () => Object.fromEntries(roleCandidates.map((role) => [role.roleId, role.name])),
    [roleCandidates],
  );

  if (text.trim().length === 0 || !hasMarkdown(parseMarkdown(text))) return null;
  return (
    <section
      aria-label="Vista previa del mensaje"
      className="mb-2 max-h-48 overflow-y-auto rounded-lg border border-surface-strong bg-surface-raised px-3 py-2"
    >
      <p className="mb-1 text-[11px] font-semibold tracking-wide text-fg-subtle uppercase">
        Vista previa
      </p>
      <MessageContent
        className="text-sm text-fg-secondary"
        content={text}
        currentUserId={null}
        mentionsEveryone
        roleNames={roleNames}
        users={users}
      />
    </section>
  );
}
