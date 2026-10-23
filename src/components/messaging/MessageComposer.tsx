import { useEffect, useId, useRef, useState } from 'react';
import type { ClipboardEvent, FormEvent, KeyboardEvent } from 'react';

import {
  filterMentionCandidates,
  filterRoleCandidates,
  isEveryoneMentionQuery,
} from '@discordia/core';
import type { MentionCandidate, RoleMentionCandidate } from '@discordia/core';

const MAX_CONTENT_LENGTH = 2000;

interface MessageComposerProps {
  channelName: string | undefined;
  disabled?: boolean;
  disabledReason?: string;
  disabledPlaceholder?: string;
  restoredDraft?: { content: string } | null;
  onSend: (content: string) => Promise<void>;
  /** A quiénes se puede mencionar con `@` en este canal (miembros del servidor). */
  mentionCandidates?: MentionCandidate[];
  /** Roles del servidor que se pueden mencionar con `@` (CA2). */
  roleCandidates?: RoleMentionCandidate[];
  /** `true` si el usuario tiene MENTION_EVERYONE (CA3). */
  canMentionEveryone?: boolean;
}

/** Opción del autocompletado: un miembro, un rol o `@everyone`. */
type MentionSuggestion =
  | { kind: 'user'; candidate: MentionCandidate }
  | { kind: 'role'; candidate: RoleMentionCandidate }
  | { kind: 'everyone' };

/**
 * Composer tipo Discord: un editor `contenteditable` donde las menciones se ven como
 * chips `@Nombre` (con avatar) en vez del token crudo `<@userId>`. Al enviar se
 * serializa a la representación de alambre (`<@userId>`), que es lo que valida y
 * persiste el backend.
 */

/** Serializa el editor a la representación de alambre (`<@userId>` / `<@&roleId>`). */
const serializeEditor = (editor: HTMLElement | null): string => {
  if (!editor) return '';
  let out = '';
  editor.childNodes.forEach((node) => {
    if (node.nodeType === Node.TEXT_NODE) {
      out += node.nodeValue ?? '';
    } else if (node instanceof HTMLElement) {
      if (node.dataset.userId) out += `<@${node.dataset.userId}>`;
      else if (node.dataset.roleId) out += `<@&${node.dataset.roleId}>`;
      else if (node.tagName === 'BR') out += '\n';
      else out += serializeEditor(node);
    }
  });
  return out;
};

interface ActiveMention {
  node: Text;
  start: number;
  end: number;
  query: string;
}

/** Lee la consulta `@algo` que se está escribiendo justo antes del caret. */
const readActiveMention = (editor: HTMLElement | null): ActiveMention | null => {
  const selection = window.getSelection();
  if (!editor || !selection || selection.rangeCount === 0) return null;
  const range = selection.getRangeAt(0);
  if (!range.collapsed || !editor.contains(range.startContainer)) return null;
  const node = range.startContainer;
  if (node.nodeType !== Node.TEXT_NODE) return null;
  const end = range.startOffset;
  const before = (node.nodeValue ?? '').slice(0, end);
  const match = /(^|\s)@([^\s@]*)$/.exec(before);
  if (!match) return null;
  const query = match[2] ?? '';
  return { node: node as Text, start: end - query.length - 1, end, query };
};

/** Construye el chip visible de una mención (avatar + `@Nombre`). */
const buildChip = (candidate: MentionCandidate): HTMLSpanElement => {
  const chip = document.createElement('span');
  chip.className = 'mention-chip';
  chip.contentEditable = 'false';
  chip.dataset.userId = candidate.userId;
  if (candidate.avatarUrl) {
    const img = document.createElement('img');
    img.alt = '';
    img.src = candidate.avatarUrl;
    chip.appendChild(img);
  }
  const label = document.createElement('span');
  label.className = 'mention-chip-label';
  label.textContent = `@${candidate.name}`;
  chip.appendChild(label);
  return chip;
};

/** Construye el chip visible de una mención de rol (`@Nombre`). */
const buildRoleChip = (candidate: RoleMentionCandidate): HTMLSpanElement => {
  const chip = document.createElement('span');
  chip.className = 'mention-chip mention-chip-role';
  chip.contentEditable = 'false';
  chip.dataset.roleId = candidate.roleId;
  const label = document.createElement('span');
  label.className = 'mention-chip-label';
  label.textContent = `@${candidate.name}`;
  chip.appendChild(label);
  return chip;
};

const placeCaretAfter = (node: Node): void => {
  const selection = window.getSelection();
  if (!selection) return;
  const range = document.createRange();
  range.setStartAfter(node);
  range.collapse(true);
  selection.removeAllRanges();
  selection.addRange(range);
};

const insertTextAtCaret = (value: string): void => {
  const selection = window.getSelection();
  if (!selection || selection.rangeCount === 0) return;
  const range = selection.getRangeAt(0);
  range.deleteContents();
  const node = document.createTextNode(value);
  range.insertNode(node);
  placeCaretAfter(node);
};

export function MessageComposer({
  channelName,
  disabled = false,
  disabledReason,
  disabledPlaceholder,
  restoredDraft,
  onSend,
  mentionCandidates = [],
  roleCandidates = [],
  canMentionEveryone = false,
}: MessageComposerProps) {
  const disabledDescriptionId = useId();
  const placeholder =
    disabled && disabledPlaceholder
      ? disabledPlaceholder
      : channelName
        ? `Escribe en #${channelName}`
        : 'Escribe un mensaje';
  const [text, setText] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [mention, setMention] = useState<{ start: number; query: string } | null>(null);
  const [activeIndex, setActiveIndex] = useState(0);
  const editorRef = useRef<HTMLDivElement>(null);
  const lastSentRef = useRef<{ content: string; nodes: Node[] } | null>(null);
  const lastRestoredRef = useRef<typeof restoredDraft>(null);

  useEffect(() => {
    const editor = editorRef.current;
    if (!editor || !restoredDraft || restoredDraft === lastRestoredRef.current) return;
    lastRestoredRef.current = restoredDraft;
    const fragment = document.createDocumentFragment();
    if (lastSentRef.current?.content === restoredDraft.content) {
      lastSentRef.current.nodes.forEach((node) => fragment.appendChild(node.cloneNode(true)));
    } else {
      fragment.appendChild(document.createTextNode(restoredDraft.content));
    }
    if (serializeEditor(editor)) fragment.appendChild(document.createTextNode('\n'));
    editor.prepend(fragment);
    setText(serializeEditor(editor));
    setMention(null);
    setError(null);
  }, [restoredDraft]);

  const trimmed = text.trim();
  const canSend = !disabled && trimmed.length > 0 && trimmed.length <= MAX_CONTENT_LENGTH;

  const candidates: MentionSuggestion[] = mention
    ? [
        ...filterMentionCandidates(mentionCandidates, mention.query).map(
          (candidate): MentionSuggestion => ({ kind: 'user', candidate }),
        ),
        ...filterRoleCandidates(roleCandidates, mention.query).map(
          (candidate): MentionSuggestion => ({ kind: 'role', candidate }),
        ),
        ...(canMentionEveryone && isEveryoneMentionQuery(mention.query)
          ? [{ kind: 'everyone' } as const]
          : []),
      ]
    : [];
  const isMentionOpen = !disabled && mention !== null && candidates.length > 0;
  const highlighted = Math.min(activeIndex, Math.max(0, candidates.length - 1));

  const syncFromEditor = () => {
    const editor = editorRef.current;
    const active = readActiveMention(editor);
    setText(serializeEditor(editor));
    setMention(active ? { start: active.start, query: active.query } : null);
    setActiveIndex(0);
  };

  const insertMention = (suggestion: MentionSuggestion) => {
    if (disabled) return;
    const editor = editorRef.current;
    const active = readActiveMention(editor);
    if (!editor || !active) return;
    const range = document.createRange();
    range.setStart(active.node, active.start);
    range.setEnd(active.node, active.end);
    range.deleteContents();

    if (suggestion.kind === 'everyone') {
      // `@everyone` viaja como texto plano: no tiene token de alambre propio.
      const node = document.createTextNode('@everyone ');
      range.insertNode(node);
      placeCaretAfter(node);
    } else {
      const chip =
        suggestion.kind === 'user'
          ? buildChip(suggestion.candidate)
          : buildRoleChip(suggestion.candidate);
      range.insertNode(chip);
      const space = document.createTextNode(' ');
      chip.after(space);
      placeCaretAfter(space);
    }
    editor.focus();

    setText(serializeEditor(editor));
    setMention(null);
    setActiveIndex(0);
  };

  const clearEditor = () => {
    const editor = editorRef.current;
    if (editor) editor.textContent = '';
    setText('');
    setMention(null);
  };

  const handleSend = async () => {
    if (!canSend) return;
    const content = serializeEditor(editorRef.current).trim();
    lastSentRef.current = {
      content,
      nodes: Array.from(editorRef.current?.childNodes ?? []).map((node) => node.cloneNode(true)),
    };
    clearEditor();
    setError(null);
    try {
      await onSend(content);
    } catch (sendError) {
      setError(sendError instanceof Error ? sendError.message : 'No se pudo enviar el mensaje.');
    }
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (disabled) {
      event.preventDefault();
      return;
    }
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
      return;
    }

    if (event.key === 'Enter' && event.shiftKey) {
      event.preventDefault();
      insertTextAtCaret('\n');
      syncFromEditor();
    }
  };

  const handlePaste = (event: ClipboardEvent<HTMLDivElement>) => {
    event.preventDefault();
    if (disabled) return;
    const pasted = event.clipboardData.getData('text/plain');
    if (pasted) insertTextAtCaret(pasted);
    syncFromEditor();
  };

  return (
    <div className={`chat-composer${disabled ? ' channel-composer-disabled' : ''}`}>
      {isMentionOpen && (
        <ul aria-label="Menciones" className="mention-autocomplete" role="listbox">
          {candidates.map((suggestion, index) => (
            <li
              key={
                suggestion.kind === 'user'
                  ? `user-${suggestion.candidate.userId}`
                  : suggestion.kind === 'role'
                    ? `role-${suggestion.candidate.roleId}`
                    : 'everyone'
              }
            >
              <button
                aria-selected={index === highlighted}
                className={`mention-option${index === highlighted ? ' active' : ''}`}
                onMouseDown={(event) => {
                  event.preventDefault();
                  insertMention(suggestion);
                }}
                role="option"
                type="button"
              >
                {suggestion.kind === 'user' ? (
                  <span aria-hidden="true" className="mention-option-avatar">
                    {suggestion.candidate.avatarUrl ? (
                      <img alt="" height={24} src={suggestion.candidate.avatarUrl} width={24} />
                    ) : (
                      suggestion.candidate.name.slice(0, 1).toUpperCase()
                    )}
                  </span>
                ) : (
                  <span aria-hidden="true" className="mention-option-avatar mention-option-role">
                    @
                  </span>
                )}
                <span className="mention-option-name">
                  @{suggestion.kind === 'everyone' ? 'everyone' : suggestion.candidate.name}
                </span>
                {suggestion.kind !== 'user' && (
                  <span aria-hidden="true" className="mention-option-kind">
                    {suggestion.kind === 'role' ? 'rol' : 'todos'}
                  </span>
                )}
              </button>
            </li>
          ))}
        </ul>
      )}
      <form
        onSubmit={(event: FormEvent) => {
          event.preventDefault();
          void handleSend();
        }}
      >
        {disabled && disabledPlaceholder && (
          <svg
            aria-hidden="true"
            className="channel-composer-ban"
            focusable="false"
            width="20"
            height="20"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
          >
            <circle cx="12" cy="12" r="9" />
            <path d="m5.6 5.6 12.8 12.8" />
          </svg>
        )}
        <div
          aria-label={channelName ? `Mensaje para #${channelName}` : 'Mensaje'}
          aria-describedby={disabled && disabledReason ? disabledDescriptionId : undefined}
          aria-placeholder={placeholder}
          aria-multiline="true"
          aria-disabled={disabled}
          className="chat-input"
          contentEditable={!disabled}
          data-placeholder={placeholder}
          onInput={syncFromEditor}
          onKeyDown={handleKeyDown}
          onPaste={handlePaste}
          ref={editorRef}
          role="textbox"
          suppressContentEditableWarning
        />
        <button className="chat-send-button" disabled={!canSend} type="submit">
          Enviar
        </button>
      </form>
      {disabled && disabledReason && disabledPlaceholder && (
        <span className="visually-hidden" id={disabledDescriptionId}>
          {disabledReason}
        </span>
      )}
      <div className="chat-composer-footer">
        {disabled && disabledReason && !disabledPlaceholder && (
          <span id={disabledDescriptionId} role="status">
            {disabledReason}
          </span>
        )}
        {error && <span className="message-error">{error}</span>}
        <span className="chat-counter">
          {text.length}/{MAX_CONTENT_LENGTH}
        </span>
      </div>
    </div>
  );
}
