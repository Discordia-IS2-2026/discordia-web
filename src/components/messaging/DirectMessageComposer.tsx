import { useCallback, useEffect, useRef, useState } from 'react';
import type { KeyboardEvent } from 'react';

const MAX_CONTENT_LENGTH = 2000;

/**
 * Compositor de mensajes directos: un `<textarea>` que crece con el contenido.
 * Muestra el destinatario, se bloquea con candado cuando no se puede enviar
 * (`disabledPlaceholder`) y recupera el borrador de un envío fallido
 * (`restoredDraft`). Los canales usan MessageComposer (con menciones).
 */
interface DirectMessageComposerProps {
  channelName: string | undefined;
  disabled?: boolean;
  recipientName?: string;
  disabledPlaceholder?: string;
  restoredDraft?: { content: string } | null;
  onSend: (content: string) => Promise<void>;
}

export function DirectMessageComposer({
  channelName,
  recipientName,
  disabledPlaceholder,
  restoredDraft,
  disabled = false,
  onSend,
}: DirectMessageComposerProps) {
  const [value, setValue] = useState('');
  const [error, setError] = useState<string | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const lastRestoredRef = useRef<typeof restoredDraft>(null);

  const trimmed = value.trim();
  const canSend = !disabled && trimmed.length > 0 && trimmed.length <= MAX_CONTENT_LENGTH;

  const resize = useCallback(() => {
    const element = textareaRef.current;
    if (!element) return;
    element.style.overflowY = 'hidden';
    element.style.height = 'auto';
    const contentHeight = element.scrollHeight;
    element.style.height = `${Math.min(contentHeight, 160)}px`;
    element.style.overflowY = contentHeight > 160 ? 'auto' : 'hidden';
  }, []);

  useEffect(() => {
    if (!restoredDraft || lastRestoredRef.current === restoredDraft) return;
    lastRestoredRef.current = restoredDraft;
    // Preserve anything already typed while the previous send was in flight.
    setValue((current) => restoredDraft.content + (current ? `\n${current}` : ''));
    setError(null);
    const frame = requestAnimationFrame(resize);
    return () => cancelAnimationFrame(frame);
  }, [restoredDraft, resize]);

  const handleSend = async () => {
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

  const handleKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.key === 'Enter' && !event.shiftKey) {
      event.preventDefault();
      void handleSend();
    }
  };

  return (
    <div
      className={`chat-composer${disabled && disabledPlaceholder ? ' chat-composer-locked' : ''}`}
    >
      <form
        onSubmit={(event) => {
          event.preventDefault();
          void handleSend();
        }}
      >
        <textarea
          aria-label={
            recipientName
              ? `Mensaje para ${recipientName}`
              : channelName
                ? `Mensaje para #${channelName}`
                : 'Mensaje'
          }
          disabled={disabled}
          maxLength={MAX_CONTENT_LENGTH + 1}
          onChange={(event) => {
            setValue(event.target.value);
            resize();
          }}
          onKeyDown={handleKeyDown}
          placeholder={
            disabled && disabledPlaceholder
              ? disabledPlaceholder
              : recipientName
                ? `Escribe a ${recipientName}`
                : channelName
                  ? `Escribe en #${channelName}`
                  : 'Escribe un mensaje'
          }
          ref={textareaRef}
          rows={1}
          value={value}
        />
        {disabled && disabledPlaceholder ? (
          <span className="chat-send-locked" aria-hidden="true">
            <svg
              width="20"
              height="20"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.8"
            >
              <rect x="5" y="10" width="14" height="11" rx="2" />
              <path d="M8 10V7a4 4 0 0 1 8 0v3m-4 4v3" />
            </svg>
          </span>
        ) : (
          <button className="chat-send-button" disabled={!canSend} type="submit">
            Enviar
          </button>
        )}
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
