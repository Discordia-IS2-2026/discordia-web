import { fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { ToastProvider } from '../../../state/ToastProvider';
import { MESSAGE_MAX_LENGTH } from '../messageFormat';
import { DirectMessageInput } from './DirectMessageInput';
import { MessageInput } from './MessageInput';

// CA4 de "Enviar mensaje en un canal": pasado del máximo no se envía y, si se intenta
// (botón Enviar o Enter), se avisa por qué con el mismo aviso que el del aislamiento.

const NOTICE = `No podés enviar mensajes de más de ${MESSAGE_MAX_LENGTH} caracteres.`;
const notice = () => screen.queryByText(NOTICE);
const sendButton = () => screen.getByRole('button', { name: 'Enviar' });

/** Reemplaza el contenido del composer de canal (editor contenteditable). */
const setChannelText = (value: string) => {
  const editor = screen.getByLabelText('Mensaje para #general');
  editor.textContent = '';
  const node = document.createTextNode(value);
  editor.appendChild(node);
  const range = document.createRange();
  range.setStart(node, value.length);
  range.collapse(true);
  const selection = window.getSelection();
  selection?.removeAllRanges();
  selection?.addRange(range);
  fireEvent.input(editor);
  return editor;
};

/** Reemplaza el contenido del composer de DM (textarea). */
const setDirectText = (value: string) => {
  const textarea = screen.getByLabelText('Mensaje para Ana');
  fireEvent.change(textarea, { target: { value } });
  return textarea;
};

type SendFn = (content: string, attachments: unknown[]) => Promise<void>;

const composers = [
  {
    name: 'canal (también hilo y chat de voz)',
    renderComposer: (onSend: SendFn) =>
      render(
        <ToastProvider>
          <MessageInput channelName="general" onSend={onSend} />
        </ToastProvider>,
      ),
    setText: setChannelText,
  },
  {
    name: 'DM',
    renderComposer: (onSend: SendFn) =>
      render(
        <ToastProvider>
          <DirectMessageInput onSend={onSend} recipientName="Ana" />
        </ToastProvider>,
      ),
    setText: setDirectText,
  },
];

describe.each(composers)('largo máximo en el composer de $name', ({ renderComposer, setText }) => {
  it('click en Enviar pasado del máximo: avisa y no envía', async () => {
    const onSend = vi.fn().mockResolvedValue(undefined);
    renderComposer(onSend);
    setText('a'.repeat(MESSAGE_MAX_LENGTH + 1));

    // Se ve deshabilitado, pero sigue tocable para poder avisar.
    expect(sendButton()).toHaveAttribute('aria-disabled', 'true');
    expect(sendButton()).not.toBeDisabled();
    await userEvent.click(sendButton());

    expect(notice()).toBeInTheDocument();
    expect(notice()!.closest('[role="status"]')).not.toBeNull();
    expect(onSend).not.toHaveBeenCalled();
  });

  it('Enter pasado del máximo: avisa y no envía', () => {
    const onSend = vi.fn().mockResolvedValue(undefined);
    renderComposer(onSend);
    const field = setText('a'.repeat(MESSAGE_MAX_LENGTH + 1));

    fireEvent.keyDown(field, { key: 'Enter' });

    expect(notice()).toBeInTheDocument();
    expect(onSend).not.toHaveBeenCalled();
  });

  it('al volver a 2000 el aviso se va solo y se puede enviar', async () => {
    const onSend = vi.fn().mockResolvedValue(undefined);
    renderComposer(onSend);
    const field = setText('a'.repeat(MESSAGE_MAX_LENGTH + 1));
    fireEvent.keyDown(field, { key: 'Enter' });
    expect(notice()).toBeInTheDocument();

    setText('a'.repeat(MESSAGE_MAX_LENGTH));

    expect(notice()).not.toBeInTheDocument();
    expect(sendButton()).not.toHaveAttribute('aria-disabled');
    await userEvent.click(sendButton());
    expect(onSend).toHaveBeenCalledWith('a'.repeat(MESSAGE_MAX_LENGTH), []);
    expect(notice()).not.toBeInTheDocument();
  });

  it('dentro del límite el aviso nunca aparece', async () => {
    const onSend = vi.fn().mockResolvedValue(undefined);
    renderComposer(onSend);
    setText('Hola');
    await userEvent.click(sendButton());
    const field = setText('a'.repeat(MESSAGE_MAX_LENGTH));
    fireEvent.keyDown(field, { key: 'Enter' });

    expect(onSend).toHaveBeenCalledTimes(2);
    expect(notice()).not.toBeInTheDocument();
  });

  it('el contador aparece pasado el 80 % y se pone rojo al pasarse', () => {
    renderComposer(vi.fn().mockResolvedValue(undefined));
    const footer = () => document.querySelector('[data-composer-footer]');
    const counter = (length: number) => screen.queryByText(`${length}/${MESSAGE_MAX_LENGTH}`);

    setText('a'.repeat(MESSAGE_MAX_LENGTH * 0.8));
    expect(footer()?.textContent ?? '').not.toContain(`/${MESSAGE_MAX_LENGTH}`);

    setText('a'.repeat(MESSAGE_MAX_LENGTH * 0.8 + 1));
    expect(counter(MESSAGE_MAX_LENGTH * 0.8 + 1)).not.toHaveClass('text-danger-300');

    setText('a'.repeat(MESSAGE_MAX_LENGTH));
    expect(counter(MESSAGE_MAX_LENGTH)).not.toHaveClass('text-danger-300');

    setText('a'.repeat(MESSAGE_MAX_LENGTH + 1));
    expect(counter(MESSAGE_MAX_LENGTH + 1)).toHaveClass('text-danger-300');
  });
});

describe('composer de DM', () => {
  it('pegar 2500 caracteres no se trunca: queda todo, con el contador y el aviso al enviar', async () => {
    const onSend = vi.fn().mockResolvedValue(undefined);
    render(
      <ToastProvider>
        <DirectMessageInput onSend={onSend} recipientName="Ana" />
      </ToastProvider>,
    );
    const textarea = screen.getByLabelText('Mensaje para Ana') as HTMLTextAreaElement;
    expect(textarea).not.toHaveAttribute('maxlength');

    await userEvent.click(textarea);
    // user-event respeta maxlength al pegar: si estuviera, cortaría.
    await userEvent.paste('a'.repeat(2500));

    expect(textarea.value).toHaveLength(2500);
    expect(screen.getByText(`2500/${MESSAGE_MAX_LENGTH}`)).toHaveClass('text-danger-300');
    await userEvent.click(sendButton());
    expect(notice()).toBeInTheDocument();
    expect(onSend).not.toHaveBeenCalled();
  });
});

describe('composer de canal: aislamiento', () => {
  it('aislado y pasado del máximo: manda el aviso del aislamiento, no el del largo', () => {
    const onSend = vi.fn();
    const onAttempt = vi.fn();
    const { rerender } = render(
      <ToastProvider>
        <MessageInput channelName="general" onSend={onSend} />
      </ToastProvider>,
    );
    const editor = setChannelText('a'.repeat(MESSAGE_MAX_LENGTH + 1));
    rerender(
      <ToastProvider>
        <MessageInput
          blockedNotice={{ text: 'Estás aislado', onAttempt }}
          channelName="general"
          onSend={onSend}
        />
      </ToastProvider>,
    );

    fireEvent.keyDown(editor, { key: 'Enter' });
    fireEvent.submit(editor.closest('form')!);

    expect(onAttempt).toHaveBeenCalled();
    expect(notice()).not.toBeInTheDocument();
    expect(onSend).not.toHaveBeenCalled();
  });
});
