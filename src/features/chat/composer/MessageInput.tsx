import { useEffect, useId, useRef, useState } from 'react';
import type { ClipboardEvent, KeyboardEvent } from 'react';

import {
  getCachedEmoji,
  parseCustomEmojiToken,
  BOT_COMMAND_PREFIX,
  filterBotCommands,
  filterMentionCandidates,
  filterRoleCandidates,
  isEveryoneMentionQuery,
  MUSIC_BOT_COMMANDS,
  readCommandQuery,
} from '@discordia/core';
import type {
  BotCommand,
  MentionCandidate,
  PublicUser,
  RoleMentionCandidate,
} from '@discordia/core';

import { rememberEmojisInText } from '../../../components/messaging/recentEmojis';
import { cx } from '../../../ui/cx';
import { MESSAGE_MAX_LENGTH } from '../messageFormat';
import { CommandAutocomplete } from './CommandAutocomplete';
import type { AttachmentFile, Gif } from '@discordia/core';

import { ComposerShell } from './ComposerShell';
import { TypingIndicator } from './TypingIndicator';
import { filesFromClipboard, useComposerAttachments } from './useComposerAttachments';
import { MessageLengthCounter } from './MessageLengthCounter';
import { useTooLongNotice } from './useTooLongNotice';
import {
  buildChip,
  buildRoleChip,
  insertNodeAtCaret,
  insertTextAtCaret,
  buildEmojiChip,
  placeCaretAfter,
  readActiveMention,
  serializeEditor,
} from './editorDom';
import { MentionAutocomplete } from './MentionAutocomplete';
import { MarkdownPreview } from './MarkdownPreview';
import { ReplyBanner } from './ReplyBanner';
import type { MentionSuggestion } from './MentionAutocomplete';

interface MessageInputProps {
  channelName: string | undefined;
  disabled?: boolean;
  disabledReason?: string;
  disabledPlaceholder?: string;
  /**
   * Aislado temporalmente: la barra muestra `text` en el amarillo de aviso (accesible
   * con aria-describedby) y tocarla, apretar Enter o tocar Regalo o Emoji llama a
   * `onAttempt` (el aviso de por qué no puede escribir). Implica `disabled`.
   */
  blockedNotice?: { text: string; onAttempt: () => void } | null;
  /** Borrador de un envío rechazado: vuelve al principio del campo. */
  restoredDraft?: { content: string } | null;
  /** `attachments`: archivos elegidos (con al menos uno, `content` puede ir vacío). */
  onSend: (content: string, attachments: AttachmentFile[]) => Promise<void>;
  /** Manda un GIF de GIPHY. Sin esto no hay botón GIF. */
  onSendGif?: (gif: Gif) => Promise<void>;
  /** A quiénes se puede mencionar con `@` en este canal (miembros del servidor). */
  mentionCandidates?: MentionCandidate[];
  /** Roles del servidor que se pueden mencionar con `@` (CA2). */
  roleCandidates?: RoleMentionCandidate[];
  /** `true` si el usuario tiene MENTION_EVERYONE (CA3). */
  canMentionEveryone?: boolean;
  /**
   * El bot de música si es miembro del servidor: al escribir `!` al principio se
   * sugieren sus comandos. `null`/ausente = no se sugiere nada.
   */
  commandBot?: PublicUser | null;
  /** Respuesta en curso: muestra "Respondiendo a …" arriba del campo. */
  replyingTo?: ReplyingTo | null;
  onToggleMentionReplied?: () => void;
  onCancelReply?: () => void;
  /** Se llama en cada cambio con texto: el hook decide cada cuánto avisar al canal. */
  onTyping?: () => void;
  /** Quiénes están escribiendo en el canal (sin el usuario actual). */
  typingNames?: string[];
  /** Abre "Crear encuesta" desde el "+" del composer. */
  onCreatePoll?: () => void;
}

/** A quién se está respondiendo desde el composer. */
export interface ReplyingTo {
  messageId: string;
  authorName: string;
  /** false si es un mensaje propio: no hay a quién mencionar. */
  canMention: boolean;
  mentionReplied: boolean;
}

/** Composer de canal: menciones como chips, Enter envía y Shift+Enter agrega una línea. */
export function MessageInput({
  channelName,
  disabled: disabledProp = false,
  disabledReason: disabledReasonProp,
  disabledPlaceholder: disabledPlaceholderProp,
  blockedNotice = null,
  restoredDraft,
  onSend,
  onSendGif,
  mentionCandidates = [],
  roleCandidates = [],
  canMentionEveryone = false,
  commandBot = null,
  replyingTo = null,
  onToggleMentionReplied,
  onCancelReply,
  onTyping,
  typingNames,
  onCreatePoll,
}: MessageInputProps) {
  const reasonId = useId();
  const disabled = disabledProp || blockedNotice !== null;
  const disabledReason = blockedNotice?.text ?? disabledReasonProp;
  const disabledPlaceholder = blockedNotice?.text ?? disabledPlaceholderProp;
  const placeholder =
    disabled && disabledPlaceholder
      ? disabledPlaceholder
      : channelName
        ? `Mensaje #${channelName}`
        : 'Escribí un mensaje';
  const [text, setText] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [mention, setMention] = useState<{ query: string } | null>(null);
  const [activeIndex, setActiveIndex] = useState(0);
  // Escape cierra las sugerencias de comandos hasta que se vuelva a escribir.
  const [commandsDismissed, setCommandsDismissed] = useState(false);
  const editorRef = useRef<HTMLDivElement>(null);
  const lastSentRef = useRef<{ content: string; nodes: Node[] } | null>(null);
  const lastRestoredRef = useRef<typeof restoredDraft>(null);

  useEffect(() => {
    const editor = editorRef.current;
    if (!editor || !restoredDraft || restoredDraft === lastRestoredRef.current) return;
    lastRestoredRef.current = restoredDraft;
    const fragment = document.createDocumentFragment();
    // Si es lo último que se envió, vuelve con sus chips; si no, como texto.
    if (lastSentRef.current?.content === restoredDraft.content)
      lastSentRef.current.nodes.forEach((node) => fragment.appendChild(node.cloneNode(true)));
    else fragment.appendChild(document.createTextNode(restoredDraft.content));
    if (serializeEditor(editor)) fragment.appendChild(document.createTextNode('\n'));
    editor.prepend(fragment);
    setText(serializeEditor(editor));
    setMention(null);
    setError(null);
  }, [restoredDraft]);

  // Al elegir "Responder", el foco va al campo para escribir directo.
  const replyingToId = replyingTo?.messageId ?? null;
  useEffect(() => {
    if (replyingToId && !disabled) editorRef.current?.focus();
  }, [replyingToId, disabled]);

  const files = useComposerAttachments();
  const trimmed = text.trim();
  const hasContent = trimmed.length > 0 || files.attachments.length > 0;
  // Pasado del largo máximo no se envía (CA4); intentarlo avisa. Aislado (disabled), el
  // aviso que corresponde es el del aislamiento, que tiene prioridad.
  const tooLong = !disabled && trimmed.length > MESSAGE_MAX_LENGTH;
  const canSend = !disabled && hasContent && !tooLong;
  const showTooLong = useTooLongNotice(tooLong);
  const suggestions: MentionSuggestion[] = mention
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
  const commandQuery = commandBot && !disabled ? readCommandQuery(text) : null;
  const commandSuggestions =
    commandQuery === null ? [] : filterBotCommands(MUSIC_BOT_COMMANDS, commandQuery);
  const isCommandOpen = !commandsDismissed && commandSuggestions.length > 0;
  // Los comandos van solo al principio del mensaje; mientras están abiertos
  // tienen prioridad sobre las menciones (`!@…` no es un comando válido igual).
  const isMentionOpen = !disabled && !isCommandOpen && mention !== null && suggestions.length > 0;
  const listLength = isCommandOpen ? commandSuggestions.length : suggestions.length;
  const highlighted = Math.min(activeIndex, Math.max(0, listLength - 1));

  const sync = () => {
    const editor = editorRef.current;
    const active = readActiveMention(editor);
    const serialized = serializeEditor(editor);
    setText(serialized);
    if (!disabled && serialized.trim().length > 0) onTyping?.();
    setMention(active ? { query: active.query } : null);
    setActiveIndex(0);
    setCommandsDismissed(false);
  };

  /** Reemplaza el `!pl` escrito por `!play ` y deja el cursor para los argumentos. */
  const insertCommand = (command: BotCommand) => {
    const editor = editorRef.current;
    if (disabled || !editor) return;
    const node = document.createTextNode(`${BOT_COMMAND_PREFIX}${command.name} `);
    editor.replaceChildren(node);
    editor.focus();
    placeCaretAfter(node);
    setText(serializeEditor(editor));
    setMention(null);
    setActiveIndex(0);
  };

  const insertMention = (suggestion: MentionSuggestion) => {
    const editor = editorRef.current;
    const active = readActiveMention(editor);
    if (disabled || !editor || !active) return;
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

  const send = async () => {
    if (tooLong) {
      showTooLong();
      return;
    }
    if (!canSend) return;
    const editor = editorRef.current;
    const content = serializeEditor(editor).trim();
    lastSentRef.current = {
      content,
      nodes: Array.from(editor?.childNodes ?? []).map((node) => node.cloneNode(true)),
    };
    if (editor) editor.textContent = '';
    setText('');
    setMention(null);
    setError(null);
    const attachments = files.take();
    try {
      await onSend(content, attachments);
      rememberEmojisInText(content);
    } catch (sendError) {
      setError(sendError instanceof Error ? sendError.message : 'No se pudo enviar el mensaje.');
    }
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (disabled) {
      event.preventDefault();
      // Aislado: Enter (intentar enviar) explica por qué no se puede.
      if (blockedNotice && event.key === 'Enter') blockedNotice.onAttempt();
      return;
    }
    if (isCommandOpen) {
      if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
        event.preventDefault();
        const step = event.key === 'ArrowDown' ? 1 : -1;
        setActiveIndex(
          (current) => (current + step + commandSuggestions.length) % commandSuggestions.length,
        );
        return;
      }
      const picked = commandSuggestions[highlighted];
      // Con un comando sin argumentos ya escrito entero (`!skip`), Enter lo envía
      // en vez de completarlo; `!play` sí se completa para escribir la búsqueda.
      const isComplete =
        !picked.usage &&
        commandQuery !== null &&
        [picked.name, ...picked.aliases].includes(commandQuery);
      if (event.key === 'Tab' || (event.key === 'Enter' && !event.shiftKey && !isComplete)) {
        event.preventDefault();
        insertCommand(picked);
        return;
      }
      if (event.key === 'Escape') {
        event.preventDefault();
        setCommandsDismissed(true);
        return;
      }
    }
    if (isMentionOpen) {
      if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
        event.preventDefault();
        const step = event.key === 'ArrowDown' ? 1 : -1;
        setActiveIndex((current) => (current + step + suggestions.length) % suggestions.length);
        return;
      }
      if (event.key === 'Enter' || event.key === 'Tab') {
        event.preventDefault();
        insertMention(suggestions[highlighted]);
        return;
      }
      if (event.key === 'Escape') {
        event.preventDefault();
        setMention(null);
        return;
      }
    }
    // Sin sugerencias abiertas, Escape cancela la respuesta (como Discord).
    if (event.key === 'Escape' && replyingTo && onCancelReply) {
      event.preventDefault();
      onCancelReply();
      return;
    }
    if (event.key === 'Enter') {
      event.preventDefault();
      if (event.shiftKey) {
        insertTextAtCaret('\n');
        sync();
      } else void send();
    }
  };

  const handlePaste = (event: ClipboardEvent<HTMLDivElement>) => {
    event.preventDefault();
    if (disabled) return;
    // Pegar una captura o un archivo copiado lo adjunta (como en Discord).
    const pastedFiles = filesFromClipboard(event.clipboardData);
    if (pastedFiles.length > 0) {
      files.add(pastedFiles);
      return;
    }
    const pasted = event.clipboardData.getData('text/plain');
    if (pasted) insertTextAtCaret(pasted);
    sync();
  };

  const showReasonInFooter = disabled && disabledReason && !disabledPlaceholder;

  return (
    <ComposerShell
      fullWidth
      onCreatePoll={onCreatePoll}
      canSend={canSend}
      disabled={disabled}
      footer={
        <>
          <span
            className={cx(
              'mr-auto block h-4 min-w-0 flex-1 truncate leading-4',
              error && 'text-danger-300',
            )}
            id={showReasonInFooter ? reasonId : undefined}
            role="status"
            title={showReasonInFooter ? disabledReason : (error ?? undefined)}
          >
            {showReasonInFooter ? disabledReason : error}
          </span>
          <MessageLengthCounter length={text.length} />
        </>
      }
      hasText={hasContent}
      locked={disabled && Boolean(disabledPlaceholder)}
      onBlockedAttempt={blockedNotice?.onAttempt}
      onBlockedSend={tooLong ? showTooLong : undefined}
      typing={typingNames && <TypingIndicator names={typingNames} />}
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
      onInsertEmoji={(emoji) => {
        const custom = parseCustomEmojiToken(emoji);
        if (custom) {
          const url = getCachedEmoji(custom.id)?.url ?? null;
          insertNodeAtCaret(buildEmojiChip(emoji, custom.name, url), editorRef.current);
        } else {
          insertTextAtCaret(emoji, editorRef.current);
        }
        sync();
      }}
      onSubmit={() => void send()}
      preview={
        <MarkdownPreview
          mentionCandidates={mentionCandidates}
          roleCandidates={roleCandidates}
          text={text}
        />
      }
      banner={
        replyingTo &&
        onCancelReply && (
          <ReplyBanner
            authorName={replyingTo.authorName}
            canMention={replyingTo.canMention}
            mentionReplied={replyingTo.mentionReplied}
            onCancel={onCancelReply}
            onToggleMention={() => onToggleMentionReplied?.()}
          />
        )
      }
      overlay={
        isCommandOpen && commandBot ? (
          <CommandAutocomplete
            bot={commandBot}
            commands={commandSuggestions}
            highlighted={highlighted}
            onPick={insertCommand}
            prefix={BOT_COMMAND_PREFIX}
          />
        ) : (
          isMentionOpen && (
            <MentionAutocomplete
              highlighted={highlighted}
              onPick={insertMention}
              suggestions={suggestions}
            />
          )
        )
      }
    >
      <div
        aria-describedby={disabled && disabledReason ? reasonId : undefined}
        aria-disabled={disabled}
        aria-label={channelName ? `Mensaje para #${channelName}` : 'Mensaje'}
        aria-multiline="true"
        aria-placeholder={placeholder}
        className={cx(
          'max-h-28 min-h-9 overflow-y-auto py-2 text-sm break-words whitespace-pre-wrap text-fg outline-none empty:before:pointer-events-none empty:before:content-[attr(data-placeholder)]',
          // Aislado: el mismo amarillo de aviso que el cartel de la barra de voz.
          blockedNotice ? 'empty:before:text-warning-300' : 'empty:before:text-fg-faint',
        )}
        contentEditable={!disabled}
        data-placeholder={placeholder}
        data-timeout-notice={blockedNotice ? '' : undefined}
        onClick={blockedNotice?.onAttempt}
        // Aislado: enfocable con teclado para que Enter explique por qué no puede escribir.
        tabIndex={blockedNotice ? 0 : undefined}
        onInput={sync}
        onKeyDown={handleKeyDown}
        onPaste={handlePaste}
        ref={editorRef}
        role="textbox"
        suppressContentEditableWarning
      />
      {disabled && disabledReason && disabledPlaceholder && (
        <span className="sr-only" id={reasonId}>
          {disabledReason}
        </span>
      )}
    </ComposerShell>
  );
}
