import type { MentionCandidate, RoleMentionCandidate } from '@discordia/core';

/**
 * El composer de canal es un `contenteditable` donde las menciones se ven como
 * chips `@Nombre` en vez del token crudo. Estas funciones lo leen y lo editan;
 * al enviar se serializa a la representación de alambre (`<@userId>`,
 * `<@&roleId>`), que es lo que valida y guarda el backend.
 */

const CHIP_CLASS =
  'mx-0.5 inline-flex items-center gap-1 rounded bg-primary-500/15 px-1 align-baseline font-medium text-primary-200';

/** Serializa el editor a la representación de alambre. */
export const serializeEditor = (editor: HTMLElement | null): string => {
  if (!editor) return '';
  let out = '';
  editor.childNodes.forEach((node) => {
    if (node.nodeType === Node.TEXT_NODE) out += node.nodeValue ?? '';
    else if (node instanceof HTMLElement) {
      if (node.dataset.userId) out += `<@${node.dataset.userId}>`;
      else if (node.dataset.emojiToken) out += node.dataset.emojiToken;
      else if (node.dataset.roleId) out += `<@&${node.dataset.roleId}>`;
      else if (node.tagName === 'BR') out += '\n';
      else out += serializeEditor(node);
    }
  });
  return out;
};

export interface ActiveMention {
  node: Text;
  start: number;
  end: number;
  query: string;
}

/** La consulta `@algo` que se está escribiendo justo antes del cursor. */
export const readActiveMention = (editor: HTMLElement | null): ActiveMention | null => {
  const selection = window.getSelection();
  if (!editor || !selection || selection.rangeCount === 0) return null;
  const range = selection.getRangeAt(0);
  if (!range.collapsed || !editor.contains(range.startContainer)) return null;
  const node = range.startContainer;
  if (node.nodeType !== Node.TEXT_NODE) return null;
  const end = range.startOffset;
  const match = /(^|\s)@([^\s@]*)$/.exec((node.nodeValue ?? '').slice(0, end));
  if (!match) return null;
  const query = match[2] ?? '';
  return { node: node as Text, start: end - query.length - 1, end, query };
};

const baseChip = (label: string) => {
  const chip = document.createElement('span');
  chip.className = CHIP_CLASS;
  chip.contentEditable = 'false';
  chip.dataset.mentionChip = '';
  const text = document.createElement('span');
  text.textContent = `@${label}`;
  chip.appendChild(text);
  return chip;
};

/** Chip visible de una mención de usuario (avatar + `@Nombre`). */
export const buildChip = (candidate: MentionCandidate): HTMLSpanElement => {
  const chip = baseChip(candidate.name);
  chip.dataset.userId = candidate.userId;
  if (candidate.avatarUrl) {
    const img = document.createElement('img');
    img.alt = '';
    img.className = 'h-4 w-4 rounded-full object-cover';
    img.src = candidate.avatarUrl;
    chip.prepend(img);
  }
  return chip;
};

/** Chip visible de una mención de rol (`@Nombre`). */
export const buildRoleChip = (candidate: RoleMentionCandidate): HTMLSpanElement => {
  const chip = baseChip(candidate.name);
  chip.dataset.roleId = candidate.roleId;
  return chip;
};

export const placeCaretAfter = (node: Node): void => {
  const selection = window.getSelection();
  if (!selection) return;
  const range = document.createRange();
  range.setStartAfter(node);
  range.collapse(true);
  selection.removeAllRanges();
  selection.addRange(range);
};

/**
 * Emoji personalizado en el editor: se ve la imagen y se serializa al token
 * `<:nombre:id>` que valida messaging. Sin imagen conocida, se ve `:nombre:`.
 */
export const buildEmojiChip = (token: string, name: string, url: string | null): HTMLElement => {
  const chip = url ? document.createElement('img') : document.createElement('span');
  chip.contentEditable = 'false';
  chip.dataset.emojiToken = token;
  if (chip instanceof HTMLImageElement && url) {
    chip.alt = `:${name}:`;
    chip.src = url;
    chip.draggable = false;
    chip.className = 'mx-0.5 inline-block h-[1.375em] w-[1.375em] object-contain align-text-bottom';
  } else {
    chip.textContent = `:${name}:`;
  }
  return chip;
};

/** Inserta un nodo en el cursor; si el cursor no está en el editor, al final. */
export const insertNodeAtCaret = (node: Node, editor?: HTMLElement | null): void => {
  const selection = window.getSelection();
  if (!selection) return;
  if (editor && (selection.rangeCount === 0 || !editor.contains(selection.anchorNode))) {
    const range = document.createRange();
    range.selectNodeContents(editor);
    range.collapse(false);
    selection.removeAllRanges();
    selection.addRange(range);
  }
  if (selection.rangeCount === 0) return;
  const range = selection.getRangeAt(0);
  range.deleteContents();
  range.insertNode(node);
  placeCaretAfter(node);
};

/** Inserta texto en el cursor; si el cursor no está en el editor, al final. */
export const insertTextAtCaret = (value: string, editor?: HTMLElement | null): void => {
  const selection = window.getSelection();
  if (!selection) return;
  if (editor && (selection.rangeCount === 0 || !editor.contains(selection.anchorNode))) {
    const range = document.createRange();
    range.selectNodeContents(editor);
    range.collapse(false);
    selection.removeAllRanges();
    selection.addRange(range);
  }
  if (selection.rangeCount === 0) return;
  const range = selection.getRangeAt(0);
  range.deleteContents();
  const node = document.createTextNode(value);
  range.insertNode(node);
  placeCaretAfter(node);
};
