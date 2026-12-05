import { useCallback, useEffect, useRef, useState } from 'react';

import type { AttachmentFile, Gif } from '@discordia/core';

import { rememberEmojisInText } from '../../../components/messaging/recentEmojis';
import { MESSAGE_MAX_LENGTH } from '../messageFormat';
import { ComposerShell } from './ComposerShell';
import { MarkdownPreview } from './MarkdownPreview';
import { TypingIndicator } from './TypingIndicator';
import { filesFromClipboard, useComposerAttachments } from './useComposerAttachments';
import { MessageLengthCounter } from './MessageLengthCounter';
import { useTooLongNotice } from './useTooLongNotice';

const MAX_HEIGHT = 112;

interface DirectMessageInputProps {
  recipientName?: string;
  disabled?: boolean;
  /** Bloqueado o sin poder enviar: candado y este texto en lugar del placeholder. */
  disabledPlaceholder?: string;
  restoredDraft?: { content: string } | null;
  /** `attachments`: archivos elegidos (con al menos uno, `content` puede ir vacío). */
  onSend: (content: string, attachments: AttachmentFile[]) => Promise<void>;
  /** Manda un GIF de GIPHY. Sin esto no hay botón GIF. */
  onSendGif?: (gif: Gif) => Promise<void>;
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
  onSendGif,
  onTyping,
  typingNames,
}: DirectMessageInputProps) {
  const [value, setValue] = useState('');
  const [error, setError] = useState<string | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const lastRestoredRef = useRef<typeof restoredDraft>(null);
  const files = useComposerAttachments();
  const trimmed = value.trim();
  const hasContent = trimmed.length > 0 || files.attachments.length > 0;
  // Pasado del largo máximo no se envía (CA4); intentarlo (botón o Enter) avisa.
  const tooLong = !disabled && trimmed.length > MESSAGE_MAX_LENGTH;
  const canSend = !disabled && hasContent && !tooLong;
  const showTooLong = useTooLongNotice(tooLong);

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
    if (tooLong) {
      showTooLong();
      return;
    }
    if (!canSend) return;
    setValue('');
    setError(null);
    requestAnimationFrame(resize);
    const attachments = files.take();
    try {
      await onSend(trimmed, attachments);
      rememberEmojisInText(trimmed);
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
      fullWidth
      footer={
        <>
          {error && <span className="mr-auto text-danger-300">{error}</span>}
          <MessageLengthCounter length={value.length} />
        </>
      }
      typing={typingNames && <TypingIndicator names={typingNames} />}
      hasText={hasContent}
      attachments={files.attachments}
      onAddFiles={files.add}
      onRemoveAttachment={files.remove}
      onSendGif={
        onSendGif &&
        ((gif) => {
          setError(null);
          onSendGif(gif).catch((sendError: unknown) =>
            setError(sendError instanceof Error ? sendError.message : 'No se pudo enviar el GIF.'),
          );
        })
      }
      locked={disabled && Boolean(disabledPlaceholder)}
      onBlockedSend={tooLong ? showTooLong : undefined}
      onInsertEmoji={insertEmoji}
      onSubmit={() => void send()}
      preview={<MarkdownPreview text={value} />}
    >
      <textarea
        aria-label={recipientName ? `Mensaje para ${recipientName}` : 'Mensaje'}
        className="block max-h-28 min-h-9 w-full resize-none bg-transparent py-2 text-sm text-fg outline-none placeholder:text-fg-faint disabled:cursor-not-allowed"
        disabled={disabled}
        onChange={(event) => {
          setValue(event.target.value);
          resize();
          if (!disabled && event.target.value.trim().length > 0) onTyping?.();
        }}
        onPaste={(event) => {
          if (disabled) return;
          const pastedFiles = filesFromClipboard(event.clipboardData);
          if (pastedFiles.length === 0) return;
          event.preventDefault();
          files.add(pastedFiles);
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
