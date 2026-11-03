import type { MentionCandidate, RoleMentionCandidate } from '@discordia/core';

import { Avatar } from '../../../ui/Avatar';
import { cx } from '../../../ui/cx';

/** Opción del autocompletado: un miembro, un rol o `@everyone`. */
export type MentionSuggestion =
  | { kind: 'user'; candidate: MentionCandidate }
  | { kind: 'role'; candidate: RoleMentionCandidate }
  | { kind: 'everyone' };

const suggestionKey = (suggestion: MentionSuggestion) =>
  suggestion.kind === 'user'
    ? `user-${suggestion.candidate.userId}`
    : suggestion.kind === 'role'
      ? `role-${suggestion.candidate.roleId}`
      : 'everyone';

interface MentionAutocompleteProps {
  suggestions: MentionSuggestion[];
  highlighted: number;
  onPick: (suggestion: MentionSuggestion) => void;
}

/** Lista de menciones sobre el composer; se elige con flechas y Enter o con el mouse. */
export function MentionAutocomplete({
  suggestions,
  highlighted,
  onPick,
}: MentionAutocompleteProps) {
  return (
    <ul
      aria-label="Menciones"
      className="absolute right-3 bottom-full left-3 z-20 mb-2 max-h-64 animate-card-in overflow-y-auto rounded-2xl border border-white/10 bg-surface-raised p-1 shadow-2xl md:right-6 md:left-6"
      role="listbox"
    >
      {suggestions.map((suggestion, index) => {
        const active = index === highlighted;
        const name = suggestion.kind === 'everyone' ? 'everyone' : suggestion.candidate.name;
        return (
          <li key={suggestionKey(suggestion)}>
            <button
              aria-selected={active}
              className={cx(
                'flex w-full items-center gap-2 rounded-xl px-2 py-1.5 text-left text-sm',
                active
                  ? 'bg-primary-500/15 text-primary-200'
                  : 'text-fg-secondary hover:bg-white/5',
              )}
              onMouseDown={(event) => {
                event.preventDefault();
                onPick(suggestion);
              }}
              role="option"
              type="button"
            >
              {suggestion.kind === 'user' ? (
                <Avatar
                  className="h-6 w-6 rounded-full text-[10px]"
                  id={suggestion.candidate.userId}
                  name={suggestion.candidate.name}
                  size="sm"
                  src={suggestion.candidate.avatarUrl}
                />
              ) : (
                <span
                  aria-hidden="true"
                  className="grid h-6 w-6 place-items-center rounded-full bg-white/5 text-xs text-fg-muted"
                >
                  @
                </span>
              )}
              <span className="font-semibold">@{name}</span>
              {suggestion.kind !== 'user' && (
                <span aria-hidden="true" className="ml-auto text-[10px] text-fg-faint uppercase">
                  {suggestion.kind === 'role' ? 'rol' : 'todos'}
                </span>
              )}
            </button>
          </li>
        );
      })}
    </ul>
  );
}
