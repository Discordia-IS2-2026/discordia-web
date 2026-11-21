import { useCallback, useEffect, useRef, useState } from 'react';

import { MESSAGE_MAX_LENGTH } from '../messageFormat';
import { ComposerShell } from './ComposerShell';
import { TypingIndicator } from './TypingIndicator';

const MAX_HEIGHT = 112;

interface DirectMessageInputProps {
  recipientName?: string;
  disabled?: boolean;
  /** Bloqueado o sin poder enviar: candado y este texto en lugar del placeholder. */
  disabledPlaceholder?: string;
  restoredDraft?: { content: string } | null;
  onSend: (content: string) => Promise<void>;
  /** Se llama en cada cambio con texto: el hook decide cada cuánto avisar. */
  onTyping?: () => void;
  /** Quién está escribiendo en la conversación (el otro participante). */
  typingNames?: string[];
}

/** Composer de mensajes directos: un textarea que crece con el contenido. */
export function DirectMessageInput({
  recipientName,
  disabled = false,
  disabledPlaceholder,
  restoredDraft,
  onSend,
  onTyping,
  typingNames,
}: DirectMessageInputProps) {
  const [value, setValue] = useState('');
  const [error, setError] = useState<string | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const lastRestoredRef = useRef<typeof restoredDraft>(null);
  const trimmed = value.trim();
  const canSend = !disabled && trimmed.length > 0 && trimmed.length <= MESSAGE_MAX_LENGTH;

  const resize = useCallback(() => {
    const element = textareaRef.current;
    if (!element) return;
    element.style.height = 'auto';
    element.style.height = `${Math.min(element.scrollHeight, MAX_HEIGHT)}px`;
  }, []);

  useEffect(() => {
    if (!restoredDraft || lastRestoredRef.current === restoredDraft) return;
    lastRestoredRef.current = restoredDraft;
    // Lo que se escribió mientras volvía el envío fallido se conserva abajo.
    setValue((current) => restoredDraft.content + (current ? `\n${current}` : ''));
    setError(null);
    const frame = requestAnimationFrame(resize);
    return () => cancelAnimationFrame(frame);
  }, [restoredDraft, resize]);

  const send = async () => {
    if (!canSend) return;
    setValue('');
    setError(null);
    requestAnimationFrame(resize);
    try {
      await onSend(trimmed);
    } catch (sendError) {
      setError(sendError instanceof Error ? sendError.message : 'No se pudo enviar el mensaje.');
    }
  };

  const insertEmoji = (emoji: string) => {
    const element = textareaRef.current;
    const start = element?.selectionStart ?? value.length;
    const end = element?.selectionEnd ?? value.length;
    setValue(value.slice(0, start) + emoji + value.slice(end));
    requestAnimationFrame(() => {
      element?.focus();
      element?.setSelectionRange(start + emoji.length, start + emoji.length);
      resize();
    });
  };

  return (
    <ComposerShell
      canSend={canSend}
      disabled={disabled}
      footer={error && <span className="mr-auto text-danger-300">{error}</span>}
      typing={typingNames && <TypingIndicator names={typingNames} />}
      hasText={trimmed.length > 0}
      locked={disabled && Boolean(disabledPlaceholder)}
      onInsertEmoji={insertEmoji}
      onSubmit={() => void send()}
    >
      <textarea
        aria-label={recipientName ? `Mensaje para ${recipientName}` : 'Mensaje'}
        className="block max-h-28 min-h-9 w-full resize-none bg-transparent py-2 text-sm text-fg outline-none placeholder:text-fg-faint disabled:cursor-not-allowed"
        disabled={disabled}
        maxLength={MESSAGE_MAX_LENGTH + 1}
        onChange={(event) => {
          setValue(event.target.value);
          resize();
          if (!disabled && event.target.value.trim().length > 0) onTyping?.();
        }}
        onKeyDown={(event) => {
          if (event.key === 'Enter' && !event.shiftKey) {
            event.preventDefault();
            void send();
          }
        }}
        placeholder={
          disabled && disabledPlaceholder
            ? disabledPlaceholder
            : recipientName
              ? `Mensaje a ${recipientName}`
              : 'Escribí un mensaje'
        }
        ref={textareaRef}
        rows={1}
        value={value}
      />
    </ComposerShell>
  );
}
