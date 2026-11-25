import { fireEvent, render, screen, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { DirectMessageInput } from './DirectMessageInput';
import { MessageInput } from './MessageInput';

const ANA = 'aaaaaaaa-1111-2222-3333-444444444444';

const typeInEditor = (value: string) => {
  const editor = screen.getByLabelText('Mensaje para #general');
  editor.appendChild(document.createTextNode(value));
  fireEvent.input(editor);
};

describe('vista previa del markdown en el composer', () => {
  it('canal: aparece con formato y desaparece si el borrador no tiene', () => {
    render(
      <MessageInput
        channelName="general"
        mentionCandidates={[{ userId: ANA, name: 'Ana' }]}
        onSend={vi.fn()}
      />,
    );
    typeInEditor('hola');
    expect(screen.queryByRole('region', { name: 'Vista previa del mensaje' })).toBeNull();

    typeInEditor(` **<@${ANA}>** y \`code\``);
    const preview = screen.getByRole('region', { name: 'Vista previa del mensaje' });
    expect(preview.querySelector('strong')).toHaveTextContent('@Ana');
    expect(preview.querySelector('code')).toHaveTextContent('code');
  });

  it('mensajes directos: muestra el bloque de código mientras se escribe', () => {
    render(<DirectMessageInput onSend={vi.fn()} recipientName="Beto" />);
    fireEvent.change(screen.getByLabelText('Mensaje para Beto'), {
      target: { value: '```py\nprint(1)\n```' },
    });
    const preview = screen.getByRole('region', { name: 'Vista previa del mensaje' });
    expect(within(preview).getByText('print')).toBeInTheDocument();
    expect(preview.querySelector('pre')).toHaveAttribute('data-language', 'py');
  });
});
