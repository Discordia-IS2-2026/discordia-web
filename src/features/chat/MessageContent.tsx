import { Fragment, useState } from 'react';
import type { ReactNode } from 'react';

import {
  extractCustomEmojiIds,
  highlightCode,
  mentionLabel,
  parseMarkdown,
  roleMentionLabel,
  splitCustomEmojiText,
  splitLinks,
  splitMessageContent,
  useResolvedEmojis,
} from '@discordia/core';
import type { CodeTokenType, MarkdownInline, PublicUser } from '@discordia/core';

import { CustomEmojiImage } from '../../components/messaging/CustomEmojiImage';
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
  /** `onPrimary`: el mensaje va sobre el color primario (burbuja propia). */
  linkTone?: 'default' | 'onPrimary';
}

/** Un mensaje de solo emojis personalizados (hasta 27, como Discord) los muestra grandes. */
const isOnlyCustomEmojis = (content: string): boolean => {
  const segments = splitCustomEmojiText(content.trim());
  const emojis = segments.filter((segment) => segment.type === 'emoji').length;
  return (
    emojis > 0 &&
    emojis <= 27 &&
    segments.every((segment) => segment.type === 'emoji' || segment.value.trim() === '')
  );
};

const inlineCode = 'rounded bg-surface-base/60 px-1 py-px font-mono text-[0.85em]';

const tokenColor: Record<CodeTokenType, string | undefined> = {
  plain: undefined,
  comment: 'text-fg-subtle italic',
  string: 'text-success-300',
  number: 'text-warning-300',
  literal: 'text-warning-300',
  keyword: 'text-premium-400',
  function: 'text-primary-300',
};

/** Bloque ```` ```lenguaje ```` con resaltado de sintaxis. */
function CodeBlock({ code, language }: { code: string; language: string | null }) {
  return (
    <pre
      className="my-1 max-w-full overflow-x-auto rounded-md border border-surface-strong bg-surface-base/60 px-3 py-2 font-mono text-[0.85em] leading-5 whitespace-pre"
      data-language={language ?? undefined}
    >
      <code>
        {highlightCode(code, language).map((token, index) => (
          <span className={tokenColor[token.type]} key={index}>
            {token.value}
          </span>
        ))}
      </code>
    </pre>
  );
}

/** `||spoiler||`: tapado hasta que se hace clic (o Enter) sobre él. */
function Spoiler({ children }: { children: ReactNode }) {
  const [revealed, setRevealed] = useState(false);
  if (revealed) {
    return (
      <span className="rounded bg-surface-strong/60 px-0.5" data-spoiler="revealed">
        {children}
      </span>
    );
  }
  return (
    <span
      aria-label="Spoiler: hacé clic para verlo"
      className="cursor-pointer rounded bg-surface-strong px-0.5 transition-colors hover:bg-surface-chip"
      data-spoiler="hidden"
      onClick={(event) => {
        event.stopPropagation();
        setRevealed(true);
      }}
      onKeyDown={(event) => {
        if (event.key === 'Enter' || event.key === ' ') {
          event.preventDefault();
          setRevealed(true);
        }
      }}
      role="button"
      tabIndex={0}
    >
      <span aria-hidden className="invisible">
        {children}
      </span>
    </span>
  );
}

/**
 * Texto del mensaje con markdown (negrita, cursiva, subrayado, tachado,
 * spoilers, código y citas), las menciones (`@usuario`, `@rol`, `@everyone`)
 * como chips, los emojis personalizados (`<:nombre:id>`) como imágenes y las
 * URLs como links (se abren en otra pestaña).
 */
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
  linkTone = 'default',
}: MessageContentProps) {
  const emojis = useResolvedEmojis(extractCustomEmojiIds(content));
  const jumbo = isOnlyCustomEmojis(content);

  const renderText = (value: string, key: string): ReactNode =>
    splitMessageContent(value, mentions, authorId, mentionedRoles, mentionsEveryone).map(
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
              key={`${key}-mention-${index}`}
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
              key={`${key}-role-${index}`}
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
              key={`${key}-everyone-${index}`}
            >
              @everyone
            </span>
          );
        }
        return (
          <span key={`${key}-text-${index}`}>
            {splitLinks(segment.value).map((piece, pieceIndex) =>
              piece.type === 'link' ? (
                <a
                  className={cx(
                    'break-all hover:underline',
                    linkTone === 'onPrimary' ? 'text-fg underline' : 'text-primary-300',
                  )}
                  href={piece.url}
                  key={`link-${pieceIndex}`}
                  rel="noopener noreferrer nofollow"
                  target="_blank"
                >
                  {piece.url}
                </a>
              ) : (
                splitCustomEmojiText(piece.value).map((part, partIndex) =>
                  part.type === 'emoji' ? (
                    <CustomEmojiImage
                      emoji={emojis[part.id]}
                      jumbo={jumbo}
                      key={`emoji-${pieceIndex}-${partIndex}`}
                      name={part.name}
                    />
                  ) : (
                    part.value
                  ),
                )
              ),
            )}
          </span>
        );
      },
    );

  const renderInline = (nodes: MarkdownInline[], key: string): ReactNode[] =>
    nodes.map((node, index) => {
      const nodeKey = `${key}.${index}`;
      switch (node.type) {
        case 'text':
          return <Fragment key={nodeKey}>{renderText(node.value, nodeKey)}</Fragment>;
        case 'code':
          return (
            <code className={inlineCode} key={nodeKey}>
              {node.value}
            </code>
          );
        case 'bold':
          return (
            <strong className="font-bold" key={nodeKey}>
              {renderInline(node.children, nodeKey)}
            </strong>
          );
        case 'italic':
          return <em key={nodeKey}>{renderInline(node.children, nodeKey)}</em>;
        case 'underline':
          return (
            <span className="underline" key={nodeKey}>
              {renderInline(node.children, nodeKey)}
            </span>
          );
        case 'strike':
          return <s key={nodeKey}>{renderInline(node.children, nodeKey)}</s>;
        case 'spoiler':
          return <Spoiler key={nodeKey}>{renderInline(node.children, nodeKey)}</Spoiler>;
      }
    });

  return (
    <div className={cx('break-words whitespace-pre-wrap', className)}>
      {parseMarkdown(content).map((block, index) => {
        const key = `b${index}`;
        if (block.type === 'codeBlock') {
          return <CodeBlock code={block.code} key={key} language={block.language} />;
        }
        if (block.type === 'quote') {
          return (
            <blockquote className="my-0.5 border-l-4 border-fg-faint pl-3" key={key}>
              {renderInline(block.children, key)}
            </blockquote>
          );
        }
        return <p key={key}>{renderInline(block.children, key)}</p>;
      })}
    </div>
  );
}
