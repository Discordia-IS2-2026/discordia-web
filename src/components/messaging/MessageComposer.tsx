import { useRef, useState } from 'react';
import type { KeyboardEvent } from 'react';

const MAX_CONTENT_LENGTH = 2000;

interface MessageComposerProps {
  channelName: string | undefined;
  disabled?: boolean;
  recipientName?: string;
  onSend: (content: string) => Promise<void>;
}

export function MessageComposer({
  channelName,
  recipientName,
  disabled = false,
  onSend,
}: MessageComposerProps) {
  const [value, setValue] = useState('');
  const [error, setError] = useState<string | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  const trimmed = value.trim();
  const canSend = !disabled && trimmed.length > 0 && trimmed.length <= MAX_CONTENT_LENGTH;

  const resize = () => {
    const element = textareaRef.current;
    if (!element) return;
    element.style.overflowY = 'hidden';
    element.style.height = 'auto';
    const contentHeight = element.scrollHeight;
    element.style.height = `${Math.min(contentHeight, 160)}px`;
    element.style.overflowY = contentHeight > 160 ? 'auto' : 'hidden';
  };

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
    <div className="chat-composer">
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
            recipientName
              ? `Escribe a ${recipientName}`
              : channelName
                ? `Escribe en #${channelName}`
                : 'Escribe un mensaje'
          }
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
