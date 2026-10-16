import { useRef, useState } from 'react';
import type { ChangeEvent, KeyboardEvent } from 'react';

import { activeMentionQuery, applyMention, filterMentionCandidates } from '@discordia/core';
import type { MentionCandidate } from '@discordia/core';

const MAX_CONTENT_LENGTH = 2000;

interface MessageComposerProps {
  channelName: string | undefined;
  disabled?: boolean;
  onSend: (content: string) => Promise<void>;
  /** A quiénes se puede mencionar con `@` en este canal (miembros del servidor). */
  mentionCandidates?: MentionCandidate[];
}

export function MessageComposer({
  channelName,
  disabled = false,
  onSend,
  mentionCandidates = [],
}: MessageComposerProps) {
  const [value, setValue] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [mention, setMention] = useState<{ start: number; query: string } | null>(null);
  const [activeIndex, setActiveIndex] = useState(0);
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  const trimmed = value.trim();
  const canSend = !disabled && trimmed.length > 0 && trimmed.length <= MAX_CONTENT_LENGTH;

  const candidates = mention ? filterMentionCandidates(mentionCandidates, mention.query) : [];
  const isMentionOpen = !disabled && mention !== null && candidates.length > 0;
  const highlighted = Math.min(activeIndex, Math.max(0, candidates.length - 1));

  const resize = () => {
    const element = textareaRef.current;
    if (!element) return;
    element.style.height = 'auto';
    element.style.height = `${Math.min(element.scrollHeight, 160)}px`;
  };

  const syncMention = (nextValue: string, cursor: number) => {
    setMention(activeMentionQuery(nextValue, cursor));
    setActiveIndex(0);
  };

  const handleChange = (event: ChangeEvent<HTMLTextAreaElement>) => {
    const nextValue = event.target.value;
    setValue(nextValue);
    resize();
    syncMention(nextValue, event.target.selectionStart ?? nextValue.length);
  };

  const insertMention = (candidate: MentionCandidate) => {
    if (!mention) return;
    const element = textareaRef.current;
    const cursor = element?.selectionStart ?? value.length;
    const { value: nextValue, caret } = applyMention(value, mention.start, cursor, candidate);
    setValue(nextValue);
    setMention(null);
    setActiveIndex(0);
    requestAnimationFrame(() => {
      element?.focus();
      element?.setSelectionRange(caret, caret);
      resize();
    });
  };

  const handleSend = async () => {
    if (!canSend) return;
    setValue('');
    setMention(null);
    setError(null);
    requestAnimationFrame(resize);
    try {
      await onSend(trimmed);
    } catch (sendError) {
      setError(sendError instanceof Error ? sendError.message : 'No se pudo enviar el mensaje.');
    }
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (isMentionOpen) {
      if (event.key === 'ArrowDown') {
        event.preventDefault();
        setActiveIndex((current) => (current + 1) % candidates.length);
        return;
      }
      if (event.key === 'ArrowUp') {
        event.preventDefault();
        setActiveIndex((current) => (current - 1 + candidates.length) % candidates.length);
        return;
      }
      if (event.key === 'Enter' || event.key === 'Tab') {
        event.preventDefault();
        insertMention(candidates[highlighted]);
        return;
      }
      if (event.key === 'Escape') {
        event.preventDefault();
        setMention(null);
        return;
      }
    }

    if (event.key === 'Enter' && !event.shiftKey) {
      event.preventDefault();
      void handleSend();
    }
  };

  return (
    <div className="chat-composer">
      {isMentionOpen && (
        <ul aria-label="Menciones" className="mention-autocomplete" role="listbox">
          {candidates.map((candidate, index) => (
            <li key={candidate.userId}>
              <button
                aria-selected={index === highlighted}
                className={`mention-option${index === highlighted ? ' active' : ''}`}
                onMouseDown={(event) => {
                  event.preventDefault();
                  insertMention(candidate);
                }}
                role="option"
                type="button"
              >
                @{candidate.name}
              </button>
            </li>
          ))}
        </ul>
      )}
      <form
        onSubmit={(event) => {
          event.preventDefault();
          void handleSend();
        }}
      >
        <textarea
          aria-label={channelName ? `Mensaje para #${channelName}` : 'Mensaje'}
          disabled={disabled}
          maxLength={MAX_CONTENT_LENGTH + 1}
          onChange={handleChange}
          onKeyDown={handleKeyDown}
          placeholder={channelName ? `Escribe en #${channelName}` : 'Escribe un mensaje'}
          ref={textareaRef}
          rows={1}
          value={value}
        />
        <button className="chat-send-button" disabled={!canSend} type="submit">
          Enviar
        </button>
      </form>
      <div className="chat-composer-footer">
        {error && <span className="message-error">{error}</span>}
        <span className="chat-counter">
          {value.length}/{MAX_CONTENT_LENGTH}
        </span>
      </div>
    </div>
  );
}
